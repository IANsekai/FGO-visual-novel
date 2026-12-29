'use strict';

const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const target = process.argv[2] || 'nsis';

// The story renderer is a self-contained AGPL bundle. Rebuild it before every
// packaging run so the installer can never carry a stale reader.
const readerBuild = spawnSync(
  process.execPath,
  [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--config', 'reader/vite.config.ts'],
  { cwd: root, stdio: 'inherit', env: process.env }
);
if (readerBuild.error) {
  console.error(readerBuild.error);
  process.exit(1);
}
if (readerBuild.status !== 0) {
  process.exit(typeof readerBuild.status === 'number' ? readerBuild.status : 1);
}

let gitHead = String(process.env.GITHUB_SHA || '').trim();
if (!gitHead) {
  try {
    gitHead = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
  } catch (_) {
    gitHead = '';
  }
}

const args = [
  require.resolve('electron-builder/cli.js', { paths: [root] }),
  '--win',
  target,
  '--publish',
  'never'
];

if (gitHead) {
  // Avoid reserved package.json fields such as gitHead; electron-builder strips them.
  args.push(`--config.extraMetadata.buildSha=${gitHead}`);
  args.push(`--config.extraMetadata.buildDate=${new Date().toISOString()}`);
}

const result = spawnSync(process.execPath, args, {
  cwd: root,
  stdio: 'inherit',
  env: process.env
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(typeof result.status === 'number' ? result.status : 1);
