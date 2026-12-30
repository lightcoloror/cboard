import { test, expect } from '@playwright/test';
import { activate, blockRemoteHttpRequests } from './helpers/communicationSupport';
import {
  boardTile, button, mode, output, welcome
} from '../../e2e/helpers/board-navigator.cjs';

const simple = page => page.locator('.SimpleExpression');
const cards = page => simple(page).locator('.SimpleExpression__card');
const action = (page, name) => button(simple(page), name);

async function openFull(page) {
  await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.Board__coreModeSwitch')).toBeVisible();
  const start = button(welcome(page), '开始使用');
  if (await start.isVisible()) await start.click();
  await mode(page, 'express');
}

async function enterSimple(page, tap) {
  const expand = page.getByRole('button', { name: /展开顶栏/ });
  if (await expand.isVisible()) await activate(expand, tap);
  await activate(page.getByRole('button', { name: /^更多菜单/ }), tap);
  const position = await page.locator('#BoardTilesContainer').evaluate(grid => {
    grid.scrollTop = 80;
    return { top: grid.scrollTop, range: grid.scrollHeight - grid.clientHeight };
  });
  await activate(page.getByRole('button', { name: /^极简表达/ }), tap);
  await expect(cards(page)).toHaveCount(3);
  await expect(simple(page)).toBeVisible();
  return position;
}

test.beforeEach(async ({ context }) => {
  await blockRemoteHttpRequests(context);
});

test('the saved three sentences are available to point at while the main script is stalled', async ({
  page, context
}) => {
  await context.addInitScript(() => localStorage.setItem('tuyujia-last-tab', 'simple'));
  let resume;
  const waiting = new Promise(resolve => { resume = resolve; });
  let stalled = false;
  await context.route('**/static/js/main.*.js', async route => {
    stalled = true;
    await waiting;
    await route.continue();
  });
  const phrases = ['我要去厕所', '我想换个姿势', '我想休息'];
  try {
    await page.goto('/board/root', { waitUntil: 'commit' });
    await expect.poll(() => stalled).toBe(true);
    await expect(page.locator('#startup-default')).toBeHidden();
    const temporary = page.locator('#startup-simple');
    await expect(temporary).toBeVisible();
    await expect(temporary.locator('span')).toHaveText(phrases);
    await expect(temporary).toContainText('直接拨打 120');
    await expect(temporary.getByRole('button')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() =>
      performance.getEntriesByName('first-contentful-paint').length
    )).toBeGreaterThan(0);
    await temporary.locator('span').first().click();
  } finally {
    resume();
  }
  await expect(simple(page)).toBeVisible();
  await expect(page.locator('#startup')).toBeHidden();
  await expect(action(page, '说')).toBeDisabled();
  await expect(cards(page).locator('.SimpleExpression__copy span:last-child')).toHaveText(phrases);
});

test('simple expression keeps the full-board node, phrase and B1 deletion undo', async ({ page }, info) => {
  const tap = info.project.name.startsWith('mobile-');
  await openFull(page);
  const grid = page.locator('#BoardTilesContainer');
  const before = await grid.elementHandle();
  await activate(boardTile(page, '是', false).first(), tap);
  await expect(output(page)).toHaveText(['是']);
  const position = await enterSimple(page, tap);
  if (tap) expect(position.range).toBeGreaterThan(0);
  expect(position.top).toBe(Math.min(80, position.range));
  await expect(grid).toBeHidden();
  await activate(cards(page).first(), tap);
  await expect(simple(page).getByRole('status')).toHaveText('我要去厕所');
  await activate(cards(page).nth(1), tap);
  await activate(action(page, '撤销'), tap);
  await expect(simple(page).getByRole('status')).toHaveText('我要去厕所');
  await activate(action(page, '紧急求助'), tap);
  const dialog = page.getByRole('dialog', { name: '紧急求助' });
  await expect(dialog.getByRole('note')).toContainText('直接拨打 120');
  await activate(button(dialog, '返回沟通'), tap);
  await activate(action(page, '不对／停'), tap);
  await expect(action(page, '说')).toBeDisabled();
  await activate(action(page, '完整图板'), tap);
  await expect(output(page)).toHaveText(['是']);
  expect(await grid.evaluate((node, old) => node === old, before)).toBe(true);
  expect(await grid.evaluate(node => node.scrollTop)).toBe(position.top);
  await activate(button(page, '删一个'), tap);
  await expect(output(page)).toHaveCount(0);
  await enterSimple(page, tap);
  await activate(action(page, '完整图板'), tap);
  await activate(button(page, '撤销清空'), tap);
  await expect(output(page)).toHaveText(['是']);
});

test('simple expression reopens under the production worker with no network', async ({ page, context }, info) => {
  const tap = info.project.name.startsWith('mobile-');
  await openFull(page);
  await expect(page.locator('.App__offlineStatus')).toHaveAttribute(
    'data-offline-status', 'ready', { timeout: 90000 }
  );
  await enterSimple(page, tap);
  await activate(simple(page).getByRole('switch'), tap);
  await context.setOffline(true);
  await page.addInitScript(() => {
    // Observe real decoded samples; ignore the application's silent unlock buffer.
    const proto = AudioBufferSourceNode.prototype;
    const start = proto.start;
    window.simpleAudio = [];
    proto.start = function (...args) {
      const result = start.apply(this, args);
      const samples = this.buffer?.getChannelData(0);
      if (samples && this.buffer.duration > 0.15) {
        let sum = 0;
        for (const sample of samples) sum += sample * sample;
        const node = { rms: Math.sqrt(sum / samples.length), active: true };
        window.simpleAudio.push(node);
        this.addEventListener('ended', () => { node.active = false; });
      }
      return result;
    };
  });
  const response = await page.reload({ waitUntil: 'domcontentloaded' });
  expect(response.fromServiceWorker()).toBe(true);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  expect(await page.evaluate(() =>
    fetch('/simple-uncached-proof').then(() => false, () => true))).toBe(true);
  await expect(page.locator('.App')).toHaveAttribute('data-runtime-tier', '0');
  await expect(cards(page)).toHaveCount(3);
  await expect(page.locator('#BoardTilesContainer')).toHaveCount(0);
  await expect(simple(page).getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  await expect.poll(() => cards(page).locator('img').evaluateAll(images =>
    images.filter(img => img.complete && !img.hidden && img.naturalWidth > 0).length
  )).toBe(3);
  await activate(cards(page).last(), tap);
  await expect(simple(page).getByRole('status')).toHaveText('我想休息');
  expect(await page.evaluate(() => window.simpleAudio)).toEqual([]);
  await activate(action(page, '说'), tap);
  await expect.poll(() => page.evaluate(() =>
    window.simpleAudio.some(node => node.active && node.rms > 0.002)
  )).toBe(true);
  await activate(action(page, '不对／停'), tap);
  await expect.poll(() => page.evaluate(() =>
    window.simpleAudio.every(node => !node.active)
  ), { timeout: 1000 }).toBe(true);
  await expect(simple(page).getByRole('status')).toContainText('不对');
  await activate(action(page, '完整图板'), tap);
  await expect(boardTile(page, '是', false).first()).toBeVisible();
});

test('simple expression keeps the fixed controls reachable at 200% on constrained hardware', async ({ page, context }, info) => {
  const tap = info.project.name.startsWith('mobile-');
  await context.addInitScript(() => {
    localStorage.setItem('tuyujia-last-tab', 'simple');
    Object.defineProperty(navigator, 'deviceMemory', { value: 2 });
    Object.defineProperty(navigator, 'hardwareConcurrency', { value: 2 });
    Object.defineProperty(navigator, 'connection', {
      value: Object.assign(new EventTarget(), { effectiveType: '3g', downlink: 0.4, rtt: 700 })
    });
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.App')).toHaveAttribute('data-runtime-tier', '1');
  await expect(cards(page)).toHaveCount(3);
  await expect(page.locator('meta[name=viewport]')).toHaveAttribute('content', /viewport-fit=cover/);
  if (info.project.name === 'mobile-chrome') {
    await page.setViewportSize({ width: 320, height: 568 });
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 20, bottom: 34 } });
  } else if (tap) {
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 32, right: 32, bottom: 21 } });
  }
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  const cardPositions = () => cards(page).evaluateAll(elements => elements.map(el => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return [x, y, width, height].map(Math.round);
  }));
  const before = await cardPositions();
  await activate(cards(page).nth(1), tap);
  await expect(simple(page).getByRole('status')).toHaveText('我想换个姿势');
  expect(await cardPositions()).toEqual(before);
  await page.screenshot({ path: info.outputPath('simple-large.png') });
  const issues = await simple(page).evaluate(surface => {
    const problems = [];
    const outer = surface.getBoundingClientRect();
    if (surface.scrollWidth > surface.clientWidth + 1) problems.push('surface overflow');
    if (outer.bottom > window.innerHeight + 1 || outer.top < -1) problems.push('off screen');
    for (const control of surface.querySelectorAll('button')) {
      const r = control.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (r.width < 48 || r.height < 48 ||
        r.left < 0 || r.right > window.innerWidth + 1 || r.top < 0 || r.bottom > window.innerHeight + 1 ||
        !control.contains(hit) || control.scrollWidth > control.clientWidth + 1 ||
        control.scrollHeight > control.clientHeight + 1) problems.push(control.innerText);
    }
    return problems;
  });
  expect(issues).toEqual([]);
  await activate(action(page, '不对／停'), tap);
  await expect(action(page, '说')).toBeDisabled();
  expect(await cardPositions()).toEqual(before);
  await activate(action(page, '紧急求助'), tap);
  await expect(page.getByRole('dialog', { name: '紧急求助' })).toBeVisible();
});
