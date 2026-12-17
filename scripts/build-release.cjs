const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { generate } = require('sw-precache');

const projectRoot = path.resolve(__dirname, '..');

async function packageRelease(manifest) {
  // Load the config after BUILD_PATH and the release environment are set.
  const { swFilePath, ...config } = require('../sw-precache-config');
  const worker = await generate({ ...config, skipWaiting: false });
  const refreshHandler = fs.readFileSync(
    path.join(__dirname, 'release-navigation.js'),
    'utf8'
  );
  fs.writeFileSync(swFilePath, `${refreshHandler}\n${worker}`);
  fs.writeFileSync(
    path.join(path.dirname(swFilePath), 'version.json'),
    `${JSON.stringify(manifest, null, 2)}\n`
  );
}

async function buildRelease(channel) {
  if (!['stable', 'beta'].includes(channel)) {
    throw new Error('Release channel must be stable or beta.');
  }

  const { buildProfiles, writeProfiles } = require('./symbol-profiles.cjs');
  const profiles = buildProfiles();
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: projectRoot,
    encoding: 'utf8'
  }).trim();
  const cracoPackage = require.resolve('@craco/craco/package.json');
  const craco = path.resolve(
    path.dirname(cracoPackage),
    require(cracoPackage).bin.craco
  );
  process.env.REACT_APP_RELEASE_CHANNEL = channel;
  process.env.REACT_APP_RELEASE_COMMIT = commit;

  const build = spawnSync(process.execPath, [craco, 'build', '--verbose'], {
    cwd: projectRoot,
    stdio: 'inherit'
  });
  if (build.error) throw build.error;
  if (build.status !== 0) {
    throw new Error(`Web build failed (${build.status ?? build.signal}).`);
  }

  writeProfiles(profiles, path.resolve(projectRoot, process.env.BUILD_PATH || 'build', 'symbol-profiles.json'));
  await packageRelease({ channel, commit, builtAt: new Date().toISOString() });
}

if (require.main === module) {
  const channel = process.argv[2] || process.env.REACT_APP_RELEASE_CHANNEL || 'stable';
  buildRelease(channel).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { packageRelease };
