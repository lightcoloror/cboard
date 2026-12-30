import { expect, test } from '@playwright/test';
import {
  blockRemoteHttpRequests,
  completeCommunicationOnboarding,
  dismissBoardTour,
  openPatientExpression
} from './helpers/communicationSupport';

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
  await page.goto('/board/SkmWY6DhwpW');
  await dismissBoardTour(page, false);
  await expect(page.getByText('药', { exact: true }).first()).toBeVisible();
});

for (const scenario of [
  {
    name: 'negated medicine', words: ['我', '不', '药'],
    paths: [['核心词', '我', '不'], ['身体', '医疗', '药']],
    sentences: ['我不想吃药。', '那不是我的药。']
  },
  {
    name: 'ambiguous transfer', words: ['妈妈', '给', '苹果'],
    paths: [['人物', '妈妈'], ['核心词', '给'], ['食物', '水果', '苹果']],
    sentences: ['妈妈给我苹果。', '我给妈妈苹果。']
  }
]) {
  test(`guest locally clarifies ${scenario.name} after actual board clicks`, async ({ page }, info) => {
    const aiRequests = [];
    page.on('request', request => {
      if (request.url().includes('/gpt/communication/sentences')) aiRequests.push(request.url());
    });
    await page.goto('/board/root');
    await dismissBoardTour(page, false);
    for (const [index, path] of scenario.paths.entries()) {
      if (index) await page.goBack();
      await selectTiles(page, path);
    }
    await expect(page.locator('.Board__output .Symbol__label')).toHaveText(scenario.words);
    const panel = page.locator('.CommunicationSupportPanel');
    await openPatientExpression(panel, false);
    await panel.getByRole('button', { name: '确认、补说与更正' }).click();
    await page.context().setOffline(true);
    await panel.getByRole('button', { name: '本地成句', exact: true }).click();
    const choices = panel.locator('button.CommunicationSupportPanel__candidate');
    await page.screenshot({ path: info.outputPath('choices.png') });
    await expect(choices).toHaveText(scenario.sentences);
    await expect(panel.locator('.CommunicationSupportPanel__candidateRow small')).toHaveText(['本地成句', '本地成句']);
    await expect(choices.first()).toBeVisible();
    await expect(panel.getByRole('button', { name: '确认此句' })).toBeDisabled();
    for (const choice of await choices.all()) await expect(choice).toHaveAttribute('aria-pressed', 'false');
    await choices.nth(1).click();
    await expect(panel.getByRole('button', { name: '确认此句' })).toBeEnabled();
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
  await page.getByRole('button', { name: '接收理解', exact: true }).click();
  if (await page.getByRole('dialog', { name: '双向沟通 · 第一次使用' }).isVisible()) {
    await completeCommunicationOnboarding(page, false);
  }
  const dialog = page.getByRole('dialog', { name: /^接收理解/ });
  const source = '请把药喝了一点';
  await dialog.getByRole('textbox', { name: '家属原话' }).fill(source);
  await dialog.getByRole('button', { name: '生成图片序列' }).click();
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
  for (const word of ['药', '喝']) {
    const row = rows.filter({ has: page.locator('.CommunicationSupportPanel__token').filter({ hasText: new RegExp('^' + word + '$') }) });
    await expect(row.locator('.CommunicationSupportPanel__status--ok')).toHaveText(word);
    const img = row.locator('.CommunicationSupportPanel__matchPreview img');
    await expect.poll(() => img.evaluateAll(images => images.some(image => image.complete && image.naturalWidth > 0))).toBe(true);
  }
  for (const word of ['把', '了', '一点']) {
    expect(words).toContain(word);
    const row = rows.filter({ has: page.locator('.CommunicationSupportPanel__token').filter({ hasText: new RegExp('^' + word + '$') }) });
    await expect(row).toContainText('保留原词，无需搜图');
    expect(requests.flatMap(request => request.tokens || [])).not.toContain(word);
    expect(evidence.missing.map(record => record.normalizedToken)).not.toContain(word);
    expect((await dialog.getByText(/^缺词提示/).allTextContents()).join('')).not.toContain(word);
  }
  await expect(page.getByRole('dialog')).toHaveCount(1);
  expect(errors).toEqual([]);
});
