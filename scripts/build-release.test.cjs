const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

test('packages both channels without caching their version manifests', async t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'tuyujia-release-test-'));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));

  for (const channel of ['stable', 'beta']) {
    const buildPath = path.join(fixture, channel);
    const version = { channel, commit: 'a'.repeat(40), builtAt: '2026-01-01T00:00:00.000Z' };
    fs.mkdirSync(path.join(buildPath, 'static', 'js'), { recursive: true });
    fs.writeFileSync(path.join(buildPath, 'index.html'), `<title>${channel}</title>`);
    fs.writeFileSync(path.join(buildPath, 'static', 'js', 'test.aaaaaaaa.js'), '/* fixture */');
    fs.writeFileSync(path.join(buildPath, 'version.json'), '{}');

    execFileSync(process.execPath, [
      '-e', 'require("./scripts/build-release.cjs").packageRelease(JSON.parse(process.argv[1])).catch(error => { console.error(error); process.exitCode = 1; })',
      JSON.stringify(version)
    ], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, BUILD_PATH: buildPath } });

    const read = file => fs.readFileSync(path.join(buildPath, file), 'utf8');
    assert.deepEqual(JSON.parse(read('version.json')), version);
    const worker = read('service-worker.js');
    const precached = JSON.parse(worker.match(/var precacheConfig = (.+);/)[1]);
    assert(precached.some(([url]) => url === 'index.html'));
    assert(precached.some(([url]) => url === 'static/js/test.aaaaaaaa.js'));
    assert(!precached.some(([url]) => url === 'version.json'));
    assert(!worker.includes('self.skipWaiting()'));
  }
});

test('the refresh handler only bypasses the cached shell for explicit navigations', async () => {
  const location = new URL('https://app.example.test');
  const cached = { page: 'offline' };
  const fresh = { page: 'latest' };
  let offline = false;
  let fetchHandler;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'release-navigation.js'), 'utf8'), {
    URL,
    cacheName: 'fixture',
    urlsToCacheKeys: new Map([[`${location.origin}/index.html`, 'index']]),
    caches: { open: async () => ({ match: async key => key === 'index' && cached }) },
    fetch: async () => {
      if (offline) throw new Error('offline');
      return fresh;
    },
    self: { location, addEventListener: (_name, handler) => { fetchHandler = handler; } }
  });

  function dispatch(resource, mode = 'navigate') {
    let response;
    fetchHandler({
      request: { url: new URL(resource, location).href, mode, method: 'GET' },
      respondWith: value => { response = value; }
    });
    return response;
  }

  const refresh = '/settings/tuyujia/version?tuyujia-refresh=1';
  assert.equal(dispatch('/settings/tuyujia/version'), undefined);
  assert.equal(dispatch('/version.json', 'same-origin'), undefined);
  assert.equal(dispatch(`https://beta.example.test${refresh}`), undefined);
  assert.equal(await dispatch(refresh), fresh);
  offline = true;
  assert.equal(await dispatch(refresh), cached);
});

test('buildReleaseManifest emits optional sanitized channel URLs for runtime-channel builds', () => {
  const { buildReleaseManifest } = require('./build-release.cjs');
  const commit = 'c'.repeat(40);
  const builtAt = '2026-12-20T00:00:00.000Z';

  assert.deepEqual(
    buildReleaseManifest({ channel: 'beta', commit, builtAt, env: {} }),
    { channel: 'beta', commit, builtAt }
  );

  assert.deepEqual(
    buildReleaseManifest({
      channel: 'beta',
      commit,
      builtAt,
      env: {
        REACT_APP_STABLE_URL: 'https://stable.example.test',
        REACT_APP_BETA_URL: 'https://user:pass@beta.example.test/'
      }
    }),
    {
      channel: 'beta',
      commit,
      builtAt,
      stableUrl: 'https://stable.example.test/'
    }
  );
});
