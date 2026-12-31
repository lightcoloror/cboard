import { expect, test } from '@playwright/test';
import { persistAuthenticatedUser } from './helpers/authentication';
import { activate, blockRemoteHttpRequests } from './helpers/communicationSupport';

const AUTH_TOKEN = 'playwright-background-removal-token';
const TILE_LABEL = '去背景水杯';
const MEDIA_URL = 'https://api.example.test/media/e2e-background-removed.png';
const ORIGINAL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);
const PROCESSED_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9ZSmQAAAAASUVORK5CYII=',
  'base64'
);

test.use({ bypassCSP: true, serviceWorkers: 'block' });

async function installAuthenticatedApiHarness(page) {
  const backgroundRequests = [];
  const mediaUploads = [];

  await page.route('**/gpt/communication/background-removal', async route => {
    const request = route.request();
    const body = request.postDataBuffer();
    backgroundRequests.push({
      authorization: request.headers().authorization,
      body: body ? body.toString('latin1') : ''
    });

    if (backgroundRequests.length === 1) {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ code: 'BACKGROUND_REMOVAL_UNAVAILABLE' }),
        status: 503
      });
      return;
    }

    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        imageBase64: PROCESSED_PNG.toString('base64'),
        mimeType: 'image/png',
        width: 1,
        height: 1,
        provider: 'rembg',
        sourceStored: false,
        originalRetained: true
      }),
      status: 200
    });
  });

  await page.route('**/media', async route => {
    const request = route.request();
    const body = request.postDataBuffer();
    const form = await new Response(body, {
      headers: { 'Content-Type': request.headers()['content-type'] }
    }).formData();
    mediaUploads.push({
      authorization: request.headers().authorization,
      files: form.getAll('file'),
      body: body ? body.toString('latin1') : ''
    });
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ url: MEDIA_URL }),
      status: 200
    });
  });

  await page.route(MEDIA_URL, async route => {
    const file = mediaUploads[0].files[0];
    await route.fulfill({
      contentType: file.type,
      body: Buffer.from(await file.arrayBuffer())
    });
  });

  await page.route('**/board', async route => {
    const requestBody = JSON.parse(route.request().postData() || '{}');
    await route.fulfill({
      contentType: 'application/json',
      // Keep the board under test selected. Server ID migration is separate
      // from the image the editor sends when saving a tile.
      body: JSON.stringify(requestBody),
      status: 200
    });
  });
  await page.route('**/communicator', async route => {
    const requestBody = JSON.parse(route.request().postData() || '{}');
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        communicator: {
          ...requestBody,
          id: '65f000000000000000000082'
        }
      }),
      status: 200
    });
  });

  return { backgroundRequests, mediaUploads };
}

async function acceptPrivacyConfirmation(page, action) {
  const confirmation = page.waitForEvent('dialog');
  const actionPromise = action();
  const dialog = await confirmation;
  expect(dialog.type()).toBe('confirm');
  expect(dialog.message()).toContain('CBoard API');
  expect(dialog.message()).toContain('不保存原图');
  expect(dialog.message()).toContain('供恢复');
  await dialog.accept();
  await actionPromise;
}

test.describe('Production tile background removal', () => {
  async function openTileAfterFailedRemoval(page, useTouch) {
    const harness = await installAuthenticatedApiHarness(page);
    await blockRemoteHttpRequests(page.context());

    await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
    await persistAuthenticatedUser(page, AUTH_TOKEN, {
      id: 'playwright-background-removal-user',
      email: 'background-removal@example.test',
      name: 'Background removal test',
      locale: 'zh-CN'
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    const welcome = page.getByRole('dialog', { name: '欢迎使用图语家' });
    await activate(welcome.getByRole('button', { name: /我想表达/ }), useTouch);
    await activate(page.getByRole('button', { name: '更多菜单' }), useTouch);
    const menu = page.getByRole('region', { name: '更多与设置面板' });
    await expect(menu.locator('.personal__account')).toBeVisible();

    const board = page.locator('.Board');
    await activate(
      menu.getByRole('button', { name: /账户与防误触锁定/ }),
      useTouch
    );
    await expect(board).not.toHaveClass(/is-locked/);
    const premiumDialog = page
      .locator('[role="dialog"]')
      .filter({ hasText: '您的免费试用已结束' });
    if (await premiumDialog.isVisible()) {
      await page.keyboard.press('Escape');
      await expect(premiumDialog).toBeHidden();
    }
    await activate(menu.getByRole('button', { name: '关闭更多菜单' }), useTouch);

    const addTileButton = page.locator('.add__board__tile button');
    await expect(addTileButton).toBeVisible();
    await activate(addTileButton, useTouch);

    const editor = page
      .locator('[role="dialog"]')
      .filter({ has: page.locator('#label') });
    await expect(editor).toBeVisible();
    await editor.locator('#label').fill(TILE_LABEL);
    await editor.locator('input.InputImage__input').setInputFiles({
      name: 'family-cup.png',
      mimeType: 'image/png',
      buffer: ORIGINAL_PNG
    });

    const removalButton = editor.getByRole('button', {
      name: '一键去除照片背景'
    });
    const removalStatus = editor.locator(
      '.TileEditor__background-removal-status'
    );
    await expect(removalButton).toBeVisible();
    const preview = editor.locator('.TileEditor__preview .Symbol__image');
    await expect(preview).toBeVisible();
    const originalPreviewUrl = await preview.getAttribute('src');
    expect(originalPreviewUrl).toMatch(/^blob:/);

    await acceptPrivacyConfirmation(page, () =>
      activate(removalButton, useTouch)
    );
    await expect(removalStatus).toContainText('背景移除暂时不可用');
    await expect(preview).toHaveAttribute('src', originalPreviewUrl);
    await expect(removalButton).toBeEnabled();

    return {
      harness,
      editor,
      removalButton,
      removalStatus,
      preview,
      originalPreviewUrl
    };
  }

  async function saveTile(page, editor, useTouch) {
    await Promise.all([
      page.waitForResponse('**/communicator'),
      activate(editor.locator('#save-button'), useTouch)
    ]);
    const tile = page
      .locator('.Board__tiles button.Tile')
      .filter({ has: page.getByText(TILE_LABEL, { exact: true }) });
    await expect(tile).toHaveCount(1);
    await expect(tile).toBeVisible();
    await expect(tile.locator('.Symbol__image')).toBeVisible();
  }

  test('saves the original after a failed removal without retrying', async ({
    page
  }, testInfo) => {
    const useTouch = testInfo.project.name.startsWith('mobile-');
    const { harness, editor, preview } = await openTileAfterFailedRemoval(
      page,
      useTouch
    );
    // InputImage may re-encode the PNG before the editor receives it.
    const original = await preview.evaluate(async image => {
      const response = await fetch(image.src);
      return Array.from(new Uint8Array(await response.arrayBuffer()));
    });
    expect(original.length).toBeGreaterThan(0);
    expect(harness.backgroundRequests).toHaveLength(1);
    expect(harness.mediaUploads).toHaveLength(0);

    await saveTile(page, editor, useTouch);
    expect(harness.backgroundRequests).toHaveLength(1);
    expect(harness.mediaUploads).toHaveLength(1);

    const [upload] = harness.mediaUploads;
    expect(upload.authorization).toBe(`Bearer ${AUTH_TOKEN}`);
    expect(upload.files).toHaveLength(1);
    const [file] = upload.files;
    expect(file.type).toBe('image/png');
    expect(Buffer.from(await file.arrayBuffer())).toEqual(Buffer.from(original));
  });

  test('preserves the original, restores it, and saves the rembg candidate', async ({
    page
  }, testInfo) => {
    const useTouch = testInfo.project.name.startsWith('mobile-');
    const {
      harness,
      editor,
      removalButton,
      removalStatus,
      preview,
      originalPreviewUrl
    } = await openTileAfterFailedRemoval(page, useTouch);

    await acceptPrivacyConfirmation(page, () =>
      activate(removalButton, useTouch)
    );
    await expect(removalStatus).toContainText('已切换为透明背景候选');
    const processedPreviewUrl = await preview.getAttribute('src');
    expect(processedPreviewUrl).toMatch(/^blob:/);
    expect(processedPreviewUrl).not.toBe(originalPreviewUrl);

    const restoreButton = editor.getByRole('button', { name: '恢复原图' });
    await activate(restoreButton, useTouch);
    await expect(removalStatus).toContainText('已恢复原图');
    await expect(preview).toHaveAttribute('src', originalPreviewUrl);

    await acceptPrivacyConfirmation(page, () =>
      activate(removalButton, useTouch)
    );
    await expect(removalStatus).toContainText('已切换为透明背景候选');
    await saveTile(page, editor, useTouch);
    expect(harness.mediaUploads).toHaveLength(1);
    expect(harness.mediaUploads[0].authorization).toBe(`Bearer ${AUTH_TOKEN}`);
    expect(harness.mediaUploads[0].body).toContain(
      'filename="pictogram-no-background.png"'
    );

    expect(harness.backgroundRequests).toHaveLength(3);
    for (const request of harness.backgroundRequests) {
      expect(request.authorization).toBe(`Bearer ${AUTH_TOKEN}`);
      expect(request.body).toContain('name="image"');
    }
  });
});
