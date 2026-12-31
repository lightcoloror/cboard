const assert = require('node:assert/strict');
const path = require('node:path');
const { inspectActionLabel } = require('../helpers/click-hit-area.cjs');
const { persistAuthenticatedUser } = require('../../tests/offline/helpers/authentication.js');
const { back, boardTile, button, check, clearSentence, enter, expandSentenceTools,
  generate, input, mode, openBoard, openBoardMenu, openCandidates,
  output, results, returnToParent, showInput } = require('../helpers/board-navigator.cjs');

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

async function hitInViewport(locator) {
  return locator.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return rect.x >= 0 && rect.y >= 0 && rect.right <= window.innerWidth &&
      rect.bottom <= window.innerHeight && node.contains(hit);
  });
}

async function swipeTiles(page, tiles, distance) {
  const { x, y, width, height } = await tiles.boundingBox();
  assert(height > Math.abs(distance) + 12, '滑动范围超过图卡视口');
  const client = await page.context().newCDPSession(page);
  try {
    const startY = Math.round(y + (distance > 0 ? height - 6 : 6));
    const points = Array.from({ length: 7 }, (_, step) => ({
      x: Math.round(x + width / 2), y: Math.round(startY - distance * step / 6)
    }));
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [points[0]] });
    for (const point of points.slice(1)) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
    }
    // Let the finger come to rest before lifting so the next gesture starts without a fling.
    await page.waitForTimeout(150);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await client.detach();
  }
}

async function collapsePatientTabs({ page, row, outputDir }) {
  await tapRootWater(page);
  await enter(page, '活动');
  const grid = page.locator('.Board__tiles');
  const board = page.locator('.Board');
  const header = page.locator('header.Board__zoneABar');
  const bar = page.locator('.Board__output');
  const emergencyButton = button(page, '紧急求助');
  const menu = page.getByRole('button', { name: /^更多菜单/ });
  const switchControl = page.locator('#boardCoreModeSwitch');
  const layout = () => grid.evaluate(node => {
    const board = node.closest('.Board');
    const box = node.getBoundingClientRect();
    const tile = node.querySelector('.react-grid-item').getBoundingClientRect();
    return {
      gridHeight: node.clientHeight,
      visibleHeight: Math.min(window.innerHeight, box.bottom) - Math.max(0, box.top),
      scrollTop: node.scrollTop,
      maxTop: node.scrollHeight - node.clientHeight,
      tileHeight: tile.height,
      tileWidth: tile.width,
      boardTop: board.scrollTop,
      horizontalOverflow: [document.scrollingElement, board, node].map(el => el.scrollWidth - el.clientWidth)
    };
  });
  const screenshot = async state => {
    const file = 'screenshots/' + row.id + '-' + state + '.png';
    await page.screenshot({ path: path.join(outputDir, file), animations: 'disabled' });
    return file;
  };
  // The unified single-row top bar has no pull handle or separate second row.
  await check(board).toHaveClass(/Board--simpleBar/);
  await check(page.locator('.Board__zoneA')).toHaveCount(0);
  await check(page.locator('.Board__expandTopCue')).toHaveCount(0);
  await check(page.locator('.CommunicationSupportPanel__tabs')).toBeHidden();
  await check(page.locator('.Board__zoneC')).toBeHidden();
  await check(page.locator('.WeChatGuidance__banner')).toBeHidden();
  await check.poll(async () => (await layout()).scrollTop).toBe(0);
  await check.poll(() => grid.locator('.react-grid-item').evaluateAll(nodes => {
    const firstRow = nodes.slice(0, 3).map(node => node.getBoundingClientRect().top);
    return firstRow.length === 3 && firstRow.every(top => top === firstRow[0]);
  })).toBe(true);
  if (await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    await check(header).toHaveCSS('transition-duration', '0s');
  }
  const before = await layout();
  assert(before.maxTop > 120, '测试图板没有足够滚动内容');
  const headerBefore = (await header.boundingBox()).height;
  const pinned = [emergencyButton, menu, back(page), button(bar, '删一个')];
  const initial = await Promise.all(pinned.map(control => control.boundingBox()));
  for (const box of initial) assert(box.width >= 56 && box.height >= 56);
  row.beforeScreenshot = await screenshot('before');
  await swipeTiles(page, grid, 110);
  await check.poll(async () => (await layout()).scrollTop).toBeGreaterThan(32);
  await check(board).toHaveClass(/Board--auxiliaryCollapsed/);
  await check.poll(() => header.evaluate(node => {
    const h = node.getBoundingClientRect().height;
    return h >= 44 && h <= 48;
  })).toBe(true);
  const after = await layout();
  const headerAfter = (await header.boundingBox()).height;
  assert(headerAfter >= 44 && headerAfter <= 48, '微缩顶栏高度超出预期: ' + headerAfter);
  assert.deepEqual(after.horizontalOverflow, [0, 0, 0]);
  assert.equal(after.boardTop, 0);
  assert(after.visibleHeight >= before.visibleHeight);
  assert.equal(after.tileHeight, before.tileHeight);
  assert.equal(after.tileWidth, before.tileWidth);
  for (const control of [menu, switchControl, emergencyButton, back(page), button(bar, '删一个'), output(page).first()]) {
    assert.equal(await hitInViewport(control), true, '微缩后常驻控件被遮挡或移出视口');
  }
  await check(output(page)).toHaveText(['我要喝水']);
  row.afterScreenshot = await screenshot('after');
  row.patientScroll = { before, after, headerBefore, headerAfter };
  await emergencyButton.tap();
  const dialog = page.getByRole('dialog', { name: '紧急求助' });
  await check(dialog).toBeVisible();
  await button(dialog, '返回沟通').tap();
  await check(dialog).toBeHidden();
  await check(output(page)).toHaveText(['我要喝水']);

  // Returning to the top smoothly restores the comfortable 56px header.
  await grid.evaluate(node => { node.scrollTop = 0; });
  await check(board).not.toHaveClass(/Board--auxiliaryCollapsed/);
  await check.poll(async () => Math.round((await header.boundingBox()).height)).toBe(Math.round(headerBefore));

  // Expanded tools reuse the same unified single-row micro-shrinking header.
  await expandSentenceTools(page);
  await check(page.locator('.Board__zoneA')).toHaveCount(0);
  await check(page.locator('.Board__expandTopCue')).toHaveCount(0);
  await check.poll(async () => (await layout()).scrollTop).toBe(0);
  const expanded = await layout();
  const height = (await header.boundingBox()).height;
  assert(before.visibleHeight > expanded.visibleHeight);
  await swipeTiles(page, grid, 110);
  await check(board).toHaveClass(/Board--auxiliaryCollapsed/);
  await check(menu).toBeVisible();
  await check(switchControl).toBeVisible();
  await check.poll(() => header.evaluate(node => {
    const h = node.getBoundingClientRect().height;
    return h >= 44 && h <= 48;
  })).toBe(true);
  const collapsed = await layout();
  const compactHeight = (await header.boundingBox()).height;
  const gainedPx = collapsed.visibleHeight - expanded.visibleHeight;
  assert(gainedPx >= 0 && Math.abs(gainedPx - (height - compactHeight)) <= 2);
  assert.equal(collapsed.tileWidth, expanded.tileWidth);
  assert.equal(collapsed.tileHeight, expanded.tileHeight);
  assert.deepEqual(collapsed.horizontalOverflow, [0, 0, 0]);
  for (const control of [menu, switchControl, emergencyButton, back(page), button(bar, '删一个'), button(bar, '更多句子操作')]) {
    assert.equal(await hitInViewport(control), true, '微缩后常驻控件不可用');
  }
  row.scrollCollapse = { expanded, collapsed, height, compactHeight, gainedPx };
  const positionsAfterCollapse = () => Promise.all(
    [menu, switchControl, emergencyButton, back(page), bar].map(control => control.boundingBox())
  );
  const fixed = await positionsAfterCollapse();
  await grid.evaluate(node => { node.scrollTop += 30; });
  await check.poll(async () => (await layout()).scrollTop).toBeGreaterThan(collapsed.scrollTop);
  assert.deepEqual(await positionsAfterCollapse(), fixed);
  await grid.evaluate(node => { node.scrollTop = 0; });
  await check(board).not.toHaveClass(/Board--auxiliaryCollapsed/);
  await check.poll(async () => Math.round((await header.boundingBox()).height)).toBe(Math.round(height));
  await mode(page, 'receive');
  await check(page.locator('.Board--receiveMode')).toBeVisible();
  await mode(page, 'express');
  await check(page.locator('.Board--expressMode')).toBeVisible();
  await returnToParent(page);
  await check(menu).toBeVisible();
  await check(back(page)).toBeHidden();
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
  const intro = page.locator('.BoardTour[data-step="first"]');
  const family = page.locator('.BoardTour[data-step="family"]');
  const banner = page.locator('.WeChatGuidance__banner');
  await check(page.getByRole('dialog')).toHaveCount(0);
  await check(intro).toBeVisible();
  await check(intro.getByRole('button')).toHaveCount(2);
  assert.equal(await hittable(page.locator('.Tile--guide')), true, '首卡被提示遮挡');
  await button(intro, '先不用了').click();
  await check(intro).toHaveCount(0);
  await mode(page, 'receive');
  await check(banner).toBeVisible();
  assert.equal(await hittable(button(banner, '关闭微信提示')), true, '微信提示不可操作');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await check(page.locator('.Board--receiveMode')).toBeVisible();
  await check(intro).toHaveCount(0);
  await check(banner).toBeVisible();
  const menu = await openBoardMenu(page);
  await menu.getByRole('button', { name: /^怎么用/ }).click();
  await check(family).toBeVisible();
  assert.equal(await hittable(button(family, '示范给他看')), true, '重播入口被微信提示遮挡');
  await button(family, '先不用了').click();
  await mode(page, 'receive');
  await button(banner, '关闭微信提示').click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await check(page.locator('.Board--receiveMode')).toBeVisible();
  await check(banner).toHaveCount(0);
  await check(intro).toHaveCount(0);
}

async function fullscreen(page, row) {
  await page.setViewportSize({ width: 390, height: 844 });
  await fillAndGenerate(page, '想喝水');
  const full = results(page).getByRole('button', { name: /^(全屏展示|确认并全屏播报)$/ });
  await full.click();
  const dialog = page.getByRole('dialog', { name: '大字给 TA 看' });
  await check(dialog).toBeVisible();
  row.viewports = [];
  for (const size of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(size);
    await check(dialog).toContainText('想喝水');
    const measure = () => dialog.evaluate(node => {
      const rect = node.getBoundingClientRect();
      return {
        fits: rect.x >= -1 && rect.y >= -1 && rect.right <= window.innerWidth + 1 && rect.bottom <= window.innerHeight + 1,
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
  // Redux restores the fixture from IndexedDB after DOMContentLoaded. Wait
  // for this actual card before mode() probes the current vs. legacy controls.
  await check(boardTile(page, '喝牛奶', false)).toBeVisible();
}

async function commonActionTextHitArea({ page, row }) {
  const menu = page.getByRole('dialog', { name: '更多功能与设置' });
  const menuContent = menu.locator('.ExpressImeDrawer__navbarBox');
  const header = page.locator('.Board__zoneABar');
  const board = page.locator('.Board');
  const actions = new Set();
  const verified = new Set();
  const openMenu = () => openBoardMenu(page);

  async function point(scope, text) {
    const label = scope.getByText(text, { exact: true });
    await check(label).toBeVisible();
    await label.scrollIntoViewIfNeeded();
    const bounds = await label.boundingBox();
    assert(bounds && bounds.width && bounds.height, text + ' 没有可见边界');
    // Use the text Range, since an element's bounds can include its start icon.
    const hit = await label.evaluate(inspectActionLabel, text);
    assert(!hit.error, text + ' ' + hit.error);
    assert(hit.x >= bounds.x && hit.x <= bounds.x + bounds.width &&
      hit.y >= bounds.y && hit.y <= bounds.y + bounds.height, text + ' 文字中心不在边界内');
    return hit;
  }

  async function scan(scope) {
    const labels = await scope.evaluate(root => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const visible = new Set();
      let node;
      while ((node = walker.nextNode())) {
        const label = node.textContent.trim().replace(/\s+/g, ' ');
        if (!label) continue;
        const element = node.parentElement;
        if (element.closest('details:not([open])')) continue;
        const control = element.closest('button, a, [role="button"], [role="menuitem"]');
        if (control ? !control.querySelector('svg, img, [role="img"]') :
          element.closest('h1, h2, h3, h4, h5, h6, [role="heading"], summary, p, strong')) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        if (getComputedStyle(node.parentElement).visibility === 'visible' &&
          Array.from(range.getClientRects()).some(rect => rect.width && rect.height)) visible.add(label);
      }
      return [...visible];
    });
    assert(labels.length, '未找到可见操作标签');
    for (const label of labels) {
      await point(scope, label);
      actions.add(label);
    }
  }

  async function clickText(scope, text) {
    const { x, y, disabled } = await point(scope, text);
    assert(!disabled, text + ' 操作已禁用');
    await page.mouse.click(x, y);
    verified.add(text);
  }

  await scan(header);
  await mode(page, 'receive');
  await check(board).toHaveClass(/Board--receiveMode/);
  await mode(page, 'express');
  await check(board).toHaveClass(/Board--expressMode/);
  await clickText(header, '紧急求助');
  const dialog = page.getByRole('dialog', { name: '紧急求助' });
  await check(dialog).toBeVisible();
  await clickText(dialog, '返回');
  await check(dialog).toBeHidden();
  const guide = page.locator('.BoardTour[data-step="family"]');
  await openMenu();
  await check(menu).toBeVisible();
  await scan(menuContent);
  await check(button(menu, '返回上级图板')).toBeDisabled();
  await clickText(menu, '怎么用（三步入门）');
  await check(guide).toBeVisible();
  await button(guide, '先不用了').click();
  await openMenu();
  await clickText(menu, '照护资料与历史管理');
  const management = page.getByRole('dialog').filter({ has: button(page, '返回沟通') });
  await check(management).toBeVisible();
  await button(management, '返回沟通').click();
  await check(management).toBeHidden();

  await openMenu();
  await clickText(menuContent, '账户');
  await check(page.getByText(/用户资料已被锁定|User Profile is locked/)).toBeVisible();
  await button(menu, '关闭更多菜单').click();
  await enter(page, '食物');
  await openMenu();
  await clickText(menuContent, '返回上级图板');
  await check(page).toHaveURL(/\/board\/root$/);

  await openMenu();
  for (let press = 0; press < 4; press++) await clickText(menuContent, '解锁');
  const continueEditing = page.getByRole('button', { name: /继续编辑|Continue editing/ });
  const unlockDialog = page.getByRole('dialog').filter({ has: continueEditing });
  await continueEditing.click();
  await check(unlockDialog).toBeHidden();
  await check(board).not.toHaveClass(/is-locked/);
  await check(menu).toBeVisible();
  await scan(menuContent);
  // The child-proof lock ignores clicks for one second after unlocking.
  await page.waitForTimeout(1100);
  await clickText(menuContent, '锁定');
  await check(board).toHaveClass(/is-locked/);
  for (let press = 0; press < 4; press++) await clickText(menuContent, '解锁');
  await check(board).not.toHaveClass(/is-locked/);

  await clickText(menuContent, '全屏');
  await check.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
  await clickText(menuContent, '退出全屏');
  await check.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
  await clickText(menuContent, '打印图板');
  const printDialog = page.locator('[role="dialog"]').filter({ hasText: /打印当前|下载当前/ }).last();
  await check(printDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await check(printDialog).toBeHidden();
  await clickText(menuContent, '分享图板');
  const shareDialog = page.locator('.ShareDialog__container');
  await check(shareDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await check(shareDialog).toBeHidden();
  await clickText(menuContent, '设置');
  await check(page).toHaveURL(/\/settings(?:\/|$)/);
  await page.goBack();
  await openMenu();
  for (let press = 0; press < 4 && await menuContent.getByText('解锁', { exact: true }).isVisible(); press++) {
    await clickText(menuContent, '解锁');
  }
  await clickText(menuContent, '帮助');
  await check(page).toHaveURL(/\/settings\/help$/);
  await openBoard(page);
  await openMenu();
  await clickText(menu, '听数字（价格/数量）');
  await check(page).toHaveURL(/\/listen-numbers(?:\/|$)/);
  assert.deepEqual([...actions].filter(label => !verified.has(label)), [], '新操作缺少点击后结果验证');
  row.verifiedActionLabels = [...verified];
}

const cases = [
  { id: 'common-action-text-hit-area', test: commonActionTextHitArea },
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
    await button(bar, '删一个').click();
    await check(output(page)).toHaveText(['我要喝水']);
    await clearSentence(page);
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
    const dialog = await openCandidates(page);
    const original = dialog.locator('.ExpressImeCandOrigStrip .ExpressImeOrigChip > span');
    await check(original).toHaveText(labels);
    const stop = button(dialog, '现在停止骑自行车，再去洗澡，再喝牛奶。');
    const finish = button(dialog, '先骑完自行车，再去洗澡，再喝牛奶。');
    const confirm = dialog.locator('article').filter({ hasText: '先骑完自行车' })
      .getByRole('button', { name: '就是这句' });
    const replay = button(dialog, '播报这句');
    await check(stop).toHaveAttribute('aria-pressed', 'false');
    await check(finish).toHaveAttribute('aria-pressed', 'false');
    await check(dialog.getByText('可能意思 · 待澄清')).toHaveCount(2);
    assert.notEqual(await stop.locator('img').first().getAttribute('src'),
      await finish.locator('img').first().getAttribute('src'));
    await check(confirm).toBeDisabled();
    await check(replay).toHaveCount(0);
    await finish.click();
    await check(finish).toHaveAttribute('aria-pressed', 'true');
    await check(confirm).toBeEnabled();
    await check(replay).toHaveCount(0);
    await confirm.click();
    await check(dialog.getByRole('region', { name: '已锁定确认句' }))
      .toContainText('先骑完自行车，再去洗澡，再喝牛奶。');
    await check(replay).toBeEnabled();
    await button(dialog, '返回').click();
    await check(output(page)).toHaveText(labels);
    assert.equal(sentenceRequests, 0);
    row.sentenceRequests = sentenceRequests;
  } },
  ...[[360, 640], [390, 844]].map(([width, height]) => ({
    id: 'patient-scroll-collapse-' + width,
    options: {
      viewport: { width, height }, hasTouch: true,
      ...(width === 360 ? { userAgent: wechat } : { reducedMotion: 'reduce' })
    },
    test: collapsePatientTabs
  })),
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
  {
    id: 'first-tap-stalled-cache', keepWelcome: true, exclusiveAudio: true,
    options: { viewport: { width: 390, height: 844 }, hasTouch: true },
    test: async ({ page, row }) => {
      const intro = page.locator('.BoardTour[data-step="first"]');
      const card = page.locator('.Tile--guide');
      await check(page.getByRole('dialog')).toHaveCount(0);
      await check(intro).toBeVisible();
      await check(card).toHaveCount(1);
      await check(output(page)).toHaveCount(0);
      const label = await card.locator('.Symbol__label').textContent();
      const targets = page.locator('.BoardTour button:visible, .Board__zoneABar button:visible, .Tile--guide');
      row.tapTargets = await targets.evaluateAll(nodes => nodes.map(el => {
        const { width, height } = el.getBoundingClientRect();
        return [width, height];
      }));
      assert(row.tapTargets.length === 5 && row.tapTargets.every(([w, h]) => w >= 56 && h >= 56));
      // Stall the cache only. Responses and speech completion are real.
      await page.evaluate(() => {
        window.firstTapProbe = { lookups: 0, finished: 0, failed: 0 };
        const read = window.caches.match.bind(window.caches);
        window.caches.match = (url, ...options) => {
          if (!String(url).includes('/audio/zh-CN/')) return read(url, ...options);
          window.firstTapProbe.lookups++;
          return new Promise(() => {});
        };
        window.addEventListener('tuyujia-speech-succeeded', () => window.firstTapProbe.finished++);
        window.addEventListener('tuyujia-speech-failed', () => window.firstTapProbe.failed++);
      });
      await card.tap();
      await check(output(page)).toHaveText([label]);
      await check(intro).toHaveCount(0, { timeout: 8000 });
      row.playback = await page.evaluate(() => window.firstTapProbe);
      assert(row.playback.lookups > 0, '没有命中缓存阻塞注入');
      assert.equal(row.playback.finished, 1);
      assert.equal(row.playback.failed, 0);
      await openBoard(page, { dismissWelcome: false });
      await check(intro).toHaveCount(0);
      // A successful onboarding tap completes the tutorial only. It must
      // not confirm the user's entire draft or silently discard the card.
      const resume = page.getByRole('dialog', { name: /未完成的表达/ });
      await resume.getByRole('button', { name: /^继续这句/ }).tap();
      await check(resume).toBeHidden();
      await check(output(page)).toHaveText([label]);
      await button(page, '怎么用 / 家属 30 秒上手').tap();
      await check(button(page, '示范给他看')).toBeVisible();
    }
  },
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
    await dialog.getByRole('button', { name: /^显示并朗读紧急短句/ }).first().click();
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
  ...require('./batch2.cjs'),
  ...require('./batch4-offline-and-gate.cjs'),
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
      await check(button(page, '他点图，帮他说')).toBeVisible();
      await check(page.locator('.Board--receiveMode')).toBeVisible();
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
