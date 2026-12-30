import { expect, test } from '@playwright/test';
import { activate, blockRemoteHttpRequests } from './helpers/communicationSupport';
import {
  boardTile, button, generate, input, mode, output, results, showInput, welcome
} from '../../e2e/helpers/board-navigator.cjs';

const id = 'w21-local-only';
const label = '本机测试卡';

test('W21 communication cards paint before the main stylesheet is available', async ({ page, context }) => {
  await blockRemoteHttpRequests(context);
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  let held = false;
  await context.route('**/static/css/main.*.css', async route => {
    held = true;
    await waiting;
    await route.continue();
  });
  try {
    await page.goto('/board/root', { waitUntil: 'commit' });
    await expect.poll(() => held).toBe(true);
    await expect(page.locator('#startup strong')).toHaveText(['是', '不是', '等一下', '帮帮我']);
    await expect.poll(() => page.evaluate(() =>
      performance.getEntriesByName('first-contentful-paint').length
    )).toBeGreaterThan(0);
    await expect(page.locator('#startup')).toBeVisible();
  } finally { release(); }
  await expect(page.locator('.Board__coreModeSwitch')).toBeVisible();
  await expect(page.locator('#startup')).toBeHidden();
});

// Use the actual origin and store in this disposable browser context. The
// keeper is a JSON document, with no application or Redux writer running.
function readCard(keeper, insert = false) {
  return keeper.evaluate(({ id, label, insert }) => new Promise((resolve, reject) => {
    const open = indexedDB.open('cboard');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('cboard_store', insert ? 'readwrite' : 'readonly');
      const store = tx.objectStore('cboard_store');
      const request = store.get('persist:root');
      let matches;
      request.onsuccess = () => {
        const data = JSON.parse(request.result);
        const board = JSON.parse(data.board);
        const root = board.boards.find(b => b.id === 'root');
        if (insert) {
          root.tiles.unshift({ id, label, image: '/symbols/mulberry/milk.svg', backgroundColor: '#fff' });
          data.board = JSON.stringify(board);
          store.put(JSON.stringify(data), 'persist:root');
        }
        matches = root.tiles.filter(t => t.id === id).map(t => t.label);
      };
      tx.oncomplete = () => { db.close(); resolve(matches); };
      tx.onabort = () => { db.close(); reject(tx.error || new Error('Board read failed')); };
    };
  }), { id, label, insert });
}

async function waitForBoard(page) {
  await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.Board__coreModeSwitch')).toBeVisible();
  const start = button(welcome(page), '开始使用');
  if (await start.isVisible()) await start.click();
  await expect(page.locator('.App__offlineStatus')).toHaveAttribute(
    'data-offline-status', 'ready', { timeout: 90000 }
  );
  expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
}

for (const failFirstRead of [false, true]) {
  test('W21 offline reopen preserves a local-only tile, failed read=' + failFirstRead, async ({
    page, context
  }, info) => {
    const touch = info.project.name.startsWith('mobile-');
    await blockRemoteHttpRequests(context);
    await waitForBoard(page);
    const keeper = await context.newPage();
    await keeper.goto('/version.json');
    await page.close();
    expect(await readCard(keeper, true)).toEqual([label]);
    await context.setOffline(true);
    // Blocking transport and navigator.onLine are independent on some
    // Chromium versions. Cover both stale-online and explicit offline hints.
    await context.addInitScript(offline => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: !offline });
    }, failFirstRead);
    if (failFirstRead) {
      const interrupted = await context.newPage();
      await interrupted.addInitScript(() => {
        const original = IDBObjectStore.prototype.get;
        IDBObjectStore.prototype.get = function(key) {
          if (key === 'persist:root') throw new DOMException('Synthetic failure', 'AbortError');
          return original.apply(this, arguments);
        };
      });
      await waitForBoard(interrupted);
      await expect(interrupted.getByRole('alert').filter({ hasText: '已暂停保存' })).toBeVisible();
      await mode(interrupted, 'express');
      await activate(boardTile(interrupted, '是', false), touch);
      await expect(output(interrupted)).toHaveText(['是']);
      await interrupted.close();
      expect(await readCard(keeper)).toEqual([label]);
    }
    const reopened = await context.newPage();
    await waitForBoard(reopened);
    expect(await reopened.evaluate(() =>
      fetch('/w21-uncached-proof').then(() => false, () => true))).toBe(true);
    expect(await reopened.evaluate(() => navigator.onLine)).toBe(!failFirstRead);
    await mode(reopened, 'express');
    // Sentence history is independent of the board store. Do not clear a
    // phrase the user entered while recovery was pending.
    const prior = failFirstRead ? ['是'] : [];
    await expect(output(reopened)).toHaveText(prior);
    await activate(boardTile(reopened, label, false), touch);
    await expect(output(reopened)).toHaveText([...prior, label]);
    const expand = reopened.getByRole('button', { name: /展开顶栏/ });
    if (await expand.isVisible()) await activate(expand, touch);
    await mode(reopened, 'receive');
    await showInput(reopened);
    await input(reopened).fill('请喝水');
    await activate(generate(reopened), touch);
    await expect(results(reopened)).toBeVisible();
    await expect.poll(() => results(reopened).locator('.CommunicationSupportPanel__matchPreview img')
      .evaluateAll(images => images.length > 0 && images.every(image => image.complete && image.naturalWidth > 0))
    ).toBe(true);
    await reopened.close();
    expect(await readCard(keeper)).toEqual([label]);
    await keeper.close();
  });
}
