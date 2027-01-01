const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { generate } = require('sw-precache');

const projectRoot = path.resolve(__dirname, '..');

async function packageRelease(manifest) {
  // Load the config after BUILD_PATH and the release environment are set.
  const { createSwPrecacheConfig } = require('../sw-precache-config');
  const { swFilePath, ...config } = createSwPrecacheConfig({
    buildPath: path.resolve(projectRoot, process.env.BUILD_PATH || 'build')
  });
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

function sanitizeOptionalHttpUrl(value) {
  if (!value || typeof value !== 'string') return undefined;
  try {
    const parsed = new URL(value);
    if (
      !['https:', 'http:'].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password
    ) {
      return undefined;
    }
    return parsed.href;
  } catch {
    return undefined;
  }
}

function buildReleaseManifest({ channel, commit, builtAt, env = process.env }) {
  const manifest = { channel, commit, builtAt };
  const stableUrl = sanitizeOptionalHttpUrl(env.REACT_APP_STABLE_URL);
  const betaUrl = sanitizeOptionalHttpUrl(env.REACT_APP_BETA_URL);
  if (stableUrl) manifest.stableUrl = stableUrl;
  if (betaUrl) manifest.betaUrl = betaUrl;
  return manifest;
}

async function buildRelease(channel, options = {}) {
  if (!['stable', 'beta'].includes(channel)) {
    throw new Error('Release channel must be stable or beta.');
  }

  const runtimeChannel =
    Boolean(options.runtimeChannel) ||
    process.env.TUYUJIA_RUNTIME_CHANNEL === 'true';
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
  const buildEnv = {
    ...process.env,
    REACT_APP_RELEASE_COMMIT: commit
  };
  if (runtimeChannel) {
    delete buildEnv.REACT_APP_RELEASE_CHANNEL;
    delete buildEnv.REACT_APP_STABLE_URL;
    delete buildEnv.REACT_APP_BETA_URL;
  } else {
    buildEnv.REACT_APP_RELEASE_CHANNEL = channel;
  }

  const build = spawnSync(process.execPath, [craco, 'build', '--verbose'], {
    cwd: projectRoot,
    env: buildEnv,
    stdio: 'inherit'
  });
  if (build.error) throw build.error;
  if (build.status !== 0) {
    throw new Error(`Web build failed (${build.status ?? build.signal}).`);
  }

  writeProfiles(
    profiles,
    path.resolve(projectRoot, process.env.BUILD_PATH || 'build', 'symbol-profiles.json')
  );
  await packageRelease(
    buildReleaseManifest({
      channel,
      commit,
      builtAt: new Date().toISOString(),
      env: process.env
    })
  );
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const runtimeChannel = args.includes('--runtime-channel');
  const positional = args.filter(arg => !arg.startsWith('--'));
  const channel =
    positional[0] || process.env.REACT_APP_RELEASE_CHANNEL || 'stable';
  buildRelease(channel, { runtimeChannel }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { buildReleaseManifest, packageRelease };
