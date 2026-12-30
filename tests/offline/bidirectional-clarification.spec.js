import { expect, test } from '@playwright/test';
import { blockRemoteHttpRequests, installBrowserTtsHarness } from './helpers/communicationSupport';
import * as board from '../../e2e/helpers/board-navigator.cjs';

test.use({ locale: 'zh-CN', serviceWorkers: 'block' });

async function selectTiles(page, labels) {
  for (const label of labels) {
    const button = page.locator('button.Tile').filter({
      has: page.getByText(label, { exact: true })
    });
    await button.click();
  }
}

test.beforeEach(async ({ page }) => {
  await blockRemoteHttpRequests(page.context());
  await installBrowserTtsHarness(page);
  await board.openBoard(page);
});

async function confirmed(page) {
  return page.evaluate(() =>
    JSON.parse(localStorage.getItem('cboard_communication_history') || '[]')
      .filter(row => row.direction === 'express' && row.recordStatus === 'confirmed')
  );
}

for (const scenario of [
  {
    name: 'negated medicine', words: ['我', '不', '药'],
    paths: [['核心词', '我', '不'], ['身体', '医疗', '药']],
    sentences: ['我现在不要药，谢谢。', '先不用药，等会儿再说。', '不是药，我想要别的。']
  },
  {
    name: 'ambiguous transfer', words: ['妈妈', '给', '苹果'],
    paths: [['人物', '妈妈'], ['核心词', '给'], ['食物', '水果', '苹果']],
    // A second person and a transfer direction were not selected.
    sentences: ['妈妈给苹果。', '麻烦帮我一下：妈妈给苹果。', '我需要「妈妈、给、苹果」，可以吗？']
  }
]) {
  test(`guest locally clarifies ${scenario.name} after actual board clicks`, async ({ page }, info) => {
    const aiRequests = [];
    page.on('request', request => {
      if (request.url().includes('/gpt/communication/sentences')) aiRequests.push(request.url());
    });
    for (const [index, path] of scenario.paths.entries()) {
      if (index) await page.goBack();
      await selectTiles(page, path);
    }
    await expect(page.locator('.Board__output .Symbol__label')).toHaveText(scenario.words);
    await page.context().setOffline(true);
    const dialog = await board.openCandidates(page);
    const choices = dialog.locator('.ExpressImeCandText');
    await expect(choices).toHaveText(scenario.sentences);
    await expect(dialog.locator('.ExpressImeConfirmedBox')).toHaveCount(0);
    expect(await confirmed(page)).toHaveLength(0);
    await page.screenshot({ path: info.outputPath('choices.png') });
    const second = dialog.locator('article.ExpressImeCandCard').nth(1);
    await second.getByRole('button', { name: '试听', exact: true }).click();
    expect(await confirmed(page)).toHaveLength(0);
    await second.getByRole('button', { name: '就是这句', exact: true }).click();
    await expect(dialog.locator('.ExpressImeConfirmedBox')).toContainText(scenario.sentences[1]);
    const history = await confirmed(page);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      sentence: scenario.sentences[1],
      labels: scenario.words,
      confirmationEvidence: { operator: 'self', proposal: 'local', identityVerified: false }
    });
    expect(aiRequests).toEqual([]);
  });
}

test('receiver preserves grammar without sending it to missing-picture search', async ({ page }, info) => {
  const requests = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (request.url().includes('/pictograms/search')) requests.push(request.postDataJSON());
  });
  const source = '请把药喝了一点';
  const audit = {};
  await board.textToTiles(page, source, audit, () => null);
  const dialog = board.results(page);
  const rows = dialog.locator('.CommunicationSupportPanel__matchRow');
  const tokens = rows.locator('.CommunicationSupportPanel__token');
  await expect(tokens.first()).toBeVisible();
  const words = await tokens.allTextContents();
  expect(words.join('')).toBe(source);
  const evidence = {
    words, rows: await rows.allInnerTexts(), requests,
    missing: await page.evaluate(() => JSON.parse(localStorage.getItem('cboard_communication_missing_tokens') || '[]'))
  };
  await info.attach('receiver.json', { body: JSON.stringify(evidence, null, 2), contentType: 'application/json' });
  await page.screenshot({ path: info.outputPath('receiver.png') });
  for (const word of ['药', '喝', '了', '一点']) {
    const row = rows.filter({ has: page.locator('.CommunicationSupportPanel__token').filter({ hasText: new RegExp('^' + word + '$') }) });
    await expect(row.locator('.CommunicationSupportPanel__matchPreview .Symbol__label')).toHaveText(word);
    const img = row.locator('.CommunicationSupportPanel__matchPreview img');
    await expect.poll(() => img.evaluateAll(images => images.some(image => image.complete && image.naturalWidth > 0))).toBe(true);
  }
  for (const word of ['把', '了', '一点']) {
    expect(words).toContain(word);
    const row = rows.filter({ has: page.locator('.CommunicationSupportPanel__token').filter({ hasText: new RegExp('^' + word + '$') }) });
    if (word === '把') {
      await expect(row).toContainText('文字参照，仍需伙伴解释');
      await expect(row.locator('.CommunicationSupportPanel__matchPreview img')).toHaveCount(0);
    }
    expect(requests.flatMap(request => request.tokens || [])).not.toContain(word);
    expect(evidence.missing.map(record => record.normalizedToken)).not.toContain(word);
    expect((await dialog.getByText(/^缺词提示/).allTextContents()).join('')).not.toContain(word);
  }
  // The guest receiver is inline. No second workspace should obscure it.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(board.input(page)).toHaveValue(source);
  expect(errors).toEqual([]);
});
