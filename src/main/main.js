const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { Readable } = require('stream');
const { app, BrowserWindow, dialog, ipcMain, protocol, shell } = require('electron');
const { LocalStorageManager, migrateResourceData } = require('./storage');
const { migrateInstallStorageLayout } = require('./storageLayout');
const { ChapterDownloader } = require('./downloader');
const { GitHubUpdater } = require('./updater');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'fgo-local',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
]);

const MIME_MAP = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.opus': 'audio/ogg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

let storageLayout = null;
let storageLayoutWarning = '';

function resolveDataDir() {
  if (storageLayout && storageLayout.dataDir) return storageLayout.dataDir;
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    // 便携版：数据放在便携 EXE 同目录的 data/ 下，方便整体拷贝。
    return path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'data');
  }
  if (!app.isPackaged) {
    // 源码开发：使用仓库根目录的 data/（已在 .gitignore 中忽略）。
    return path.resolve(__dirname, '..', '..', 'data');
  }
  return path.join(path.dirname(app.getPath('exe')), 'data');
}

function readStoredResourceDir(dataDir) {
  try {
    const raw = fs.readFileSync(path.join(dataDir, 'state', 'settings.json'), 'utf-8');
    const settings = JSON.parse(raw);
    if (typeof settings.resourceDir === 'string' && settings.resourceDir.trim()
      && path.isAbsolute(settings.resourceDir)) {
      return path.resolve(settings.resourceDir);
    }
  } catch (_) {}
  return null;
}

function getDefaultResourceDir(dataDir) {
  return dataDir;
}

function isSamePath(a, b) {
  const left = path.resolve(a);
  const right = path.resolve(b);
  return process.platform === 'win32'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

async function prepareResourceDir(dataDir) {
  const ensureUsableDir = async (dir) => {
    await fsp.mkdir(dir, { recursive: true });
    await fsp.access(dir, fs.constants.W_OK);
  };

  const envDir = process.env.FGO_VN_RESOURCE_DIR;
  if (envDir && path.isAbsolute(envDir)) {
    const resolved = path.resolve(envDir);
    try {
      await ensureUsableDir(resolved);
      return { resourceDir: resolved, persist: false, source: 'environment' };
    } catch (err) {
      return {
        resourceDir: dataDir,
        persist: false,
        source: 'fallback',
        warning: `无法使用环境变量指定的资源目录 ${resolved}：${err.message}。`
      };
    }
  }

  const storedDir = readStoredResourceDir(dataDir);
  if (storedDir) {
    try {
      await ensureUsableDir(storedDir);
      return { resourceDir: storedDir, persist: false, source: 'settings' };
    } catch (err) {
      return {
        resourceDir: dataDir,
        persist: false,
        source: 'fallback',
        warning: `无法访问已设置的资源目录 ${storedDir}：${err.message}。本次临时使用 data 目录，请连接该磁盘后在资源管理中重新选择。`
      };
    }
  }

  const preferredDir = getDefaultResourceDir(dataDir);
  if (isSamePath(preferredDir, dataDir)) {
    return { resourceDir: dataDir, persist: false, source: 'same-as-state' };
  }

  try {
    const migration = await migrateResourceData(dataDir, preferredDir);
    if (!migration.migrated) await ensureUsableDir(preferredDir);
    return {
      resourceDir: preferredDir,
      persist: true,
      source: 'default-d-drive',
      migration,
      warning: migration && migration.reason === 'target-not-empty'
        ? `${preferredDir} 中已有文件，已直接作为资源目录使用；旧目录里的离线资源未自动迁移。`
        : (migration && migration.cleanupFailed
          ? '离线资源已迁移，但旧目录中仍有部分文件未能删除，请稍后手动清理。'
          : '')
    };
  } catch (err) {
    return {
      resourceDir: dataDir,
      persist: false,
      source: 'fallback',
      warning: `无法迁移离线资源到 ${preferredDir}：${err.message}。本次将临时使用原数据目录，请在资源管理中重新选择位置。`
    };
  }
}

function configureInstallStorage() {
  if (!app.isPackaged) return;
  const legacyUserDataDir = app.getPath('userData');
  const installRoot = process.env.PORTABLE_EXECUTABLE_DIR
    ? path.resolve(process.env.PORTABLE_EXECUTABLE_DIR)
    : path.dirname(app.getPath('exe'));
  const dataDir = path.join(installRoot, 'data');
  const cacheDir = path.join(installRoot, 'cache');
  try {
    const migration = migrateInstallStorageLayout({ installRoot, legacyUserDataDir });
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(cacheDir, { recursive: true });
    app.setPath('userData', cacheDir);
    app.setPath('sessionData', cacheDir);
    storageLayout = { installRoot, dataDir, cacheDir, migration };
    storageLayoutWarning = (migration.warnings || []).join('；');
  } catch (err) {
    console.error('无法初始化安装目录内的 data/cache，将回退到兼容目录:', err);
    storageLayoutWarning = `无法将 data/cache 迁移到安装目录：${err.message}。本次使用兼容目录，请检查安装目录写入权限。`;
    storageLayout = {
      installRoot,
      dataDir: path.join(legacyUserDataDir, 'data'),
      cacheDir: null,
      migration: null
    };
  }
}

let mainWindow = null;
let storage = null;
let downloader = null;
let updater = null;
let startupResourceWarning = '';
let resourceMigrationInProgress = false;

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function registerLocalAssetProtocol() {
  protocol.handle('fgo-local', async (request) => {
    try {
      const parsedUrl = new URL(request.url);
      const rawRel = decodeURIComponent(parsedUrl.pathname).replace(/^\/+/, '');
      const fullPath = storage.resolveDataPath(rawRel);

      let stat;
      try {
        stat = await fsp.stat(fullPath);
      } catch (_) {
        return new Response('Not Found', { status: 404 });
      }
      if (!stat.isFile()) return new Response('Not Found', { status: 404 });

      const ext = path.extname(fullPath).toLowerCase();
      const contentType = MIME_MAP[ext] || 'application/octet-stream';
      const baseHeaders = {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=86400'
      };

      if (request.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: { ...baseHeaders, 'Content-Length': String(stat.size) }
        });
      }

      const rangeHeader = request.headers.get('range');
      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d*)-(\d*)/);
        if (match) {
          const start = match[1] ? parseInt(match[1], 10) : 0;
          const end = match[2] ? Math.min(parseInt(match[2], 10), stat.size - 1) : stat.size - 1;
          if (start > end || start >= stat.size) {
            return new Response(null, {
              status: 416,
              headers: { 'Content-Range': `bytes */${stat.size}` }
            });
          }
          const chunkSize = end - start + 1;
          const nodeStream = fs.createReadStream(fullPath, { start, end });
          nodeStream.on('error', () => {});
          return new Response(Readable.toWeb(nodeStream), {
            status: 206,
            headers: {
              ...baseHeaders,
              'Content-Range': `bytes ${start}-${end}/${stat.size}`,
              'Content-Length': String(chunkSize)
            }
          });
        }
      }

      const nodeStream = fs.createReadStream(fullPath);
      nodeStream.on('error', () => {});
      return new Response(Readable.toWeb(nodeStream), {
        status: 200,
        headers: {
          ...baseHeaders,
          'Content-Length': String(stat.size)
        }
      });
    } catch (err) {
      return new Response(`Internal Error: ${err.message}`, { status: 500 });
    }
  });
}

function registerIpcHandlers() {
  ipcMain.handle('storage:getInfo', async () => {
    const [manifest, stats, settings, assetIndex, warCatalog, saves, readingProgress] = await Promise.all([
      storage.getManifest(),
      storage.getDiskStats(),
      storage.getSettings(),
      storage.getLocalAssetIndex(),
      storage.getLocalWarCatalog(),
      storage.getSaves(),
      storage.getReadingProgress()
    ]);
    return {
      manifest,
      stats,
      settings,
      assetIndex,
      warCatalog,
      saves,
      readingProgress,
      batchState: downloader.getBatchState(),
      resourceWarning: startupResourceWarning,
      dataDir: storage.dataDir,
      cacheDir: storageLayout && storageLayout.cacheDir ? storageLayout.cacheDir : null
    };
  });

  ipcMain.handle('storage:openDataDir', async () => {
    await shell.openPath(storage.resourceDir);
    return storage.resourceDir;
  });

  ipcMain.handle('storage:changeResourceDir', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { ok: false, error: '主窗口尚未就绪。' };
    }
    if (resourceMigrationInProgress) {
      return { ok: false, error: '已有资源目录迁移任务正在进行，请稍候。' };
    }
    if (downloader.isBusy()) {
      return { ok: false, error: '当前有下载任务正在运行，请等待下载完成或取消后再更改资源目录。' };
    }

    const picked = await dialog.showOpenDialog(mainWindow, {
      title: '选择离线资源存储位置',
      buttonLabel: '选择此文件夹',
      defaultPath: path.dirname(path.resolve(storage.resourceDir)),
      properties: ['openDirectory', 'createDirectory']
    });
    if (picked.canceled || !picked.filePaths || picked.filePaths.length === 0) {
      return { cancelled: true };
    }

    const currentDir = path.resolve(storage.resourceDir);
    const targetDir = path.resolve(picked.filePaths[0]);
    if (isSamePath(targetDir, currentDir)) {
      return { ok: true, unchanged: true, resourceDir: currentDir };
    }

    try {
      if (fs.existsSync(targetDir)) {
        const existing = await fsp.readdir(targetDir);
        if (existing.length > 0) {
          const message = '请选择一个空文件夹（或新建文件夹）后再迁移，避免与目标目录中的其他文件混在一起。';
          await dialog.showMessageBox(mainWindow, {
            type: 'warning',
            title: '无法使用该文件夹',
            message,
            buttons: ['知道了']
          });
          return { ok: false, error: message };
        }
      }
    } catch (err) {
      return { ok: false, error: `无法读取目标文件夹：${err.message}` };
    }

    const stats = await storage.getDiskStats();
    const sizeText = `${(Number(stats.totalBytes || 0) / 1024 / 1024).toFixed(1)} MB`;
    const confirm = await dialog.showMessageBox(mainWindow, {
      type: 'question',
      title: '更改离线资源存储位置',
      message: `将把离线资源迁移到：\n${targetDir}`,
      detail: `当前离线资源约 ${sizeText}（${stats.totalFiles || 0} 个文件）。\n只会迁移剧本、图片、动画、章节数据和下载清单；不会移动或删除存档、设置与阅读进度。\n迁移期间请不要关闭客户端。`,
      buttons: ['取消', '开始迁移'],
      defaultId: 0,
      cancelId: 0
    });
    if (confirm.response !== 1) return { cancelled: true };

    resourceMigrationInProgress = true;
    try {
      const result = await migrateResourceData(currentDir, targetDir, { requireEmptyTarget: true });
      storage.setResourceDir(targetDir);
      storage.ensureDirsSync();
      await storage.updateSettings({ resourceDir: targetDir });
      startupResourceWarning = '';
      return {
        ok: true,
        resourceDir: targetDir,
        bytes: result.bytes || 0,
        files: result.files || 0,
        cleanupFailed: Boolean(result.cleanupFailed)
      };
    } catch (err) {
      await dialog.showMessageBox(mainWindow, {
        type: 'error',
        title: '资源目录更改失败',
        message: '未能更改离线资源目录，原文件仍然保留。',
        detail: err.message,
        buttons: ['知道了']
      });
      return { ok: false, error: err.message };
    } finally {
      resourceMigrationInProgress = false;
    }
  });

  ipcMain.handle('storage:getSettings', () => storage.getSettings());
  ipcMain.handle('storage:updateSettings', (_, patch) => storage.updateSettings(patch));

  ipcMain.handle('storage:getFaceOffsets', () => storage.getFaceOffsets());
  ipcMain.handle('storage:saveFaceOffset', (_, assetId, entry) => storage.saveFaceOffset(assetId, entry));

  ipcMain.handle('storage:getLocalWar', (_, warId) => storage.getLocalWar(warId));
  ipcMain.handle('storage:getLocalScript', (_, scriptId) => storage.getLocalScript(scriptId));
  ipcMain.handle('storage:getLocalVoiceIndex', (_, scriptId) => storage.getLocalVoiceIndex(scriptId));
  ipcMain.handle('storage:getLocalBgmCatalog', () => storage.getLocalBgmCatalog());
  ipcMain.handle('storage:getLocalAssetIndex', () => storage.getLocalAssetIndex());

  // 存档与进度
  ipcMain.handle('saves:getAll', () => storage.getSaves());
  ipcMain.handle('saves:saveSlot', (_, slotKey, record) => storage.saveSlot(slotKey, record));
  ipcMain.handle('saves:updateNote', (_, slotKey, note) => storage.updateSaveNote(slotKey, note));
  ipcMain.handle('saves:deleteSlot', (_, slotKey) => storage.deleteSaveSlot(slotKey));
  ipcMain.handle('progress:getAll', () => storage.getReadingProgress());
  ipcMain.handle('progress:updateChapter', (_, warId, patch) => storage.updateChapterProgress(warId, patch));

  // 全章节目录与批量下载
  ipcMain.handle('catalog:syncWars', () => {
    if (resourceMigrationInProgress) throw new Error('正在迁移离线资源目录，请稍候再同步章节。');
    return downloader.syncWarCatalog();
  });
  ipcMain.handle('download:start', (_, warId) => {
    if (resourceMigrationInProgress) throw new Error('正在迁移离线资源目录，请稍候再下载。');
    return downloader.downloadChapter(warId, (progress) => sendToRenderer('download:progress', progress));
  });
  ipcMain.handle('download:startBatch', (_, warIds, options) => {
    if (resourceMigrationInProgress) throw new Error('正在迁移离线资源目录，请稍候再下载。');
    return downloader.downloadBatch(
      warIds,
      (progress) => sendToRenderer('download:progress', progress),
      (batchProgress) => sendToRenderer('download:batchProgress', batchProgress),
      options
    );
  });
  ipcMain.handle('download:cancel', (_, warId) => downloader.cancel(warId));
  ipcMain.handle('download:cancelAll', () => downloader.cancelAll());
  ipcMain.handle('download:deleteChapter', (_, warId) => storage.deleteChapter(warId));

  // GitHub 在线拉取更新
  ipcMain.handle('updater:getConfig', () => updater.getConfig());
  ipcMain.handle('updater:check', (_, repo, branch) => updater.checkForUpdate(repo, branch));
  ipcMain.handle('updater:apply', (_, payload) => {
    return updater.applyUpdate(payload, (progress) => sendToRenderer('updater:progress', progress));
  });
  ipcMain.handle('updater:resetOverride', () => updater.resetOverride());
  ipcMain.handle('updater:relaunch', () => {
    app.relaunch();
    app.exit(0);
  });
  ipcMain.handle('shell:openExternal', (_, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      return shell.openExternal(url);
    }
    return false;
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1420,
    height: 880,
    minWidth: 1060,
    minHeight: 700,
    backgroundColor: '#0f1117',
    autoHideMenuBar: true,
    title: 'FGO 剧情视觉小说客户端 v1.0.2',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(updater.getRendererEntryPath());
}

configureInstallStorage();

app.whenReady().then(async () => {
  const appRootDir = path.resolve(__dirname, '..', '..');
  const dataDir = resolveDataDir();
  const prepared = await prepareResourceDir(dataDir);
  startupResourceWarning = [storageLayoutWarning, prepared.warning].filter(Boolean).join('；');
  storage = new LocalStorageManager(dataDir, prepared.resourceDir);
  storage.ensureDirsSync();
  if (prepared.persist) {
    await storage.updateSettings({ resourceDir: prepared.resourceDir }).catch((err) => {
      console.warn('保存资源目录设置失败:', err.message);
    });
  }
  downloader = new ChapterDownloader(storage);
  updater = new GitHubUpdater(storage, appRootDir);

  registerLocalAssetProtocol();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}).catch((err) => {
  console.error('启动失败:', err);
  try {
    dialog.showErrorBox('FGO 剧情视觉小说启动失败', err && err.message ? err.message : String(err));
  } catch (_) {}
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
