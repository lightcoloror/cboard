const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { checkVisualInventory } = require('./verify-visual-inventory.cjs');
const { checkAssets } = require('./check-symbol-transparency.cjs');
const { checkAacReadability, report } = require('./check-aac-readability.cjs');
const { verifyUiRegressionGate } = require('./check-ui-regression-gate.cjs');
const { verifyCboardParityGate } = require('./check-cboard-parity-gate.cjs');
const ledger = require('./aac-symbol-ledger.json');
const { gzipSync } = require('node:zlib');
const { createHash } = require('node:crypto');

const root = path.resolve(__dirname, '..');
const build = path.resolve(root, process.env.BUILD_PATH || 'build');
const read = file => fs.readFileSync(file, 'utf8');
const truthPath = 'outputs/tyj-wave18-full-blind/SECRET-GROUND-TRUTH.json';
const staticSpeechFailure = '离线语音暂时播不出来，先直接给对方看大字。';

function checkHtml(html) {
  assert.doesNotMatch(html, /gtag(?:\.js|\s*\()|googletagmanager|google-analytics|doubleclick|connect\.facebook\.net|hotjar|clarity\.ms|segment\.com|umami|plausible\.io/i,
    'build/index.html 包含追踪脚本标记');
  for (const [tag] of html.matchAll(/<script\b[^>]*>/gi)) {
    const src = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    if (!src) continue;
    const url = src[1] ?? src[2] ?? src[3];
    assert(!/^(?:[a-z][a-z\d+.-]*:|\/\/|\\)/i.test(url.trim()),
      'build/index.html 包含第三方脚本源');
  }
  const viewport = [...html.matchAll(/<meta\b[^>]*>/gi)]
    .find(([tag]) => /\bname\s*=\s*(?:"viewport"|'viewport'|viewport(?=[\s>]))/i.test(tag));
  assert(viewport && /\bviewport-fit\s*=\s*cover\b/i.test(viewport[0]),
    'build/index.html 的 viewport 缺少 viewport-fit=cover');
  return '入口无追踪或外部脚本，viewport-fit=cover';
}

function precachePaths(worker) {
  const manifest = /\bprecacheConfig\s*=\s*(\[[^\r\n]*\])\s*;/u.exec(worker);
  assert(manifest, 'service-worker.js 缺少可解析的 precacheConfig');
  return new Set(JSON.parse(manifest[1]).map(([url]) => '/' + url.replace(/^\.?\//, '')));
}

const bundleBudgets = { main: 6300000, entrypoints: 6700000, gzip: 2700000, precache: 19500000 };

function checkBundleBudget(directory = build, budgets = bundleBudgets) {
  const manifest = JSON.parse(read(path.join(directory, 'asset-manifest.json')));
  const worker = precachePaths(read(path.join(directory, 'service-worker.js')));
  const html = read(path.join(directory, 'index.html'));
  const main = manifest.files?.['main.js'];
  const normalize = url => {
    assert(typeof url === 'string' && /^\/?[a-z0-9_./~-]/i.test(url) &&
      !/[:?#%\\]/.test(url) && !url.startsWith('//') &&
      !url.split('/').some(part => part === '..'), '构建路径不合法：' + url);
    return '/' + url.replace(/^\/?/, '');
  };
  function file(url) {
    const normalized = normalize(url);
    const name = normalized === '/' ? 'index.html' : normalized.slice(1);
    const target = path.join(directory, name);
    assert(fs.statSync(target).isFile(), '非文件：' + url);
    return target;
  }
  const size = url => fs.statSync(file(url)).size;
  const synced = [...html.matchAll(/\b(?:src|href)\s*=\s*["']?([^\s"'<>]+\.(?:js|css))(?=[\s"'<>])/gi)]
    .map(([, url]) => url);
  assert(main && manifest.entrypoints?.length, '缺少入口清单');
  const entries = [...new Set([...manifest.entrypoints, ...synced].map(normalize))];
  const required = [
    '/', '/index.html', ...entries,
    ...Object.values(require('../src/common/communicationSupport/emergencyPictograms.json')),
    '/audio/zh-CN/manifest.json'
  ];
  for (const url of required) assert(worker.has(url), '缺少核心预缓存：' + url);
  assert([...worker].some(url => /\/receiver-linguistics\.[a-f0-9]+\.chunk\.js$/.test(url)),
    '缺少离线首次接收词库');
  assert(entries.includes(normalize(main)), '主入口未列入 entrypoints');
  const totals = {
    main: size(main),
    entrypoints: entries.reduce((bytes, url) => bytes + size(url), 0),
    gzip: entries.reduce((bytes, url) => bytes + gzipSync(fs.readFileSync(file(url)), { level: 9 }).length, 0),
    precache: [...worker].reduce((bytes, url) => bytes + size(url), 0)
  };
  for (const [metric, bytes] of Object.entries(totals)) {
    assert(bytes > 0 && bytes <= budgets[metric], metric + ' ' + bytes + ' B 超出 ' + budgets[metric] + ' B');
  }
  return totals;
}

function checkBundledModules(files) {
  assert(files && files['main.js'], '缺少构建主入口');
  for (const url of Object.values(files)) {
    assert.doesNotMatch(url, /\.cjs(?:$|[?#])/i, 'CommonJS 模块被打包成静态资源地址：' + url);
  }
}

async function checkSvg() {
  const assets = new Map();
  const publicDir = path.join(root, 'public');
  for (const entry of fs.readdirSync(path.join(publicDir, 'symbols/tuyujia'), { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.svg$/i.test(entry.name)) continue;
    const file = path.join(entry.parentPath, entry.name);
    assets.set('/' + path.relative(publicDir, file).split(path.sep).join('/'), { file });
  }
  assert(assets.size, 'public/symbols/tuyujia 没有 SVG');
  const profiles = new Map(JSON.parse(read(path.join(build, 'symbol-profiles.json'))).assets.map(asset => [asset.image, asset]));
  const cached = precachePaths(read(path.join(build, 'service-worker.js')));
  const issues = [];
  for (const [name, { file }] of assets) {
    const bytes = fs.readFileSync(file);
    if (!profiles.get(name)?.senses?.length) issues.push(name + ' 缺少图库登记');
    else if (profiles.get(name).sha256 !== createHash('sha256').update(bytes).digest('hex')) issues.push(name + ' 图库摘要与源码不符');
    if (!cached.has(name)) issues.push(name + ' 缺少预缓存登记');
    const artifact = path.join(build, name.slice(1));
    if (!fs.existsSync(artifact) || !bytes.equals(fs.readFileSync(artifact))) issues.push(name + ' 构建文件缺失或与源码不符');
  }
  for (const [file, record] of Object.entries(ledger.records)) {
    if (record.wave27g?.outcome !== 'original_preferred') continue;
    const url = file.slice('public'.length);
    if (!cached.has(url)) issues.push(url + ' 缺少盲选胜出原图的预缓存登记');
  }
  const libraryCount = assets.size;
  // The presentation-only illustrations are imported by webpack. They
  // need the same visual checks, but must not change a user's gallery.
  const files = JSON.parse(read(path.join(build, 'asset-manifest.json'))).files;
  const guideDir = path.join(root, 'src/components/Board/BoardTour/illustrations');
  const icons = fs.readdirSync(guideDir).filter(name => name.endsWith('.svg'));
  assert(icons.length >= 5, '引导插画不齐');
  for (const icon of icons) {
    const asset = files['static/media/' + icon];
    const file = path.join(guideDir, icon);
    assert(asset && cached.has(asset), icon + ' 缺少构建或预缓存登记');
    assert(fs.readFileSync(path.join(build, asset.slice(1))).equals(fs.readFileSync(file)),
      icon + ' 插画构建内容不一致');
    assets.set(asset, { file });
  }
  const { failures } = await checkAssets(assets, {}, { strictSvg: true });
  issues.push(...failures.map(({ name, error }) => name + ' ' + error));
  assert(!issues.length, issues.join('\n'));
  return libraryCount + ' 枚图库 SVG、' + icons.length + ' 枚引导插画，无文字和浅底红十字，预缓存 100%';
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, ...options });
  if (result.error) throw new Error(command + ' 启动失败：' + result.error.message);
  assert(result.status === 0, command + ' ' + args.join(' ') + ' 退出 ' +
    (result.status ?? result.signal) + '\n' + (result.stdout || '') + (result.stderr || ''));
  return result.stdout;
}

function jest(files, env = {}) {
  const pkg = require.resolve('@craco/craco/package.json');
  const craco = path.resolve(path.dirname(pkg), require(pkg).bin.craco);
  return run(process.execPath, [craco, 'test', '--watchAll=false', '--maxWorkers=2',
    '--runTestsByPath', ...files], { env: { ...process.env, CI: 'true', ...env } });
}

function findTruth(start) {
  for (let dir = start; ; dir = path.dirname(dir)) {
    const file = path.join(dir, truthPath);
    if (fs.existsSync(file)) return file;
    if (dir === path.dirname(dir)) return '';
  }
}

function checkSemantics() {
  const output = jest([
    'src/common/communicationSupport/predeployCoverage.test.js',
    'src/common/communicationSupport/wave20Matching.test.js',
    'src/common/communicationSupport/negationContrastRegression.test.js',
    'src/common/communicationSupport/holdoutRedlineGate.test.js'
  ], { TYJ_PREDEPLOY_TRUTH: findTruth(root) });
  const results = [...output.matchAll(/\[predeploy-coverage\] ([^\r\n]+)/g)].map(match => match[1]);
  assert.equal(results.length, findTruth(root) ? 2 : 1, '语义回放缺少覆盖率结果');
  return results.join('；') + '；用药、否定和保留集红线单测通过';
}

function launchBrowser() {
  const { chromium } = require('@playwright/test');
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  return chromium.launch(executablePath ? { executablePath } :
    !fs.existsSync(chromium.executablePath()) && process.platform === 'win32' ? { channel: 'msedge' } : {});
}

async function withBoard(callback) {
  const { openBoard, mode, button, boardTile } = require('../e2e/helpers/board-navigator.cjs');
  const origin = 'http://predeploy.test';
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ baseURL: origin, locale: 'zh-CN',
      viewport: { width: 320, height: 740 }, hasTouch: true, serviceWorkers: 'block' });
    page.setDefaultTimeout(5000);
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const file = path.resolve(build, '.' + decodeURIComponent(url.pathname));
      if (!file.startsWith(build + path.sep)) return route.abort();
      if (route.request().isNavigationRequest() && url.pathname === '/board/root') {
        return route.fulfill({ path: path.join(build, 'index.html') });
      }
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404 });
      return route.fulfill({ path: file });
    });
    await openBoard(page);
    await mode(page, 'express');
    await callback({ page, button, boardTile });
  } finally {
    await browser.close();
  }
}

async function checkRecovery() {
  assert.match(read(path.join(root, 'src/index.js')), /ReactDOM\.render\(\s*<ErrorBoundary>[\s\S]+<\/ErrorBoundary>\s*,/,
    'ReactDOM 根组件缺少 ErrorBoundary');
  assert.match(read(path.join(build, 'service-worker.js')), /SKIP_WAITING[\s\S]{0,220}\bself\.skipWaiting\(/,
    '构建 SW 缺少显式 SKIP_WAITING 处理');
  jest(['src/Wave23.test.js', 'src/__test__/registerServiceWorker.test.js',
    'src/components/Board/CommunicationSupport/EmergencyCommunicationDialog.component.test.js']);
  const { expect } = require('@playwright/test');
  const commit = JSON.parse(read(path.join(build, 'version.json'))).commit;
  assert.match(commit, /^[a-f0-9]{40,64}$/i, 'version.json 缺少提交号');
  await withBoard(async ({ page, button }) => {
    await page.getByRole('button', { name: /^更多菜单/ }).click();
    await page.locator('[data-testid="drawer-more-settings-link"]').click();
    await expect(page.locator('.SettingsPreview')).toHaveCount(8);
    await expect(page.locator('[data-testid="settings-scanner-toggle"]')).toHaveCount(1);
    await expect(page.getByText('当前版本 ' + commit.slice(0, 7), { exact: true })).toBeVisible({ timeout: 5000 });
    await expect(button(page, '检查更新')).toBeVisible({ timeout: 5000 });
  });
  return '根 ErrorBoundary、全部设置短版本与检查更新、SKIP_WAITING、急救 120 免责';
}

function checkTap() {
  const defaults = read(path.join(root, 'src/components/Board/boardAccessibility.js'));
  const value = Number(/DEFAULT_BOARD_ACCESSIBILITY\s*=\s*Object\.freeze\(\{\s*tapDedupMs:\s*(\d+)\s*,/.exec(defaults)?.[1]);
  assert(value > 0, '默认 tapDedupMs 必须大于 0');
  jest(['src/components/Board/Output/Output.undo.test.js', 'src/components/Board/__tests__/Board.imeExpressLayout.test.js']);
  return '默认 ' + value + ' ms，清空后一步撤回单测通过';
}

async function checkLayout() {
  await withBoard(async ({ page, button, boardTile }) => {
    const { expect } = require('@playwright/test');
    const sos = page.locator('.Board__zoneABar .Board__alarmBtn:visible');
    const size = target => target.evaluate(el => parseFloat(getComputedStyle(el.lastElementChild || el).fontSize));
    const normal = await size(sos);
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    const large = await size(sos);
    assert(large > normal && large >= 16, '200% 大字下 SOS 字号未随根字号增长：' + normal + ' → ' + large);
    await page.locator('#btnBoardMenu').click();
    await page.getByRole('button', { name: /^展开句子工具/ }).click();
    const firstQuickButton = page.locator('.Board__quickTrack .Board__zoneCItem').first();
    await expect(firstQuickButton).toBeVisible();
    const quick = await firstQuickButton.evaluate(chip => {
      const track = chip.parentElement.getBoundingClientRect();
      const card = chip.getBoundingClientRect();
      const visual = chip.querySelector('img, svg').getBoundingClientRect();
      return card.left >= track.left - 1 && card.right <= track.right + 1 &&
        card.top >= track.top - 1 && card.bottom <= track.bottom + 1 &&
        visual.width >= 40 && visual.height >= 40 &&
        visual.left >= card.left && visual.right <= card.right &&
        visual.top >= card.top && visual.bottom <= card.bottom;
    });
    assert(quick, '320px / 200%：首张快捷图卡或配图被裁切');
    await boardTile(page, '我要喝水', false).first().click();
    await button(page, '更多句子操作').click();
    await page.locator('.ExpressImeSheetItem').filter({ hasText: '一起澄清' }).click();
    const head = page.locator('.DualClarification__head:visible');
    await expect(head).toBeVisible({ timeout: 5000 });
    const issues = await head.evaluate(el => {
      const title = el.querySelector('.DualClarification__title > span');
      const bounds = el.getBoundingClientRect();
      const actions = [...el.querySelectorAll('button')].filter(btn => btn.getClientRects().length);
      return [
        ...(!title || title.scrollWidth > title.clientWidth + 1 ? ['一起澄清标题截断'] : []),
        ...(document.documentElement.scrollWidth > innerWidth ? ['页面横向溢出'] : []),
        ...(actions.length < 4 ? ['核心动作少于 4 个'] : []),
        ...actions.flatMap(btn => {
          const b = btn.getBoundingClientRect();
          return b.width < 48 || b.height < 48 || b.left < bounds.left || b.right > bounds.right + 1
            ? [btn.textContent.trim() + ' 热区 ' + b.width + '×' + b.height + ' 或超出头栏'] : [];
        })
      ];
    });
    assert(!issues.length, '320px / 200%：' + issues.join('；'));
  });
  return '320px、200% 大字、首张快捷图卡与配图完整、澄清标题完整、头栏四个热区 ≥48px';
}

function checkSpeech() {
  const policy = read(path.join(root, 'src/providers/SpeechProvider/speechFallbackPolicy.js'));
  const timeout = Number(/\bCLOUD_TTS_TIMEOUT_MS\s*=\s*(\d+)\s*;/.exec(policy)?.[1]);
  assert(timeout > 0 && timeout <= 10000, '云语音超时超过 10 秒或未设置');
  jest(['src/Wave23.test.js', 'src/providers/SpeechProvider/__tests__/tts.fallback.test.js',
    'src/components/Board/__tests__/Board.component.test.js']);
  assert(read(path.join(root, 'src/providers/SpeechProvider/tts.js')).includes(staticSpeechFailure),
    '句栏缺少离线语音失败提示');
  return '修订缓存 MP3 优先、云语音 ' + timeout + ' ms、版本查询 10 秒、无声提示';
}

function isGeneratedArtifact(file, buildDir = build) {
  const normalized = file.replace(/\\/g, '/');
  if (/^(?:build|build-beta|release-gate-output|release-gate-output-beta)\//.test(normalized)) {
    return true;
  }
  const relBuild = path.relative(root, buildDir).replace(/\\/g, '/');
  return Boolean(relBuild && !relBuild.startsWith('..') && normalized.startsWith(relBuild + '/'));
}

function checkSecurity() {
  run('git', ['diff', '--check']);
  run('git', ['diff', '--cached', '--check']);
  run('git', ['diff', '--check', 'HEAD^', 'HEAD']);
  run('gitleaks', ['git', '--redact', '--no-banner', '--log-opts=HEAD^..HEAD', '.']);
  for (const scope of [[], ['--cached']]) {
    const changes = run('git', ['diff', '--binary', '--no-ext-diff', ...scope]);
    if (changes) run('gitleaks', ['stdin', '--redact', '--no-banner'], { input: changes });
  }
  for (const file of run('git', ['ls-files', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean)) {
    if (isGeneratedArtifact(file)) continue;
    run('gitleaks', ['dir', '--redact', '--no-banner', '--', file]);
  }
  return 'git diff --check 与 gitleaks 均退出 0，零命中';
}

async function runChecks(checks, log = console.log) {
  let passed = 0;
  for (const [name, check] of checks) {
    try {
      const detail = await check();
      log('[predeploy] PASS ' + name + ' · ' + detail);
      passed++;
    } catch (error) {
      log('[predeploy] FAIL ' + name + ' · ' + error.message);
    }
  }
  log('[predeploy] ' + passed + '/' + checks.length + ' PASS');
  return passed === checks.length ? 0 : 1;
}

if (require.main === module) {
  runChecks([
    ['① 构建产物干净度', () => {
      checkBundledModules(JSON.parse(read(path.join(build, 'asset-manifest.json'))).files);
      return checkHtml(read(path.join(build, 'index.html')));
    }],
    ['全站视觉资源盘点', () => checkVisualInventory(root)],
    ['② SVG 资产与登记', checkSvg],
    ['③ 语义及用药安全', checkSemantics],
    ['④ 崩溃自救与合规', checkRecovery],
    ['⑤ 防手抖与撤回', checkTap],
    ['⑥ 大字与热区', checkLayout],
    ['⑦ 弱网及离线语音', checkSpeech],
    ['⑧ 安全扫描', checkSecurity],
    ['⑨ AAC 小图、补图台账与同义禁多图', async () => report(await checkAacReadability({ build }))],
    ['⑩ 永久防回归铁门禁（13 条红线）', () => verifyUiRegressionGate(root)],
    ['⑪ Cboard 基座能力白名单与取舍门禁', () => verifyCboardParityGate(root)],
    ['⑫ 首包与离线首装预算', () => JSON.stringify(checkBundleBudget())],
    ['⑬ 存储保活、照片配额与本机清除', () => {
      jest(['storagePersistence', 'photoCompressGuard', 'fullLocalDataWipe', 'bundleBudget']
        .map(name => 'src/common/communicationSupport/' + name + '.test.js')
        .concat('src/components/Settings/Export/Export.helpers.test.js', 'src/idb/arasaac/arasaacdb.test.js'));
      return '6 项定向 Jest 套件通过';
    }]
  ]).then(code => { process.exitCode = code; });
}

module.exports = { checkHtml, precachePaths, checkBundledModules, isGeneratedArtifact, runChecks, checkBundleBudget };
