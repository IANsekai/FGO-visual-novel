const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const RESOURCE_MIGRATION_ENTRIES = ['assets', 'scripts', 'wars', 'catalog', 'manifest.json'];

async function pathExists(target) {
  try {
    await fsp.access(target);
    return true;
  } catch (_) {
    return false;
  }
}

function isNestedPath(parent, child) {
  const rel = path.relative(parent, child);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function comparablePath(target) {
  const resolved = path.resolve(target);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

async function collectTreeStats(targets) {
  let bytes = 0;
  let files = 0;
  const walk = async (target) => {
    let st;
    try {
      st = await fsp.stat(target);
    } catch (_) {
      return;
    }
    if (st.isFile()) {
      bytes += st.size;
      files += 1;
      return;
    }
    if (!st.isDirectory()) return;
    let entries = [];
    try {
      entries = await fsp.readdir(target, { withFileTypes: true });
    } catch (_) {
      return;
    }
    for (const entry of entries) {
      if (entry.name.endsWith('.tmp')) continue;
      await walk(path.join(target, entry.name));
    }
  };
  for (const target of targets) await walk(target);
  return { bytes, files };
}

// 只迁移离线资源，不改动 state/ 里的存档、设置和阅读进度。
async function migrateResourceData(sourceRoot, targetRoot, options = {}) {
  const { requireEmptyTarget = false } = options;
  const source = path.resolve(sourceRoot);
  const target = path.resolve(targetRoot);

  if (comparablePath(source) === comparablePath(target)) {
    return { migrated: false, reason: 'same-path', entries: [] };
  }
  if (isNestedPath(source, target) || isNestedPath(target, source)) {
    throw new Error('目标文件夹不能位于当前资源目录内部，也不能包含当前资源目录。');
  }
  if (path.dirname(target) === target) {
    throw new Error('不能直接使用磁盘根目录作为资源目录，请选择其中的空文件夹（如 D:\\FGO-VN-Data）。');
  }

  const entries = [];
  for (const name of RESOURCE_MIGRATION_ENTRIES) {
    if (await pathExists(path.join(source, name))) entries.push(name);
  }
  if (entries.length === 0) {
    return { migrated: false, reason: 'no-source-resources', entries: [] };
  }

  let targetExists = false;
  try {
    const st = await fsp.stat(target);
    if (!st.isDirectory()) {
      throw new Error('目标路径不是文件夹。');
    }
    targetExists = true;
  } catch (err) {
    if (err && err.code !== 'ENOENT') throw err;
  }

  if (targetExists) {
    const existing = await fsp.readdir(target);
    if (existing.length > 0) {
      if (requireEmptyTarget) {
        throw new Error('目标文件夹不是空的，请选择一个空文件夹（或新建文件夹）后再迁移。');
      }
      return { migrated: false, reason: 'target-not-empty', entries: [] };
    }
  }

  const sourceStats = await collectTreeStats(entries.map((name) => path.join(source, name)));
  const targetParent = path.dirname(target);
  if (!(await pathExists(targetParent))) {
    await fsp.mkdir(targetParent, { recursive: true });
  }

  try {
    const fsStats = await fsp.statfs(targetParent);
    const available = Number(fsStats.bavail) * Number(fsStats.bsize);
    if (Number.isFinite(available) && available > 0 && sourceStats.bytes > available) {
      throw new Error(`目标磁盘空间不足，至少需要 ${(sourceStats.bytes / 1024 / 1024).toFixed(1)} MB 可用空间。`);
    }
  } catch (err) {
    if (err && err.message && err.message.includes('空间不足')) throw err;
  }

  const staging = path.join(
    targetParent,
    `.${path.basename(target)}.migrating-${process.pid}-${Date.now()}`
  );
  await fsp.mkdir(staging, { recursive: true });
  let targetRemoved = false;

  try {
    for (const name of entries) {
      await fsp.cp(path.join(source, name), path.join(staging, name), {
        recursive: true,
        force: false,
        errorOnExist: true,
        preserveTimestamps: true
      });
    }

    const copiedStats = await collectTreeStats(entries.map((name) => path.join(staging, name)));
    if (copiedStats.bytes !== sourceStats.bytes || copiedStats.files !== sourceStats.files) {
      throw new Error('迁移校验失败：复制后的文件数量或大小与原资源不一致，已保留原文件。');
    }

    if (targetExists) {
      await fsp.rmdir(target);
      targetRemoved = true;
    }
    await fsp.rename(staging, target);
  } catch (err) {
    await fsp.rm(staging, { recursive: true, force: true }).catch(() => {});
    if (targetRemoved) {
      await fsp.mkdir(target, { recursive: true }).catch(() => {});
    }
    throw err;
  }

  let cleanupFailed = false;
  for (const name of entries) {
    try {
      await fsp.rm(path.join(source, name), { recursive: true, force: true });
    } catch (_) {
      cleanupFailed = true;
    }
  }

  return {
    migrated: true,
    source,
    target,
    entries,
    bytes: sourceStats.bytes,
    files: sourceStats.files,
    cleanupFailed
  };
}

class LocalStorageManager {
  constructor(dataDir, resourceDir = dataDir) {
    this.dataDir = path.resolve(dataDir);
    this.resourceDir = path.resolve(resourceDir || dataDir);
    this._setPaths();

    this._faceOffsetWriteTimer = null;
    this._faceOffsetsCache = null;
  }

  _setPaths() {
    const resourceDir = this.resourceDir;
    this.dirs = {
      catalog: path.join(resourceDir, 'catalog'),
      wars: path.join(resourceDir, 'wars'),
      scripts: path.join(resourceDir, 'scripts'),
      assets: path.join(resourceDir, 'assets'),
      back: path.join(resourceDir, 'assets', 'Back'),
      chara: path.join(resourceDir, 'assets', 'CharaFigure'),
      bgm: path.join(resourceDir, 'assets', 'Bgm'),
      images: path.join(resourceDir, 'assets', 'Image'),
      movies: path.join(resourceDir, 'assets', 'Movie'),
      state: path.join(this.dataDir, 'state')
    };

    this.paths = {
      manifest: path.join(resourceDir, 'manifest.json'),
      bgmCatalog: path.join(this.dirs.catalog, 'nice_bgm.json'),
      warCatalog: path.join(this.dirs.catalog, 'basic_war.json'),
      settings: path.join(this.dirs.state, 'settings.json'),
      saves: path.join(this.dirs.state, 'saves.json'),
      readingProgress: path.join(this.dirs.state, 'reading_progress.json'),
      faceOffsets: path.join(this.dirs.state, 'face_offsets.json')
    };
  }

  setResourceDir(resourceDir) {
    this.resourceDir = path.resolve(resourceDir);
    this._setPaths();
  }

  ensureDirsSync() {
    for (const dir of Object.values(this.dirs)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  resolveDataPath(relPath) {
    const normalized = String(relPath || '').replace(/^\/+/, '').replace(/\\/g, '/');
    const isResource = normalized === 'manifest.json'
      || ['assets', 'scripts', 'wars', 'catalog'].some((name) => normalized === name || normalized.startsWith(`${name}/`));
    const baseDir = isResource ? this.resourceDir : this.dataDir;
    const full = path.resolve(baseDir, normalized);
    const rootWithSep = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;
    if (full !== baseDir && !full.startsWith(rootWithSep)) {
      throw new Error('Invalid data path');
    }
    return full;
  }

  async readJson(filePath, fallback = null) {
    try {
      const raw = await fsp.readFile(filePath, 'utf-8');
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  async writeJsonAtomic(filePath, data) {
    await fsp.mkdir(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 6)}.tmp`;
    await fsp.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    await fsp.rename(tmpPath, filePath);
  }

  async getManifest() {
    const data = await this.readJson(this.paths.manifest, null);
    if (data && typeof data === 'object' && data.chapters) return data;
    return { version: 1, chapters: {} };
  }

  async saveManifest(manifest) {
    await this.writeJsonAtomic(this.paths.manifest, manifest);
  }

  async getSettings() {
    const defaults = {
      warId: 101,
      questIdx: 0,
      stepPtr: 0,
      masterName: '藤丸立香',
      bgmVolume: 0.45,
      bgmMuted: false,
      voiceVolume: 0.85,
      voiceMuted: false,
      continuousMode: true,
      faceCompositing: true,
      offlineOnly: false,
      updateRepo: 'IANsekai/FGO-visual-novel',
      updateBranch: 'new-test'
    };
    const saved = await this.readJson(this.paths.settings, {});
    const safeSaved = { ...(saved || {}) };
    delete safeSaved.resourceDir;
    return { ...defaults, ...safeSaved, resourceDir: this.resourceDir };
  }

  async updateSettings(patch) {
    const current = await this.getSettings();
    const next = { ...current, ...(patch || {}) };
    if (!patch || patch.resourceDir === undefined) {
      // 平时保存音量等设置时，不要让本次临时回退目录覆盖用户已配置的资源路径。
      const rawSaved = await this.readJson(this.paths.settings, {});
      if (rawSaved && typeof rawSaved.resourceDir === 'string' && rawSaved.resourceDir.trim()) {
        next.resourceDir = rawSaved.resourceDir;
      } else {
        delete next.resourceDir;
      }
    }
    await this.writeJsonAtomic(this.paths.settings, next);
    return { ...next, resourceDir: this.resourceDir };
  }

  async getSaves() {
    const data = await this.readJson(this.paths.saves, null);
    if (data && typeof data === 'object') {
      return {
        version: 1,
        autoSave: data.autoSave || null,
        quickSave: data.quickSave || null,
        slots: data.slots && typeof data.slots === 'object' ? data.slots : {}
      };
    }
    return { version: 1, autoSave: null, quickSave: null, slots: {} };
  }

  async saveSlot(slotKey, record) {
    const saves = await this.getSaves();
    const enriched = {
      ...record,
      savedAt: record.savedAt || new Date().toISOString()
    };

    if (slotKey === 'auto') saves.autoSave = enriched;
    else if (slotKey === 'quick') saves.quickSave = enriched;
    else {
      const k = String(slotKey);
      saves.slots[k] = { ...enriched, slotId: k };
    }

    await this.writeJsonAtomic(this.paths.saves, saves);
    return saves;
  }

  async updateSaveNote(slotKey, note) {
    const saves = await this.getSaves();
    const cleanNote = String(note || '').trim().slice(0, 60);
    if (slotKey === 'quick' && saves.quickSave) saves.quickSave.note = cleanNote;
    else if (saves.slots[String(slotKey)]) saves.slots[String(slotKey)].note = cleanNote;
    await this.writeJsonAtomic(this.paths.saves, saves);
    return saves;
  }

  async deleteSaveSlot(slotKey) {
    const saves = await this.getSaves();
    if (slotKey === 'quick') saves.quickSave = null;
    else if (slotKey === 'auto') saves.autoSave = null;
    else delete saves.slots[String(slotKey)];
    await this.writeJsonAtomic(this.paths.saves, saves);
    return saves;
  }

  async getReadingProgress() {
    const data = await this.readJson(this.paths.readingProgress, null);
    return data && typeof data === 'object' ? data : {};
  }

  async updateChapterProgress(warId, patch) {
    const all = await this.getReadingProgress();
    const key = String(Number(warId));
    const prev = all[key] || {
      warId: Number(warId),
      warName: '',
      lastQuestIdx: 0,
      lastQuestId: null,
      lastStepPtr: 0,
      lastQuestName: '',
      lastQuestSectionLabel: null,
      totalQuests: 0,
      totalSections: 0,
      completedSections: 0,
      completedQuestIds: [],
      updatedAt: null
    };

    const mergedCompleted = new Set(prev.completedQuestIds || []);
    if (Array.isArray(patch.addCompletedQuestIds)) {
      for (const qid of patch.addCompletedQuestIds) {
        if (qid !== undefined && qid !== null) mergedCompleted.add(Number(qid));
      }
    }

    all[key] = {
      ...prev,
      warName: patch.warName || prev.warName,
      lastQuestIdx: patch.lastQuestIdx !== undefined ? patch.lastQuestIdx : prev.lastQuestIdx,
      lastQuestId: patch.lastQuestId !== undefined ? patch.lastQuestId : prev.lastQuestId,
      lastStepPtr: patch.lastStepPtr !== undefined ? patch.lastStepPtr : prev.lastStepPtr,
      lastQuestName: patch.lastQuestName !== undefined ? patch.lastQuestName : prev.lastQuestName,
      lastQuestSectionLabel: patch.lastQuestSectionLabel !== undefined ? patch.lastQuestSectionLabel : prev.lastQuestSectionLabel,
      totalQuests: patch.totalQuests !== undefined ? patch.totalQuests : prev.totalQuests,
      totalSections: patch.totalSections !== undefined ? patch.totalSections : prev.totalSections,
      completedSections: patch.completedSections !== undefined ? patch.completedSections : prev.completedSections,
      completedQuestIds: [...mergedCompleted],
      updatedAt: new Date().toISOString()
    };

    await this.writeJsonAtomic(this.paths.readingProgress, all);
    return all;
  }

  async getFaceOffsets() {
    if (this._faceOffsetsCache) return this._faceOffsetsCache;
    const loaded = await this.readJson(this.paths.faceOffsets, {});
    this._faceOffsetsCache = loaded && typeof loaded === 'object' ? loaded : {};
    return this._faceOffsetsCache;
  }

  async saveFaceOffset(assetId, entry) {
    const cache = await this.getFaceOffsets();
    cache[String(assetId)] = entry;
    if (this._faceOffsetWriteTimer) clearTimeout(this._faceOffsetWriteTimer);
    this._faceOffsetWriteTimer = setTimeout(() => {
      this.writeJsonAtomic(this.paths.faceOffsets, cache).catch((err) => {
        console.warn('保存 face_offsets.json 失败:', err);
      });
    }, 350);
    return true;
  }

  getWarFilePath(warId) {
    return path.join(this.dirs.wars, `war_${Number(warId)}.json`);
  }

  getScriptFilePath(scriptId) {
    const safeId = String(scriptId).replace(/[^A-Za-z0-9_-]/g, '');
    return path.join(this.dirs.scripts, `${safeId}.txt`);
  }

  async getLocalWar(warId) {
    return this.readJson(this.getWarFilePath(warId), null);
  }

  async getLocalScript(scriptId) {
    try {
      return await fsp.readFile(this.getScriptFilePath(scriptId), 'utf-8');
    } catch (_) {
      return null;
    }
  }

  async getLocalVoiceIndex(scriptId) {
    const id = String(scriptId || '').trim();
    if (!/^[A-Za-z0-9_-]+$/.test(id)) return null;
    try {
      return await this.readJson(
        this.resolveDataPath(`assets/Voice/index/${id}.json`),
        null
      );
    } catch (_) {
      return null;
    }
  }

  async getLocalBgmCatalog() {
    return this.readJson(this.paths.bgmCatalog, null);
  }

  async getLocalWarCatalog() {
    return this.readJson(this.paths.warCatalog, null);
  }

  async saveLocalWarCatalog(list) {
    await this.writeJsonAtomic(this.paths.warCatalog, list);
  }

  async getLocalAssetIndex() {
    const result = [];
    const scan = async (dir, prefix) => {
      let entries = [];
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch (_) {
        return;
      }
      for (const ent of entries) {
        if (ent.name.endsWith('.tmp')) continue;
        const full = path.join(dir, ent.name);
        const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
        if (ent.isDirectory()) await scan(full, rel);
        else if (ent.isFile()) result.push(rel);
      }
    };
    await scan(this.dirs.assets, '');
    return result;
  }

  async getDiskStats() {
    const calcDirSize = async (dir) => {
      let total = 0;
      let count = 0;
      const walk = async (cur) => {
        let entries = [];
        try {
          entries = await fsp.readdir(cur, { withFileTypes: true });
        } catch (_) {
          return;
        }
        for (const ent of entries) {
          const full = path.join(cur, ent.name);
          if (ent.isDirectory()) await walk(full);
          else if (ent.isFile() && !ent.name.endsWith('.tmp')) {
            try {
              const st = await fsp.stat(full);
              total += st.size;
              count += 1;
            } catch (_) {}
          }
        }
      };
      await walk(dir);
      return { bytes: total, files: count };
    };

    const [assets, wars, scripts, back, chara, bgm, images, movies] = await Promise.all([
      calcDirSize(this.dirs.assets),
      calcDirSize(this.dirs.wars),
      calcDirSize(this.dirs.scripts),
      calcDirSize(this.dirs.back),
      calcDirSize(this.dirs.chara),
      calcDirSize(this.dirs.bgm),
      calcDirSize(this.dirs.images),
      calcDirSize(this.dirs.movies)
    ]);

    return {
      dataDir: this.dataDir,
      stateDir: this.dataDir,
      resourceDir: this.resourceDir,
      totalBytes: wars.bytes + scripts.bytes + assets.bytes,
      totalFiles: wars.files + scripts.files + assets.files,
      breakdown: { wars, scripts, assets, back, chara, bgm, images, movies }
    };
  }

  async deleteChapter(warId) {
    const key = String(Number(warId));
    const manifest = await this.getManifest();
    const target = manifest.chapters[key];
    if (!target) return { deletedFiles: 0, freedBytes: 0 };

    delete manifest.chapters[key];

    const keepPaths = new Set();
    for (const ch of Object.values(manifest.chapters)) {
      for (const rel of (ch.files || [])) keepPaths.add(rel);
    }

    let deletedFiles = 0;
    let freedBytes = 0;

    for (const rel of (target.files || [])) {
      if (keepPaths.has(rel)) continue;
      try {
        const full = this.resolveDataPath(rel);
        const st = await fsp.stat(full);
        await fsp.unlink(full);
        deletedFiles += 1;
        freedBytes += st.size;
      } catch (_) {}
    }

    try {
      const charaSubs = await fsp.readdir(this.dirs.chara, { withFileTypes: true });
      for (const ent of charaSubs) {
        if (ent.isDirectory()) {
          const subPath = path.join(this.dirs.chara, ent.name);
          const inside = await fsp.readdir(subPath);
          if (inside.length === 0) await fsp.rmdir(subPath);
        }
      }
    } catch (_) {}

    await this.saveManifest(manifest);
    return { deletedFiles, freedBytes };
  }
}

module.exports = { LocalStorageManager, migrateResourceData, RESOURCE_MIGRATION_ENTRIES };
