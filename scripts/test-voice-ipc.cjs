'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { LocalStorageManager } = require('../src/main/storage');

async function main() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fgo-voice-ipc-'));
  try {
    const dataDir = path.join(root, 'data');
    const resourceDir = path.join(root, 'resources');
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(resourceDir, { recursive: true });

    const storage = new LocalStorageManager(dataDir, resourceDir);
    const defaults = await storage.getSettings();
    assert.equal(defaults.voiceVolume, 0.85);
    assert.equal(defaults.voiceMuted, false);

    // Chapters without an index return null silently.
    assert.equal(await storage.getLocalVoiceIndex('0100000011'), null);

    const index = {
      version: 1,
      scriptId: '0100000011',
      modelId: 'mash_kyrielight',
      entries: [{
        scriptId: '0100000011',
        dialogueIndex: 4,
        cnHash: 'abc',
        assetId: '98001000',
        modelId: 'mash_kyrielight',
        voiceKey: 'ccdab371fca1',
        audioRelPath: 'assets/Voice/mash_kyrielight/ccdab371fca1.opus',
        durationSec: 4.5365
      }]
    };
    const indexPath = path.join(resourceDir, 'assets', 'Voice', 'index', '0100000011.json');
    fs.mkdirSync(path.dirname(indexPath), { recursive: true });
    fs.writeFileSync(indexPath, JSON.stringify(index), 'utf-8');
    const loaded = await storage.getLocalVoiceIndex('0100000011');
    assert.equal(loaded.entries[0].voiceKey, 'ccdab371fca1');

    // Only clean script IDs can resolve inside assets/Voice/index.
    assert.equal(await storage.getLocalVoiceIndex('../state/settings'), null);
    assert.equal(await storage.getLocalVoiceIndex('a/b'), null);
    assert.equal(await storage.getLocalVoiceIndex(''), null);

    const saved = await storage.updateSettings({ voiceVolume: 0.5, voiceMuted: true });
    assert.equal(saved.voiceVolume, 0.5);
    assert.equal(saved.voiceMuted, true);
    const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'state', 'settings.json'), 'utf-8'));
    assert.equal(raw.voiceVolume, 0.5);
    assert.equal(raw.voiceMuted, true);

    const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'main.js'), 'utf-8');
    assert.match(main, /'\.opus':\s*'audio\/ogg'/);
    assert.match(main, /'storage:getLocalVoiceIndex'/);
    assert.match(main, /status:\s*206/);
    assert.match(main, /'Content-Range'/);
    const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'preload', 'preload.js'), 'utf-8');
    assert.match(preload, /getLocalVoiceIndex:\s*\(scriptId\)/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  console.log('Voice IPC invariants passed: defaults, null missing index, safe path, persisted settings, Opus MIME/Range wiring');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
