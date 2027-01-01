const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const { once } = require('node:events');
const path = require('node:path');
const { parseArgs, stripVTControlCharacters } = require('node:util');
const mime = require('mime-types');

const root = path.resolve(__dirname, '..');
const build = path.resolve(root, process.env.BUILD_PATH || 'build');
const host = '127.0.0.1';
const forbiddenHost = 'api.app.tuyujia.com.cn';
const sizes = {
  beta: [[360, 640], [1280, 800]],
  stable: [[360, 640], [390, 844], [768, 1024], [1024, 768], [1280, 800]]
};
const motionNames = ['express', 'generate', 'keyboard', 'receive', 'voice'];
const mandarinClip = /\/audio\/zh-CN\/[^/]+\.mp3$/;
const staticSpeechFailure = '离线语音暂时播不出来，先直接给对方看大字。';
const betaTests = [
  'src/constants.api.test.js',
  'src/providers/SpeechProvider/__tests__/tts.lifecycle.test.js',
  'src/components/Board/CommunicationSupport/WeChatGuidance.test.js',
  'src/components/Board/CommunicationSupport/ProgressiveActionIcon.test.js',
  'src/common/communicationSupport/emergencyCommunication.test.js',
  'src/common/communicationSupport/visualInventoryGate.test.js',
  'src/components/Board/AnimatedTilePlayback.test.js',
  'src/components/Board/CommunicationSupport/EmergencyCommunicationDialog.component.test.js',
  'src/components/Settings/EmergencyCustomSlotSettings.component.test.js',
  'src/components/Settings/Tuyujia/ReleaseChannel.component.test.js'
];

function runCommand(command, args, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, env, stdio: 'inherit' });
    child.once('error', reject);
    child.once('close', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error('命令失败 (' + (code ?? signal) + ')：' + command + ' ' + args.join(' ')));
    });
  });
}

async function serve(request, response) {
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://' + host).pathname);
    const file = path.resolve(build, '.' + pathname);
    assert(file === build || file.startsWith(build + path.sep), '请求超出 build 目录');
    const navigation = request.headers.accept?.includes('text/html');
    const target = file === build || (navigation && !path.extname(file))
      ? path.join(build, 'index.html') : file;
    const data = await fs.promises.readFile(target);
    response.writeHead(200, {
      'Content-Type': mime.lookup(target) || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch (error) {
    response.writeHead(error.code === 'ENOENT' ? 404 : 400).end();
  }
}

async function releasePort(server, port) {
  const closed = new Promise((resolve, reject) =>
    server.close(error => error ? reject(error) : resolve()));
  server.closeAllConnections();
  await closed;
  const probe = http.createServer();
  probe.listen(port, host);
  await once(probe, 'listening');
  await new Promise((resolve, reject) =>
    probe.close(error => error ? reject(error) : resolve()));
  return { port, released: true };
}

function button(context, name) {
  return context.getByRole('button', { name, exact: true });
}

const modeSwitch = page => page.locator('.Board__coreModeSwitch');
const direction = page => page.locator('.Board__directionBtn');
const firstGuide = page => page.locator('.BoardTour[data-step="first"]');

async function checkFirstTap(page, expect) {
  const guide = firstGuide(page);
  await expect(guide).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.Tile--guide .GuideHand')).toBeVisible();
  await expect(button(guide, '再听一遍')).toBeVisible();
  await expect(button(guide, '先不用了')).toBeVisible();
  const audit = await page.evaluate(() => {
    const controls = document.querySelectorAll(
      '.Board__zoneABar button,.BoardTour button,.Tile--guide'
    );
    const stroke = getComputedStyle(document.querySelector('.Tile--guide .TileShape'), '::before');
    return {
      stroke: stroke.borderTopWidth,
      controls: Array.from(controls, element => {
        const rect = element.getBoundingClientRect();
        return {
          width: rect.width, height: rect.height,
          icon: Boolean(element.querySelector('svg,img')),
          font: parseFloat(getComputedStyle(element.querySelector('.Symbol__label') || element.querySelector('span') || element).fontSize)
        };
      })
    };
  });
  assert.equal(audit.stroke, '4px');
  assert.equal(audit.controls.length, 5);
  for (const item of audit.controls) {
    assert(item.width >= 56 && item.height >= 56 && item.icon && item.font >= 22,
      '首开控件尺寸、字号或图形不符合要求 ' + JSON.stringify(item));
  }
}

async function openBoard(page, base, expect) {
  await page.goto(base + '/board/root', { waitUntil: 'domcontentloaded' });
  await expect(direction(page)).toBeVisible();
  await expect(firstGuide(page)).toHaveCount(0);
  await expect(page.locator('.BoardTour')).toHaveCount(0);
}

async function reloadBoard(page, expect) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(direction(page)).toBeVisible();
  await expect(firstGuide(page)).toHaveCount(0);
}

async function checkLayout(page, expect) {
  const overflow = await page.evaluate(() =>
    [document.documentElement, document.body, ...document.querySelectorAll(
      '.Board__communicationSupport, .CommunicationSupportPanel, .MuiDialog-paper'
    )].filter(node => node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 1)
      .map(node => ({ name: node.className || node.tagName, width: node.clientWidth, scroll: node.scrollWidth })));
  assert.deepEqual(overflow, [], '检测到横向溢出');
  await expect(page.locator('.MuiSnackbarContent-root:visible').filter({ hasText: /[A-Za-z]{3,}/ })
    .filter({ hasNotText: /[\u3400-\u9fff]/ })).toHaveCount(0);
  await expect(page.locator('.MuiAlert-filledError:visible, .MuiAlert-standardError:visible, .MuiAlert-outlinedError:visible')
    .filter({ hasText: /语音|朗读|播报|声音|speech|voice|tts/i })).toHaveCount(0);
}

function press(page, locator) {
  return page.viewportSize().width <= 1024 ? locator.tap() : locator.click();
}

async function core(page, base, expect, check, label) {
  await check(label + ' 首次直达表达无常驻引导卡，侧边抽屉轻遮罩露出右侧图板并展示两层设置', async () => {
    await openBoard(page, base, expect);
    await reloadBoard(page, expect);
    await press(page, page.locator('#btnBoardMenu'));
    const drawer = page.getByRole('dialog', { name: '更多功能与设置' });
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('.ExpressImeDrawer__navbarBox')).toHaveCount(0);
    await expect(drawer.getByText('常用设置', { exact: true })).toBeVisible();
    await expect(drawer.locator('a[href^="/settings"]')).toHaveCount(1);
    await expect(drawer.locator('[data-testid="drawer-more-settings-link"]')).toContainText('全部设置（更多设置）');
    await expect(drawer.locator('[data-testid="drawer-advanced-settings-link"]')).toHaveCount(0);
    const drawerGeometry = await drawer.evaluate(node => {
      const panel = node.querySelector('.ExpressImeDrawer');
      const backdrop = node.querySelector('.ExpressImeDrawerBackdrop');
      const panelRect = panel ? panel.getBoundingClientRect() : null;
      const backdropRect = backdrop ? backdrop.getBoundingClientRect() : null;
      return {
        viewportWidth: window.innerWidth,
        panelWidth: panelRect ? panelRect.width : 0,
        panelRatio: panelRect ? panelRect.width / window.innerWidth : 1,
        backdropWidth: backdropRect ? backdropRect.width : 0,
        backdropBg: backdrop ? getComputedStyle(backdrop).backgroundColor : ''
      };
    });
    const maxRatio =
      drawerGeometry.viewportWidth <= 640
        ? 0.82
        : drawerGeometry.viewportWidth < 1024
        ? 0.5
        : 0.4;
    assert(
      drawerGeometry.panelWidth > 0 && drawerGeometry.panelRatio <= maxRatio + 0.005,
      '抽屉宽度占比超标: ' + JSON.stringify(drawerGeometry)
    );
    assert(
      drawerGeometry.backdropWidth >= drawerGeometry.viewportWidth * 0.18,
      '右侧露出图板区域不足: ' + JSON.stringify(drawerGeometry)
    );
    const overflow = await drawer.locator('.ExpressImeDrawerRow').evaluateAll(rows =>
      rows.filter(row => row.scrollHeight > row.clientHeight + 1 || row.scrollWidth > row.clientWidth + 1)
        .map(row => row.textContent));
    assert.deepEqual(overflow, [], '抽屉文字溢出');
    await press(page, drawer.getByRole('button', { name: /怎么用（三步入门）/ }));
    const guide = page.locator('.BoardTour');
    await expect(guide).toBeVisible();
    await press(page, button(guide, '跳过这一步'));
    await expect(guide).toHaveAttribute('data-step', 'demo');
    await press(page, button(guide, '先不用了'));
    await expect(guide).toHaveCount(0);
    return {
      directToCards: true,
      triggeredGuideClosed: true,
      settingsLinks: 1,
      drawerRatio: Number(drawerGeometry.panelRatio.toFixed(3))
    };
  });
  await check(label + ' 初始布局', () => checkLayout(page, expect));
  await check(label + ' 单行三合一顶栏与下滑微缩', async () => {
    await expect(page.locator('.Board__zoneA')).toHaveCount(0);
    await expect(page.locator('.Board__expandTopCue')).toHaveCount(0);
    const header = page.locator('header.Board__zoneABar');
    const metrics = await header.evaluate(node => {
      const box = node.getBoundingClientRect();
      const items = ['#btnBoardMenu', '#boardCoreModeSwitch', '.Board__alarmBtn']
        .map(sel => node.querySelector(sel)?.getBoundingClientRect());
      return {
        height: box.height,
        top: box.top,
        overflow: node.scrollWidth - node.clientWidth,
        items: items.map(r => r && { left: r.left, right: r.right, top: r.top, bottom: r.bottom, height: r.height, centerY: (r.top + r.bottom) / 2 })
      };
    });
    assert(metrics.overflow <= 1, '顶栏出现横向溢出: ' + JSON.stringify(metrics));
    assert(metrics.items.every(Boolean), '顶栏缺少三合一控件');
    const [menuRect, switchRect, sosRect] = metrics.items;
    assert(menuRect.right <= switchRect.left + 1 && switchRect.right <= sosRect.left + 1, '顶栏三控件出现重叠或换行: ' + JSON.stringify(metrics.items));
    assert(Math.abs(menuRect.centerY - switchRect.centerY) <= 4 && Math.abs(switchRect.centerY - sosRect.centerY) <= 4, '顶栏三控件未在同一水平行: ' + JSON.stringify(metrics.items));
    const grid = page.locator('.Board__tiles');
    const canScroll = await grid.evaluate(node => node.scrollHeight > node.clientHeight + 60);
    if (canScroll) {
      await grid.evaluate(node => { node.scrollTop = Math.min(90, node.scrollHeight - node.clientHeight); node.dispatchEvent(new Event('scroll')); });
      await expect(page.locator('.Board')).toHaveClass(/Board--auxiliaryCollapsed/);
      await expect.poll(() => header.evaluate(node => {
        const h = node.getBoundingClientRect().height;
        return h >= 44 && h <= 48;
      })).toBe(true);
      const shrunk = await header.evaluate(node => {
        const box = node.getBoundingClientRect();
        const items = ['#btnBoardMenu', '#boardCoreModeSwitch', '.Board__alarmBtn'].map(sel => {
          const el = node.querySelector(sel);
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return Boolean(hit && (hit === el || el.contains(hit)));
        });
        return { height: box.height, top: box.top, overflow: node.scrollWidth - node.clientWidth, hittable: items };
      });
      assert(shrunk.height >= 44 && shrunk.height <= 48, '微缩高度异常: ' + shrunk.height);
      assert(shrunk.overflow <= 1, '微缩后顶栏横向溢出');
      assert.deepEqual(shrunk.hittable, [true, true, true], '微缩后顶栏控件被遮挡');
      await grid.evaluate(node => { node.scrollTop = 0; node.dispatchEvent(new Event('scroll')); });
      await expect(page.locator('.Board')).not.toHaveClass(/Board--auxiliaryCollapsed/);
      await expect.poll(() => header.evaluate(node => Math.round(node.getBoundingClientRect().height))).toBe(Math.round(metrics.height));
    }
    return { expandedHeight: metrics.height, canScroll };
  });
  await check(label + ' 刷新保留家属接收模式并可切回表达', async () => {
    await expect(page.locator('.Board--expressMode')).toBeVisible();
    await press(page, direction(page));
    await expect(page.locator('.Board--receiveMode')).toBeVisible();
    await reloadBoard(page, expect);
    await expect(page.locator('.Board--receiveMode')).toBeVisible();
    await press(page, direction(page));
    await expect(page.locator('.Board--expressMode')).toBeVisible();
    await checkLayout(page, expect);
  });
  await check(label + ' 对 TA 说的话生成图卡与新交互', async () => {
    await press(page, direction(page));
    await expect(page.locator('.Board--receiveMode')).toBeVisible();
    await expect(page.locator('label[for="receiver-input"]')).toHaveText('对 TA 说的话');
    for (const removed of ['家属原话', '更多输入工具', '收起输入工具', '重新输入']) {
      await expect(page.getByText(removed, { exact: true })).toHaveCount(0);
    }
    await expect(page.locator('.CommunicationSupportPanel__examples')).toHaveCount(0);
    const emptyAnim = page.locator('.tyj-rx-empty-anim');
    await expect(emptyAnim).toBeVisible();
    await expect(emptyAnim.locator('svg text')).toHaveCount(0);
    const ocr = page.locator('[data-testid="receiver-ocr-camera"]');
    await expect(ocr).toHaveCount(0);
    await expect(button(page, '图片识字')).toHaveCount(0);
    const langPill = page.locator('[data-testid="receiver-lang-pill"]');
    await expect(langPill).toBeVisible();
    await expect(langPill).toContainText('普通话');
    await press(page, langPill);
    const langMenu = page.locator('#receiver-lang-menu');
    await expect(langMenu).toBeVisible();
    await press(page, langMenu.getByRole('option', { name: /粤语优先/ }));
    await expect(langPill).toContainText('粤语');
    await press(page, langPill);
    await press(page, langMenu.getByRole('option', { name: /普通话优先/ }));
    await expect(langPill).toContainText('普通话');
    const input = page.locator('#receiver-input');
    await expect(input).toBeVisible();
    await input.fill('想喝水');
    await expect(input).toHaveValue('想喝水');
    const clearBtn = button(page, '清空输入');
    await expect(clearBtn).toBeVisible();
    await press(page, button(page, '生成图片序列'));
    const results = page.locator('.CommunicationSupportPanel__results');
    await expect(results).toBeVisible();
    await expect(results.locator('.ReceiverCards img').first()).toBeVisible();
    await expect(results.locator('details').first()).not.toHaveAttribute('open', '');
    await expect(results).not.toContainText('图片匹配：');
    await expect(results).not.toContainText('预览图片：');
    await expect(results.getByText('全屏给 TA 看', {exact:true})).toBeVisible();
    await expect.poll(() => results.locator('img').evaluateAll(images =>
      images.some(image => image.complete && image.naturalWidth > 0))).toBe(true);
    await checkLayout(page, expect);
    await press(page, clearBtn);
    await expect(input).toHaveValue('');
    await expect(emptyAnim).toBeVisible();
  });
  await check(label + ' 紧急求助弹窗与返回', async () => {
    await press(page, button(page, '紧急求助'));
    const dialog = page.getByRole('dialog', { name: '紧急求助' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS('opacity', '1');
    await expect(dialog).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    // Grid coordinates must be sampled after the containing dialog stops translating.
    await expect.poll(() => dialog.evaluate(element => {
      const surface = element.closest('.MuiDialog-container');
      if (!surface || getComputedStyle(surface).opacity !== '1') return false;
      const transform = getComputedStyle(surface).transform;
      return transform === 'none' || new DOMMatrixReadOnly(transform).isIdentity;
    })).toBe(true);
    const cards = dialog.locator('button[data-emergency-phrase]');
    await expect(cards).toHaveCount(9);
    await expect(cards.first()).toHaveAttribute('data-emergency-phrase', 'breath');
    await expect(dialog.locator('[data-emergency-phrase="water"]')).toHaveCount(0);
    await expect(dialog.locator('[data-emergency-phrase="toilet"]')).toHaveCount(0);
    await expect(dialog.locator('[data-emergency-phrase="quiet"]')).toHaveCount(0);
    await expect(dialog.locator('[data-emergency-phrase="custom"]')).toHaveCount(1);
    const orderedIds = () => cards.evaluateAll(nodes => nodes.map(node => node.dataset.emergencyPhrase));
    const initialOrder = await orderedIds();
    const grid = dialog.locator('.CommunicationSupportPanel__emergencyGrid');
    const initialTop = (await grid.boundingBox()).y;
    const help = dialog.locator('[data-emergency-phrase="help"]');
    await press(page, help);
    await expect(help).toHaveAttribute('aria-pressed', 'true');
    const repeat = dialog.locator('button.CommunicationSupportPanel__emergencyDisplay');
    await expect(repeat).toBeEnabled();
    await press(page, repeat);
    assert.deepEqual(await orderedIds(), initialOrder, '选择紧急求助后九格顺序发生变化');
    assert.equal((await grid.boundingBox()).y, initialTop, '选择紧急求助后九格垂直跳位');
    const banner = dialog.locator('.CommunicationSupportPanel__emergencyDisplay');
    await expect(banner).toHaveText('帮帮我');
    await expect(banner.locator('img, svg')).toHaveCount(0);
    const back = button(dialog, '返回沟通');
    const box = await back.boundingBox();
    const paper = await dialog.boundingBox();
    assert(box && paper && box.x >= paper.x && box.x - paper.x <= 32 &&
      box.y >= paper.y && box.y - paper.y <= 32 && box.width >= 44 && box.height >= 44,
    '左上角返回按钮的位置或触控面积不符');
    await press(page, back);
    await expect(dialog).toBeHidden();
  });
}

async function probeBrowser(base, channel, check, report) {
  const { chromium, expect: playwrightExpect } = require('@playwright/test');
  const expect = playwrightExpect.configure({ timeout: 5500 });
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const options = executablePath ? { executablePath } :
    fs.existsSync(chromium.executablePath()) ? { channel: 'chromium' } :
      process.platform === 'win32' ? { channel: 'msedge' } : {};
  const browser = await chromium.launch(options);
  report.browser = { engine: 'chromium', channel: options.channel || (executablePath ? 'custom' : 'bundled'), version: browser.version() };
  const forbidden = [];
  try {
    async function withPage(width, height, options, callback) {
      const context = await browser.newContext({
        locale: 'zh-CN',
        viewport: { width, height },
        hasTouch: width <= 1024,
        serviceWorkers: 'block',
        ...options
      });
      const errors = [];
      const requests = [];
      try {
        // Observe attempts before blocking them. Keep this local gate free of external writes.
        context.on('request', request => {
          const url = new URL(request.url());
          requests.push(url.pathname);
          if (url.hostname === forbiddenHost) forbidden.push(request.method());
        });
        await context.route(/^https?:\/\//, route =>
          new URL(route.request().url()).origin === base ? route.continue() : route.abort());
        const page = await context.newPage();
        page.setDefaultTimeout(5500);
        page.on('pageerror', error => errors.push(error.message));
        await callback(page, errors, requests);
      } finally {
        await context.close();
      }
    }

    for (const [width, height] of sizes[channel]) {
      const label = width + '×' + height;
      await withPage(width, height, {}, async (page, errors) => {
        await core(page, base, expect, check, label);
        await check(label + ' 无 pageerror', () => assert.deepEqual(errors, []));
      });
    }

    await check('冷装断网后首页、首次接收和应急图音', async () => {
      await withPage(360, 640, { serviceWorkers: 'allow' }, async (page, errors, requests) => {
        await openBoard(page, base, expect);
        await page.waitForFunction(() => navigator.serviceWorker?.controller, undefined, { timeout: 30000 });
        assert(!requests.some(url => /\/(?:receiver-linguistics|analytics)\.[^/]+\.chunk\.js$/.test(url)),
          '首屏提前执行了分词或图表包');
        await page.context().setOffline(true);
        await openBoard(page, base, expect);
        await expect(page.locator('button.Tile:visible').first()).toBeVisible();
        await press(page, button(page, '紧急求助'));
        const dialog = page.getByRole('dialog', { name: '紧急求助' });
        await expect(dialog.locator('button[data-emergency-phrase]')).toHaveCount(9);
        const image = dialog.locator('[data-emergency-phrase="help"] img');
        await expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
        await expect.poll(() => page.evaluate(async () => {
          const manifest = await (await fetch('/audio/zh-CN/manifest.json')).json();
          return Promise.all(manifest.emergency.map(async text => {
            const clip = await fetch('/audio/zh-CN/' + manifest.entries[text]);
            return clip.ok && (await clip.arrayBuffer()).byteLength > 0;
          })).then(results => results.every(Boolean));
        })).toBe(true);
        await openBoard(page, base, expect);
        await press(page, direction(page));
        await expect(page.locator('.Board--receiveMode')).toBeVisible();
        await page.locator('#receiver-input').fill('我不想喝水');
        const [dictionary] = await Promise.all([
          page.waitForResponse(response =>
            /\/receiver-linguistics\.[^/]+\.chunk\.js$/.test(new URL(response.url()).pathname),
          { timeout: 10000 }),
          press(page, page.locator('.CommunicationSupportPanel__matchButton'))
        ]);
        assert(dictionary.ok() && dictionary.fromServiceWorker(), '首次接收没有从离线包读取词库');
        await expect(page.locator('.CommunicationSupportPanel__results')).toBeVisible();
        assert.deepEqual(errors, []);
      });
    });

    for (const [width, height] of [[360, 640], [768, 1024], [1280, 800]]) {
      await check(width + '×' + height + ' 找图、图板集设置与听数字布局', async () => {
        await withPage(width, height, {}, async page => {
          await openBoard(page, base, expect);
          await press(page, page.locator('#btnBoardMenu'));
          await press(page, page.locator('[data-testid="drawer-picture-finder-btn"]'));
          const finder = page.getByRole('dialog', { name: '找图' });
          await expect(finder.getByRole('textbox', { name: '要找的图卡词' })).toBeVisible();
          await expect(finder.locator('[data-testid="cue-step-location"] svg')).toBeVisible();
          const picture = finder.locator('.CueGuidedFinder__cluePicture').first();
          await expect(picture).toBeVisible();
          await expect.poll(() => picture.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
          await press(page, button(finder, '关闭并回原板'));

          await page.goto(base + '/settings', { waitUntil: 'domcontentloaded' });
          await press(page, page.locator('[data-testid="settings-manage-boards-btn"]'));
          await expect(page.locator('.FullScreenDialog__title')).toHaveText('管理我的多图板集');
          await expect(page.locator('.CommunicatorDialog--embedded')).toBeVisible();
          await expect(page.getByRole('dialog')).toHaveCount(1);
          await press(page, page.locator('#back-button'));
          await expect(page.locator('[data-testid="settings-manage-boards-btn"]')).toBeVisible();

          await page.goto(base + '/listen-numbers', { waitUntil: 'domcontentloaded' });
          const numbers = page.locator('.listen-numbers-page');
          await expect(numbers.locator('.listen-numbers-action-btn').first()).toBeVisible();
          const layout = await numbers.evaluate(root => {
            const questions = root.querySelector('.listen-numbers-questions').getBoundingClientRect();
            const actions = root.querySelector('.listen-numbers-footer').getBoundingClientRect();
            return { distance: actions.top - questions.bottom, overflow: root.scrollWidth > root.clientWidth };
          });
          assert(!layout.overflow && layout.distance >= 0 && layout.distance < 260,
            JSON.stringify(layout));
        });
      });
    }

    await check('5 个动图返回 HTTP 200 和 SVG', async () => {
      await withPage(360, 640, {}, async page => {
        for (const name of motionNames) {
          const response = await page.request.get(base + '/action-motion/' + name + '.svg', { timeout: 5500 });
          assert.equal(response.status(), 200, name);
          assert.match(response.headers()['content-type'], /^image\/svg\+xml/, name);
          assert.match(await response.text(), /<svg\b/i, name);
        }
      });
    });

    await check('设置页家庭照护可配置紧急求助第 9 格并持久化生效', async () => {
      await withPage(360, 640, {}, async (page, errors) => {
        await openBoard(page, base, expect);
        await page.goto(base + '/settings', { waitUntil: 'domcontentloaded' });
        const tour = page.locator('[data-test-id="button-skip"]:visible');
        if (await tour.isVisible()) await tour.tap();
        const slotSection = page.locator('[data-testid="emergency-custom-slot-settings"]');
        await expect(slotSection).toBeVisible();
        const modeSelect = slotSection.locator('.Settings__emergencySlotSelect');
        await modeSelect.click();
        await page.getByRole('option', { name: /医院预设/ }).click();
        await expect(slotSection).toContainText('请叫护士，帮我吸痰');
        await page.goto(base + '/board/root', { waitUntil: 'domcontentloaded' });
        await press(page, button(page, '紧急求助'));
        const dialog = page.getByRole('dialog', { name: '紧急求助' });
        await expect(dialog.locator('button[data-emergency-phrase]')).toHaveCount(9);
        const customBtn = dialog.locator('button[data-emergency-phrase="custom"]');
        await expect(customBtn).toContainText('叫护士吸痰');
        await expect(customBtn).toHaveAttribute('aria-label', '显示并朗读紧急短句：请叫护士，帮我吸痰');
        await press(page, button(dialog, '返回沟通'));
        assert.deepEqual(errors, []);
      });
    });

    await check('设置页开启 OCR 后内嵌相机可用', async () => {
      await withPage(360, 640, {}, async (page, errors) => {
        await openBoard(page, base, expect);
        await direction(page).tap();
        await expect(page.locator('[data-testid="receiver-ocr-camera"]')).toHaveCount(0);
        await page.goto(base + '/settings', { waitUntil: 'domcontentloaded' });
        const tour = page.locator('[data-test-id="button-skip"]:visible');
        if (await tour.isVisible()) await tour.tap();
        const section = page.locator('[data-testid="receiver-settings-section"]');
        await expect(section).toBeVisible();
        const ocrSwitch = section.getByLabel('图片识字（OCR）');
        await expect(ocrSwitch).not.toBeChecked();
        await ocrSwitch.check();
        await expect(ocrSwitch).toBeChecked();
        await page.goto(base + '/board/root', { waitUntil: 'domcontentloaded' });
        await expect(page.locator('.Board--receiveMode')).toBeVisible();
        const camera = page.locator('[data-testid="receiver-ocr-camera"]');
        await expect(camera).toBeVisible();
        await camera.tap();
        const ocrDialog = page.getByRole('dialog').filter({ hasText: '从图片提取文字' });
        const loginNotice = page.getByRole('status').filter({ hasText: '登录后可使用图片识字' });
        await expect(ocrDialog.or(loginNotice).first()).toBeVisible();
        assert.deepEqual(errors, []);
      });
    });

    await check('语音主按钮三态切换（idle/listening/converting）', async () => {
      await withPage(360, 640, {}, async (page, errors) => {
        await page.route('**/sensevoice-adapter.js', route => route.abort());
        await page.addInitScript(() => {
          class FakeRecognition {
            constructor() {
              this.lang = 'zh-CN';
              this.interimResults = true;
              this.continuous = false;
              window.__gateRecognition = this;
            }
            start() {
              this.onstart?.();
            }
            stop() {
              this.onend?.();
            }
            abort() {
              this.onend?.();
            }
          }
          Object.defineProperty(window, 'SpeechRecognition', { value: FakeRecognition, configurable: false });
          Object.defineProperty(window, 'webkitSpeechRecognition', { value: FakeRecognition, configurable: false });
        });
        await openBoard(page, base, expect);
        await direction(page).tap();
        const hero = page.locator('button.CommunicationSupportPanel__voiceButton--hero');
        await expect(hero).toBeVisible();
        await expect(hero).toHaveAttribute('data-state', 'idle');
        await expect(hero).toContainText('按一下对着说');
        await hero.tap();
        await expect(hero).toHaveAttribute('data-state', 'listening');
        await expect(hero).toContainText('正在听… 点此结束');
        await page.evaluate(() => {
          const r = window.__gateRecognition;
          const result = [{ transcript: '想喝水', confidence: 0.98 }];
          result.isFinal = true;
          r.onresult?.({ resultIndex: 0, results: [result] });
          r.onend?.();
        });
        const results = page.locator('.CommunicationSupportPanel__results');
        await expect(results).toBeVisible();
        await expect(hero).toHaveAttribute('data-state', 'idle');
        assert.deepEqual(errors, []);
      });
    });

    await check('微信 UA 引导条与关闭记忆', async () => {
      await withPage(360, 640, { userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile MicroMessenger/8.0.50' }, async page => {
        await openBoard(page, base, expect);
        await direction(page).tap();
        const banner = page.locator('.WeChatGuidance__banner');
        await expect(banner).toContainText('在浏览器打开');
        await button(banner, '关闭微信提示').tap();
        await expect(banner).toHaveCount(0);
        await reloadBoard(page, expect);
        await expect(banner).toHaveCount(0);
      });
    });

    await check('浏览器本地语音成功回调并清除失败横幅', async () => {
      await withPage(360, 640, {}, async (page, errors) => {
        await page.addInitScript(() => {
          const engine = new EventTarget();
          const voice = { voiceURI: 'gate-local-zh', name: 'Gate Chinese',
            lang: 'zh-CN', localService: true, default: true };
          window.gateSpeechCompletions = 0;
          engine.getVoices = () => [voice];
          engine.cancel = () => {};
          engine.speak = utterance => setTimeout(() => {
            utterance.onstart?.();
            if (window.gateSpeechFails) {
              utterance.onerror({ error: 'audio-busy' });
            } else {
              window.gateSpeechCompletions++;
              utterance.onend();
            }
          }, 0);
          Object.defineProperty(window, 'speechSynthesis', { value: engine, configurable: true });
          window.SpeechSynthesisUtterance = function(text) { this.text = text; };
        });
        await openBoard(page, base, expect);
        await button(page, '紧急求助').tap();
        const dialog = page.getByRole('dialog', { name: '紧急求助' });
        const speak = dialog.getByRole('button', { name: /^显示并朗读紧急短句/ }).first();
        const banner = page.locator('.Board__speechNotice');
        await speak.tap();
        await expect.poll(() => page.evaluate(() => window.gateSpeechCompletions)).toBe(1);
        await expect(banner).toHaveCount(0);
        await page.route(mandarinClip, route => route.fulfill({ status: 404 }));
        await page.evaluate(() => { window.gateSpeechFails = true; });
        await speak.tap();
        await expect(banner).toContainText(staticSpeechFailure);
        await expect(dialog.getByRole('status').filter({ hasText: staticSpeechFailure })).toBeVisible();
        await page.evaluate(() => { window.gateSpeechFails = false; });
        await speak.tap();
        await expect.poll(() => page.evaluate(() => window.gateSpeechCompletions)).toBe(2);
        await expect(banner).toHaveCount(0);
        assert.deepEqual(errors, []);
      });
      return { speechBackend: 'browser Web Speech API fixture', successfulCompletions: 2 };
    });

    await check('无语音合成时离线朗读、急救与句栏失败提示可见，访客零云朗读请求', async () => {
      await withPage(360, 640, {}, async (page, errors, requests) => {
        await page.addInitScript(() => {
          Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
          window.gateStaticCompletions = 0;
          const start = AudioBufferSourceNode.prototype.start;
          AudioBufferSourceNode.prototype.start = function (...args) {
            if (this.buffer?.duration > 0.05) {
              this.addEventListener('ended', () => { window.gateStaticCompletions++; }, { once: true });
            }
            return start.apply(this, args);
          };
        });
        try {
          await openBoard(page, base, expect);
          assert.equal(await page.evaluate(() => window.speechSynthesis === undefined), true);
          const banner = page.locator('.Board__speechNotice');
          await expect(banner).toHaveCount(0);
          await button(page, '紧急求助').tap();
          const dialog = page.getByRole('dialog', { name: '紧急求助' });
          const speak = button(dialog, '显示并朗读紧急短句：帮帮我');
          const clipResponse = page.waitForResponse(response =>
            mandarinClip.test(new URL(response.url()).pathname) && response.ok());
          await Promise.all([clipResponse, speak.tap()]);
          await expect.poll(() => page.evaluate(() => window.gateStaticCompletions)).toBe(1);
          await expect(banner).toHaveCount(0);
          const largeText = dialog.locator('.CommunicationSupportPanel__emergencyDisplay').filter({ hasText: /^帮帮我$/ });
          await expect(dialog.getByRole('status')).toHaveCount(1);
          await expect(dialog.getByRole('status')).not.toContainText('帮帮我');
          await expect(largeText).toBeVisible();
          await expect(speak).toHaveAttribute('aria-pressed', 'true');
          await expect(dialog.locator('button[data-emergency-phrase]')).toHaveCount(9);
          await page.route(mandarinClip, route => route.fulfill({ status: 404 }));
          const secondPhrase = button(dialog, '显示并朗读紧急短句：我很痛');
          await secondPhrase.tap();
          const secondLargeText = dialog.locator('.CommunicationSupportPanel__emergencyDisplay').filter({ hasText: /^我很痛$/ });
          await expect(secondLargeText).toBeVisible();
          await expect(speak).toHaveAttribute('aria-pressed', 'false');
          await expect(secondPhrase).toHaveAttribute('aria-pressed', 'true');
          await expect(dialog.locator('button[data-emergency-phrase]')).toHaveCount(9);
          await expect(dialog.getByText(staticSpeechFailure)).toBeVisible();
          const stop = button(dialog, '停止播报');
          await expect(stop).toBeEnabled();
          await stop.tap();
          await expect(dialog.getByText('已立即停止播报，急救大字保持显示')).toBeVisible();
          await expect(secondLargeText).toBeVisible();
          await button(dialog, '返回沟通').tap();

          const { boardTile } = require('../e2e/helpers/board-navigator.cjs');
          await expect(page.locator('.Board--expressMode')).toBeVisible();
          await boardTile(page, '是', false).tap();
          await button(page.locator('.Board__output'), '播报当前句').tap();
          await expect(banner).toContainText(staticSpeechFailure);
          await checkLayout(page, expect);
          assert.deepEqual(requests.filter(url => /\/gpt\/communication\/(?:health|speech)(?:\/|$)/.test(url)), []);
        } finally {
          assert.deepEqual(errors, [], '无 speechSynthesis 场景发生 pageerror');
        }
      });
    });

    for (const scenario of [
      { name: '2G', effectiveType: '2g' },
      { name: '省流量', saveData: true },
      { name: '减动效', reducedMotion: true }
    ]) {
      await check(scenario.name + ' 保留静态图标', async () => {
        const { effectiveType = '4g', saveData = false, reducedMotion = false } = scenario;
        await withPage(360, 640, { reducedMotion: reducedMotion ? 'reduce' : 'no-preference' }, async (page, _errors, requests) => {
          await page.addInitScript(connection =>
            Object.defineProperty(navigator, 'connection', { value: connection, configurable: true }),
          { effectiveType, saveData });
          await openBoard(page, base, expect);
          await expect(direction(page).locator('svg').first()).toBeVisible();
          await page.locator('#btnBoardMenu').tap();
          await page.getByRole('button', { name: /^展开句子工具/ }).tap();
          const segments = modeSwitch(page).locator('.ExpressImeSwitch__seg');
          await expect(segments).toHaveCount(2);
          for (const segment of await segments.all()) {
            await expect(segment.locator('svg:visible').first()).toBeVisible();
          }
          // Let queued idle callbacks run before asserting no animated resource was requested.
          await page.evaluate(() => new Promise(resolve => requestIdleCallback(() =>
            requestIdleCallback(resolve, { timeout: 500 }), { timeout: 500 })));
          await expect(segments.locator('img, video')).toHaveCount(0);
          assert.deepEqual(requests.filter(url => url.startsWith('/action-motion/')), []);
        });
      });
    }
  } finally {
    try {
      await browser.close();
    } finally {
      await check('禁用域名零请求', () => {
        assert.equal(forbidden.length, 0, forbiddenHost + ' 收到 ' + forbidden.length + ' 次请求尝试');
        return { host: forbiddenHost, attempts: forbidden.length };
      });
    }
  }
}

function scanBuild() {
  const index = fs.readFileSync(path.join(build, 'index.html'), 'utf8');
  assert.doesNotMatch(index, /googletagmanager\.com|gtag\.js/i);
  const resources = [...index.matchAll(/\b(?:src|href|srcset|poster|data|action)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)]
    .map(match => match[1] ?? match[2] ?? match[3])
    .filter(value => /(?:^|[\s,])http:\/\//i.test(value));
  resources.push(...Array.from(index.matchAll(/\burl\(\s*['"]?(http:\/\/[^)'"\s]+)/gi), match => match[1]));
  assert.deepEqual(resources, [], '入口 HTML 包含明文 HTTP 资源');
  assert.match(index, /<script\b[^>]*\bsrc=/i, '入口 HTML 缺少脚本');
  const code = fs.readdirSync(build, { recursive: true }).filter(file => /\.(?:[cm]?js|html)$/i.test(file));
  const matches = code.filter(file => fs.readFileSync(path.join(build, file), 'utf8')
    .replace(/\\u002e|\\x2e/gi, '.')
    .replace(/["']\s*\+\s*["']/g, '')
    .toLowerCase().includes(forbiddenHost));
  assert.deepEqual(matches, [], '构建代码含线上 API 域名');
  return { filesScanned: code.length };
}

async function main() {
  const { values } = parseArgs({ options: {
    channel: { type: 'string', default: 'beta' },
    'skip-build': { type: 'boolean' },
    'no-screenshots': { type: 'boolean' },
    'skip-e2e': { type: 'boolean' },
    'full-local-e2e': { type: 'boolean' },
    'output-dir': { type: 'string', default: 'release-gate-output' }
  } });
  const { channel } = values;
  assert(Object.hasOwn(sizes, channel), '--channel 必须为 beta 或 stable');
  const fullLocal = Boolean(values['full-local-e2e']);
  assert(!fullLocal || (channel === 'stable' && !values['skip-e2e']),
    '--full-local-e2e 仅用于 stable，不能同时跳过 E2E');
  const out = path.resolve(values['output-dir']);
  const report = {
    channel, startedAt: new Date().toISOString(), skipBuild: Boolean(values['skip-build']),
    checks: [], manualPending: ['真机核验', '线上冒烟', '计时回滚及旧版快照']
  };
  const check = async (name, fn) => {
    const start = Date.now();
    console.log('[release-gate] 开始 ' + name);
    let result;
    try {
      result = { status: 'PASS', details: await fn() };
    } catch (error) {
      result = { status: 'FAIL', error: error.message };
    }
    report.checks.push({ name, ...result, durationMs: Date.now() - start });
    console.log('[release-gate] ' + result.status + ' ' + name + (result.error ? '\n' + result.error : ''));
    return result.status === 'PASS';
  };
  const heartbeat = setInterval(() => console.log('[release-gate] 检查进行中'), 15000);
  try {
    if (channel === 'beta') {
      await check('图标透明背景', () => runCommand(process.execPath, ['scripts/check-symbol-transparency.cjs']));
    }
    await check('应用单测（' + (channel === 'beta' ? '定向' : '全量') + '）', async () => {
      const cracoPackage = require.resolve('@craco/craco/package.json');
      const craco = path.resolve(path.dirname(cracoPackage), require(cracoPackage).bin.craco);
      await runCommand(process.execPath, [craco, 'test', '--watchAll=false', '--maxWorkers=2',
        ...(channel === 'beta' ? ['--runTestsByPath', ...betaTests] : [])], { ...process.env, CI: 'true' });
    });
    await check('全图库完整性', () => runCommand(process.execPath, ['--test', 'scripts/symbol-profiles.test.cjs']));
    await check('发布包与旧 SW 缓存回退测试', () => runCommand(process.execPath, ['--test', 'scripts/build-release.test.cjs', 'scripts/verify-predeploy.test.cjs']));
    const usableBuild = values['skip-build'] || await check('生产构建', () => {
      const env = { ...process.env, REACT_APP_RELEASE_CHANNEL: channel, BUILD_PATH: build };
      return process.platform === 'win32'
        ? runCommand(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'npm run build'], env)
        : runCommand('npm', ['run', 'build'], env);
    });
    if (usableBuild) {
      await check('生产静态扫描', async () => {
        await runCommand(process.execPath, ['scripts/verify-predeploy.cjs'],
          { ...process.env, BUILD_PATH: build });
        return scanBuild();
      });
      await check('Chromium 双视口文字溢出', async () => {
        const { probe } = require('./check-render-overflow.cjs');
        const outputDir = path.join(out, 'render-overflow-' + Date.now());
        const result = await probe({ root, build, outputDir, screenshots: !values['no-screenshots'] });
        assert(result.passed, 'Chromium 溢出检查未通过，详见 ' + path.join(outputDir, 'manifest.json'));
        return { scenes: result.scenes.length, manifest: path.join(outputDir, 'manifest.json') };
      });
      await check('发布产物身份', () => {
        report.artifact = JSON.parse(fs.readFileSync(path.join(build, 'version.json'), 'utf8'));
        assert.match(report.artifact.commit, /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i);
        const entry = JSON.parse(fs.readFileSync(path.join(build, 'asset-manifest.json'), 'utf8')).files['main.js'];
        const entryFile = path.resolve(build, '.' + new URL(entry, 'http://' + host).pathname);
        assert(entryFile.startsWith(build + path.sep));
        assert(fs.readFileSync(path.join(build, 'index.html'), 'utf8').includes(entry), '入口 HTML 和 asset-manifest 的主脚本不一致');
        report.artifact.entry = entry;
        report.artifact.entrySha256 = createHash('sha256').update(fs.readFileSync(entryFile)).digest('hex');
        assert.equal(report.artifact.channel, channel, '构建通道与门控通道不符');
        return report.artifact;
      });
      const server = http.createServer(serve);
      const listening = await check('启动环回静态预览', async () => {
        server.listen(0, host);
        await once(server, 'listening');
        return { port: server.address().port };
      });
      if (listening) {
        const port = server.address().port;
        try {
          await check('Playwright 执行环境', () => probeBrowser('http://' + host + ':' + port, channel, check, report));
        } finally {
          await check('停止预览并重新绑定端口', () => releasePort(server, port));
        }
      }
      if (channel === 'stable') {
        const name = fullLocal ? '双向沟通 E2E（全量本地串行）' : '双向沟通 E2E（轨 1）';
        if (values['skip-e2e']) report.checks.push({ name, status: 'SKIP', details: '--skip-e2e' });
        else {
          const e2eOut = path.join(out, 'bidirectional-e2e');
          await check(name, async () => {
            try {
              // The full standalone runner supports an optional remote judge.
              // The local gate never sends the blind packet outside this machine.
              const env = { ...process.env };
              delete env.E2E_JUDGE_URL;
              delete env.E2E_JUDGE_TOKEN;
              await runCommand(process.execPath, [
                'e2e/run-e2e.cjs', '--mode', fullLocal ? 'full' : 'core',
                ...(fullLocal ? ['--workers', '1'] : []),
                '--build-dir', build, '--output-dir', e2eOut
              ], env);
            } catch (error) {
              throw new Error(error.message + '\nE2E 报告：' + e2eOut, { cause: error });
            }
            return { outputDir: e2eOut };
          });
        }
      }
    }
  } finally {
    clearInterval(heartbeat);
  }
  report.finishedAt = new Date().toISOString();
  report.verdict = report.checks.some(item => item.status === 'FAIL') ? 'NO-GO' : 'GO';
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'release-gate-report.json'), JSON.stringify(report, null, 2) + '\n');
  const summary = stripVTControlCharacters([
    '# 图语家 ' + channel + ' 本地自动门控',
    '', '**' + report.verdict + '**',
    '', '构建通道 **' + (report.artifact?.channel || '未知') + '**',
    '', values['skip-build'] ? '检查现有 build/。' : '本次执行生产构建。',
    '', ...report.checks.map(item => '- ' + item.status + ' ' + item.name +
      (item.error ? '\n\n  ' + item.error.trim().replace(/\n/g, '\n  ') + '\n' : '')),
    '', '发布前另行核对 ' + report.manualPending.join('、') + '。', ''
  ].join('\n'));
  fs.writeFileSync(path.join(out, 'release-gate-summary.md'), summary);
  console.log('[release-gate] ' + report.verdict + ' ' + out);
  process.exitCode = report.verdict === 'GO' ? 0 : 1;
}

main().catch(error => {
  console.error('[release-gate] NO-GO', error.message);
  process.exitCode = 1;
});
