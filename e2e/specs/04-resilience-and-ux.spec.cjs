const assert = require('node:assert/strict');
const { persistAuthenticatedUser } = require('../../tests/offline/helpers/authentication.js');
const { back, boardTile, button, check, enter, generate, input, mode, openBoard,
  output, results, returnToParent, showInput, welcome } = require('../helpers/board-navigator.cjs');

const wechat = 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile MicroMessenger/8.0.50';

async function fillAndGenerate(page, text) {
  await mode(page, 'receive');
  await showInput(page);
  await input(page).fill(text);
  await generate(page).click();
}

async function tapRootWater(page) {
  await mode(page, 'express');
  await boardTile(page, '我要喝水', false).click();
  await check(output(page)).toHaveText(['我要喝水']);
}

async function hittable(locator) {
  await locator.scrollIntoViewIfNeeded();
  return locator.evaluate(node => {
    const rect = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  });
}

async function emergency(page) {
  const draft = '我想喝水';
  await mode(page, 'receive');
  await showInput(page);
  await input(page).fill(draft);
  await tapRootWater(page);
  await button(page, '紧急求助').click();
  const dialog = page.getByRole('dialog', { name: '紧急求助' });
  await check(dialog).toHaveCSS('opacity', '1');
  await check(dialog).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  const close = button(dialog, '返回沟通');
  const paper = await dialog.boundingBox();
  const control = await close.boundingBox();
  assert(paper && control && control.x - paper.x >= 0 && control.x - paper.x <= 32 &&
    control.y - paper.y >= 0 && control.y - paper.y <= 32, '返回按钮不在左上角');
  assert.equal(await hittable(close), true, '紧急求助返回按钮被遮挡');
  const background = boardTile(page, '我要喝水', false);
  // The full-screen modal must own hit testing over any underlying visible tile.
  if (await background.isVisible()) {
    const box = await background.boundingBox();
    const hit = await page.evaluate(({ x, y, width, height }) => {
      const point = document.elementFromPoint(x + width / 2, y + height / 2);
      return Boolean(point?.closest('button.Tile'));
    }, box);
    assert.equal(hit, false, '紧急求助弹窗允许点击下层图卡');
  }
  await close.click();
  await check(dialog).toBeHidden();
  await check(output(page)).toHaveText(['我要喝水']);
  await mode(page, 'receive');
  await showInput(page);
  await check(input(page)).toHaveValue(draft);
}

async function guide(page) {
  const card = welcome(page);
  const banner = page.locator('.WeChatGuidance__banner');
  await check(card).toBeVisible();
  await check(card.getByRole('button')).toHaveCount(1);
  const start = button(card, '开始使用');
  assert.equal(await hittable(start), true, '微信提示阻挡欢迎卡操作');
  await start.click();
  await check(card).toBeHidden();
  await check(banner).toBeVisible();
  assert.equal(await hittable(button(banner, '关闭微信提示')), true, '欢迎卡关闭后微信提示不可操作');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await check(page.locator('.CommunicationSupportPanel__tabs')).toBeVisible();
  await check(card).toBeHidden();
  await check(banner).toBeVisible();
  const menu = page.locator('summary[aria-label="更多菜单"]');
  await menu.click();
  await button(page, '使用引导').click();
  await check(card).toBeVisible();
  assert.equal(await hittable(start), true, '重唤欢迎卡被微信条遮挡');
  await start.click();
  await button(banner, '关闭微信提示').click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await check(page.locator('.CommunicationSupportPanel__tabs')).toBeVisible();
  await check(banner).toBeHidden();
  await check(card).toBeHidden();
}

async function fullscreen(page, row) {
  await page.setViewportSize({ width: 390, height: 844 });
  await fillAndGenerate(page, '想喝水');
  const full = results(page).getByRole('button', { name: /^(全屏展示|确认并全屏播报)$/ });
  await full.click();
  const dialog = page.getByRole('dialog', { name: '接收端全屏展示' });
  await check(dialog).toBeVisible();
  row.viewports = [];
  for (const size of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(size);
    await check(dialog).toContainText('想喝水');
    const measure = () => dialog.evaluate(node => {
      const rect = node.getBoundingClientRect();
      return {
        fits: rect.x >= -1 && rect.y >= -1 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1,
        bounds: { x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom },
        widths: [node, ...node.querySelectorAll('.CommunicationSupportPanel__displayScreen, .CommunicationSupportPanel__displayOverlay--all')]
          .map(element => ({ element: element.className, client: element.clientWidth, scroll: element.scrollWidth }))
      };
    });
    // MUI's opening slide moves the paper until its CSS transition completes.
    const settled = await check.poll(async () => (await measure()).fits).toBe(true)
      .then(() => true, () => false);
    const measured = await measure();
    row.viewports.push({ ...size, settled, ...measured });
  }
  const close = button(dialog, '回退');
  await close.click();
  await check(dialog).toBeHidden();
  await check(input(page)).toHaveValue('想喝水');
  assert.deepEqual(row.viewports.filter(view => !view.settled || !view.fits ||
    view.widths.some(width => width.scroll > width.client + 1)), [], '全屏显示溢出');
}

async function fault(page, row, kind) {
  const profile = {
    id: 'synthetic-e2e-patient', familyId: 'synthetic-e2e-family',
    relationship: { role: 'patient', defaultMode: 'expression' }
  };
  await page.route('**/api/care/**', route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(page.url()).origin) return route.fallback();
    let json = { ...profile, cursor: 1, permissions: ['read'], resources: [] };
    if (url.pathname === '/api/care/profiles') json = [profile];
    if (url.pathname === '/api/care/context') json = { selectedProfileId: profile.id };
    if (url.pathname.endsWith('/favorites')) json = { items: [] };
    return route.fulfill({ json });
  });
  await persistAuthenticatedUser(page, 'synthetic-e2e-token', { locale: 'zh-CN' });
  await page.evaluate(id => localStorage.setItem(
    'care-funding-v1:playwright-private-picture-user:' + id, 'synthetic-e2e-funding'), profile.id);
  await openBoard(page);
  const onboarding = page.getByRole('dialog', { name: '双向沟通 · 第一次使用' });
  if (await onboarding.isVisible()) await button(onboarding, '开始使用').click();
  const sentence = '我想喝水';
  await fillAndGenerate(page, sentence);
  const reviews = results(page).locator('.CommunicationSupportPanel__matchRow');
  await check(reviews.first()).toBeVisible();
  const before = await reviews.locator('.CommunicationSupportPanel__token').allTextContents();
  row.mockCalls = 0;
  await page.route('**/api/gpt/communication/resegment', route => {
    if (new URL(route.request().url()).origin !== new URL(page.url()).origin) return route.fallback();
    row.mockCalls++;
    return kind === '500' ? route.fulfill({ status: 500, json: { message: 'Synthetic API fault' } }) :
      route.abort('timedout');
  });
  const ai = button(page, 'AI 优化分词');
  await check(ai).toBeEnabled();
  const request = page.waitForRequest(request => request.method() === 'POST' &&
    new URL(request.url()).pathname === '/api/gpt/communication/resegment', { timeout: 3500 });
  await Promise.all([request, ai.click()]);
  await check(ai).toBeEnabled();
  assert.equal(row.mockCalls, 1, '实际 UI 没有命中指定的同源 mock');
  await check(input(page)).toHaveValue(sentence);
  await check(reviews.locator('.CommunicationSupportPanel__token')).toHaveText(before);
}

const cases = [
  { id: 'navigation-delete', test: async ({ page }) => {
    await tapRootWater(page);
    await check(back(page)).toBeHidden();
    await enter(page, '个人卫生');
    await check(back(page)).toBeVisible();
    await boardTile(page, '洗手', false).click();
    await returnToParent(page);
    await check(back(page)).toBeHidden();
    await check(output(page)).toHaveText(['我要喝水', '洗手']);
    const bar = page.locator('.Board__output');
    await button(bar, '退格').click();
    await check(output(page)).toHaveText(['我要喝水']);
    await button(bar, '清空').click();
    await check(output(page)).toHaveCount(0);
  } },
  { id: 'emergency-modal', test: ({ page }) => emergency(page) },
  { id: 'welcome-and-wechat', options: { userAgent: wechat, viewport: { width: 390, height: 844 },
    hasTouch: true }, keepWelcome: true, test: ({ page }) => guide(page) },
  { id: 'fullscreen-portrait-landscape', test: ({ page, row }) => fullscreen(page, row) },
  ...['500', 'timeout'].map(kind => ({
    id: 'api-' + kind, test: ({ page, row }) => fault(page, row, kind)
  })),
  ...Object.entries({
    long: '我今天想喝水，然后去洗手。'.repeat(100),
    punctuation: '！？……，；。！！',
    emoji: '🥤🙂🚽',
    rare: '我想找龘靐齉'
  }).map(([name, text]) => ({
    id: 'extreme-' + name,
    captureLastFrame: name === 'long',
    test: async ({ page, row }) => {
      const started = performance.now();
      await fillAndGenerate(page, text);
      if (name === 'long') {
        await check(page.getByText('一次说一句（最多 80 字），更方便 TA 看图。', { exact: true }))
          .toBeVisible({ timeout: 3000 });
        row.guardDurationMs = Math.round(performance.now() - started);
        await check(input(page)).toHaveValue(text);
        await check(results(page)).toBeHidden();
      }
      row.inputLength = (await input(page).inputValue()).length;
      await check(generate(page)).toBeEnabled({ timeout: 8000 });
      row.extremeResult = {
        reviewShown: await results(page).isVisible(),
        rows: await results(page).locator('.CommunicationSupportPanel__matchRow').count()
      };
      // Verify the complete local path is still operable after handling the extreme input.
      await check(page.locator('.CommunicationSupportPanel__tabs')).toBeVisible();
      await input(page).fill('想喝水');
      await generate(page).click();
      await check(results(page).locator('.CommunicationSupportPanel__matchPreview img').first()).toBeVisible();
    }
  })),
  { id: 'rapid-generation', test: async ({ page, row }) => {
    await fillAndGenerate(page, '我想喝水');
    const reviews = results(page).locator('.CommunicationSupportPanel__matchRow');
    await check(reviews.first()).toBeVisible();
    const tokens = reviews.locator('.CommunicationSupportPanel__token');
    const baseline = await tokens.allTextContents();
    // Synchronous consecutive DOM events exercise the same handler in one event-loop turn.
    await generate(page).evaluate(control => {
      control.click();
      control.click();
      control.click();
    });
    await check(generate(page)).toBeEnabled();
    await check(tokens).toHaveText(baseline);
    await check(results(page)).toHaveCount(1);
    row.baselineTokens = baseline;
  } }
];

module.exports = cases;
