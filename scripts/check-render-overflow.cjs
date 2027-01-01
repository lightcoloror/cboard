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

const SCENES = ['express', 'drawer', 'settings', 'advanced', 'receiver-empty', 'receiver', 'emergency'];
const SIZES = [[390, 844], [1440, 900]];
const CONTROLS = [
  'button', '[role="button"]', 'a[href]', '[role="menuitem"]', '[role="option"]',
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

async function probe({ root = process.cwd(), build = process.env.BUILD_PATH || 'build-beta', outputDir, fault = false } = {}) {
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
    build, artifact, browser: null, thresholdPx: 2, deviceScaleFactor: 2,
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
          await press(direction);
          await page.locator('.Board--receiveMode').waitFor({ state: 'visible' });
        };
        const scenes = {
          express: async () => {
            await board('/');
            return page.locator('.Board--expressMode');
          },
          drawer: async () => {
            await board();
            await press(page.locator('#btnBoardMenu'));
            return page.getByRole('dialog', { name: '更多功能与设置' });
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
            await results.locator('img').first().waitFor({ state: 'visible' });
            await page.waitForFunction(() => [...document.querySelectorAll('.CommunicationSupportPanel__results img')]
              .some(image => image.complete && image.naturalWidth > 0));
            return results;
          },
          emergency: async () => {
            await board();
            await press(exactButton('紧急求助'));
            const dialog = page.getByRole('dialog', { name: '紧急求助' });
            const phrases = dialog.locator('button[data-emergency-phrase]');
            await phrases.nth(8).waitFor({ state: 'visible' });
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
            if (scene === 'settings' || scene === 'advanced') {
              // The settings dialog slides in while its instructional SVGs keep animating.
              await expect(page.locator('.MuiDialog-paperFullScreen')).toHaveCSS('transform', 'none', { timeout: 5000 });
            }
            if (scene.startsWith('receiver')) {
              const receiver = page.locator('.Board--receiveMode');
              if (INTERNAL_COPY.test(await receiver.innerText())) result.issues.push('RECEIVER_COPY');
            }
            if (scene === 'settings' || scene === 'receiver-empty') {
              const selector = scene === 'settings' ? '.SettingsPreview' : '.tyj-rx-empty-anim';
              const animationCount = await page.locator(selector).first().evaluate((element, sampleMs) => {
                const animations = element.getAnimations({ subtree: true });
                for (const animation of animations) {
                  animation.pause();
                  animation.currentTime = sampleMs;
                }
                return animations.length;
              }, scene === 'settings' ? 1200 : 3500);
              if (!animationCount) result.issues.push('MISSING_SVG_ANIMATION');
              result.animationCount = animationCount;
            }
            if (scene === 'emergency') {
              await landmark.locator('.CommunicationSupportPanel__emergencyScreen').evaluate(element => {
                element.scrollTop = 0;
              });
            }
            if (scene === 'settings' || scene === 'advanced') {
              assert.equal(new URL(page.url()).pathname, scene === 'settings' ? '/settings' : '/settings/advanced');
            }
            result.geometry = await page.evaluate(measureOverflow, CONTROLS);
            if (!result.geometry.controls || !result.geometry.textNodes) result.issues.push('EMPTY_MEASUREMENT');
            if (result.geometry.failures.length) result.issues.push('TEXT_OVERFLOW');
          } catch (error) {
            result.issues.push(error.message);
          }
          try {
            const filename = viewport + '-' + scene + '.png';
            await page.screenshot({ path: path.join(outputDir, filename), fullPage: true, timeout: 10000 });
            result.screenshot = filename;
          } catch (error) {
            result.issues.push('PNG_CAPTURE ' + error.message);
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
      report.screenshotCount = report.scenes.filter(scene => scene.screenshot).length;
      fs.writeFileSync(path.join(outputDir, 'manifest.json'), JSON.stringify(report, null, 2) + '\n');
    }
  }
  return report;
}

module.exports = { probe, measureOverflow };

if (require.main === module) {
  const { values } = parseArgs({ options: {
    root: { type: 'string' }, build: { type: 'string' }, 'output-dir': { type: 'string' }, 'inject-overflow': { type: 'boolean' }
  } });
  probe({ root: values.root, build: values.build, outputDir: values['output-dir'], fault: values['inject-overflow'] }).then(report => {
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
