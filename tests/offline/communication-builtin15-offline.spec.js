import { expect, test } from '@playwright/test';
import fixture from '../../src/common/communicationSupport/fixtures/builtin15Reuse.json';
import {
  activate,
  blockRemoteHttpRequests,
  expectBundledPicture,
  openFreshOfflineReceiver,
  waitForProductionServiceWorker
} from './helpers/communicationSupport';

test('bundled pictures and receiver matching work after a real offline reload', async ({
  page,
  context
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  await blockRemoteHttpRequests(context);
  await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
  await waitForProductionServiceWorker(page);
  // Do not warm individual image URLs: the production worker must precache them.
  for (const card of fixture.cards) {
    expect(card.tokens.length).toBeGreaterThan(0);
    // sw-precache stores revision hashes in a query parameter.
    expect(
      await page.evaluate(
        async image =>
          Boolean(
            await caches.match(`/symbols/mulberry/${image}`, {
              ignoreSearch: true
            })
          ),
        card.image
      ),
      card.image
    ).toBe(true);
  }
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const workspace = await openFreshOfflineReceiver(page, touch);
  expect(fixture.cards).toHaveLength(13);
  expect(fixture.cards.flatMap(card => card.tokens)).toHaveLength(15);
  const input = workspace.getByRole('textbox', {
    name: '家属原话'
  });
  for (const card of fixture.cards)
    for (const token of card.tokens) {
      expect(token.trim()).not.toBe('');
      await input.fill(token);
      await activate(
        workspace.getByRole('button', { name: '生成图片序列' }),
        touch
      );
      await expect(
        workspace.getByRole('textbox', { name: '分词结果（可修改）' })
      ).toHaveValue(token);
      await expect(
        workspace.getByRole('status').filter({ hasText: '图片匹配' })
      ).toContainText('已全部配图');
      const renderedPicture = workspace
        .locator('.CommunicationSupportPanel__matchRow img')
        .first();
      await expectBundledPicture(renderedPicture, card.image);
      await expect
        .poll(() =>
          renderedPicture.evaluate(
            image => image.complete && image.naturalWidth > 0
          )
        )
        .toBe(true);
      const cached = await page.evaluate(async image => {
        const response = await fetch(`/symbols/mulberry/${image}`);
        const text = await response.text();
        const picture = new Image();
        picture.src = `/symbols/mulberry/${image}`;
        await picture.decode();
        return {
          status: response.status,
          svg: text.includes('<svg'),
          width: picture.naturalWidth
        };
      }, card.image);
      expect(cached.status).toBe(200);
      expect(cached.svg).toBe(true);
      expect(cached.width).toBeGreaterThan(0);
    }
  await workspace
    .locator('.CommunicationSupportPanel__matchRow')
    .first()
    .screenshot({ path: info.outputPath('offline-receiver.png') });
});
