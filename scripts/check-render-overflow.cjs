'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const { once } = require('node:events');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { createRequire } = require('node:module');
const { parseArgs } = require('node:util');
const { INTERNAL_COPY, OVERSEAS } = require('./parity-hardening-rules.cjs');

const SCENES = ['express', 'drawer', 'finder', 'guide', 'help', 'numbers', 'print', 'settings', 'advanced', 'receiver-empty', 'receiver', 'emergency', 'draft-confirm', 'draft-save-error'];
const SIZES = [[390, 844], [1440, 900]];
const MAX_CAPTURE_PIXELS = 12000;
const CONTROLS = [
  '.Help h2', '.Help p', 'button', '[role="button"]', 'a[href]', '[role="menuitem"]', '[role="option"]',
  '.MuiListItem-root', 'label', '.CommunicationSupportPanel__results > *',
  '.CommunicationSupportPanel__emergencyDisplay', 'article', '[class*="__card" i]', '.Tile',
  '[class~="MuiCard-root"]', '[data-emergency-phrase]', '[data-testid*="card" i]'
].join(',');

function measureOverflow(selector) {
  const tolerance = 2;
  function visible(element) {
    if (!element.getClientRects().length || element.closest('[aria-hidden=true]')) return false;
    const style = getComputedStyle(element);
    return style.visibility === 'visible' && style.display !== 'none' && Number(style.opacity) !== 0;
  }
  function dimensions(element) {
    const { scrollHeight, clientHeight, scrollWidth, clientWidth } = element;
    return { scrollHeight, clientHeight, scrollWidth, clientWidth };
  }
  const failures = [];
  const measured = new Set();
  let controls = 0;
  let textNodes = 0;
  for (const control of document.querySelectorAll(selector)) {
    if (!visible(control)) continue;
    const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent.trim() || !visible(node.parentElement)) continue;
      textNodes++;
      const range = document.createRange();
      range.selectNodeContents(node);
      const textRects = [...range.getClientRects()];
      if (node.parentElement.closest('svg')) continue;
      for (let element = node.parentElement; element && control.contains(element); element = element.parentElement) {
        if (measured.has(element)) continue;
        const box = dimensions(element);
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        const scrollable = axis => ['auto', 'scroll'].includes(axis);
        const deltaX = !scrollable(style.overflowX) && box.clientWidth > 0 && box.scrollWidth > box.clientWidth + tolerance;
        const deltaY = !scrollable(style.overflowY) && box.clientHeight > 0 && box.scrollHeight > box.clientHeight + tolerance;
        // Inline labels and line clamps can clip even when CSSOM scroll metrics round to zero.
        const clipX = ['hidden', 'clip'].includes(style.overflowX) &&
          textRects.some(text => text.right > rect.right + tolerance || text.left < rect.left - tolerance);
        const clipY = ['hidden', 'clip'].includes(style.overflowY) &&
          textRects.some(text => text.bottom > rect.bottom + tolerance || text.top < rect.top - tolerance);
        if (deltaX || deltaY || clipX || clipY) {
          measured.add(element);
          failures.push({
            element: element.tagName + (element.id ? '#' + element.id : '') + '.' + [...element.classList].join('.'),
            text: node.textContent.trim().replace(/\s+/g, ' ').slice(0, 100),
            ...box, axes: [deltaX || clipX ? 'x' : '', deltaY || clipY ? 'y' : ''].filter(Boolean)
          });
        }
      }
    }
    if (control.textContent.trim()) controls++;
  }
  const viewport = dimensions(document.documentElement);
  if (viewport.scrollWidth > viewport.clientWidth + tolerance) {
    failures.push({ element: 'html', text: '', ...viewport, axes: ['x'] });
  }
  return { controls, textNodes, failures };
}

async function sampleAnimations(locator, sampleMs) {
  return locator.evaluateAll((elements, time) => elements.map(element => {
    const animations = element.getAnimations({ subtree: true });
    for (const animation of animations) {
      animation.pause();
      animation.currentTime = time;
    }
    return { label: element.getAttribute('aria-label'), animations: animations.length };
  }), sampleMs);
}

async function capturePage(page, outputDir, filename, previews) {
  const { width, height, dpr } = await page.evaluate(() => {
    const root = document.documentElement;
    const body = document.body;
    return {
      width: Math.max(root.scrollWidth, body.scrollWidth, innerWidth),
      height: Math.max(root.scrollHeight, body.scrollHeight, innerHeight),
      dpr: devicePixelRatio
    };
  });
  const segmented = height * dpr > MAX_CAPTURE_PIXELS;
  const maxHeight = Math.floor((MAX_CAPTURE_PIXELS - 1) / dpr);
  const screenshots = [];
  for (let top = 0; top < height;) {
    let bottom = segmented ? Math.min(top + maxHeight, height) : height;
    for (const preview of [...previews].reverse()) {
      if (preview.top < bottom && preview.bottom > bottom) bottom = preview.top;
    }
    assert(bottom > top, '设置 SVG 超过截图分段高度');
    const file = segmented ? filename.replace(/\.png$/, '-part' + (screenshots.length + 1) + '.png') : filename;
    const png = await page.screenshot({
      path: path.join(outputDir, file), fullPage: true, timeout: 10000,
      ...(segmented ? { clip: { x: 0, y: top, width, height: bottom - top } } : {})
    });
    const pixelHeight = png.readUInt32BE(20);
    assert.equal(pixelHeight, Math.round(bottom * dpr) - Math.round(top * dpr), 'PNG 高度与截图范围不符');
    assert(segmented ? pixelHeight < MAX_CAPTURE_PIXELS : pixelHeight <= MAX_CAPTURE_PIXELS);
    screenshots.push({
      file, top, bottom, pixelHeight,
      previews: previews.filter(preview => top <= preview.top && preview.bottom <= bottom).map(preview => preview.label)
    });
    top = bottom;
  }
  assert.equal(screenshots.flatMap(part => part.previews).length, previews.length, '设置 SVG 被截图分段切断');
  return screenshots;
}

async function checkDrawer(dialog, expect, width) {
  const panel = dialog.getByRole('region', { name: '更多与设置面板' });
  await expect(dialog.locator('..')).toHaveAttribute('data-motion-state', 'entered');
  await expect(dialog.locator('..')).toHaveCSS('opacity', '1');
  await expect(panel).toHaveCSS('opacity', '1');
  const geometry = await dialog.evaluate(paper => {
    const rect = paper.getBoundingClientRect();
    const backdrop = paper.querySelector('.ExpressImeDrawerBackdrop');
    const shade = backdrop.getBoundingClientRect();
    const shadeAlpha = Number(getComputedStyle(backdrop).backgroundColor.match(/, ([\d.]+)\)$/)?.[1]);
    const boardVisible = [...document.querySelectorAll('.Board__tiles .Tile')].some(tile => {
      const tileRect = tile.getBoundingClientRect();
      const x = (tileRect.right + Math.max(rect.right, tileRect.left)) / 2;
      const y = (tileRect.top + tileRect.bottom) / 2;
      if (x <= rect.right || x >= innerWidth || y <= 0 || y >= innerHeight) return false;
      const stack = document.elementsFromPoint(x, y);
      return stack[0] === backdrop && stack.some(element => tile.contains(element));
    });
    return { width: rect.width, left: rect.left, exposedWidth: shade.width, shadeAlpha, boardVisible };
  });
  assert(geometry.width >= 200 && geometry.width <= width * 0.82 && Math.abs(geometry.left) < 2,
    '抽屉 paper 未贴左或宽度越界：' + JSON.stringify(geometry));
  assert(geometry.exposedWidth >= width * 0.18 && geometry.shadeAlpha > 0 &&
    geometry.shadeAlpha <= 0.35 && geometry.boardVisible,
    '抽屉右侧图板被挡住：' + JSON.stringify(geometry));
  return geometry;
}

async function checkEmergency(dialog) {
  const state = await dialog.evaluate(paper => {
    const display = paper.querySelector('.CommunicationSupportPanel__emergencyDisplay');
    const targets = [display, paper.querySelector('[data-emergency-phrase]')];
    const topmost = targets.every(target => {
      const rect = target.getBoundingClientRect();
      return target.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    });
    let opacity = 1;
    for (let node = display; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
    return { topmost, opacity, top: paper.getBoundingClientRect().top };
  });
  assert(state.topmost && state.opacity === 1 && Math.abs(state.top) <= 1,
    '紧急求助正文被遮挡或半透明：' + JSON.stringify(state));
  return state;
}

async function probe({ root = process.cwd(), build = process.env.BUILD_PATH || 'build-beta', outputDir, fault = false, screenshots = true } = {}) {
  root = path.resolve(root);
  build = fs.realpathSync(path.resolve(root, build));
  outputDir = path.resolve(outputDir || 'release-gate-output/render-overflow-' + Date.now());
  const use = createRequire(path.join(root, 'package.json'));
  const mime = use('mime-types');
  const { chromium, expect } = use('@playwright/test');
  assert(fs.statSync(path.join(build, 'index.html')).isFile(), 'build-beta 缺少 index.html');
  const artifact = JSON.parse(fs.readFileSync(path.join(build, 'version.json'), 'utf8'));
  const assets = JSON.parse(fs.readFileSync(path.join(build, 'asset-manifest.json'), 'utf8'));
  const entry = new URL(assets.files['main.js'], 'http://127.0.0.1').pathname;
  const entryFile = path.resolve(build, '.' + entry);
  assert(entryFile.startsWith(build + path.sep), '入口脚本必须位于构建目录');
  artifact.entrySha256 = createHash('sha256').update(fs.readFileSync(entryFile)).digest('hex');
  assert(!fs.existsSync(outputDir), '请为本轮指定尚未存在的输出目录');
  fs.mkdirSync(outputDir, { recursive: true });

  const server = http.createServer(async (request, response) => {
    try {
      if (!['GET', 'HEAD'].includes(request.method)) return response.writeHead(405).end();
      const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
      const navigation = request.headers.accept?.includes('text/html');
      const relative = navigation && !path.extname(pathname) ? 'index.html' : '.' + pathname;
      const target = await fs.promises.realpath(path.resolve(build, relative));
      const inside = path.relative(build, target);
      if (inside === '..' || inside.startsWith('..' + path.sep) || path.isAbsolute(inside)) return response.writeHead(403).end();
      const data = await fs.promises.readFile(target);
      response.writeHead(200, { 'Content-Type': mime.lookup(target) || 'application/octet-stream', 'Cache-Control': 'no-store' });
      response.end(request.method === 'HEAD' ? undefined : data);
    } catch (error) {
      response.writeHead(error.code === 'ENOENT' || error.code === 'EISDIR' ? 404 : 400).end();
    }
  });
  const report = {
    build, artifact, screenshots, browser: null, thresholdPx: 2, deviceScaleFactor: 2,
    expected: SIZES.length * SCENES.length, scenes: [], forbiddenRequests: [], errors: []
  };
  let browser;
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
    const options = executablePath ? { executablePath } :
      fs.existsSync(chromium.executablePath()) ? { channel: 'chromium' } :
        process.platform === 'win32' ? { channel: 'msedge' } : {};
    browser = await chromium.launch(options);
    report.browser = { engine: 'chromium', version: browser.version(), channel: options.channel || 'bundled/custom' };

    for (const [width, height] of SIZES) {
      const viewport = width + 'x' + height;
      const context = await browser.newContext({
        viewport: { width, height }, deviceScaleFactor: 2, locale: 'zh-CN',
        hasTouch: width === 390, serviceWorkers: 'block'
      });
      try {
        await context.routeWebSocket('**/*', socket => {
          const url = new URL(socket.url());
          if (OVERSEAS.test(url.hostname)) report.forbiddenRequests.push({ viewport, host: url.hostname, kind: 'websocket' });
          socket.close();
        });
        await context.route(/^https?:\/\//, route => {
          const request = route.request();
          const url = new URL(request.url());
          if (OVERSEAS.test(url.hostname)) report.forbiddenRequests.push({ viewport, host: url.hostname, kind: request.resourceType() });
          return url.origin === base && ['GET', 'HEAD'].includes(request.method()) ? route.continue() : route.abort();
        });
        const page = await context.newPage();
        page.setDefaultTimeout(6500);
        page.setDefaultNavigationTimeout(10000);
        page.on('pageerror', error => report.errors.push({ viewport, message: error.message }));
        const exactButton = name => page.getByRole('button', { name, exact: true });
        const press = locator => width === 390 ? locator.tap() : locator.click();
        const direction = page.locator('.Board__directionBtn');
        const board = async (route = '/board/root') => {
          await page.goto(base + route, { waitUntil: 'domcontentloaded' });
          await direction.waitFor({ state: 'visible' });
          if (await page.locator('.Board--receiveMode').count()) await press(direction);
          await page.locator('.Board--expressMode').waitFor({ state: 'visible' });
        };
        const openReceiver = async () => {
          await board();
          await press(direction.locator('[data-switch-key="receive"]'));
          await page.locator('.Board--receiveMode').waitFor({ state: 'visible' });
        };
        const scenes = {
          express: async () => {
            await board('/');
            return page.locator('.Board--expressMode');
          },
          drawer: async () => {
            await board();
            const trigger = page.locator('#btnBoardMenu');
            await press(trigger);
            const dialog = page.getByRole('dialog', { name: '更多功能与设置' });
            await expect(dialog).toBeVisible();
            const surface = dialog.locator('..');
            const firstVisible = await surface.evaluate(node => new Promise(resolve => {
              let frames = 0;
              const sample = () => {
                if (Number(getComputedStyle(node).opacity) > 0 || ++frames >= 4) {
                  resolve(Number(getComputedStyle(node).opacity));
                } else requestAnimationFrame(sample);
              };
              sample();
            }));
            assert(firstVisible > 0, '抽屉前四帧仍全透明');
            await page.keyboard.press('Tab');
            await expect(dialog.locator(':focus')).toHaveCount(1);
            await page.keyboard.press('Escape');
            await expect(dialog).toHaveCount(0);
            await expect(trigger).toBeFocused();
            await press(trigger);
            const finderButton = dialog.getByTestId('drawer-picture-finder-btn');
            await press(finderButton);
            const finderClose = page.getByRole('button', { name: '关闭并回原板' });
            await expect(finderClose).toBeVisible();
            await expect(dialog).toHaveCount(0);
            await press(finderClose);
            await expect(finderClose).toHaveCount(0);
            await expect(finderButton).toBeFocused();
            return dialog;
          },
          finder: async () => {
            await board();
            await press(page.locator('#btnBoardMenu'));
            await press(page.getByTestId('drawer-picture-finder-btn'));
            const finder = page.getByRole('dialog', { name: '找图' });
            await expect(finder.getByRole('textbox', { name: '要找的图卡词' })).toBeVisible();
            return finder;
          },
          guide: async () => {
            await board();
            await press(page.locator('#btnBoardMenu'));
            await press(page.getByText('怎么用（三步入门）', { exact: true }));
            return page.locator('.BoardTour');
          },
          help: async () => {
            await page.goto(base + '/settings/help', { waitUntil: 'domcontentloaded' });
            return page.locator('.Help');
          },
          numbers: async () => {
            await page.goto(base + '/listen-numbers', { waitUntil: 'domcontentloaded' });
            return page.locator('.listen-numbers-questions');
          },
          print: async () => {
            await page.goto(base + '/settings', { waitUntil: 'domcontentloaded' });
            await press(page.getByText('打印图板', { exact: true }));
            return page.locator('.PrintBoardDialog__container');
          },
          settings: async () => {
            await page.goto(base + '/settings', { waitUntil: 'domcontentloaded' });
            const navigation = page.locator('[data-testid="settings-category-nav"]');
            await page.locator('svg.SettingsPreview').first().waitFor({ state: 'visible' });
            return navigation;
          },
          advanced: async () => {
            await page.goto(base + '/settings/advanced', { waitUntil: 'domcontentloaded' });
            return page.locator('[data-testid="settings-advanced-panel"]');
          },
          'receiver-empty': async () => {
            await openReceiver();
            return page.locator('.tyj-rx-empty-anim svg');
          },
          receiver: async () => {
            await openReceiver();
            await page.locator('#receiver-input').fill('想喝水');
            await press(exactButton('生成图片序列'));
            const results = page.locator('.CommunicationSupportPanel__results');
            await results.waitFor({ state: 'visible' });
            return results;
          },
          'draft-confirm': async () => {
            await board();
            await press(page.locator('.Tile').filter({ has: page.getByText('我想上厕所', { exact: true }) }).first());
            await page.reload({ waitUntil: 'domcontentloaded' });
            const notice = page.locator('.DraftNotice');
            await expect(notice).toBeVisible();
            await press(notice.getByRole('button', { name: '清空重来' }));
            await expect(notice.getByRole('button', { name: '保留草稿' })).toBeFocused();
            await expect(notice.locator('.ExpressImeDraftChip')).toHaveText('我想上厕所');
            return notice;
          },
          'draft-save-error': async () => {
            const notice = page.locator('.DraftNotice');
            await page.emulateMedia({ reducedMotion: 'reduce' });
            try {
              await press(notice.getByRole('button', { name: '保留草稿' }));
              await expect(notice.locator('.ExpressImeDraftContinue__progress')).toHaveCSS('animation-name', 'none');
              await press(notice.getByRole('button', { name: '清空重来' }));
              await page.evaluate(() => {
                const set = Storage.prototype.setItem;
                Storage.prototype.setItem = function(key, value) {
                  if (key === 'cboard_communication_expression_draft_v1') throw new Error('Synthetic quota failure');
                  return set.call(this, key, value);
                };
              });
              await press(notice.getByRole('button', { name: '确认清空草稿' }));
              await expect(notice.getByText(/草稿未清空/)).toBeVisible();
              await expect(notice.locator('.ExpressImeDraftChip')).toHaveText('我想上厕所');
              return notice;
            } finally {
              await page.emulateMedia({ reducedMotion: 'no-preference' });
            }
          },
          emergency: async () => {
            await board();
            await press(exactButton('紧急求助'));
            const dialog = page.getByRole('dialog', { name: '紧急求助' });
            const phrases = dialog.locator('button[data-emergency-phrase]');
            await phrases.nth(8).waitFor({ state: 'visible' });
            await expect(dialog.locator('..')).toHaveClass(/MuiDialog-container/);
            await expect(dialog.locator('.CommunicationSupportPanel__emergencyDisplay')).not.toHaveAttribute('aria-live', 'assertive');
            await expect(dialog.locator('..')).toHaveCSS('opacity', '1');
            assert.equal(await phrases.count(), 9, '紧急求助必须为 3×3');
            await press(phrases.first());
            await dialog.locator('.CommunicationSupportPanel__emergencyDisplay[data-selected="true"]').waitFor();
            assert.equal(await phrases.first().getAttribute('aria-pressed'), 'true');
            return dialog;
          }
        };
        for (const scene of SCENES) {
          const result = { viewport, scene, status: 'FAIL', screenshot: null, issues: [] };
          report.scenes.push(result);
          console.log('[chromium] ' + viewport + ' ' + scene);
          const settingsScene = scene === 'settings' || scene === 'advanced';
          try {
            const landmark = await scenes[scene]();
            await landmark.waitFor({ state: 'visible' });
            if (fault && scene === 'drawer') {
              await landmark.locator('button').first().evaluate(button => {
                const label = document.createElement('span');
                label.textContent = '合成溢出'.repeat(60);
                Object.assign(label.style, { display: 'block', width: '35px', height: '9px', whiteSpace: 'nowrap', overflow: 'hidden' });
                button.append(label);
              });
            }
            await page.evaluate(async () => {
              await document.fonts.ready;
              await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            });
            const primarySelector = {
              express: '.Board--expressMode .Board__tiles',
              settings: '.Settings__groups',
              'receiver-empty': '.Board--receiveMode .ReceiverWorkspace',
              receiver: '.Board--receiveMode .ReceiverWorkspace'
            }[scene];
            if (primarySelector) {
              const primary = page.locator(primarySelector);
              await expect(primary).toHaveCount(1);
              await expect(primary).toBeVisible();
              result.widthRatio = await primary.evaluate(node => {
                const { left, right } = node.getBoundingClientRect();
                return Math.max(0, Math.min(right, innerWidth) - Math.max(0, left)) / innerWidth;
              });
              if (width === 1440 && height === 900) {
                assert(result.widthRatio >= 0.75, '桌面主内容可见宽度不足 75%');
                if (scene.startsWith('receiver')) {
                  const left = await primary.locator('.ReceiverInput').boundingBox();
                  const right = await primary.locator(scene === 'receiver' ? '.ReceiverCards' : '.CommunicationSupportPanel__rxStageCard').boundingBox();
                  result.columns = { left, right };
                  assert(left && right && left.x + left.width <= right.x && right.width > 620 &&
                    Math.max(left.y, right.y) < Math.min(left.y + left.height, right.y + right.height),
                    '接收输入与预览未左右分栏或图卡仍限宽');
                }
              }
            }
            if (scene === 'express' && width === 390) {
              const label = landmark.locator('.Tile .Symbol__label').filter({ hasText: /^我想上厕所$/ });
              const lines = await label.evaluate(element => {
                const range = document.createRange();
                range.selectNodeContents(element);
                return new Set([...range.getClientRects()].map(rect => rect.top)).size;
              });
              assert.equal(lines, 1, '窄屏「我想上厕所」标签挤占图标空间');
            }
            if (scene === 'drawer') result.drawer = await checkDrawer(landmark, expect, width);
            if (scene === 'emergency') result.emergency = await checkEmergency(landmark);
            if (settingsScene) {
              const appBar = page.locator('.MuiDialog-paperFullScreen .MuiAppBar-root');
              await expect.poll(async () => (await appBar.boundingBox())?.y).toBeLessThanOrEqual(8);
              result.settingsAppBarTop = (await appBar.boundingBox()).y;
              assert.equal(new URL(page.url()).pathname, '/settings');
              await expect(page.locator('.Settings__categoryPill')).toHaveCount(7);
              if (scene === 'advanced') {
                assert.equal(new URL(page.url()).hash, '#settings-section-scanner');
                await expect(page.locator('#settings-section-scanner')).toBeInViewport();
              }
              const previews = page.locator('svg.SettingsPreview');
              await expect(previews).toHaveCount(8);
              result.previews = await sampleAnimations(previews, 1200);
              assert(result.previews.every(preview => preview.animations > 0), '设置分组缺少 SVG 动画');
              if (scene === 'settings') {
                await expect(page.getByText('沟通辅助与照护协作', { exact: true })).toBeVisible();
              }
            }
            if (scene === 'express' || scene === 'receiver-empty') {
              const labels = direction.locator('.ExpressImeSwitch__label');
              await expect(labels).toHaveText(['点图说', '说出图']);
              await expect.poll(async () => labels.evaluateAll(elements => elements.every(label => {
                const bounds = label.getBoundingClientRect();
                const segment = label.parentElement.getBoundingClientRect();
                const switchBounds = label.closest('.Board__coreModeSwitch').getBoundingClientRect();
                return label.scrollWidth <= label.clientWidth && bounds.left >= Math.max(segment.left, switchBounds.left) &&
                  bounds.right <= Math.min(segment.right, switchBounds.right);
              }))).toBe(true);
            }
            if (scene.startsWith('receiver')) {
              const receiver = page.locator('.Board--receiveMode');
              if (INTERNAL_COPY.test(await receiver.innerText())) result.issues.push('RECEIVER_COPY');
            }
            if (scene === 'receiver-empty') {
              const [preview] = await sampleAnimations(page.locator('.tyj-rx-empty-anim'), 3500);
              result.animationCount = preview.animations;
              assert(result.animationCount > 0, '接收端空态缺少 SVG 动画');
            }
            if (scene === 'receiver') {
              const cards = landmark.locator('.ReceiverCards > li');
              await expect(cards).toHaveText(['想', '喝', '水']);
              const readCards = () => cards.evaluateAll(elements => elements.map(card => {
                const image = card.querySelector('img');
                const cardRect = card.getBoundingClientRect();
                const rect = image?.getBoundingClientRect();
                const fits = rect && rect.width >= 32 && rect.height >= 32 &&
                  rect.left >= cardRect.left && rect.right <= cardRect.right &&
                  rect.top >= cardRect.top && rect.bottom <= cardRect.bottom;
                return {
                  label: card.textContent,
                  loaded: Boolean(image?.complete && image.naturalWidth > 0 && fits),
                  inViewport: cardRect.top >= 0 && cardRect.bottom <= innerHeight
                };
              }));
              await expect.poll(async () => (await readCards()).every(card => card.loaded)).toBe(true);
              result.cards = await readCards();
              assert(result.cards.every(card => card.inViewport), '接收结果卡未完整显示在首屏');
              for (const name of ['全屏给 TA 看', '一起澄清']) {
                const bounds = await exactButton(name).boundingBox();
                assert(bounds && bounds.y >= 0 && bounds.y + bounds.height <= height, name + '未完整显示在首屏');
              }
            }
            result.geometry = await page.evaluate(measureOverflow, CONTROLS);
            if (!result.geometry.controls || !result.geometry.textNodes) result.issues.push('EMPTY_MEASUREMENT');
            if (result.geometry.failures.length) result.issues.push('TEXT_OVERFLOW');
          } catch (error) {
            result.issues.push(error.message);
          }
          try {
            const filename = viewport + '-' + scene + '.png';
            let previewBounds = [];
            if (settingsScene) {
              // fullPage alone cannot see through the MUI dialog's nested scroll container.
              const content = page.locator('.Settings__content');
              const extra = await content.evaluate(node => node.scrollHeight - node.clientHeight);
              const captureHeight = height + Math.max(0, extra);
              await page.setViewportSize({ width, height: captureHeight });
              result.captureHeight = captureHeight;
              assert(await content.evaluate(node => node.scrollHeight <= node.clientHeight + 1),
                '设置滚动区未完整展开');
              previewBounds = await page.locator('svg.SettingsPreview').evaluateAll(elements =>
                elements.map(element => {
                  const rect = element.getBoundingClientRect();
                  const center = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
                  return {
                    label: element.getAttribute('aria-label'),
                    top: Math.floor(rect.top + scrollY),
                    bottom: Math.ceil(rect.bottom + scrollY),
                    visible: rect.width > 0 && rect.height > 0 && rect.top >= 0 &&
                      rect.bottom <= innerHeight && element.contains(center)
                  };
                }));
              assert(previewBounds.length === 8 && previewBounds.every(preview => preview.visible),
                '截图未完整覆盖设置 SVG');
            }
            if (screenshots) {
              result.screenshots = await capturePage(page, outputDir, filename, previewBounds);
              if (result.screenshots.length === 1) result.screenshot = filename;
            }
            if (scene === 'express' && width === 390) {
              const folder = page.locator('.Board--expressMode .Tile--folder:visible').first();
              await folder.evaluate(tile => tile.scrollIntoView({ block: 'center', behavior: 'instant' }));
              await expect(folder).toBeInViewport({ ratio: 1 });
              if (screenshots) {
                const bounds = await folder.boundingBox();
                const file = viewport + '-express-folder.png';
                const png = await page.screenshot({ path: path.join(outputDir, file), timeout: 10000 });
                result.screenshots.push({ file, pixelHeight: png.readUInt32BE(20), folderBounds: bounds });
                result.screenshot = null;
              }
            }
          } catch (error) {
            result.issues.push('PNG_CAPTURE ' + error.message);
          } finally {
            if (settingsScene) await page.setViewportSize({ width, height });
          }
          if (!result.issues.length) result.status = 'PASS';
        }
      } finally {
        await context.close();
      }
    }
  } catch (error) {
    report.errors.push({ message: error.message });
  } finally {
    try {
      await browser?.close();
    } finally {
      if (server.listening) {
        const closed = new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        server.closeAllConnections();
        await closed;
      }
      report.passed = report.scenes.length === report.expected && report.scenes.every(scene => scene.status === 'PASS') &&
        !report.errors.length && !report.forbiddenRequests.length;
      report.cleanup = { browserClosed: !browser?.isConnected(), serverClosed: !server.listening };
      report.totalOverflows = report.scenes.reduce((total, scene) => total + (scene.geometry?.failures.length || 0), 0);
      report.screenshotCount = report.scenes.reduce((total, scene) => total + (scene.screenshots?.length || 0), 0);
      fs.writeFileSync(path.join(outputDir, 'manifest.json'), JSON.stringify(report, null, 2) + '\n');
    }
  }
  return report;
}

module.exports = { probe, measureOverflow };

if (require.main === module) {
  const { values } = parseArgs({ options: {
    root: { type: 'string' }, build: { type: 'string' }, 'output-dir': { type: 'string' }, 'inject-overflow': { type: 'boolean' }, 'no-screenshots': { type: 'boolean' }
  } });
  probe({ root: values.root, build: values.build, outputDir: values['output-dir'], fault: values['inject-overflow'],
    screenshots: !values['no-screenshots'] }).then(report => {
    for (const scene of report.scenes) {
      console.log(scene.status + ' ' + scene.viewport + ' ' + scene.scene +
        (scene.issues.length ? ' ' + scene.issues.join(' | ') : ''));
      for (const hit of scene.geometry?.failures || []) {
        console.log('  ' + hit.axes.join(',') + ' ' + hit.element + ' ' + hit.text);
      }
    }
    console.log('场景 ' + report.scenes.length + '/' + report.expected + '，页面错误 ' + report.errors.length +
      '，禁用域名请求 ' + report.forbiddenRequests.length);
    process.exitCode = report.passed ? 0 : 1;
  }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
