import { expect, test } from '@playwright/test';
import resilienceCases from '../../e2e/specs/04-resilience-and-ux.spec.cjs';
import { openBoard } from '../../e2e/helpers/board-navigator.cjs';
import { blockRemoteHttpRequests, dismissBoardTour } from './helpers/communicationSupport';

test.use({ serviceWorkers: 'block', locale: 'zh-CN' });

async function openMenu(page) {
  const menu = page.locator('.CommunicationSupportPanel__simpleMenu');
  if (!(await menu.evaluate(node => node.open))) {
    await menu.locator('summary').click();
  }
  return menu;
}

function target(control, label, part) {
  return part === '文字' ? control.getByText(label, { exact: true }) : control.locator('svg');
}

for (const part of ['文字', '图标']) {
  test(`顶部菜单通过${part}返回、锁定或解锁、打开设置和查看账户提示`, async ({ page }) => {
    await blockRemoteHttpRequests(page.context());
    await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '开始使用' }).click();
    await dismissBoardTour(page, false);
    const board = page.locator('.Board');

    const menu = await openMenu(page);
    await expect(menu.getByRole('button', { name: '返回上级图板' })).toBeDisabled();
    await menu.locator('summary').click();
    await page.getByRole('button', { name: 'TA 点图，帮 TA 说' }).click();
    await page.locator('.Board__tiles').getByText('通用补图', { exact: true }).click();
    await expect(page).toHaveURL(/\/board\/tuyujia-reviewed-common-v1/);

    await openMenu(page);
    const back = menu.getByRole('button', { name: '返回上级图板' });
    expect((await back.boundingBox()).height).toBeGreaterThanOrEqual(48);
    await target(back, '返回上级图板', part).click();
    await expect(page).toHaveURL(/\/board\/root/);

    await openMenu(page);
    await target(menu.getByRole('button', { name: '账户' }), '账户', part).click();
    await expect(page.getByText(/用户资料已被锁定|User Profile is locked/)).toBeVisible();

    let unlock = menu.getByRole('button', { name: '解锁' });
    for (let click = 0; click < 4; click += 1) await target(unlock, '解锁', part).click();
    await page.getByRole('button', { name: /继续编辑|Continue editing/ }).click();
    await expect(board).not.toHaveClass(/is-locked/);

    await openMenu(page);
    // Child-proof control has a one-second cooldown after an unlock gesture.
    await page.waitForTimeout(1100);
    await target(menu.getByRole('button', { name: '锁定', exact: true }), '锁定', part).click();
    await expect(board).toHaveClass(/is-locked/);
    await openMenu(page);
    unlock = menu.getByRole('button', { name: '解锁' });
    for (let click = 0; click < 4; click += 1) await target(unlock, '解锁', part).click();
    await expect(board).not.toHaveClass(/is-locked/);

    await openMenu(page);
    await target(menu.getByRole('link', { name: '设置' }), '设置', part).click();
    await expect(page).toHaveURL(/\/settings(?:\/|$)/);
  });
}

test('缺词补图保存手动覆盖的分类，并在重载后显示于所选图板', async ({ page }) => {
  const word = '珍珠奶茶';
  const storageKey = 'cboard_communication_missing_tokens';
  await page.addInitScript(({ word, storageKey }) => {
    if (localStorage.getItem(storageKey) === null) {
      localStorage.setItem(storageKey, JSON.stringify([
        { id: 'ux-drink', normalizedToken: word, status: 'new', createdAt: 1, updatedAt: 1 },
        { id: 'ux-unknown', normalizedToken: '合成龘词', status: 'new', createdAt: 2, updatedAt: 2 }
      ]));
    }
  }, { word, storageKey });
  await blockRemoteHttpRequests(page.context());
  await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '开始使用' }).click();
  await page.locator('summary').filter({ hasText: '缺图维护' }).click();

  const queue = page.locator('.CommunicationSupportPanel__missingQueueList');
  const drink = queue.locator('article').filter({ hasText: word });
  const unknown = queue.locator('article').filter({ hasText: '合成龘词' });
  await expect(drink.getByRole('combobox')).toHaveValue('HJmKTw2vT-');
  await expect(unknown.getByRole('combobox')).toHaveValue('tuyujia-reviewed-common-v1');
  await drink.getByRole('combobox').selectOption('SkmWY6DhwpW');
  await drink.getByRole('button', { name: '选择本机图片' }).click();
  const bytes = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 24;
    const context = canvas.getContext('2d');
    context.fillStyle = '#946700';
    context.fillRect(0, 0, 24, 24);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByRole('dialog').filter({ hasText: '选择本机图片' }).locator('input[type=file]').first().setInputFiles({
    name: 'synthetic-drink.png', mimeType: 'image/png', buffer: Buffer.from(bytes, 'base64')
  });
  await expect(drink).toContainText('目标分类：医疗');

  await page.goto('/board/SkmWY6DhwpW', { waitUntil: 'domcontentloaded' });
  const express = page.getByRole('button', { name: 'TA 点图，帮 TA 说' });
  if (await express.getAttribute('aria-pressed') !== 'true') await express.click();
  const local = page.getByRole('region', { name: '本机补图' });
  await expect(local.getByRole('button', { name: word })).toBeVisible();
  await local.getByText(word, { exact: true }).click();
  await expect(page.locator('.Board__output')).toContainText(word);
});

test('04/common-action-text-hit-area', async ({ page }) => {
  await blockRemoteHttpRequests(page.context());
  await openBoard(page);
  const guard = resilienceCases.find(scenario => scenario.id === 'common-action-text-hit-area');
  const row = {};
  await guard.test({ page, row });
  console.log('Verified actions: ' + row.verifiedActionLabels.join(', '));
});
