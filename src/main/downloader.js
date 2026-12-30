const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { net } = require('electron');

const API_BASE = 'https://api.atlasacademy.io/nice/CN';
const BGM_EXPORT_CN = 'https://api.atlasacademy.io/export/CN/nice_bgm.json';
const WAR_EXPORT_CN = 'https://api.atlasacademy.io/export/CN/basic_war.json';
const ASSET_CN = 'https://static.atlasacademy.io/CN';
const ASSET_JP = 'https://static.atlasacademy.io/JP';
// CN 1098307500's merged sheet has face cells that do not match the shared
// CN/JP metadata; the JP sheet aligns. Avoid re-downloading the broken file.
const JP_PREFERRED_CHARACTER_FIGURES = new Set(['1098307500']);
// new-test 主线专用分支保留的主线物语章节；其余活动/支线不再同步或下载。
const MAIN_INTERLUDE_WAR_IDS = new Set([310, 309, 307, 9136, 9088, 8357, 9145, 8373, 8385, 9109]);

/**
 * Atlas 的语音目录并不是直接用剧本里的名称：普通 voice 需要按资源 ID
 * 推导 sheet 和 cue，tVoice 则直接给出 sheet + cue。规则与参考阅读器一致。
 */
function mapVoiceCue(rawName) {
  const name = String(rawName || '').trim().replace(/^"(.*)"$/, '$1');
  const parts = name.split('_');
  if (parts.length < 3) return null;
  if (parts[0] === 'NP') {
    return { sheet: `NoblePhantasm_${parts[1]}`, cue: name };
  }
  const servantId = parts[0];
  const cue = name.split('_').slice(1).join('_');
  const head = parts[2];
  if (head.length === 4 && ['B05', 'B06', 'B07', 'B80', 'B81', 'B82'].includes(head.slice(0, 3))) {
    return { sheet: `NoblePhantasm_${servantId}`, cue };
  }
  if (head.startsWith('B')) return { sheet: `Servants_${servantId}`, cue };
  return { sheet: `ChrVoice_${servantId}`, cue };
}

function extractScriptAssets(rawText) {
  const backs = new Set();
  const charas = new Set();
  const bgms = new Set();
  const images = new Set();
  const movies = new Set();
  const sounds = new Set();
  const soundSheets = new Map();
  const voices = new Set();
  const voiceCues = new Map();

  const regex = /\[([^\]]+)\]/g;
  let match;
  while ((match = regex.exec(rawText)) !== null) {
    const content = match[1].trim();
    if (!content) continue;
    const parts = content.split(/\s+/);
    const cmd = parts[0];
    const args = parts.slice(1);

    if (cmd === 'scene' && args[0]) {
      const sceneId = args[0].trim();
      if (sceneId !== '10000' && sceneId !== '10001' && /^[A-Za-z0-9_-]+$/.test(sceneId)) {
        backs.add(sceneId);
      }
    } else if (cmd === 'charaSet' && args.length >= 2) {
      if (/^\d+$/.test(args[1])) {
        charas.add(args[1]);
      }
    } else if (cmd === 'charaChange' && args.length >= 2) {
      if (/^\d+$/.test(args[1])) {
        charas.add(args[1]);
      }
    } else if (cmd === 'bgm' && args[0]) {
      const track = args[0].trim();
      if (track && track.toLowerCase() !== 'stop') {
        bgms.add(track);
      }
    } else if (cmd === 'sceneSet' && args.length >= 2) {
      const sceneId = args[1].trim();
      if (sceneId && sceneId !== '10000' && sceneId !== '10001' && /^[A-Za-z0-9_.-]+$/.test(sceneId)) {
        backs.add(sceneId);
      }
    } else if (cmd === 'imageSet' && args.length >= 2) {
      const imageName = args[1].trim();
      if (imageName && /^[A-Za-z0-9_.-]+$/.test(imageName)) {
        images.add(imageName);
      }
    } else if ((cmd === 'movie' || cmd === 'criMovie') && args[0]) {
      const movieName = args[0].trim();
      if (movieName && /^[A-Za-z0-9_.-]+$/.test(movieName)) {
        movies.add(movieName);
      }
    } else if (/^(se|cueSe)(Loop|Continue)?$/.test(cmd)) {
      if (cmd.startsWith('cueSe')) {
        const sheet = args[0] && args[0].trim();
        const cue = args[1] && args[1].trim();
        if (sheet && cue && /^[A-Za-z0-9_.-]+$/.test(cue)) {
          sounds.add(cue);
          if (!soundSheets.has(cue)) soundSheets.set(cue, new Set());
          soundSheets.get(cue).add(sheet);
        }
      } else {
        const soundName = args[0] && args[0].trim();
        if (soundName && /^[A-Za-z0-9_.-]+$/.test(soundName)) sounds.add(soundName);
      }
    } else if (cmd === 'voice' && args[0]) {
      const voiceName = args[0].trim();
      if (voiceName && /^[A-Za-z0-9_.-]+$/.test(voiceName)) voices.add(voiceName);
    } else if ((cmd === 'tVoice' || cmd === 'tVoiceUser') && args.length >= 2) {
      const sheet = args[0] && args[0].trim();
      const cue = args[1] && args[1].trim();
      if (sheet && cue && /^[A-Za-z0-9_.-]+$/.test(sheet) && /^[A-Za-z0-9_.-]+$/.test(cue)) {
        voiceCues.set(`${sheet}/${cue}`, { sheet, cue });
      }
    } else if (cmd === 'jingle' && args[0]) {
      const track = args[0].trim();
      if (track && track.toLowerCase() !== 'stop') bgms.add(track);
    }
  }

  return { backs, charas, bgms, images, movies, sounds, soundSheets, voices, voiceCues };
}

function classifyWarEntry(war) {
  const id = Number(war.id);
  const flags = Array.isArray(war.flags) ? war.flags : [];
  const isMainFlag = flags.includes('mainScenario');

  if (id >= 100 && id <= 199) return { category: 'part1', isMain: true };
  if (id >= 200 && id <= 299) return { category: 'part15', isMain: true };
  if (id >= 300 && id <= 399) return { category: 'part2', isMain: true };
  if ((id >= 400 && id <= 499) || (isMainFlag && id < 1000)) {
    return { category: 'ordeal', isMain: true };
  }
  if (isMainFlag) {
    return { category: 'ordeal', isMain: true };
  }
  return { category: 'event', isMain: false };
}

class ChapterDownloader {
  constructor(storage) {
    this.storage = storage;
    this.activeJobs = new Map(); // warIdStr -> { controller, cancelled }
    this.bgmCatalogMap = null;
    this.batchState = {
      active: false,
      cancelled: false,
      totalCount: 0,
      completedCount: 0,
      failedCount: 0,
      skippedCount: 0,
      currentWarId: null,
      queue: []
    };
  }

  getBatchState() {
    return { ...this.batchState, queue: [...this.batchState.queue] };
  }

  isDownloading(warId) {
    return this.activeJobs.has(String(Number(warId)));
  }

  isBusy() {
    return this.activeJobs.size > 0 || Boolean(this.batchState && this.batchState.active);
  }

  cancel(warId) {
    const key = String(Number(warId));
    const job = this.activeJobs.get(key);
    if (!job) return false;
    job.cancelled = true;
    try {
      job.controller.abort();
    } catch (_) {}
    return true;
  }

  cancelAll() {
    this.batchState.cancelled = true;
    this.batchState.queue = [];
    for (const job of this.activeJobs.values()) {
      job.cancelled = true;
      try {
        job.controller.abort();
      } catch (_) {}
    }
    return true;
  }

  async fetchWithTimeout(url, signal, timeoutMs = 25000) {
    const timeoutCtrl = new AbortController();
    const timer = setTimeout(() => timeoutCtrl.abort(), timeoutMs);

    const onParentAbort = () => timeoutCtrl.abort();
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        throw new Error('ABORTED');
      }
      signal.addEventListener('abort', onParentAbort, { once: true });
    }

    try {
      return await net.fetch(url, { signal: timeoutCtrl.signal });
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onParentAbort);
    }
  }

  // 拉取全服所有章节目录（主线 + 奏章 + 活动）并持久化本地
  async syncWarCatalog() {
    const res = await this.fetchWithTimeout(WAR_EXPORT_CN, null, 30000);
    if (!res.ok) {
      throw new Error(`拉取全章节目录失败 (HTTP ${res.status})`);
    }
    const rawList = await res.json();
    const cleaned = [];
    const seen = new Set();

    for (const w of rawList) {
      if (!w || !w.id) continue;
      const id = Number(w.id);
      // 排除迦勒底之门(9999)与无名称占位节点
      if (id === 9999 || id <= 0) continue;
      const name = String(w.name || '').trim();
      const longName = String(w.longName || name).replace(/\n/g, ' ').trim();
      if (!name && !longName) continue;
      if (seen.has(id)) continue;
      seen.add(id);

      let { category, isMain } = classifyWarEntry(w);
      if (!isMain && !MAIN_INTERLUDE_WAR_IDS.has(id)) continue;
      if (!isMain && MAIN_INTERLUDE_WAR_IDS.has(id)) category = 'interlude';
      cleaned.push({
        id,
        name: name || longName,
        longName: longName || name,
        age: String(w.age || '').trim(),
        category,
        isMain
      });
    }

    // 主线按 ID 升序排列，活动按 ID 降序（最新活动靠前）
    const mains = cleaned.filter((c) => c.isMain).sort((a, b) => a.id - b.id);
    const events = cleaned.filter((c) => !c.isMain).sort((a, b) => b.id - a.id);
    const ordered = [...mains, ...events];

    await this.storage.saveLocalWarCatalog(ordered);
    return ordered;
  }

  async ensureBgmCatalog(signal) {
    let list = await this.storage.getLocalBgmCatalog();
    if (!list) {
      try {
        const res = await this.fetchWithTimeout(BGM_EXPORT_CN, signal, 25000);
        if (res.ok) {
          list = await res.json();
          await this.storage.writeJsonAtomic(this.storage.paths.bgmCatalog, list);
        }
      } catch (e) {
        if (signal && signal.aborted) throw new Error('ABORTED');
        console.warn('拉取 nice_bgm.json 失败，将继续使用直连音频路径:', e.message);
      }
    }

    const map = new Map();
    if (Array.isArray(list)) {
      for (const item of list) {
        if (item && item.fileName) {
          map.set(String(item.fileName).toUpperCase(), {
            name: item.name || item.originalName || item.fileName,
            fileName: item.fileName,
            audioAsset: item.audioAsset || null
          });
        }
      }
    }
    this.bgmCatalogMap = map;
    return map;
  }

  async fileExistsNonEmpty(fullPath) {
    try {
      const st = await fsp.stat(fullPath);
      return st.isFile() && st.size > 0;
    } catch (_) {
      return false;
    }
  }

  async downloadFileWithFallback(urls, relPath, signal) {
    const fullPath = this.storage.resolveDataPath(relPath);
    if (await this.fileExistsNonEmpty(fullPath)) {
      const st = await fsp.stat(fullPath);
      return { status: 'skipped', bytes: st.size, relPath };
    }

    await fsp.mkdir(path.dirname(fullPath), { recursive: true });
    let lastError = null;

    for (const url of urls) {
      if (signal && signal.aborted) throw new Error('ABORTED');
      try {
        const res = await this.fetchWithTimeout(url, signal, 30000);
        if (!res.ok) {
          lastError = new Error(`HTTP ${res.status}`);
          continue;
        }
        const arrayBuf = await res.arrayBuffer();
        const buf = Buffer.from(arrayBuf);
        if (buf.length === 0) {
          lastError = new Error('Empty body');
          continue;
        }
        const tmpPath = `${fullPath}.${process.pid}.${Date.now()}.tmp`;
        await fsp.writeFile(tmpPath, buf);
        await fsp.rename(tmpPath, fullPath);
        return { status: 'downloaded', bytes: buf.length, relPath };
      } catch (err) {
        if (signal && signal.aborted) throw new Error('ABORTED');
        lastError = err;
      }
    }

    return { status: 'failed', bytes: 0, relPath, error: lastError ? lastError.message : 'Unknown error' };
  }

  async runConcurrent(tasks, concurrency, job, onTaskDone) {
    let cursor = 0;
    const workers = [];
    const workerCount = Math.min(concurrency, Math.max(1, tasks.length));

    const runWorker = async () => {
      while (cursor < tasks.length) {
        if (job.cancelled) return;
        const idx = cursor++;
        const task = tasks[idx];
        try {
          const result = await task();
          if (onTaskDone) onTaskDone(result, idx);
        } catch (err) {
          if (err && err.message === 'ABORTED') return;
          if (onTaskDone) onTaskDone({ status: 'failed', bytes: 0, error: err.message }, idx);
        }
      }
    };

    for (let i = 0; i < workerCount; i++) {
      workers.push(runWorker());
    }
    await Promise.all(workers);
  }

  async downloadChapter(warId, onProgress) {
    const numWarId = Number(warId);
    const key = String(numWarId);
    if (this.activeJobs.has(key)) {
      throw new Error('该章节正在下载中');
    }

    const controller = new AbortController();
    const job = { controller, cancelled: false };
    this.activeJobs.set(key, job);

    const emit = (payload) => {
      if (onProgress) {
        onProgress({ warId: numWarId, ...payload });
      }
    };

    try {
      emit({ phase: 'metadata', message: '正在同步 BGM 目录与章节元数据...', percent: 2 });
      const bgmMap = await this.ensureBgmCatalog(controller.signal);

      const warRes = await this.fetchWithTimeout(`${API_BASE}/war/${numWarId}`, controller.signal, 25000);
      if (!warRes.ok) {
        throw new Error(`拉取章节 war/${numWarId} 失败 (HTTP ${warRes.status})`);
      }
      const war = await warRes.json();
      const warEntry = classifyWarEntry(war);
      if (!warEntry.isMain && !MAIN_INTERLUDE_WAR_IDS.has(numWarId)) {
        throw new Error('当前主线专用客户端不支持下载活动或支线章节。');
      }
      const warRelPath = `wars/war_${numWarId}.json`;
      await this.storage.writeJsonAtomic(this.storage.resolveDataPath(warRelPath), war);

      const mainQuests = [];
      const scriptMap = new Map();
      for (const spot of (war.spots || [])) {
        for (const q of (spot.quests || [])) {
          if (q.type === 'main' && q.phaseScripts && q.phaseScripts.length > 0) {
            mainQuests.push(q);
            for (const p of q.phaseScripts) {
              for (const sc of (p.scripts || [])) {
                if (sc.scriptId && sc.script && !scriptMap.has(String(sc.scriptId))) {
                  scriptMap.set(String(sc.scriptId), sc.script);
                }
              }
            }
          }
        }
      }

      if (scriptMap.size === 0) {
        const parentWarId = Number(war.parentWarId) || 0;
        const targetQuestId = Number(war.lastQuestId) || 0;
        if (parentWarId > 0 && targetQuestId > 0) {
          throw new Error(
            `war/${numWarId} 是章节入口节点，本身没有独立关卡；实际剧情在 war/${parentWarId} 的 quest ${targetQuestId}，请下载并阅读父章节。`
          );
        }
        throw new Error(`war/${numWarId} 不包含主线剧情脚本`);
      }

      const scriptEntries = [...scriptMap.entries()];
      let scriptsDone = 0;
      let scriptsFailed = 0;
      let totalBytes = 0;
      const chapterFiles = new Set([warRelPath]);

      const allBacks = new Set();
      const allCharas = new Set();
      const allBgms = new Set();
      const allImages = new Set();
      const allMovies = new Set();
      const allSounds = new Map();
      const allVoices = new Set();
      const allVoiceCues = new Map();

      emit({
        phase: 'scripts',
        message: `正在下载剧情剧本 (0/${scriptEntries.length})...`,
        current: 0,
        total: scriptEntries.length,
        percent: 5
      });

      const scriptTasks = scriptEntries.map(([scriptId, scriptUrl]) => async () => {
        const safeId = String(scriptId).replace(/[^A-Za-z0-9_-]/g, '');
        const relPath = `scripts/${safeId}.txt`;
        const res = await this.downloadFileWithFallback([scriptUrl], relPath, controller.signal);
        if (res.status !== 'failed') {
          chapterFiles.add(relPath);
          const rawText = await this.storage.getLocalScript(safeId);
          if (rawText) {
            const deps = extractScriptAssets(rawText);
            deps.backs.forEach((b) => allBacks.add(b));
            deps.charas.forEach((c) => allCharas.add(c));
            deps.bgms.forEach((m) => allBgms.add(m));
            deps.images.forEach((img) => allImages.add(img));
            deps.movies.forEach((movie) => allMovies.add(movie));
            deps.sounds.forEach((name) => {
              if (!allSounds.has(name)) allSounds.set(name, new Set());
              const sheets = deps.soundSheets.get(name);
              if (sheets) sheets.forEach((sheet) => allSounds.get(name).add(sheet));
            });
            deps.voices.forEach((name) => allVoices.add(name));
            deps.voiceCues.forEach((item, key) => allVoiceCues.set(key, item));
          }
        }
        return res;
      });

      await this.runConcurrent(scriptTasks, 6, job, (res) => {
        scriptsDone += 1;
        if (res.status === 'failed') scriptsFailed += 1;
        totalBytes += res.bytes || 0;
        const pct = 5 + Math.round((scriptsDone / scriptEntries.length) * 15);
        emit({
          phase: 'scripts',
          message: `下载并扫描剧本 ${scriptsDone}/${scriptEntries.length}...`,
          current: scriptsDone,
          total: scriptEntries.length,
          percent: pct
        });
      });

      if (job.cancelled) {
        emit({ phase: 'cancelled', message: '下载已取消', percent: 0 });
        return { cancelled: true };
      }

      const assetJobs = [];

      for (const sceneId of allBacks) {
        const relPath = `assets/Back/back${sceneId}.png`;
        assetJobs.push({
          label: `背景 back${sceneId}.png`,
          relPath,
          urls: [
            `${ASSET_CN}/Back/back${sceneId}.png`,
            `${ASSET_JP}/Back/back${sceneId}.png`
          ]
        });
        // enableFullScreen scenes use the 1344×626 variant on the ADV stage.
        // Keep the standard image as a fallback and download the wide variant
        // too so full-screen framing matches the engine when offline.
        assetJobs.push({
          label: `全屏背景 back${sceneId}_1344_626.png`,
          relPath: `assets/Back/back${sceneId}_1344_626.png`,
          urls: [
            `${ASSET_CN}/Back/back${sceneId}_1344_626.png`,
            `${ASSET_JP}/Back/back${sceneId}_1344_626.png`
          ]
        });
      }

      for (const assetId of allCharas) {
        const relPath = `assets/CharaFigure/${assetId}/${assetId}_merged.png`;
        const urls = [
          `${ASSET_CN}/CharaFigure/${assetId}/${assetId}_merged.png`,
          `${ASSET_JP}/CharaFigure/${assetId}/${assetId}_merged.png`
        ];
        if (JP_PREFERRED_CHARACTER_FIGURES.has(assetId)) urls.reverse();
        assetJobs.push({
          label: `立绘 ${assetId}`,
          relPath,
          urls
        });
      }

      for (const imageName of allImages) {
        const imageRelPath = `assets/Image/${imageName}/${imageName}.png`;
        const urls = [
          `${ASSET_CN}/Image/${imageName}/${imageName}.png`,
          `${ASSET_JP}/Image/${imageName}/${imageName}.png`
        ];

        // imageSet 的 back* / 纯数字名称允许回退到 Back/ 目录。
        // 回退内容也保存到 Image 路径，渲染器优先读取本地 Image，离线时无需再探测远端。
        let fallbackBackId = null;
        if (/^back/i.test(imageName)) {
          fallbackBackId = imageName;
        } else if (/^\d+$/.test(imageName)) {
          fallbackBackId = `back${imageName}`;
        }
        if (fallbackBackId) {
          urls.push(
            `${ASSET_CN}/Back/${fallbackBackId}.png`,
            `${ASSET_JP}/Back/${fallbackBackId}.png`
          );
        }

        assetJobs.push({
          label: `特殊图层 ${imageName}`,
          relPath: imageRelPath,
          urls
        });
      }

      for (const movieName of allMovies) {
        assetJobs.push({
          label: `剧情动画 ${movieName}`,
          relPath: `assets/Movie/${movieName}.mp4`,
          urls: [
            `${ASSET_CN}/Movie/${movieName}.mp4`,
            `${ASSET_JP}/Movie/${movieName}.mp4`
          ]
        });
      }

      for (const rawTrack of allBgms) {
        const upperKey = rawTrack.toUpperCase();
        const meta = bgmMap.get(upperKey);
        const fileId = meta ? meta.fileName : rawTrack;
        const relPath = `assets/Bgm/${upperKey}.mp3`;
        const urls = [];
        if (meta && meta.audioAsset) urls.push(meta.audioAsset);
        const cnUrl = `${ASSET_CN}/Audio/Bgm/${fileId}/${fileId}.mp3`;
        const jpUrl = `${ASSET_JP}/Audio/Bgm/${fileId}/${fileId}.mp3`;
        if (!urls.includes(cnUrl)) urls.push(cnUrl);
        if (!urls.includes(jpUrl)) urls.push(jpUrl);
        assetJobs.push({
          label: `BGM ${meta ? meta.name : rawTrack}`,
          relPath,
          urls
        });
      }

      for (const [soundName, soundSheetSet] of allSounds) {
        const folders = [];
        const prefix = soundName.split('_')[0];
        if (/^\d+$/.test(prefix)) folders.push(`SE_${prefix}`);
        const npMatch = /^NP_(\d+)_/.exec(soundName);
        if (npMatch) folders.push(`NoblePhantasm_${npMatch[1]}`);
        for (const sheet of soundSheetSet) folders.push(sheet);
        for (const fallback of ['SE', 'Battle', 'SE2', 'ResidentSE']) {
          if (!folders.includes(fallback)) folders.push(fallback);
        }
        const uniqueFolders = [...new Set(folders)];
        const urls = [];
        for (const regionBase of [ASSET_CN, ASSET_JP]) {
          for (const folder of uniqueFolders) urls.push(`${regionBase}/Audio/${folder}/${soundName}.mp3`);
        }
        assetJobs.push({
          label: `音效 ${soundName}`,
          relPath: `assets/Se/${soundName}.mp3`,
          urls
        });
      }

      // 语音统一保存到 assets/Se/<sheet>/<cue>.mp3。阅读器的音频通道会根据
      // sheet + cue 查找它；普通 voice 使用 mapVoiceCue 推导，tVoice 直接带表名。
      const voiceTargets = new Map();
      for (const rawName of allVoices) {
        const mapped = mapVoiceCue(rawName);
        if (!mapped) continue;
        voiceTargets.set(`${mapped.sheet}/${mapped.cue}`, { ...mapped, label: rawName });
      }
      for (const [key, mapped] of allVoiceCues) {
        if (!voiceTargets.has(key)) voiceTargets.set(key, { ...mapped, label: mapped.cue });
      }
      for (const [key, mapped] of voiceTargets) {
        const relPath = `assets/Se/${mapped.sheet}/${mapped.cue}.mp3`;
        assetJobs.push({
          label: `语音 ${key}`,
          relPath,
          urls: [
            `${ASSET_CN}/Audio/${mapped.sheet}/${mapped.cue}.mp3`,
            `${ASSET_JP}/Audio/${mapped.sheet}/${mapped.cue}.mp3`
          ]
        });
      }

      let assetsDone = 0;
      let assetsDownloaded = 0;
      let assetsSkipped = 0;
      let assetsFailed = 0;
      let lastEmitTs = 0;

      emit({
        phase: 'assets',
        message: `发现 ${allBacks.size} 张背景、${allCharas.size} 套立绘、${allImages.size} 个特殊图层、${allMovies.size} 段动画、${allBgms.size} 首 BGM、${allSounds.size} 个音效、${voiceTargets.size} 个语音，开始离线保存...`,
        current: 0,
        total: assetJobs.length,
        percent: 20
      });

      const downloadTasks = assetJobs.map((item) => async () => {
        const res = await this.downloadFileWithFallback(item.urls, item.relPath, controller.signal);
        if (res.status !== 'failed') {
          chapterFiles.add(item.relPath);
        }
        return { ...res, label: item.label };
      });

      await this.runConcurrent(downloadTasks, 6, job, (res) => {
        assetsDone += 1;
        if (res.status === 'downloaded') assetsDownloaded += 1;
        else if (res.status === 'skipped') assetsSkipped += 1;
        else assetsFailed += 1;
        totalBytes += res.bytes || 0;

        const now = Date.now();
        if (now - lastEmitTs > 120 || assetsDone === assetJobs.length) {
          lastEmitTs = now;
          const pct = assetJobs.length > 0
            ? 20 + Math.round((assetsDone / assetJobs.length) * 78)
            : 98;
          emit({
            phase: 'assets',
            message: `资源 ${assetsDone}/${assetJobs.length}（新下载 ${assetsDownloaded} · 复用跳过 ${assetsSkipped}${assetsFailed ? ` · 缺失 ${assetsFailed}` : ''}）`,
            current: assetsDone,
            total: assetJobs.length,
            currentFile: res.label || '',
            percent: pct
          });
        }
      });

      if (job.cancelled) {
        emit({ phase: 'cancelled', message: '下载已取消（已保存的文件下次将自动断点续传）', percent: 0 });
        return { cancelled: true };
      }

      const manifest = await this.storage.getManifest();
      manifest.chapters[key] = {
        warId: numWarId,
        name: (war.longName || war.name || `War ${numWarId}`).replace(/\n/g, ' '),
        shortName: war.name || `War ${numWarId}`,
        downloadedAt: new Date().toISOString(),
        questCount: mainQuests.length,
        scriptCount: scriptEntries.length,
        counts: {
          backs: allBacks.size,
          charas: allCharas.size,
          images: allImages.size,
          movies: allMovies.size,
          bgms: allBgms.size,
          sounds: allSounds.size,
          voices: voiceTargets.size,
          failed: scriptsFailed + assetsFailed
        },
        bytesApprox: totalBytes,
        files: [...chapterFiles]
      };
      await this.storage.saveManifest(manifest);

      emit({
        phase: 'done',
        message: `下载完成！共 ${scriptEntries.length} 份剧本与 ${assetJobs.length - assetsFailed} 项媒体资源已离线保存`,
        percent: 100
      });

      return { cancelled: false, chapter: manifest.chapters[key] };
    } catch (err) {
      if (job.cancelled || (err && err.message === 'ABORTED')) {
        emit({ phase: 'cancelled', message: '下载已取消', percent: 0 });
        return { cancelled: true };
      }
      emit({ phase: 'error', message: `下载失败: ${err.message}`, percent: 0 });
      throw err;
    } finally {
      this.activeJobs.delete(key);
    }
  }

  // 批量顺序下载队列（支持一键下载全部主线 / 选中多章，后台边看边下）
  async downloadBatch(warIds, onChapterProgress, onBatchProgress, options = {}) {
    const { skipDownloaded = true } = options;
    if (this.batchState.active) {
      throw new Error('已有批量下载队列正在运行，请等待完成或先取消队列');
    }

    const uniqueIds = [...new Set((warIds || []).map((id) => Number(id)).filter((n) => n > 0))];
    if (uniqueIds.length === 0) {
      return { totalCount: 0, completedCount: 0, failedCount: 0, skippedCount: 0, cancelled: false };
    }

    const manifest = await this.storage.getManifest();
    const toRun = skipDownloaded
      ? uniqueIds.filter((id) => !manifest.chapters[String(id)])
      : uniqueIds;

    const skippedCount = uniqueIds.length - toRun.length;

    this.batchState = {
      active: true,
      cancelled: false,
      totalCount: toRun.length,
      completedCount: 0,
      failedCount: 0,
      skippedCount,
      currentWarId: null,
      queue: [...toRun]
    };

    const emitBatch = (extra = {}) => {
      if (onBatchProgress) {
        onBatchProgress({ ...this.getBatchState(), ...extra });
      }
    };

    emitBatch({ statusText: toRun.length > 0 ? `开始批量下载 ${toRun.length} 个章节（已跳过 ${skippedCount} 章）` : '所选章节均已离线缓存' });

    try {
      for (let i = 0; i < toRun.length; i++) {
        if (this.batchState.cancelled) break;
        const warId = toRun[i];
        this.batchState.currentWarId = warId;
        this.batchState.queue = toRun.slice(i + 1);
        emitBatch({
          statusText: `正在下载队列 (${i + 1}/${toRun.length})：war/${warId}`
        });

        try {
          const res = await this.downloadChapter(warId, onChapterProgress);
          if (res && res.cancelled) {
            if (this.batchState.cancelled) break;
          } else {
            this.batchState.completedCount += 1;
          }
        } catch (err) {
          this.batchState.failedCount += 1;
          if (onChapterProgress) {
            onChapterProgress({
              warId,
              phase: 'error',
              message: `跳过：${err.message}`,
              percent: 0
            });
          }
        }
      }
    } finally {
      const wasCancelled = this.batchState.cancelled;
      const summary = {
        totalCount: this.batchState.totalCount,
        completedCount: this.batchState.completedCount,
        failedCount: this.batchState.failedCount,
        skippedCount: this.batchState.skippedCount,
        cancelled: wasCancelled
      };
      this.batchState.active = false;
      this.batchState.currentWarId = null;
      this.batchState.queue = [];
      emitBatch({
        statusText: wasCancelled
          ? `批量下载已停止（已完成 ${summary.completedCount}/${summary.totalCount} 章）`
          : `批量下载完成：成功 ${summary.completedCount} 章${summary.failedCount ? `，跳过/失败 ${summary.failedCount} 章` : ''}`
      });
    }

    return {
      totalCount: this.batchState.totalCount,
      completedCount: this.batchState.completedCount,
      failedCount: this.batchState.failedCount,
      skippedCount: this.batchState.skippedCount,
      cancelled: this.batchState.cancelled
    };
  }
}

module.exports = { ChapterDownloader };
