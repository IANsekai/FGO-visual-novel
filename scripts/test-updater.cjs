'use strict';

const assert = require('node:assert/strict');
const { GitHubUpdater } = require('../src/main/updater.js');

const updater = new GitHubUpdater(
  { dataDir: 'C:/tmp/fgo-updater-test/data', dirs: { state: 'C:/tmp/fgo-updater-test/data/state' } },
  'C:/tmp/fgo-updater-test/app'
);

const oldOverlay = { installedVersion: '2.8.1', updatedAt: '2026-12-29T16:34:46Z' };
const newInstaller = { version: '1.0.1', buildDate: '2026-12-29T16:37:11Z' };

assert.equal(
  updater.isOverrideStale(oldOverlay, newInstaller),
  true,
  'a newer full installer must supersede an older renderer overlay even when the version number decreases'
);
assert.equal(
  updater.isOverrideStale({ ...oldOverlay, updatedAt: '2026-12-29T17:00:00Z' }, newInstaller),
  false,
  'a renderer overlay downloaded after the installer must stay active'
);
assert.equal(
  updater.isOverrideStale({ installedVersion: '1.0.0' }, { version: '1.0.1' }),
  true,
  'legacy builds without buildDate keep the semantic-version fallback'
);
assert.equal(
  updater.isOverrideStale({ installedVersion: '2.8.1' }, { version: '1.0.1' }),
  false,
  'legacy lower versions do not supersede an existing overlay'
);

console.log('Updater invariants passed: build-time precedence, newer overlay retention, and legacy semver fallback');
