'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { migrateInstallStorageLayout } = require('../src/main/storageLayout');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fgo-storage-layout-'));
const installRoot = path.join(root, 'install');
const legacyUserData = path.join(root, 'legacy-userdata');
const legacyResourceDir = path.join(root, 'legacy-resources');
const legacySessionDir = path.join(root, 'legacy-session');

function write(target, content) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
}

try {
  write(path.join(legacyUserData, 'data', 'state', 'settings.json'), JSON.stringify({
    resourceDir: legacyResourceDir,
    updateBranch: 'main',
    bgmVolume: 0.45
  }));
  write(path.join(legacyUserData, 'data', 'state', 'saves.json'), JSON.stringify({ slots: { 1: { note: 'keep me' } } }));
  write(path.join(legacyUserData, 'data', 'state', 'reading_progress.json'), JSON.stringify({ 407: { completedQuestIds: [4000758] } }));
  write(path.join(legacyUserData, 'data', 'state', 'face_offsets.json'), JSON.stringify({ 2047001: { x: 1, y: 2 } }));
  write(path.join(legacyUserData, 'data', 'state', 'updater.json'), JSON.stringify({
    installedSha: '365f7f14e9938c6b4b070999d84cb3f8c5708075',
    installedVersion: '2.8.1',
    updatedAt: '2026-12-29T16:34:46.748Z'
  }));
  write(path.join(legacyUserData, 'data', 'override', 'renderer', 'index.html'), 'old overlay');
  write(path.join(legacyResourceDir, 'assets', 'Back', 'example.bin'), Buffer.alloc(2048, 7));
  write(path.join(legacyResourceDir, 'scripts', '0400070910.txt'), 'script body');
  write(path.join(legacyResourceDir, 'wars', 'war_407.json'), '{}');
  write(path.join(legacyResourceDir, 'catalog', 'basic_war.json'), '[]');
  write(path.join(legacyResourceDir, 'manifest.json'), '{"version":1,"chapters":{}}');
  write(path.join(legacyUserData, 'Local Storage', 'leveldb', '000003.log'), 'old user storage data');
  write(path.join(legacyUserData, 'IndexedDB', 'file__0.indexeddb.leveldb', '000003.log'), 'manual translations');
  write(path.join(legacyUserData, 'Cache', 'big-cache.bin'), Buffer.alloc(1024, 1));
  write(path.join(legacySessionDir, 'Local Storage', 'leveldb', '000003.log'), '');
  write(path.join(legacySessionDir, 'Cache', 'recent-cache.bin'), Buffer.alloc(1024, 2));

  const result = migrateInstallStorageLayout({
    installRoot,
    legacyUserDataDir: legacyUserData,
    legacySessionDir
  });
  assert.equal(result.migrated, true, 'legacy layout should be migrated');

  const dataDir = path.join(installRoot, 'data');
  const cacheDir = path.join(installRoot, 'cache');
  assert.equal(fs.existsSync(path.join(dataDir, 'state', 'saves.json')), true, 'saves must be preserved');
  assert.equal(fs.readFileSync(path.join(dataDir, 'state', 'saves.json'), 'utf8').includes('keep me'), true);
  assert.equal(fs.existsSync(path.join(dataDir, 'state', 'reading_progress.json')), true);
  assert.equal(fs.existsSync(path.join(dataDir, 'state', 'face_offsets.json')), true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, 'state', 'settings.json'), 'utf8')).resourceDir,
    dataDir, 'resourceDir must be rewritten to the install data directory');
  assert.equal(fs.existsSync(path.join(dataDir, 'assets', 'Back', 'example.bin')), true);
  assert.equal(fs.existsSync(path.join(dataDir, 'scripts', '0400070910.txt')), true);
  assert.equal(fs.existsSync(path.join(dataDir, 'manifest.json')), true);
  assert.equal(fs.existsSync(path.join(dataDir, 'override')), false, 'stale renderer overlay must not move');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, 'state', 'updater.json'), 'utf8')).installedVersion,
    null, 'overlay state must be reset');
  assert.equal(fs.existsSync(path.join(cacheDir, 'Local Storage', 'leveldb', '000003.log')), true,
    'Local Storage must move into the install cache');
  assert.equal(fs.readFileSync(path.join(cacheDir, 'Local Storage', 'leveldb', '000003.log'), 'utf8'),
    'old user storage data', 'the non-empty Local Storage profile must win');
  assert.equal(fs.existsSync(path.join(cacheDir, 'IndexedDB', 'file__0.indexeddb.leveldb', '000003.log')), true);
  assert.equal(fs.existsSync(path.join(cacheDir, 'Cache')), false, 'disposable Chromium cache must not be copied');
  assert.equal(fs.existsSync(legacyUserData), false, 'legacy user data must be removed after verification');
  assert.equal(fs.existsSync(legacyResourceDir), false, 'legacy resource directory must be removed after migration');
  assert.equal(fs.existsSync(legacySessionDir), false, 'legacy session cache must be removed after migration');

  const again = migrateInstallStorageLayout({
    installRoot,
    legacyUserDataDir: legacyUserData,
    legacySessionDir
  });
  assert.equal(again.migrated, false);
  assert.equal(again.reason, 'target-in-use');
  assert.equal(fs.existsSync(path.join(dataDir, 'state', 'saves.json')), true, 'a second run must not delete data');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log('Storage layout invariants passed: resources, saves, profile data, marker/cleanup, and idempotent re-run');
