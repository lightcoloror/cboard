const assert = require('node:assert/strict');
const path = require('node:path');
const { back, boardTile, button, check, enter, input, mode, openBoard, openCandidates,
  clearSentence, output, results, returnToParent, textToTiles } =
  require('../helpers/board-navigator.cjs');

const receiver = page => page.getByRole('dialog', { name: '大字给 TA 看' });
const pictureItems = dialog => dialog.locator('[data-picture-index]');
const sequence = dialog => pictureItems(dialog).evaluateAll(items => items.map(item => [
  item.getAttribute('data-picture-index'),
  item.querySelector('.Symbol')?.getAttribute('image') || null
]));

async function mockedSpeech(page) {
  await page.addInitScript(() => {
    window.syntheticSpeech = [];
    window.speechSynthesis.speak = utterance => {
      window.syntheticSpeech.push(utterance.text);
      setTimeout(() => utterance.dispatchEvent(new Event('end')), 0);
    };
  });
}

async function display(page, text) {
  await openBoard(page);
  await textToTiles(page, text, {}, () => null);
  const action = page.getByRole('button', { name: /^(全屏展示|确认并全屏播报|由伙伴辅助展示)$/ }).first();
  await action.click();
  const assist = button(page, '我会辅助解释，继续展示');
  if (await assist.isVisible()) await assist.click();
  const dialog = receiver(page);
  await check(dialog).toBeVisible();
  await check.poll(() => dialog.locator('[data-picture-index] img')
    .evaluateAll(images => images.length > 0 && images.every(image => image.complete && image.naturalWidth > 0))).toBe(true);
  return dialog;
}

async function maskText(page) {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  return page.addStyleTag({ content:
    '.CommunicationSupportPanel__displayScreen, .CommunicationSupportPanel__displayScreen *,' +
    '.CommunicationSupportPanel__candidate, .ExpressImeCandPage, .ExpressImeCandPage * ' +
    '{ -webkit-text-fill-color: transparent !important; }'
  });
}

async function screenshot(page, outputDir, name) {
  await page.screenshot({ path: path.join(outputDir, name + '.png') });
}

async function icon(control) {
  await check(control.locator('svg').first()).toBeVisible();
  // Layout height is integral in CSS pixels. Wait for the dialog transform to settle
  // independently of the button's touch target measurement.
  const targetSize = () => control.evaluate(node => [node.offsetHeight, node.getBoundingClientRect().height]);
  await check.poll(async () => {
    const [layout, rendered] = await targetSize();
    return layout >= 44 && rendered >= 43.95;
  }).toBe(true);
}

async function phone({ page, row, outputDir }) {
  await mockedSpeech(page);
  await openBoard(page);
  await mode(page, 'express');
  await enter(page, '核心词');
  await boardTile(page, '我', false).click();
  await back(page).click();
  const technology = page.locator('button.Tile--folder:visible').filter({
    has: page.locator('.Symbol[image$="/technology.svg"]')
  });
  await technology.click();
  await page.locator('button.Tile:not(.Tile--folder):visible').filter({
    has: page.locator('.Symbol[image$="/iphone.svg"]')
  }).click();
  const originalLabels = await output(page).allTextContents();
  const cardSpeech = await page.evaluate(() => window.syntheticSpeech.slice());
  assert.equal(originalLabels.length, 2);
  const dialog = await openCandidates(page);
  const hold = button(page, '我拿手机。');
  const call = button(page, '我打电话。');
  const pictures = candidate => candidate.locator('img').evaluateAll(images =>
    images.map(image => ({ src: image.getAttribute('src'), ready: image.complete && image.naturalWidth > 0 }))
  );
  for (const candidate of [hold, call]) {
    await check(candidate).toHaveAttribute('aria-pressed', 'false');
    await check.poll(async () => (await pictures(candidate)).filter(image => image.ready).length).toBe(3);
  }
  const [holding, calling] = await Promise.all([pictures(hold), pictures(call)]);
  assert.notEqual(holding[1].src, calling[1].src);
  assert.equal(holding[0].src, calling[0].src);
  assert.equal(holding[2].src, calling[2].src);
  const mask = await maskText(page);
  await hold.scrollIntoViewIfNeeded();
  await screenshot(page, outputDir, 'H02-hold-360-masked');
  await call.scrollIntoViewIfNeeded();
  await screenshot(page, outputDir, 'H02-call-360-masked');
  await mask.evaluate(node => node.remove());
  await hold.click();
  await check(hold).toHaveAttribute('aria-pressed', 'true');
  assert.deepEqual(await page.evaluate(() => window.syntheticSpeech), cardSpeech);
  await button(dialog, '返回').click();
  await check(output(page)).toHaveText(originalLabels);
  await openCandidates(page);
  await check(hold).toHaveAttribute('aria-pressed', 'false');
  const confirm = dialog.locator('article').filter({ hasText: '我打电话。' })
    .getByRole('button', { name: '就是这句' });
  await check(confirm).toBeDisabled();
  await call.click();
  await check(call).toHaveAttribute('aria-pressed', 'true');
  await check(confirm).toBeEnabled();
  await confirm.click();
  await check(dialog.getByRole('region', { name: '已锁定确认句' })).toContainText('我打电话。');
  await button(dialog, '播报这句').click();
  await check.poll(() => page.evaluate(() => window.syntheticSpeech.at(-1))).toContain('我打电话');
  row.originalLabels = originalLabels;
  row.visualChoices = [holding[1].src, calling[1].src];
  row.speech = await page.evaluate(() => window.syntheticSpeech);
}

async function folders({ page, row, outputDir }) {
  await openBoard(page);
  await mode(page, 'express');
  const root = page.url();
  await enter(page, '饮品');
  await boardTile(page, '水', false).click();
  await back(page).click();
  await check(page).toHaveURL(root);
  await check(output(page)).toHaveText(['水']);
  // The picture board itself now owns folder navigation. A second trip
  // through the same pictures must append, not replace, the first card.
  const drink = boardTile(page, '饮品', true);
  await check(drink.locator('img')).toBeVisible();
  await check(page.getByText('文字目录', { exact: true })).toBeHidden();
  await enter(page, '饮品');
  await boardTile(page, '水', false).click();
  await returnToParent(page);
  await check(page).toHaveURL(root);
  await check(drink).toBeVisible();
  await check(output(page)).toHaveText(['水', '水']);
  await page.setViewportSize({ width: 390, height: 844 });
  await drink.scrollIntoViewIfNeeded();
  await screenshot(page, outputDir, 'H07-folders-390');
  const undo = button(page, '删一个');
  await icon(undo);
  await undo.click();
  await check(output(page)).toHaveText(['水']);
  await button(page, '撤销删除').click();
  await check(output(page)).toHaveText(['水', '水']);
  row.output = await output(page).allTextContents();
  await clearSentence(page);
}

async function magnify({ page, row, outputDir }) {
  await mockedSpeech(page);
  const dialog = await display(page, '我喝水');
  const openingSpeech = await page.evaluate(() => window.syntheticSpeech.slice());
  const original = await sequence(dialog);
  assert(original.filter(([, src]) => src).length >= 3);
  await maskText(page);
  for (const name of ['完整图序', '拖动查看', '逐张放大', '再说一遍']) {
    const control = name === '再说一遍'
      ? dialog.getByRole('button', { name: /^再说(一次|一遍)$/ }) : button(dialog, name);
    await icon(control);
  }
  await button(dialog, '逐张放大').click();
  await check(pictureItems(dialog)).toHaveCount(1);
  await check(button(dialog, '上一张')).toBeDisabled();
  await button(dialog, '下一张').click();
  assert.deepEqual(await sequence(dialog), [original[1]]);
  await check(dialog.locator('.CommunicationSupportPanel__pictureProgress > span').nth(1)).toHaveAttribute('data-current', 'true');
  const panel = dialog.locator('.CommunicationSupportPanel__displayScreen');
  assert(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  const enlarged = await pictureItems(dialog).first().boundingBox();
  assert(enlarged.width > 225 && enlarged.height > 160);
  await screenshot(page, outputDir, 'H18-picture-two-360-masked');
  assert.deepEqual(await sequence(dialog), [original[1]]);
  await button(dialog, '上一张').click();
  assert.deepEqual(await sequence(dialog), [original[0]]);
  await button(dialog, '完整图序').click();
  assert.deepEqual(await sequence(dialog), original);
  assert.deepEqual(await page.evaluate(() => window.syntheticSpeech), openingSpeech);
  row.output = original;
}

async function repair({ page, row, outputDir }) {
  await mockedSpeech(page);
  const originalText = '水，水';
  const dialog = await display(page, originalText);
  const original = await sequence(dialog);
  assert.equal(original.filter(([, asset]) => asset).length, 2);
  await button(dialog, '没明白').click();
  const mask = await maskText(page);
  for (const name of ['挑出不懂的图', '全部没明白']) await icon(button(dialog, name));
  await screenshot(page, outputDir, 'H20-scope-360-masked');
  await button(dialog, '挑出不懂的图').click();
  const second = dialog.getByRole('button', { name: /^第 2 张：.*没看懂$/ });
  await second.click();
  await check(second).toHaveAttribute('aria-pressed', 'true');
  await check(dialog.getByRole('button', { name: /^第 1 张：.*没看懂$/ })).toHaveAttribute('aria-pressed', 'false');
  await screenshot(page, outputDir, 'H20-second-occurrence-360-masked');
  await button(dialog, '返回原句').click();
  assert.deepEqual(await sequence(dialog), original);
  await button(dialog, '没明白').click();
  await button(dialog, '挑出不懂的图').click();
  await second.click();
  await button(dialog, '确认标记').click();
  await check(dialog).toBeHidden();
  await mask.evaluate(node => node.remove());
  const rows = results(page).locator('.CommunicationSupportPanel__matchRow');
  await check(rows).toHaveCount(2);
  assert.equal(await rows.nth(0).getAttribute('data-repair-target'), null);
  await check(rows.nth(1)).toHaveAttribute('data-repair-target', 'true');
  await check(button(rows.nth(0), '换图')).toHaveCount(0);
  await button(rows.nth(1), '换图').click();
  const picker = page.getByRole('dialog').filter({ has: page.locator('.CommunicationSupportPanel__swapGrid') });
  await picker.getByRole('textbox').fill('茶');
  await picker.locator('.CommunicationSupportPanel__swapOption').filter({ hasText: /^茶/ }).first().click();
  await check(picker).toBeHidden();
  const previews = rows.locator('.CommunicationSupportPanel__matchPreview .Symbol');
  await check(previews).toHaveCount(2);
  const after = await previews.evaluateAll(cards => cards.map(card => card.getAttribute('image')));
  assert.equal(after[0], original[0][1]);
  assert.notEqual(after[1], original[original.length - 1][1]);
  row.localRevision = after;
  await button(page, '取消修改并返回原记录').click();
  await check(input(page)).toHaveValue(originalText);
  const reopen = results(page).getByRole('button', { name: /^(全屏展示|确认并全屏播报)$/ }).first();
  await reopen.click();
  await check(dialog).toBeVisible();
  const reopeningSpeech = await page.evaluate(() => window.syntheticSpeech.slice());
  assert.deepEqual(await sequence(dialog), original);
  await button(dialog, '没明白').click();
  await button(dialog, '全部没明白').click();
  await check(dialog).toBeHidden();
  const partner = page.getByRole('region', { name: '误解修复' });
  await button(partner, '我换个说法').click();
  await input(page).fill('茶');
  await button(partner, '取消修改并返回原记录').click();
  await check(input(page)).toHaveValue(originalText);
  assert.deepEqual(await page.evaluate(() => window.syntheticSpeech), reopeningSpeech);
  row.original = original;
}

module.exports = [
  { id: 'batch2-H02', test: phone },
  { id: 'batch2-H07', test: folders },
  { id: 'batch2-H18', test: magnify },
  { id: 'batch2-H20', test: repair }
];
