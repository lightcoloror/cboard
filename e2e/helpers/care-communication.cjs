const { expect } = require('@playwright/test');
const { button } = require('./board-navigator.cjs');

// The guest board owns its two modes now. The draft, attribution, history and
// correction UI still runs in CareHome. Seed only the synthetic profile that
// local archive restore selects. The app must create every record itself.
const offlineProfile = {
  id: 'synthetic-communication',
  familyId: 'synthetic-family',
  relationship: { role: 'patient', defaultMode: 'expression' }
};
const offlineScope =
  'communication-v2:offline:synthetic-family:synthetic-communication:';
const panel = page => page.locator('.CommunicationSupportPanel');
const expression = page => page.locator('#communication-expression-panel');
const receiver = page => page.getByRole('dialog', { name: /接收理解/ });
const selection = page =>
  expression(page).locator('.CommunicationSupportPanel__sequenceLabel');

async function openOfflineCare(page) {
  await page.evaluate(profile => {
    localStorage.setItem('care-offline-selection-v1', JSON.stringify(profile));
  }, offlineProfile);
  const response = await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(
    page.getByRole('heading', { name: '双向沟通支持' })
  ).toBeVisible();
  await expect(
    page.getByRole('status').filter({ hasText: '正在使用本机恢复' })
  ).toBeVisible();
  await expect(expression(page)).toBeVisible();
  return response;
}

async function receive(page) {
  await button(panel(page), '接收理解').click();
  await expect(receiver(page)).toBeVisible();
  await expect(expression(page)).toBeHidden();
}

async function express(page) {
  await button(receiver(page), '返回图板').click();
  await expect(receiver(page)).toBeHidden();
  await button(panel(page), '展开患者表达').click();
  await expect(expression(page)).toBeVisible();
}

async function selectCards(page, choices) {
  const cards = expression(page).getByRole('group', { name: '可选择的图卡' });
  const expected = [];
  expect(choices.length).toBeGreaterThan(0);
  for (const [folder, label] of choices) {
    await button(cards, '选择图卡：' + folder).click();
    await button(cards, '选择图卡：' + label).click();
    expected.push(label);
    await expect(selection(page)).toHaveText(expected);
    await button(expression(page), '返回上一级图片目录').click();
  }
}

module.exports = {
  offlineScope,
  openOfflineCare,
  receiver,
  receive,
  express,
  selectCards,
  selection
};
