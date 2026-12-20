import { expect, test } from '@playwright/test';
import {
  blockRemoteHttpRequests,
  dismissBoardTour,
  installBrowserTtsHarness
} from './helpers/communicationSupport';

const modes = [
  { name: 'tablet-landscape', width: 1024, height: 768, fontScale: 100 },
  { name: 'phone-landscape', width: 844, height: 390, fontScale: 100 },
  { name: 'phone-landscape-large', width: 640, height: 360, fontScale: 200 },
  { name: 'phone-portrait-large', width: 390, height: 844, fontScale: 150 }
];

async function snapshot(page, info, name) {
  const file = `${process.env.N49_PHASE || 'current'}-${info.titlePath.at(
    -2
  )}-${name}.png`;
  const path = process.env.N49_SCREENSHOTS
    ? require('path').join(process.env.N49_SCREENSHOTS, file)
    : info.outputPath(file);
  await page.screenshot({ path, animations: 'disabled' });
}

async function tapTarget(target, min = 44, scroll = false) {
  if (scroll) await target.scrollIntoViewIfNeeded();
  const hit = await target.evaluate(node => {
    const {
      left,
      top,
      right,
      bottom,
      width,
      height
    } = node.getBoundingClientRect();
    const at = (x, y) => node.contains(document.elementFromPoint(x, y));
    return {
      left,
      top,
      right,
      bottom,
      width,
      height,
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
      center: at(left + width / 2, top + height / 2),
      upper: at(left + width / 2, top + 3),
      lower: at(left + width / 2, bottom - 3)
    };
  });
  const name =
    (await target.getAttribute('aria-label')) || (await target.innerText());
  expect.soft(hit.width, name).toBeGreaterThanOrEqual(min);
  expect.soft(hit.height, name).toBeGreaterThanOrEqual(min);
  expect.soft(hit.left, name).toBeGreaterThanOrEqual(-1);
  expect.soft(hit.top, name).toBeGreaterThanOrEqual(-1);
  expect.soft(hit.right, name).toBeLessThanOrEqual(hit.viewportWidth + 1);
  expect.soft(hit.bottom, name).toBeLessThanOrEqual(hit.viewportHeight + 1);
  expect
    .soft([hit.center, hit.upper, hit.lower], name)
    .toEqual([true, true, true]);
}

async function noHorizontalOverflow(locator) {
  const geometry = await locator.evaluate(node => ({
    scroll: node.scrollWidth,
    client: node.clientWidth
  }));
  expect.soft(geometry.scroll).toBeLessThanOrEqual(geometry.client);
}

async function readableLabel(label) {
  const geometry = await label.evaluate(node => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const parent = node.closest('.Symbol').getBoundingClientRect();
    return {
      text: node.textContent.trim(),
      fits:
        text.left >= box.left - 1 &&
        text.right <= box.right + 1 &&
        box.top >= parent.top - 1 &&
        box.bottom <= parent.bottom + 1
    };
  });
  expect.soft(geometry.fits, geometry.text).toBe(true);
}

for (const { name, width, height, fontScale } of modes) {
  test.describe(name, () => {
    test.use({
      viewport: { width, height },
      screen: { width, height },
      isMobile: true,
      hasTouch: true
    });

    test.beforeEach(async ({ page }) => {
      await blockRemoteHttpRequests(page);
      await installBrowserTtsHarness(page);
      await page.addInitScript(() => {
        localStorage.setItem(
          'cboard_communication_preferences',
          JSON.stringify({ onboardingComplete: true })
        );
      });
      await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
      await dismissBoardTour(page, true);
      const start = page.getByRole('button', { name: '开始使用', exact: true });
      if (await start.isVisible()) await start.tap();
      await page.locator('.Board').waitFor();
      const sizes = await page.locator('html').evaluate((node, scale) => {
        const original = parseFloat(getComputedStyle(node).fontSize);
        if (scale !== 100)
          node.style.fontSize = `${(original * scale) / 100}px`;
        return [original, parseFloat(getComputedStyle(node).fontSize)];
      }, fontScale);
      expect(sizes[1]).toBeCloseTo((sizes[0] * fontScale) / 100, 1);
    });

    test('dual tabs, output and picture labels', async ({ page }, info) => {
      const tabs = page.getByRole('navigation', { name: '沟通方式' });
      const receive = tabs.getByRole('button', { name: '我说，出图给 TA 看' });
      const express = tabs.getByRole('button', { name: 'TA 点图，帮 TA 说' });
      await expect(express).toBeVisible();
      await snapshot(page, info, 'tabs');
      await tapTarget(receive);
      await tapTarget(express);
      await tapTarget(
        page.getByRole('button', { name: '紧急求助', exact: true })
      );
      await noHorizontalOverflow(page.locator('html'));
      await noHorizontalOverflow(page.locator('.Board'));
      await receive.tap();
      await expect(receive).toHaveAttribute('aria-pressed', 'true');
      await express.tap();
      await expect(express).toHaveAttribute('aria-pressed', 'true');

      const tiles = page
        .locator('button.Tile:not(.Tile--folder)')
        .filter({ has: page.locator('.Symbol__label') });
      await expect(tiles.first()).toBeVisible();
      const visibleLabels = await tiles
        .locator('.Symbol__label')
        .allTextContents();
      const longest = visibleLabels.reduce(
        (best, current, index) =>
          current.trim().length > visibleLabels[best].trim().length
            ? index
            : best,
        0
      );
      const tile = tiles.nth(longest);
      await tile.scrollIntoViewIfNeeded();
      await readableLabel(tile.locator('.Symbol__label'));
      const other = tiles.nth(longest === 0 ? 1 : 0);
      const strip = page.locator('.SymbolOutput > .Scroll__container');
      for (let i = 0; i < 10; i += 1) await other.tap();
      await tile.tap();
      const symbols = strip.locator('.SymbolOutput__value');
      await expect(symbols).toHaveCount(11);
      await strip.evaluate(node => {
        node.closest('.Board').scrollTop = 0;
      });
      await noHorizontalOverflow(page.locator('.Board'));
      await noHorizontalOverflow(page.locator('.SymbolOutput'));
      const lastCardFits = () =>
        symbols.last().evaluate(node => {
          const strip = node.parentElement.getBoundingClientRect();
          const card = node.getBoundingClientRect();
          const actions = node.parentElement.nextElementSibling.getBoundingClientRect();
          return (
            card.left >= strip.left - 1 &&
            card.right <= Math.min(strip.right, actions.left) + 1
          );
        });
      await expect
        .configure({ soft: true })
        .poll(lastCardFits, {
          message: 'last output card fully inside the strip'
        })
        .toBe(true);
      await readableLabel(symbols.last().locator('.Symbol__label'));
      await snapshot(page, info, 'output');
      const backspace = page.getByRole('button', { name: '退格', exact: true });
      const clear = page.getByRole('button', { name: '清空', exact: true });
      await tapTarget(backspace);
      await tapTarget(clear);
      await backspace.tap();
      await expect(symbols).toHaveCount(10);
      await clear.tap();
      await expect(symbols).toHaveCount(0);

      await page
        .locator('button.Tile--folder')
        .first()
        .tap();
      const returnToBoard = page.getByRole('button', {
        name: '← 返回',
        exact: true
      });
      await expect(returnToBoard).toBeVisible();
      await tapTarget(returnToBoard, 44, true);
      await snapshot(page, info, 'subboard-back');
      await returnToBoard.tap();
      await expect(returnToBoard).toBeHidden();
    });

    test('expression rejection and confirmation', async ({ page }, info) => {
      await page.getByRole('button', { name: 'TA 点图，帮 TA 说' }).tap();
      const tiles = page
        .locator('button.Tile:not(.Tile--folder)')
        .filter({ has: page.locator('.Symbol__label') });
      await tiles.filter({ hasText: /^我要喝水$/ }).tap();
      // Return the board grid to the top to reopen the deliberately collapsed header.
      await page.locator('.Board__tiles').evaluate(node => {
        node.scrollTop = 0;
      });
      await expect(page.locator('.Board')).not.toHaveClass(
        /Board--patientHeaderCollapsed/
      );
      const panel = page.locator('#communication-expression-panel');
      await noHorizontalOverflow(panel);
      const candidate = panel
        .locator('button.CommunicationSupportPanel__candidate')
        .first();
      const confirm = panel.getByRole('button', {
        name: '确认此句',
        exact: true
      });
      const reject = panel.getByRole('button', {
        name: '这组候选都不对，停止并保留图片'
      });
      await panel
        .getByRole('button', { name: '确认或修改', exact: true })
        .tap();
      await expect(confirm).toBeEnabled();
      await tapTarget(confirm, 44, true);
      await snapshot(page, info, 'confirm');
      await tapTarget(reject, 44, true);
      await snapshot(page, info, 'reject');
      await reject.tap();
      const undo = panel.getByRole('button', { name: '撤销拒绝', exact: true });
      await expect(undo).toBeVisible();
      await expect(confirm).toBeHidden();
      await undo.tap();
      await candidate.tap();
      await confirm.tap();
      await expect(
        panel.getByRole('button', { name: '已确认', exact: true })
      ).toBeDisabled();
    });

    test('emergency content and persistent back', async ({ page }, info) => {
      await page.getByRole('button', { name: '紧急求助', exact: true }).tap();
      const dialog = page.getByRole('dialog', {
        name: '紧急求助',
        exact: true
      });
      const back = dialog.getByRole('button', {
        name: '返回沟通',
        exact: true
      });
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveCSS('opacity', '1');
      await expect(dialog).toHaveCSS('background-color', 'rgb(255, 255, 255)');
      await tapTarget(back);
      await noHorizontalOverflow(dialog);
      const content = dialog.locator(
        '.CommunicationSupportPanel__emergencyScreen'
      );
      await noHorizontalOverflow(content);
      await snapshot(page, info, 'emergency');
      const critical = dialog
        .locator('.CommunicationSupportPanel__emergencyPhrase--critical')
        .first();
      await expect(critical).toHaveCSS('background-color', 'rgb(180, 35, 24)');
      await tapTarget(critical, 44, true);
      await critical.tap();
      await expect(dialog.getByRole('status')).not.toBeEmpty();
      await noHorizontalOverflow(content);
      await snapshot(page, info, 'emergency-spoken');
      await tapTarget(back);
      await back.tap();
      await expect(dialog).toBeHidden();
    });
  });
}

test('portrait patient scroll collapses and restores the tabs', async ({
  page
}) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await blockRemoteHttpRequests(page);
  await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
  await dismissBoardTour(page, false);
  const start = page.getByRole('button', { name: '开始使用', exact: true });
  if (await start.isVisible()) await start.click();
  await page.getByRole('button', { name: 'TA 点图，帮 TA 说' }).click();
  const board = page.locator('.Board--patientBrowsing');
  const tiles = board.locator(
    '.Board__tiles:not(.Board__tiles--fixed), .Board__tiles--fixed > .Grid'
  );
  await expect(board).toBeVisible();
  await tiles.evaluate(node => {
    node.scrollTop = 120;
  });
  await expect(board).toHaveClass(/Board--patientHeaderCollapsed/);
  await expect(page.getByRole('navigation', { name: '沟通方式' })).toBeHidden();
  await expect(
    page.getByRole('button', { name: '紧急求助', exact: true })
  ).toBeVisible();
  await tiles.evaluate(node => {
    node.scrollTop = 0;
  });
  await expect(board).not.toHaveClass(/Board--patientHeaderCollapsed/);
  await expect(
    page.getByRole('navigation', { name: '沟通方式' })
  ).toBeVisible();
});
