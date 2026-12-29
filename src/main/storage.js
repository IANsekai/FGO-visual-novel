const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

class LocalStorageManager {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.dirs = {
      root: dataDir,
      catalog: path.join(dataDir, 'catalog'),
      wars: path.join(dataDir, 'wars'),
      scripts: path.join(dataDir, 'scripts'),
      assets: path.join(dataDir, 'assets'),
      back: path.join(dataDir, 'assets', 'Back'),
      chara: path.join(dataDir, 'assets', 'CharaFigure'),
      bgm: path.join(dataDir, 'assets', 'Bgm'),
      state: path.join(dataDir, 'state')
    };

    this.paths = {
      manifest: path.join(dataDir, 'manifest.json'),
      bgmCatalog: path.join(this.dirs.catalog, 'nice_bgm.json'),
      warCatalog: path.join(this.dirs.catalog, 'basic_war.json'),
      settings: path.join(this.dirs.state, 'settings.json'),
      saves: path.join(this.dirs.state, 'saves.json'),
      readingProgress: path.join(this.dirs.state, 'reading_progress.json'),
      faceOffsets: path.join(this.dirs.state, 'face_offsets.json')
    };

    this._faceOffsetWriteTimer = null;
    this._faceOffsetsCache = null;
  }

  ensureDirsSync() {
    for (const dir of Object.values(this.dirs)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  resolveDataPath(relPath) {
    const normalized = String(relPath || '').replace(/^\/+/, '').replace(/\\/g, '/');
    const full = path.resolve(this.dataDir, normalized);
    const rootWithSep = this.dataDir.endsWith(path.sep) ? this.dataDir : this.dataDir + path.sep;
    if (full !== this.dataDir && !full.startsWith(rootWithSep)) {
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

  // -----------------------------------------
  // Manifest（已下载章节清单与引用计数）
  // -----------------------------------------
  async getManifest() {
    const data = await this.readJson(this.paths.manifest, null);
    if (data && typeof data === 'object' && data.chapters) {
      return data;
    }
    return { version: 1, chapters: {} };
  }

  async saveManifest(manifest) {
    await this.writeJsonAtomic(this.paths.manifest, manifest);
  }

  // -----------------------------------------
  // Settings（全局偏好设置）
  // -----------------------------------------
  async getSettings() {
    const defaults = {
      warId: 101,
      questIdx: 0,
      stepPtr: 0,
      masterName: '藤丸立香',
      bgmVolume: 0.45,
      bgmMuted: false,
      continuousMode: true,
      faceCompositing: true,
      offlineOnly: false
    };
    const saved = await this.readJson(this.paths.settings, {});
    return { ...defaults, ...(saved || {}) };
  }

  async updateSettings(patch) {
    const current = await this.getSettings();
    const next = { ...current, ...(patch || {}) };
    await this.writeJsonAtomic(this.paths.settings, next);
    return next;
  }

  // -----------------------------------------
  // Saves（视觉小说多槽位存档：自动存档 + 快速存档 + 12 手动槽）
  // -----------------------------------------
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

    if (slotKey === 'auto') {
      saves.autoSave = enriched;
    } else if (slotKey === 'quick') {
      saves.quickSave = enriched;
    } else {
      const k = String(slotKey);
      saves.slots[k] = { ...enriched, slotId: k };
    }

    await this.writeJsonAtomic(this.paths.saves, saves);
    return saves;
  }

  async updateSaveNote(slotKey, note) {
    const saves = await this.getSaves();
    const cleanNote = String(note || '').trim().slice(0, 60);
    if (slotKey === 'quick' && saves.quickSave) {
      saves.quickSave.note = cleanNote;
    } else if (saves.slots[String(slotKey)]) {
      saves.slots[String(slotKey)].note = cleanNote;
    }
    await this.writeJsonAtomic(this.paths.saves, saves);
    return saves;
  }

  async deleteSaveSlot(slotKey) {
    const saves = await this.getSaves();
    if (slotKey === 'quick') {
      saves.quickSave = null;
    } else if (slotKey === 'auto') {
      saves.autoSave = null;
    } else {
      delete saves.slots[String(slotKey)];
    }
    await this.writeJsonAtomic(this.paths.saves, saves);
    return saves;
  }

  // -----------------------------------------
  // Reading Progress（跨会话各章节阅读进度记录）
  // -----------------------------------------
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
      lastStepPtr: 0,
      lastQuestName: '',
      totalQuests: 0,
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
      lastStepPtr: patch.lastStepPtr !== undefined ? patch.lastStepPtr : prev.lastStepPtr,
      lastQuestName: patch.lastQuestName !== undefined ? patch.lastQuestName : prev.lastQuestName,
      totalQuests: patch.totalQuests !== undefined ? patch.totalQuests : prev.totalQuests,
      completedQuestIds: [...mergedCompleted],
      updatedAt: new Date().toISOString()
    };

    await this.writeJsonAtomic(this.paths.readingProgress, all);
    return all;
  }

  // -----------------------------------------
  // Face Offsets（持久化表情拼脸坐标缓存）
  // -----------------------------------------
  async getFaceOffsets() {
    if (this._faceOffsetsCache) return this._faceOffsetsCache;
    const loaded = await this.readJson(this.paths.faceOffsets, {});
    this._faceOffsetsCache = loaded && typeof loaded === 'object' ? loaded : {};
    return this._faceOffsetsCache;
  }

  async saveFaceOffset(assetId, entry) {
    const cache = await this.getFaceOffsets();
    cache[String(assetId)] = entry;
    if (this._faceOffsetWriteTimer) {
      clearTimeout(this._faceOffsetWriteTimer);
    }
    this._faceOffsetWriteTimer = setTimeout(() => {
      this.writeJsonAtomic(this.paths.faceOffsets, cache).catch((err) => {
        console.warn('保存 face_offsets.json 失败:', err);
      });
    }, 350);
    return true;
  }

  // -----------------------------------------
  // 章节、全服目录、剧本、BGM 目录本地读写
  // -----------------------------------------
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
        if (ent.isDirectory()) {
          await scan(full, rel);
        } else if (ent.isFile()) {
          result.push(rel);
        }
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
          if (ent.isDirectory()) {
            await walk(full);
          } else if (ent.isFile() && !ent.name.endsWith('.tmp')) {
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

    const [wars, scripts, back, chara, bgm] = await Promise.all([
      calcDirSize(this.dirs.wars),
      calcDirSize(this.dirs.scripts),
      calcDirSize(this.dirs.back),
      calcDirSize(this.dirs.chara),
      calcDirSize(this.dirs.bgm)
    ]);

    return {
      dataDir: this.dataDir,
      totalBytes: wars.bytes + scripts.bytes + back.bytes + chara.bytes + bgm.bytes,
      totalFiles: wars.files + scripts.files + back.files + chara.files + bgm.files,
      breakdown: { wars, scripts, back, chara, bgm }
    };
  }

  async deleteChapter(warId) {
    const key = String(Number(warId));
    const manifest = await this.getManifest();
    const target = manifest.chapters[key];
    if (!target) {
      return { deletedFiles: 0, freedBytes: 0 };
    }

    delete manifest.chapters[key];

    const keepPaths = new Set();
    for (const ch of Object.values(manifest.chapters)) {
      for (const rel of (ch.files || [])) {
        keepPaths.add(rel);
      }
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
          if (inside.length === 0) {
            await fsp.rmdir(subPath);
          }
        }
      }
    } catch (_) {}

    await this.saveManifest(manifest);
    return { deletedFiles, freedBytes };
  }
}

module.exports = { LocalStorageManager };
