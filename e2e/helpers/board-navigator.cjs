const { expect } = require('@playwright/test');

const check = expect.configure({ timeout: 2500 });
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const welcome = page => page.getByRole('dialog', { name: '欢迎使用图语家' });
const back = page => button(page, '返回上一级').or(button(page, '← 返回'));
const output = page => page.locator('.Board__output .Symbol__label');
const results = page => page.locator('.CommunicationSupportPanel__results');
const input = page => page.locator('#receiver-input');
const generate = page => page.locator('.CommunicationSupportPanel__matchButton');
const modeSwitch = page => page.locator('.Board__coreModeSwitch');

async function openBoard(page, { dismissWelcome = true } = {}) {
  await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
  await check(modeSwitch(page).or(page.locator('.Board__directionBtn')).or(
    page.locator('.CommunicationSupportPanel__tabs:visible')).first()).toBeVisible();
  if (!dismissWelcome) return;
  const intro = page.locator('.BoardTour[data-step="first"]');
  if (await intro.isVisible()) {
    await button(intro, '先不用了').click();
    await check(intro).toHaveCount(0);
  }
  const start = button(welcome(page), '开始使用');
  if (await start.isVisible()) {
    await start.click();
    await check(welcome(page)).toBeHidden();
  }
  const oldTour = page.locator('[data-test-id="button-skip"]:visible');
  if (await oldTour.isVisible()) await oldTour.click();
}

async function mode(page, name) {
  const direction = page.locator('.Board__directionBtn');
  if (await direction.isVisible()) {
    const active = page.locator('.Board--' + name + 'Mode');
    if (!await active.isVisible()) await direction.click();
    await check(active).toBeVisible();
    return;
  }
  const segment = modeSwitch(page).locator(`[data-switch-key="${name}"]`);
  if (await segment.isVisible()) {
    if (await segment.evaluate(node => node.classList.contains('is-inactive'))) {
      await segment.click();
    }
    await check(segment).toHaveClass(/is-active/);
    return;
  }
  const nav = page.getByRole('navigation', { name: '沟通方式' });
  await button(nav, name === 'receive' ? '我说，出图给 TA 看' : 'TA 点图，帮 TA 说').click();
  const onboarding = page.getByRole('dialog', { name: '双向沟通 · 第一次使用' });
  const start = button(onboarding, '开始使用');
  if (await start.isVisible()) await start.click();
}

async function showInput(page) {
  if (!await input(page).isVisible()) await button(page, '改用打字').click();
  await check(input(page)).toBeVisible();
}

async function textToTiles(page, sentence, row, resolveTileId, enterText = (field, text) => field.fill(text)) {
  await mode(page, 'receive');
  await showInput(page);
  await enterText(input(page), sentence);
  const started = performance.now();
  try {
    await generate(page).click();
    await check(results(page)).toBeVisible();
    const previews = results(page).locator('.CommunicationSupportPanel__matchRow .CommunicationSupportPanel__matchPreview');
    await check(previews.first()).toBeVisible();
    // Symbols initially render without an img while the local image cache resolves.
    // Wait once for the collection to settle, then preserve every failed image.
    const symbols = previews.locator('.Symbol');
    if (await symbols.count()) {
      await page.waitForFunction(() => [...document.querySelectorAll(
        '.CommunicationSupportPanel__matchRow .CommunicationSupportPanel__matchPreview .Symbol'
      )].every(node => node.querySelector('img')?.complete), undefined, { timeout: 2500 }).catch(error => {
        if (error.name !== 'TimeoutError') throw error;
      });
    }
    row.receiverRows = await previews.evaluateAll(nodes => nodes.map(node => {
      const symbol = node.querySelector('.Symbol');
      const img = symbol?.querySelector('img');
      return {
        tileId: node.getAttribute('data-tile-id') || symbol?.getAttribute('data-tile-id') || null,
        label: symbol?.querySelector('.Symbol__label')?.textContent?.trim() || null,
        imgSrc: img?.currentSrc || img?.getAttribute('src') || null,
        assetPath: symbol?.getAttribute('image') || null,
        naturalWidth: img?.naturalWidth || 0,
        token: node.closest('.CommunicationSupportPanel__matchRow')?.querySelector('.CommunicationSupportPanel__token')?.textContent?.trim(),
        isTile: Boolean(symbol)
      };
    }));
    row.tiles = row.receiverRows.filter(item => item.isTile).map(({ isTile, ...tile }) => ({
      ...tile,
      tileId: tile.tileId || resolveTileId(tile)
    }));
  } finally {
    row.durationMs = Math.round(performance.now() - started);
  }
}

function boardTile(page, label, folder) {
  return page.locator(folder ? 'button.Tile.Tile--folder:visible' : 'button.Tile:not(.Tile--folder):visible')
    .filter({ has: page.getByText(label, { exact: true }) });
}

async function changeBoard(page, control) {
  const previous = page.url();
  // Wait for the actual board route before looking for a label that may exist on both boards.
  await Promise.all([
    page.waitForURL(url => url.href !== previous, { timeout: 2500, waitUntil: 'commit' }),
    control.click()
  ]);
  await check(page.locator('button.Tile:visible').first()).toBeVisible();
}

// Real taps on the same tile are deduplicated for 350 ms by default.
// Leave one frame of margin on deliberate revisits only. Never disable the
// accessibility setting or retry a click whose outcome is unknown.
const recentTaps = new WeakMap();
async function deliberateTap(page, label, folder, activate) {
  const times = recentTaps.get(page) || new Map();
  recentTaps.set(page, times);
  const key = JSON.stringify([page.url(), folder, label]);
  if (times.has(key)) {
    const remaining = 370 - (performance.now() - times.get(key));
    if (remaining > 0) await page.waitForTimeout(Math.ceil(remaining));
  }
  await activate();
  times.set(key, performance.now());
}

const enter = (page, label) => deliberateTap(page, label, true,
  () => changeBoard(page, boardTile(page, label, true)));
const returnToParent = page => changeBoard(page, back(page));

async function inventory(page, maxDepth, locations, info) {
  await openBoard(page);
  await mode(page, 'express');
  await check(page.locator('button.Tile:visible').first()).toBeVisible();

  async function restoreBoard(path, ancestry) {
    if (page.url() === ancestry.at(-1)) return;
    if (page.url() !== ancestry[0]) {
      await openBoard(page);
      await mode(page, 'express');
    }
    for (const folder of path) await enter(page, folder);
    await check(page).toHaveURL(ancestry.at(-1));
  }

  async function visit(path, ancestry) {
    info.boards++;
    const tiles = await page.locator('button.Tile:visible').evaluateAll(nodes => nodes.map(node => ({
      label: node.querySelector('.Symbol__label')?.textContent?.trim(),
      assetPath: node.querySelector('.Symbol')?.getAttribute('image'),
      folder: node.classList.contains('Tile--folder')
    })));
    for (const { label, assetPath, folder } of tiles) {
      if (!label || folder) continue;
      if (!locations.has(label)) locations.set(label, []);
      locations.get(label).push({ path, assetPath });
    }
    if (path.length >= maxDepth) return;
    for (const label of new Set(tiles.filter(tile => tile.folder && tile.label).map(tile => tile.label))) {
      try {
        await enter(page, label);
        const route = page.url();
        if (!ancestry.includes(route)) await visit([...path, label], [...ancestry, route]);
        await returnToParent(page);
        if (page.url() !== ancestry.at(-1)) {
          info.returnJumps.push({ path: [...path, label], expectedParent: ancestry.at(-1), destination: page.url() });
        }
      } catch (error) {
        info.folderErrors.push({ path: [...path, label], error: error.message });
      }
      // Restore after a recorded failure so the report covers all siblings.
      await restoreBoard(path, ancestry);
    }
  }
  await visit([], [page.url()]);
}

function locationFor(locations, label, assetPath) {
  const choices = [...(locations.get(label) || [])].sort((a, b) => a.path.length - b.path.length);
  return (assetPath && choices.find(choice => choice.assetPath === assetPath)) || choices[0];
}

async function openBoardMenu(page) {
  const menu = page.getByRole('dialog', { name: '更多功能与设置' });
  if (!await menu.isVisible()) {
    await page.getByRole('button', { name: /^更多菜单/ }).click();
    await check(menu).toBeVisible();
  }
  return menu;
}

// The initial patient screen keeps only the actions needed to speak.
// Exercise the same opt-in entry that a partner sees, preserving the draft.
async function expandSentenceTools(page) {
  if (!await page.locator('.Board--simpleBar').isVisible()) return;
  const menu = await openBoardMenu(page);
  await menu.getByRole('button', { name: /^展开句子工具/ }).click();
  await check(menu).toBeHidden();
  await check(page.locator('.Board--simpleBar')).toHaveCount(0);
  await check(button(page, '更多句子操作')).toBeVisible();
}

async function openCandidates(page) {
  await expandSentenceTools(page);
  await button(page, '整理成句').click();
  const dialog = page.getByRole('dialog', { name: '整理成一句话', exact: true });
  await check(dialog.locator('.ExpressImeCandText').first()).toBeVisible();
  return dialog;
}

async function openSentenceActions(page) {
  if (!await button(page, '更多句子操作').isVisible()) await expandSentenceTools(page);
  await button(page, '更多句子操作').click();
  const sheet = page.getByRole('dialog', { name: '更多句子操作' });
  await check(sheet).toBeVisible();
  return sheet;
}

async function clearSentence(page) {
  const sheet = await openSentenceActions(page);
  await sheet.getByRole('button', { name: /^清空整句话/ }).click();
  await button(page, '确认清空').click();
  await check(output(page)).toHaveCount(0);
}

async function tapSequence(page, steps, row) {
  await mode(page, 'express');
  await check(back(page)).toBeHidden();
  row.navigation = [];
  const started = performance.now();
  try {
    for (const { label, path, assetPath } of steps) {
      const attempt = { label, path: path ?? null, hops: 0, reached: false };
      row.navigation.push(attempt);
      if (!path) continue;
      let depth = 0;
      try {
        for (const folder of path) {
          await enter(page, folder);
          depth++;
          attempt.hops++;
          await check(back(page)).toBeVisible();
        }
        const choices = boardTile(page, label, false);
        let tile = choices;
        if (await choices.count() > 1 && assetPath) {
          const matching = await choices.evaluateAll((nodes, image) => nodes.findIndex(node =>
            node.querySelector('.Symbol')?.getAttribute('image') === image), assetPath);
          if (matching >= 0) tile = choices.nth(matching);
        }
        attempt.assetPath = await tile.locator('.Symbol').getAttribute('image');
        await deliberateTap(page, label, false, () => tile.click());
        attempt.reached = true;
      } catch (error) {
        attempt.error = error.message;
      } finally {
        while (depth > 0 && await back(page).isVisible()) {
          await returnToParent(page);
          attempt.hops++;
          depth--;
        }
        await check(back(page)).toBeHidden();
      }
    }
    const expectedOutput = row.navigation.filter(item => item.reached).map(item => item.label);
    await check(output(page)).toHaveText(expectedOutput);
    row.outputLabels = await output(page).allTextContents();
    if (!expectedOutput.length) return;
    await expandSentenceTools(page);
    await check(output(page)).toHaveText(expectedOutput);
    const composeSentence = button(page, '整理成句');
    if (await composeSentence.isVisible()) {
      const dialog = await openCandidates(page);
      const candidates = dialog.locator('.ExpressImeCandText');
      row.candidates = (await candidates.allTextContents()).map(text => text.trim());
      return;
    }
    const candidates = page.locator('button.CommunicationSupportPanel__candidate:visible');
    if (!await candidates.first().isVisible()) {
      const compose = button(page, '生成三个候选句');
      if (await compose.isVisible()) await compose.click();
    }
    const originalWords = page.locator('.CommunicationSupportPanel__candidateRow > span')
      .filter({ hasNotText: /^\s*$/ });
    await check(candidates.or(originalWords).first()).toBeVisible();
    row.candidates = (await candidates.allTextContents()).map(text => text.trim());
    row.fallbackSentences = (await originalWords.allTextContents()).map(text => text.trim());
  } finally {
    row.composeDurationMs = Math.round(performance.now() - started);
  }
}

module.exports = { back, boardTile, button, check, clearSentence, enter, expandSentenceTools,
  generate, input, inventory, openBoardMenu, openCandidates, openSentenceActions,
  locationFor, mode, openBoard, output, results, returnToParent, showInput, tapSequence,
  textToTiles, welcome };
