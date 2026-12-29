const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { Readable } = require('stream');
const { app, BrowserWindow, ipcMain, protocol, shell } = require('electron');
const { LocalStorageManager } = require('./storage');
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
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

function resolvePortableDataDir() {
  if (process.env.PORTABLE_EXECUTABLE_DIR) {
    return path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'data');
  }
  if (!app.isPackaged) {
    return path.resolve(__dirname, '..', '..', 'data');
  }
  const exeSibling = path.join(path.dirname(app.getPath('exe')), 'data');
  try {
    fs.mkdirSync(exeSibling, { recursive: true });
    fs.accessSync(exeSibling, fs.constants.W_OK);
    return exeSibling;
  } catch (_) {
    return path.join(app.getPath('userData'), 'data');
  }
}

let mainWindow = null;
let storage = null;
let downloader = null;
let updater = null;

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
      batchState: downloader.getBatchState()
    };
  });

  ipcMain.handle('storage:openDataDir', async () => {
    await shell.openPath(storage.dataDir);
    return storage.dataDir;
  });

  ipcMain.handle('storage:getSettings', () => storage.getSettings());
  ipcMain.handle('storage:updateSettings', (_, patch) => storage.updateSettings(patch));

  ipcMain.handle('storage:getFaceOffsets', () => storage.getFaceOffsets());
  ipcMain.handle('storage:saveFaceOffset', (_, assetId, entry) => storage.saveFaceOffset(assetId, entry));

  ipcMain.handle('storage:getLocalWar', (_, warId) => storage.getLocalWar(warId));
  ipcMain.handle('storage:getLocalScript', (_, scriptId) => storage.getLocalScript(scriptId));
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
  ipcMain.handle('catalog:syncWars', () => downloader.syncWarCatalog());
  ipcMain.handle('download:start', (_, warId) => {
    return downloader.downloadChapter(warId, (progress) => sendToRenderer('download:progress', progress));
  });
  ipcMain.handle('download:startBatch', (_, warIds, options) => {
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
    title: 'FGO 剧情视觉小说客户端 v2.1',
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  mainWindow.loadFile(updater.getRendererEntryPath());
}

app.whenReady().then(() => {
  const appRootDir = path.resolve(__dirname, '..', '..');
  const dataDir = resolvePortableDataDir();
  storage = new LocalStorageManager(dataDir);
  storage.ensureDirsSync();
  downloader = new ChapterDownloader(storage);
  updater = new GitHubUpdater(storage, appRootDir);

  registerLocalAssetProtocol();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
