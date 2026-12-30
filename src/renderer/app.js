const API_BASE = 'https://api.atlasacademy.io/nice/CN';
const BGM_EXPORT_CN = 'https://api.atlasacademy.io/export/CN/nice_bgm.json';
const ASSET_CN = 'https://static.atlasacademy.io/CN';
const ASSET_JP = 'https://static.atlasacademy.io/JP';

const desktop = window.fgoDesktop || null;
const LOCAL_BASE = desktop ? desktop.localProtocolBase : '';

// 内置默认主线目录（未联网同步全服目录前即可直接展示；同步后会自动合并奏章与全部活动章节）
const DEFAULT_MAIN_CHAPTERS = [
  { id: 100, name: '冬木', longName: '序章：燃烧污染都市 冬木', category: 'part1', isMain: true },
  { id: 101, name: '奥尔良', longName: '1.1 第一章：邪龙百年战争 奥尔良', category: 'part1', isMain: true },
  { id: 102, name: '七丘之城', longName: '1.2 第二章：永续疯狂帝国 七丘之城', category: 'part1', isMain: true },
  { id: 103, name: '俄刻阿诺斯', longName: '1.3 第三章：封锁终局四海 俄刻阿诺斯', category: 'part1', isMain: true },
  { id: 104, name: '伦敦', longName: '1.4 第四章：死界魔雾都市 伦敦', category: 'part1', isMain: true },
  { id: 105, name: '北美合众为一', longName: '1.5 第五章：北美神话大战 合众为一', category: 'part1', isMain: true },
  { id: 106, name: '卡美洛', longName: '1.6 第六章：神圣圆桌领域 卡美洛', category: 'part1', isMain: true },
  { id: 107, name: '巴比伦尼亚', longName: '1.7 第七章：绝对魔兽战线 巴比伦尼亚', category: 'part1', isMain: true },
  { id: 108, name: '所罗门', longName: '1.8 终章：冠位时间神殿 所罗门', category: 'part1', isMain: true },
  { id: 201, name: '新宿', longName: '1.5.1 恶性隔绝魔境 新宿', category: 'part15', isMain: true },
  { id: 202, name: '雅戈泰', longName: '1.5.2 传承地底世界 雅戈泰', category: 'part15', isMain: true },
  { id: 203, name: '下总国', longName: '1.5.3 尸山血河舞台 下总国', category: 'part15', isMain: true },
  { id: 204, name: '塞勒姆', longName: '1.5.4 禁忌降临庭园 塞勒姆', category: 'part15', isMain: true },
  { id: 300, name: '第2部 序章', longName: '2.0 第2部 序章', category: 'part2', isMain: true },
  { id: 301, name: '阿纳斯塔西娅', longName: '2.1 永久冻土帝国 阿纳斯塔西娅', category: 'part2', isMain: true },
  { id: 302, name: '诸神黄昏', longName: '2.2 无间冰焰世纪 诸神黄昏', category: 'part2', isMain: true },
  { id: 303, name: '秦', longName: '2.3 人智统合真国 秦', category: 'part2', isMain: true },
  { id: 304, name: '由伽·刹多罗', longName: '2.4 创世灭亡轮回 由伽·刹多罗', category: 'part2', isMain: true },
  { id: 305, name: '亚特兰蒂斯', longName: '2.5.1 神代巨神海洋 亚特兰蒂斯', category: 'part2', isMain: true },
  { id: 306, name: '奥林波斯', longName: '2.5.2 星间都市山脉 奥林波斯', category: 'part2', isMain: true },
  { id: 307, name: '平安京', longName: '2.5.5 地狱界曼荼罗 平安京', category: 'part2', isMain: true },
  { id: 308, name: '阿瓦隆·勒·菲', longName: '2.6 妖精圆桌领域 阿瓦隆·勒·菲', category: 'part2', isMain: true },
  { id: 309, name: '通古斯圣域', longName: '2.6.5 非灵长生存圈 通古斯圣域', category: 'part2', isMain: true },
  { id: 310, name: '创伤', longName: '2.6.5 死想显现界域 创伤', category: 'part2', isMain: true },
  { id: 311, name: '纳维·米克特兰', longName: '2.7 黄金树海纪行 纳维·米克特兰', category: 'part2', isMain: true }
];

const MANUAL_SLOT_COUNT = 12;

// 有些章节目录项只是入口/解锁节点，本身没有作战点或关卡。
// war 406「终章_序」就是这种节点：可玩关卡 4000600 实际位于 war 401（Ordeal Call）。
// 阅读时 loadWar() 会按 parentWarId 自动跳转；这里供给下载/统计界面做别名，
// 避免把入口节点当成独立章节重复下载。
const CATALOG_CHAPTER_ALIASES = new Map([
  [406, { parentWarId: 401, questId: 4000600 }]
]);

const CHAPTER_PICKER_CATEGORIES = [
  { key: 'part1', label: '第一部', title: '第一部 特异点', description: '特异点F ～ 终局特异点' },
  { key: 'part15', label: '1.5 亚种特异点', title: '1.5 亚种特异点', description: '新宿 ～ 塞勒姆' },
  { key: 'part2', label: '第二部 异闻带', title: '第二部 异闻带', description: '序章 ～ Lostbelt No.7' },
  { key: 'ordeal', label: '奏章 / 终章', title: '奏章与终章', description: '奏章序 ～ 终章' },
  { key: 'interlude', label: '主线物语', title: '主线物语', description: '主线物语与特别章节' },
  { key: 'event', label: '活动与支线', title: '活动与支线', description: '限时活动、支线与其他章节' }
];
const CHAPTER_PICKER_CATEGORY_BY_KEY = new Map(
  CHAPTER_PICKER_CATEGORIES.map((category) => [category.key, category])
);
const CHAPTER_PICKER_PAGE_SIZE = 5;
const CHAPTER_PICKER_INTERLUDE_IDS = [310, 309, 307, 9136, 9088, 8357, 9145, 8373, 8385, 9109];
const CHAPTER_PICKER_LOCAL_BANNER_IDS = new Set([
  100, 101, 102, 103, 104, 105, 106, 107, 108,
  201, 202, 203, 204,
  300, 301, 302, 303, 304, 305, 306, 307, 308, 309, 310, 311,
  400, 401, 402, 403, 404, 405, 406, 407,
  9136, 9088, 8357, 9145, 8373, 8385, 9109
]);
const CHAPTER_BANNER_URLS = (typeof window !== 'undefined' && window.FGO_CHAPTER_BANNER_URLS) || {};

const $ = (id) => document.getElementById(id);

let toastTimer = null;
function showStageToast(msg, tone = 'normal') {
  const el = $('stage-toast');
  el.textContent = msg;
  el.classList.toggle('is-error', tone === 'error');
  el.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function describeSaveError(err) {
  const raw = String((err && err.message) || err || '未知错误');
  if (/EPERM|EACCES|permission denied|operation not permitted/i.test(raw)) {
    return '无法写入存档文件（权限不足）。请确认程序对用户数据目录有写入权限，或重新运行安装程序后再试。';
  }
  return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, '');
}

function setStatus(msg) {
  $('status-text').textContent = msg;
}

function setSourceBadge(isLocal) {
  const el = $('source-badge');
  el.classList.remove('local', 'online');
  if (isLocal) {
    el.classList.add('local');
    el.textContent = '🟢 本地离线';
  } else {
    el.classList.add('online');
    el.textContent = '🌐 在线流式';
  }
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function formatDateTime(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch (_) {
    return iso;
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function stripHtml(html) {
  return String(html || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').trim();
}

// ==========================================
// 本地索引、全章节目录、存档与队列状态中心
// ==========================================
const localIndex = {
  manifest: { version: 1, chapters: {} },
  assetSet: new Set(),
  stats: null,
  faceOffsets: {},
  offlineOnly: false,
  resourceWarning: '',
  warCatalog: [...DEFAULT_MAIN_CHAPTERS],
  saves: { version: 1, autoSave: null, quickSave: null, slots: {} },
  readingProgress: {},
  downloadProgress: new Map(),
  batchState: { active: false, totalCount: 0, completedCount: 0, failedCount: 0, currentWarId: null, queue: [] },
  dmCategory: 'main',
  dmSearch: '',
  selectedWarIds: new Set()
};

function getChapterAlias(warId) {
  return CATALOG_CHAPTER_ALIASES.get(Number(warId)) || null;
}

function getChapterStorageWarId(warId) {
  const alias = getChapterAlias(warId);
  return alias ? alias.parentWarId : Number(warId);
}

function getChapterProgress(warId) {
  const direct = localIndex.readingProgress[String(Number(warId))];
  if (direct) return direct;
  const alias = getChapterAlias(warId);
  return alias ? localIndex.readingProgress[String(alias.parentWarId)] || null : null;
}

function mergeWarCatalog(remoteList) {
  const byId = new Map();
  DEFAULT_MAIN_CHAPTERS.forEach((ch) => byId.set(ch.id, { ...ch }));

  if (Array.isArray(remoteList) && remoteList.length > 0) {
    for (const w of remoteList) {
      const id = Number(w.id);
      if (!id) continue;
      if (byId.has(id)) {
        // 保留预设章节更清晰的编号标签，同时补充 age 等元信息
        const existing = byId.get(id);
        byId.set(id, { ...existing, age: w.age || existing.age || '' });
      } else {
        byId.set(id, {
          id,
          name: w.name || `War ${id}`,
          longName: w.longName || w.name || `War ${id}`,
          age: w.age || '',
          category: w.category || (w.isMain ? 'ordeal' : 'event'),
          isMain: Boolean(w.isMain)
        });
      }
    }
  }

  // 同时把已下载但不在列表中的自定义章节并入
  for (const ch of Object.values(localIndex.manifest.chapters || {})) {
    const id = Number(ch.warId);
    if (id && !byId.has(id)) {
      byId.set(id, {
        id,
        name: ch.shortName || ch.name || `War ${id}`,
        longName: ch.name || `War ${id}`,
        category: id < 1000 ? 'ordeal' : 'event',
        isMain: id < 1000
      });
    }
  }

  // Atlas 的目录数据还包含 11000/40201 等章节分组占位项，它们不是可阅读章节。
  // 只保留真正的剧情章节，避免出现两个同名“终章”而误点到 0 关卡的占位项。
  const all = [...byId.values()].filter((chapter) => Number(chapter.id) < 10000);
  const mains = all.filter((c) => c.isMain).sort((a, b) => a.id - b.id);
  const events = all.filter((c) => !c.isMain).sort((a, b) => b.id - a.id);
  localIndex.warCatalog = [...mains, ...events];
}

function getMainChapters() {
  return localIndex.warCatalog.filter((c) => c.isMain);
}

function getNextStoryChapter(currentWarId) {
  const mains = getMainChapters();
  const idx = mains.findIndex((c) => c.id === Number(currentWarId));
  if (idx >= 0 && idx < mains.length - 1) {
    return mains[idx + 1];
  }
  return null;
}

function hasLocalAsset(relUnderAssets) {
  return desktop && localIndex.assetSet.has(relUnderAssets);
}

function getLocalAssetUrl(relUnderAssets) {
  return `${LOCAL_BASE}/assets/${relUnderAssets}`;
}

/**
 * FGO_Reader consumes resource IDs, while our D-drive store keeps the same
 * relative layout as Atlas (Back/back*.png, CharaFigure/<id>/<id>_merged.png,
 * Image/<name>/<name>.png, Bgm/<track>.mp3, Movie/<name>.mp4). Build its
 * package map directly from the local asset index so the new renderer prefers
 * D-drive files and only falls back to Atlas when a resource is absent.
 */
function buildReaderAssetUrls() {
  const maps = {
    backgrounds: {},
    characters: {},
    bgm: {},
    images: {},
    sounds: {},
    movies: {}
  };
  const put = (group, key, url) => {
    if (key && url && !maps[group][key]) maps[group][key] = url;
  };
  const assetUrl = (rel) => `${LOCAL_BASE}/assets/${rel.split('/').map(encodeURIComponent).join('/')}`;

  for (const rel of localIndex.assetSet || []) {
    const url = assetUrl(rel);
    let m;
    if ((m = /^Back\/back([^/]+?)(_1344_626)?\.png$/i.exec(rel))) {
      const id = m[1];
      const fullScreen = Boolean(m[2]);
      for (const variant of new Set([id, String(Number(id)), id.padStart(5, '0')])) {
        if (fullScreen) {
          put('backgrounds', `${variant}__fs`, url);
        } else {
          put('backgrounds', variant, url);
          put('backgrounds', `back${variant}`, url);
        }
      }
      continue;
    }
    if ((m = /^CharaFigure\/(.+)\/[^/]+_merged\.png$/i.exec(rel))) {
      put('characters', m[1], url);
      continue;
    }
    if ((m = /^Image\/(.+)\/([^/]+)\.(png|jpe?g|webp)$/i.exec(rel))) {
      if (m[2] === m[1].split('/').pop()) {
        put('images', m[1], url);
        put('images', `${m[1]}/${m[2]}`, url);
      }
      continue;
    }
    if ((m = /^Image\/([^/]+)\.(png|jpe?g|webp)$/i.exec(rel))) {
      put('images', m[1], url);
      continue;
    }
    if ((m = /^Bgm\/([^/]+)\.(mp3|ogg|wav|m4a)$/i.exec(rel))) {
      const track = m[1];
      put('bgm', track, url);
      put('bgm', track.toUpperCase(), url);
      const meta = bgmManager.getTrackMeta(track);
      if (meta && meta.fileName) put('bgm', meta.fileName, url);
      continue;
    }
    if ((m = /^Movie\/([^/]+)\.(mp4|webm|mov)$/i.exec(rel))) {
      put('movies', m[1], url);
      put('movies', `Movie/${m[1]}`, url);
      continue;
    }
    if ((m = /^Se\/([^/]+)\.(mp3|ogg|wav|m4a)$/i.exec(rel))) {
      put('sounds', m[1], url);
      put('sounds', `Se/${m[1]}`, url);
    }
  }
  return maps;
}

function isChapterDownloaded(warId) {
  const chapters = (localIndex.manifest && localIndex.manifest.chapters) || {};
  if (chapters[String(Number(warId))]) return true;
  const alias = getChapterAlias(warId);
  return alias ? Boolean(chapters[String(alias.parentWarId)]) : false;
}

async function refreshStorageInfo() {
  if (!desktop) return;
  const info = await desktop.getStorageInfo();
  localIndex.manifest = info.manifest || { version: 1, chapters: {} };
  localIndex.stats = info.stats || null;
  localIndex.assetSet = new Set(info.assetIndex || []);
  localIndex.offlineOnly = Boolean(info.settings && info.settings.offlineOnly);
  if (info.saves) localIndex.saves = info.saves;
  if (info.readingProgress) localIndex.readingProgress = info.readingProgress;
  if (info.batchState) localIndex.batchState = info.batchState;
  localIndex.resourceWarning = info.resourceWarning || '';
  localIndex.dataDir = info.dataDir || '';
  localIndex.cacheDir = info.cacheDir || '';
  mergeWarCatalog(info.warCatalog);

  refreshChapterSelectLabels();
  syncOfflineOnlyBtn();
  updateBatchUi();
  if ($('dm-backdrop').style.display === 'flex') renderDownloadManager();
}

function refreshChapterSelectLabels() {
  const sel = $('war-select');
  const prevVal = sel.value || String(app.warId);
  sel.innerHTML = '';

  for (const category of CHAPTER_PICKER_CATEGORIES) {
    const chapters = getChapterPickerChapters(category.key);
    if (chapters.length === 0) continue;
    const group = document.createElement('optgroup');
    group.label = `${category.title}（${chapters.length}）`;
    chapters.forEach((ch) => {
      const opt = document.createElement('option');
      opt.value = String(ch.id);
      const tag = isChapterDownloaded(ch.id) ? ' [离线]' : '';
      opt.textContent = `${ch.longName || ch.name || `War ${ch.id}`} (${ch.id})${tag}`;
      group.appendChild(opt);
    });
    sel.appendChild(group);
  }

  if ([...sel.options].some((o) => o.value === prevVal)) {
    sel.value = prevVal;
  }
}

function syncOfflineOnlyBtn() {
  const btn = $('btn-offline-only');
  btn.textContent = localIndex.offlineOnly ? '纯离线模式：开' : '纯离线模式：关';
  btn.classList.toggle('active-toggle', localIndex.offlineOnly);
}

// ==========================================
// Canvas 立绘与表情差分自动拼脸引擎（本地坐标持久化）
// ==========================================
class SpriteManager {
  constructor() {
    this.cache = new Map();
    this.tileCheckCanvas = document.createElement('canvas');
    this.tileCheckCanvas.width = 32;
    this.tileCheckCanvas.height = 32;
    this.tileCheckCtx = this.tileCheckCanvas.getContext('2d', { willReadFrequently: true });
  }

  clearCache() {
    this.cache.clear();
  }

  loadImage(url, useCors) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (useCors) img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Image load error'));
      img.src = url;
    });
  }

  async loadImageWithFallback(assetId) {
    const rel = `CharaFigure/${assetId}/${assetId}_merged.png`;
    const urls = [];

    if (hasLocalAsset(rel)) urls.push(getLocalAssetUrl(rel));
    if (!localIndex.offlineOnly) {
      urls.push(`${ASSET_CN}/CharaFigure/${assetId}/${assetId}_merged.png`);
      urls.push(`${ASSET_JP}/CharaFigure/${assetId}/${assetId}_merged.png`);
    }

    for (const url of urls) {
      try {
        const img = await this.loadImage(url, true);
        return { img, corsOk: true };
      } catch (_) {}
    }

    for (const url of urls) {
      try {
        const img = await this.loadImage(url, false);
        return { img, corsOk: false };
      } catch (_) {}
    }

    return null;
  }

  getSprite(assetId) {
    const key = String(assetId);
    if (this.cache.has(key)) return this.cache.get(key);

    const promise = (async () => {
      const loaded = await this.loadImageWithFallback(key);
      if (!loaded) return null;
      return this.analyzeSprite(key, loaded.img, loaded.corsOk);
    })();

    this.cache.set(key, promise);
    return promise;
  }

  /*
    FGO CharaFigure _merged.png 真实布局规范（v2.1 核心修复）：
    1. 表情切片 faceSize 固定为 256×256（不会随 2048px 宽图翻倍！仅极少数 <=512px 小图为 128）。
       - 标准图（W=1024）：每行 4 张表情（1024/256=4）
       - 宽画幅图（W=2048，如黑贞/贞德等持旗角色）：每行 8 张表情（2048/256=8）
    2. 立绘主体高度 bodyH 为 768px（绝大多数标准/宽画幅角色）或 1024px（部分高画幅持旗角色，如贞德）。
    3. 必须优先验证 bodyH=768；若 y=768 行并非表情贴图（如高画幅角色的裙摆/空白），再验证 bodyH=1024，
       且限制脸部搜索区域在人物上半身，防止误把 768 行的表情当成身体去匹配。
  */
  analyzeSprite(assetId, img, corsOk) {
    const W = img.naturalWidth;
    const H = img.naturalHeight;
    if (!W || !H) return null;

    const faceSize = W <= 512 ? 128 : 256;
    const trimPx = 6;
    const stdBodyH = W <= 512 ? Math.min(H, 384) : Math.min(H, 768);

    const baseInfo = {
      assetId,
      img,
      corsOk,
      width: W,
      height: H,
      bodyH: stdBodyH,
      drawH: H > stdBodyH ? Math.max(1, stdBodyH - trimPx) : H,
      faceSize,
      cols: Math.max(1, Math.floor(W / faceSize)),
      maxFaces: 0,
      faceOffset: null,
      nonEmptyCache: new Map()
    };

    // 1. 优先命中 v2 持久化缓存坐标（自动跳过旧版 v1 错误缓存）
    const cachedOffset = localIndex.faceOffsets[assetId];
    if (
      corsOk &&
      cachedOffset &&
      cachedOffset.v === 2 &&
      cachedOffset.width === W &&
      cachedOffset.height === H &&
      cachedOffset.faceSize === faceSize
    ) {
      baseInfo.bodyH = cachedOffset.bodyH;
      baseInfo.drawH = cachedOffset.drawH;
      baseInfo.faceOffset = cachedOffset.faceOffset;
      const rows = Math.floor((H - baseInfo.bodyH) / faceSize);
      baseInfo.maxFaces = Math.max(0, rows * baseInfo.cols);
      return baseInfo;
    }

    // 高度不足以容纳 1 行表情切片时，直接完整显示原图
    if (!corsOk || H < stdBodyH + Math.round(faceSize * 0.9)) {
      if (H <= 1024 && H < stdBodyH + faceSize) {
        baseInfo.bodyH = H;
        baseInfo.drawH = H;
      }
      return baseInfo;
    }

    try {
      let chosenLayout = null;

      // 先检测最常见的 bodyH = 768（若 W<=512 则为 384）
      const layout768 = this.detectFaceOffsetForBodyH(img, W, H, stdBodyH, faceSize);

      if (layout768 && layout768.avgDiff < 30) {
        // 误差极低，确认为标准 768 布局（含 2048x1536 黑贞等宽图）
        chosenLayout = layout768;
      } else {
        // 768 行未强命中时，检测 bodyH = 1024（如 2048x1536 贞德等高画幅角色）
        const altBodyH = W <= 512 ? 512 : 1024;
        let layout1024 = null;
        if (H >= altBodyH + faceSize) {
          layout1024 = this.detectFaceOffsetForBodyH(img, W, H, altBodyH, faceSize);
        }

        if (layout1024 && (!layout768 || layout1024.avgDiff < layout768.avgDiff - 5)) {
          chosenLayout = layout1024;
        } else if (layout768) {
          chosenLayout = layout768;
        }
      }

      if (chosenLayout && chosenLayout.avgDiff < 75) {
        baseInfo.bodyH = chosenLayout.bodyH;
        baseInfo.drawH = Math.min(H, Math.max(1, chosenLayout.bodyH - trimPx));
        baseInfo.faceOffset = {
          x: chosenLayout.x,
          y: chosenLayout.y,
          avgDiff: Math.round(chosenLayout.avgDiff * 10) / 10,
          refTileIdx: chosenLayout.refTileIdx
        };
      } else if (H <= 1024) {
        // 未检测到表情网格且图高 <=1024（常见于无差分的整张 CG/道具/怪物），保留整图
        baseInfo.bodyH = H;
        baseInfo.drawH = H;
      } else {
        // 高图但无明显模板命中（如纯黑影/特殊立绘），用相邻切片透明度重合度兜底判断 768 vs 1024
        const looksLikeFaceRow768 = this.checkRowLooksLikeFaceGrid(img, W, H, stdBodyH, faceSize);
        const altBodyH = W <= 512 ? 512 : 1024;
        const looksLikeFaceRow1024 = (H >= altBodyH + faceSize)
          ? this.checkRowLooksLikeFaceGrid(img, W, H, altBodyH, faceSize)
          : false;

        if (!looksLikeFaceRow768 && looksLikeFaceRow1024) {
          baseInfo.bodyH = altBodyH;
          baseInfo.drawH = Math.max(1, altBodyH - trimPx);
        } else {
          baseInfo.bodyH = stdBodyH;
          baseInfo.drawH = Math.max(1, stdBodyH - trimPx);
        }
      }

      const rows = Math.floor((H - baseInfo.bodyH) / faceSize);
      baseInfo.maxFaces = Math.max(0, rows * baseInfo.cols);

      if (desktop && baseInfo.faceOffset) {
        const entry = {
          v: 2,
          width: W,
          height: H,
          faceSize,
          bodyH: baseInfo.bodyH,
          drawH: baseInfo.drawH,
          faceOffset: baseInfo.faceOffset
        };
        localIndex.faceOffsets[assetId] = entry;
        desktop.saveFaceOffset(assetId, entry).catch(() => {});
      }
    } catch (err) {
      console.warn(`角色 ${assetId} 表情坐标分析失败:`, err);
      baseInfo.corsOk = false;
    }

    return baseInfo;
  }

  checkRowLooksLikeFaceGrid(img, W, H, rowY, faceSize) {
    if (rowY + faceSize > H || W < faceSize * 2) return false;
    const cv = document.createElement('canvas');
    cv.width = 64;
    cv.height = 32;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, rowY, faceSize, faceSize, 0, 0, 32, 32);
    ctx.drawImage(img, faceSize, rowY, faceSize, faceSize, 32, 0, 32, 32);
    const d0 = ctx.getImageData(0, 0, 32, 32).data;
    const d1 = ctx.getImageData(32, 0, 32, 32).data;

    let inter = 0;
    let union = 0;
    let c0 = 0;
    for (let i = 3; i < d0.length; i += 4) {
      const a0 = d0[i] >= 120;
      const a1 = d1[i] >= 120;
      if (a0) c0 += 1;
      if (a0 && a1) inter += 1;
      if (a0 || a1) union += 1;
    }
    return c0 >= 30 && union > 0 && (inter / union) >= 0.62;
  }

  detectFaceOffsetForBodyH(img, W, H, bodyH, faceSize) {
    const sampleH = Math.min(H, bodyH + faceSize);
    const workCanvas = document.createElement('canvas');
    workCanvas.width = W;
    workCanvas.height = sampleH;
    const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, W, sampleH, 0, 0, W, sampleH);

    const bodyData = ctx.getImageData(0, 0, W, bodyH).data;
    const cols = Math.max(1, Math.floor(W / faceSize));

    // FGO 表情贴图总是从最左侧 tile 0 开始排列；仅当 tile 0 为空时才试 tile 1，避免误拿中间裙摆/旗帜当脸
    let bestOverall = null;
    const maxTryTiles = Math.min(cols, 2);
    for (let tileIdx = 0; tileIdx < maxTryTiles; tileIdx++) {
      const sx = tileIdx * faceSize;
      const tileData = ctx.getImageData(sx, bodyH, faceSize, faceSize).data;
      const match = this.locateTileInBody(bodyData, W, bodyH, tileData, faceSize);
      if (match) {
        match.bodyH = bodyH;
        match.refTileIdx = tileIdx;
        if (!bestOverall || match.avgDiff < bestOverall.avgDiff) bestOverall = match;
        if (match.avgDiff < 20) break;
      }
      // 如果 tile 0 有像素但没匹配上，直接停止，不要去扫后面的 body 片段
      if (tileIdx === 0 && bestOverall) break;
    }
    return bestOverall;
  }

  locateTileInBody(bodyPixels, W, bodyH, tilePixels, faceSize) {
    const maxX = W - faceSize;
    // 人物头部不会出现在最底部的脚/膝盖区，限制 searchMaxY 防止 bodyH=1024 误匹配到 768 行的表情切片
    const maxY = Math.min(bodyH - faceSize, bodyH > 768 ? 680 : bodyH - faceSize);
    if (maxX < 0 || maxY < 0) return null;

    const extractPoints = (step, minAlpha) => {
      const pts = [];
      for (let ty = 0; ty < faceSize; ty += step) {
        for (let tx = 0; tx < faceSize; tx += step) {
          const p = (ty * faceSize + tx) * 4;
          if (tilePixels[p + 3] >= minAlpha) {
            pts.push({ dx: tx, dy: ty, r: tilePixels[p], g: tilePixels[p + 1], b: tilePixels[p + 2] });
          }
        }
      }
      return pts;
    };

    let coarsePts = extractPoints(8, 210);
    if (coarsePts.length < 24) coarsePts = extractPoints(4, 180);
    if (coarsePts.length < 18) return null;

    // 过滤纯色色块（例如纯色旗面/阴影），真实脸部贴图必然具备明显的色彩方差
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    for (let i = 0; i < coarsePts.length; i++) {
      rSum += coarsePts[i].r;
      gSum += coarsePts[i].g;
      bSum += coarsePts[i].b;
    }
    const rMean = rSum / coarsePts.length;
    const gMean = gSum / coarsePts.length;
    const bMean = bSum / coarsePts.length;
    let colorVar = 0;
    for (let i = 0; i < coarsePts.length; i++) {
      colorVar +=
        Math.abs(coarsePts[i].r - rMean) +
        Math.abs(coarsePts[i].g - gMean) +
        Math.abs(coarsePts[i].b - bMean);
    }
    if (colorVar / coarsePts.length < 14) return null;

    let finePts = extractPoints(3, 215);
    if (finePts.length < 30) finePts = coarsePts;
    if (finePts.length > 900) {
      const stride = Math.ceil(finePts.length / 900);
      finePts = finePts.filter((_, i) => i % stride === 0);
    }

    const evalPos = (x, y, pts, maxAllowedSum) => {
      let sum = 0;
      const len = pts.length;
      for (let i = 0; i < len; i++) {
        const pt = pts[i];
        const bp = ((y + pt.dy) * W + (x + pt.dx)) * 4;
        if (bodyPixels[bp + 3] < 130) {
          sum += 420;
        } else {
          sum +=
            Math.abs(bodyPixels[bp] - pt.r) +
            Math.abs(bodyPixels[bp + 1] - pt.g) +
            Math.abs(bodyPixels[bp + 2] - pt.b);
        }
        if (sum > maxAllowedSum) return Infinity;
      }
      return sum / len;
    };

    const topK = [];
    const maxCandidates = 8;
    for (let y = 0; y <= maxY; y += 8) {
      for (let x = 0; x <= maxX; x += 8) {
        const err = evalPos(x, y, coarsePts, Infinity);
        if (topK.length < maxCandidates || err < topK[topK.length - 1].err) {
          let merged = false;
          for (let k = 0; k < topK.length; k++) {
            if (Math.abs(topK[k].x - x) < 16 && Math.abs(topK[k].y - y) < 16) {
              if (err < topK[k].err) topK[k] = { x, y, err };
              merged = true;
              break;
            }
          }
          if (!merged) topK.push({ x, y, err });
          topK.sort((a, b) => a.err - b.err);
          if (topK.length > maxCandidates) topK.length = maxCandidates;
        }
      }
    }

    if (topK.length === 0) return null;

    const top2 = [];
    for (const cand of topK) {
      const xStart = Math.max(0, cand.x - 8);
      const xEnd = Math.min(maxX, cand.x + 8);
      const yStart = Math.max(0, cand.y - 8);
      const yEnd = Math.min(maxY, cand.y + 8);
      let localBest = { x: cand.x, y: cand.y, err: Infinity };
      for (let y = yStart; y <= yEnd; y += 2) {
        for (let x = xStart; x <= xEnd; x += 2) {
          const err = evalPos(x, y, coarsePts, localBest.err * coarsePts.length);
          if (err < localBest.err) localBest = { x, y, err };
        }
      }
      top2.push(localBest);
    }
    top2.sort((a, b) => a.err - b.err);
    const refinedCands = top2.slice(0, 2);

    let best = { x: refinedCands[0].x, y: refinedCands[0].y, avgDiff: Infinity };
    for (const cand of refinedCands) {
      const xStart = Math.max(0, cand.x - 2);
      const xEnd = Math.min(maxX, cand.x + 2);
      const yStart = Math.max(0, cand.y - 2);
      const yEnd = Math.min(maxY, cand.y + 2);
      for (let y = yStart; y <= yEnd; y++) {
        for (let x = xStart; x <= xEnd; x++) {
          const err = evalPos(x, y, finePts, best.avgDiff * finePts.length);
          if (err < best.avgDiff) best = { x, y, avgDiff: err };
        }
      }
    }

    return best;
  }

  isTileNonEmpty(sprite, faceId) {
    if (!sprite || !sprite.corsOk || faceId < 0 || faceId >= sprite.maxFaces) return false;
    if (sprite.nonEmptyCache.has(faceId)) return sprite.nonEmptyCache.get(faceId);

    const sx = (faceId % sprite.cols) * sprite.faceSize;
    const sy = sprite.bodyH + Math.floor(faceId / sprite.cols) * sprite.faceSize;
    if (sy + sprite.faceSize > sprite.height) {
      sprite.nonEmptyCache.set(faceId, false);
      return false;
    }

    try {
      const ctx = this.tileCheckCtx;
      ctx.clearRect(0, 0, 32, 32);
      ctx.drawImage(sprite.img, sx, sy, sprite.faceSize, sprite.faceSize, 0, 0, 32, 32);
      const data = ctx.getImageData(0, 0, 32, 32).data;
      let opaqueCount = 0;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] >= 100) {
          opaqueCount += 1;
          if (opaqueCount >= 8) break;
        }
      }
      const valid = opaqueCount >= 8;
      sprite.nonEmptyCache.set(faceId, valid);
      return valid;
    } catch (_) {
      sprite.nonEmptyCache.set(faceId, false);
      return false;
    }
  }

  drawToCanvas(canvas, sprite, faceId, enableFace) {
    if (!canvas || !sprite) return;
    const targetW = sprite.width;
    const targetH = sprite.drawH;

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, targetW, targetH);

    // 严格按检测到的主体高度 drawH 绘制，绝不渲染下方任何一排表情贴图
    ctx.drawImage(sprite.img, 0, 0, targetW, targetH, 0, 0, targetW, targetH);

    if (
      enableFace &&
      sprite.faceOffset &&
      typeof faceId === 'number' &&
      faceId >= 0 &&
      this.isTileNonEmpty(sprite, faceId)
    ) {
      const isBaseFace = faceId === sprite.faceOffset.refTileIdx && sprite.faceOffset.avgDiff < 8;
      if (!isBaseFace) {
        const sx = (faceId % sprite.cols) * sprite.faceSize;
        const sy = sprite.bodyH + Math.floor(faceId / sprite.cols) * sprite.faceSize;
        ctx.drawImage(
          sprite.img,
          sx,
          sy,
          sprite.faceSize,
          sprite.faceSize,
          sprite.faceOffset.x,
          sprite.faceOffset.y,
          sprite.faceSize,
          sprite.faceSize
        );
      }
    }
  }
}

const spriteManager = new SpriteManager();

// ==========================================
// 真实 BGM 音频管理器（本地优先 -> 在线兜底）
// ==========================================
class BgmManager {
  constructor() {
    this.metaMap = new Map();
    this.currentTrack = null;
    this.currentScriptVol = 1.0;
    this.activeAudio = null;
    this.activeFadeRaf = null;
    this.fadeOutAudios = new Set();
    this.masterVolume = 0.45;
    this.muted = false;
    this.playState = 'idle';
    this.pendingResume = false;
  }

  initVolume(vol, muted) {
    this.masterVolume = Number.isFinite(vol) && vol >= 0 && vol <= 1 ? vol : 0.45;
    this.muted = Boolean(muted);
    this.syncControlsUi();
  }

  async loadCatalog() {
    let list = null;
    if (desktop) list = await desktop.getLocalBgmCatalog();
    if (!list && !localIndex.offlineOnly) {
      try {
        const res = await fetch(BGM_EXPORT_CN);
        if (res.ok) list = await res.json();
      } catch (_) {}
    }
    if (Array.isArray(list)) {
      for (const item of list) {
        if (item && item.fileName) {
          this.metaMap.set(String(item.fileName).toUpperCase(), {
            name: item.name || item.originalName || item.fileName,
            fileName: item.fileName,
            audioAsset: item.audioAsset || null
          });
        }
      }
      this.updateUi();
    }
  }

  getTrackMeta(rawName) {
    if (!rawName) return null;
    return this.metaMap.get(String(rawName).trim().toUpperCase()) || null;
  }

  buildCandidateUrls(rawName) {
    const clean = String(rawName).trim();
    const upperKey = clean.toUpperCase();
    const rel = `Bgm/${upperKey}.mp3`;
    const urls = [];

    if (hasLocalAsset(rel)) urls.push(getLocalAssetUrl(rel));

    if (!localIndex.offlineOnly) {
      const meta = this.getTrackMeta(clean);
      if (meta && meta.audioAsset) urls.push(meta.audioAsset);
      const fileId = meta ? meta.fileName : clean;
      const cnUrl = `${ASSET_CN}/Audio/Bgm/${fileId}/${fileId}.mp3`;
      const jpUrl = `${ASSET_JP}/Audio/Bgm/${fileId}/${fileId}.mp3`;
      if (!urls.includes(cnUrl)) urls.push(cnUrl);
      if (!urls.includes(jpUrl)) urls.push(jpUrl);
    }

    return urls;
  }

  getEffectiveVolume() {
    if (this.muted) return 0;
    return Math.max(0, Math.min(1, this.masterVolume * this.currentScriptVol));
  }

  setMasterVolume(vol01) {
    this.masterVolume = Math.max(0, Math.min(1, vol01));
    if (this.masterVolume > 0 && this.muted) this.muted = false;
    persistSettings({ bgmVolume: this.masterVolume, bgmMuted: this.muted });
    this.applyVolumeImmediate();
    syncMovieAudioToBgm();
    this.syncControlsUi();
    this.updateUi();
  }

  toggleMute() {
    this.muted = !this.muted;
    persistSettings({ bgmMuted: this.muted });
    if (this.activeAudio) {
      if (this.muted) {
        this.cancelActiveFade();
        this.activeAudio.volume = 0;
      } else {
        this.fadeAudioTo(this.activeAudio, this.getEffectiveVolume(), 250);
        if (this.activeAudio.paused && this.currentTrack) this.tryPlayActive();
      }
    }
    syncMovieAudioToBgm();
    this.syncControlsUi();
    this.updateUi();
  }

  syncControlsUi() {
    const pct = Math.round(this.masterVolume * 100);
    $('bgm-volume').value = String(pct);
    $('bgm-vol-label').textContent = `${pct}%`;
    $('btn-mute').textContent = (this.muted || pct === 0) ? '🔇' : (pct < 45 ? '🔉' : '🔊');
  }

  applyVolumeImmediate() {
    if (this.activeAudio) {
      this.cancelActiveFade();
      this.activeAudio.volume = this.getEffectiveVolume();
    }
  }

  cancelActiveFade() {
    if (this.activeFadeRaf) {
      cancelAnimationFrame(this.activeFadeRaf);
      this.activeFadeRaf = null;
    }
  }

  fadeAudioTo(audio, targetVol, durationMs, onComplete) {
    const startVol = audio.volume;
    const clampedTarget = Math.max(0, Math.min(1, targetVol));
    if (durationMs <= 20 || Math.abs(startVol - clampedTarget) < 0.005) {
      audio.volume = clampedTarget;
      if (onComplete) onComplete();
      return null;
    }
    const startTime = performance.now();
    let rafId = null;
    const tick = (now) => {
      const progress = Math.min(1, (now - startTime) / durationMs);
      audio.volume = Math.max(0, Math.min(1, startVol + (clampedTarget - startVol) * progress));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
        if (audio === this.activeAudio) this.activeFadeRaf = rafId;
      } else {
        if (audio === this.activeAudio) this.activeFadeRaf = null;
        if (onComplete) onComplete();
      }
    };
    rafId = requestAnimationFrame(tick);
    if (audio === this.activeAudio) this.activeFadeRaf = rafId;
    return rafId;
  }

  fadeOutAndDispose(audio, durationMs = 450) {
    if (!audio) return;
    this.fadeOutAudios.add(audio);
    this.fadeAudioTo(audio, 0, durationMs, () => {
      try {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch (_) {}
      this.fadeOutAudios.delete(audio);
    });
  }

  syncState(bgmState) {
    const targetName = bgmState && bgmState.name ? String(bgmState.name).trim() : null;
    const scriptVol = bgmState && typeof bgmState.volume === 'number' ? bgmState.volume : 1.0;
    const fadeSec = bgmState && typeof bgmState.fade === 'number' ? bgmState.fade : 0.5;
    const fadeMs = Math.max(150, Math.min(2000, Math.round(fadeSec * 1000)));

    if (!targetName) {
      if (this.currentTrack || this.activeAudio) {
        this.currentTrack = null;
        this.pendingResume = false;
        const old = this.activeAudio;
        this.activeAudio = null;
        this.cancelActiveFade();
        this.fadeOutAndDispose(old, fadeMs);
      }
      this.playState = 'idle';
      this.updateUi();
      return;
    }

    if (this.currentTrack && this.currentTrack.toUpperCase() === targetName.toUpperCase()) {
      this.currentScriptVol = scriptVol;
      if (this.activeAudio) {
        this.cancelActiveFade();
        this.fadeAudioTo(this.activeAudio, this.getEffectiveVolume(), fadeMs);
        if (this.pendingResume) this.tryPlayActive();
      }
      this.updateUi();
      return;
    }

    this.currentTrack = targetName;
    this.currentScriptVol = scriptVol;
    this.pendingResume = false;

    const oldAudio = this.activeAudio;
    this.cancelActiveFade();
    if (oldAudio) this.fadeOutAndDispose(oldAudio, Math.min(fadeMs, 600));

    const urls = this.buildCandidateUrls(targetName);
    if (urls.length === 0) {
      this.activeAudio = null;
      this.playState = 'error';
      this.updateUi();
      return;
    }

    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = 0;
    audio.dataset.urlIdx = '0';
    this.activeAudio = audio;
    this.playState = 'loading';
    this.updateUi();

    const loadUrlAt = (idx) => {
      if (this.activeAudio !== audio) return;
      if (idx >= urls.length) {
        this.playState = 'error';
        this.updateUi();
        return;
      }
      audio.dataset.urlIdx = String(idx);
      audio.src = urls[idx];
      audio.load();
      this.tryPlayActive(fadeMs);
    };

    audio.addEventListener('error', () => {
      if (this.activeAudio !== audio) return;
      loadUrlAt(Number(audio.dataset.urlIdx || '0') + 1);
    });

    loadUrlAt(0);
  }

  tryPlayActive(fadeMs = 500) {
    const audio = this.activeAudio;
    if (!audio) return;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise.then(() => {
        if (this.activeAudio !== audio) return;
        this.pendingResume = false;
        this.playState = this.muted ? 'muted' : 'playing';
        this.fadeAudioTo(audio, this.getEffectiveVolume(), fadeMs);
        this.updateUi();
      }).catch((err) => {
        if (this.activeAudio !== audio) return;
        if (err && err.name === 'NotAllowedError') {
          this.pendingResume = true;
          this.playState = 'blocked';
          this.updateUi();
        }
      });
    }
  }

  unlockOnGesture() {
    if (this.pendingResume && this.activeAudio && this.currentTrack) {
      this.tryPlayActive(400);
    }
  }

  updateUi() {
    const pill = $('bgm-pill');
    const hint = $('bgm-hint');
    const toast = $('audio-unlock-toast');

    pill.classList.remove('playing', 'blocked', 'error');
    toast.style.display = 'none';

    if (!this.currentTrack) {
      hint.textContent = 'BGM: 静音 / 无';
      return;
    }

    const meta = this.getTrackMeta(this.currentTrack);
    const displayName = meta && meta.name && meta.name !== meta.fileName
      ? `${meta.name} (${this.currentTrack})`
      : this.currentTrack;

    if (this.muted || this.masterVolume === 0) {
      hint.textContent = `🔇 已静音 · ${displayName}`;
    } else if (this.playState === 'blocked') {
      pill.classList.add('blocked');
      hint.textContent = `🔇 点击开启音频 · ${displayName}`;
      toast.style.display = 'flex';
    } else if (this.playState === 'error') {
      pill.classList.add('error');
      hint.textContent = localIndex.offlineOnly
        ? `⚠️ 未离线缓存 · ${displayName}`
        : `⚠️ 音频未找到 · ${displayName}`;
    } else if (this.playState === 'loading') {
      hint.textContent = `⏳ 缓冲中 · ${displayName}`;
    } else {
      pill.classList.add('playing');
      hint.textContent = `♪ ${displayName}`;
    }
  }
}

const bgmManager = new BgmManager();

// ==========================================
// 全局应用状态 & 节点切换时自动存档
// ==========================================
const app = {
  warId: 101,
  warName: '',
  quests: [],
  currentQuestIdx: -1,
  ast: [],
  stopIndices: [],
  stepPtr: -1,
  autoTimer: null,
  continuousMode: true,
  faceCompositing: true,
  isTransitioning: false,
  questCache: new Map(),
  completedQuestIds: new Set(),
  sessionBacklog: [],
  playedMovieKeys: new Set(),
  lastRenderedState: null,
  renderToken: 0,
  isTitleVisible: true,
  saveModalFromTitle: false,
  moviePlayer: null,
  readerEngineActive: false,
  readerEngineProgress: null,
  readerSaveTimer: null,
  readerScriptCache: new Map(),
  readerBacklogKey: ''
};

function resolveMovieSources(name) {
  const rel = `Movie/${name}.mp4`;
  if (hasLocalAsset(rel)) {
    return { urls: [getLocalAssetUrl(rel)], local: true };
  }
  if (localIndex.offlineOnly) {
    return { urls: [], local: false };
  }
  const encodedName = encodeURIComponent(name);
  return {
    urls: [
      `${ASSET_CN}/Movie/${encodedName}.mp4`,
      `${ASSET_JP}/Movie/${encodedName}.mp4`
    ],
    local: false
  };
}

function syncMovieAudioToBgm() {
  if (app.moviePlayer) app.moviePlayer.syncAudio();
}

class MoviePlayer {
  constructor() {
    this.layer = $('movie-layer');
    this.video = $('movie-video');
    this.statusEl = $('movie-status');
    this.titleEl = $('movie-title');
    this.skipBtn = $('movie-skip');
    this.session = null;
    this.seq = 0;

    this.video.addEventListener('playing', () => {
      if (!this.session) return;
      this.session.failed = false;
      this.setStatus('', false);
    });
    this.video.addEventListener('waiting', () => {
      if (this.session && !this.session.failed) this.setStatus('动画缓冲中…', true);
    });
    this.video.addEventListener('ended', () => this.finish('ended'));
    this.video.addEventListener('error', () => this.handleSourceError());
    this.skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.skip();
    });
  }

  isActive() {
    return Boolean(this.session);
  }

  setStatus(text, show) {
    this.statusEl.textContent = text || '';
    this.statusEl.classList.toggle('show', Boolean(show));
  }

  syncAudio() {
    if (!this.session) return;
    const volume = Math.max(0, Math.min(1, Number(bgmManager.masterVolume) || 0));
    this.video.volume = volume;
    this.video.muted = Boolean(bgmManager.muted) || volume === 0;
  }

  play(node, key, onFinish = null) {
    if (this.session && this.session.key === key) return;
    this.stop();

    const sources = resolveMovieSources(node.name);
    this.session = {
      key,
      name: node.name,
      urls: sources.urls,
      urlIndex: 0,
      skippable: node.skippable !== false,
      seq: ++this.seq,
      failed: false,
      onFinish: typeof onFinish === 'function' ? onFinish : null
    };

    this.layer.classList.add('active');
    this.layer.classList.remove('is-error');
    this.layer.setAttribute('aria-hidden', 'false');
    // 动画可能紧跟在分支选项之后；选项层在 z-index 上高于影片，必须暂时收起。
    $('choice-layer').style.display = 'none';
    $('banner-overlay').style.display = 'none';
    this.titleEl.textContent = '剧情动画';
    this.skipBtn.textContent = '跳过动画 ▸';
    this.skipBtn.hidden = this.session.skippable === false;
    this.setStatus('正在加载动画…', true);
    this.syncAudio();

    if (sources.urls.length === 0) {
      this.showError('此动画尚未离线保存。请连接网络，或先在资源管理中下载本章离线资源。');
      return;
    }
    this.loadCurrentSource();
  }

  loadCurrentSource() {
    const session = this.session;
    if (!session) return;
    this.layer.classList.remove('is-error');
    this.skipBtn.hidden = session.skippable === false;
    this.skipBtn.textContent = '跳过动画 ▸';
    this.titleEl.textContent = '剧情动画';
    this.setStatus(session.urlIndex === 0 ? '正在加载动画…' : '正在切换备用片源…', true);
    this.syncAudio();

    this.video.src = session.urls[session.urlIndex];
    try {
      this.video.load();
    } catch (_) {}

    const playAttempt = this.video.play();
    if (playAttempt && typeof playAttempt.catch === 'function') {
      playAttempt.catch((err) => {
        if (!this.session || this.session.seq !== session.seq) return;
        // 只有自动播放策略拦截才需要静音重试；404/解码失败等媒体错误
        // 交给 video 的 error 事件统一尝试下一个片源。
        if (!err || err.name !== 'NotAllowedError') return;
        if (this.video.muted) {
          this.showError('动画无法自动播放。请点击“继续剧情”，或检查系统媒体组件。');
          return;
        }
        // 系统拦截有声自动播放时，先静音播放，确保重要演出不中断。
        this.video.muted = true;
        const mutedAttempt = this.video.play();
        if (mutedAttempt && typeof mutedAttempt.catch === 'function') {
          mutedAttempt.catch((retryErr) => {
            if (this.session && this.session.seq === session.seq
              && retryErr && retryErr.name === 'NotAllowedError') {
              this.showError('动画无法自动播放。请点击“继续剧情”，或检查系统媒体组件。');
            }
          });
        }
      });
    }
  }

  handleSourceError() {
    const session = this.session;
    if (!session || session.failed) return;
    if (session.urlIndex + 1 < session.urls.length) {
      session.urlIndex += 1;
      this.loadCurrentSource();
      return;
    }
    this.showError('动画资源加载失败。请检查网络连接，或下载本章离线资源后继续。');
  }

  showError(message) {
    const session = this.session;
    if (!session) return;
    session.failed = true;
    try { this.video.pause(); } catch (_) {}
    this.layer.classList.add('is-error');
    this.titleEl.textContent = '过场动画';
    this.skipBtn.hidden = false;
    this.skipBtn.textContent = '继续剧情 ▸';
    this.setStatus(message, true);
  }

  skip() {
    const session = this.session;
    if (!session) return;
    if (session.failed) {
      this.finish('error');
      return;
    }
    if (session.skippable === false) {
      showStageToast('该段动画为固定演出，暂不可跳过');
      return;
    }
    this.finish('skipped');
  }

  cleanupMedia() {
    try { this.video.pause(); } catch (_) {}
    try {
      this.video.removeAttribute('src');
      this.video.load();
    } catch (_) {}
    this.layer.classList.remove('active', 'is-error');
    this.layer.setAttribute('aria-hidden', 'true');
    this.titleEl.textContent = '剧情动画';
    this.skipBtn.textContent = '跳过动画 ▸';
    this.skipBtn.hidden = false;
    this.setStatus('', false);
  }

  finish(reason) {
    if (!this.session) return;
    const onFinish = this.session.onFinish;
    this.session = null;
    this.cleanupMedia();
    if (reason === 'error') showStageToast('动画未能播放，已继续剧情');
    if (onFinish) onFinish(reason);
  }

  stop() {
    if (!this.session) return;
    this.session = null;
    this.cleanupMedia();
  }
}

app.moviePlayer = new MoviePlayer();

let pendingSettingsPatch = {};
let settingsTimer = null;
function persistSettings(patch) {
  Object.assign(pendingSettingsPatch, patch);
  if (settingsTimer) clearTimeout(settingsTimer);
  settingsTimer = setTimeout(() => {
    const toSave = { ...pendingSettingsPatch };
    pendingSettingsPatch = {};
    if (desktop) {
      desktop.updateSettings(toSave).catch(() => {});
    }
  }, 250);
}

let lastAutoSaveError = '';
function buildCurrentSaveRecord(note = '') {
  const quest = app.quests[app.currentQuestIdx];
  const astIdx = app.stopIndices[app.stepPtr];
  const node = astIdx !== undefined ? app.ast[astIdx] : null;
  const engineState = getReaderEngineSaveState();
  let speaker = '';
  let snippet = '';
  if (node) {
    if (node.type === 'dialogue') {
      speaker = node.speaker || '旁白';
      snippet = stripHtml(node.html).slice(0, 72);
    } else if (node.type === 'choice') {
      speaker = '分支选项';
      snippet = node.options.map((o) => stripHtml(o.text)).join(' / ').slice(0, 72);
    } else if (node.type === 'movie') {
      speaker = '动画演出';
      snippet = node.name || '';
    } else if (node.type === 'section_start') {
      speaker = '章节开始';
      snippet = node.title || node.kicker || '';
    } else {
      speaker = node.kicker || '转场';
      snippet = node.title || '';
    }
  }
  if (engineState && app.readerEngineProgress) {
    speaker = app.readerEngineProgress.speaker || speaker;
    snippet = app.readerEngineProgress.snippet || snippet;
  }
  return {
    note: String(note || '').trim(),
    warId: app.warId,
    warName: app.warName,
    questIdx: app.currentQuestIdx,
    questId: quest ? quest.id : null,
    questName: quest ? quest.name : '',
    questSectionLabel: quest ? (quest.catalogLabel || '') : '',
    totalQuests: app.quests.length,
    stepPtr: app.stepPtr,
    totalSteps: app.stopIndices.length,
    speaker,
    snippet,
    bgId: engineState && app.readerEngineProgress && app.readerEngineProgress.backgroundId
      ? app.readerEngineProgress.backgroundId
      : (app.lastRenderedState ? app.lastRenderedState.bg : '10000'),
    engineState,
    savedAt: new Date().toISOString()
  };
}

function mapLegacyQuestIndex(quests, legacyIdx) {
  if (!Array.isArray(quests) || quests.length === 0) return 0;
  const safeLegacyIdx = Math.max(0, Math.min(Number(legacyIdx) || 0, quests.length - 1));
  const legacyOrder = [...quests].sort((a, b) => Number(a.id) - Number(b.id));
  const target = legacyOrder[safeLegacyIdx];
  if (!target) return 0;
  const mapped = quests.findIndex((q) => Number(q.id) === Number(target.id));
  return mapped >= 0 ? mapped : safeLegacyIdx;
}

function getResumeStartInfo(warId, progress = null) {
  const rp = progress || getChapterProgress(warId);
  if (!rp) return { startQuestIdx: 0, startStepPtr: 0 };
  const autoSave = localIndex.saves && localIndex.saves.autoSave;
  const storageWarId = getChapterStorageWarId(warId);
  const autoSaveMatches = Boolean(autoSave)
    && (Number(autoSave.warId) === Number(warId) || Number(autoSave.warId) === storageWarId);
  const readerResume = autoSaveMatches
    && autoSave.engineState
    ? autoSave.engineState
    : undefined;
  if (rp.lastQuestId !== undefined && rp.lastQuestId !== null) {
    return {
      startQuestId: rp.lastQuestId,
      startQuestIdx: rp.lastQuestIdx || 0,
      startStepPtr: rp.lastStepPtr || 0,
      readerResume
    };
  }
  if (autoSaveMatches
    && autoSave.questId !== undefined && autoSave.questId !== null) {
    return {
      startQuestId: autoSave.questId,
      startQuestIdx: rp.lastQuestIdx || 0,
      startStepPtr: rp.lastStepPtr || 0,
      readerResume
    };
  }
  // 旧版本按 quest id 排序且未保存 questId；按旧索引映射回 API 的正式顺序。
  return {
    startQuestIdx: rp.lastQuestIdx || 0,
    startStepPtr: rp.lastStepPtr || 0,
    legacyStartIndex: true
  };
}

const FGO_SECTION_SENTINEL_ID = 85;

function cleanQuestTitle(rawName) {
  const raw = String(rawName || '');
  let title = raw
    .replace(/\[dl:[^\]]*\]/gi, '')
    .replace(/\[\/dl\]/gi, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  title = title.replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
  // 第5节原始标题使用 [dl] 给 0 加斜线，游戏内实际标题是空集符号 Ø.。
  if (/\[dl:/i.test(raw) && title === '0.') title = 'Ø.';
  return title;
}

function buildWarQuestCatalog(war) {
  const quests = [];
  const seenIds = new Set();
  for (const spot of (war.spots || [])) {
    for (const q of (spot.quests || [])) {
      if (!q || q.type !== 'main' || !q.phaseScripts || q.phaseScripts.length === 0) continue;
      if (seenIds.has(q.id)) continue;
      seenIds.add(q.id);
      const flags = Array.isArray(q.flags) ? q.flags : [];
      const scriptKey = q.phaseScripts
        .flatMap((p) => (p.scripts || []).map((s) => String(s.scriptId || s.script || '')))
        .join('|');
      quests.push({
        id: q.id,
        name: cleanQuestTitle(q.name),
        rawName: q.name || '',
        spotName: spot.name || war.name || war.longName || '主线',
        phaseScripts: q.phaseScripts,
        priority: Number(q.priority) || 0,
        chapterSubId: Number(q.chapterSubId) || 0,
        flags,
        scriptKey
      });
    }
  }

  // branch 任务有时与正式小节使用同一组剧本（终章 4000720 与 4000707 完全重复）。
  // 只在同剧本存在非 branch 正式项时移除，避免误删真正的分支路线。
  const canonicalScriptKeys = new Set(
    quests.filter((q) => !q.flags.includes('branch')).map((q) => q.scriptKey)
  );
  const catalog = quests.filter((q) => !(
    q.flags.includes('branch') && canonicalScriptKeys.has(q.scriptKey)
  ));

  catalog.sort((a, b) => (b.priority - a.priority) || (a.id - b.id));

  const primary = catalog.filter((q) => (
    !q.flags.includes('disableChapterSub')
    && q.chapterSubId > 0
    && q.chapterSubId < FGO_SECTION_SENTINEL_ID
  ));
  const uniqueSubIds = [...new Set(primary.map((q) => q.chapterSubId))].sort((a, b) => a - b);
  const hasOfficialSections = primary.length > 0
    && primary.length === uniqueSubIds.length
    && uniqueSubIds.every((value, idx) => value === idx + 1);

  if (hasOfficialSections) {
    const primaryIds = new Set(primary.map((q) => q.id));
    for (const q of catalog) {
      q.isPrimarySection = primaryIds.has(q.id);
      q.isPrelude = !q.isPrimarySection
        && q.flags.includes('disableChapterSub')
        && q.chapterSubId >= FGO_SECTION_SENTINEL_ID;
      q.isAuxiliary = !q.isPrimarySection && !q.isPrelude;
      q.catalogLabel = q.isPrimarySection
        ? `第${q.chapterSubId}节`
        : (q.isPrelude ? '前情提要' : '附属');
      if (!q.name) q.name = q.catalogLabel;
    }
  } else {
    for (const q of catalog) {
      q.isPrimarySection = false;
      q.isPrelude = false;
      q.isAuxiliary = false;
      q.catalogLabel = '';
      if (!q.name) q.name = q.chapterSubId ? `第${q.chapterSubId}节` : '未命名小节';
    }
  }

  return catalog;
}

function getQuestCatalogLabel(quest, fallbackIdx = 0) {
  if (quest && quest.catalogLabel) {
    if (quest.name && quest.name !== quest.catalogLabel) {
      return `${quest.catalogLabel} · ${quest.name}`;
    }
    return quest.catalogLabel;
  }
  const indexPart = `第 ${fallbackIdx + 1}/${app.quests.length} 节`;
  return quest && quest.name ? `${indexPart} · ${quest.name}` : indexPart;
}

function getCatalogCompletion(quests) {
  const primary = quests.filter((q) => q.isPrimarySection);
  const target = primary.length > 0 ? primary : quests;
  const doneCount = target.filter((q) => app.completedQuestIds.has(q.id)).length;
  return {
    doneCount,
    totalCount: target.length,
    pct: target.length > 0 ? Math.round((doneCount / target.length) * 100) : 0
  };
}

async function commitAutoSaveAndProgress() {
  if (!desktop || app.currentQuestIdx < 0 || app.stepPtr < 0) return false;
  const record = buildCurrentSaveRecord();
  const catalogProgress = getCatalogCompletion(app.quests);
  persistSettings({ warId: app.warId, questIdx: app.currentQuestIdx, questId: record.questId, stepPtr: app.stepPtr });
  try {
    localIndex.saves = await desktop.saveSlot('auto', record);
    const patch = {
      warName: app.warName,
      lastQuestIdx: app.currentQuestIdx,
      lastQuestId: record.questId,
      lastStepPtr: app.stepPtr,
      lastQuestName: record.questName,
      lastQuestSectionLabel: record.questSectionLabel,
      totalQuests: app.quests.length,
      totalSections: catalogProgress.totalCount,
      completedSections: catalogProgress.doneCount,
      addCompletedQuestIds: [...app.completedQuestIds]
    };
    localIndex.readingProgress = await desktop.updateChapterProgress(app.warId, patch);
    lastAutoSaveError = '';
    return true;
  } catch (err) {
    const message = describeSaveError(err);
    const firstFailure = message !== lastAutoSaveError;
    lastAutoSaveError = message;
    setStatus(`自动存档失败：${message}`);
    if (firstFailure) showStageToast(`⚠️ 自动存档失败：${message}`, 'error');
    return false;
  }
}

async function flushAutoSaveAndProgress() {
  return commitAutoSaveAndProgress();
}

async function performQuickSave() {
  if (!desktop || app.currentQuestIdx < 0 || app.stepPtr < 0) return;
  const record = buildCurrentSaveRecord('快速存档');
  try {
    localIndex.saves = await desktop.saveSlot('quick', record);
    setStatus(`已快速存档：${record.questName} (${getSaveProgressLabel(record)})`);
    showStageToast(`⚡ 已快速存档：${record.questName} (${getSaveProgressLabel(record)})`);
  } catch (err) {
    const message = describeSaveError(err);
    setStatus(`快速存档失败：${message}`);
    showStageToast(`⚠️ 快速存档失败：${message}`, 'error');
  }
}

async function performQuickLoad() {
  const qs = localIndex.saves && localIndex.saves.quickSave;
  if (!qs) {
    showStageToast('尚未创建快速存档（按 F5 创建）');
    return;
  }
  await loadFromSaveRecord(qs, '⚡ 已读取快速存档');
}

async function loadFromSaveRecord(record, toastMsg = null) {
  if (!record || !record.warId) return;
  const fromTitle = app.isTitleVisible;
  $('saves-backdrop').style.display = 'none';
  if (fromTitle) setTitleBusy(true, '正在读取存档…');

  let loadOk = true;
  if (Number(record.warId) === Number(app.warId) && app.quests.length > 0) {
    let targetQuestIdx = record.questIdx || 0;
    if (record.questId !== undefined && record.questId !== null) {
      const byId = app.quests.findIndex((q) => Number(q.id) === Number(record.questId));
      if (byId >= 0) targetQuestIdx = byId;
    } else {
      targetQuestIdx = mapLegacyQuestIndex(app.quests, targetQuestIdx);
    }
    await loadQuest(targetQuestIdx, {
      startStep: record.stepPtr || 0,
      keepAuto: false,
      showSectionCard: record.stepPtr === 0,
      readerResume: record.engineState || null
    });
  } else {
    loadOk = await loadWar(record.warId, {
      startQuestIdx: record.questIdx || 0,
      startQuestId: record.questId !== undefined ? record.questId : null,
      legacyStartIndex: record.questId === undefined || record.questId === null,
      startStepPtr: record.stepPtr || 0,
      keepAuto: false,
      readerResume: record.engineState || null
    });
  }

  if (fromTitle) {
    if (loadOk) hideTitleScreen();
    else {
      setTitleBusy(false, '读取存档失败，请检查网络或章节离线资源。', 'error');
      return;
    }
  }
  if (toastMsg) showStageToast(toastMsg);
}

// ==========================================
// Step 1: 加载章节（本地优先 -> 在线兜底）
// ==========================================
async function loadWar(warId, options = {}) {
  const {
    startQuestIdx = 0,
    startQuestId = null,
    legacyStartIndex = false,
    startStepPtr = 0,
    keepAuto = false,
    readerResume = null,
    redirectDepth = 0,
    startScriptId = null,
    startScriptLine = null
  } = options;
  if (app.moviePlayer && app.moviePlayer.isActive()) app.moviePlayer.stop();
  if (!keepAuto) stopAuto();
  app.isTransitioning = true;
  app.warId = Number(warId);
  app.questCache.clear();
  bgmManager.syncState(null);

  // 恢复本章已读小节集合
  const savedChProg = localIndex.readingProgress[String(app.warId)];
  app.completedQuestIds = new Set(savedChProg && Array.isArray(savedChProg.completedQuestIds) ? savedChProg.completedQuestIds : []);

  const sel = $('war-select');
  if ([...sel.options].some((o) => o.value === String(app.warId))) {
    sel.value = String(app.warId);
    $('custom-war').value = '';
  }

  setStatus(`正在加载 war/${app.warId} ...`);
  $('quest-list').innerHTML = '<div style="padding:12px;color:#9aa5b8;font-size:13px;">加载中...</div>';

  try {
    let war = null;
    let loadedFromLocal = false;

    if (desktop) {
      war = await desktop.getLocalWar(app.warId);
      if (war) loadedFromLocal = true;
    }

    if (!war) {
      if (localIndex.offlineOnly) {
        throw new Error('当前处于纯离线模式，且本章尚未下载到本地。请点击「📦 全章节与离线」下载本章，或关闭纯离线模式。');
      }
      const res = await fetch(`${API_BASE}/war/${app.warId}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      war = await res.json();
    }

    setSourceBadge(loadedFromLocal);
    app.warName = (war.longName || war.name || `War ${app.warId}`).replace(/\n/g, ' ');

    // Atlas 的 spots 只是地图节点顺序；正式阅读顺序由 quest.priority 决定，
    // 优先级从高到低才是游戏中的剧情推进顺序。标题还需清理 [dl] 等脚本标记。
    const mainQuests = buildWarQuestCatalog(war);

    // 有些主线目录项（例如 war 406「终章_序」）只是解锁条件节点，
    // 本身没有地图节点或关卡；真正的关卡挂在 parentWarId 指向的章节里。
    // 直接按空章节处理会让用户以为剧情无法加载，这里自动定位到父章节的目标关卡。
    if (mainQuests.length === 0 && redirectDepth < 3) {
      const parentWarId = Number(war.parentWarId) || 0;
      if (parentWarId > 0 && parentWarId !== app.warId) {
        const targetQuestId = Number(war.lastQuestId) || null;
        setStatus(`war/${app.warId} 是章节入口节点，正在定位到 war/${parentWarId}${targetQuestId ? ` 的关卡 ${targetQuestId}` : ''} ...`);
        const redirected = await loadWar(parentWarId, {
          ...options,
          startQuestId: options.startQuestId || targetQuestId || null,
          legacyStartIndex: false,
          redirectDepth: redirectDepth + 1
        });
        if (redirected) {
          const entryName = String(war.name || war.longName || `war ${app.warId}`).replace(/\n/g, ' ').trim();
          showStageToast(`「${entryName}」是章节入口，已自动定位到 war/${parentWarId} 中的对应剧情`);
        }
        return redirected;
      }
    }

    app.quests = mainQuests;
    app.currentQuestIdx = -1;

    renderQuestList(app.warName, mainQuests);
    setStatus(`已加载「${war.name}」，共 ${getCatalogCompletion(mainQuests).totalCount} 节`);

    app.isTransitioning = false;
    if (mainQuests.length > 0) {
      let safeQuestIdx = Math.max(0, Math.min(startQuestIdx, mainQuests.length - 1));
      let matchedById = false;
      if (startQuestId !== null && startQuestId !== undefined) {
        const byId = mainQuests.findIndex((q) => Number(q.id) === Number(startQuestId));
        if (byId >= 0) {
          safeQuestIdx = byId;
          matchedById = true;
        }
      }
      if (!matchedById && legacyStartIndex) {
        safeQuestIdx = mapLegacyQuestIndex(mainQuests, startQuestIdx);
      }
      await loadQuest(safeQuestIdx, {
        startStep: startStepPtr,
        keepAuto,
        showSectionCard: startStepPtr === 0,
        autoSave: false,
        readerResume,
        startScriptId,
        startScriptLine
      });
    } else {
      $('speaker-name').textContent = '提示';
      $('dialogue-text').textContent = '该章节不含主线剧情关卡，请在顶部切换其他章节。';
    }
    await commitAutoSaveAndProgress();
    return true;
  } catch (err) {
    app.isTransitioning = false;
    setStatus(`加载失败: ${err.message}`);
    $('quest-list').innerHTML = `<div style="padding:12px;color:#ff8080;font-size:13px;line-height:1.6;">${escapeHtml(err.message)}</div>`;
    return false;
  }
}

function renderQuestList(warTitle, quests) {
  const container = $('quest-list');
  const { doneCount, totalCount, pct } = getCatalogCompletion(quests);

  container.innerHTML = `
    <div class="sidebar-head">
      <div class="sidebar-title">${escapeHtml(warTitle)}</div>
      <div class="sidebar-progress" id="sidebar-progress-text">已读 ${doneCount} / ${totalCount} 节 (${pct}%)</div>
    </div>
  `;

  quests.forEach((q, idx) => {
    const scriptCount = q.phaseScripts.reduce((sum, p) => sum + (p.scripts?.length || 0), 0);
    const el = document.createElement('div');
    el.className = [
      'quest-item',
      app.completedQuestIds.has(q.id) ? 'completed' : '',
      q.isPrimarySection ? 'is-section-entry' : '',
      q.isAuxiliary ? 'is-aux-entry' : '',
      q.isPrelude ? 'is-prelude-entry' : ''
    ].filter(Boolean).join(' ');
    el.dataset.idx = String(idx);
    el.dataset.questId = String(q.id);
    const titleHtml = q.catalogLabel
      ? `<span class="quest-section-tag">${escapeHtml(q.catalogLabel)}</span>${q.name && q.name !== q.catalogLabel ? ` <span class="quest-name-text">${escapeHtml(q.name)}</span>` : ''}`
      : `${idx + 1}. ${escapeHtml(q.name)}`;
    el.innerHTML = `
      <div class="quest-title">${titleHtml}</div>
      <div class="quest-meta">${q.catalogLabel
        ? `${q.phaseScripts.length} 阶段 / ${scriptCount} 脚本`
        : `${escapeHtml(q.spotName)} · ${q.phaseScripts.length} 阶段 / ${scriptCount} 脚本`}</div>
    `;
    el.addEventListener('click', () => {
      bgmManager.unlockOnGesture();
      loadQuest(idx, { startStep: 0, keepAuto: false, showSectionCard: false });
    });
    container.appendChild(el);
  });
}

function updateSidebarState(activeIdx) {
  const items = document.querySelectorAll('.quest-item');
  items.forEach((el, i) => {
    const qid = Number(el.dataset.questId);
    el.classList.toggle('active', i === activeIdx);
    el.classList.toggle('completed', app.completedQuestIds.has(qid));
    if (i === activeIdx) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });
  const progEl = $('sidebar-progress-text');
  if (progEl && app.quests.length > 0) {
    const { doneCount, totalCount, pct } = getCatalogCompletion(app.quests);
    progEl.textContent = `已读 ${doneCount} / ${totalCount} 节 (${pct}%)`;
  }
}

// ==========================================
// Step 2: 读取剧本并解析为 AST
// ==========================================
async function loadScriptRawText(sc) {
  if (desktop && sc.scriptId) {
    const localText = await desktop.getLocalScript(sc.scriptId);
    if (localText !== null) return localText;
  }
  if (localIndex.offlineOnly) return null;
  if (!sc.script) return null;
  const txtRes = await fetch(sc.script);
  if (!txtRes.ok) return null;
  return txtRes.text();
}

async function getReaderQuestScripts(quest) {
  const phases = [...(quest.phaseScripts || [])].sort((a, b) => a.phase - b.phase);
  const scripts = [];
  const seen = new Set();
  for (const phase of phases) {
    for (const item of phase.scripts || []) {
      const scriptId = item && item.scriptId ? String(item.scriptId) : '';
      if (!scriptId || seen.has(scriptId)) continue;
      seen.add(scriptId);
      const cacheKey = `text:${scriptId}`;
      let text = app.readerScriptCache.get(cacheKey);
      if (text === undefined) {
        text = await loadScriptRawText(item);
        if (!text) continue;
        app.readerScriptCache.set(cacheKey, text);
      }
      scripts.push({
        scriptId,
        text,
        title: quest.name,
        subtitle: getQuestCatalogLabel(quest, app.currentQuestIdx)
      });
    }
  }
  return scripts;
}

function getReaderEngineSaveState() {
  const progress = app.readerEngineProgress;
  const quest = app.quests[app.currentQuestIdx];
  if (!progress || !quest) return null;
  if (Number(progress.questId) !== Number(quest.id)) return null;
  return {
    version: 1,
    warId: app.warId,
    questId: quest.id,
    questIdx: app.currentQuestIdx,
    scriptIndex: Number(progress.scriptIndex) || 0,
    scriptId: progress.scriptId || '',
    position: Number(progress.position) || 0,
    choiceTrail: Array.isArray(progress.choiceTrail) ? progress.choiceTrail : [],
    messageOrdinal: Number(progress.messageOrdinal) || 0,
    messageTotal: Number(progress.messageTotal) || 0,
    updatedAt: new Date().toISOString()
  };
}

function getSaveProgressLabel(record) {
  const engine = record && record.engineState;
  if (engine && Number(engine.messageTotal) > 0) {
    const ordinal = Math.max(1, Math.min(Number(engine.messageTotal), Number(engine.messageOrdinal) || 0));
    return `进度 ${ordinal}/${engine.messageTotal} 句`;
  }
  return `进度 ${(record && record.stepPtr || 0) + 1}/${record && record.totalSteps || '?'} 句`;
}

function scheduleReaderEngineSave() {
  if (!desktop || !app.readerEngineActive) return;
  if (app.readerSaveTimer) clearTimeout(app.readerSaveTimer);
  app.readerSaveTimer = setTimeout(async () => {
    app.readerSaveTimer = null;
    if (!app.readerEngineActive) return;
    await commitAutoSaveAndProgress();
  }, 1400);
}

function showReaderEngineLoading(text) {
  hideReaderEngineLoading();
  const cover = document.createElement('div');
  cover.id = 'fgo-reader-engine-loading';
  cover.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:2147482999',
    'display:grid',
    'place-items:center',
    'padding:24px',
    'color:#d9eeee',
    'font:600 15px/1.6 "Microsoft YaHei",system-ui,sans-serif',
    'letter-spacing:0.04em',
    'text-align:center',
    'white-space:pre-line',
    'background:radial-gradient(circle at 50% 42%,#12344a 0,#07121d 60%,#03070c 100%)'
  ].join(';');
  cover.textContent = text;
  document.body.appendChild(cover);
}

function hideReaderEngineLoading() {
  const cover = document.getElementById('fgo-reader-engine-loading');
  if (cover) cover.remove();
}

async function handleReaderEngineExit() {
  hideReaderEngineLoading();
  if (app.readerSaveTimer) {
    clearTimeout(app.readerSaveTimer);
    app.readerSaveTimer = null;
  }
  if (app.readerEngineProgress && app.readerEngineActive) {
    await commitAutoSaveAndProgress();
  }
  if (window.FGOReaderEngine) window.FGOReaderEngine.close();
  app.readerEngineActive = false;
  showTitleScreen();
}

const READER_ENGINE_HOST_Z = '2147483000';
const READER_ENGINE_SAVE_MODAL_Z = '90';
let readerSaveModalObserver = null;

function setReaderEngineLayer(behindSaveModal) {
  const host = document.getElementById('fgo-reader-engine-host');
  if (host) host.style.zIndex = behindSaveModal ? READER_ENGINE_SAVE_MODAL_Z : READER_ENGINE_HOST_Z;
}

function stopReaderSaveModalWatch() {
  if (readerSaveModalObserver) {
    readerSaveModalObserver.disconnect();
    readerSaveModalObserver = null;
  }
}

function watchReaderSaveModalClose() {
  stopReaderSaveModalWatch();
  const backdrop = $('saves-backdrop');
  if (!backdrop) return;
  readerSaveModalObserver = new MutationObserver(() => {
    if (backdrop.style.display !== 'flex') {
      stopReaderSaveModalWatch();
      setReaderEngineLayer(false);
    }
  });
  readerSaveModalObserver.observe(backdrop, { attributes: true, attributeFilter: ['style'] });
}

function closeReaderSaveModal() {
  stopReaderSaveModalWatch();
  const backdrop = $('saves-backdrop');
  if (backdrop) backdrop.style.display = 'none';
  setReaderEngineLayer(false);
}

async function openReaderEngineSaveManager() {
  if (!app.readerEngineActive) return;
  if (app.readerSaveTimer) {
    clearTimeout(app.readerSaveTimer);
    app.readerSaveTimer = null;
  }
  try {
    if (app.readerEngineProgress) await commitAutoSaveAndProgress();
  } catch (error) {
    console.warn('Reader save flush failed:', error);
  }
  setReaderEngineLayer(true);
  try {
    await openSavesModal('slots');
  } catch (error) {
    setReaderEngineLayer(false);
    showStageToast(`⚠️ 无法打开存档面板：${error.message}`, 'error');
    return;
  }
  if ($('saves-backdrop').style.display !== 'flex') {
    setReaderEngineLayer(false);
    return;
  }
  watchReaderSaveModalClose();
}

async function advanceReaderToNextQuest(completedQuestId) {
  hideReaderEngineLoading();
  if (app.readerSaveTimer) {
    clearTimeout(app.readerSaveTimer);
    app.readerSaveTimer = null;
  }
  const quest = app.quests[app.currentQuestIdx];
  if (quest && completedQuestId) {
    app.completedQuestIds.add(quest.id);
    updateSidebarState(app.currentQuestIdx);
  }
  if (app.readerEngineProgress) await commitAutoSaveAndProgress();
  const nextIdx = app.currentQuestIdx + 1;
  if (nextIdx < 0 || nextIdx >= app.quests.length) {
    await handleReaderEngineExit();
    return;
  }
  if (window.FGOReaderEngine) window.FGOReaderEngine.close();
  app.readerEngineActive = false;
  app.readerEngineProgress = null;
  await loadQuest(nextIdx, {
    startStep: 0,
    keepAuto: false,
    showSectionCard: false,
    autoSave: true
  });
}

// 旧渲染器的 legacyStepPtr 把 section_start / battle_skip 也编号，
// 而新 ADV 引擎的 legacyCursor 只按 message + choice 边界编号。
// 用引擎自己的 analyzeScript 结果计算 1-based 的 message/choice 序号，
// 否则“跳到缺失台词”会落到后面的句子上。
function computeEngineLegacyStepPtr(scripts, scriptId, lineNumber) {
  if (!window.FGOReaderEngine || typeof window.FGOReaderEngine.analyzeScript !== 'function') return null;
  const targetScript = String(scriptId || '');
  const targetLine = Number(lineNumber);
  if (!targetScript || !Number.isFinite(targetLine)) return null;
  let precedingStops = 0;
  for (const script of scripts) {
    let analysis;
    try {
      analysis = window.FGOReaderEngine.analyzeScript(script.text, script.scriptId, 'CN');
    } catch (_) {
      return null;
    }
    const messages = Array.isArray(analysis.messages) ? analysis.messages : [];
    const choices = Array.isArray(analysis.choices) ? analysis.choices : [];
    if (String(script.scriptId) !== targetScript) {
      precedingStops += messages.length + choices.length;
      continue;
    }
    const boundaries = [
      ...messages.map((message) => ({ position: Number(message.instructionIndex), line: Number(message.line) })),
      ...choices.map((choice) => ({ position: Number(choice.instructionIndex), line: Number(choice.line) }))
    ].filter((boundary) => Number.isFinite(boundary.position) && boundary.position >= 0)
      .sort((left, right) => left.position - right.position);
    if (boundaries.length === 0) return null;
    let chosenIndex = 0;
    for (let i = 0; i < boundaries.length; i += 1) {
      if (Number.isFinite(boundaries[i].line) && boundaries[i].line <= targetLine) chosenIndex = i;
    }
    return 1 + precedingStops + chosenIndex;
  }
  return null;
}

async function launchReaderEngineForQuest(questIdx, options = {}) {
  if (!window.FGOReaderEngine || typeof window.FGOReaderEngine.open !== 'function') {
    return false;
  }
  const quest = app.quests[questIdx];
  if (!quest) return false;
  setStatus(`正在准备 ADV 演出：${quest.name}`);
  showReaderEngineLoading(`正在载入 ADV 演出\n${getQuestCatalogLabel(quest, questIdx)}`);
  let scripts = [];
  try {
    scripts = await getReaderQuestScripts(quest);
  } catch (error) {
    hideReaderEngineLoading();
    showStageToast(`⚠️ 剧本加载失败，已保留旧渲染器：${error.message}`, 'error');
    return false;
  }
  if (!scripts.length) {
    hideReaderEngineLoading();
    showStageToast('⚠️ 未找到可用的剧情脚本，已保留旧渲染器。', 'error');
    return false;
  }

  const resume = options.readerResume
    && Number(options.readerResume.questId) === Number(quest.id)
    && Number(options.readerResume.warId) === Number(app.warId)
    ? options.readerResume
    : null;
  let engineLegacyStepPtr = resume ? undefined : options.legacyStepPtr;
  if (!resume && options.startScriptId && options.startScriptLine) {
    const mappedStepPtr = computeEngineLegacyStepPtr(scripts, options.startScriptId, options.startScriptLine);
    if (mappedStepPtr !== null) engineLegacyStepPtr = mappedStepPtr;
  }
  const nextQuest = app.quests[questIdx + 1] || null;
  const assetUrls = buildReaderAssetUrls();

  app.readerEngineActive = true;
  app.readerEngineProgress = resume
    ? {
        warId: app.warId,
        questId: quest.id,
        scriptIndex: Number(resume.scriptIndex) || 0,
        scriptId: resume.scriptId || scripts[0].scriptId,
        position: Number(resume.position) || 0,
        choiceTrail: Array.isArray(resume.choiceTrail) ? resume.choiceTrail : [],
        messageOrdinal: Number(resume.messageOrdinal) || 0,
        messageTotal: Number(resume.messageTotal) || 0
      }
    : {
        warId: app.warId,
        questId: quest.id,
        scriptIndex: 0,
        scriptId: scripts[0].scriptId,
        position: 0,
        choiceTrail: [],
        messageOrdinal: 0,
        messageTotal: 0
      };
  bgmManager.syncState(null);
  if (app.moviePlayer && app.moviePlayer.isActive()) app.moviePlayer.stop();

  const masterName = ($('master-name') && $('master-name').value.trim()) || '藤丸立香';
  try {
    window.FGOReaderEngine.open({
      region: 'CN',
      masterName,
      masterGender: 'male',
      title: quest.name,
      subtitle: getQuestCatalogLabel(quest, questIdx),
      scripts,
      assetUrls,
      offline: localIndex.offlineOnly,
      start: resume
        ? {
            scriptIndex: Number(resume.scriptIndex) || 0,
            scriptId: resume.scriptId,
            position: Number(resume.position) || 0,
            choiceTrail: Array.isArray(resume.choiceTrail) ? resume.choiceTrail : []
          }
        : undefined,
      legacyStepPtr: engineLegacyStepPtr,
      backlogKey: app.readerBacklogKey || String(app.warId),
      autoContinue: Boolean(app.continuousMode),
      nextSectionTitle: nextQuest ? getQuestCatalogLabel(nextQuest, questIdx + 1) : undefined,
      onExit: () => { void handleReaderEngineExit(); },
      onOpenSaves: () => { void openReaderEngineSaveManager(); },
      onNextSection: nextQuest
        ? () => { void advanceReaderToNextQuest(quest.id); }
        : undefined,
      onProgress: (progress) => {
        if (!app.readerEngineActive) return;
        hideReaderEngineLoading();
        app.readerEngineProgress = {
          warId: app.warId,
          questId: quest.id,
          questIdx,
          scriptIndex: Number(progress.scriptIndex) || 0,
          scriptId: progress.scriptId || '',
          position: Number(progress.position) || 0,
          choiceTrail: Array.isArray(progress.choiceTrail) ? progress.choiceTrail : [],
          messageOrdinal: Number(progress.messageOrdinal) || 0,
          messageTotal: Number(progress.messageTotal) || 0,
          speaker: progress.speaker || '',
          snippet: progress.snippet || '',
          backgroundId: progress.backgroundId || '',
          completed: Boolean(progress.completed)
        };
        if (progress.completed && !app.completedQuestIds.has(quest.id)) {
          app.completedQuestIds.add(quest.id);
          updateSidebarState(questIdx);
        }
        scheduleReaderEngineSave();
      }
    });
  } catch (error) {
    hideReaderEngineLoading();
    app.readerEngineActive = false;
    app.readerEngineProgress = null;
    showStageToast(`⚠️ ADV 引擎启动失败，已保留旧渲染器：${error.message}`, 'error');
    return false;
  }
  setTimeout(hideReaderEngineLoading, 180);
  setStatus(`ADV 演出中：${getQuestCatalogLabel(quest, questIdx)}`);
  return true;
}

function fetchQuestAst(questIdx) {
  const quest = app.quests[questIdx];
  if (!quest) return Promise.resolve(null);
  if (app.questCache.has(quest.id)) return app.questCache.get(quest.id);

  const task = (async () => {
    const phases = [...quest.phaseScripts].sort((a, b) => a.phase - b.phase);
    const mergedAst = [];
    const seenScriptIds = new Set();

    mergedAst.push({
      type: 'section_start',
      kicker: getQuestCatalogLabel(quest, questIdx),
      title: quest.name,
      desc: `${quest.spotName} · 点击或按空格开始本节剧情`
    });

    let hasPlayableContent = false;

    for (let pIdx = 0; pIdx < phases.length; pIdx++) {
      const phaseObj = phases[pIdx];
      const scripts = phaseObj.scripts || [];

      for (let sIdx = 0; sIdx < scripts.length; sIdx++) {
        const sc = scripts[sIdx];
        if ((!sc.script && !sc.scriptId) || seenScriptIds.has(sc.scriptId)) continue;
        seenScriptIds.add(sc.scriptId);

        if (sIdx > 0) {
          mergedAst.push({ type: 'bgm', name: null, fade: 0.4, volume: 1.0 });
          mergedAst.push({ type: 'chara_clear_all' });
          mergedAst.push({
            type: 'battle_skip',
            kicker: 'BATTLE SKIPPED',
            title: `⚔️ 已跳过战斗（${quest.name} · 第 ${phaseObj.phase} 节）`,
            desc: '继续播放战后剧情'
          });
        }

        try {
          const rawText = await loadScriptRawText(sc);
          if (!rawText) continue;
          const parsed = parseFgoScript(rawText, sc.scriptId);
          if (parsed.some((n) => n.type === 'dialogue' || n.type === 'choice' || n.type === 'movie')) {
            hasPlayableContent = true;
          }
          mergedAst.push(...parsed);
        } catch (e) {
          console.warn('脚本读取失败:', sc.scriptId, e);
        }
      }

      if (pIdx < phases.length - 1) {
        mergedAst.push({ type: 'bgm', name: null, fade: 0.4, volume: 1.0 });
        mergedAst.push({ type: 'chara_clear_all' });
        mergedAst.push({
          type: 'battle_skip',
          kicker: 'NEXT PHASE',
          title: `⏭️ 进入下一阶段（${quest.name} · 进度 ${phaseObj.phase + 1}/${phases.length}）`,
          desc: '已跳过中途战斗与加载界面'
        });
      }
    }

    if (questIdx === app.quests.length - 1) {
      const nextCh = getNextStoryChapter(app.warId);
      mergedAst.push({ type: 'bgm', name: null, fade: 0.8, volume: 1.0 });
      mergedAst.push({ type: 'chara_clear_all' });
      mergedAst.push({
        type: 'chapter_end',
        kicker: 'CHAPTER COMPLETE',
        title: `✨ 本章完结：${app.warName}`,
        desc: nextCh
          ? `点击画面或按空格继续下一章：${nextCh.longName} (${nextCh.id})`
          : '已到达当前主线目录末尾，可在顶部或全章节管理中切换其他章节。',
        nextWarId: nextCh ? nextCh.id : null
      });
    }

    const stopIndices = [];
    mergedAst.forEach((node, idx) => {
      if (
        node.type === 'dialogue' ||
        node.type === 'choice' ||
        node.type === 'battle_skip' ||
        node.type === 'section_start' ||
        node.type === 'chapter_end'
      ) {
        stopIndices.push(idx);
      }
    });

    return { ast: mergedAst, stopIndices, hasPlayableContent };
  })();

  app.questCache.set(quest.id, task);
  return task;
}

function preloadQuestSprites(ast) {
  const seen = new Set();
  for (const node of ast) {
    if ((node.type === 'chara_def' || node.type === 'chara_change') && node.assetId) {
      if (!seen.has(node.assetId)) {
        seen.add(node.assetId);
        spriteManager.getSprite(node.assetId).catch(() => {});
        if (seen.size >= 6) break;
      }
    }
  }
}

function preloadNextQuest(currentIdx) {
  const nextIdx = currentIdx + 1;
  if (nextIdx < app.quests.length) {
    fetchQuestAst(nextIdx).catch(() => {});
  }
}

// 把缺失报告里的“剧本文件 + 行号”映射回当前关卡的停止点（对话/选项）。
function findStopIndexForScriptLine(ast, stopIndices, scriptId, lineNumber) {
  const targetScript = String(scriptId || '');
  const targetLine = Number(lineNumber);
  if (!targetScript || !Number.isFinite(targetLine)) return -1;
  let previous = -1;
  for (let i = 0; i < stopIndices.length; i += 1) {
    const node = ast[stopIndices[i]];
    if (!node || String(node.scriptId || '') !== targetScript) continue;
    const start = Number(node.lineStart) || 0;
    const end = Number(node.lineEnd) || start;
    if (start > 0 && targetLine >= start && targetLine <= end) return i;
    if (start > 0 && start <= targetLine) previous = i;
  }
  if (previous >= 0) return previous;
  for (let i = 0; i < stopIndices.length; i += 1) {
    const node = ast[stopIndices[i]];
    if (!node || String(node.scriptId || '') !== targetScript) continue;
    const start = Number(node.lineStart) || 0;
    if (start >= targetLine) return i;
  }
  return -1;
}

async function loadQuest(questIdx, options = {}) {
  const {
    startStep = 0,
    keepAuto = false,
    showSectionCard = true,
    direction = 1,
    autoSave = true,
    readerResume = null,
    startScriptId = null,
    startScriptLine = null
  } = options;
  if (questIdx < 0 || questIdx >= app.quests.length) return;
  if (app.isTransitioning) return;

  if (app.moviePlayer && app.moviePlayer.isActive()) app.moviePlayer.stop();
  if (!keepAuto) stopAuto();
  app.isTransitioning = true;
  if (!readerResume) app.readerEngineProgress = null;

  const quest = app.quests[questIdx];
  app.currentQuestIdx = questIdx;
  app.playedMovieKeys = new Set();
  updateSidebarState(questIdx);
    $('section-badge').textContent = getQuestCatalogLabel(quest, questIdx);
  setStatus(`正在加载：${quest.name}...`);

  try {
    const data = await fetchQuestAst(questIdx);
    app.isTransitioning = false;

    if (!data || !data.hasPlayableContent) {
      if (app.continuousMode) {
        const nextIdx = questIdx + (direction >= 0 ? 1 : -1);
        if (nextIdx >= 0 && nextIdx < app.quests.length) {
          app.completedQuestIds.add(quest.id);
          return loadQuest(nextIdx, {
            startStep: direction >= 0 ? 0 : 'last',
            keepAuto,
            showSectionCard: true,
            direction,
            autoSave
          });
        }
      }
    }

    app.ast = data.ast;
    app.stopIndices = data.stopIndices;
    setStatus(`正在阅读：${quest.name}`);

    preloadQuestSprites(app.ast);
    preloadNextQuest(questIdx);

    if (app.stopIndices.length === 0) {
      bgmManager.syncState(null);
      $('speaker-name').textContent = '提示';
      $('dialogue-text').textContent = '该关卡没有可显示的文本剧情。';
      $('progress-info').textContent = `${getQuestCatalogLabel(quest, questIdx)} · 0 / 0`;
      return;
    }

    let targetPtr = 0;
    if (startStep === 'last') {
      targetPtr = app.stopIndices.length - 1;
    } else if (typeof startStep === 'number' && startStep > 0) {
      targetPtr = Math.min(startStep, app.stopIndices.length - 1);
    } else if (!showSectionCard && app.stopIndices.length > 1 && app.ast[app.stopIndices[0]].type === 'section_start') {
      targetPtr = 1;
    }
    if (startScriptId && startScriptLine) {
      const jumpPtr = findStopIndexForScriptLine(app.ast, app.stopIndices, startScriptId, startScriptLine);
      if (jumpPtr >= 0) {
        targetPtr = jumpPtr;
      } else {
        console.warn(`未找到 ${startScriptId}.txt 第 ${startScriptLine} 行对应的台词节点，已从关卡开头开始。`);
      }
    }

    goToStep(targetPtr);
    if (autoSave) await commitAutoSaveAndProgress();
    await launchReaderEngineForQuest(questIdx, {
      readerResume,
      legacyStepPtr: targetPtr,
      startScriptId,
      startScriptLine
    });
  } catch (err) {
    app.isTransitioning = false;
    setStatus(`加载小节失败: ${err.message}`);
  }
}

// ==========================================
// FGO 原始脚本解析器
// ==========================================
function parseFgoScript(rawText, scriptId = '') {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const ast = [];
  const scriptSourceId = String(scriptId || '');

  let inDialogue = false;
  let currentSpeaker = '';
  let dialogueLines = [];
  let dialogueLineNumbers = [];
  let pendingChoices = [];
  let pendingChoiceLines = [];

  function flushDialogue(keepSpeaker = false) {
    if (!inDialogue && dialogueLines.length === 0) return;
    const raw = dialogueLines.join('\n').trim();
    const html = formatDialogueText(raw);
    if (html) {
      const lineStart = dialogueLineNumbers.length ? Math.min(...dialogueLineNumbers) : 0;
      const lineEnd = dialogueLineNumbers.length ? Math.max(...dialogueLineNumbers) : 0;
      ast.push({
        type: 'dialogue',
        speaker: cleanSpeakerName(currentSpeaker),
        html,
        raw,
        scriptId: scriptSourceId,
        lineStart,
        lineEnd
      });
    }
    if (!keepSpeaker) {
      inDialogue = false;
      currentSpeaker = '';
    }
    dialogueLines = [];
    dialogueLineNumbers = [];
  }

  function flushChoices() {
    if (pendingChoices.length > 0) {
      const lineStart = pendingChoiceLines.length ? Math.min(...pendingChoiceLines) : 0;
      const lineEnd = pendingChoiceLines.length ? Math.max(...pendingChoiceLines) : 0;
      ast.push({
        type: 'choice',
        options: [...pendingChoices],
        scriptId: scriptSourceId,
        lineStart,
        lineEnd
      });
      pendingChoices = [];
      pendingChoiceLines = [];
    }
  }

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const rawLine = lines[lineIdx];
    const line = rawLine.trim();
    const lineNumber = lineIdx + 1;

    if (!line) {
      if (inDialogue) flushDialogue(false);
      continue;
    }

    if (line.startsWith('//') || line.startsWith('＄') || line.startsWith('$')) continue;

    if (line === '？！' || line === '?!') {
      flushDialogue(false);
      flushChoices();
      continue;
    }

    const choiceMatch = line.match(/^[？?](\d+)[：:](.*)$/);
    if (choiceMatch) {
      flushDialogue(false);
      pendingChoices.push({
        index: Number(choiceMatch[1]),
        text: formatDialogueText(choiceMatch[2].trim())
      });
      pendingChoiceLines.push(lineNumber);
      continue;
    }

    if (line.startsWith('＠') || line.startsWith('@')) {
      flushDialogue(false);
      flushChoices();
      currentSpeaker = line.slice(1).trim();
      inDialogue = true;
      continue;
    }

    const isPureStageCommand =
      /^(\[[^\]]+\]\s*)+$/.test(line) &&
      !line.includes('[k]') &&
      !line.includes('[r]') &&
      !line.includes('[page]') &&
      !line.includes('[line') &&
      !line.includes('[%1]') &&
      !line.includes('[#') &&
      !line.includes('[&');

    if (isPureStageCommand) {
      parseCommandTags(line, ast);
      continue;
    }

    if (inDialogue) {
      if (line.includes('[')) parseCommandTags(line, ast);
      dialogueLines.push(line);
      dialogueLineNumbers.push(lineNumber);
      if (line.includes('[k]') || line.includes('[page]')) flushDialogue(true);
      continue;
    }

    if (line.startsWith('[') && !formatDialogueText(line)) {
      parseCommandTags(line, ast);
      continue;
    }

    if (line.includes('[')) parseCommandTags(line, ast);
    currentSpeaker = '';
    dialogueLines.push(line);
    dialogueLineNumbers.push(lineNumber);
    inDialogue = true;
    if (line.includes('[k]') || line.includes('[page]')) flushDialogue(false);
  }

  flushDialogue(false);
  flushChoices();
  return ast;
}

function parseCommandTags(line, ast) {
  const regex = /\[([^\]]+)\]/g;
  let match;
  while ((match = regex.exec(line)) !== null) {
    const content = match[1].trim();
    const parts = content.split(/\s+/);
    const cmd = parts[0];
    const args = parts.slice(1);

    switch (cmd) {
      case 'scene':
        if (args[0]) ast.push({ type: 'bg', sceneId: args[0] });
        break;
      case 'sceneSet':
        // sceneSet 把一张 Back/ 背景注册到角色槽位，作为可淡入淡出/缩放的背景层。
        if (args.length >= 2 && args[0] && args[1]) {
          ast.push({ type: 'special_def', slot: args[0], kind: 'scene', assetId: args[1] });
        }
        break;
      case 'imageSet':
        // imageSet 用于 CG、切镜、黑场渐变等特殊画面层（Image/ 资源）。
        if (args.length >= 2 && args[0] && args[1]) {
          ast.push({ type: 'special_def', slot: args[0], kind: 'image', assetId: args[1] });
        }
        break;
      case 'movie':
      case 'criMovie': {
        // movie / criMovie 是等待播放完毕的剧情过场动画，资源位于 Movie/<name>.mp4。
        const movieName = (args[0] || '').trim();
        if (!movieName || !/^[A-Za-z0-9_.-]+$/.test(movieName)) break;
        const second = (args[1] || '').trim();
        const audioMode = ['bgmPlay', 'bgmStop', 'seStop'].includes(second) ? second : 'bgmPlay';
        const skipArg = (args[2] || '').trim().toLowerCase();
        ast.push({
          type: 'movie',
          name: movieName,
          audioMode,
          skippable: skipArg !== 'false'
        });
        break;
      }
      case 'charaSet':
        if (args.length >= 2) {
          ast.push({ type: 'chara_def', slot: args[0], assetId: args[1], name: args.slice(3).join(' ') || args[0] });
        }
        break;
      case 'charaChange':
        if (args.length >= 2 && /^\d+$/.test(args[1])) {
          ast.push({ type: 'chara_change', slot: args[0], assetId: args[1] });
        }
        break;
      case 'charaFace':
      case 'charaFaceFade':
        if (args.length >= 2 && !Number.isNaN(Number(args[1]))) {
          ast.push({ type: 'chara_face', slot: args[0], faceId: Number(args[1]) });
        }
        break;
      case 'charaTalk':
        if (args[0] && (/^[A-Za-z]$/.test(args[0]) || args[0] === 'off' || args[0] === 'on')) {
          ast.push({ type: 'chara_talk', slot: args[0] });
        }
        break;
      case 'charaFadein':
        if (args[0]) {
          ast.push({ type: 'chara_show', slot: args[0], pos: normalizePos(args[2] ?? '1') });
        }
        break;
      case 'charaMove':
        if (args.length >= 2) {
          ast.push({ type: 'chara_move', slot: args[0], pos: normalizePos(args[1]) });
        }
        break;
      case 'charaScale':
        if (args.length >= 2 && !Number.isNaN(parseFloat(args[1]))) {
          ast.push({ type: 'chara_scale', slot: args[0], scale: parseFloat(args[1]) });
        }
        break;
      case 'charaDepth':
        if (args.length >= 2 && !Number.isNaN(parseFloat(args[1]))) {
          ast.push({ type: 'chara_depth', slot: args[0], depth: parseFloat(args[1]) });
        }
        break;
      case 'charaFadeout':
        if (args[0]) ast.push({ type: 'chara_hide', slot: args[0] });
        break;
      // 子镜头角色必须和主舞台角色分开。当前客户端没有子镜头画面，
      // 因此 sub 层角色只保留状态，不渲染到主舞台上。
      case 'charaLayer':
        if (args.length >= 2 && args[0]) {
          ast.push({
            type: 'chara_layer',
            slot: args[0],
            layer: args[1].toLowerCase() === 'sub' ? 'sub' : 'normal',
            channel: (args[2] || '#A').toUpperCase()
          });
        }
        break;
      case 'subRenderFadein':
      case 'subRenderFadeout':
        // 子镜头里的背景/CG 由 subRender 控制显隐；没有独立子镜头画面时，
        // 至少按通道显隐把可见的特殊图层绘制到主舞台，避免已经淡出的层残留。
        ast.push({
          type: cmd === 'subRenderFadein' ? 'subrender_show' : 'subrender_hide',
          channel: (args.find((arg) => arg.startsWith('#')) || '#A').toUpperCase()
        });
        break;
      case 'subCameraOff':
        ast.push({ type: 'subcamera_off' });
        break;
      case 'bgm':
        if (args[0]) {
          const track = args[0];
          const fade = args[1] !== undefined && !Number.isNaN(parseFloat(args[1])) ? parseFloat(args[1]) : 0.4;
          const volume = args[2] !== undefined && !Number.isNaN(parseFloat(args[2])) ? parseFloat(args[2]) : 1.0;
          if (track.toLowerCase() === 'stop' || volume <= 0) {
            ast.push({ type: 'bgm', name: null, fade, volume: 0 });
          } else {
            ast.push({ type: 'bgm', name: track, fade, volume });
          }
        }
        break;
      case 'bgmStop': {
        const maybeFade = args.length >= 2 ? parseFloat(args[1]) : parseFloat(args[0]);
        const fade = !Number.isNaN(maybeFade) ? maybeFade : 0.8;
        ast.push({ type: 'bgm', name: null, fade, volume: 0 });
        break;
      }
      default:
        break;
    }
  }
}

function normalizePos(posRaw) {
  if (posRaw === '0') return 'left';
  if (posRaw === '2') return 'right';
  if (posRaw === '1') return 'center';
  const x = parseFloat(String(posRaw).split(',')[0]);
  if (!Number.isNaN(x)) {
    if (x < -80) return 'left';
    if (x > 80) return 'right';
  }
  return 'center';
}

function cleanSpeakerName(raw) {
  if (!raw) return '';
  return formatDialogueText(raw).replace(/<[^>]+>/g, '').trim();
}

function formatDialogueText(raw) {
  const masterName = $('master-name').value.trim() || '藤丸立香';
  let text = escapeHtml(raw);
  text = text.replace(/\[%1\]/g, escapeHtml(masterName));
  text = text.replace(/\[&amp;([^:\]]+):([^\]]+)\]/g, '$1');
  // FGO 注释：完整形式是「[#正文:注音]」，渲染为正文上方的小号注音；
  // 只有一段的「[#正文]」是原文的傍点（强调），不是注音，两者都要保留正文。
  text = text.replace(/\[#([^:\]]+):([^\]]*)\]/g, (_, base, annotation) => {
    const note = annotation.trim();
    return note ? `<ruby>${base}<rt>${note}</rt></ruby>` : base;
  });
  text = text.replace(/\[#([^\]]+)\]/g, '<span class="bouten">$1</span>');
  text = text.replace(/\[line\s+(\d+)\]/g, (_, n) => '—'.repeat(Math.min(Number(n), 12)));
  text = text.replace(/\[r\]/g, '<br>');
  text = text.replace(/\[[^\]]+\]/g, '');
  text = text.replace(/^(<br>|\s)+|(<br>|\s)+$/g, '');
  return text;
}

// ==========================================
// Step 3: 状态机与本地优先舞台渲染
// ==========================================
function computeStateAt(targetAstIdx) {
  const state = {
    bg: '10000',
    bgm: null,
    charaDefs: {},
    charaFaces: {},
    charaLayers: {},
    charaLayerChannels: {},
    subRenderVisible: {},
    visibleCharas: {},
    activeTalk: null
  };

  for (let i = 0; i <= targetAstIdx; i++) {
    const node = app.ast[i];
    switch (node.type) {
      case 'bg': state.bg = node.sceneId; break;
      case 'bgm': state.bgm = node.name ? { name: node.name, fade: node.fade, volume: node.volume } : null; break;
      case 'movie':
        // 过场动画的 bgmStop 会终止当前 BGM；bgmPlay/seStop 保留原 BGM 状态。
        if (node.audioMode === 'bgmStop') state.bgm = null;
        break;
      case 'chara_clear_all': state.visibleCharas = {}; state.activeTalk = null; break;
      case 'chara_def':
        state.charaDefs[node.slot] = { kind: 'chara', assetId: node.assetId, name: node.name, scale: 1, depth: 0 };
        state.charaFaces[node.slot] = 0;
        delete state.charaLayers[node.slot];
        delete state.charaLayerChannels[node.slot];
        break;
      case 'special_def':
        state.charaDefs[node.slot] = { kind: node.kind, assetId: node.assetId, name: '', scale: 1, depth: 0 };
        state.charaFaces[node.slot] = 0;
        delete state.charaLayers[node.slot];
        delete state.charaLayerChannels[node.slot];
        break;
      case 'chara_layer':
        if (node.layer === 'sub') {
          state.charaLayers[node.slot] = 'sub';
          state.charaLayerChannels[node.slot] = node.channel || '#A';
        } else {
          delete state.charaLayers[node.slot];
          delete state.charaLayerChannels[node.slot];
        }
        break;
      case 'subrender_show':
        state.subRenderVisible[node.channel] = true;
        break;
      case 'subrender_hide':
        state.subRenderVisible[node.channel] = false;
        break;
      case 'subcamera_off':
        // 子镜头关闭时，被分配到子镜头的槽位回到主舞台层。
        state.charaLayers = {};
        state.charaLayerChannels = {};
        state.subRenderVisible = {};
        break;
      case 'chara_change':
        if (state.charaDefs[node.slot] && state.charaDefs[node.slot].kind === 'chara') {
          state.charaDefs[node.slot].assetId = node.assetId;
          state.charaFaces[node.slot] = 0;
          if (state.visibleCharas[node.slot]) {
            state.visibleCharas[node.slot].assetId = node.assetId;
            state.visibleCharas[node.slot].faceId = 0;
          }
        }
        break;
      case 'chara_face':
        state.charaFaces[node.slot] = node.faceId;
        if (state.visibleCharas[node.slot]) state.visibleCharas[node.slot].faceId = node.faceId;
        break;
      case 'chara_show':
        if (state.charaDefs[node.slot]) {
          const def = state.charaDefs[node.slot];
          state.visibleCharas[node.slot] = {
            kind: def.kind || 'chara',
            assetId: def.assetId,
            name: def.name,
            pos: node.pos,
            faceId: state.charaFaces[node.slot] ?? 0,
            scale: def.scale || 1,
            depth: def.depth || 0
          };
        }
        break;
      case 'chara_move':
        if (state.visibleCharas[node.slot]) state.visibleCharas[node.slot].pos = node.pos;
        break;
      case 'chara_scale':
        if (state.charaDefs[node.slot]) state.charaDefs[node.slot].scale = node.scale;
        if (state.visibleCharas[node.slot]) state.visibleCharas[node.slot].scale = node.scale;
        break;
      case 'chara_depth':
        if (state.charaDefs[node.slot]) state.charaDefs[node.slot].depth = node.depth;
        if (state.visibleCharas[node.slot]) state.visibleCharas[node.slot].depth = node.depth;
        break;
      case 'chara_hide':
        delete state.visibleCharas[node.slot];
        break;
      case 'chara_talk':
        if (node.slot === 'off') state.activeTalk = null;
        else if (node.slot !== 'on') state.activeTalk = node.slot;
        break;
    }
  }
  return state;
}

function getMainStageCharas(state) {
  return Object.fromEntries(
    Object.entries(state.visibleCharas).filter(([slot, info]) => info.kind === 'chara' && state.charaLayers[slot] !== 'sub')
  );
}

function getMainStageSpecials(state) {
  return Object.fromEntries(
    // 特殊背景/CG 经常被脚本放进 sub 层再通过 subRender 显示。
    // 客户端没有独立子镜头画面，因此把特殊图层直接画到主舞台，避免整屏丢失。
    Object.entries(state.visibleCharas).filter(([slot, info]) => {
      if (info.kind === 'chara') return false;
      if (state.charaLayers[slot] !== 'sub') return true;
      const channel = state.charaLayerChannels[slot] || '#A';
      return state.subRenderVisible[channel] === true;
    })
  );
}

function goToStep(ptr) {
  if (ptr < 0 || ptr >= app.stopIndices.length) return;
  if (app.moviePlayer && app.moviePlayer.isActive()) app.moviePlayer.stop();
  app.stepPtr = ptr;
  const targetAstIdx = app.stopIndices[ptr];
  const state = computeStateAt(targetAstIdx);
  const currentNode = app.ast[targetAstIdx];
  app.lastRenderedState = state;

  renderStage(state, currentNode);

  if (currentNode.type === 'dialogue') {
    const last = app.sessionBacklog[app.sessionBacklog.length - 1];
    const sig = `${app.warId}:${app.currentQuestIdx}:${ptr}`;
    if (!last || last.sig !== sig) {
      app.sessionBacklog.push({ sig, type: 'dialogue', speaker: currentNode.speaker || '旁白', html: currentNode.html });
      if (app.sessionBacklog.length > 300) app.sessionBacklog.shift();
    }
  } else if (currentNode.type === 'section_start' || currentNode.type === 'battle_skip') {
    const last = app.sessionBacklog[app.sessionBacklog.length - 1];
    const sig = `${app.warId}:${app.currentQuestIdx}:${ptr}`;
    if (!last || last.sig !== sig) {
      app.sessionBacklog.push({
        sig,
        type: 'divider',
        text: `${currentNode.kicker ? currentNode.kicker + ' · ' : ''}${currentNode.title}`
      });
    }
  }

  // 如果读到本节最后一句，标记该节为已读（不在这里写磁盘，避免每句点击都触发存档）
  if (ptr === app.stopIndices.length - 1 && app.quests[app.currentQuestIdx]) {
    const qid = app.quests[app.currentQuestIdx].id;
    if (!app.completedQuestIds.has(qid)) {
      app.completedQuestIds.add(qid);
      updateSidebarState(app.currentQuestIdx);
    }
  }

  $('progress-info').textContent =
    `${getQuestCatalogLabel(app.quests[app.currentQuestIdx], app.currentQuestIdx)} · ${ptr + 1} / ${app.stopIndices.length} 句`;
}

function resolveBackgroundCss(sceneId) {
  if (!sceneId || sceneId === '10000' || sceneId === '10001') return 'none';
  const rel = `Back/back${sceneId}.png`;
  if (hasLocalAsset(rel)) return `url("${getLocalAssetUrl(rel)}")`;
  if (localIndex.offlineOnly) return 'none';
  return `url("${ASSET_CN}/Back/back${sceneId}.png"), url("${ASSET_JP}/Back/back${sceneId}.png")`;
}

function resolveSpecialLayerCss(kind, assetId) {
  const id = String(assetId || '').trim();
  if (!id) return null;

  if (kind === 'scene') {
    if (id === '10000') return { backgroundColor: '#0a0a0c', backgroundImage: 'none', backgroundSize: 'cover' };
    if (id === '10001') return { backgroundColor: '#f4f4f6', backgroundImage: 'none', backgroundSize: 'cover' };
  }

  let rels = [];
  let backgroundSize = 'contain';
  if (kind === 'scene') {
    rels = [`Back/back${id}.png`];
    backgroundSize = 'cover';
  } else if (/^back/i.test(id)) {
    rels = [`Image/${id}/${id}.png`, `Back/${id}.png`];
    backgroundSize = 'cover';
  } else if (/^\d+$/.test(id)) {
    rels = [`Image/${id}/${id}.png`, `Back/back${id}.png`];
    backgroundSize = 'cover';
  } else {
    rels = [`Image/${id}/${id}.png`];
  }

  const localRel = rels.find((rel) => hasLocalAsset(rel));
  if (localRel) {
    return {
      backgroundColor: 'transparent',
      backgroundImage: `url("${getLocalAssetUrl(localRel)}")`,
      backgroundSize
    };
  }
  if (localIndex.offlineOnly) {
    return { backgroundColor: 'transparent', backgroundImage: 'none', backgroundSize };
  }

  const urls = [];
  for (const rel of rels) {
    const encodedRel = rel.split('/').map(encodeURIComponent).join('/');
    urls.push(`${ASSET_CN}/${encodedRel}`, `${ASSET_JP}/${encodedRel}`);
  }
  return {
    backgroundColor: 'transparent',
    backgroundImage: urls.map((url) => `url("${url}")`).join(', '),
    backgroundSize
  };
}

function renderSpecialLayers(state) {
  const specials = getMainStageSpecials(state);
  for (const kind of ['scene', 'image']) {
    const layer = $(kind === 'scene' ? 'scene-layer' : 'image-layer');
    const existing = new Map();
    layer.querySelectorAll('.special-slot').forEach((el) => existing.set(el.dataset.slot, el));
    const wanted = Object.entries(specials).filter(([, info]) => info.kind === kind);
    const wantedSlots = new Set(wanted.map(([slot]) => slot));

    for (const [slot, el] of existing.entries()) {
      if (!wantedSlots.has(slot)) el.remove();
    }

    for (const [slot, info] of wanted) {
      const style = resolveSpecialLayerCss(kind, info.assetId);
      if (!style) {
        const old = existing.get(slot);
        if (old) old.remove();
        continue;
      }
      let el = existing.get(slot);
      if (!el) {
        el = document.createElement('div');
        el.dataset.slot = slot;
        layer.appendChild(el);
      }
      el.className = `special-slot ${kind} pos-${info.pos || 'center'}`;
      el.style.backgroundImage = style.backgroundImage;
      el.style.backgroundColor = style.backgroundColor;
      el.style.backgroundSize = style.backgroundSize;
      el.style.backgroundPosition = info.pos === 'left'
        ? 'left center'
        : info.pos === 'right' ? 'right center' : 'center center';
      const scale = Number(info.scale) || 1;
      el.style.transform = Math.abs(scale - 1) > 0.001 ? `scale(${scale})` : 'none';
      el.style.zIndex = String(Math.round((Number(info.depth) || 0) * 10));
    }
  }
}

function renderStage(state, currentNode) {
  const myToken = ++app.renderToken;

  const bgEl = $('bg-layer');
  if (state.bg === '10000') {
    bgEl.style.backgroundImage = 'none';
    bgEl.style.backgroundColor = '#0a0a0c';
  } else if (state.bg === '10001') {
    bgEl.style.backgroundImage = 'none';
    bgEl.style.backgroundColor = '#f4f4f6';
  } else {
    bgEl.style.backgroundImage = resolveBackgroundCss(state.bg);
    bgEl.style.backgroundColor = '#111520';
  }

  const charaLayer = $('chara-layer');
  // sub 镜头槽位只是素材引用，不能混入主舞台；否则 P/R 等替身立绘会和
  // 正在说话的主角色叠在一起，造成异常遮挡。
  const mainStageCharas = getMainStageCharas(state);
  const existingNodes = new Map();
  charaLayer.querySelectorAll('.chara-slot').forEach((el) => {
    existingNodes.set(el.dataset.slot, el);
  });

  for (const [slot, el] of existingNodes.entries()) {
    if (!mainStageCharas[slot]) {
      el.remove();
      existingNodes.delete(slot);
    }
  }

  Object.entries(mainStageCharas).forEach(([slot, info]) => {
    const isActive = !state.activeTalk || state.activeTalk === slot;
    const targetClass = `chara-slot pos-${info.pos} ${isActive ? 'active' : 'dimmed'}`;
    let div = existingNodes.get(slot);
    let canvas;

    if (!div) {
      div = document.createElement('div');
      div.dataset.slot = slot;
      canvas = document.createElement('canvas');
      div.appendChild(canvas);
      charaLayer.appendChild(div);
    } else {
      canvas = div.querySelector('canvas');
    }

    div.className = targetClass;
    const desiredKey = `${info.assetId}:${info.faceId}:${app.faceCompositing ? 1 : 0}`;
    if (div.dataset.renderKey === desiredKey) return;

    div.dataset.assetId = String(info.assetId);
    div.dataset.faceId = String(info.faceId);

    spriteManager.getSprite(info.assetId).then((sprite) => {
      if (myToken !== app.renderToken && div.dataset.assetId !== String(info.assetId)) return;
      if (!div.isConnected) return;
      if (!sprite) {
        div.style.display = 'none';
        return;
      }
      // 按统一像素密度动态计算容器宽度与纵横比（2048px 宽图自动占 108% 宽，头身比例与 1024px 标准图完全一致）
      const widthPct = (sprite.width / 1024) * 54;
      div.style.width = `${widthPct}%`;
      div.style.aspectRatio = `${sprite.width} / ${sprite.drawH}`;
      // 立绘整体上提 8%，给底部对话框留出更舒适的阅读空间；高画幅角色从更低的基线起算，保持相同位移。
      div.style.bottom = sprite.bodyH >= 960 ? '-4%' : '6%';
      div.style.display = 'flex';
      const activeFace = Number(div.dataset.faceId || '0');
      spriteManager.drawToCanvas(canvas, sprite, activeFace, app.faceCompositing);
      div.dataset.renderKey = `${info.assetId}:${activeFace}:${app.faceCompositing ? 1 : 0}`;
    });
  });

  renderSpecialLayers(state);
  bgmManager.syncState(state.bgm);

  const banner = $('banner-overlay');
  banner.style.display = 'none';
  banner.classList.remove('section-card', 'chapter-card');
  $('choice-layer').style.display = 'none';
  $('dialogue-box').style.display = 'flex';

  if (currentNode.type === 'dialogue') {
    $('speaker-name').textContent = currentNode.speaker || ' ';
    $('dialogue-text').innerHTML = currentNode.html;
  } else if (
    currentNode.type === 'battle_skip' ||
    currentNode.type === 'section_start' ||
    currentNode.type === 'chapter_end'
  ) {
    $('dialogue-box').style.display = 'none';
    $('banner-kicker').textContent = currentNode.kicker || '';
    $('banner-title').textContent = currentNode.title || '';
    $('banner-desc').textContent = currentNode.desc || '';
    if (currentNode.type === 'section_start') banner.classList.add('section-card');
    if (currentNode.type === 'chapter_end') banner.classList.add('chapter-card');
    banner.style.display = 'block';
  } else if (currentNode.type === 'choice') {
    const choiceLayer = $('choice-layer');
    choiceLayer.innerHTML = '';
    currentNode.options.forEach((opt) => {
      const btn = document.createElement('button');
      btn.className = 'choice-btn';
      btn.innerHTML = opt.text;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        bgmManager.unlockOnGesture();
        nextStep(false);
      });
      choiceLayer.appendChild(btn);
    });
    choiceLayer.style.display = 'flex';
  }
}

// ==========================================
// 连续推进 / 回退
// ==========================================
function collectMoviesBetween(fromAstIdx, toAstIdx) {
  const movies = [];
  for (let i = fromAstIdx + 1; i < toAstIdx; i++) {
    if (app.ast[i] && app.ast[i].type === 'movie') {
      movies.push({ node: app.ast[i], astIdx: i });
    }
  }
  return movies;
}

function movieEntryKey(entry) {
  return `${app.warId}:${app.currentQuestIdx}:${entry.astIdx}:${entry.node.name}`;
}

function playMovieEntries(entries, index, onDone) {
  const entry = entries[index];
  if (!entry) {
    onDone();
    return;
  }
  const stateAtMovie = computeStateAt(entry.astIdx);
  bgmManager.syncState(stateAtMovie.bgm);
  const key = movieEntryKey(entry);
  app.moviePlayer.play(entry.node, key, () => {
    if (index + 1 < entries.length) {
      playMovieEntries(entries, index + 1, onDone);
    } else {
      onDone();
    }
  });
}

async function advanceToNextQuestAfterEnd() {
  const finishedQuest = app.quests[app.currentQuestIdx];
  if (finishedQuest) {
    app.completedQuestIds.add(finishedQuest.id);
  }
  const keepAuto = Boolean(app.autoTimer);
  await loadQuest(app.currentQuestIdx + 1, {
    startStep: 0,
    keepAuto,
    showSectionCard: true,
    direction: 1
  });
}

async function nextStep(fromAuto = false) {
  bgmManager.unlockOnGesture();
  if (app.isTransitioning) return;

  if (app.moviePlayer && app.moviePlayer.isActive()) {
    // 自动播放不抢跑动画；手动点击、空格或“下一句”才触发跳过。
    if (fromAuto) return;
    app.moviePlayer.skip();
    return;
  }

  const currentAstIdx = app.stopIndices[app.stepPtr];
  const curNode = app.ast[currentAstIdx];
  if (curNode && curNode.type === 'chapter_end') {
    if (app.continuousMode && curNode.nextWarId) {
      await loadWar(curNode.nextWarId, {
        startQuestIdx: 0,
        startStepPtr: 0,
        keepAuto: Boolean(app.autoTimer)
      });
    } else {
      stopAuto();
    }
    return;
  }

  const hasNextStop = app.stepPtr < app.stopIndices.length - 1;
  const nextBoundaryAstIdx = hasNextStop ? app.stopIndices[app.stepPtr + 1] : app.ast.length;
  const movies = collectMoviesBetween(currentAstIdx, nextBoundaryAstIdx)
    .filter((entry) => hasNextStop || !app.playedMovieKeys.has(movieEntryKey(entry)));
  if (movies.length > 0) {
    // 过场动画不额外占用“句子”编号，以免破坏旧存档的 stepPtr 兼容性。
    // 播完（或跳过）后再推进到下一个文本节点。
    playMovieEntries(movies, 0, () => {
      for (const entry of movies) app.playedMovieKeys.add(movieEntryKey(entry));
      if (app.stepPtr < app.stopIndices.length - 1) {
        goToStep(app.stepPtr + 1);
      } else if (app.continuousMode && app.currentQuestIdx < app.quests.length - 1) {
        advanceToNextQuestAfterEnd();
      } else if (fromAuto) {
        stopAuto();
      }
    });
    return;
  }

  if (hasNextStop) {
    goToStep(app.stepPtr + 1);
    return;
  }

  if (app.continuousMode && app.currentQuestIdx < app.quests.length - 1) {
    await advanceToNextQuestAfterEnd();
    return;
  }

  if (fromAuto) stopAuto();
}

async function prevStep() {
  bgmManager.unlockOnGesture();
  if (app.isTransitioning) return;

  if (app.stepPtr > 0) {
    goToStep(app.stepPtr - 1);
    return;
  }

  if (app.continuousMode && app.currentQuestIdx > 0) {
    await loadQuest(app.currentQuestIdx - 1, {
      startStep: 'last',
      keepAuto: false,
      showSectionCard: true,
      direction: -1
    });
  }
}

function toggleAuto() {
  bgmManager.unlockOnGesture();
  if (app.autoTimer) {
    stopAuto();
  } else {
    $('btn-auto').textContent = '自动播放：开';
    $('btn-auto').classList.add('active-toggle');
    app.autoTimer = setInterval(() => {
      if (app.isTransitioning) return;
      const cur = app.ast[app.stopIndices[app.stepPtr]];
      if (cur && cur.type === 'choice') {
        stopAuto();
        return;
      }
      nextStep(true);
    }, 2600);
  }
}

function stopAuto() {
  if (app.autoTimer) {
    clearInterval(app.autoTimer);
    app.autoTimer = null;
    $('btn-auto').textContent = '自动播放：关';
    $('btn-auto').classList.remove('active-toggle');
  }
}

function toggleContinuous() {
  app.continuousMode = !app.continuousMode;
  $('btn-continuous').textContent = app.continuousMode ? '连续章节：开' : '连续章节：关';
  $('btn-continuous').classList.toggle('active-toggle', app.continuousMode);
  persistSettings({ continuousMode: app.continuousMode });
}

function toggleFaceCompositing() {
  app.faceCompositing = !app.faceCompositing;
  $('btn-face-toggle').textContent = app.faceCompositing ? '表情拼脸：开' : '表情拼脸：关';
  $('btn-face-toggle').classList.toggle('active-toggle', app.faceCompositing);
  persistSettings({ faceCompositing: app.faceCompositing });
  document.querySelectorAll('#chara-layer .chara-slot').forEach((el) => {
    delete el.dataset.renderKey;
  });
  if (app.stepPtr >= 0 && app.stepPtr < app.stopIndices.length) {
    const curNode = app.ast[app.stopIndices[app.stepPtr]];
    if (app.lastRenderedState && curNode) renderStage(app.lastRenderedState, curNode);
  }
}

// ==========================================
// 存档 / 读档 & 章节阅读进度面板
// ==========================================
function clearSavesError() {
  const el = $('saves-error');
  if (!el) return;
  el.textContent = '';
  el.style.display = 'none';
}

function showSavesError(message) {
  const el = $('saves-error');
  if (!el) {
    setStatus(message);
    return;
  }
  el.textContent = message;
  el.style.display = 'block';
  const body = el.closest('.modal-body');
  if (body) body.scrollTop = 0;
}

async function openSavesModal(tab = 'slots', fromTitle = false) {
  if (desktop) {
    const [saves, prog] = await Promise.all([
      desktop.getSaves(),
      desktop.getReadingProgress()
    ]);
    localIndex.saves = saves;
    localIndex.readingProgress = prog;
  }
  app.saveModalFromTitle = Boolean(fromTitle);
  $('saves-modal-title').textContent = fromTitle ? '💾 存档管理' : '💾 存档管理与阅读进度';
  $('save-note-row').style.display = fromTitle ? 'none' : 'flex';
  $('btn-saves-tab-progress').style.display = '';
  $('saves-readonly-tip').style.display = fromTitle ? 'block' : 'none';
  clearSavesError();
  $('saves-backdrop').style.display = 'flex';
  switchSavesTab(tab);
}

function switchSavesTab(tab) {
  const isSlots = tab === 'slots';
  $('btn-saves-tab-slots').classList.toggle('active', isSlots);
  $('btn-saves-tab-progress').classList.toggle('active', !isSlots);
  $('saves-view-slots').style.display = isSlots ? 'block' : 'none';
  $('saves-view-progress').style.display = isSlots ? 'none' : 'block';
  if (isSlots) renderSaveSlots();
  else renderChapterProgressView();
}

function createSaveCardElement({ slotKey, badgeText, record, isSpecial = false, allowSave = true }) {
  const card = document.createElement('div');
  card.className = `save-card ${isSpecial ? 'special' : ''} ${record ? '' : 'empty'}`;

  const thumbBg = record && record.bgId ? resolveBackgroundCss(record.bgId) : 'none';
  const titleText = record
    ? (record.note ? `${record.note} · ${record.warName}` : record.warName)
    : '空存档槽位';
  const sectionLabel = record ? (record.questSectionLabel || '') : '';
  const questRef = record
    ? (sectionLabel
      ? `${sectionLabel}${record.questName && record.questName !== sectionLabel ? ` · ${record.questName}` : ''}`
      : (record.questName || `第 ${(record.questIdx || 0) + 1}/${record.totalQuests || '?'} 节`))
    : '';
  const subText = record
    ? `${questRef} · ${getSaveProgressLabel(record)}`
    : (app.saveModalFromTitle ? '标题画面不能新增存档，进入游戏后可保存到此' : '点击下方「保存到此」记录当前阅读位置');
  const snippetText = record
    ? `${record.speaker ? `${record.speaker}：` : ''}${record.snippet || ''}`
    : '';

  card.innerHTML = `
    <div class="save-card-head">
      <span class="save-slot-badge">${escapeHtml(badgeText)}</span>
      <span class="save-time">${record ? escapeHtml(formatDateTime(record.savedAt)) : '未保存'}</span>
    </div>
    <div class="save-body">
      <div class="save-thumb" style="background-image:${thumbBg === 'none' ? 'none' : thumbBg}"></div>
      <div class="save-info">
        <div class="save-title" title="${escapeHtml(titleText)}">${escapeHtml(titleText)}</div>
        <div class="save-sub">${escapeHtml(subText)}</div>
        ${snippetText ? `<div class="save-snippet">${escapeHtml(snippetText)}</div>` : ''}
      </div>
    </div>
    <div class="save-actions"></div>
  `;

  const actions = card.querySelector('.save-actions');

  if (allowSave && !app.saveModalFromTitle) {
    const btnSave = document.createElement('button');
    btnSave.className = record ? '' : 'primary';
    btnSave.textContent = record ? '覆盖保存' : '保存到此';
    btnSave.addEventListener('click', async () => {
      if (!desktop || app.currentQuestIdx < 0) {
        showSavesError('当前没有可保存的游戏进度。');
        return;
      }
      clearSavesError();
      btnSave.disabled = true;
      const customNote = $('save-note-input').value.trim();
      const rec = buildCurrentSaveRecord(customNote || (record ? record.note : ''));
      try {
        localIndex.saves = await desktop.saveSlot(slotKey, rec);
      } catch (err) {
        btnSave.disabled = false;
        showSavesError(`保存失败：${describeSaveError(err)}`);
        return;
      }
      try {
        $('save-note-input').value = '';
        renderSaveSlots();
        setStatus(`已保存至 ${badgeText}`);
        showStageToast(`💾 已保存至 ${badgeText}`);
      } catch (err) {
        showSavesError(`存档已写入，但刷新列表失败：${describeSaveError(err)}`);
      }
    });
    actions.appendChild(btnSave);
  }

  if (record) {
    const btnLoad = document.createElement('button');
    btnLoad.className = 'primary';
    btnLoad.textContent = app.saveModalFromTitle ? '读取此存档' : '读取继续';
    btnLoad.addEventListener('click', () => {
      loadFromSaveRecord(record, `📂 已读取 ${badgeText}`);
    });
    actions.appendChild(btnLoad);

    if (slotKey === 'auto') {
      const btnClearAuto = document.createElement('button');
      btnClearAuto.className = 'danger';
      btnClearAuto.textContent = '清空自动存档';
      btnClearAuto.addEventListener('click', async () => {
        if (!desktop || !window.confirm('确定要清空自动存档吗？已保存的槽位和快速存档不会受影响。')) return;
        try {
          localIndex.saves = await desktop.deleteSaveSlot('auto');
        } catch (err) {
          showSavesError(`清空自动存档失败：${describeSaveError(err)}`);
          return;
        }
        clearSavesError();
        renderSaveSlots();
        refreshTitleScreen();
        setStatus('已清空自动存档');
      });
      actions.appendChild(btnClearAuto);
    } else {
      const btnNote = document.createElement('button');
      btnNote.textContent = '改备注';
      btnNote.addEventListener('click', () => {
        const info = card.querySelector('.save-info');
        const editor = document.createElement('div');
        editor.className = 'save-note-editor';
        const input = document.createElement('input');
        input.type = 'text';
        input.maxLength = 60;
        input.value = record.note || '';
        input.placeholder = '输入存档备注（留空清除备注）';
        const editorActions = document.createElement('div');
        editorActions.className = 'save-note-editor-actions';
        const saveNoteBtn = document.createElement('button');
        saveNoteBtn.className = 'primary';
        saveNoteBtn.textContent = '保存备注';
        const cancelBtn = document.createElement('button');
        cancelBtn.textContent = '取消';
        editorActions.append(saveNoteBtn, cancelBtn);
        editor.append(input, editorActions);
        info.replaceChildren(editor);
        input.focus();
        input.select();

        saveNoteBtn.addEventListener('click', async () => {
          if (!desktop) return;
          saveNoteBtn.disabled = true;
          try {
            localIndex.saves = await desktop.updateSaveNote(slotKey, input.value);
          } catch (err) {
            saveNoteBtn.disabled = false;
            showSavesError(`修改备注失败：${describeSaveError(err)}`);
            return;
          }
          clearSavesError();
          renderSaveSlots();
          refreshTitleScreen();
          setStatus('已更新存档备注');
        });
        cancelBtn.addEventListener('click', () => renderSaveSlots());
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            saveNoteBtn.click();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            renderSaveSlots();
          }
        });
      });
      actions.appendChild(btnNote);

      const btnDel = document.createElement('button');
      btnDel.className = 'danger';
      btnDel.textContent = '删除';
      btnDel.addEventListener('click', async () => {
        if (!desktop || !window.confirm(`确定要删除「${badgeText}」吗？`)) return;
        try {
          localIndex.saves = await desktop.deleteSaveSlot(slotKey);
        } catch (err) {
          showSavesError(`删除存档失败：${describeSaveError(err)}`);
          return;
        }
        clearSavesError();
        renderSaveSlots();
        refreshTitleScreen();
      });
      actions.appendChild(btnDel);
    }
  }

  return card;
}

function renderSaveSlots() {
  const specialGrid = $('saves-special-grid');
  const slotsGrid = $('saves-slots-grid');
  specialGrid.innerHTML = '';
  slotsGrid.innerHTML = '';

  specialGrid.appendChild(createSaveCardElement({
    slotKey: 'auto',
    badgeText: '🔄 自动存档（切章/切节时）',
    record: localIndex.saves.autoSave,
    isSpecial: true,
    allowSave: false
  }));

  specialGrid.appendChild(createSaveCardElement({
    slotKey: 'quick',
    badgeText: '⚡ 快速存档 (F5 / F9)',
    record: localIndex.saves.quickSave,
    isSpecial: true,
    allowSave: true
  }));

  for (let i = 1; i <= MANUAL_SLOT_COUNT; i++) {
    const key = String(i);
    slotsGrid.appendChild(createSaveCardElement({
      slotKey: key,
      badgeText: `存档 #${String(i).padStart(2, '0')}`,
      record: localIndex.saves.slots ? localIndex.saves.slots[key] : null,
      isSpecial: false,
      allowSave: true
    }));
  }
}

function renderChapterProgressView() {
  const container = $('chapter-progress-list');
  const entries = Object.values(localIndex.readingProgress || {})
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

  if (entries.length === 0) {
    container.innerHTML = '<div style="color:var(--text-muted);padding:12px;">暂无章节阅读记录，开始阅读任意章节后会自动追踪进度。</div>';
    return;
  }

  container.innerHTML = '';
  entries.forEach((p) => {
    const total = p.totalSections || p.totalQuests || 0;
    const done = p.completedSections !== undefined && p.completedSections !== null
      ? p.completedSections
      : (Array.isArray(p.completedQuestIds) ? p.completedQuestIds.length : 0);
    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
    const lastLabel = p.lastQuestSectionLabel || '';
    const lastQuest = lastLabel
      ? `${lastLabel}${p.lastQuestName && p.lastQuestName !== lastLabel ? ` · ${p.lastQuestName}` : ''}`
      : (p.lastQuestName || `第 ${(p.lastQuestIdx || 0) + 1} 节`);

    const card = document.createElement('div');
    card.className = 'progress-card';
    card.innerHTML = `
      <div class="dm-summary-row">
        <div>
          <strong style="font-size:14px;">${escapeHtml(p.warName || `War ${p.warId}`)} (${p.warId})</strong>
          <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">
            上次停在：${escapeHtml(lastQuest)} · 已读完 ${done}/${total || '?'} 节 (${pct}%) · 更新于 ${escapeHtml(formatDateTime(p.updatedAt))}
          </div>
        </div>
        <button class="primary">继续本章</button>
      </div>
      <div class="dm-progress-bar"><div class="dm-progress-fill" style="width:${pct}%"></div></div>
    `;

    card.querySelector('button').addEventListener('click', () => {
      $('saves-backdrop').style.display = 'none';
      loadWar(p.warId, getResumeStartInfo(p.warId, p));
    });

    container.appendChild(card);
  });
}

// ==========================================
// 全章节目录 & 批量离线下载管理器 UI
// ==========================================
function openDownloadManager() {
  $('dm-backdrop').style.display = 'flex';
  refreshStorageInfo().catch(() => {});
}

// ==========================================
// 缺失资源定位：按下载器的依赖规则重建章节资源，并对照本地索引找出真正缺失的文件
// ==========================================
function parseScriptAssetUsages(rawText) {
  const text = String(rawText || '');
  const deps = { backs: new Set(), charas: new Set(), bgms: new Set(), images: new Set(), movies: new Set() };
  const usages = { backs: new Map(), charas: new Map(), bgms: new Map(), images: new Map(), movies: new Map() };
  const lines = text.split(/\r?\n/);
  const pushUsage = (kind, key, matchIndex) => {
    const lineNumber = text.slice(0, matchIndex).split('\n').length;
    const lineStart = text.lastIndexOf('\n', matchIndex - 1) + 1;
    let lineEnd = text.indexOf('\n', matchIndex);
    if (lineEnd < 0) lineEnd = text.length;
    const command = text.slice(lineStart, lineEnd).trim();
    if (!usages[kind].has(key)) usages[kind].set(key, []);
    usages[kind].get(key).push({ line: lineNumber, command });
  };

  // 与 src/main/downloader.js 的 extractScriptAssets 保持完全一致的提取规则，
  // 这样定位结果才能和下载器的“缺失”计数对应。
  const regex = /\[([^\]]+)\]/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const content = match[1].trim();
    if (!content) continue;
    const parts = content.split(/\s+/);
    const cmd = parts[0];
    const args = parts.slice(1);
    let kind = null;
    let key = null;
    if (cmd === 'scene' && args[0]) {
      const sceneId = args[0].trim();
      if (sceneId !== '10000' && sceneId !== '10001' && /^[A-Za-z0-9_-]+$/.test(sceneId)) {
        kind = 'backs';
        key = sceneId;
      }
    } else if (cmd === 'charaSet' && args.length >= 2) {
      if (/^\d+$/.test(args[1])) {
        kind = 'charas';
        key = args[1];
      }
    } else if (cmd === 'charaChange' && args.length >= 2) {
      if (/^\d+$/.test(args[1])) {
        kind = 'charas';
        key = args[1];
      }
    } else if (cmd === 'bgm' && args[0]) {
      const track = args[0].trim();
      if (track && track.toLowerCase() !== 'stop') {
        kind = 'bgms';
        key = track;
      }
    } else if (cmd === 'sceneSet' && args.length >= 2) {
      const sceneId = args[1].trim();
      if (sceneId && sceneId !== '10000' && sceneId !== '10001' && /^[A-Za-z0-9_.-]+$/.test(sceneId)) {
        kind = 'backs';
        key = sceneId;
      }
    } else if (cmd === 'imageSet' && args.length >= 2) {
      const imageName = args[1].trim();
      if (imageName && /^[A-Za-z0-9_.-]+$/.test(imageName)) {
        kind = 'images';
        key = imageName;
      }
    } else if ((cmd === 'movie' || cmd === 'criMovie') && args[0]) {
      const movieName = args[0].trim();
      if (movieName && /^[A-Za-z0-9_.-]+$/.test(movieName)) {
        kind = 'movies';
        key = movieName;
      }
    }
    if (!kind) continue;
    deps[kind].add(key);
    pushUsage(kind, key, match.index);
  }
  return { deps, usages, lines };
}

function reportSpeakerFor(lines, index) {
  for (let i = index; i >= 0; i -= 1) {
    const text = String(lines[i] || '').trim();
    if (text.startsWith('＠')) return text.replace(/^＠/, '').trim() || '（未命名）';
    if (/^\[.*\]$/.test(text)) break;
  }
  return '';
}

function detectReportDialogue(lines, lineNumber) {
  const idx = Number(lineNumber) - 1;
  if (!Number.isFinite(idx) || idx < 0 || idx >= lines.length) return { before: [], after: [] };
  const isDialogue = (text) => Boolean(text)
    && !text.startsWith('＠')
    && !text.startsWith('＄')
    && !/^\[.*\]$/.test(text);
  const collect = (step, limit) => {
    const out = [];
    for (let i = idx + step; i >= 0 && i < lines.length && out.length < limit; i += step) {
      const raw = String(lines[i] || '').trim();
      if (!isDialogue(raw)) continue;
      out.push({ line: i + 1, speaker: reportSpeakerFor(lines, i), text: raw });
    }
    return out;
  };
  return { before: collect(-1, 2).reverse(), after: collect(1, 2) };
}

function cleanReportDialogue(text) {
  return String(text || '')
    .replace(/\[#([^\]:]+):([^\]]+)\]/g, '$2')
    .replace(/\[line \d+\]/g, '')
    .replace(/\[r\]/g, '')
    .replace(/\[[^\]]+\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function buildChapterMissingReport(warId) {
  const numWarId = Number(warId);
  let war = await desktop.getLocalWar(numWarId);
  if (!war) {
    try {
      const res = await fetch(`${API_BASE}/war/${numWarId}`);
      if (res.ok) war = await res.json();
    } catch (_) {}
  }
  if (!war) throw new Error(`没有找到 war/${numWarId} 的章节数据。`);

  // 只统计下载器会下载的 main 关卡，和下载器使用同一份脚本集合。
  const scriptQuests = new Map();
  for (const spot of (war.spots || [])) {
    for (const quest of (spot.quests || [])) {
      if (quest.type !== 'main' || !quest.phaseScripts || quest.phaseScripts.length === 0) continue;
      for (const phase of quest.phaseScripts) {
        for (const sc of (phase.scripts || [])) {
          if (!sc.scriptId || !sc.script) continue;
          const key = String(sc.scriptId);
          if (!scriptQuests.has(key)) scriptQuests.set(key, []);
          const quests = scriptQuests.get(key);
          if (!quests.some((item) => Number(item.questId) === Number(quest.id))) {
            quests.push({ questId: quest.id, questName: quest.name || '', spotName: spot.name || '' });
          }
        }
      }
    }
  }

  const entries = [...scriptQuests.entries()];
  const texts = await Promise.all(entries.map(([scriptId]) => desktop.getLocalScript(scriptId)));
  const missing = [];
  const allDeps = { backs: new Set(), charas: new Set(), bgms: new Set(), images: new Set(), movies: new Set() };
  const allUsages = { backs: new Map(), charas: new Map(), bgms: new Map(), images: new Map(), movies: new Map() };
  const scriptLines = new Map();

  for (let i = 0; i < entries.length; i += 1) {
    const [scriptId, quests] = entries[i];
    const raw = texts[i];
    if (!raw || !String(raw).trim()) {
      const safeId = String(scriptId).replace(/[^A-Za-z0-9_-]/g, '');
      missing.push({
        kind: 'script',
        label: `剧本 ${safeId}`,
        relPath: `scripts/${safeId}.txt`,
        usages: [{ scriptId, quests, line: 0, command: '' }]
      });
      continue;
    }
    const parsed = parseScriptAssetUsages(raw);
    scriptLines.set(scriptId, parsed.lines);
    for (const kind of Object.keys(allDeps)) {
      parsed.deps[kind].forEach((key) => allDeps[kind].add(key));
      for (const [key, useList] of parsed.usages[kind]) {
        if (!allUsages[kind].has(key)) allUsages[kind].set(key, []);
        for (const use of useList) {
          allUsages[kind].get(key).push({ ...use, scriptId, quests });
        }
      }
    }
  }

  const isPresent = (relPath) => localIndex.assetSet.has(relPath.replace(/^assets\//, ''));
  const addJob = (job) => {
    if (!isPresent(job.relPath)) missing.push(job);
  };

  for (const sceneId of allDeps.backs) {
    const usages = allUsages.backs.get(sceneId) || [];
    addJob({ kind: 'back', label: `背景 back${sceneId}.png`, relPath: `assets/Back/back${sceneId}.png`, usages });
    // 下载器会额外抓取一份宽屏变体，缺失定位也按同样规则列出。
    addJob({ kind: 'back_wide', label: `全屏背景 back${sceneId}_1344_626.png`, relPath: `assets/Back/back${sceneId}_1344_626.png`, usages });
  }
  for (const assetId of allDeps.charas) {
    addJob({
      kind: 'chara',
      label: `立绘 ${assetId}`,
      relPath: `assets/CharaFigure/${assetId}/${assetId}_merged.png`,
      usages: allUsages.charas.get(assetId) || []
    });
  }
  for (const imageName of allDeps.images) {
    addJob({
      kind: 'image',
      label: `特殊图层 ${imageName}`,
      relPath: `assets/Image/${imageName}/${imageName}.png`,
      usages: allUsages.images.get(imageName) || []
    });
  }
  for (const movieName of allDeps.movies) {
    addJob({
      kind: 'movie',
      label: `剧情动画 ${movieName}`,
      relPath: `assets/Movie/${movieName}.mp4`,
      usages: allUsages.movies.get(movieName) || []
    });
  }
  for (const rawTrack of allDeps.bgms) {
    const upperKey = String(rawTrack).toUpperCase();
    addJob({
      kind: 'bgm',
      label: `BGM ${rawTrack}`,
      relPath: `assets/Bgm/${upperKey}.mp3`,
      usages: allUsages.bgms.get(rawTrack) || []
    });
  }

  return {
    warId: numWarId,
    warName: String(war.longName || war.name || `war ${numWarId}`).replace(/\n/g, ' '),
    scriptCount: entries.length,
    missing,
    scriptLines
  };
}

function renderMissingReportHtml(report, failedCount) {
  const causeText = report.missing.length === 0
    ? `manifest 记录 failed ${failedCount}。`
    : (failedCount > 0
      ? `manifest 记录 failed ${failedCount}；按当前下载规则发现 ${report.missing.length} 项本地缺失。`
      : 'manifest 记录 failed 0；以下资源是当前下载规则需要、但旧版本未下载或未登记的历史遗漏（常见于早期章节的背景宽屏变体和特殊图层）。');
  const intro = `
    <div style="font-size:12px;color:var(--text-muted);line-height:1.8;margin-bottom:12px;">
      章节：<strong>${escapeHtml(report.warName)}</strong>（war ${report.warId}）· 已扫描 ${report.scriptCount} 个剧本<br>
      ${escapeHtml(causeText)}<br>
      台词引用已省略 <code>[r]</code>、<code>[line n]</code>、<code>[#注音:正文]</code> 等演出标记；再次下载仍失败时，通常是 Atlas 源站没有对应资源。
    </div>`;
  if (report.missing.length === 0) {
    return `${intro}<div style="padding:16px;border:1px solid var(--border);border-radius:8px;line-height:1.8;">
      没有发现实际缺失的本地文件。manifest 中的失败计数可能是旧的，点击「校验/补全」可以刷新计数。
    </div>`;
  }
  const items = report.missing.map((item) => {
    const usages = (item.usages || []).map((usage) => {
      const questText = (usage.quests || []).map((q) => {
        const spot = q.spotName ? `（${q.spotName}）` : '';
        return `${q.questId}「${q.questName}」${spot}`;
      }).join('；') || '未找到对应关卡';
      let contextHtml = '';
      if (usage.line > 0) {
        const lines = report.scriptLines.get(usage.scriptId) || [];
        const context = detectReportDialogue(lines, usage.line);
        const jumpQuest = (usage.quests || [])[0] || null;
        const jumpButton = (d) => {
          if (!jumpQuest || !d.line) return '';
          return `<button type="button" data-jump-war="${report.warId}" data-jump-quest="${jumpQuest.questId}" data-jump-script="${escapeHtml(String(usage.scriptId))}" data-jump-line="${d.line}" style="margin-left:6px;padding:0;border:0;background:none;color:var(--accent);cursor:pointer;font:inherit;font-size:11px;text-decoration:underline;">跳到这句</button>`;
        };
        const formatDialogue = (d) => `<div style="margin-top:2px;"><strong>${d.speaker ? `${escapeHtml(d.speaker)}：` : '旁白：'}</strong>${escapeHtml(cleanReportDialogue(d.text))}${jumpButton(d)}</div>`;
        const before = context.before.map((d) => `<div style="margin-top:4px;"><span style="color:var(--text-muted);">前文（第 ${d.line} 行）</span>${formatDialogue(d)}</div>`).join('');
        const after = context.after.map((d) => `<div style="margin-top:4px;"><span style="color:var(--text-muted);">后文（第 ${d.line} 行）</span>${formatDialogue(d)}</div>`).join('');
        contextHtml = `${before}${after}`;
      }
      return `<div style="margin-top:8px;padding:9px 11px;border-left:2px solid var(--accent);background:rgba(255,255,255,.025);line-height:1.7;">
        <div><strong>关卡：</strong>${escapeHtml(questText)}</div>
        <div><strong>剧本：</strong>${escapeHtml(usage.scriptId)}.txt · ${usage.line > 0 ? `第 ${usage.line} 行` : '文件缺失'}</div>
        ${usage.command ? `<div><strong>准确指令：</strong><code style="white-space:pre-wrap;word-break:break-all;">${escapeHtml(usage.command)}</code></div>` : ''}
        ${contextHtml}
      </div>`;
    }).join('');
    return `<div style="padding:12px;border:1px solid var(--border);border-radius:8px;margin-bottom:10px;">
      <div style="font-size:14px;font-weight:600;">${escapeHtml(item.label)}</div>
      <div style="margin-top:3px;font-size:12px;color:var(--text-muted);word-break:break-all;"><code>${escapeHtml(item.relPath)}</code></div>
      ${usages}
    </div>`;
  }).join('');
  return `${intro}${items}`;
}

async function showMissingReport(warId) {
  if (!desktop) return;
  const numWarId = Number(warId);
  setStatus(`正在定位 war/${numWarId} 的缺失资源…`);
  try {
    const report = await buildChapterMissingReport(numWarId);
    const entry = localIndex.manifest.chapters && localIndex.manifest.chapters[String(numWarId)];
    const failedCount = entry && entry.counts ? Number(entry.counts.failed) || 0 : 0;
    openModal('🔍 缺失资源定位', renderMissingReportHtml(report, failedCount));
    $('modal-body').querySelectorAll('[data-jump-quest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void jumpToMissingDialogue(
          Number(btn.dataset.jumpWar),
          Number(btn.dataset.jumpQuest),
          btn.dataset.jumpScript,
          Number(btn.dataset.jumpLine)
        );
      });
    });
    setStatus(`缺失定位完成：war/${numWarId} 发现 ${report.missing.length} 项本地缺失`);
  } catch (err) {
    openModal('🔍 缺失资源定位', `<div style="padding:14px;color:var(--danger);line-height:1.8;">定位失败：${escapeHtml(err.message)}</div>`);
    setStatus(`缺失定位失败：${err.message}`);
  }
}

async function jumpToMissingDialogue(warId, questId, scriptId, lineNumber) {
  const numWarId = Number(warId);
  const numQuestId = Number(questId);
  const numLine = Number(lineNumber);
  if (!desktop || !numWarId || !numQuestId || !scriptId || !numLine) return;
  closeInfoModal();
  $('saves-backdrop').style.display = 'none';
  $('dm-backdrop').style.display = 'none';
  setStatus(`正在跳转到 ${scriptId}.txt 第 ${numLine} 行…`);
  const jumpOptions = {
    startQuestId: numQuestId,
    startScriptId: String(scriptId),
    startScriptLine: numLine
  };
  try {
    if (app.isTitleVisible) {
      // startGameFromTitle 负责标题页忙碌状态、自动存档检查和隐藏标题页。
      await startGameFromTitle(numWarId, 0, 0, '', jumpOptions);
      return;
    }
    if (Number(app.warId) === numWarId && Array.isArray(app.quests) && app.quests.length > 0) {
      const questIdx = app.quests.findIndex((q) => Number(q.id) === numQuestId);
      if (questIdx >= 0) {
        for (let i = 0; i < 30 && app.isTransitioning; i += 1) {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        await loadQuest(questIdx, {
          startScriptId: String(scriptId),
          startScriptLine: numLine,
          keepAuto: false,
          showSectionCard: false
        });
        return;
      }
    }
    const ok = await loadWar(numWarId, { ...jumpOptions, keepAuto: false });
    if (!ok) showStageToast('跳转失败，请确认该章节已完整下载。', 'error');
  } catch (err) {
    showStageToast(`跳转失败：${err.message}`, 'error');
  }
}

function getFilteredChaptersForDm() {
  const cat = localIndex.dmCategory;
  const kw = localIndex.dmSearch.trim().toLowerCase();

  return localIndex.warCatalog.filter((ch) => {
    if (cat === 'main' && !ch.isMain) return false;
    else if (cat === 'downloaded' && !isChapterDownloaded(ch.id)) return false;
    else if (cat !== 'main' && cat !== 'downloaded' && ch.category !== cat) return false;

    if (kw) {
      const hay = `${ch.id} ${ch.name} ${ch.longName} ${ch.age || ''}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}

function updateSelectedButtonText() {
  const count = localIndex.selectedWarIds.size;
  const btn = $('btn-dl-selected');
  btn.textContent = `⬇️ 下载已勾选 (${count})`;
  btn.disabled = count === 0 || localIndex.batchState.active;
}

function updateBatchUi() {
  const b = localIndex.batchState;
  const banner = $('dm-batch-banner');
  const miniPill = $('batch-mini-pill');

  if (b && b.active) {
    const processed = (b.completedCount || 0) + (b.failedCount || 0);
    const pct = b.totalCount > 0 ? Math.min(99, Math.round((processed / b.totalCount) * 100)) : 0;
    banner.style.display = 'flex';
    $('dm-batch-title').textContent = `批量下载队列运行中（${processed}/${b.totalCount} 章，正在下载 war/${b.currentWarId || '--'}）`;
    $('dm-batch-fill').style.width = `${pct}%`;
    $('dm-batch-text').textContent = b.statusText || `剩余 ${b.queue ? b.queue.length : 0} 章排队中，可关闭此窗口边看边下`;

    miniPill.style.display = 'inline-flex';
    miniPill.textContent = `⏳ 后台下载 ${processed + 1}/${b.totalCount} (war/${b.currentWarId || ''})`;
  } else {
    banner.style.display = 'none';
    miniPill.style.display = 'none';
  }

  $('btn-dl-all-main').disabled = Boolean(b && b.active);
  updateSelectedButtonText();
}

function renderDownloadManager() {
  const stats = localIndex.stats;
  if (stats) {
    const chCount = Object.keys(localIndex.manifest.chapters || {}).length;
    const totalCatalog = localIndex.warCatalog.length;
    const mainCount = getMainChapters().length;
    const breakdown = stats.breakdown || {};
    const resourceDir = stats.resourceDir || stats.dataDir || '';
    $('dm-disk-stats').textContent =
      `目录共 ${totalCatalog} 章（主线 ${mainCount}）· 已离线 ${chCount} 章 · 占用 ${formatBytes(stats.totalBytes)}（剧本 ${formatBytes(breakdown.scripts?.bytes || 0)} / 背景 ${formatBytes(breakdown.back?.bytes || 0)} / 立绘 ${formatBytes(breakdown.chara?.bytes || 0)} / 特殊图层 ${formatBytes(breakdown.images?.bytes || 0)} / 动画 ${formatBytes(breakdown.movies?.bytes || 0)} / BGM ${formatBytes(breakdown.bgm?.bytes || 0)}）`;
    $('dm-data-path').textContent = `离线资源目录：${resourceDir || '--'}`;
    const cachePathEl = $('dm-cache-path');
    if (cachePathEl) {
      cachePathEl.textContent = `数据目录：${localIndex.dataDir || '--'} · 缓存目录：${localIndex.cacheDir || '--'}`;
    }
    const noteEl = $('dm-storage-note');
    if (noteEl) {
      const warningText = localIndex.resourceWarning || '';
      if (warningText) {
        noteEl.textContent = `⚠ ${warningText}`;
        noteEl.classList.add('is-warning');
        noteEl.classList.remove('is-success');
      } else {
        noteEl.textContent = '存档、设置、阅读进度和离线资源默认都在安装目录的 data 中；浏览器缓存固定在安装目录的 cache。';
        noteEl.classList.remove('is-warning', 'is-success');
      }
    }
  }

  updateBatchUi();

  const filtered = getFilteredChaptersForDm();
  const listEl = $('dm-chapter-list');
  listEl.innerHTML = '';

  if (filtered.length === 0) {
    listEl.innerHTML = '<div style="color:var(--text-muted);padding:16px;text-align:center;">当前筛选条件下暂无章节。如想查看全部活动与奏章，请点击右上角「🔄 拉取全服所有章节」。</div>';
    return;
  }

  const maxDisplay = 150;
  const sliced = filtered.slice(0, maxDisplay);

  sliced.forEach((ch) => {
    const alias = getChapterAlias(ch.id);
    const entry = localIndex.manifest.chapters[String(ch.id)]
      || (alias ? localIndex.manifest.chapters[String(alias.parentWarId)] : null);
    const aliasParent = alias
      ? localIndex.warCatalog.find((item) => Number(item.id) === alias.parentWarId)
      : null;
    const aliasParentLabel = alias
      ? `${aliasParent ? (aliasParent.longName || aliasParent.name || `war ${alias.parentWarId}`) : `war ${alias.parentWarId}`}（war ${alias.parentWarId}）`
      : '';
    const prog = localIndex.downloadProgress.get(ch.id);
    const isRunning = prog && (prog.phase === 'metadata' || prog.phase === 'scripts' || prog.phase === 'assets');
    const isQueued = localIndex.batchState.active && localIndex.batchState.queue.includes(ch.id);

    const card = document.createElement('div');
    card.className = `dm-card ${entry ? 'downloaded' : ''}`;

    const chProg = getChapterProgress(ch.id);
    const readTag = chProg && (chProg.totalSections || chProg.totalQuests)
      ? ` · 已读 ${chProg.completedSections !== undefined && chProg.completedSections !== null
        ? chProg.completedSections
        : (chProg.completedQuestIds ? chProg.completedQuestIds.length : 0)}/${chProg.totalSections || chProg.totalQuests} 节`
      : '';

    const metaText = alias
      ? `↪ 入口节点 · 实际剧情在 ${aliasParentLabel}${entry ? '（已随父章节离线）' : '（父章节尚未离线）'}${readTag}`
      : (entry
        ? `✅ 已离线 · ${entry.questCount} 节 / ${entry.scriptCount} 剧本 · 背景 ${entry.counts?.backs ?? 0} · 立绘 ${entry.counts?.charas ?? 0} · 特殊图层 ${entry.counts?.images ?? 0} · 动画 ${entry.counts?.movies ?? 0} · BGM ${entry.counts?.bgms ?? 0}${readTag}`
        : (isQueued ? '🕒 已加入批量下载队列，等待下载…' : `未下载到本地${ch.age ? ` · ${ch.age}` : ''}${readTag}`));

    card.innerHTML = `
      <div class="dm-card-top">
        <div class="dm-card-left">
          <input type="checkbox" ${localIndex.selectedWarIds.has(ch.id) ? 'checked' : ''} />
          <div style="min-width:0;">
            <div class="dm-card-title">${escapeHtml(ch.longName)} <span style="color:var(--text-muted);font-weight:400;font-size:12px;">(war_id: ${ch.id})</span></div>
            <div class="dm-card-meta">${escapeHtml(metaText)}</div>
          </div>
        </div>
        <div class="dm-card-actions"></div>
      </div>
    `;

    const checkbox = card.querySelector('input[type="checkbox"]');
    if (alias) {
      checkbox.checked = false;
      checkbox.disabled = true;
      checkbox.title = `该入口节点随父章节 war ${alias.parentWarId} 一起下载`;
    }
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) localIndex.selectedWarIds.add(ch.id);
      else localIndex.selectedWarIds.delete(ch.id);
      updateSelectedButtonText();
    });

    const actions = card.querySelector('.dm-card-actions');

    const playBtn = document.createElement('button');
    playBtn.textContent = '阅读';
    playBtn.addEventListener('click', () => {
      $('dm-backdrop').style.display = 'none';
      const rp = localIndex.readingProgress[String(ch.id)];
      const startInfo = getResumeStartInfo(ch.id, rp);
      if (app.isTitleVisible) {
        startGameFromTitle(
          ch.id,
          startInfo.startQuestIdx,
          startInfo.startStepPtr,
          `已进入：${ch.longName || ch.name || `war ${ch.id}`}`,
          startInfo
        );
        return;
      }
      loadWar(ch.id, startInfo);
    });
    actions.appendChild(playBtn);

    if (alias) {
      if (!entry) {
        const ownerBtn = document.createElement('button');
        ownerBtn.className = 'primary';
        ownerBtn.textContent = `下载所属章节 war ${alias.parentWarId}`;
        ownerBtn.disabled = Boolean(localIndex.batchState.active);
        ownerBtn.addEventListener('click', () => triggerChapterDownload(alias.parentWarId));
        actions.appendChild(ownerBtn);
      }
    } else if (isRunning) {
      const cancelBtn = document.createElement('button');
      cancelBtn.className = 'danger';
      cancelBtn.textContent = '取消';
      cancelBtn.addEventListener('click', () => {
        if (desktop) desktop.cancelDownload(ch.id);
      });
      actions.appendChild(cancelBtn);
    } else {
      const dlBtn = document.createElement('button');
      dlBtn.className = entry ? '' : 'primary';
      dlBtn.textContent = entry ? '校验/补全' : '下载';
      dlBtn.disabled = Boolean(localIndex.batchState.active);
      dlBtn.addEventListener('click', () => triggerChapterDownload(ch.id));
      actions.appendChild(dlBtn);

      if (entry) {
        const failedCount = Number(entry.counts && entry.counts.failed) || 0;
        const missBtn = document.createElement('button');
        missBtn.textContent = failedCount > 0 ? `缺失定位 (${failedCount})` : '缺失定位';
        missBtn.addEventListener('click', () => showMissingReport(ch.id));
        actions.appendChild(missBtn);
      }

      if (entry) {
        const delBtn = document.createElement('button');
        delBtn.className = 'danger';
        delBtn.textContent = '删除';
        delBtn.addEventListener('click', async () => {
          if (!desktop) return;
          delBtn.disabled = true;
          delBtn.textContent = '清理中…';
          const res = await desktop.deleteChapter(ch.id);
          await refreshStorageInfo();
          spriteManager.clearCache();
          setStatus(`已清理 war/${ch.id}，释放 ${formatBytes(res.freedBytes)}`);
        });
        actions.appendChild(delBtn);
      }
    }

    if (prog && (isRunning || prog.phase === 'error' || prog.phase === 'cancelled' || prog.phase === 'done')) {
      const wrap = document.createElement('div');
      wrap.className = 'dm-progress-wrap';
      const pct = Math.max(0, Math.min(100, Number(prog.percent || 0)));
      wrap.innerHTML = `
        <div class="dm-progress-bar"><div class="dm-progress-fill" style="width:${pct}%"></div></div>
        <div class="dm-progress-text">${escapeHtml(prog.message || '')}${prog.currentFile ? ` · ${escapeHtml(prog.currentFile)}` : ''}</div>
      `;
      card.appendChild(wrap);
    }

    listEl.appendChild(card);
  });

  if (filtered.length > maxDisplay) {
    const note = document.createElement('div');
    note.style.cssText = 'text-align:center;color:var(--text-muted);font-size:12px;padding:10px;';
    note.textContent = `当前分类共 ${filtered.length} 个章节，已展示前 ${maxDisplay} 项，可使用上方搜索框精准过滤。`;
    listEl.appendChild(note);
  }
}

function setDmStorageNotice(message, tone = 'info') {
  const note = $('dm-storage-note');
  if (!note) return;
  note.textContent = message;
  note.classList.toggle('is-warning', tone === 'warning');
  note.classList.toggle('is-success', tone === 'success');
}

async function triggerChapterDownload(warId) {
  if (!desktop) return;
  const id = Number(warId);
  if (!id) return;
  const targetId = getChapterStorageWarId(id);
  localIndex.downloadProgress.set(targetId, { warId: targetId, phase: 'metadata', message: '准备开始下载…', percent: 1 });
  renderDownloadManager();
  try {
    await desktop.startDownload(targetId);
    await refreshStorageInfo();
    await bgmManager.loadCatalog();
    spriteManager.clearCache();
    if (app.warId === targetId || app.warId === id) setSourceBadge(isChapterDownloaded(id));
  } catch (err) {
    localIndex.downloadProgress.set(targetId, { warId: targetId, phase: 'error', message: `下载失败：${err.message}`, percent: 0 });
    renderDownloadManager();
  }
}

async function triggerBatchDownload(warIds) {
  if (!desktop || !warIds || warIds.length === 0) return;
  const ids = [...new Set(warIds.map((id) => getChapterStorageWarId(id)).filter((id) => Number.isFinite(id) && id > 0))];
  if (ids.length === 0) return;
  try {
    setStatus(`正在启动批量下载队列（共 ${ids.length} 章）…`);
    const summary = await desktop.startBatchDownload(ids, { skipDownloaded: true });
    localIndex.selectedWarIds.clear();
    await refreshStorageInfo();
    await bgmManager.loadCatalog();
    spriteManager.clearCache();
    if (summary) {
      showStageToast(`📦 批量下载完成：成功 ${summary.completedCount} 章`);
    }
  } catch (err) {
    setStatus(`批量下载提示: ${err.message}`);
  }
}

async function syncFullWarCatalog() {
  if (!desktop) return;
  const btn = $('btn-sync-catalog');
  btn.disabled = true;
  btn.textContent = '同步中…';
  try {
    const list = await desktop.syncWarCatalog();
    mergeWarCatalog(list);
    refreshChapterSelectLabels();
    renderDownloadManager();
    showStageToast(`🔄 已拉取全服 ${localIndex.warCatalog.length} 个章节目录`);
    setStatus(`全章节目录已更新（共 ${localIndex.warCatalog.length} 章）`);
  } catch (err) {
    setStatus(`目录同步失败: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = '🔄 拉取全服所有章节';
  }
}

// ==========================================
// 通用弹窗（历史记录 / 在场表情 / AST）
// ==========================================
function setChapterPickerMode(active) {
  const backdrop = $('modal-backdrop');
  if (backdrop) backdrop.classList.toggle('fgo-picker-mode', Boolean(active));
}

function closeInfoModal() {
  $('modal-backdrop').style.display = 'none';
  setChapterPickerMode(false);
}

function openModal(title, htmlContent) {
  $('modal-title').textContent = title;
  $('modal-body').innerHTML = htmlContent;
  setChapterPickerMode(false);
  $('modal-backdrop').style.display = 'flex';
}

function showBacklog() {
  const entries = app.sessionBacklog.map((item) => {
    if (item.type === 'dialogue') {
      return `
        <div class="log-entry">
          <div class="log-speaker">${escapeHtml(item.speaker)}</div>
          <div>${item.html}</div>
        </div>
      `;
    }
    return `<div class="log-entry" style="color:#f3d27a;font-size:13px;">— ${escapeHtml(item.text)} —</div>`;
  });
  openModal('剧情历史记录（Backlog）', entries.reverse().join('') || '暂无记录');
}

async function showFaceInspector() {
  const state = app.lastRenderedState;
  const visible = state ? Object.entries(getMainStageCharas(state)) : [];
  if (visible.length === 0) {
    openModal('在场角色表情差分检查', '<div style="color:#9aa5b8;">当前画面没有显示角色立绘。</div>');
    return;
  }

  openModal('在场角色表情差分检查', '<div style="color:#9aa5b8;">正在读取表情贴图信息…</div>');
  const body = $('modal-body');
  body.innerHTML = '';

  for (const [slot, info] of visible) {
    const sprite = await spriteManager.getSprite(info.assetId);
    const section = document.createElement('div');
    section.style.marginBottom = '20px';

    const sizeInfo = sprite ? `${sprite.width}×${sprite.height} (主体高 ${sprite.bodyH}, 切片 ${sprite.faceSize})` : '';
    const alignText = sprite && sprite.faceOffset
      ? `${sizeInfo} · 对齐 (${sprite.faceOffset.x}, ${sprite.faceOffset.y}) · 误差 ${sprite.faceOffset.avgDiff} · 共 ${sprite.maxFaces} 格`
      : `${sizeInfo} · 该立绘无可用表情差分`;

    section.innerHTML = `
      <div style="font-weight:600;color:#8cc4ff;">槽位 ${escapeHtml(slot)} · ${escapeHtml(info.name || info.assetId)} (${escapeHtml(info.assetId)})</div>
      <div style="font-size:12px;color:#9aa5b8;margin-top:3px;">当前表情：Face #${info.faceId} ｜ ${alignText}</div>
    `;

    if (sprite && sprite.faceOffset && sprite.maxFaces > 0) {
      const grid = document.createElement('div');
      grid.className = 'face-debug-grid';

      for (let f = 0; f < Math.min(sprite.maxFaces, 24); f++) {
        if (!spriteManager.isTileNonEmpty(sprite, f)) continue;
        const card = document.createElement('div');
        card.className = 'face-debug-card';
        if (f === info.faceId) card.style.borderColor = '#4c8bf5';

        const cv = document.createElement('canvas');
        cv.width = 160;
        cv.height = 160;
        const ctx = cv.getContext('2d');
        const sx = (f % sprite.cols) * sprite.faceSize;
        const sy = sprite.bodyH + Math.floor(f / sprite.cols) * sprite.faceSize;
        ctx.drawImage(sprite.img, sx, sy, sprite.faceSize, sprite.faceSize, 0, 0, 160, 160);

        const label = document.createElement('span');
        label.textContent = f === info.faceId ? `Face #${f} (当前)` : `Face #${f}`;
        if (f === info.faceId) label.style.color = '#8cc4ff';

        card.appendChild(cv);
        card.appendChild(label);
        grid.appendChild(card);
      }
      section.appendChild(grid);
    }

    body.appendChild(section);
  }
}

function showAst() {
  const preview = app.ast.slice(0, 120);
  openModal(
    `当前小节中间态 AST（前 ${preview.length} / 共 ${app.ast.length} 条）`,
    `<pre class="ast-dump">${escapeHtml(JSON.stringify(preview, null, 2))}</pre>`
  );
}

// ==========================================
// FGO 风格标题画面
// ==========================================
let titleBusy = false;
let titleNotice = '';
let titleNoticeTone = 'info';

function getStoredSaveRecords() {
  const saves = localIndex.saves || {};
  return [saves.autoSave, saves.quickSave, ...Object.values(saves.slots || {})].filter(Boolean);
}

function hasAnySave() {
  return getStoredSaveRecords().some((record) => record && record.warId);
}

function setGameUiInert(inert) {
  const header = document.querySelector('header');
  const main = document.querySelector('main');
  if (header) header.inert = inert;
  if (main) main.inert = inert;
}

function refreshTitleScreen() {
  const hint = $('title-hint');
  if (!hint) return;
  const anySave = hasAnySave();
  const autoSave = localIndex.saves && localIndex.saves.autoSave;
  $('btn-title-new').disabled = titleBusy;
  $('btn-title-continue').disabled = titleBusy || !autoSave;
  $('btn-title-saves').disabled = titleBusy;
  $('btn-title-chapters').disabled = titleBusy;
  $('btn-title-resources').disabled = titleBusy;
  $('btn-title-update').disabled = titleBusy;
  hint.classList.toggle('is-loading', titleBusy);
  hint.classList.toggle('is-error', titleNoticeTone === 'error');

  if (titleNotice) {
    hint.textContent = titleNotice;
  } else if (autoSave) {
    const autoLabel = autoSave.questSectionLabel || '';
    const questPart = autoLabel
      ? `${autoLabel}${autoSave.questName && autoSave.questName !== autoLabel ? ` · ${autoSave.questName}` : ''}`
      : (autoSave.questName
        ? `${autoSave.questName} · 第 ${(autoSave.questIdx || 0) + 1} 节`
        : `第 ${(autoSave.questIdx || 0) + 1} 节`);
    hint.textContent = `自动存档：${questPart}`;
  } else if (anySave) {
    hint.textContent = '没有自动存档，可进入「存档管理」读取其他存档。';
  } else if (!anySave) {
    hint.textContent = '未检测到存档，请从“新游戏”或“章节选择”开始故事。';
  }
}

function setTitleBusy(busy, notice = '', tone = 'info') {
  titleBusy = Boolean(busy);
  titleNotice = notice || '';
  titleNoticeTone = tone;
  refreshTitleScreen();
}

function showTitleScreen() {
  stopAuto();
  if (app.moviePlayer && app.moviePlayer.isActive()) app.moviePlayer.stop();
  bgmManager.syncState(null);
  titleBusy = false;
  titleNotice = '';
  titleNoticeTone = 'info';
  app.isTitleVisible = true;
  $('title-screen').classList.remove('is-hidden');
  document.body.classList.add('title-mode');
  setGameUiInert(true);
  refreshTitleScreen();
  setStatus('标题画面');
}

function hideTitleScreen() {
  app.isTitleVisible = false;
  titleBusy = false;
  titleNotice = '';
  titleNoticeTone = 'info';
  $('title-screen').classList.add('is-hidden');
  document.body.classList.remove('title-mode');
  setGameUiInert(false);
}

async function startGameFromTitle(warId, startQuestIdx = 0, startStepPtr = 0, successText = '', startOptions = {}) {
  if (app.isTransitioning || !app.isTitleVisible) return;
  bgmManager.unlockOnGesture();
  const chapter = localIndex.warCatalog.find((item) => Number(item.id) === Number(warId));
  const chapterLabel = chapter ? (chapter.name || chapter.longName || `war ${warId}`) : `war ${warId}`;
  setTitleBusy(true, `正在载入「${chapterLabel}」…`);
  app.quests = [];
  app.currentQuestIdx = -1;
  app.ast = [];
  app.stopIndices = [];
  app.stepPtr = -1;
  app.sessionBacklog = [];
  app.readerBacklogKey = `${warId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  app.lastRenderedState = null;
  lastAutoSaveError = '';

  const ok = await loadWar(warId, {
    ...startOptions,
    startQuestIdx,
    startStepPtr,
    keepAuto: false
  });
  if (ok && app.currentQuestIdx >= 0) {
    // loadWar 在加载完成后已经写入自动存档，这里只检查写入状态。
    const autoSaveOk = desktop ? !lastAutoSaveError : true;
    hideTitleScreen();
    if (autoSaveOk) {
      setStatus(successText || `已进入：${app.warName}`);
    } else {
      setStatus(`${successText || '已进入游戏'} · 自动存档写入失败`);
      showStageToast(`⚠️ 自动存档失败：${lastAutoSaveError || '请检查数据目录写入权限'}`, 'error');
    }
  } else {
    setTitleBusy(false, `无法加载章节「${chapterLabel}」。请检查网络，或确认该章节已下载。`, 'error');
  }
}

async function startNewGame() {
  return startGameFromTitle(100, 0, 0, '新游戏已开始');
}

async function continueFromAutoSave() {
  if (app.isTransitioning || !app.isTitleVisible) return;
  const autoSave = localIndex.saves && localIndex.saves.autoSave;
  if (!autoSave) {
    refreshTitleScreen();
    return;
  }
  await loadFromSaveRecord(autoSave, '📂 已从自动存档继续');
}

let chapterPickerState = null;
let chapterPickerRequestVersion = 0;

function chapterPickerCategoryKey(chapter) {
  const key = chapter && chapter.category;
  if (CHAPTER_PICKER_CATEGORY_BY_KEY.has(key)) return key;
  return chapter && chapter.isMain ? 'ordeal' : 'event';
}

function hasChapterPickerEventName(chapter) {
  const name = String((chapter && (chapter.longName || chapter.name)) || '').trim();
  return Boolean(name) && name !== '-' && name !== '—';
}

function getChapterPickerBannerUrl(warId) {
  const id = Number(warId);
  if (!id) return '';
  if (CHAPTER_PICKER_LOCAL_BANNER_IDS.has(id)) return `./assets/banners/war_${id}.png`;
  return CHAPTER_BANNER_URLS[String(id)] || '';
}

function getChapterPickerChapters(categoryKey) {
  if (categoryKey === 'interlude') {
    const byId = new Map(localIndex.warCatalog.map((chapter) => [Number(chapter.id), chapter]));
    return CHAPTER_PICKER_INTERLUDE_IDS.map((id) => byId.get(id)).filter(Boolean);
  }
  return localIndex.warCatalog
    .filter((chapter) => chapterPickerCategoryKey(chapter) === categoryKey)
    .filter((chapter) => categoryKey !== 'event' || hasChapterPickerEventName(chapter))
    .sort((a, b) => (
      categoryKey === 'event'
        ? Number(b.id) - Number(a.id)
        : Number(a.id) - Number(b.id)
    ));
}

function getChapterPickerInitialCategory() {
  const autoSave = localIndex.saves && localIndex.saves.autoSave;
  const recent = Object.values(localIndex.readingProgress || {})
    .filter((progress) => progress && progress.warId)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0];
  const candidates = [autoSave && autoSave.warId, recent && recent.warId, app.warId];
  for (const warId of candidates) {
    const chapter = localIndex.warCatalog.find((item) => Number(item.id) === Number(warId));
    if (chapter) return chapterPickerCategoryKey(chapter);
  }
  return 'part1';
}

function formatChapterPickerLastRead(progress) {
  if (!progress) return '尚无阅读进度';
  const lastLabel = progress.lastQuestSectionLabel || '';
  if (lastLabel) {
    return `上次读到：${escapeHtml(lastLabel)}${progress.lastQuestName && progress.lastQuestName !== lastLabel ? `「${escapeHtml(progress.lastQuestName)}」` : ''}`;
  }
  if (progress.lastQuestName) return `上次读到：「${escapeHtml(progress.lastQuestName)}」`;
  return `上次读到：第 ${(progress.lastQuestIdx || 0) + 1} 节`;
}

function formatChapterPickerCardProgress(progress) {
  if (!progress) return '尚未开始';
  const label = progress.lastQuestSectionLabel || '';
  if (label) return `上次读到：${escapeHtml(label)}`;
  const name = progress.lastQuestName || '';
  if (name) return `上次读到：「${escapeHtml(name)}」`;
  return `上次读到：第 ${(progress.lastQuestIdx || 0) + 1} 节`;
}

function escapeChapterPickerAttribute(value) {
  return escapeHtml(value || '').replace(/"/g, '&quot;');
}

function renderChapterPickerTabs() {
  return CHAPTER_PICKER_CATEGORIES.map((category) => {
    const active = chapterPickerState.category === category.key;
    return `<button type="button" class="fgo-picker-tab${active ? ' is-active' : ''}" data-chapter-tab="${category.key}" role="tab" aria-selected="${active ? 'true' : 'false'}">${escapeHtml(category.label)}</button>`;
  }).join('');
}

function renderChapterPickerTop(title, subtitle) {
  return `
    <header class="fgo-picker-top">
      <div class="fgo-picker-brand" aria-hidden="true">
        <span class="fgo-picker-brand-cn">同人汇编版</span>
        <span class="fgo-picker-brand-name">IANsekai 出品</span>
        <span class="fgo-picker-brand-en">FAN-MADE COMPILATION EDITION</span>
      </div>
      <div class="fgo-picker-heading">
        <span class="fgo-picker-heading-line left" aria-hidden="true"></span>
        <div class="fgo-picker-heading-copy"><strong>${escapeHtml(title)}</strong><span aria-hidden="true">·</span><em>${escapeHtml(subtitle)}</em></div>
        <span class="fgo-picker-heading-line right" aria-hidden="true"></span>
      </div>
      <button type="button" class="fgo-picker-close" data-chapter-picker-close title="返回标题">
        <span class="fgo-picker-close-icon" aria-hidden="true">↩</span><span>返回标题</span>
      </button>
    </header>`;
}

function renderChapterPickerCard(chapter) {
  const warId = Number(chapter.id);
  const progress = getChapterProgress(warId);
  const progressText = progress ? formatChapterPickerCardProgress(progress) : '尚未开始';
  const bannerUrl = getChapterPickerBannerUrl(warId);
  const fullTitle = chapter.longName || chapter.name || `War ${warId}`;
  const coverTitle = chapter.name && chapter.name !== '-' && chapter.name !== '—' ? chapter.name : fullTitle;
  return `
    <button type="button" class="fgo-chapter-card" data-chapter-action="sections" data-war-id="${warId}" title="查看「${escapeChapterPickerAttribute(fullTitle)}」的小节">
      <span class="fgo-chapter-art${bannerUrl ? ' has-banner' : ''}">
        <span class="fgo-chapter-fallback">
          <small>CHAPTER</small>
          <strong>${escapeHtml(coverTitle)}</strong>
          <em>war_id ${warId}</em>
        </span>
        ${bannerUrl ? `<img src="${escapeChapterPickerAttribute(bannerUrl)}" alt="" loading="lazy" draggable="false" onload="this.parentElement.classList.add('is-loaded')" onerror="this.parentElement.classList.add('is-banner-missing');this.remove()">` : ''}
      </span>
      <span class="fgo-chapter-footer">
        <span class="fgo-chapter-progress">${progressText}</span>
        <span class="fgo-chapter-enter">查看小节<i aria-hidden="true">›</i></span>
      </span>
    </button>`;
}

function renderChapterPickerResults() {
  const state = chapterPickerState;
  if (!state) return '';
  const all = getChapterPickerChapters(state.category);
  const query = String(state.search || '').trim().toLowerCase();
  const chapters = query
    ? all.filter((chapter) => `${chapter.name || ''} ${chapter.longName || ''} ${chapter.id}`.toLowerCase().includes(query))
    : all;
  const category = CHAPTER_PICKER_CATEGORY_BY_KEY.get(state.category) || CHAPTER_PICKER_CATEGORIES[0];
  const pages = Math.max(1, Math.ceil(chapters.length / CHAPTER_PICKER_PAGE_SIZE));
  state.page = Math.min(Math.max(1, Number(state.page) || 1), pages);
  const pageChapters = chapters.slice((state.page - 1) * CHAPTER_PICKER_PAGE_SIZE, state.page * CHAPTER_PICKER_PAGE_SIZE);
  const chevron = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 4 12l8 8"/><path d="M20 4l-8 8 8 8"/></svg>';
  const previousDisabled = state.page <= 1 ? ' disabled' : '';
  const nextDisabled = state.page >= pages ? ' disabled' : '';
  const dots = pages <= 8
    ? Array.from({ length: pages }, (_, index) => {
        const pageNumber = index + 1;
        return `<button type="button" class="fgo-picker-dot${pageNumber === state.page ? ' is-active' : ''}" data-chapter-page-to="${pageNumber}" aria-label="第 ${pageNumber} 页"></button>`;
      }).join('')
    : `<span class="fgo-picker-progressbar" aria-hidden="true"><i style="width:${(state.page / pages * 100).toFixed(1)}%"></i></span>`;
  const caption = chapters.length === 0
    ? '没有匹配的章节'
    : `${state.page} / ${pages} · ${query ? `匹配 ${chapters.length} 章` : `${category.label} 章节选择`}`;
  if (chapters.length === 0) {
    return `
      <div class="fgo-picker-stage is-empty"><div class="fgo-picker-empty">没有匹配的章节。</div></div>
      <div class="fgo-picker-pagination">
        <div class="fgo-picker-page-rail"><i></i><div class="fgo-picker-dots"></div><i></i></div>
        <div class="fgo-picker-page-caption">${escapeHtml(caption)}</div>
      </div>`;
  }
  return `
    <div class="fgo-picker-stage">
      <button type="button" class="fgo-picker-arrow is-prev" data-chapter-page="-1" aria-label="上一页"${previousDisabled}>${chevron}</button>
      <div class="fgo-chapter-row">${pageChapters.map((chapter) => renderChapterPickerCard(chapter)).join('')}</div>
      <button type="button" class="fgo-picker-arrow is-next" data-chapter-page="1" aria-label="下一页"${nextDisabled}>${chevron}</button>
    </div>
    <div class="fgo-picker-pagination">
      <div class="fgo-picker-page-rail"><i></i><div class="fgo-picker-dots">${dots}</div><i></i></div>
      <div class="fgo-picker-page-caption">${escapeHtml(caption)}</div>
    </div>`;
}

function renderChapterPickerChaptersView() {
  const state = chapterPickerState;
  const category = CHAPTER_PICKER_CATEGORY_BY_KEY.get(state.category) || CHAPTER_PICKER_CATEGORIES[0];
  return `
    <div class="chapter-picker fgo-picker fgo-picker-chapters">
      <div class="fgo-picker-backdrop" aria-hidden="true"><img src="./assets/title-key-visual.png" alt="" draggable="false"></div>
      ${renderChapterPickerTop('章节选择', 'CHAPTER SELECT')}
      <div class="fgo-picker-tabs" role="tablist">${renderChapterPickerTabs()}</div>
      <div class="fgo-picker-toolbar">
        <div class="fgo-picker-toolbar-copy">
          <div class="fgo-picker-category-title">${escapeHtml(category.title)}</div>
          <div class="fgo-picker-category-desc">${escapeHtml(category.description)}</div>
        </div>
        <label class="fgo-picker-search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4.8 4.8"/></svg>
          <input id="chapter-picker-search" type="search" value="${escapeChapterPickerAttribute(state.search)}" placeholder="搜索章节名或 war_id…" autocomplete="off" spellcheck="false" />
        </label>
      </div>
      <div id="chapter-picker-results" class="fgo-picker-results">${renderChapterPickerResults()}</div>
    </div>`;
}

function renderChapterPickerSectionRow(quest, index, progress, targetWarId) {
  const lastRead = Boolean(progress && progress.lastQuestId !== undefined && progress.lastQuestId !== null && Number(progress.lastQuestId) === Number(quest.id));
  const fallbackLabel = `第 ${index + 1} 节`;
  const label = quest.catalogLabel || fallbackLabel;
  const name = quest.name && quest.name !== label ? quest.name : '';
  const classes = [
    'fgo-section-row',
    lastRead ? 'is-current' : '',
    quest.isPrelude ? 'is-prelude' : '',
    quest.isAuxiliary ? 'is-auxiliary' : ''
  ].filter(Boolean).join(' ');
  return `<button type="button" class="${classes}" data-chapter-section-id="${Number(quest.id)}" data-war-id="${Number(targetWarId)}">
    <span class="fgo-section-index">${escapeHtml(label)}</span>
    <span class="fgo-section-name">${escapeHtml(name || label)}</span>
    ${lastRead ? '<span class="fgo-section-current">上次读到</span>' : ''}
  </button>`;
}

function renderChapterPickerSectionsView() {
  const state = chapterPickerState;
  const sourceTitle = state.sourceChapter
    ? (state.sourceChapter.longName || state.sourceChapter.name || `War ${state.sourceWarId}`)
    : `War ${state.sourceWarId}`;
  const sections = Array.isArray(state.sections) ? state.sections : [];
  const targetWarId = state.targetWarId;
  const progress = targetWarId ? getChapterProgress(targetWarId) : null;
  const targetWar = state.targetWar;
  const targetName = targetWar ? (targetWar.longName || targetWar.name || '') : '';
  const category = CHAPTER_PICKER_CATEGORY_BY_KEY.get(state.category);
  const progressText = progress ? formatChapterPickerLastRead(progress) : '尚无阅读进度';
  const redirected = targetWarId && Number(state.sourceWarId) !== Number(targetWarId);
  const redirectNote = redirected
    ? `<div class="fgo-sections-note">「${escapeHtml(sourceTitle)}」是章节入口，实际小节来自 war_id ${targetWarId}${targetName ? `「${escapeHtml(targetName)}」` : ''}。</div>`
    : '';
  const sectionActions = targetWarId && sections.length > 0 && !state.loading && !state.error
    ? `<div class="fgo-section-actions">
        ${progress ? `<button class="fgo-picker-button is-primary" type="button" data-chapter-action="resume" data-war-id="${targetWarId}">继续上次</button>` : ''}
        <button class="fgo-picker-button" type="button" data-chapter-action="start" data-war-id="${targetWarId}">从本章开头开始</button>
      </div>`
    : '';
  let content = '';
  if (state.loading) {
    content = '<div class="fgo-picker-empty">正在读取章节小节…</div>';
  } else if (state.error) {
    content = `<div class="fgo-picker-error"><div>${escapeHtml(state.error)}</div>${state.sourceWarId ? '<button type="button" class="fgo-picker-button" data-chapter-picker-retry>重试</button>' : ''}</div>`;
  } else if (sections.length === 0) {
    content = '<div class="fgo-picker-empty">该章节没有可阅读的小节（可能只有战斗关卡或为入口占位）。</div>';
  } else {
    content = `<div class="fgo-section-list">
      ${sections.map((quest, index) => renderChapterPickerSectionRow(quest, index, progress, targetWarId)).join('')}
    </div>`;
  }
  const bannerUrl = getChapterPickerBannerUrl(state.sourceWarId);
  const coverTitle = state.sourceChapter && state.sourceChapter.name && state.sourceChapter.name !== '-' && state.sourceChapter.name !== '—'
    ? state.sourceChapter.name
    : sourceTitle;
  return `
    <div class="chapter-picker fgo-picker fgo-picker-sections">
      <div class="fgo-picker-backdrop" aria-hidden="true"><img src="./assets/title-key-visual.png" alt="" draggable="false"></div>
      ${renderChapterPickerTop('章节小节', 'SECTION LIST')}
      <div class="fgo-sections-panel">
        <div class="fgo-sections-head">
          <div class="fgo-sections-art${bannerUrl ? ' has-banner' : ''}">
            <span class="fgo-sections-art-fallback">
              <small>CHAPTER</small>
              <strong>${escapeHtml(coverTitle)}</strong>
              <em>war_id ${Number(state.sourceWarId)}</em>
            </span>
            ${bannerUrl ? `<img src="${escapeChapterPickerAttribute(bannerUrl)}" alt="" draggable="false" onload="this.parentElement.classList.add('is-loaded')" onerror="this.parentElement.classList.add('is-banner-missing');this.remove()">` : ''}
          </div>
          <div class="fgo-sections-copy">
            <button type="button" class="fgo-picker-back" data-chapter-picker-back>‹ 返回章节列表</button>
            <h2 class="fgo-sections-title">${escapeHtml(sourceTitle)}</h2>
            <div class="fgo-sections-meta">war_id ${Number(state.sourceWarId)}${redirected ? ` → ${targetWarId}` : ''}${category ? ` · ${escapeHtml(category.title)}` : ''}</div>
            <div class="fgo-sections-progress">${progressText}</div>
            ${sectionActions}
            ${redirectNote}
          </div>
        </div>
        ${content}
      </div>
    </div>`;
}

async function loadChapterPickerWar(warId, depth = 0) {
  let war = null;
  if (desktop) war = await desktop.getLocalWar(Number(warId));
  if (!war) {
    if (localIndex.offlineOnly) {
      throw new Error('该章节尚未下载到本地，无法读取小节列表。请先关闭纯离线模式并下载本章。');
    }
    const response = await fetch(`${API_BASE}/war/${warId}`);
    if (!response.ok) throw new Error(`读取章节失败：HTTP ${response.status}`);
    war = await response.json();
  }
  const sections = buildWarQuestCatalog(war);
  if (sections.length > 0 || depth >= 3) return { war, sections };
  const alias = getChapterAlias(warId);
  const parentWarId = Number(war.parentWarId) || Number(alias && alias.parentWarId) || 0;
  if (!parentWarId || parentWarId === Number(warId)) return { war, sections };
  const parent = await loadChapterPickerWar(parentWarId, depth + 1);
  return { war: parent.war, sections: parent.sections };
}

function renderChapterPickerModal() {
  if (!chapterPickerState) return;
  $('modal-title').textContent = chapterPickerState.view === 'sections'
    ? '章节小节'
    : '章节选择';
  $('modal-body').innerHTML = chapterPickerState.view === 'sections'
    ? renderChapterPickerSectionsView()
    : renderChapterPickerChaptersView();
  setChapterPickerMode(true);
  $('modal-backdrop').style.display = 'flex';
  bindChapterPickerEvents();
}

function showChapterPickerChapters() {
  if (!chapterPickerState) return;
  chapterPickerRequestVersion += 1;
  const scrollTop = chapterPickerState.chaptersScrollTop || 0;
  chapterPickerState.view = 'chapters';
  chapterPickerState.sourceWarId = null;
  chapterPickerState.sourceChapter = null;
  chapterPickerState.targetWarId = null;
  chapterPickerState.targetWar = null;
  chapterPickerState.sections = [];
  chapterPickerState.loading = false;
  chapterPickerState.error = '';
  renderChapterPickerModal();
  $('modal-body').scrollTop = scrollTop;
}

function openChapterPickerSections(warId) {
  if (!chapterPickerState) return;
  const numericWarId = Number(warId);
  const sourceChapter = localIndex.warCatalog.find((chapter) => Number(chapter.id) === numericWarId) || null;
  const previousScroll = chapterPickerState.view === 'chapters'
    ? ($('modal-body').scrollTop || 0)
    : (chapterPickerState.chaptersScrollTop || 0);
  chapterPickerRequestVersion += 1;
  const requestVersion = chapterPickerRequestVersion;
  chapterPickerState = {
    ...chapterPickerState,
    view: 'sections',
    chaptersScrollTop: previousScroll,
    sourceWarId: numericWarId,
    sourceChapter,
    targetWarId: null,
    targetWar: null,
    sections: [],
    loading: true,
    error: ''
  };
  renderChapterPickerModal();
  $('modal-body').scrollTop = 0;
  loadChapterPickerWar(numericWarId).then((loaded) => {
    if (requestVersion !== chapterPickerRequestVersion || !chapterPickerState || chapterPickerState.view !== 'sections') return;
    chapterPickerState.targetWarId = Number(loaded.war && loaded.war.id) || Number(loaded.war && loaded.war.parentWarId) || numericWarId;
    chapterPickerState.targetWar = loaded.war || null;
    chapterPickerState.sections = Array.isArray(loaded.sections) ? loaded.sections : [];
    chapterPickerState.loading = false;
    chapterPickerState.error = '';
    if ($('modal-backdrop').style.display !== 'flex') return;
    renderChapterPickerModal();
    $('modal-body').scrollTop = 0;
  }).catch((error) => {
    if (requestVersion !== chapterPickerRequestVersion || !chapterPickerState || chapterPickerState.view !== 'sections') return;
    chapterPickerState.loading = false;
    chapterPickerState.error = error && error.message ? error.message : String(error || '无法读取章节小节');
    if ($('modal-backdrop').style.display !== 'flex') return;
    renderChapterPickerModal();
    $('modal-body').scrollTop = 0;
  });
}

function bindChapterPickerEvents() {
  if (!chapterPickerState) return;
  const root = $('modal-body').querySelector('.chapter-picker');
  if (!root) return;
  root.addEventListener('click', (event) => {
    const target = event.target && event.target.closest
      ? event.target.closest('[data-chapter-tab], [data-chapter-action], [data-chapter-section-id], [data-chapter-picker-back], [data-chapter-picker-retry], [data-chapter-picker-close], [data-chapter-page], [data-chapter-page-to]')
      : null;
    if (!target || !chapterPickerState) return;
    if (target.hasAttribute('data-chapter-picker-close')) {
      closeInfoModal();
      return;
    }
    if (target.dataset.chapterPage || target.dataset.chapterPageTo) {
      chapterPickerState.page = target.dataset.chapterPageTo
        ? Math.max(1, Number(target.dataset.chapterPageTo) || 1)
        : Math.max(1, (Number(chapterPickerState.page) || 1) + Number(target.dataset.chapterPage || 0));
      const results = root.querySelector('#chapter-picker-results');
      if (results) results.innerHTML = renderChapterPickerResults();
      return;
    }
    if (target.dataset.chapterTab) {
      const category = target.dataset.chapterTab;
      if (!CHAPTER_PICKER_CATEGORY_BY_KEY.has(category)) return;
      chapterPickerState.category = category;
      chapterPickerState.search = '';
      chapterPickerState.page = 1;
      showChapterPickerChapters();
      $('modal-body').scrollTop = 0;
      return;
    }
    if (target.hasAttribute('data-chapter-picker-back')) {
      showChapterPickerChapters();
      return;
    }
    if (target.hasAttribute('data-chapter-picker-retry')) {
      if (chapterPickerState.sourceWarId) openChapterPickerSections(chapterPickerState.sourceWarId);
      return;
    }
    if (target.dataset.chapterSectionId) {
      if (app.isTransitioning) return;
      const warId = Number(target.dataset.warId);
      const questId = Number(target.dataset.chapterSectionId);
      closeInfoModal();
      startGameFromTitle(warId, 0, 0, '', { startQuestId: questId });
      return;
    }
    const action = target.dataset.chapterAction;
    if (!action) return;
    const warId = Number(target.dataset.warId);
    if (action === 'sections') {
      openChapterPickerSections(warId);
      return;
    }
    if (app.isTransitioning) return;
    closeInfoModal();
    if (action === 'resume') {
      const progress = getChapterProgress(warId);
      const startInfo = getResumeStartInfo(warId, progress);
      startGameFromTitle(warId, startInfo.startQuestIdx, startInfo.startStepPtr, '', startInfo);
    } else if (action === 'start') {
      startGameFromTitle(warId, 0, 0);
    }
  });
  const search = root.querySelector('#chapter-picker-search');
  if (search) {
    search.addEventListener('input', () => {
      if (!chapterPickerState) return;
      chapterPickerState.search = search.value;
      chapterPickerState.page = 1;
      const results = root.querySelector('#chapter-picker-results');
      if (results) results.innerHTML = renderChapterPickerResults();
    });
  }
}

function openChapterPicker() {
  if (app.isTransitioning) return;
  chapterPickerRequestVersion += 1;
  chapterPickerState = {
    view: 'chapters',
    category: getChapterPickerInitialCategory(),
    search: '',
    page: 1,
    chaptersScrollTop: 0,
    sourceWarId: null,
    sourceChapter: null,
    targetWarId: null,
    targetWar: null,
    sections: [],
    loading: false,
    error: ''
  };
  renderChapterPickerModal();
  $('modal-body').scrollTop = 0;
}

async function returnToTitle() {
  if (app.isTransitioning) return;
  stopAuto();
  let autoSaveOk = true;
  if (desktop && app.currentQuestIdx >= 0 && app.stepPtr >= 0) {
    autoSaveOk = await flushAutoSaveAndProgress();
  }
  showTitleScreen();
  if (!autoSaveOk) {
    setTitleBusy(false, `自动存档失败：${lastAutoSaveError || '请检查数据目录写入权限'}`, 'error');
  }
}

// ==========================================
// 事件绑定
// ==========================================
$('btn-load-war').addEventListener('click', () => {
  bgmManager.unlockOnGesture();
  const custom = $('custom-war').value.trim();
  const warId = Number(custom || $('war-select').value);
  const rp = localIndex.readingProgress[String(warId)];
  loadWar(warId, getResumeStartInfo(warId, rp));
});

$('master-name').addEventListener('change', (e) => {
  persistSettings({ masterName: e.target.value.trim() || '藤丸立香' });
});

// 存档弹窗事件
$('btn-title-new').addEventListener('click', startNewGame);
$('btn-title-continue').addEventListener('click', continueFromAutoSave);
$('btn-title-saves').addEventListener('click', () => openSavesModal('slots', true));
$('btn-title-chapters').addEventListener('click', openChapterPicker);
$('btn-title-resources').addEventListener('click', openDownloadManager);
$('btn-title-update').addEventListener('click', async () => {
  await openUpdaterModal();
  await runCheckUpdate(false);
});
$('btn-back-title').addEventListener('click', returnToTitle);
$('btn-open-saves').addEventListener('click', () => openSavesModal('slots'));
$('btn-close-saves').addEventListener('click', () => { $('saves-backdrop').style.display = 'none'; });
$('saves-backdrop').addEventListener('click', (e) => {
  if (e.target === $('saves-backdrop')) $('saves-backdrop').style.display = 'none';
});
$('btn-saves-tab-slots').addEventListener('click', () => switchSavesTab('slots'));
$('btn-saves-tab-progress').addEventListener('click', () => switchSavesTab('progress'));
$('btn-quick-save').addEventListener('click', performQuickSave);
$('btn-quick-load').addEventListener('click', performQuickLoad);

// 离线下载管理器事件
$('btn-open-dm').addEventListener('click', openDownloadManager);
$('batch-mini-pill').addEventListener('click', openDownloadManager);
$('btn-close-dm').addEventListener('click', () => { $('dm-backdrop').style.display = 'none'; });
$('dm-backdrop').addEventListener('click', (e) => {
  if (e.target === $('dm-backdrop')) $('dm-backdrop').style.display = 'none';
});
$('btn-sync-catalog').addEventListener('click', syncFullWarCatalog);
$('btn-dm-refresh').addEventListener('click', () => refreshStorageInfo());
$('btn-open-datadir').addEventListener('click', () => { if (desktop) desktop.openDataDir(); });
$('btn-change-resource-dir').addEventListener('click', async () => {
  if (!desktop || app.isTransitioning) return;
  if (typeof desktop.changeResourceDir !== 'function') {
    let coreVersion = '';
    try {
      const cfg = await desktop.getUpdaterConfig();
      coreVersion = cfg && cfg.bundledVersion ? ` v${cfg.bundledVersion}` : '';
    } catch (_) {}
    setDmStorageNotice(`当前安装核心${coreVersion}不包含更改资源目录所需的主进程接口；仅界面热更新不会补齐该功能，请下载并安装完整安装包后重试。`, 'warning');
    setStatus('当前安装核心不支持更改资源目录，请安装完整安装包。');
    return;
  }
  if (!app.isTitleVisible) {
    setDmStorageNotice('请先关闭资源管理并返回标题画面，再更改离线资源目录。', 'warning');
    setStatus('更改资源目录前请先返回标题画面。');
    return;
  }
  const btn = $('btn-change-resource-dir');
  const oldText = btn.textContent;
  btn.disabled = true;
  btn.textContent = '正在迁移…';
  setStatus('请在弹窗中选择新的离线资源目录…');
  try {
    const result = await desktop.changeResourceDir();
    if (!result || result.cancelled) return;
    if (!result.ok) {
      if (result.error) {
        setDmStorageNotice(`更改资源目录失败：${result.error}`, 'warning');
        setStatus(`更改资源目录失败：${result.error}`);
      }
      return;
    }
    const movedText = result.files
      ? `已迁移 ${result.files} 个文件（${formatBytes(result.bytes)}）。`
      : '未发现需要迁移的旧资源。';
    await refreshStorageInfo();
    const note = $('dm-storage-note');
    if (note) {
      note.textContent = result.cleanupFailed
        ? `✅ 资源目录已切换，但旧目录中仍残留部分文件，请手动检查：${result.resourceDir}`
        : `✅ 资源目录已切换到 ${result.resourceDir}。${movedText}`;
      note.classList.toggle('is-warning', Boolean(result.cleanupFailed));
      note.classList.toggle('is-success', !result.cleanupFailed);
    }
    setStatus(`离线资源目录已切换：${result.resourceDir}`);
  } catch (err) {
    const message = describeSaveError(err);
    setDmStorageNotice(`更改资源目录失败：${message}`, 'warning');
    setStatus(`更改资源目录失败：${message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = oldText;
  }
});
$('btn-offline-only').addEventListener('click', () => {
  localIndex.offlineOnly = !localIndex.offlineOnly;
  syncOfflineOnlyBtn();
  persistSettings({ offlineOnly: localIndex.offlineOnly });
  spriteManager.clearCache();
});
$('btn-cancel-batch').addEventListener('click', () => {
  if (desktop) desktop.cancelAllDownloads();
});

$('dm-category-tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab-btn');
  if (!btn) return;
  localIndex.dmCategory = btn.dataset.cat;
  $('dm-category-tabs').querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b === btn);
  });
  renderDownloadManager();
});

$('dm-search').addEventListener('input', (e) => {
  localIndex.dmSearch = e.target.value;
  renderDownloadManager();
});

$('btn-dl-all-main').addEventListener('click', () => {
  const mainIds = getMainChapters().map((c) => c.id);
  triggerBatchDownload(mainIds);
});

$('btn-dl-selected').addEventListener('click', () => {
  triggerBatchDownload([...localIndex.selectedWarIds]);
});

$('btn-select-undownloaded').addEventListener('click', () => {
  const filtered = getFilteredChaptersForDm();
  filtered.forEach((ch) => {
    if (!isChapterDownloaded(ch.id)) localIndex.selectedWarIds.add(ch.id);
  });
  renderDownloadManager();
});

$('btn-clear-selection').addEventListener('click', () => {
  localIndex.selectedWarIds.clear();
  renderDownloadManager();
});

$('btn-dm-custom-download').addEventListener('click', () => {
  const val = $('dm-custom-war').value.trim();
  if (val) triggerChapterDownload(Number(val));
});

// 舞台与播放控制事件
$('vn-stage').addEventListener('click', () => {
  bgmManager.unlockOnGesture();
  const cur = app.ast[app.stopIndices[app.stepPtr]];
  if (cur && cur.type === 'choice') return;
  nextStep(false);
});

$('audio-unlock-toast').addEventListener('click', (e) => {
  e.stopPropagation();
  bgmManager.unlockOnGesture();
});

$('bgm-pill').addEventListener('click', (e) => {
  e.stopPropagation();
  if (bgmManager.playState === 'blocked') bgmManager.unlockOnGesture();
  else bgmManager.toggleMute();
});

$('btn-mute').addEventListener('click', () => bgmManager.toggleMute());
$('bgm-volume').addEventListener('input', (e) => {
  bgmManager.setMasterVolume(Number(e.target.value) / 100);
});

$('btn-next').addEventListener('click', () => nextStep(false));
$('btn-prev').addEventListener('click', prevStep);
$('btn-auto').addEventListener('click', toggleAuto);
$('btn-continuous').addEventListener('click', toggleContinuous);
$('btn-face-toggle').addEventListener('click', toggleFaceCompositing);
$('btn-backlog').addEventListener('click', showBacklog);
$('btn-face-inspect').addEventListener('click', showFaceInspector);
$('btn-ast').addEventListener('click', showAst);
$('btn-close-modal').addEventListener('click', closeInfoModal);
$('modal-backdrop').addEventListener('click', (e) => {
  if (e.target === $('modal-backdrop')) closeInfoModal();
});

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

  // The AGPL ADV renderer owns its own keyboard shortcuts while mounted.
  // Keep F5 as the existing quick-save entry point and let everything else
  // pass through to ReaderView instead of also advancing the legacy stage.
  if (app.readerEngineActive) {
    if ($('saves-backdrop').style.display === 'flex') {
      const target = e.target instanceof HTMLElement ? e.target : null;
      const typing = Boolean(target?.closest('input, textarea, select, [role="textbox"]') || target?.isContentEditable);
      if (e.code === 'Escape') {
        e.preventDefault();
        closeReaderSaveModal();
        return;
      }
      // The note field must keep receiving text. Everything else in the modal
      // should not leak into the reader shortcuts underneath it.
      if (typing) return;
      e.stopImmediatePropagation();
      if (e.code === 'F5' || ((e.ctrlKey || e.metaKey) && e.code === 'KeyS')) e.preventDefault();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
      e.preventDefault();
      void openReaderEngineSaveManager();
      return;
    }
    if (e.code === 'F5') {
      e.preventDefault();
      performQuickSave();
    }
    return;
  }

  // 标题画面只保留菜单和存档弹窗的键盘操作，避免空格/回车/快捷键误触剧情。
  if (app.isTitleVisible) {
    if (e.code === 'Escape') {
      $('dm-backdrop').style.display = 'none';
      closeInfoModal();
      $('saves-backdrop').style.display = 'none';
      $('updater-backdrop').style.display = 'none';
    }
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
    e.preventDefault();
    openSavesModal('slots');
    return;
  }
  if (e.code === 'F5') {
    e.preventDefault();
    performQuickSave();
    return;
  }
  if (e.code === 'F9') {
    e.preventDefault();
    performQuickLoad();
    return;
  }

  const anyModalOpen =
    $('dm-backdrop').style.display === 'flex' ||
    $('saves-backdrop').style.display === 'flex' ||
    $('updater-backdrop').style.display === 'flex' ||
    $('modal-backdrop').style.display === 'flex';

  if (anyModalOpen) {
    if (e.code === 'Escape') {
      $('dm-backdrop').style.display = 'none';
      $('saves-backdrop').style.display = 'none';
      $('updater-backdrop').style.display = 'none';
      closeInfoModal();
    }
    return;
  }

  bgmManager.unlockOnGesture();
  if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight') {
    e.preventDefault();
    const cur = app.ast[app.stopIndices[app.stepPtr]];
    if (!cur || cur.type !== 'choice') nextStep(false);
  } else if (e.code === 'ArrowLeft') {
    e.preventDefault();
    prevStep();
  } else if (e.code === 'KeyM') {
    bgmManager.toggleMute();
  }
});

// ==========================================
// 客户端启动引导
// ==========================================
async function bootstrap() {
  let settings = {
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

  if (desktop) {
    const [info, offsets, versionInfo] = await Promise.all([
      desktop.getStorageInfo(),
      desktop.getFaceOffsets(),
      desktop.getUpdaterConfig().catch(() => null)
    ]);
    localIndex.manifest = info.manifest || { version: 1, chapters: {} };
    localIndex.stats = info.stats || null;
    localIndex.assetSet = new Set(info.assetIndex || []);
    localIndex.faceOffsets = offsets || {};
    if (info.saves) localIndex.saves = info.saves;
    if (info.readingProgress) localIndex.readingProgress = info.readingProgress;
    if (info.batchState) localIndex.batchState = info.batchState;
    localIndex.dataDir = info.dataDir || '';
    localIndex.cacheDir = info.cacheDir || '';
    mergeWarCatalog(info.warCatalog);
    applyVersionInfo(versionInfo);

    settings = { ...settings, ...(info.settings || {}) };
    localIndex.offlineOnly = Boolean(settings.offlineOnly);

    desktop.onDownloadProgress((prog) => {
      localIndex.downloadProgress.set(Number(prog.warId), prog);
      if ($('dm-backdrop').style.display === 'flex') renderDownloadManager();
      if (prog.phase === 'done') {
        setStatus(`离线下载完成：war/${prog.warId}`);
        refreshStorageInfo().catch(() => {});
      }
    });

    desktop.onBatchProgress((bState) => {
      localIndex.batchState = bState;
      updateBatchUi();
      if ($('dm-backdrop').style.display === 'flex') renderDownloadManager();
      if (bState.statusText) setStatus(bState.statusText);
    });

    desktop.onUpdaterProgress((prog) => {
      $('upd-progress-wrap').style.display = 'flex';
      $('upd-progress-fill').style.width = `${Math.max(0, Math.min(100, Number(prog.percent || 0)))}%`;
      $('upd-progress-text').textContent = prog.message || '';
    });

    // 启动 3 秒后静默检查一次 GitHub 更新（纯离线模式下跳过）
    setTimeout(() => {
      if (!localIndex.offlineOnly) {
        $('upd-repo-input').value = settings.updateRepo || 'IANsekai/FGO-visual-novel';
        $('upd-branch-input').value = settings.updateBranch || 'main';
        runCheckUpdate(true).catch(() => {});
      }
    }, 3000);
  }

  $('master-name').value = settings.masterName || '藤丸立香';
  app.continuousMode = settings.continuousMode !== false;
  app.faceCompositing = settings.faceCompositing !== false;

  $('btn-continuous').textContent = app.continuousMode ? '连续章节：开' : '连续章节：关';
  $('btn-continuous').classList.toggle('active-toggle', app.continuousMode);
  $('btn-face-toggle').textContent = app.faceCompositing ? '表情拼脸：开' : '表情拼脸：关';
  $('btn-face-toggle').classList.toggle('active-toggle', app.faceCompositing);

  bgmManager.initVolume(settings.bgmVolume, settings.bgmMuted);
  refreshChapterSelectLabels();
  syncOfflineOnlyBtn();
  updateBatchUi();
  bgmManager.loadCatalog();

  // 每次启动都在后台刷新一次全服目录（纯离线模式下跳过），
  // 避免旧缓存导致新章节（例如“终章”）永远不出现。
  if (desktop && !localIndex.offlineOnly) {
    desktop.syncWarCatalog().then((list) => {
      mergeWarCatalog(list);
      refreshChapterSelectLabels();
      if ($('dm-backdrop').style.display === 'flex') renderDownloadManager();
    }).catch(() => {});
  }

  // 先停留在标题画面；由玩家选择新游戏、继续游戏或章节选择后再进入剧情。
  showTitleScreen();
}

// ==========================================
// GitHub 在线增量更新面板
// ==========================================
const updaterState = {
  config: null,
  lastCheck: null
};

function shortSha(sha) {
  return sha ? String(sha).slice(0, 7) : '';
}

function formatBuildVersion(version, sha) {
  const short = shortSha(sha);
  return `v${version || '1.0.2'}${short ? ` (${short})` : ''}`;
}

function applyVersionInfo(cfg) {
  const version = (cfg && cfg.currentVersion) || '1.0.2';
  const sha = cfg && (cfg.currentSha || cfg.installedSha || cfg.bundledSha);
  const label = formatBuildVersion(version, sha);
  const footer = $('title-version');
  const header = $('app-version-label');
  if (footer) footer.textContent = `${label} · WINDOWS DESKTOP`;
  if (header) header.textContent = label;
  if (header) header.title = cfg && cfg.buildDate ? `安装包构建时间：${formatDateTime(cfg.buildDate)}` : '';
  document.title = `FGO 剧情视觉小说客户端 ${label}`;
}

function setUpdateIndicators(visible) {
  $('update-dot').classList.toggle('show', visible);
  const titleDot = $('title-update-dot');
  if (titleDot) titleDot.classList.toggle('show', visible);
}

async function openUpdaterModal() {
  $('updater-backdrop').style.display = 'flex';
  if (!desktop) return;
  const cfg = await desktop.getUpdaterConfig();
  updaterState.config = cfg;
  applyVersionInfo(cfg);
  $('upd-repo-input').value = cfg.repo || 'IANsekai/FGO-visual-novel';
  $('upd-branch-input').value = cfg.branch || 'main';
  $('upd-local-info').textContent = `当前版本：${formatBuildVersion(cfg.currentVersion, cfg.currentSha || cfg.installedSha || cfg.bundledSha)}`;
  const builtInfo = formatBuildVersion(cfg.bundledVersion, cfg.bundledSha);
  $('upd-build-info').textContent = `安装包内置：${builtInfo}${cfg.buildDate ? ` · 构建于 ${formatDateTime(cfg.buildDate)}` : ''}`;
  if (!cfg.isPackaged) {
    $('upd-mode-tag').textContent = '🟢 源码模式（支持全量更新）';
  } else if (cfg.isPortable) {
    $('upd-mode-tag').textContent = cfg.hasOverride ? '🟢 便携版（已热更新）' : '🟢 便携版（支持前端热更）';
  } else {
    $('upd-mode-tag').textContent = cfg.hasOverride ? '🟢 安装版（已热更新）' : '🟢 安装版（支持前端热更）';
  }
  $('upd-mode-tag').classList.add('local');
  $('btn-upd-reset').style.display = (cfg.isPackaged && cfg.hasOverride) ? 'inline-block' : 'none';
  $('btn-upd-relaunch').style.display = 'none';
  $('upd-progress-wrap').style.display = 'none';

  if (updaterState.lastCheck) {
    renderUpdateCheckResult(updaterState.lastCheck);
  }
}

function renderUpdateCheckResult(info) {
  const box = $('upd-result');
  const applyBtn = $('btn-upd-apply');
  const localLabel = formatBuildVersion(info.currentVersion, info.localSha);
  const remoteLabel = formatBuildVersion(info.remoteVersion, info.remoteSha || info.remoteShortSha);
  if (info.hasUpdate) {
    setUpdateIndicators(true);
    const heading = info.versionNewer
      ? `🎉 发现新版本：${escapeHtml(remoteLabel)}`
      : `🎉 发现新的构建：${escapeHtml(remoteLabel)}`;
    box.innerHTML = `
      <div style="color:#96f0b6;font-weight:600;margin-bottom:4px;">${heading}</div>
      <div>最新提交：${escapeHtml(info.commitMessage || '无提交说明')}</div>
      <div style="font-size:12px;color:var(--text-muted);margin-top:3px;">当前运行：${escapeHtml(localLabel)} · 远程分支：${escapeHtml(remoteLabel)}</div>
      <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">更新时间：${escapeHtml(formatDateTime(info.commitDate))}</div>
    `;
    applyBtn.disabled = false;
    applyBtn.textContent = '⬇️ 立即拉取更新';
  } else {
    setUpdateIndicators(false);
    box.innerHTML = `
      <div style="color:#8cc4ff;font-weight:600;margin-bottom:4px;">✅ 未发现可更新版本</div>
      <div>当前运行：${escapeHtml(localLabel)} · 远程分支：${escapeHtml(remoteLabel)}</div>
      <div>最新提交：${escapeHtml(info.commitMessage || '无提交说明')}</div>
      <div style="font-size:12px;color:var(--text-muted);margin-top:3px;">更新时间：${escapeHtml(formatDateTime(info.commitDate))}（如本地曾手动改坏文件，也可点击下方强制重新同步）</div>
    `;
    applyBtn.disabled = false;
    applyBtn.textContent = '🔄 强制重新同步';
  }
}

async function runCheckUpdate(silent = false) {
  if (!desktop) return;
  const repo = ($('upd-repo-input') && $('upd-repo-input').value.trim()) || 'IANsekai/FGO-visual-novel';
  const branch = ($('upd-branch-input') && $('upd-branch-input').value.trim()) || 'main';
  persistSettings({ updateRepo: repo, updateBranch: branch });

  const checkBtn = $('btn-upd-check');
  if (!silent) {
    checkBtn.disabled = true;
    checkBtn.textContent = '检查中…';
    $('upd-result').textContent = `正在连接 GitHub (${repo} / ${branch}) 检查最新提交…`;
  }

  try {
    const info = await desktop.checkUpdate(repo, branch);
    updaterState.lastCheck = info;
    if (info.hasUpdate) {
      setUpdateIndicators(true);
      if (silent) {
        const label = formatBuildVersion(info.remoteVersion, info.remoteSha || info.remoteShortSha);
        showStageToast(`🎉 检测到 GitHub 新${info.versionNewer ? '版本' : '构建'} (${label})，点击顶部「🔄 更新」拉取`);
      }
    } else {
      setUpdateIndicators(false);
    }
    if (!silent || $('updater-backdrop').style.display === 'flex') {
      renderUpdateCheckResult(info);
    }
  } catch (err) {
    if (!silent) {
      $('upd-result').innerHTML = `<span style="color:#ff9c9c;">检查更新失败：${escapeHtml(err.message)}</span>`;
    }
  } finally {
    if (!silent) {
      checkBtn.disabled = false;
      checkBtn.textContent = '检查更新';
    }
  }
}

async function runApplyUpdate() {
  if (!desktop) return;
  const repo = $('upd-repo-input').value.trim() || 'IANsekai/FGO-visual-novel';
  const branch = $('upd-branch-input').value.trim() || 'main';
  const check = updaterState.lastCheck;

  const applyBtn = $('btn-upd-apply');
  applyBtn.disabled = true;
  applyBtn.textContent = '更新中…';
  $('upd-progress-wrap').style.display = 'flex';
  $('upd-progress-fill').style.width = '5%';
  $('upd-progress-text').textContent = '正在准备拉取更新…';

  try {
    const res = await desktop.applyUpdate({
      repo,
      branch,
      remoteSha: check ? check.remoteSha : null,
      remoteVersion: check ? check.remoteVersion : null
    });
    setUpdateIndicators(false);
    $('btn-upd-relaunch').style.display = 'inline-block';
    let extraNote = '';
    if (res.isPackaged && res.skippedMainChanges) {
      extraNote = '<br><span style="color:#ffd98e;">提示：便携版已热更新界面与立绘引擎；本次提交还包含主进程文件改动，如需主进程同步可重新双击打包一次。</span>';
    }
    $('upd-result').innerHTML = `
      <div style="color:#96f0b6;font-weight:600;">✅ 更新写入成功（共同步 ${res.updatedCount} 个源码文件）</div>
      <div>点击右下角「🚀 立即重启生效」即可使用最新代码。${extraNote}</div>
    `;
  } catch (err) {
    $('upd-result').innerHTML = `<span style="color:#ff9c9c;">拉取更新失败：${escapeHtml(err.message)}</span>`;
    applyBtn.disabled = false;
    applyBtn.textContent = '重试拉取更新';
  }
}

$('btn-open-updater').addEventListener('click', openUpdaterModal);
$('btn-close-updater').addEventListener('click', () => { $('updater-backdrop').style.display = 'none'; });
$('updater-backdrop').addEventListener('click', (e) => {
  if (e.target === $('updater-backdrop')) $('updater-backdrop').style.display = 'none';
});
$('btn-open-github-repo').addEventListener('click', () => {
  const repo = $('upd-repo-input').value.trim() || 'IANsekai/FGO-visual-novel';
  if (desktop) desktop.openExternal(`https://github.com/${repo}`);
});
$('btn-upd-check').addEventListener('click', () => runCheckUpdate(false));
$('btn-upd-apply').addEventListener('click', runApplyUpdate);
$('btn-upd-relaunch').addEventListener('click', () => {
  if (desktop) desktop.relaunchApp();
});
$('btn-upd-reset').addEventListener('click', async () => {
  if (!desktop) return;
  await desktop.resetUpdateOverride();
  desktop.relaunchApp();
});

bootstrap();
