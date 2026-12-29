'use strict';

const fs = require('fs');
const path = require('path');
const { RESOURCE_MIGRATION_ENTRIES } = require('./storage');

const LAYOUT_MARKER = '.fgo-vn-layout-v2';

// Browser cache directories are disposable. Keep the profile entries that may
// contain user data (Local Storage, IndexedDB, cookies, preferences), but do not
// copy hundreds of megabytes of stale Chromium cache into the new layout.
const CACHE_ONLY_PROFILE_ENTRIES = new Set([
  'Cache',
  'Code Cache',
  'GPUCache',
  'DawnGraphiteCache',
  'DawnWebGPUCache',
  'VideoDecodeStats',
  'GrShaderCache',
  'ShaderCache',
  'Crashpad',
  'DevToolsActivePort',
  'LOG',
  'LOG.old'
]);

const PROFILE_EXCLUSIONS = new Set(['data', ...CACHE_ONLY_PROFILE_ENTRIES]);
const LEGACY_DATA_EXCLUSIONS = new Set(['override', LAYOUT_MARKER]);

function comparablePath(target) {
  const resolved = path.resolve(target);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isSamePath(a, b) {
  return comparablePath(a) === comparablePath(b);
}

function isNested(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function isWithinOrSame(parent, child) {
  return isSamePath(parent, child) || isNested(parent, child);
}

function pathExists(target) {
  try {
    fs.accessSync(target);
    return true;
  } catch (_) {
    return false;
  }
}

function entryStatsSync(target) {
  let bytes = 0;
  let files = 0;
  let latestMs = 0;
  const walk = (current) => {
    let stat;
    try {
      stat = fs.statSync(current);
    } catch (_) {
      return;
    }
    latestMs = Math.max(latestMs, stat.mtimeMs || 0);
    if (stat.isFile()) {
      bytes += stat.size;
      files += 1;
      return;
    }
    if (!stat.isDirectory()) return;
    let entries = [];
    try {
      entries = fs.readdirSync(current);
    } catch (_) {
      return;
    }
    for (const entry of entries) walk(path.join(current, entry));
  };
  walk(target);
  return { bytes, files, latestMs };
}

function copyPathSync(source, target) {
  const stat = fs.statSync(source);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  if (stat.isDirectory()) {
    fs.cpSync(source, target, {
      recursive: true,
      force: true,
      errorOnExist: false,
      preserveTimestamps: true
    });
  } else {
    fs.copyFileSync(source, target);
    try {
      fs.utimesSync(target, stat.atime, stat.mtime);
    } catch (_) {}
  }
}

function verifyCopiedSync(source, target) {
  const stat = fs.statSync(source);
  if (!stat.isDirectory()) {
    const copy = fs.statSync(target);
    if (!copy.isFile() || copy.size !== stat.size) {
      throw new Error(`迁移校验失败：${source}`);
    }
    return;
  }
  for (const entry of fs.readdirSync(source)) {
    verifyCopiedSync(path.join(source, entry), path.join(target, entry));
  }
}

function copyVerifiedSync(source, target) {
  copyPathSync(source, target);
  verifyCopiedSync(source, target);
}

function readLegacySettings(legacyDataDir) {
  try {
    const file = path.join(legacyDataDir, 'state', 'settings.json');
    const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

function legacySessionDirFor(legacyResourceDir) {
  const root = path.parse(path.resolve(legacyResourceDir)).root;
  if (!root || /^c:[\\/]/i.test(root)) return null;
  const candidate = path.join(root, 'FGO-VN-Cache');
  return pathExists(candidate) ? candidate : null;
}

function chooseProfileSource(name, sources) {
  let best = null;
  for (const source of sources) {
    const candidate = path.join(source, name);
    if (!pathExists(candidate)) continue;
    const stats = entryStatsSync(candidate);
    if (!best
      || stats.bytes > best.stats.bytes
      || (stats.bytes === best.stats.bytes && stats.latestMs > best.stats.latestMs)) {
      best = { path: candidate, stats };
    }
  }
  return best;
}

function removeIfEmpty(target) {
  try {
    if (fs.existsSync(target) && fs.readdirSync(target).length === 0) fs.rmdirSync(target);
  } catch (_) {}
}

function cleanupLegacySources({ legacyUserDataDir, legacyDataDir, legacyResourceDir, legacySessionDir, installRoot, localCacheDir }) {
  const warnings = [];
  const installOwned = (target) => isWithinOrSame(installRoot, target);
  const insideLegacyUserData = (target) => isWithinOrSame(legacyUserDataDir, target);

  if (legacyResourceDir
    && !isSamePath(legacyResourceDir, legacyDataDir)
    && !insideLegacyUserData(legacyResourceDir)
    && !installOwned(legacyResourceDir)) {
    for (const name of RESOURCE_MIGRATION_ENTRIES) {
      try {
        fs.rmSync(path.join(legacyResourceDir, name), { recursive: true, force: true });
      } catch (err) {
        warnings.push(`无法清理旧资源 ${path.join(legacyResourceDir, name)}：${err.message}`);
      }
    }
    removeIfEmpty(legacyResourceDir);
  }

  if (legacySessionDir
    && !isSamePath(legacySessionDir, legacyUserDataDir)
    && !isSamePath(legacySessionDir, localCacheDir)
    && !insideLegacyUserData(legacySessionDir)
    && !installOwned(legacySessionDir)) {
    try {
      fs.rmSync(legacySessionDir, { recursive: true, force: true });
    } catch (err) {
      warnings.push(`无法清理旧缓存 ${legacySessionDir}：${err.message}`);
    }
  }

  if (pathExists(legacyUserDataDir) && !installOwned(legacyUserDataDir)) {
    try {
      fs.rmSync(legacyUserDataDir, { recursive: true, force: true });
    } catch (err) {
      warnings.push(`无法清理旧用户数据目录 ${legacyUserDataDir}：${err.message}`);
    }
  }
  return warnings;
}

/**
 * Relocates the old installed layout (`%APPDATA%/.../data`, the configured
 * resource directory and the old Chromium cache) into `<install>/data` and
 * `<install>/cache`. The operation is staged and verified before old files are
 * removed. It is idempotent: once both targets contain data, or when the layout
 * marker is present, no migration is attempted.
 */
function migrateInstallStorageLayout({ installRoot, legacyUserDataDir, legacySessionDir: suppliedSessionDir = null }) {
  const dataDir = path.join(installRoot, 'data');
  const cacheDir = path.join(installRoot, 'cache');
  const targetHasData = pathExists(dataDir) && fs.readdirSync(dataDir).length > 0;
  const targetHasCache = pathExists(cacheDir) && fs.readdirSync(cacheDir).length > 0;
  if (targetHasData || targetHasCache) {
    return {
      migrated: false,
      reason: 'target-in-use',
      dataDir,
      cacheDir,
      warnings: []
    };
  }

  const legacyDataDir = path.join(legacyUserDataDir, 'data');
  const legacySettings = readLegacySettings(legacyDataDir);
  const configuredResourceDir = legacySettings && typeof legacySettings.resourceDir === 'string'
    && legacySettings.resourceDir.trim() && path.isAbsolute(legacySettings.resourceDir)
    ? path.resolve(legacySettings.resourceDir)
    : legacyDataDir;
  const legacySessionDir = suppliedSessionDir || legacySessionDirFor(configuredResourceDir);
  const stamp = `${process.pid}-${Date.now()}`;
  const dataStaging = path.join(installRoot, `.data.migrating-${stamp}`);
  const cacheStaging = path.join(installRoot, `.cache.migrating-${stamp}`);

  fs.mkdirSync(installRoot, { recursive: true });
  fs.mkdirSync(dataStaging, { recursive: true });
  fs.mkdirSync(cacheStaging, { recursive: true });

  try {
    if (pathExists(legacyDataDir)) {
      for (const entry of fs.readdirSync(legacyDataDir)) {
        if (LEGACY_DATA_EXCLUSIONS.has(entry)) continue;
        copyVerifiedSync(path.join(legacyDataDir, entry), path.join(dataStaging, entry));
      }
    }

    if (pathExists(configuredResourceDir)
      && !isSamePath(configuredResourceDir, legacyDataDir)
      && !isNested(legacyDataDir, configuredResourceDir)) {
      for (const name of RESOURCE_MIGRATION_ENTRIES) {
        const source = path.join(configuredResourceDir, name);
        if (!pathExists(source)) continue;
        copyVerifiedSync(source, path.join(dataStaging, name));
      }
    }

    const settingsPath = path.join(dataStaging, 'state', 'settings.json');
    if (pathExists(settingsPath)) {
      const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
      settings.resourceDir = dataDir;
      fs.writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, 'utf-8');
    }

    const updaterPath = path.join(dataStaging, 'state', 'updater.json');
    if (pathExists(updaterPath)) {
      const state = JSON.parse(fs.readFileSync(updaterPath, 'utf-8'));
      state.installedSha = null;
      state.installedVersion = null;
      state.updatedAt = null;
      fs.writeFileSync(updaterPath, `${JSON.stringify(state, null, 2)}\n`, 'utf-8');
    }

    const profileSources = [legacyUserDataDir];
    if (legacySessionDir && !isSamePath(legacySessionDir, legacyUserDataDir)) profileSources.push(legacySessionDir);
    const profileNames = new Set();
    for (const source of profileSources) {
      if (!pathExists(source)) continue;
      for (const name of fs.readdirSync(source)) {
        if (!PROFILE_EXCLUSIONS.has(name)) profileNames.add(name);
      }
    }
    for (const name of profileNames) {
      const chosen = chooseProfileSource(name, profileSources);
      if (!chosen) continue;
      copyVerifiedSync(chosen.path, path.join(cacheStaging, name));
    }

    fs.writeFileSync(path.join(dataStaging, LAYOUT_MARKER), '2\n', 'utf-8');
    fs.writeFileSync(path.join(cacheStaging, LAYOUT_MARKER), '2\n', 'utf-8');

    let movedData = false;
    let movedCache = false;
    try {
      if (pathExists(dataDir)) {
        if (fs.readdirSync(dataDir).length > 0) throw new Error('目标数据目录已存在内容，已保留原目录。');
        fs.rmdirSync(dataDir);
      }
      fs.renameSync(dataStaging, dataDir);
      movedData = true;
      if (pathExists(cacheDir)) {
        if (fs.readdirSync(cacheDir).length > 0) throw new Error('目标缓存目录已存在内容，已保留原目录。');
        fs.rmdirSync(cacheDir);
      }
      fs.renameSync(cacheStaging, cacheDir);
      movedCache = true;
    } catch (err) {
      if (movedData && !movedCache) {
        try {
          fs.renameSync(dataDir, dataStaging);
        } catch (_) {}
      }
      throw err;
    }

    const warnings = cleanupLegacySources({
      legacyUserDataDir,
      legacyDataDir,
      legacyResourceDir: configuredResourceDir,
      legacySessionDir,
      installRoot,
      localCacheDir: cacheDir
    });

    return {
      migrated: true,
      reason: 'migrated',
      dataDir,
      cacheDir,
      legacyResourceDir: configuredResourceDir,
      legacySessionDir,
      warnings
    };
  } catch (err) {
    for (const staging of [dataStaging, cacheStaging]) {
      try {
        fs.rmSync(staging, { recursive: true, force: true });
      } catch (_) {}
    }
    throw err;
  }
}

module.exports = {
  CACHE_ONLY_PROFILE_ENTRIES,
  LAYOUT_MARKER,
  migrateInstallStorageLayout
};
