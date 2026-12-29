const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { app, net } = require('electron');

const DEFAULT_REPO = 'IANsekai/FGO-visual-novel';
const DEFAULT_BRANCH = 'main';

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
    'start-mac.command',
    '双击启动客户端.bat',
    '一键打包独立EXE.bat'
  ]);
  if (exactAllowed.has(clean)) return true;
  if (clean.startsWith('src/')) return true;
  return false;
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
      return { version: '2.1.0' };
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

  getRendererEntryPath() {
    if (app.isPackaged && this.hasRendererOverride()) {
      return path.join(this.overrideRendererDir, 'index.html');
    }
    return path.join(this.appRootDir, 'src', 'renderer', 'index.html');
  }

  async getConfig() {
    const [settings, state] = await Promise.all([
      this.storage.getSettings(),
      this.getState()
    ]);
    const pkg = this.getBundledPackageJson();
    return {
      repo: settings.updateRepo || DEFAULT_REPO,
      branch: settings.updateBranch || DEFAULT_BRANCH,
      currentVersion: state.installedVersion || pkg.version || '2.1.0',
      bundledVersion: pkg.version || '2.1.0',
      installedSha: state.installedSha || null,
      updatedAt: state.updatedAt || null,
      isPackaged: app.isPackaged,
      hasOverride: this.hasRendererOverride()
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

    // 1. 拉取远程分支最新 commit 信息
    const commitUrl = `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(branch)}`;
    const commitRes = await this.fetchWithTimeout(commitUrl, { Accept: 'application/vnd.github+json' }, 20000);
    if (!commitRes.ok) {
      if (commitRes.status === 404) {
        throw new Error(`找不到仓库或分支：${repo} (${branch})，请确认仓库为 Public 且已推送 ${branch} 分支`);
      }
      if (commitRes.status === 403) {
        throw new Error('GitHub API 请求频率受限（每小时 60 次），请稍后再试');
      }
      throw new Error(`GitHub 接口返回 HTTP ${commitRes.status}`);
    }

    const commitData = await commitRes.json();
    const remoteSha = commitData.sha;
    const commitMessage = (commitData.commit && commitData.commit.message) ? commitData.commit.message.split('\n')[0] : '';
    const commitDate = (commitData.commit && commitData.commit.committer && commitData.commit.committer.date) || '';

    // 2. 拉取远程 package.json 获取版本号
    let remoteVersion = cfg.currentVersion;
    try {
      const pkgBuf = await this.fetchRawFileWithFallback(repo, remoteSha, 'package.json');
      const remotePkg = JSON.parse(pkgBuf.toString('utf-8'));
      if (remotePkg && remotePkg.version) remoteVersion = remotePkg.version;
    } catch (_) {}

    await this.saveState({ lastCheckedAt: new Date().toISOString() });

    // 判断是否有更新：远程版本号更高，或已记录过本地 SHA 且与远程不一致
    const versionNewer = this.compareSemver(remoteVersion, cfg.currentVersion) > 0;
    const shaDifferent = cfg.installedSha ? (cfg.installedSha !== remoteSha) : true;
    const hasUpdate = versionNewer || (cfg.installedSha ? shaDifferent : false);

    return {
      repo,
      branch,
      currentVersion: cfg.currentVersion,
      remoteVersion,
      localSha: cfg.installedSha,
      remoteSha,
      remoteShortSha: remoteSha ? remoteSha.slice(0, 7) : '',
      commitMessage,
      commitDate,
      hasUpdate,
      canForceSync: !cfg.installedSha || shaDifferent,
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

      emit({ phase: 'tree', percent: 15, message: '正在获取仓库文件清单...' });
      const treeUrl = `https://api.github.com/repos/${cleanRepo}/git/trees/${targetSha}?recursive=1`;
      const treeRes = await this.fetchWithTimeout(treeUrl, { Accept: 'application/vnd.github+json' }, 20000);
      if (!treeRes.ok) {
        throw new Error(`获取文件树失败 (HTTP ${treeRes.status})`);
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
      let skippedMainChanges = false;
      if (app.isPackaged) {
        filesToDownload = allBlobs.filter((p) => p.startsWith('src/renderer/'));
        skippedMainChanges = allBlobs.some((p) => p.startsWith('src/main/') || p.startsWith('src/preload/'));
      }

      const downloadedFiles = [];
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
