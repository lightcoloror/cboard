import { test, expect } from '@playwright/test';
import * as care from '../../e2e/helpers/care-communication.cjs';
import * as board from '../../e2e/helpers/board-navigator.cjs';
import { blockRemoteHttpRequests, installBrowserTtsHarness,
  openCaregiverTools, openPatientExpression } from './helpers/communicationSupport';

test.use({ locale: 'zh-CN', serviceWorkers: 'block' });

const baseline = process.env.LAYOUT_BASELINE === '1';
const sizes = baseline ? [[2560, 1229]] : [
  [2560, 1229], [1440, 900], [1024, 768], [768, 1024], [375, 812], [851, 393]
];

for (const [width, height] of sizes) for (const font of baseline ? ['normal'] : ['normal', 'extra-large']) {
  test(`expression workspace ${width}x${height} ${font}`, async ({ page }, info) => {
    const requests = [], errors = [];
    page.on('request', request => {
      if (request.method() !== 'GET' || /\/api\//.test(request.url()))
        requests.push({ method: request.method(), url: request.url() });
    });
    page.on('pageerror', error => errors.push(error.message));
    await page.setViewportSize({ width, height });
    await blockRemoteHttpRequests(page);
    await installBrowserTtsHarness(page);
    await board.openBoard(page);
    await expect(page.locator('.Board__tiles')).toBeVisible();
    const grid = await page.locator('.Board__tiles').boundingBox();
    expect(grid.height).toBeGreaterThan(0);
    const outputBar = await page.locator('.Board__output').boundingBox();
    expect(outputBar.height).toBeLessThanOrEqual(height * 0.43);
    const guestHeader = page.locator('.Board__navbar:visible, .Board__header:visible').first();
    if (await guestHeader.count()) {
      const navbar = await guestHeader.boundingBox();
      const title = guestHeader.locator('.Navbar__title:visible');
      if (await title.count()) {
        const box = await title.boundingBox();
        expect(box.y).toBeGreaterThanOrEqual(navbar.y);
        expect(box.y + box.height).toBeLessThanOrEqual(navbar.y + navbar.height + 1);
      }
    }
    // Confirmations and locally saved drafts belong to an offline Care profile.
    await care.openOfflineCare(page);
    const panel = page.locator('.CommunicationSupportPanel');
    await care.receive(page);
    await expect(page.locator('#receiver-input')).toBeVisible();
    await page.getByRole('button', { name: '返回图板', exact: true }).click();
    // Use the real preference UI in the isolated profile; never touch user data.
    await openCaregiverTools(panel, false);
    await panel.getByRole('button', { name: '显示与易用性', exact: true }).click();
    const settings = page.getByRole('dialog', { name: '显示与易用性', exact: true });
    if (font === 'extra-large') await settings.getByRole('button', { name: '超大', exact: true }).click();
    await settings.getByRole('button', { name: '返回沟通', exact: true }).click();
    await panel.getByRole('button', { name: '照护工具', exact: true }).click();
    await openPatientExpression(panel, false);
    const expression = page.locator('#communication-expression-panel');
    await board.button(expression, '选择图卡：我要喝水').click();
    await board.button(expression, '选择图卡：不要').click();
    await expect(care.selection(page)).toHaveText(['我要喝水', '不要']);
    await board.button(expression, '确认或修改').click();
    const content = page.locator('#communication-expression-panel .CommunicationSupportPanel__content');
    const sections = content.locator(':scope > .CommunicationSupportPanel__section');
    await expect(sections).toHaveCount(2);
    await expect(expression.locator('#expression-draft-save-status')).toContainText('已保存到本机');
    const output = () => care.selection(page).allTextContents();
    const original = await output();
    await content.scrollIntoViewIfNeeded();
    const metrics = await page.evaluate(() => {
      const box = selector => {
        const node = document.querySelector(selector), rect = node.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height,
          scrollWidth: node.scrollWidth, clientWidth: node.clientWidth };
      };
      const root = '#communication-expression-panel .CommunicationSupportPanel__content';
      return { viewport: { width: window.innerWidth, height: window.innerHeight }, panel: box('.CommunicationSupportPanel'),
        content: box(root),
        sections: [...document.querySelector(root).querySelectorAll(':scope > .CommunicationSupportPanel__section')].map(node => {
          const r = node.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height };
        }), pageWidth: document.documentElement.scrollWidth };
    });
    await info.attach('layout-metrics', { body: JSON.stringify(metrics, null, 2), contentType: 'application/json' });
    await page.screenshot({ path: info.outputPath('expanded.png'), fullPage: true });
    if (!baseline) {
      expect(metrics.content.scrollWidth).toBeLessThanOrEqual(metrics.content.clientWidth + 1);
      expect(metrics.pageWidth).toBeLessThanOrEqual(width + 1);
      expect(metrics.panel.width).toBeLessThanOrEqual(width + 1);
      if (width >= 900) {
        const [left, right] = metrics.sections;
        expect(right.x + right.width).toBeGreaterThan(metrics.content.x + metrics.content.width - 2);
        expect(left.width + right.width).toBeGreaterThan(metrics.content.width * 0.96);
        expect(Math.abs(left.y - right.y)).toBeLessThan(2);
      } else expect(metrics.sections[1].y).toBeGreaterThan(metrics.sections[0].y);
      if (width >= 1440) {
        const editor = await content.locator('.CommunicationSupportPanel__expressionEditor').boundingBox();
        const candidates = await content.locator('.CommunicationSupportPanel__expressionCandidates').boundingBox();
        expect(candidates.x).toBeGreaterThan(editor.x + editor.width);
      }
    }
    // Stop is exposed only while playback is active.
    for (const button of [
      content.locator('button[data-patient-action="improve"]'),
      content.getByRole('button', { name: '立即全部播报', exact: true })
    ]) {
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport();
      const b = await button.boundingBox();
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    await expect(content.getByRole('button', { name: '停止播报', exact: true })).toBeHidden();
    await panel.locator('button[data-patient-action="express"]').click();
    await expect(content).toBeHidden();
    const collapsed = await panel.boundingBox();
    expect(collapsed.height).toBeLessThan(metrics.panel.height);
    await openPatientExpression(panel, false);
    expect(await output()).toEqual(original);
    await expect(care.selection(page)).toHaveCount(2);
    expect(errors).toEqual([]);
    expect(requests.filter(r => /gpt|pictogram|funding|usage/.test(r.url))).toEqual([]);
    await info.attach('request-audit', { body: JSON.stringify({ requests, errors, original }, null, 2), contentType: 'application/json' });
  });
}
