const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const packPath = path.join(__dirname, '../public/audio/zh-CN');
const pack = require('../public/audio/zh-CN/manifest.json');
const supplementalVectorSymbols = require('../src/common/communicationSupport/supplementalVectorSymbols.cjs');

test('the bundled Mandarin index matches the complete pack and stays within 3.5 MB', () => {
  const index = require('../src/providers/SpeechProvider/staticMandarinEntries.json');
  assert.deepEqual(index, pack.entries);
  assert(pack.coreCount >= 150 && pack.coreCount <= 320);
  assert.equal(new Set(pack.emergency).size, 8);
  const files = ['manifest.json', ...Object.values(index)].sort();
  assert.deepEqual(fs.readdirSync(packPath).sort(), files);
  assert(files.reduce((bytes, file) => bytes + fs.statSync(path.join(packPath, file)).size, 0) <= 3_500_000);
  const { text } = require('../src/common/communicationSupport/floorHolder.json');
  assert.equal(pack.floorHolder, text.normalize('NFKC'));
  for (const phrase of [
    ...pack.emergency, ...pack.starters, pack.floorHolder,
    '听到了吗', '不要', '我这里疼', '请等一下', '我觉得冷', '我觉得热',
    '我背痛', '我头痛', '我牙痛',
    '请停一下', '我听不懂', '请解释一下', '帮我翻身', '帮我吸痰',
    '我要挂号', '我要抽血', '我要输液',
    '我需要吸入器', '我想睡觉', '我肚子疼', '我想吃药', '帮我倒水',
    '冷水', '冰水', '热水'
  ]) assert(index[phrase], `missing static clip for ${phrase}`);
});

test('packages both channels without caching version manifests, excludes foreign locales, and includes offline gap assets', async t => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'tuyujia-release-test-'));
  t.after(() => fs.rmSync(fixture, { recursive: true, force: true }));

  for (const channel of ['stable', 'beta']) {
    const buildPath = path.join(fixture, channel);
    const version = { channel, commit: 'a'.repeat(40), builtAt: '2026-01-01T00:00:00.000Z' };
    fs.mkdirSync(path.join(buildPath, 'static', 'js'), { recursive: true });
    fs.mkdirSync(path.join(buildPath, 'static', 'media'), { recursive: true });
    fs.mkdirSync(path.join(buildPath, 'action-motion'), { recursive: true });
    fs.mkdirSync(path.join(buildPath, 'symbols', 'arasaac'), { recursive: true });
    fs.mkdirSync(path.join(buildPath, 'symbols', 'tuyujia'), { recursive: true });
    for (const id of Object.keys(supplementalVectorSymbols)) {
      fs.writeFileSync(path.join(buildPath, 'symbols', 'tuyujia', `${id}.svg`), '<svg/>');
    }
    fs.mkdirSync(path.join(buildPath, 'audio/zh-CN'), { recursive: true });
    for (const file of fs.readdirSync(packPath)) {
      fs.copyFileSync(path.join(packPath, file), path.join(buildPath, 'audio/zh-CN', file));
    }

    fs.writeFileSync(path.join(buildPath, 'index.html'), `<title>${channel}</title>`);
    fs.writeFileSync(path.join(buildPath, 'sensevoice-adapter.js'), '/* sensevoice */');
    for (const motion of ['express', 'generate', 'keyboard', 'receive', 'voice']) {
      fs.writeFileSync(path.join(buildPath, 'action-motion', `${motion}.svg`), '<svg/>');
    }
    fs.writeFileSync(path.join(buildPath, 'symbols', 'arasaac', 'was.png'), 'png');

    const contextMap = {
      './zh-CN.json': [74138, [4138]],
      './en-US.json': [79832, [9832]],
      './fr-FR.json': [73593, [3593]]
    };
    fs.writeFileSync(
      path.join(buildPath, 'static', 'js', 'main.aaaaaaaa.js'),
      `var locales=${JSON.stringify(contextMap)};`
    );
    fs.writeFileSync(path.join(buildPath, 'static', 'js', 'main.aaaaaaaa.js.LICENSE.txt'), '/* license */');
    fs.writeFileSync(path.join(buildPath, 'static', 'js', 'test.aaaaaaaa.js'), '/* fixture */');
    fs.writeFileSync(path.join(buildPath, 'static', 'js', '4138.bbbbbbbb.chunk.js'), '/* zh-CN */');
    fs.writeFileSync(path.join(buildPath, 'static', 'js', '9832.cccccccc.chunk.js'), '/* en-US */');
    fs.writeFileSync(path.join(buildPath, 'static', 'js', '3593.dddddddd.chunk.js'), '/* fr-FR */');
    fs.writeFileSync(path.join(buildPath, 'static', 'media', 'zh-CN.11111111111111111111.md'), '# zh');
    fs.writeFileSync(path.join(buildPath, 'static', 'media', 'fr-FR.22222222222222222222.md'), '# fr');
    fs.writeFileSync(path.join(buildPath, 'version.json'), '{}');

    execFileSync(process.execPath, [
      '-e', 'require("./scripts/build-release.cjs").packageRelease(JSON.parse(process.argv[1])).catch(error => { console.error(error); process.exitCode = 1; })',
      JSON.stringify(version)
    ], { cwd: path.resolve(__dirname, '..'), env: { ...process.env, BUILD_PATH: buildPath } });

    const read = file => fs.readFileSync(path.join(buildPath, file), 'utf8');
    assert.deepEqual(JSON.parse(read('version.json')), version);
    const worker = read('service-worker.js');
    const precached = JSON.parse(worker.match(/var precacheConfig = (.+);/)[1]);
    const urls = new Set(precached.map(([url]) => url));

    assert(urls.has('index.html'));
    assert(urls.has('sensevoice-adapter.js'));
    assert(urls.has('audio/zh-CN/manifest.json'));
    for (const file of Object.values(pack.entries)) {
      assert(urls.has(`audio/zh-CN/${file}`), `missing ${file}`);
    }
    assert(urls.has('symbols/arasaac/was.png'));
    for (const id of Object.keys(supplementalVectorSymbols)) {
      assert(urls.has(`symbols/tuyujia/${id}.svg`), `missing supplemental vector ${id}`);
    }
    for (const motion of ['express', 'generate', 'keyboard', 'receive', 'voice']) {
      assert(urls.has(`action-motion/${motion}.svg`), `missing ${motion}.svg`);
    }
    assert(urls.has('static/js/main.aaaaaaaa.js'));
    assert(urls.has('static/js/test.aaaaaaaa.js'));
    assert(urls.has('static/js/4138.bbbbbbbb.chunk.js'));
    assert(urls.has('static/js/9832.cccccccc.chunk.js'));
    assert(urls.has('static/media/zh-CN.11111111111111111111.md'));

    assert(!urls.has('version.json'));
    assert(!urls.has('static/js/3593.dddddddd.chunk.js'));
    assert(!urls.has('static/js/main.aaaaaaaa.js.LICENSE.txt'));
    assert(!urls.has('static/media/fr-FR.22222222222222222222.md'));

    // Ensure sw-precache install phase never auto-skips waiting (only controlled message handler does).
    const generatedBody = worker.slice(worker.indexOf('var precacheConfig ='));
    assert(!generatedBody.includes('self.skipWaiting()'));
  }
});

test('navigation handler uses Network-First with short timeout fallback to precached shell and responds to controlled SKIP_WAITING', async () => {
  const location = new URL('https://app.example.test');
  const cached = { page: 'offline' };
  const fresh = { page: 'latest' };
  let offline = false;
  let hangFetch = false;
  const fetchModes = [];
  let skipWaitingCalls = 0;
  const listeners = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'release-navigation.js'), 'utf8'), {
    URL,
    setTimeout: (fn, ms) => (hangFetch ? (fn(), 1) : setTimeout(fn, ms)),
    clearTimeout,
    AbortController,
    cacheName: 'fixture',
    urlsToCacheKeys: new Map([[`${location.origin}/index.html`, 'index']]),
    caches: { open: async () => ({ match: async key => key === 'index' && cached }) },
    fetch: async (_req, init) => {
      fetchModes.push(init && init.cache);
      if (hangFetch) return new Promise(() => {});
      if (offline) throw new Error('offline');
      return fresh;
    },
    self: {
      location,
      skipWaiting: () => {
        skipWaitingCalls += 1;
        return Promise.resolve('activated');
      },
      addEventListener: (name, handler) => {
        listeners[name] = handler;
      }
    }
  });

  function dispatch(resource, mode = 'navigate') {
    let response;
    listeners.fetch({
      request: { url: new URL(resource, location).href, mode, method: 'GET' },
      respondWith: value => { response = value; }
    });
    return response;
  }

  const refresh = '/settings/tuyujia/version?tuyujia-refresh=1';
  assert.equal(dispatch('/version.json', 'same-origin'), undefined);
  assert.equal(dispatch('/version.json', 'navigate'), undefined);
  assert.equal(dispatch('/service-worker.js', 'navigate'), undefined);
  assert.equal(dispatch(`https://beta.example.test${refresh}`), undefined);

  // Normal same-origin navigation uses Network-First (no-cache) and falls back offline/on timeout.
  assert.equal(await dispatch('/board/root'), fresh);
  assert.equal(fetchModes.at(-1), 'no-cache');
  assert.equal(await dispatch(refresh), fresh);
  assert.equal(fetchModes.at(-1), 'reload');
  offline = true;
  assert.equal(await dispatch('/board/root'), cached);
  assert.equal(await dispatch(refresh), cached);
  offline = false;
  hangFetch = true;
  assert.equal(await dispatch('/board/root'), cached);
  hangFetch = false;

  // Unrelated or cross-origin messages must not trigger skipWaiting.
  listeners.message({ data: { type: 'PING' }, origin: location.origin });
  listeners.message({ data: { type: 'SKIP_WAITING' }, origin: 'https://evil.example.test' });
  assert.equal(skipWaitingCalls, 0);

  let waitedPromise;
  listeners.message({
    data: { type: 'SKIP_WAITING' },
    origin: location.origin,
    waitUntil: promise => { waitedPromise = promise; }
  });
  assert.equal(skipWaitingCalls, 1);
  assert.equal(await waitedPromise, 'activated');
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
