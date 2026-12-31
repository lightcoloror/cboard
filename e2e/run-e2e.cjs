const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { parseArgs } = require('node:util');
const mime = require('mime-types');
const { chromium } = require('@playwright/test');
const { inventory, openBoard } = require('./helpers/board-navigator.cjs');
const { createProfileLookup } = require('./helpers/profile-lookup.cjs');
const { summarize, thresholds, writeBlindPacket } = require('./helpers/semantic-judge.cjs');

const root = path.resolve(__dirname, '..');
const host = '127.0.0.1';
const specNames = {
  '01': '01-text-to-tiles',
  '02': '02-tiles-to-sentence',
  '03': '03-roundtrip-fidelity',
  '04': '04-resilience-and-ux'
};

function loadCases() {
  const seed = require('./fixtures/seed-literature-cases.json');
  const real = require('./fixtures/real-user-top-cases.json');
  assert.equal(seed.cases.length, 30);
  assert.equal(new Set(seed.cases.map(item => item.category)).size, 8);
  const ids = new Set();
  for (const [fixture, provenance] of [[seed, 'literature_seed'], [real, 'real_user_deidentified']]) {
    assert(Array.isArray(fixture.cases));
    for (const item of fixture.cases) {
      const { id, intent_slots: slots, tap_sequence_labels: labels, tap_board_paths: paths } = item;
      assert(/^[a-z0-9-]+$/.test(id) && !ids.has(id), '语料 ID 不合法或重复');
      ids.add(id);
      assert.equal(item.provenance, provenance);
      assert(item.category?.trim() && item.source_sentence?.trim(), id + ' 缺少分类或原句');
      assert(['positive', 'negative', 'mixed'].includes(slots?.polarity), id + ' 极性非法');
      if (slots.polarity === 'mixed') assert(slots.negative_target && slots.positive_target);
      if (!slots.content_keywords) {
        for (const slot of ['actor', 'action', 'target']) assert.equal(typeof slots[slot], 'string');
      }
      const optionalGroups = [slots.content_keywords, slots.sentence_keywords,
        slots.required_sentences, item.expected_picture_labels].filter(group => group !== undefined);
      assert(Array.isArray(slots.forbidden_meanings) &&
        slots.forbidden_meanings.every(text => typeof text === 'string' && text.trim()), id);
      for (const group of [labels, item.expected_natural_variants, ...optionalGroups]) {
        assert(Array.isArray(group) && group.length && group.every(text => typeof text === 'string' && text.trim()), id);
      }
      if (paths !== undefined) assert(Array.isArray(paths) && paths.length === labels.length &&
        paths.every(parts => Array.isArray(parts) && parts.every(name => typeof name === 'string' && name.trim())), id);
      assert(Number.isInteger(item.max_hops_per_tile) && item.max_hops_per_tile >= 0, id);
    }
  }
  return [...seed.cases, ...real.cases];
}

function staticPreview(build) {
  return http.createServer(async (request, response) => {
    try {
      if (!['GET', 'HEAD'].includes(request.method)) return response.writeHead(405).end();
      const pathname = decodeURIComponent(new URL(request.url, 'http://' + host).pathname);
      if (pathname.startsWith('/api/')) return response.writeHead(404).end();
      // The release worker precaches "/" using a fetch without a navigation
      // Accept header. Serve the same index a static host would return.
      const isNavigation = pathname === '/' ||
        (/^\/(?:board(?:\/[^/]+)?|care(?:\/[^/]+)*|settings(?:\/[^/]+)*)$/.test(pathname) &&
          request.headers.accept?.includes('text/html'));
      const file = path.resolve(build, isNavigation ? 'index.html' : '.' + pathname);
      if (!file.startsWith(build + path.sep)) return response.writeHead(404).end();
      const data = await fsp.readFile(file);
      response.writeHead(200, { 'Content-Type': mime.lookup(file) || 'application/octet-stream',
        'Content-Length': data.length, 'Cache-Control': 'no-cache' });
      response.end(request.method === 'HEAD' ? undefined : data);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' ? 404 : 400).end();
    }
  });
}

async function releasePort(server, port) {
  const closed = new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  server.closeAllConnections();
  await closed;
  const probe = http.createServer();
  probe.listen(port, host);
  await once(probe, 'listening');
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
}

function browserOptions() {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if (executablePath) return { executablePath };
  if (process.env.E2E_BROWSER_CHANNEL) return { channel: process.env.E2E_BROWSER_CHANNEL };
  if (fs.existsSync(chromium.executablePath())) return { channel: 'chromium' };
  return process.platform === 'win32' ? { channel: 'msedge' } : {};
}

async function withPage(browser, baseURL, options, row, task) {
  const context = await browser.newContext({ baseURL, locale: 'zh-CN', viewport: { width: 1280, height: 800 },
    serviceWorkers: 'block', ...options });
  row.pageErrors = [];
  row.blockedExternal = [];
  try {
    await context.route(/^https?:\/\//, route => {
      const url = new URL(route.request().url());
      if (url.origin === baseURL) return route.continue();
      row.blockedExternal.push({ method: route.request().method(), origin: url.origin, path: url.pathname });
      return route.abort('internetdisconnected');
    });
    if (context.routeWebSocket) {
      await context.routeWebSocket('**/*', socket => socket.close());
    }
    const page = await context.newPage();
    page.setDefaultTimeout(2500);
    page.setDefaultNavigationTimeout(8000);
    page.on('pageerror', error => row.pageErrors.push(error.message));
    await task(page);
  } finally {
    await context.close();
  }
}

async function pool(queue, count, execute) {
  let index = 0;
  await Promise.all(Array.from({ length: Math.min(queue.length, count) }, async () => {
    while (index < queue.length) {
      const entry = queue[index++];
      await execute(entry);
    }
  }));
}

function entry(spec, item) {
  return {
    spec, id: item.id, provenance: item.provenance, category: item.category,
    sourceSentence: item.source_sentence, intentSlots: item.intent_slots,
    intentLayer: spec === '01' ? 'tiles' : 'sentence',
    expectedTapLabels: spec === '02' ? item.tap_sequence_labels : undefined,
    maxHops: item.max_hops_per_tile, status: 'pending'
  };
}

function markdown(report) {
  const lines = [
    '# 图语家双向沟通 E2E', '',
    '模式 **' + report.mode + '**，结果 **' + report.verdict + '**。',
    '构建提交 ' + (report.artifact?.commit || '未知') + '，仓库 HEAD ' + (report.head || '未知') + '。',
    '测试范围为隔离浏览器的本地静态构建。服务端错误由测试路由模拟。', '',
    '| 模块 | 通过 | 失败 |', '| --- | ---: | ---: |',
    ...Object.entries(report.specs).map(([id, count]) => '| ' + specNames[id] + ' | ' + count.pass + ' | ' + count.fail + ' |'),
    '', '## 来源分桶', '',
    '资料推导冷启动语料，非真实用户统计。真实用户桶为空时比例和 P95 均无样本。', '',
    '| 来源 | 模块 | 样本 | 极性 | 疑问 | 关键词 | 裂图/图卡 | 跳数达标 | P95 ms |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
  ];
  const format = ratio => ratio.total ? ratio.hits + '/' + ratio.total : '—';
  for (const [source, bucket] of Object.entries(report.metrics)) {
    for (const [spec, data] of Object.entries(bucket.bySpec)) {
      if (!report.specs[spec]) continue;
      lines.push('| ' + [source, spec, data.cases, format(data.polarity), format(data.question), format(data.keywords),
        data.brokenImages + '/' + data.renderedTiles, format(data.hopBudget), data.p95Ms ?? '—'].join(' | ') + ' |');
    }
  }
  lines.push('', '## 失败与语义缺口', '');
  if (report.infrastructure.length) lines.push(...report.infrastructure.map(issue => '- 基础环境 ' + issue));
  if (report.inventory) {
    const { boards, labels, folderErrors, returnJumps } = report.inventory;
    lines.push('- 图板盘点 ' + boards + ' 次，' + labels + ' 个不同标签。' +
      ' 子板返回跳过上一级 ' + returnJumps.length + ' 次，其他路径异常 ' + folderErrors.length + ' 次。');
    for (const branch of folderErrors) lines.push('  - ' + branch.path.join(' / ') + ' · ' + branch.error.split('\n')[0]);
  }
  for (const row of report.rows) {
    const missed = row.intent?.keywords.filter(word => !word.hit).map(word => word.term) || [];
    const missing = row.navigation?.filter(tap => !tap.reached).map(tap => tap.label) || [];
    if (row.status !== 'fail' && !missed.length && !missing.length && row.intent?.question !== false) continue;
    const details = [
      row.sourceSentence && '原句 ' + JSON.stringify(row.sourceSentence),
      row.tiles?.length && '图卡 ' + row.tiles.map(tile => tile.label).join(' → '),
      row.receiverRows?.some(item => !item.isTile) && '无图词项 ' +
        row.receiverRows.filter(item => !item.isTile).map(item => item.token).join('、'),
      row.intent?.requiredSentence === false && '未还原指定整句',
      row.reconstructedSentence && '复述 ' + JSON.stringify(row.reconstructedSentence),
      row.fallbackSentences?.length && '待澄清原图词 ' + row.fallbackSentences.join('、'),
      missed.length && '未命中 ' + missed.join('、'),
      missing.length && '不可达 ' + missing.join('、'),
      row.intent?.question === false && '疑问意图缺失',
      row.screenshot && '[' + (row.screenshotKind === 'last-rendered-frame' ? '最后渲染帧' : '失败截图') + '](' +
        row.screenshot + ')'
    ].filter(Boolean);
    lines.push('- ' + row.spec + '/' + row.id + ' ' + row.status + ' ' + details.join(' · '));
    if (row.error) lines.push('  - ' + row.error.replace(/\r?\n/g, ' ').replace(/\x1b\[[0-9;]*m/g, '').slice(0, 550));
  }
  lines.push('', '## 语义盲测', '',
    '裁判状态 ' + report.blind?.status + '。缺画面描述 ' + (report.blind?.profileMissing ?? '—') +
    '/' + (report.blind?.profiledCards ?? '—') + ' 张。', '',
    '静态预览端口 ' + (report.port ?? '未启动') + '，重新绑定验证 ' + (report.portReleased ? '通过' : '未通过') + '。', '');
  return lines.join('\n');
}

async function main() {
  const { values } = parseArgs({ options: {
    mode: { type: 'string', default: 'core' },
    'build-dir': { type: 'string', default: process.env.BUILD_PATH || 'build' },
    'output-dir': { type: 'string', default: process.env.E2E_OUTPUT_DIR },
    workers: { type: 'string', default: '3' }
  } });
  assert(['core', 'full'].includes(values.mode), '--mode 必须为 core 或 full');
  const workers = Number(values.workers);
  assert(Number.isInteger(workers) && workers >= 1 && workers <= 8, '--workers 范围为 1–8');
  const out = values['output-dir'] ? path.resolve(values['output-dir']) :
    await fsp.mkdtemp(path.join(path.dirname(root), 'tuyujia-e2e-'));
  const build = path.resolve(root, values['build-dir']);
  await fsp.mkdir(path.join(out, 'screenshots'), { recursive: true });
  const report = { mode: values.mode, build, workers, startedAt: new Date().toISOString(),
    thresholds, rows: [], infrastructure: [], portReleased: false };
  let browser;
  let server;
  let profiles;
  try {
    const cases = loadCases();
    report.head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    report.artifact = JSON.parse(await fsp.readFile(path.join(build, 'version.json'), 'utf8'));
    const manifest = JSON.parse(await fsp.readFile(path.join(build, 'asset-manifest.json'), 'utf8'));
    const bundle = path.resolve(build, '.' + new URL(manifest.files['main.js'], 'http://' + host).pathname);
    assert(bundle.startsWith(build + path.sep));
    report.artifact.entrySha256 = createHash('sha256').update(await fsp.readFile(bundle)).digest('hex');
    report.artifact.matchesHead = report.artifact.commit === report.head;
    profiles = createProfileLookup(build);
    report.profiles = profiles.catalog;

    server = staticPreview(build);
    server.listen(0, host);
    await once(server, 'listening');
    report.port = server.address().port;
    const baseURL = 'http://' + host + ':' + report.port;
    const options = browserOptions();
    browser = await chromium.launch(options);
    report.browser = { channel: options.channel || (options.executablePath ? 'custom' : 'bundled'), version: browser.version() };
    console.log('[e2e] ' + values.mode + ' ' + report.artifact.commit + ' ' + baseURL);

    const receive = new Map();
    const locations = new Map();
    async function execute({ spec, item, row, test, options: contextOptions, keepWelcome, captureLastFrame }) {
      try {
        await withPage(browser, baseURL, contextOptions, row, async page => {
          let lastFrame;
          if (captureLastFrame) {
            const cdp = await page.context().newCDPSession(page);
            cdp.on('Page.screencastFrame', frame => {
              lastFrame = { data: frame.data, capturedAt: new Date().toISOString() };
              void cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => {});
            });
            // A blocked renderer may not answer page.screenshot. Keep its actual
            // last composited frame as separate evidence, with its capture time.
            await cdp.send('Page.startScreencast', { format: 'png', maxWidth: 1280, maxHeight: 800 });
          }
          try {
            await openBoard(page, { dismissWelcome: !keepWelcome });
            await test({ page, item, row, profiles, locations, outputDir: out, receiveRow: receive.get(item.id) });
          } catch (error) {
            row.error = error.message;
          }
          if (row.pageErrors.length) {
            row.error = [row.error, 'pageerror: ' + row.pageErrors.join(' | ')].filter(Boolean).join('\n');
          }
          if (row.error) {
            const file = 'screenshots/' + spec + '-' + item.id + '.png';
            try {
              await page.screenshot({ path: path.join(out, file), timeout: 3500, animations: 'disabled' });
              row.screenshot = file;
            } catch (error) {
              row.screenshotError = error.message;
              if (lastFrame) {
                await fsp.writeFile(path.join(out, file), Buffer.from(lastFrame.data, 'base64'));
                row.screenshot = file;
                row.screenshotKind = 'last-rendered-frame';
                row.screenshotCapturedAt = lastFrame.capturedAt;
              }
            }
          }
        });
      } catch (error) {
        row.error = [row.error, error.message].filter(Boolean).join('\n');
      }
      row.status = row.error ? 'fail' : 'pass';
      console.log('[e2e] ' + row.status + ' ' + spec + '/' + item.id);
    }

    async function runSpec(spec) {
      const test = require('./specs/' + specNames[spec] + '.spec.cjs');
      const queue = cases.map(item => ({ spec, item, row: entry(spec, item), test }));
      report.rows.push(...queue.map(task => task.row));
      await pool(queue, workers, execute);
      if (spec === '01') queue.forEach(({ item, row }) => receive.set(item.id, row));
    }

    const ux = values.mode === 'full' ? require('./specs/04-resilience-and-ux.spec.cjs') : [];
    const uxQueue = ux.map(item => ({ ...item, spec: '04', item, row: entry('04', item) }));
    // The system speech engine and device are shared across browser contexts.
    // Exercise real playback before the parallel cases can queue or cancel speech.
    for (const task of uxQueue.filter(item => item.exclusiveAudio)) {
      report.rows.push(task.row);
      await execute(task);
    }

    await runSpec('01');
    const inventoryInfo = { boards: 0, folderErrors: [], returnJumps: [] };
    report.inventory = inventoryInfo;
    try {
      const depth = Math.max(2, ...cases.map(item => Math.floor(item.max_hops_per_tile / 2)));
      await withPage(browser, baseURL, {}, inventoryInfo, async page => {
        await inventory(page, depth, locations, inventoryInfo);
        inventoryInfo.depth = depth;
        assert.deepEqual(inventoryInfo.pageErrors, [], '图板盘点期间发生 pageerror');
      });
    } catch (error) {
      report.infrastructure.push('图板盘点未完成：' + error.message);
    }
    inventoryInfo.labels = locations.size;
    if (inventoryInfo.returnJumps.length) {
      report.infrastructure.push('子图板返回跳级 ' + inventoryInfo.returnJumps.length + ' 次，要求为 0');
    }
    console.log('[e2e] 图板盘点 ' + inventoryInfo.boards + ' 个图板，' + locations.size +
      ' 个标签，' + inventoryInfo.folderErrors.length + ' 个路径异常');
    await runSpec('02');
    await runSpec('03');
    const uxParallel = uxQueue.filter(item => !item.exclusiveAudio);
    report.rows.push(...uxParallel.map(task => task.row));
    await pool(uxParallel, workers, execute);
  } catch (error) {
    report.infrastructure.push(error.stack || error.message);
  } finally {
    try {
      await browser?.close();
    } catch (error) {
      report.infrastructure.push('浏览器关闭失败：' + error.message);
    }
    if (server?.listening) {
      try {
        await releasePort(server, report.port);
        report.portReleased = true;
      } catch (error) {
        report.infrastructure.push('端口释放校验失败：' + error.message);
      }
    }
  }

  try {
    report.blind = await writeBlindPacket(out, report.rows, profiles || {}, { allowExternal: values.mode === 'full' });
  } catch (error) {
    report.blind = { status: 'error', error: error.message };
    report.infrastructure.push('盲测导出或裁判失败：' + error.message);
  }
  const specs = values.mode === 'full' ? ['01', '02', '03', '04'] : ['01', '02', '03'];
  report.specs = Object.fromEntries(specs.map(spec => [spec, {
    pass: report.rows.filter(row => row.spec === spec && row.status === 'pass').length,
    fail: report.rows.filter(row => row.spec === spec && row.status === 'fail').length
  }]));
  report.metrics = summarize(report.rows);
  report.finishedAt = new Date().toISOString();
  report.verdict = report.infrastructure.length || !report.rows.length ||
    report.rows.some(row => row.status !== 'pass') ? 'FAIL' : 'PASS';
  await fsp.writeFile(path.join(out, 'e2e-report.json'), JSON.stringify(report, null, 2) + '\n');
  await fsp.writeFile(path.join(out, 'e2e-summary.md'), markdown(report));
  console.log('[e2e] ' + report.verdict + ' ' + out);
  process.exitCode = report.verdict === 'PASS' ? 0 : 1;
}

module.exports = { staticPreview, releasePort, browserOptions, withPage };

if (require.main === module) {
  main().catch(error => {
    console.error('[e2e] ' + error.message);
    process.exitCode = 1;
  });
}
