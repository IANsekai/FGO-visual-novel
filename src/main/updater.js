const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const zlib = require('zlib');
const { app, net } = require('electron');

const DEFAULT_REPO = 'IANsekai/FGO-visual-novel';
const DEFAULT_BRANCH = 'new-test';
const FALLBACK_VERSION = '1.0.2';

// 允许被 GitHub 更新器覆盖的源码路径白名单（绝对不触碰 data/、node_modules/、dist/、.git/）
function isAllowedUpdateFile(repoPath) {
  const clean = String(repoPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!clean || clean.includes('..')) return false;
  if (clean.startsWith('data/') || clean.startsWith('node_modules/') || clean.startsWith('dist/') || clean.startsWith('.git/')) {
    return false;
  }
  const exactAllowed = new Set([
    'package.json',
    'README.md',
    '.gitignore',
    'start-linux.sh',
    'start-mac.command'
  ]);
  if (exactAllowed.has(clean)) return true;
  if (clean.startsWith('src/')) return true;
  return false;
}

function parsePatchCommit(text) {
  const lines = String(text || '').split(/\r?\n/);
  let commitDate = '';
  let commitMessage = '';
  for (let i = 0; i < lines.length; i += 1) {
    if (!commitDate && /^Date:\s*/i.test(lines[i])) {
      commitDate = lines[i].replace(/^Date:\s*/i, '').trim();
    }
    if (!commitMessage && /^Subject:\s*/i.test(lines[i])) {
      commitMessage = lines[i].replace(/^Subject:\s*/i, '').replace(/^\[PATCH\]\s*/i, '').trim();
      for (let j = i + 1; j < lines.length; j += 1) {
        if (!/^\s+/.test(lines[j]) || !lines[j].trim()) break;
        if (/^[A-Za-z-]+:\s/.test(lines[j].trim())) break;
        commitMessage += ' ' + lines[j].trim();
      }
    }
    if (commitDate && commitMessage) break;
  }
  return { commitMessage, commitDate };
}

function parseZipEntries(zipBuffer) {
  const buffer = Buffer.isBuffer(zipBuffer) ? zipBuffer : Buffer.from(zipBuffer);
  if (buffer.length < 22) throw new Error('仓库快照不是有效的 ZIP 文件');

  let eocd = -1;
  const minEocdOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minEocdOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('仓库快照不是有效的 ZIP 文件');

  const entryCount = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (entryCount === 0xffff || centralOffset === 0xffffffff) {
    throw new Error('仓库快照过大，暂不支持 ZIP64 格式');
  }

  const files = [];
  let offset = centralOffset;
  for (let i = 0; i < entryCount; i += 1) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('仓库快照的 ZIP 目录损坏');
    }
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    if (compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new Error('仓库快照包含暂不支持的 ZIP64 文件');
    }

    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > buffer.length) throw new Error('仓库快照的 ZIP 文件名损坏');
    const fullName = buffer.toString('utf8', nameStart, nameEnd).replace(/\\/g, '/');
    offset = nameEnd + extraLength + commentLength;
    if (fullName.endsWith('/') || fullName.includes('\0')) continue;

    if (localOffset + 30 > buffer.length || buffer.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error('仓库快照的 ZIP 本地文件头损坏');
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) throw new Error('仓库快照的 ZIP 文件数据不完整');
    const compressed = buffer.subarray(dataStart, dataEnd);

    let data;
    if (method === 0) data = Buffer.from(compressed);
    else if (method === 8) data = zlib.inflateRawSync(compressed);
    else continue;

    const slash = fullName.indexOf('/');
    const relPath = slash >= 0 ? fullName.slice(slash + 1) : fullName;
    if (relPath) files.push({ relPath, buf: data });
  }
  return files;
}

class GitHubUpdater {
  constructor(storage, appRootDir) {
    this.storage = storage;
    this.appRootDir = appRootDir;
    this.statePath = path.join(storage.dirs.state, 'updater.json');
    this.overrideRendererDir = path.join(storage.dataDir, 'override', 'renderer');
    this.isUpdating = false;
  }

  getBundledPackageJson() {
    try {
      const raw = fs.readFileSync(path.join(this.appRootDir, 'package.json'), 'utf-8');
      return JSON.parse(raw);
    } catch (_) {
      return { version: FALLBACK_VERSION };
    }
  }

  async getState() {
    const saved = await this.storage.readJson(this.statePath, {});
    return {
      installedSha: saved.installedSha || null,
      installedVersion: saved.installedVersion || null,
      updatedAt: saved.updatedAt || null,
      lastCheckedAt: saved.lastCheckedAt || null
    };
  }

  async saveState(patch) {
    const prev = await this.getState();
    const next = { ...prev, ...patch };
    await this.storage.writeJsonAtomic(this.statePath, next);
    return next;
  }

  hasRendererOverride() {
    try {
      return fs.existsSync(path.join(this.overrideRendererDir, 'index.html'));
    } catch (_) {
      return false;
    }
  }

  getOverrideStateSync() {
    try {
      return JSON.parse(fs.readFileSync(this.statePath, 'utf-8'));
    } catch (_) {
      return {};
    }
  }

  isOverrideStale(state, pkg) {
    if (!state || !state.installedVersion) return false;
    // A full installer always carries a matching renderer. Compare real build
    // times first so a newer full installer supersedes an older renderer-only
    // override even when the version number was reset (for example 2.8.1 -> 1.0.0).
    const builtAt = Date.parse(pkg.buildDate || '');
    const updatedAt = Date.parse(state.updatedAt || '');
    if (Number.isFinite(builtAt) && Number.isFinite(updatedAt)) {
      return builtAt > updatedAt;
    }

    // Older builds may not have buildDate; keep the semver fallback.
    const bundledVersion = pkg.version || FALLBACK_VERSION;
    const versionDiff = this.compareSemver(bundledVersion, state.installedVersion);
    return versionDiff > 0;
  }

  getRendererEntryPath() {
    if (app.isPackaged && this.hasRendererOverride()) {
      const state = this.getOverrideStateSync();
      const pkg = this.getBundledPackageJson();
      // 安装包版本高于旧的覆盖层时，必须优先使用安装包内置页面，
      // 否则升级安装后仍会显示旧版界面。
      if (!this.isOverrideStale(state, pkg)) {
        return path.join(this.overrideRendererDir, 'index.html');
      }
    }
    return path.join(this.appRootDir, 'src', 'renderer', 'index.html');
  }

  async getConfig() {
    const [settings, state] = await Promise.all([
      this.storage.getSettings(),
      this.getState()
    ]);
    const pkg = this.getBundledPackageJson();
    const bundledVersion = pkg.version || FALLBACK_VERSION;
    const bundledSha = typeof pkg.buildSha === 'string' && pkg.buildSha.trim() ? pkg.buildSha.trim() : null;
    const overridePresent = this.hasRendererOverride();
    const staleOverrideIgnored = overridePresent && this.isOverrideStale(state, pkg);
    const overrideActive = overridePresent && !staleOverrideIgnored;
    const installedSha = overrideActive ? (state.installedSha || null) : null;
    const installedVersion = overrideActive ? (state.installedVersion || bundledVersion) : bundledVersion;
    return {
      repo: settings.updateRepo || DEFAULT_REPO,
      branch: settings.updateBranch || DEFAULT_BRANCH,
      currentVersion: installedVersion,
      bundledVersion,
      currentSha: installedSha || bundledSha,
      bundledSha,
      installedSha,
      buildDate: pkg.buildDate || null,
      updatedAt: state.updatedAt || null,
      isPackaged: app.isPackaged,
      isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_DIR),
      hasOverride: overrideActive,
      staleOverrideIgnored
    };
  }

  async fetchWithTimeout(url, headers = {}, timeoutMs = 20000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await net.fetch(url, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'FGO-VN-Desktop-Updater',
          ...headers
        }
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async fetchRawFileWithFallback(repo, ref, filePath) {
    const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
    const candidates = [
      `https://raw.githubusercontent.com/${repo}/${ref}/${encodedPath}`,
      `https://cdn.jsdelivr.net/gh/${repo}@${ref}/${encodedPath}`
    ];

    let lastErr = null;
    for (const url of candidates) {
      try {
        const res = await this.fetchWithTimeout(url, {}, 25000);
        if (!res.ok) {
          lastErr = new Error(`HTTP ${res.status}`);
          continue;
        }
        const buf = Buffer.from(await res.arrayBuffer());
        return buf;
      } catch (e) {
        lastErr = e;
      }
    }
    throw new Error(`下载 ${filePath} 失败: ${lastErr ? lastErr.message : '网络超时'}`);
  }

  async fetchLatestRefSha(repo, branch) {
    const url = `https://github.com/${repo}.git/info/refs?service=git-upload-pack`;
    const res = await this.fetchWithTimeout(url, { Accept: '*/*' }, 20000);
    if (!res.ok) throw new Error(`Git 引用接口返回 HTTP ${res.status}`);
    const text = await res.text();
    const wanted = String(branch || '');
    for (const rawLine of text.split('\n')) {
      const line = rawLine.replace(/\0.*$/, '').trim();
      const match = line.match(/([0-9a-f]{40}) refs\/heads\/(.+)$/i);
      if (match && match[2] === wanted) return match[1].toLowerCase();
    }
    const err = new Error(`找不到仓库或分支：${repo} (${wanted})，请确认仓库为 Public 且已推送该分支`);
    err.code = 'BRANCH_NOT_FOUND';
    throw err;
  }

  async fetchCommitFromPatch(repo, sha) {
    const url = `https://github.com/${repo}/commit/${encodeURIComponent(sha)}.patch`;
    const res = await this.fetchWithTimeout(url, { Accept: 'text/plain, */*' }, 20000);
    if (!res.ok) throw new Error(`提交 Patch 返回 HTTP ${res.status}`);
    return parsePatchCommit(await res.text());
  }

  async fetchCommitFromApi(repo, branch) {
    const url = `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(branch)}`;
    const res = await this.fetchWithTimeout(url, { Accept: 'application/vnd.github+json' }, 20000);
    if (!res.ok) {
      if (res.status === 404) {
        throw new Error(`找不到仓库或分支：${repo} (${branch})，请确认仓库为 Public 且已推送 ${branch} 分支`);
      }
      if (res.status === 403) {
        const err = new Error('GitHub API 请求频率受限（每小时 60 次），请稍后再试');
        err.code = 'GITHUB_RATE_LIMIT';
        throw err;
      }
      throw new Error(`GitHub 接口返回 HTTP ${res.status}`);
    }
    const data = await res.json();
    return {
      sha: data.sha,
      commitMessage: (data.commit && data.commit.message) ? data.commit.message.split('\n')[0] : '',
      commitDate: (data.commit && data.commit.committer && data.commit.committer.date) || '',
      source: 'api'
    };
  }

  async fetchLatestCommitInfo(repo, branch) {
    let refError = null;
    try {
      const sha = await this.fetchLatestRefSha(repo, branch);
      let meta = { commitMessage: '', commitDate: '' };
      try {
        meta = await this.fetchCommitFromPatch(repo, sha);
      } catch (_) {}
      return {
        sha,
        commitMessage: meta.commitMessage,
        commitDate: meta.commitDate,
        source: meta.commitMessage ? 'git-ref+patch' : 'git-ref'
      };
    } catch (err) {
      if (err.code === 'BRANCH_NOT_FOUND') throw err;
      refError = err;
    }
    try {
      return await this.fetchCommitFromApi(repo, branch);
    } catch (apiErr) {
      if (apiErr.code === 'GITHUB_RATE_LIMIT' && refError) {
        throw new Error(`Git 引用通道不可用（${refError.message}），GitHub API 同时已触发频率限制，请稍后再试`);
      }
      throw apiErr;
    }
  }

  async fetchArchiveFiles(repo, ref) {
    const url = `https://codeload.github.com/${repo}/zip/${encodeURIComponent(ref)}`;
    const res = await this.fetchWithTimeout(url, { Accept: 'application/zip, application/octet-stream;q=0.9, */*;q=0.8' }, 60000);
    if (!res.ok) throw new Error(`仓库快照下载失败 (HTTP ${res.status})`);
    return parseZipEntries(Buffer.from(await res.arrayBuffer()));
  }

  compareSemver(a, b) {
    const pa = String(a || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
    }
    return 0;
  }

  async checkForUpdate(customRepo, customBranch) {
    const cfg = await this.getConfig();
    const repo = String(customRepo || cfg.repo || DEFAULT_REPO).trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '');
    const branch = String(customBranch || cfg.branch || DEFAULT_BRANCH).trim() || DEFAULT_BRANCH;

    // 1. 优先从 GitHub 的公开 Atom 提交源获取最新提交（不受 API 60 次/小时限制）。
    const latest = await this.fetchLatestCommitInfo(repo, branch);
    const remoteSha = latest.sha;
    const commitMessage = latest.commitMessage;
    const commitDate = latest.commitDate;

    // 2. 拉取远程 package.json 获取版本号
    let remoteVersion = cfg.currentVersion;
    try {
      const pkgBuf = await this.fetchRawFileWithFallback(repo, remoteSha, 'package.json');
      const remotePkg = JSON.parse(pkgBuf.toString('utf-8'));
      if (remotePkg && remotePkg.version) remoteVersion = remotePkg.version;
    } catch (_) {}

    await this.saveState({ lastCheckedAt: new Date().toISOString() });

    // 判断是否有更新：远程版本号更高；或版本相同时，本地构建/已热更新的提交号与远程不一致。
    // 远程版本更低时不提供一个会降级的“更新”，需要时仍可使用强制同步。
    // localSha 优先取已安装的热更新提交号，其次取安装包内置的构建提交号。
    const localSha = cfg.currentSha || null;
    const semverDiff = this.compareSemver(remoteVersion, cfg.currentVersion);
    const versionNewer = semverDiff > 0;
    const versionSame = semverDiff === 0;
    const shaDifferent = Boolean(localSha && localSha !== remoteSha);
    const hasUpdate = versionNewer || (versionSame && shaDifferent);

    return {
      repo,
      branch,
      currentVersion: cfg.currentVersion,
      bundledVersion: cfg.bundledVersion,
      remoteVersion,
      localSha,
      bundledSha: cfg.bundledSha,
      remoteSha,
      remoteShortSha: remoteSha ? remoteSha.slice(0, 7) : '',
      versionNewer,
      shaDifferent,
      commitMessage,
      commitDate,
      commitSource: latest.source,
      hasUpdate,
      canForceSync: !localSha || shaDifferent,
      isPackaged: app.isPackaged
    };
  }

  async applyUpdate({ repo, branch, remoteSha, remoteVersion }, onProgress) {
    if (this.isUpdating) {
      throw new Error('已有更新任务正在执行');
    }
    this.isUpdating = true;

    const emit = (payload) => {
      if (onProgress) onProgress(payload);
    };

    try {
      const cleanRepo = String(repo || DEFAULT_REPO).trim();
      const cleanBranch = String(branch || DEFAULT_BRANCH).trim();
      let targetSha = remoteSha;
      let targetVersion = remoteVersion;

      if (!targetSha) {
        emit({ phase: 'check', percent: 5, message: '正在获取最新提交信息...' });
        const info = await this.checkForUpdate(cleanRepo, cleanBranch);
        targetSha = info.remoteSha;
        targetVersion = info.remoteVersion;
      }

      let downloadedFiles = [];
      let skippedMainChanges = false;

      // 优先使用仓库 ZIP 快照：一次请求拿到全部文件，不消耗 GitHub API 限额。
      emit({ phase: 'tree', percent: 15, message: '正在下载仓库快照（无需 GitHub API）...' });
      try {
        const archiveFiles = await this.fetchArchiveFiles(cleanRepo, targetSha);
        const allowedFiles = archiveFiles.filter((file) => isAllowedUpdateFile(file.relPath));
        if (allowedFiles.length === 0) {
          throw new Error('未在仓库快照中找到可更新的客户端源码文件');
        }
        skippedMainChanges = app.isPackaged && allowedFiles.some((file) =>
          file.relPath.startsWith('src/main/') || file.relPath.startsWith('src/preload/')
        );
        downloadedFiles = app.isPackaged
          ? allowedFiles.filter((file) => file.relPath.startsWith('src/renderer/'))
          : allowedFiles;
        emit({
          phase: 'download',
          percent: 80,
          message: `已从仓库快照读取 ${downloadedFiles.length} 个更新文件`
        });
      } catch (archiveErr) {
        emit({ phase: 'tree', percent: 15, message: '仓库快照不可用，正在回退 GitHub API...' });
        const treeUrl = `https://api.github.com/repos/${cleanRepo}/git/trees/${targetSha}?recursive=1`;
        const treeRes = await this.fetchWithTimeout(treeUrl, { Accept: 'application/vnd.github+json' }, 20000);
        if (!treeRes.ok) {
          throw new Error(`获取文件树失败 (HTTP ${treeRes.status})：${archiveErr.message}`);
        }
        const treeData = await treeRes.json();
        const allBlobs = (treeData.tree || [])
          .filter((item) => item.type === 'blob' && isAllowedUpdateFile(item.path))
          .map((item) => item.path);
        if (allBlobs.length === 0) {
          throw new Error('未在仓库中找到可更新的客户端源码文件');
        }

        // 区分源码模式 vs 打包 .exe 热更新模式
        let filesToDownload = allBlobs;
        if (app.isPackaged) {
          filesToDownload = allBlobs.filter((p) => p.startsWith('src/renderer/'));
          skippedMainChanges = allBlobs.some((p) => p.startsWith('src/main/') || p.startsWith('src/preload/'));
        }

        let done = 0;
        for (const relPath of filesToDownload) {
          emit({
            phase: 'download',
            percent: 20 + Math.round((done / filesToDownload.length) * 65),
            message: `正在拉取 (${done + 1}/${filesToDownload.length})：${relPath}`
          });
          const buf = await this.fetchRawFileWithFallback(cleanRepo, targetSha, relPath);
          downloadedFiles.push({ relPath, buf });
          done += 1;
        }
      }

      if (app.isPackaged && skippedMainChanges) {
        // A renderer-only overlay cannot provide new IPC/preload capabilities.
        // Refuse the partial update instead of later advertising the target
        // version while the installed core still lacks those capabilities.
        throw new Error('本次更新包含主进程或预加载代码变更，安装版无法通过前端热更新安全生效；请下载并安装最新版完整安装包。');
      }
      if (app.isPackaged && downloadedFiles.length === 0) {
        throw new Error('本次更新不包含需要热更新的界面文件');
      }

      // 全部文件校验下载完成后，统一原子落盘，避免写一半损坏程序
      emit({ phase: 'write', percent: 90, message: '正在写入更新文件（已保护 data/ 数据目录）...' });

      for (const { relPath, buf } of downloadedFiles) {
        let destPath;
        if (app.isPackaged) {
          const sub = relPath.replace(/^src\/renderer\//, '');
          destPath = path.join(this.overrideRendererDir, sub);
        } else {
          destPath = path.join(this.appRootDir, relPath);
        }
        await fsp.mkdir(path.dirname(destPath), { recursive: true });
        const tmp = `${destPath}.${process.pid}.${Date.now()}.tmp`;
        await fsp.writeFile(tmp, buf);
        await fsp.rename(tmp, destPath);
      }

      await this.saveState({
        installedSha: targetSha,
        installedVersion: targetVersion || this.getBundledPackageJson().version,
        updatedAt: new Date().toISOString()
      });

      emit({
        phase: 'done',
        percent: 100,
        message: app.isPackaged
          ? `前端热更新完成（共 ${downloadedFiles.length} 个文件），点击重启生效！`
          : `全量源码更新完成（共 ${downloadedFiles.length} 个文件），点击重启生效！`
      });

      return {
        updatedCount: downloadedFiles.length,
        installedSha: targetSha,
        installedVersion: targetVersion,
        isPackaged: app.isPackaged,
        skippedMainChanges
      };
    } finally {
      this.isUpdating = false;
    }
  }

  async resetOverride() {
    if (fs.existsSync(this.overrideRendererDir)) {
      await fsp.rm(path.join(this.storage.dataDir, 'override'), { recursive: true, force: true });
    }
    await this.saveState({ installedSha: null, installedVersion: null });
    return true;
  }
}

module.exports = { GitHubUpdater, DEFAULT_REPO, DEFAULT_BRANCH };
