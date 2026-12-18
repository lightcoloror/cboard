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

async function assertLastOutputCardVisible(page, label, row) {
  const last = output(page).last();
  await check(last).toHaveText(label);
  const geometry = () => last.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const scroll = node.closest('.Scroll__container').getBoundingClientRect();
    const actions = node.closest('.SymbolOutput').querySelector('.SymbolOutput__actions').getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(node);
    const content = text.getBoundingClientRect();
    const visible = rect.left >= scroll.left - 1 && rect.right <= scroll.right + 1 &&
      scroll.right <= actions.left + 1 && content.left >= rect.left - 1 && content.right <= rect.right + 1;
    return { visible, labelLeft: rect.left, labelRight: rect.right, scrollLeft: scroll.left,
      scrollRight: scroll.right, actionsLeft: actions.left, textLeft: content.left, textRight: content.right };
  });
  await check.poll(async () => (await geometry()).visible).toBe(true);
  row.outputGeometry = await geometry();
}

async function addSyntheticMilkAction(page) {
  // Stock boards have separate 喝 and 牛奶 cards. Add one local fixture for
  // the compound card in the reported sequence, then use the normal board UI.
  await check.poll(() => page.evaluate(async () => new Promise((resolve, reject) => {
    const open = indexedDB.open('cboard');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains('cboard_store')) {
        db.close();
        resolve(false);
        return;
      }
      const tx = db.transaction('cboard_store', 'readwrite');
      const store = tx.objectStore('cboard_store');
      const get = store.get('persist:root');
      get.onsuccess = () => {
        if (!get.result) return;
        const persisted = JSON.parse(get.result);
        const board = JSON.parse(persisted.board);
        const root = board.boards.find(item => item.id === 'root');
        root.tiles.unshift({ id: 'batch1-synthetic-milk-action', label: '喝牛奶',
          image: '/symbols/mulberry/milk.svg', backgroundColor: '#fff' });
        persisted.board = JSON.stringify(board);
        store.put(JSON.stringify(persisted), 'persist:root');
      };
      tx.oncomplete = () => { db.close(); resolve(Boolean(get.result)); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }))).toBe(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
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
  { id: 'nested-return-keeps-output', test: async ({ page, row }) => {
    await tapRootWater(page);
    const root = page.url();
    await enter(page, '食物');
    const parent = page.url();
    await enter(page, '汤');
    await returnToParent(page);
    await check(page).toHaveURL(parent);
    await check(output(page)).toHaveText(['我要喝水']);
    await returnToParent(page);
    await check(page).toHaveURL(root);
    await check(output(page)).toHaveText(['我要喝水']);
    row.returnJumps = 0;
  } },
  { id: 'stop-or-finish-local-clarification', test: async ({ page, row }) => {
    await addSyntheticMilkAction(page);
    let sentenceRequests = 0;
    page.on('request', request => {
      if (new URL(request.url()).pathname.endsWith('/gpt/communication/sentences')) sentenceRequests++;
    });
    await mode(page, 'express');
    await boardTile(page, '停止', false).click();
    await enter(page, '活动');
    await boardTile(page, '骑自行车', false).click();
    await boardTile(page, '去洗澡', false).click();
    await returnToParent(page);
    await boardTile(page, '喝牛奶', false).click();
    const labels = ['停止', '骑自行车', '去洗澡', '喝牛奶'];
    await check(output(page)).toHaveText(labels);
    await button(page, '确认或修改').click();
    await check(page.getByText('原图词 · 待澄清')).toBeVisible();
    const stop = button(page, '现在停止骑自行车，再去洗澡，再喝牛奶。');
    const finish = button(page, '先骑完自行车，再去洗澡，再喝牛奶。');
    const confirm = button(page, '确认此句');
    const replay = button(page, '全部重播');
    await check(stop).toBeVisible();
    await check(finish).toBeVisible();
    await check(confirm).toBeDisabled();
    await check(replay).toBeDisabled();
    await check(page.getByText('请先确认句子，再重播、收藏或分享。')).toBeVisible();
    await finish.click();
    await check(confirm).toBeEnabled();
    await check(replay).toBeDisabled();
    await confirm.click();
    await check(replay).toBeEnabled();
    await check(output(page)).toHaveText(labels);
    assert.equal(sentenceRequests, 0);
    row.sentenceRequests = sentenceRequests;
  } },
  ...[[360, 640], [390, 844]].map(([width, height]) => ({
    id: 'output-last-card-' + width,
    options: { viewport: { width, height }, hasTouch: true },
    test: async ({ page, row }) => {
      await tapRootWater(page);
      await boardTile(page, '停止', false).click();
      await enter(page, '活动');
      await boardTile(page, '骑自行车', false).click();
      await boardTile(page, '去洗澡', false).click();
      await check(output(page)).toHaveText(['我要喝水', '停止', '骑自行车', '去洗澡']);
      await assertLastOutputCardVisible(page, '去洗澡', row);
    }
  })),
  { id: 'native-chinese-speech', exclusiveAudio: true, test: async ({ page, row }) => {
    // Test the actual device API when this browser exposes a local Chinese voice.
    // The release gate separately exercises failure/recovery with a deterministic engine.
    await page.waitForFunction(() => window.speechSynthesis?.getVoices().length,
      undefined, { timeout: 3000 }).catch(error => {
      if (error.name !== 'TimeoutError') throw error;
    });
    const available = await page.evaluate(() => {
      const synth = window.speechSynthesis;
      if (!synth?.getVoices().some(voice => voice.localService && /^zh(?:-|$)/i.test(voice.lang)))
        return false;
      const speak = synth.speak.bind(synth);
      window.batchNativeSpeech = { completed: 0, localChinese: false, nativeEvents: [] };
      synth.speak = utterance => {
        window.batchNativeSpeech.localChinese =
          utterance.voice?.localService === true && /^zh(?:-|$)/i.test(utterance.voice.lang);
        for (const type of ['start', 'end', 'error']) {
          utterance.addEventListener(type, event => window.batchNativeSpeech.nativeEvents.push(event.error || event.type));
        }
        speak(utterance);
      };
      window.addEventListener('tuyujia-speech-succeeded', () => { window.batchNativeSpeech.completed++; });
      return true;
    });
    if (!available) {
      row.nativeSpeech = { status: 'unavailable', reason: 'no local Chinese voice' };
      return;
    }
    await button(page, '紧急求助').click();
    const dialog = page.getByRole('dialog', { name: '紧急求助' });
    await dialog.getByRole('button', { name: /^朗读紧急短句/ }).first().click();
    try {
      await check.poll(() => page.evaluate(() => window.batchNativeSpeech), { timeout: 12000 })
        .toEqual({ completed: 1, localChinese: true, nativeEvents: ['start', 'end'] });
      await check(page.getByText(/暂时无法播放声音/)).toHaveCount(0);
    } finally {
      row.nativeSpeech = await page.evaluate(() => window.batchNativeSpeech);
    }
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
