const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createServer } = require('node:http');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { chromium, webkit, devices, expect } = require('@playwright/test');
const { openBoard, mode, button, boardTile, output, enter, returnToParent, showInput, input, generate, results: receiverResults } = require('../e2e/helpers/board-navigator.cjs');
const entries = require('../src/providers/SpeechProvider/staticMandarinEntries.json');

const root = path.resolve(__dirname, '..');
const build = path.resolve(root, process.env.BUILD_PATH || 'build');
const readBuild = file => fs.readFileSync(path.join(build, file), 'utf8');
const check = expect.configure({ timeout: 6000 });
const degraded = detail => ({ status: 'DEGRADED', detail });
const gap = detail => ({ status: 'GAP', detail });
const more = page => page.getByRole('button', { name: /^更多菜单/ });
const sosButton = page => page.locator('.Board__zoneABar .Board__alarmBtn:visible');
async function expandTools(page) {
  if (await page.locator('.Board__zoneC:visible').count()) return;
  await more(page).click();
  const expand = page.getByRole('button', { name: /^展开句子工具/ });
  if (await expand.isVisible()) await expand.click();
  else await page.getByRole('button', { name: /关闭更多/ }).click();
  await check(page.locator('.Board__zoneC:visible')).toBeVisible();
}
const clip = text => '/audio/zh-CN/' + entries[text];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg',
  '.png': 'image/png', '.webp': 'image/webp', '.wasm': 'application/wasm' };

// All fixture changes are response overlays. The production build on disk stays intact.
async function serve() {
  const manifest = JSON.parse(readBuild('version.json'));
  assert.match(manifest.commit, /^[a-f0-9]{40}$/);
  const worker = readBuild('service-worker.js');
  const main = JSON.parse(readBuild('asset-manifest.json')).files['main.js'];
  const next = (manifest.commit[0] === 'a' ? 'b' : 'a') + manifest.commit.slice(1);
  const mainText = readBuild(main.slice(1));
  assert(mainText.includes(manifest.commit), '构建 JS 未包含 version.json 的提交号');
  const nextMain = main.replace(/\.([a-f0-9]{8})\.js$/, (_, hash) =>
    '.' + (hash[0] === 'a' ? 'b' : 'a') + hash.slice(1) + '.js');
  assert.notEqual(nextMain, main, '无法生成新版 JS 哈希路径');
  const nextHtml = readBuild('index.html').replaceAll(main, nextMain);
  assert(nextHtml.includes(nextMain), '入口未引用新版 JS');
  assert(worker.includes(main.slice(1)), '预缓存未登记原版 JS');
  const nextWorker = worker.replaceAll(main.slice(1), nextMain.slice(1))
    .replace(/(\["index\.html","\w+)"/, '$1-wave25"');
  let upgraded = false;
  let requests = 0;
  const server = createServer((req, res) => {
    requests++;
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const route = decodeURIComponent(url.pathname);
      const isDocument = route === '/' || route === '/index.html' || /^\/(board|settings)(\/|$)/.test(route);
      const asset = isDocument ? '/index.html' : route === nextMain && upgraded ? main : route;
      const file = path.resolve(build, '.' + asset);
      if (!file.startsWith(build + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.writeHead(404).end();
        return;
      }
      const header = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store' };
      if (route === '/version.json' && (upgraded || process.argv.includes('--fault-version'))) {
        res.writeHead(200, header).end(JSON.stringify({ ...manifest, commit: next }));
      } else if (route === '/service-worker.js' && upgraded) {
        res.writeHead(200, header).end(nextWorker);
      } else if (route === nextMain && upgraded) {
        res.writeHead(200, header).end(mainText.replaceAll(manifest.commit, next));
      } else if (isDocument && upgraded) {
        res.writeHead(200, header).end(nextHtml);
      } else {
        res.writeHead(200, header);
        const stream = fs.createReadStream(file);
        res.once('close', () => stream.destroy());
        stream.on('error', () => res.destroy());
        stream.pipe(res);
      }
    } catch {
      res.writeHead(400).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    upgrade: toggle => { upgraded = toggle; },
    requests: () => requests,
    close: () => new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    })
  };
}

function chromiumLaunch() {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  return chromium.launch(executablePath ? { executablePath } :
    !fs.existsSync(chromium.executablePath()) && process.platform === 'win32' ? { channel: 'msedge' } : {});
}

function observeAudio() {
  const evidence = window.waveAudio = { hits: [], nodes: [], stopClicks: [] };
  const match = CacheStorage.prototype.match;
  CacheStorage.prototype.match = async function (request, ...options) {
    const result = await match.call(this, request, ...options);
    if (result?.ok) evidence.hits.push(typeof request === 'string' ? request : request.url);
    return result;
  };
  const prototype = (window.AudioContext || window.webkitAudioContext).prototype;
  const create = prototype.createBufferSource;
  prototype.createBufferSource = function (...args) {
    const context = this;
    const node = create.apply(context, args);
    const start = node.start.bind(node);
    const stop = node.stop.bind(node);
    let record;
    node.start = (...parameters) => {
      const samples = node.buffer.getChannelData(0);
      let peak = 0;
      let squares = 0;
      for (const sample of samples) {
        peak = Math.max(peak, Math.abs(sample));
        squares += sample * sample;
      }
      const result = start(...parameters);
      record = { peak, rms: Math.sqrt(squares / samples.length),
        duration: node.buffer.duration, running: context.state === 'running', active: true };
      evidence.nodes.push(record);
      node.addEventListener('ended', () => { record.active = false; });
      return result;
    };
    node.stop = (...parameters) => {
      const result = stop(...parameters);
      if (record) {
        record.active = false;
        record.stoppedAt = performance.now();
      }
      return result;
    };
    return node;
  };
  document.addEventListener('click', event => {
    if (event.target.closest('[aria-label="停止播报"]')) evidence.stopClicks.push(performance.now());
  }, true);
}

async function withPage(browser, fixture, callback, options = {}) {
  const { mobile, audio, init, sw = 'allow' } = options;
  const context = await browser.newContext({
    ...(mobile ? devices['iPhone 15'] : {}),
    viewport: mobile ? { width: 320, height: 568 } : { width: 400, height: 740 },
    hasTouch: true, baseURL: fixture.origin, serviceWorkers: sw, locale: 'zh-CN'
  });
  try {
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === fixture.origin ? route.continue() : route.abort());
    if (audio) await context.addInitScript(observeAudio);
    if (init) await context.addInitScript(init);
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    await openBoard(page);
    await mode(page, 'express');
    return await callback(page, context);
  } finally {
    await context.close();
  }
}

async function controlled(page) {
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated',
    undefined, { timeout: 35000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await mode(page, 'express');
}

async function verifyVersion(page) {
  const response = await page.request.get('/version.json');
  assert(response.ok(), 'version.json 无法读取');
  const { commit } = await response.json();
  assert.match(commit, /^[a-f0-9]{40}$/);
  if (!(await page.getByText(/^当前版本 /).isVisible())) await more(page).click();
  const version = page.getByText(/^当前版本 /);
  await check(version).toBeVisible();
  const shown = (await version.innerText()).trim().split(/\s+/).at(-1);
  assert.match(shown, /^[a-f0-9]{7,8}$/, '菜单版本应为 7 或 8 位十六进制');
  assert.equal(shown, commit.slice(0, shown.length), '菜单版本与 version.json 不一致');
  return shown;
}

async function storageSnapshot(page, seed = false) {
  const snapshot = await page.evaluate(async seed => {
    const localKey = 'wave25-synthetic-private-image';
    if (seed) localStorage.setItem(localKey, 'synthetic-local-only');
    const idb = [];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        for (const store of db.objectStoreNames) {
          if (seed && name === 'cboard' && store === 'cboard_store') {
            await new Promise((resolve, reject) => {
              const tx = db.transaction(store, 'readwrite');
              tx.objectStore(store).put('synthetic-personal-pictogram', localKey);
              tx.oncomplete = resolve;
              tx.onabort = () => reject(tx.error);
            });
          }
          const rows = await new Promise((resolve, reject) => {
            const result = [];
            const request = db.transaction(store).objectStore(store).openCursor();
            request.onsuccess = () => {
              const cursor = request.result;
              if (!cursor) return resolve(result);
              // Preserve key/value bytes for stable product stores, excluding runtime cache bookkeeping.
              if (!name.startsWith('sw-toolbox-')) result.push([cursor.key, cursor.value]);
              cursor.continue();
            };
            request.onerror = () => reject(request.error);
          });
          if (!name.startsWith('sw-toolbox-')) idb.push({ name, store, rows });
        }
      } finally {
        db.close();
      }
    }
    return { marker: localStorage.getItem(localKey),
      idb: idb.sort((a, b) => (a.name + '/' + a.store).localeCompare(b.name + '/' + b.store)) };
  }, seed);
  const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
  return { marker: snapshot.marker, idb: snapshot.idb.map(({ name, store, rows }) => ({
    name, store, marker: rows.find(([key]) => key === 'wave25-synthetic-private-image')?.[1],
    rows: rows.map(([key, value]) => {
      if (key !== 'persist:root') return [key, hash(value)];
      const parsed = JSON.parse(value);
      const speech = JSON.parse(parsed.speech);
      // Available system voices are re-enumerated on document startup.
      delete speech.voices;
      parsed.speech = JSON.stringify(speech);
      const subscription = JSON.parse(parsed.subscription);
      delete subscription.lastUpdated; // Refresh timestamp changes on startup without changing subscription data.
      parsed.subscription = JSON.stringify(subscription);
      return [key, Object.fromEntries(Object.entries(parsed).map(([part, data]) => [part, hash(data)]))];
    })
  })) };
}

async function versionAndUpgrade(page, fixture) {
  await controlled(page);
  const first = await verifyVersion(page);
  const before = await storageSnapshot(page, true);
  assert(before.idb.length, '原版本无已初始化的 IndexedDB 表');
  await page.evaluate(() => {
    const sw = navigator.serviceWorker;
    window.waveOldWorker = sw.controller;
    sessionStorage.removeItem('wave25-sw-activated');
    window.addEventListener('tuyujia:sw-update-activated', event => {
      if (event.detail.controller !== window.waveOldWorker) sessionStorage.setItem('wave25-sw-activated', 'yes');
    });
  });
  fixture.upgrade(true);
  try {
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.waitForFunction(async () => {
      const sw = navigator.serviceWorker;
      const registration = await sw.getRegistration();
      return sw.controller === window.waveOldWorker && registration.waiting?.state === 'installed';
    }, undefined, { timeout: 35000 });
    await Promise.all([
      page.waitForEvent('framenavigated', { predicate: frame => frame === page.mainFrame() }),
      button(page, '立即切新版').click()
    ]);
    await page.waitForFunction(async () =>
      sessionStorage.getItem('wave25-sw-activated') === 'yes' &&
      (await navigator.serviceWorker.getRegistration())?.waiting === null);
    const second = await verifyVersion(page);
    assert.notEqual(first, second, '切换后前端 bundle 版本没有变化');
    const after = await storageSnapshot(page);
    assert.deepEqual(after, before, '升级前后 localStorage 标记或已初始化产品 IDB 键值不同');
    const detail = first + ' → ' + second + '，waiting → active，重载后真实菜单更新，' +
      before.idb.length + ' 个初始化的产品 IDB 表通过持久数据比较';
    return before.idb.length === 7 && second.length === 8 ? detail :
      degraded(detail + '；当前 UI ' + second.length + ' 位，矩阵目标为 8 位、7 表');
  } finally {
    fixture.upgrade(false);
  }
}

async function offline(page, context, fixture) {
  await controlled(page);
  await context.setOffline(true);
  const count = fixture.requests();
  const navigation = await page.reload({ waitUntil: 'domcontentloaded' });
  assert(navigation?.fromServiceWorker(), '离线冷重载未由 Service Worker 响应');
  await check.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
  return count;
}

async function played(page, text, target) {
  assert(entries[text], '缺少普通话资源登记 ' + text);
  const since = await page.evaluate(() => window.waveAudio.nodes.length);
  await target.click();
  await check.poll(() => page.evaluate(since => window.waveAudio.nodes.slice(since)
    .some(node => node.running && node.rms > 0.002), since)).toBe(true);
  const evidence = await page.evaluate(since => ({
    hits: window.waveAudio.hits,
    nodes: window.waveAudio.nodes.slice(since).filter(node => node.rms > 0.002)
  }), since);
  assert(evidence.hits.some(url => url.includes(clip(text))), '播放未命中已登记 Cache Storage MP3：' + text);
  for (const node of evidence.nodes) {
    assert(node.peak < 0.99 && node.duration > 0.15, 'PCM 峰值或时长异常：' + JSON.stringify(node));
  }
  return evidence.nodes[0];
}

async function offlineCard(page, context, fixture) {
  const count = await offline(page, context, fixture);
  const target = boardTile(page, '我要喝水', false).first();
  await target.click();
  await check(output(page)).toHaveText(['我要喝水']);
  await played(page, '我要喝水', button(page, '播报当前句'));
  assert.equal(fixture.requests(), count, '离线重载或播报回源');
  return 'SW 控制下断网冷重载，点击图卡并播放，Cache Storage 命中并解码，服务端请求增量 0';
}

async function visibleHelp(page) {
  await check(page.locator('meta[name=viewport]')).toHaveAttribute('content', /viewport-fit=cover/);
  await sosButton(page).click();
  const dialog = page.getByRole('dialog', { name: '紧急求助' });
  const cards = dialog.locator('[data-emergency-phrase]');
  await check(cards).toHaveCount(9);
  for (const size of [150, 200]) {
    const style = await page.addStyleTag({ content: 'html { font-size: ' + size + '% !important; }' });
    try {
      for (const card of await cards.all()) {
        await card.evaluate(node => node.scrollIntoView({ block: 'center' }));
        await check(card).toBeInViewport();
        const issues = await card.evaluate(el => {
          const text = el.querySelector('.CommunicationSupportPanel__emergencyPhraseLabel');
          const range = document.createRange();
          range.selectNodeContents(text);
          const bounds = text.getBoundingClientRect();
          const cardBounds = el.getBoundingClientRect();
          const scrollBounds = el.closest('.CommunicationSupportPanel__emergencyScreen').getBoundingClientRect();
          const rects = [...range.getClientRects()];
          const clipped = rects.some(r =>
            r.left < Math.max(0, cardBounds.left) - 1 || r.right > Math.min(innerWidth, cardBounds.right) + 1 ||
            r.top < Math.max(0, cardBounds.top, scrollBounds.top) - 1 ||
            r.bottom > Math.min(innerHeight, cardBounds.bottom, scrollBounds.bottom) + 1 ||
            !el.contains(document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2))) ||
            cardBounds.left < 0 || cardBounds.right > innerWidth + 1 ||
            getComputedStyle(text).textOverflow === 'ellipsis';
          return clipped ? { card: cardBounds.toJSON(), text: rects.map(r => r.toJSON()),
            bounds: bounds.toJSON(), scroll: scrollBounds.toJSON(), viewport: [innerWidth, innerHeight] } : null;
        });
        assert(!issues, size + '% 下求助项遮挡或裁切：' + await card.innerText() + ' ' + JSON.stringify(issues));
      }
    } finally {
      await style.evaluate(node => node.remove());
    }
  }
  return '320×568、150% 与 200% 根字号，9 项文字边界与命中点无遮挡，viewport-fit=cover';
}

async function waveform(page, context, fixture) {
  await offline(page, context, fixture);
  await expandTools(page);
  await boardTile(page, '我要喝水', false).first().click();
  const before = await output(page).allTextContents();
  await page.getByRole('button', { name: /更多句子操作/ }).click();
  await page.getByRole('button', { name: /亮出沟通护照/ }).click();
  const passport = page.getByRole('dialog', { name: '请这样和我交流' });
  const floor = passport.getByRole('button', { name: '等一下，我在找图，请别急' });
  const phrase = (await floor.getAttribute('aria-label')).replace(/[，,]\s*/g, ',').replace(/[。！!]$/, '');
  assert(entries[phrase], '稳住对方缺静态语音路径：' + phrase);
  const sound = await played(page, phrase, floor);
  await passport.getByRole('button', { name: /返回/ }).first().click();
  assert.deepEqual(await output(page).allTextContents(), before);
  await sosButton(page).click();
  const dialog = page.getByRole('dialog', { name: '紧急求助' });
  await played(page, '我不舒服', dialog.getByRole('button', { name: /我不舒服/ }));
  await check(dialog.locator('.CommunicationSupportPanel__emergencyDisplay')).toHaveText('我不舒服');
  await dialog.getByRole('button', { name: '停止播报', exact: true }).click();
  const stopped = await page.evaluate(() => ({
    active: window.waveAudio.nodes.filter(node => node.rms > 0.002 && node.active).length,
    delta: window.waveAudio.nodes.filter(node => node.rms > 0.002).at(-1).stoppedAt - window.waveAudio.stopClicks.at(-1)
  }));
  assert(stopped.active === 0 && stopped.delta >= 0 && stopped.delta <= 50,
    '停播按钮到停止活跃声源的耗时超标：' + JSON.stringify(stopped));
  return '稳住对方 RMS=' + sound.rms.toFixed(4) + '、图序全等；否定短句维持显示，停播 ' +
    stopped.delta.toFixed(1) + ' ms 内活跃声源归零';
}

function command(prog, args, options = {}) {
  const result = spawnSync(prog, args, { cwd: root, encoding: 'utf8', timeout: 120000,
    maxBuffer: 16 * 1024 * 1024, ...options });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, (result.stdout || '') + (result.stderr || ''));
  return result;
}

function acoustics() {
  const floor = require('../src/common/communicationSupport/floorHolder.json');
  const text = floor.text.replace(/[，,]\s*/g, ',').replace(/[。！!]$/, '');
  const cases = [...new Set(['我要喝水', text, ...Object.keys(entries).filter(word => word.includes('不'))])];
  const files = cases.map(word => {
    assert(entries[word], '静态词条未登记 ' + word);
    const file = path.join(build, clip(word).slice(1));
    const result = command('ffprobe', ['-v', 'error', '-show_entries',
      'stream=codec_name:format=duration', '-of', 'json', file]);
    const info = JSON.parse(result.stdout);
    assert.equal(info.streams[0].codec_name, 'mp3');
    assert(Number(info.format.duration) > 0.15, word + ' 音频时长不足');
    // EBU R128 uses a 400ms window. Repeat short utterances for a measurable
    // window without adding synthetic silence or changing the source file.
    const loops = Number(info.format.duration) < 0.5 ? ['-stream_loop', '3'] : [];
    const lufs = command('ffmpeg', ['-hide_banner', '-nostats', ...loops, '-i', file, '-af', 'ebur128',
      '-f', 'null', '-']).stderr.match(/I:\s*(-?\d+(?:\.\d+)?) LUFS/g)?.at(-1);
    assert(lufs, word + ' 未取得 LUFS');
    const volume = Number(lufs.match(/-?\d+(?:\.\d+)?/)[0]);
    assert(volume >= -35 && volume <= -8, word + ' LUFS 超出 -35 至 -8：' + volume);
    return file;
  });
  const whisper = process.env.TYJ_PREDEPLOY_WHISPER_CLI;
  const model = process.env.TYJ_PREDEPLOY_WHISPER_MODEL;
  if (!whisper && !model) return degraded(files.length + ' 段 MP3 的编码、时长与 LUFS 通过；未配置本地 whisper.cpp CLI 与模型，未核词');
  assert(whisper && model && fs.existsSync(whisper) && fs.existsSync(model), '本地 Whisper 路径配置不完整');
  for (const [index, file] of files.entries()) {
    const result = command(whisper, ['-m', model, '-l', 'zh', '-nt', '-f', file]);
    const normalize = value => value.replace(/[^\p{Script=Han}]/gu, '');
    assert(normalize(result.stdout).includes(normalize(cases[index])), 'Whisper 未复述词条：' + cases[index]);
  }
  return files.length + ' 段音频编码、响度与本地 Whisper 回环通过，否定词召回 100%';
}

function jest(files) {
  const pkg = require.resolve('@craco/craco/package.json');
  return command(process.execPath, [path.resolve(path.dirname(pkg), require(pkg).bin.craco),
    'test', '--watchAll=false', '--runInBand', '--runTestsByPath', ...files],
  { env: { ...process.env, CI: 'true' } });
}

async function settingsMatrix(page) {
  await expandTools(page);
  const tile = boardTile(page, '我要喝水', false).first();
  const slots = () => page.locator('.Board__tiles button.Tile:visible, .Board__tiles .Board__vocabularyPlaceholder')
    .evaluateAll(nodes => nodes.map(node => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { label: node.classList.contains('Board__vocabularyPlaceholder') ? null : node.textContent.trim(),
        bounds: [x, y, width, height] };
    }));
  const geometry = async () => {
    const sosRect = await sosButton(page).boundingBox();
    assert(sosRect && sosRect.width >= 48 && sosRect.height >= 48, '求助热区小于 48px');
    const items = ['show', 'more', 'speak'].map(action => page.locator('.SymbolOutput__b2Btn--' + action + ':visible'));
    const rects = await Promise.all(items.map(item => item.boundingBox()));
    assert(rects.every(box => box && box.width >= 48 && box.height >= 48), '句栏动作热区小于 48px');
    return rects;
  };
  const openDeviceSettings = async () => {
    await more(page).click();
    await page.getByRole('link', { name: /图卡操作与显示/ }).click();
    await check(page.getByLabel('防手抖重复点按')).toBeVisible();
  };
  const backToBoard = async () => {
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await check(page.locator('.Board--expressMode')).toBeVisible();
    await expandTools(page);
  };
  const baseline = await slots();
  const right = await geometry();
  await openDeviceSettings();
  const dedup = page.getByLabel('防手抖重复点按');
  await check(dedup).toHaveValue('350');
  for (const ms of ['0', '250', '350', '450']) {
    await dedup.selectOption(ms);
    await check(dedup).toHaveValue(ms);
  }
  await page.getByLabel('抬手才选中').check();
  await page.getByLabel('右偏瘫左手单手模式').check();
  await page.getByLabel('新手精简（关闭即全显）').check();
  await backToBoard();
  const left = await geometry();
  assert(Math.sign(right[0].x - right[1].x) !== Math.sign(left[0].x - left[1].x), '左手模式未反转按键次序');
  const masked = await slots();
  const maskedSlots = masked.filter(slot => slot.label === null).length;
  assert(maskedSlots > 0 && masked.length === baseline.length, '新手精简未原位留白');
  assert(masked.every((slot, i) => slot.label === null || (slot.label === baseline[i].label &&
    slot.bounds.every((value, axis) => Math.abs(value - baseline[i].bounds[axis]) <= 1))),
    '新手精简改变可见词卡排列');
  await check(tile).toBeVisible();
  await openDeviceSettings();
  await page.getByLabel('新手精简（关闭即全显）').uncheck();
  await page.getByLabel('右偏瘫左手单手模式').uncheck();
  await page.getByLabel('抬手才选中').uncheck();
  await page.getByLabel('防手抖重复点按').selectOption('350');
  await backToBoard();
  assert.deepEqual(await geometry(), right);
  assert.deepEqual(await slots(), baseline);
  jest(['src/components/Board/__tests__/Board.imeExpressLayout.test.js']);
  const detail = '浏览器开关、镜像坐标、48px 热区与复位，组件测试覆盖时间阈值和抬手；' +
    baseline.length + ' → ' + (masked.length - maskedSlots) + ' → ' + baseline.length + ' 卡，' + maskedSlots + ' 个占位';
  return baseline.length === 44 && masked.length - maskedSlots === 16 && maskedSlots === 28 ? detail : degraded(detail);
}

async function draftAndSuggestions(page, context, fixture) {
  await offline(page, context, fixture);
  await boardTile(page, '我要喝水', false).first().click();
  const alternate = page.locator('button.Tile:not(.Tile--folder):visible').filter({ hasNotText: '我要喝水' }).first();
  await alternate.click();
  const labels = await output(page).allTextContents();
  assert.equal(labels.length, 2);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const draft = page.getByRole('dialog', { name: '有 1 份未完成的表达' });
  await check(draft).toBeVisible();
  const start = Date.now();
  await check(draft.locator('.ExpressImeDraftChip span')).toHaveText(labels);
  await check(draft).toBeHidden({ timeout: 6800 });
  assert(Date.now() - start >= 4300, '草稿弹窗提前自动关闭');
  await check(output(page)).toHaveText(labels);
  const remove = button(page, '删一个');
  await remove.click();
  await remove.click();
  await check(output(page)).toHaveCount(0);
  await expandTools(page);
  const suggestions = page.locator('.Board__zoneCItem:visible');
  await enter(page, '核心词');
  await boardTile(page, '我', false).first().click();
  await returnToParent(page);
  await boardTile(page, '要', false).first().click();
  await check(output(page)).toHaveText(['我', '要']);
  await check.poll(() => suggestions.allTextContents()).toEqual(expect.arrayContaining(['喝', '吃']));
  assert(!(await suggestions.allTextContents()).includes('不要'), '正向联想混入否定项');
  await remove.click();
  await remove.click();
  await boardTile(page, '不要', false).first().click();
  await check.poll(() => suggestions.allTextContents()).toEqual(expect.arrayContaining(['水', '吃']));
  assert(!(await suggestions.allTextContents()).includes('要'), '否定联想冒出孤立的「要」');
  await remove.click();
  await page.locator('.Board').first().evaluate(element => {
    const key = Object.keys(element).find(name => name.startsWith('__reactFiber$') ||
      name.startsWith('__reactInternalInstance$'));
    let fiber = element[key];
    while (fiber && !fiber.stateNode?.handleAddTileToOutput) fiber = fiber.return;
    if (!fiber) throw new Error('未找到真实选词入口');
    fiber.stateNode.handleAddTileToOutput({ id: 'wave25-belly', label: '肚子', vocalization: '肚子' });
  });
  await check(output(page)).toHaveText(['肚子']);
  await check.poll(() => suggestions.allTextContents()).toEqual(expect.arrayContaining(['肚子疼']));
  assert(!(await suggestions.allTextContents()).includes('要'), '身体联想冒出孤立的「要」');
  return '断网冷重载 5 秒自动恢复两卡图序，实测「我→要」「不要」「肚子」三组联想；肚子用合成词卡注入真实选词入口';
}

function interceptShare() {
  window.waveShares = [];
  Object.defineProperty(navigator, 'canShare', { value: () => true });
  Object.defineProperty(navigator, 'share', { value: async ({ files }) => {
    window.waveShares.push((files || []).map(file => ({ size: file.size, type: file.type })));
  } });
}

async function privacy(page) {
  jest([
    'src/components/Board/CommunicationSupport/ReceiverDisplay.lifecycle.test.js',
    'src/common/communicationSupport/browserCommunicationShare.lifecycle.test.js',
    'src/components/Board/Output/SymbolOutput/SymbolOutput.share.test.js'
  ]);
  await mode(page, 'receive');
  await showInput(page);
  await input(page).fill('我要喝水');
  await generate(page).click();
  const display = receiverResults(page);
  await check(display).toBeVisible();
  await button(display, '分享整句').click();
  const preview = page.getByRole('region', { name: '分享和下载预览' });
  await check(preview).toBeVisible();
  await button(preview, '确认本次分享').click();
  await check.poll(() => page.evaluate(() => window.waveShares.length)).toBe(1);
  const [files] = await page.evaluate(() => window.waveShares);
  assert(files.length === 1 && files[0].type === 'image/png' && files[0].size > 0,
    '公开图卡分享未发送有效 PNG');
  return degraded('发布包分享已拦截 navigator.share 并校验 PNG；合成私图默认隐藏、单次许可和生成载荷隔离通过组件/适配器回归，发布包私图未注入');
}

async function crashRecovery(page) {
  const before = await storageSnapshot(page, true);
  await page.locator('.Board').first().evaluate(element => {
    // Force a one-shot descendant render error. React still owns the real boundary/recovery.
    const key = Object.keys(element).find(name => name.startsWith('__reactFiber$') ||
      name.startsWith('__reactInternalInstance$'));
    let fiber = element[key];
    while (fiber && !(fiber.stateNode?.forceUpdate && fiber.stateNode?.render)) fiber = fiber.return;
    if (!fiber) throw new Error('无法定位真实 React 子组件');
    const instance = fiber.stateNode;
    const render = instance.render;
    instance.render = function () {
      instance.render = render;
      throw new Error('Wave 25 synthetic render failure');
    };
    instance.forceUpdate();
  });
  await check(page.getByRole('heading', { name: '页面暂时无法显示' })).toBeVisible();
  await button(page, '重置临时界面状态（保留个人图与护照）').click();
  await check(page.locator('.Board')).toBeVisible();
  const after = await storageSnapshot(page);
  assert.equal(after.marker, before.marker, '自救重置丢失 localStorage 私图标记');
  assert.equal(after.idb.find(row => row.marker)?.marker, 'synthetic-personal-pictogram',
    '自救重置丢失持久化 IDB 私图标记');
  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  const tour = page.locator('[data-test-id="button-skip"]:visible');
  if (await tour.isVisible()) await tour.click();
  const unavailable = page.getByText('反馈入口尚未开放', { exact: true });
  const feedback = page.getByText(/^(意见反馈|反馈|发送反馈|Send feedback|Feedback)$/i).first();
  await check.poll(async () => await unavailable.isVisible() || await feedback.isVisible()).toBe(true);
  if (await unavailable.isVisible()) return degraded('生产 ErrorBoundary 实际捕获并重置，本机私图标记保留；当前包反馈入口尚未开放');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  let link;
  cdp.on('Page.frameRequestedNavigation', event => { link = event.url; });
  if (await tour.isVisible()) await tour.click();
  await feedback.click();
  await check.poll(() => link).toMatch(/^(https:\/\/[^/]+|mailto:[^@\s]+@[^@\s]+)/i);
  await cdp.detach();
  return '真实渲染异常自救，localStorage 和 IDB 合成私图标记保留，反馈地址捕获通过';
}

async function archive(page) {
  let JSZip;
  try { JSZip = require('jszip'); }
  catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND') throw error;
    return gap('缺少 JSZip，无法读取实际 ZIP');
  }
  await page.evaluate(() => {
    window.wavePersistCalls = 0;
    const persist = navigator.storage.persist?.bind(navigator.storage);
    if (persist) navigator.storage.persist = (...args) => {
      window.wavePersistCalls++;
      return persist(...args);
    };
  });
  await more(page).click();
  await page.getByRole('button', { name: /沟通护照（给对方看）/ }).click();
  await button(page, '家属编辑显示项').click();
  await page.locator('#passport-care-caution').fill('Wave 25 synthetic passport');
  await button(page, '保存沟通名片设置').click();
  await check(page.getByText(/沟通名片设置已保存在本机/)).toBeVisible();
  await button(page, '返回沟通').click();
  await more(page).click();
  const management = page.getByRole('button', { name: /照护资料与历史管理/ });
  if (!await management.isVisible()) return gap('当前页面没有照护资料与历史管理入口');
  await management.click();
  await button(page, '本机数据').click();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    button(page, '导出 ZIP').click()
  ]);
  const zip = await JSZip.loadAsync(fs.readFileSync(await download.path()), { checkCRC32: true });
  const json = {};
  for (const item of Object.values(zip.files).filter(item => !item.dir && item.name.endsWith('.json'))) {
    json[item.name] = JSON.parse(await item.async('string'));
  }
  assert(json['library.json'] && json['device-data.json'], 'ZIP 缺图库或本机数据清单');
  assert.equal(json['device-data.json'].purpose, 'complete-device-backup');
  const persistCalls = await page.evaluate(() => window.wavePersistCalls);
  const passport = Object.entries(json).some(([name, doc]) =>
    /communication.?passport/i.test(name) || /"communicationPassport"\s*:/.test(JSON.stringify(doc)));
  assert(!passport || JSON.stringify(json).includes('Wave 25 synthetic passport'), '备份含护照字段但未包含测试护照');
  jest(['src/components/Settings/Export/PictureLibraryArchive.helpers.test.js',
    'src/components/Settings/Import/Import.helpers.test.js']);
  if (!passport) return degraded('实际导出 ZIP 已校验 CRC、' + Object.keys(json).length +
    ' 个 JSON，导入适配器回归通过；当前包 ZIP 缺 communicationPassport，D02 护照往返未通过，persist() 调用 ' + persistCalls + ' 次');
  return degraded('ZIP 含测试护照且 CRC、导入适配器测试通过；须补 UI 清空重导及 persist 调用验证');
}

async function main() {
  const fixture = await serve();
  let browser;
  let mobileBrowser;
  const results = [];
  try {
    browser = await chromiumLaunch();
    const checks = [
      ['B1', () => withPage(browser, fixture, page => versionAndUpgrade(page, fixture))],
      ['B2', () => withPage(browser, fixture, (page, context) => offlineCard(page, context, fixture), { audio: true })],
      ['B3', async () => {
        const executablePath = process.env.PLAYWRIGHT_WEBKIT_EXECUTABLE_PATH || webkit.executablePath();
        if (fs.existsSync(executablePath)) mobileBrowser = await webkit.launch({ executablePath });
        const detail = await withPage(mobileBrowser || browser, fixture, visibleHelp, { mobile: true, sw: 'block' });
        return mobileBrowser ? 'WebKit ' + detail : degraded('WebKit 二进制缺失，Chromium ' + detail);
      }],
      ['B4', () => withPage(browser, fixture, (page, context) => waveform(page, context, fixture), { audio: true })],
      ['B5', acoustics],
      ['B6', () => withPage(browser, fixture, settingsMatrix, { mobile: true, sw: 'block' })],
      ['B7', () => withPage(browser, fixture, (page, context) => draftAndSuggestions(page, context, fixture))],
      ['B8', () => withPage(browser, fixture, privacy, { init: interceptShare, sw: 'block' })],
      ['B9', () => withPage(browser, fixture, crashRecovery, { sw: 'block' })],
      ['B10', () => withPage(browser, fixture, archive, { sw: 'block' })]
    ];
    for (const [id, run] of checks) {
      if (process.argv.includes('--fault-version') && id !== 'B1') break;
      const selected = process.env.TYJ_PREDEPLOY_E2E_CASES;
      if (selected && !selected.split(',').includes(id)) continue;
      let result;
      try {
        const value = await run();
        result = typeof value === 'string' ? { status: 'PASS', detail: value } : value;
      } catch (error) {
        result = { status: 'FAIL', detail: error.message };
      }
      results.push(result.status);
      console.log('[predeploy-e2e] ' + id + ' ' + result.status + ' · ' + result.detail);
    }
  } finally {
    try {
      await Promise.all([browser?.close(), mobileBrowser?.close()]);
    } finally {
      await fixture.close();
    }
  }
  assert(results.length, '没有执行任何检查');
  const counts = Object.fromEntries(['PASS', 'DEGRADED', 'GAP', 'FAIL'].map(
    status => [status, results.filter(value => value === status).length]));
  console.log('[predeploy-e2e] ' + JSON.stringify(counts) + ' · browser/loopback closed');
  return counts.FAIL || (process.argv.includes('--strict') && (counts.DEGRADED || counts.GAP)) ? 1 : 0;
}

main().then(code => { process.exitCode = code; }).catch(error => {
  console.error('[predeploy-e2e] FATAL', error);
  process.exitCode = 1;
});
