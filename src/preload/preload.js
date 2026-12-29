const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('fgoDesktop', {
  isDesktop: true,
  localProtocolBase: 'fgo-local://data',

  getStorageInfo: () => ipcRenderer.invoke('storage:getInfo'),
  openDataDir: () => ipcRenderer.invoke('storage:openDataDir'),

  getSettings: () => ipcRenderer.invoke('storage:getSettings'),
  updateSettings: (patch) => ipcRenderer.invoke('storage:updateSettings', patch),

  getFaceOffsets: () => ipcRenderer.invoke('storage:getFaceOffsets'),
  saveFaceOffset: (assetId, entry) => ipcRenderer.invoke('storage:saveFaceOffset', assetId, entry),

  getLocalWar: (warId) => ipcRenderer.invoke('storage:getLocalWar', warId),
  getLocalScript: (scriptId) => ipcRenderer.invoke('storage:getLocalScript', scriptId),
  getLocalBgmCatalog: () => ipcRenderer.invoke('storage:getLocalBgmCatalog'),
  getLocalAssetIndex: () => ipcRenderer.invoke('storage:getLocalAssetIndex'),

  // 存档与进度
  getSaves: () => ipcRenderer.invoke('saves:getAll'),
  saveSlot: (slotKey, record) => ipcRenderer.invoke('saves:saveSlot', slotKey, record),
  updateSaveNote: (slotKey, note) => ipcRenderer.invoke('saves:updateNote', slotKey, note),
  deleteSaveSlot: (slotKey) => ipcRenderer.invoke('saves:deleteSlot', slotKey),
  getReadingProgress: () => ipcRenderer.invoke('progress:getAll'),
  updateChapterProgress: (warId, patch) => ipcRenderer.invoke('progress:updateChapter', warId, patch),

  // 全章节目录与批量下载
  syncWarCatalog: () => ipcRenderer.invoke('catalog:syncWars'),
  startDownload: (warId) => ipcRenderer.invoke('download:start', warId),
  startBatchDownload: (warIds, options) => ipcRenderer.invoke('download:startBatch', warIds, options),
  cancelDownload: (warId) => ipcRenderer.invoke('download:cancel', warId),
  cancelAllDownloads: () => ipcRenderer.invoke('download:cancelAll'),
  deleteChapter: (warId) => ipcRenderer.invoke('download:deleteChapter', warId),

  onDownloadProgress: (callback) => {
    const listener = (_, payload) => callback(payload);
    ipcRenderer.on('download:progress', listener);
    return () => ipcRenderer.removeListener('download:progress', listener);
  },

  onBatchProgress: (callback) => {
    const listener = (_, payload) => callback(payload);
    ipcRenderer.on('download:batchProgress', listener);
    return () => ipcRenderer.removeListener('download:batchProgress', listener);
  }
});
