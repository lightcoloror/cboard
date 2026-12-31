const assert = require('node:assert/strict');
const path = require('node:path');
const { persistAuthenticatedUser } = require('../../tests/offline/helpers/authentication.js');
const {
  boardTile,
  button,
  check,
  generate,
  input,
  mode,
  openBoard,
  openBoardMenu,
  openCandidates,
  clearSentence,
  output,
  results,
  showInput
} = require('../helpers/board-navigator.cjs');

const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

async function mockedSpeech(page) {
  await page.addInitScript(() => {
    window.syntheticSpeech = [];
    if (window.speechSynthesis) {
      window.speechSynthesis.speak = utterance => {
        window.syntheticSpeech.push(utterance.text);
        setTimeout(() => utterance.dispatchEvent(new Event('end')), 0);
      };
    }
  });
}

async function setupAuthenticatedCare(page) {
  const profile = {
    id: 'synthetic-b4b-patient',
    familyId: 'synthetic-b4b-family',
    relationship: { role: 'patient', defaultMode: 'expression' }
  };
  await page.route('**/api/care/**', route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(page.url()).origin) return route.fallback();
    let json = { ...profile, cursor: 1, permissions: ['read'], resources: [] };
    if (url.pathname === '/api/care/profiles') json = [profile];
    if (url.pathname === '/api/care/context') json = { selectedProfileId: profile.id };
    if (url.pathname.endsWith('/favorites')) json = { items: [] };
    return route.fulfill({ json });
  });
  if (page.url() === 'about:blank') {
    await openBoard(page);
  }
  await persistAuthenticatedUser(page, 'synthetic-b4b-token', { locale: 'zh-CN' });
  await page.evaluate(
    id =>
      localStorage.setItem(
        'care-funding-v1:playwright-private-picture-user:' + id,
        'synthetic-b4b-funding'
      ),
    profile.id
  );
}

async function assertNoHorizontalOverflow(locator, label) {
  const measured = await locator.evaluateAll(nodes =>
    nodes.map(node => ({
      tag: node.tagName,
      className: typeof node.className === 'string' ? node.className : '',
      clientWidth: node.clientWidth,
      scrollWidth: node.scrollWidth,
      overflowPx: node.scrollWidth - node.clientWidth
    }))
  );
  const offenders = measured.filter(item => item.overflowPx > 1);
  assert.deepEqual(
    offenders,
    [],
    `${label} 发生横向溢出: ${JSON.stringify(offenders)}`
  );
  return measured;
}

async function assertReachableAndClickable(locator, label, minHeight = 44) {
  await locator.scrollIntoViewIfNeeded();
  await check(locator).toBeVisible();
  const info = await locator.evaluate(node => {
    const rect = node.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    return {
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      hitInside: Boolean(hit && (node.contains(hit) || hit.contains(node)))
    };
  });
  assert(
    info.height >= minHeight - 0.5,
    `${label} 触控高度不足 ${minHeight}px: ${info.height}`
  );
  assert(
    info.left >= -1 && info.right <= info.viewportWidth + 1,
    `${label} 横向越界: left=${info.left}, right=${info.right}, vw=${info.viewportWidth}`
  );
  assert(info.hitInside, `${label} 中心点被遮挡`);
  return info;
}

async function h14BrokenImageAndSlowCache({ page, row, outputDir }) {
  await mockedSpeech(page);
  // Simulate stalled CacheStorage (match / keys / open never settle) so any
  // unguarded cache wait would freeze expression or receiver rendering.
  await page.addInitScript(() => {
    const never = () => new Promise(() => {});
    Object.defineProperty(window, 'caches', {
      configurable: true,
      value: {
        match: never,
        keys: never,
        open: never,
        has: never,
        delete: never
      }
    });
  });

  // Discover the root "我要喝水" symbol path first, then corrupt it and the
  // emergency help-me pictogram on reload.
  await openBoard(page);
  await mode(page, 'express');
  const waterTile = boardTile(page, '我要喝水', false);
  const waterAsset = await waterTile.locator('.Symbol').getAttribute('image');
  assert(waterAsset, '未读取到“我要喝水”图标路径');

  let brokenAssetHits = 0;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (
      url.pathname === waterAsset ||
      url.pathname.endsWith('/help-me.png') ||
      url.pathname.endsWith('/help.svg')
    ) {
      brokenAssetHits += 1;
      return route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: Buffer.from('corrupt-image-bytes')
      });
    }
    return route.fallback();
  });

  await openBoard(page);
  await mode(page, 'express');
  const brokenTile = boardTile(page, '我要喝水', false);
  const fallback = brokenTile.locator('.Symbol__fallback');
  await check(fallback).toBeVisible();
  await check(fallback).toContainText('我要喝水 · 图片暂不可用');
  assert(brokenAssetHits >= 1, '未命中坏图路由注入');

  // Core expression interaction must remain completely unblocked under stalled CacheStorage + broken image.
  const started = performance.now();
  await brokenTile.click();
  await check(output(page)).toHaveText(['我要喝水']);
  await check(
    page.locator('.Board__output .Symbol__fallback').first()
  ).toContainText('我要喝水 · 图片暂不可用');

  const expressionPanel = await openCandidates(page);
  const candidate = expressionPanel.locator('article').first();
  await check(candidate).toBeVisible();
  await check(button(expressionPanel, '播报这句')).toHaveCount(0);
  const confirmBtn = button(candidate, '就是这句');
  await check(confirmBtn).toBeEnabled();
  await confirmBtn.click();
  const speakBtn = button(expressionPanel, '播报这句');
  await check(speakBtn).toBeEnabled();
  const spokenBefore = await page.evaluate(() => window.syntheticSpeech.length);
  await speakBtn.click();
  await check.poll(() => page.evaluate(() => window.syntheticSpeech.length))
    .toBeGreaterThan(spokenBefore);
  await button(expressionPanel, '返回').click();
  const expressDurationMs = Math.round(performance.now() - started);
  assert(
    expressDurationMs < 4000,
    `慢缓存阻塞了核心表达交互 (${expressDurationMs} ms)`
  );

  // Emergency dialog broken pictogram degrades cleanly while tap-to-speak & large text work.
  await button(page, '紧急求助').click();
  const emergencyDialog = page.getByRole('dialog', { name: '紧急求助' });
  await check(emergencyDialog).toBeVisible();
  const firstPhrase = emergencyDialog
    .getByRole('button', { name: /^显示并朗读紧急短句/ })
    .first();
  await firstPhrase.click();
  await check(
    emergencyDialog.locator('.CommunicationSupportPanel__emergencyDisplay')
  ).toBeVisible();
  await page.screenshot({
    path: path.join(outputDir, 'H14-broken-image-slow-cache.png'),
    animations: 'disabled'
  });
  await button(emergencyDialog, '返回沟通').click();
  await check(emergencyDialog).toBeHidden();

  await clearSentence(page);

  row.h14 = {
    waterAsset,
    brokenAssetHits,
    expressDurationMs,
    spoken: await page.evaluate(() => window.syntheticSpeech.slice())
  };
}

async function h16Narrow200Settings({ page, row, outputDir }) {
  await page.setViewportSize({ width: 360, height: 640 });
  await openBoard(page);

  const applyFontScale200 = async () => {
    const applied = await page.locator('html').evaluate(node => {
      node.style.fontSize = '28px';
      return parseFloat(getComputedStyle(node).fontSize);
    });
    assert(Math.abs(applied - 28) <= 0.5, `200% 根字号未生效: ${applied}`);
    return applied;
  };
  await applyFontScale200();

  // Part A: 显示与易用性 (CommunicationAccessibilityDialog) at 360px + 200% font size
  const menu = await openBoardMenu(page);
  const caregiverTools = menu.getByRole('region', { name: '更多与设置面板' });
  await check(caregiverTools).toBeVisible();
  await assertNoHorizontalOverflow(caregiverTools, '360px 200% 照护工具栏');
  const openA11yBtn = caregiverTools.getByRole('button', { name: /^显示与易用性/ });
  await assertReachableAndClickable(openA11yBtn, '显示与易用性入口');
  await openA11yBtn.click();

  const a11yDialog = page.getByRole('dialog', { name: '显示与易用性' });
  await check(a11yDialog).toBeVisible();
  await assertNoHorizontalOverflow(
    page.locator('html'),
    '显示与易用性 html'
  );
  await assertNoHorizontalOverflow(
    a11yDialog.locator('.CommunicationSupportPanel__accessibilityHeader'),
    '显示与易用性顶栏'
  );
  await assertNoHorizontalOverflow(
    a11yDialog.locator('.CommunicationSupportPanel__accessibilityScreen'),
    '显示与易用性内容区'
  );
  await assertNoHorizontalOverflow(
    a11yDialog.locator('.CommunicationSupportPanel__preferenceSection'),
    '显示与易用性各分组卡片'
  );

  const backToComm = button(a11yDialog, '返回沟通');
  const highContrastBtn = button(a11yDialog, '未开启');
  const extraLargeFontBtn = button(a11yDialog, '超大');
  const largeGridBtn = button(a11yDialog, '大图');
  const popularityOrderBtn = button(a11yDialog, '常用优先');
  const replayGuideBtn = button(a11yDialog, '重新查看使用引导');

  await assertReachableAndClickable(backToComm, '返回沟通');
  await assertReachableAndClickable(highContrastBtn, '高对比度开关');
  await highContrastBtn.click();
  await check(button(a11yDialog, '已开启')).toBeVisible();

  await assertReachableAndClickable(extraLargeFontBtn, '超大字体按钮');
  await extraLargeFontBtn.click();
  await applyFontScale200();

  await assertReachableAndClickable(largeGridBtn, '大图列数按钮');
  await largeGridBtn.click();

  await assertReachableAndClickable(popularityOrderBtn, '常用优先按钮');
  await assertReachableAndClickable(replayGuideBtn, '重新查看使用引导按钮');
  await assertNoHorizontalOverflow(
    a11yDialog.locator('.CommunicationSupportPanel__accessibilityScreen'),
    '显示与易用性切换后内容区'
  );
  await page.screenshot({
    path: path.join(outputDir, 'H16-accessibility-dialog-360-200pct.png'),
    animations: 'disabled'
  });

  await backToComm.scrollIntoViewIfNeeded();
  await backToComm.click();
  await check(a11yDialog).toBeHidden();
  await check(page.locator('.CommunicationSupportHighContrast')).toHaveCount(1);
  await check(page.locator('.CommunicationSupportGrid--2')).toHaveCount(1);
  await assertNoHorizontalOverflow(page.locator('.Board'), '切换后主图板');

  // Part B: /settings, /settings/display & /settings/communication-support at 360px + 200% font size
  await applyFontScale200();
  await openBoardMenu(page);
  const unlockBtn = button(menu, '解锁');
  for (let i = 0; i < 4; i += 1) {
    await unlockBtn.click();
  }
  const continueEditing = page.getByRole('button', {
    name: /继续编辑|Continue editing/
  });
  const unlockDialog = page.getByRole('dialog').filter({ has: continueEditing });
  if (await continueEditing.isVisible()) {
    await continueEditing.click();
    await check(unlockDialog).toBeHidden();
  }

  await check(menu).toBeVisible();
  await menu.getByRole('link', { name: /^全部系统设置/ }).click();
  await check(page).toHaveURL(/\/settings$/);
  await applyFontScale200();

  const skipSettingsTour = page.locator('[data-test-id="button-skip"]:visible');
  if (await skipSettingsTour.isVisible()) {
    await assertNoHorizontalOverflow(
      page.locator('html'),
      '/settings 引导层 html'
    );
    await skipSettingsTour.click();
    await check(skipSettingsTour).toBeHidden();
  }

  const settingsDialog = page.getByRole('dialog').last();
  await check(settingsDialog).toBeVisible();
  await assertNoHorizontalOverflow(page.locator('html'), '/settings html');
  await assertNoHorizontalOverflow(
    settingsDialog.locator("[class*='FullScreenDialog-appBar']"),
    '/settings 顶栏'
  );
  await assertNoHorizontalOverflow(
    settingsDialog.locator("[class*='FullScreenDialog-container']"),
    '/settings 滚动容器'
  );
  await assertNoHorizontalOverflow(
    settingsDialog.locator('.Settings__section'),
    '/settings 各分组卡片'
  );

  // Verify guest row and login/signup button do not overlap and both are clickable.
  const guestLink = settingsDialog
    .locator('a[href="/settings/people"]')
    .first();
  const loginBtn = settingsDialog.locator('a[href="/login-signup"]').first();
  await guestLink.scrollIntoViewIfNeeded();
  const overlap = await settingsDialog.evaluate(root => {
    const a = root
      .querySelector('a[href="/settings/people"] .Settings__Item__Container')
      ?.getBoundingClientRect();
    const b = root.querySelector('a[href="/login-signup"]')?.getBoundingClientRect();
    if (!a || !b) return { missing: true };
    const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
    const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
    return { area: xOverlap * yOverlap };
  });
  assert.equal(overlap.area, 0, `/settings 访客与登录按钮发生重叠: ${JSON.stringify(overlap)}`);
  await assertReachableAndClickable(loginBtn, '/settings 登录或注册按钮');
  await page.screenshot({
    path: path.join(outputDir, 'H16-settings-page-360-200pct.png'),
    animations: 'disabled'
  });

  // Navigate to /settings/display
  const displayLink = settingsDialog
    .locator('a[href="/settings/display"]')
    .first();
  await displayLink.scrollIntoViewIfNeeded();
  await displayLink.click();
  await check(page).toHaveURL(/\/settings\/display$/);
  await applyFontScale200();

  const displayDialog = page.getByRole('dialog').last();
  await assertNoHorizontalOverflow(
    displayDialog.locator('.Display'),
    '/settings/display 面板'
  );
  const saveDisplayBtn = displayDialog.locator('#save-button');
  await assertReachableAndClickable(saveDisplayBtn, '/settings/display 保存按钮');
  const fontSizeSelect = displayDialog.locator('#fontSize');
  await fontSizeSelect.scrollIntoViewIfNeeded();
  await check(fontSizeSelect).toBeVisible();
  await page.screenshot({
    path: path.join(outputDir, 'H16-settings-display-360-200pct.png'),
    animations: 'disabled'
  });
  await saveDisplayBtn.click();
  await check(page).toHaveURL(/\/settings$/);

  row.h16 = {
    viewport: { width: 360, height: 640 },
    rootFontPx: 28,
    accessibilityDialogChecked: true,
    settingsMainChecked: true,
    settingsDisplayChecked: true
  };
}

async function r015Ocr120And80Guardrail({ page, row, outputDir }) {
  await setupAuthenticatedCare(page);
  let ocrRequests = 0;
  const rawOcrParagraph =
    '请先喝半杯温水。' +
    '休息一会儿再测量血压，'.repeat(10) +
    '有不舒服告诉我。';

  await page.route('**/api/gpt/communication/ocr', route => {
    if (new URL(route.request().url()).origin !== new URL(page.url()).origin) {
      return route.fallback();
    }
    ocrRequests += 1;
    return route.fulfill({
      status: 200,
      json: {
        text: rawOcrParagraph,
        provider: 'synthetic-e2e-ocr',
        sourceStored: false
      }
    });
  });

  await openBoard(page);
  await mode(page, 'receive');

  // Hidden by default; enabled via /settings "图片识字（OCR）" switch
  const ocrEntry = page.locator('[data-testid="receiver-ocr-camera"]');
  await check(ocrEntry).toHaveCount(0);
  await check(button(page, '图片识字')).toHaveCount(0);
  await page.goto('/settings', { waitUntil: 'domcontentloaded' });
  const settingsTour = page.locator('[data-test-id="button-skip"]:visible');
  if (await settingsTour.isVisible()) await settingsTour.click();
  const receiverSettings = page.locator('[data-testid="receiver-settings-section"]');
  await check(receiverSettings).toBeVisible();
  const ocrSwitch = receiverSettings.getByLabel('图片识字（OCR）');
  await check(ocrSwitch).not.toBeChecked();
  await ocrSwitch.check();
  await check(ocrSwitch).toBeChecked();
  await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
  await mode(page, 'receive');
  await check(ocrEntry).toBeVisible();
  await ocrEntry.click();

  const ocrDialog = page
    .getByRole('dialog')
    .filter({ hasText: '从图片提取文字' });
  await check(ocrDialog).toBeVisible();
  await check(ocrDialog).toContainText('120 字');
  await ocrDialog.locator('input[type="file"]').setInputFiles({
    name: 'synthetic-ocr.png',
    mimeType: 'image/png',
    buffer: PIXEL_PNG
  });
  await button(ocrDialog, '发送并识别').click();
  await check(ocrDialog).toBeHidden();
  assert.equal(ocrRequests, 1, '图片识字请求次数异常');

  await showInput(page);
  const recognizedText = await input(page).inputValue();
  assert.equal(
    Array.from(recognizedText).length,
    120,
    '识字草稿未按 120 Unicode 码点上限保留'
  );
  await check(
    page.getByText(/图片识字最多填入 120 字草稿.*一次说一句（最多 80 字）/)
  ).toBeVisible();
  await check(results(page)).toBeHidden();

  // Clicking match at 120 chars triggers 80-char guardrail and preserves full text.
  await generate(page).click();
  await check(
    page.getByText('一次说一句（最多 80 字），更方便 TA 看图。', {
      exact: true
    })
  ).toBeVisible();
  await check(input(page)).toHaveValue(recognizedText);
  await check(results(page)).toBeHidden();

  // Pick single sentence chip -> matches normally -> restore button still brings back full 120-char OCR draft.
  await button(page, '选用单句：请先喝半杯温水。').click();
  await check(input(page)).toHaveValue('请先喝半杯温水。');
  await generate(page).click();
  await check(results(page)).toBeVisible();
  await check(
    results(page).locator('.CommunicationSupportPanel__matchPreview img').first()
  ).toBeVisible();

  const restoreOcrBtn = button(page, '恢复识字原文');
  await check(restoreOcrBtn).toBeVisible();
  await restoreOcrBtn.click();
  await check(input(page)).toHaveValue(recognizedText);

  // Verify 81 / 80 / 79 char boundaries
  const text81 = '水'.repeat(81);
  await input(page).fill(text81);
  await generate(page).click();
  await check(
    page.getByText('一次说一句（最多 80 字），更方便 TA 看图。', {
      exact: true
    })
  ).toBeVisible();
  await check(input(page)).toHaveValue(text81);
  await check(results(page)).toBeHidden();

  for (const len of [80, 79]) {
    const boundarySentence = '水'.repeat(len);
    await input(page).fill(boundarySentence);
    await generate(page).click();
    await check(results(page)).toBeVisible();
    await check(
      results(page)
        .locator('.CommunicationSupportPanel__matchPreview img')
        .first()
    ).toBeVisible();
  }
  await page.screenshot({
    path: path.join(outputDir, 'R015-ocr-120-80-guardrail.png'),
    animations: 'disabled'
  });

  row.r015 = {
    ocrRequests,
    recognizedChars: Array.from(recognizedText).length,
    boundariesVerified: [120, 81, 80, 79]
  };
}

async function r012PictogramReviewAndCuration({ page, row, outputDir }) {
  await setupAuthenticatedCare(page);

  const autoPublishRequests = [];
  let searchCalls = 0;
  let curatedDownloads = 0;
  let aiGenCalls = 0;

  page.on('request', request => {
    const url = new URL(request.url());
    if (
      ['POST', 'PUT', 'PATCH'].includes(request.method()) &&
      /^\/api\/(?:board(?:\/|$)|media(?:\/|$)|communicator(?:\/|$)|settings(?:\/|$))/.test(
        url.pathname
      )
    ) {
      autoPublishRequests.push({
        method: request.method(),
        pathname: url.pathname
      });
    }
  });

  await page.route('**/api/pictograms/search', async route => {
    searchCalls += 1;
    const body = JSON.parse(route.request().postData() || '{}');
    const tokens = body.tokens || [];
    const resultsList = [];
    for (const token of tokens) {
      if (token === '靐') {
        resultsList.push(
          // Negative 1: missing image URL
          {
            token,
            pictogram: {
              id: 'neg-no-image',
              imageUrl: '',
              label: token,
              source: {
                provider: 'arasaac',
                originalId: '101',
                name: 'ARASAAC',
                license: 'CC BY-NC-SA 4.0',
                sourceUrl: 'https://arasaac.org/pictograms/101'
              }
            }
          },
          // Negative 2: unreleased / pending drift review
          {
            token,
            assetIdentity: { reviewStatus: 'drift_pending_review' },
            pictogram: {
              id: 'neg-unreleased',
              imageUrl: '/pictograms/arasaac/102/image',
              label: token,
              source: {
                provider: 'arasaac',
                originalId: '102',
                name: 'ARASAAC',
                license: 'CC BY-NC-SA 4.0',
                sourceUrl: 'https://arasaac.org/pictograms/102'
              }
            }
          },
          // Negative 3: untrusted cross-origin URL
          {
            token,
            pictogram: {
              id: 'neg-foreign-url',
              imageUrl: 'https://foreign.invalid/pictograms/arasaac/103/image',
              label: token,
              source: {
                provider: 'arasaac',
                originalId: '103',
                name: 'ARASAAC',
                license: 'CC BY-NC-SA 4.0',
                sourceUrl: 'https://arasaac.org/pictograms/103'
              }
            }
          },
          // Negative 4: private-library path must never pass public search filter
          {
            token,
            pictogram: {
              id: 'neg-private-path',
              imageUrl: '/communication/private-library/image',
              label: token,
              source: {
                provider: 'arasaac',
                originalId: '104',
                name: 'ARASAAC',
                license: 'CC BY-NC-SA 4.0',
                sourceUrl: 'https://arasaac.org/pictograms/104'
              }
            }
          },
          // Candidate A: wrong suggestion to be rejected by caregiver
          {
            token,
            pictogram: {
              id: 'wrong-arasaac-9001',
              imageUrl: '/pictograms/arasaac/9001/image',
              label: '错误拐杖图',
              visualReview: 'uncertain',
              source: {
                provider: 'arasaac',
                originalId: '9001',
                name: 'ARASAAC',
                license: 'CC BY-NC-SA 4.0',
                sourceUrl: 'https://arasaac.org/pictograms/9001'
              }
            }
          },
          // Candidate B: trusted curated/{id} media
          {
            token,
            pictogram: {
              id: 'curated-walking-aid-01',
              imageUrl: '/pictograms/curated/walking-aid-01/image',
              label: token,
              visualReview: 'clear',
              source: {
                provider: 'tuyujia-curated',
                originalId: 'walking-aid-01',
                name: '图语家精选图库',
                license: 'CC BY 4.0',
                sourceUrl: 'https://creativecommons.org/licenses/by/4.0/'
              }
            }
          }
        );
      }
    }
    return route.fulfill({
      status: 200,
      json: {
        results: resultsList,
        completedTokens: tokens
      }
    });
  });

  await page.route('**/api/pictograms/arasaac/9001/image', route =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL_PNG })
  );
  await page.route('**/api/pictograms/curated/walking-aid-01/image', route => {
    curatedDownloads += 1;
    // Note: the preview <Symbol> GETs the image once on render, then
    // confirmOnlinePictogram GETs via axios. Serve valid PNG on preview (call 1),
    // corrupt bytes on first confirm click (call 2 -> negative corrupt image test),
    // and valid PNG on retry confirm click (call 3).
    const isAxiosBlobFetch =
      route.request().resourceType() === 'xhr' ||
      route.request().resourceType() === 'fetch';
    if (isAxiosBlobFetch && row._curatedConfirmAttempts === 0) {
      row._curatedConfirmAttempts = 1;
      return route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: Buffer.from('corrupt-non-decodable-png')
      });
    }
    if (isAxiosBlobFetch) {
      row._curatedConfirmAttempts = (row._curatedConfirmAttempts || 0) + 1;
    }
    return route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: PIXEL_PNG
    });
  });
  row._curatedConfirmAttempts = 0;

  await page.route('**/api/gpt/communication/pictogram-generation', route => {
    aiGenCalls += 1;
    return route.fulfill({
      status: 200,
      json: {
        imageBase64: PIXEL_PNG.toString('base64'),
        mimeType: 'image/png',
        provider: 'synthetic-ai',
        model: 'synthetic-v1',
        generationId: 'gen_blocked_01',
        useScope: 'device-private',
        sourceStored: false,
        publicLicenseDeclared: false,
        providerTermsApply: true,
        visualReview: 'blocked'
      }
    });
  });

  await openBoard(page);
  await mode(page, 'receive');
  await showInput(page);
  await input(page).fill('靐');
  await generate(page).click();

  const missingDetails = page
    .locator('details.CommunicationSupportPanel__receiverTools')
    .filter({ hasText: '缺图维护' });
  await missingDetails.locator('summary').click();
  const missingQueue = missingDetails.locator(
    '.CommunicationSupportPanel__missingQueue'
  );
  await check(missingQueue).toBeVisible();

  await button(missingQueue, '在线搜索缺图').click();
  await check(missingQueue).toContainText(
    '在线搜索完成，请确认建议后再使用。'
  );

  const tokenItem = missingQueue
    .locator('.CommunicationSupportPanel__missingQueueItem')
    .filter({ hasText: '靐' })
    .first();
  const suggestions = tokenItem.locator(
    '.CommunicationSupportPanel__onlineSuggestion'
  );
  // 3 invalid candidates (missing image, unreleased, cross-origin) must be filtered out; only 2 remain.
  await check(suggestions).toHaveCount(2);

  // Reject wrong picture ("错误拐杖图")
  const wrongCard = suggestions.filter({ hasText: '错误拐杖图' });
  await check(wrongCard).toBeVisible();
  await button(wrongCard, '这张不合适').click();
  await check(suggestions).toHaveCount(1);
  const afterRejectStore = await page.evaluate(() =>
    JSON.parse(
      localStorage.getItem('cboard_communication_missing_tokens') || '[]'
    )
  );
  const targetAfterReject = afterRejectStore.find(
    item => item.normalizedToken === '靐'
  );
  assert(
    targetAfterReject?.rejectedPictureIds?.includes('wrong-arasaac-9001'),
    '被拒错图未写入 rejectedPictureIds'
  );

  // Remaining candidate is trusted curated/walking-aid-01
  const curatedCard = suggestions.filter({ hasText: '图语家精选图库' });
  await check(curatedCard).toBeVisible();
  await check(curatedCard).toContainText('小图与词义相符，仍请核对');

  // 1st click hits corrupt image bytes -> rejected without adopting
  await button(curatedCard, '确认使用').click();
  await check(missingQueue).toContainText(
    '图片下载或本机保存失败，尚未采用，请重试。'
  );
  await check(tokenItem).toContainText('有建议');

  // 2nd click downloads valid PNG bytes -> adopted & verified offline-available
  await button(curatedCard, '确认使用').click();
  await check(tokenItem).toContainText('已解决');
  await check(tokenItem).toContainText('图片已核验可离线使用');

  // Cut off online pictogram gateway and re-match to prove embedded local persistence
  await page.route('**/api/pictograms/curated/**', route =>
    route.abort('internetdisconnected')
  );
  await input(page).fill('靐');
  await generate(page).click();
  await check(
    results(page).locator('img[src^="data:image/png;base64,"]').first()
  ).toBeVisible();

  // Second unknown token: verify library-first gate, blocked AI generation negative case,
  // and synthetic device-private picture staying strictly local without auto-publication.
  await input(page).fill('齉');
  await generate(page).click();
  const secondItem = missingQueue
    .locator('.CommunicationSupportPanel__missingQueueItem')
    .filter({ hasText: '齉' })
    .first();
  await check(secondItem).toContainText('先查图库，没有合适的图再生成。');
  await check(button(secondItem, 'AI 生成图符')).toHaveCount(0);

  await button(missingQueue, '在线搜索缺图').click();
  await check(button(secondItem, 'AI 生成图符')).toBeVisible();
  await button(secondItem, 'AI 生成图符').click();
  await check(missingQueue).toContainText(
    '生成图可能表达相反或错误的意思，已拦截。可选择本机图片。'
  );
  assert.equal(aiGenCalls, 1);

  await button(secondItem, '选择本机图片').click();
  const privateDialog = page
    .getByRole('dialog')
    .filter({ hasText: '选择本机图片' });
  await check(privateDialog).toBeVisible();
  await privateDialog.locator('input[type="file"]').setInputFiles({
    name: 'synthetic-private-cup.png',
    mimeType: 'image/png',
    buffer: PIXEL_PNG
  });
  await check(secondItem).toContainText('已解决');
  await check(secondItem).toContainText('仅本机私图，不会同步');

  const finalMissingStore = await page.evaluate(() =>
    JSON.parse(
      localStorage.getItem('cboard_communication_missing_tokens') || '[]'
    )
  );
  const curatedSaved = finalMissingStore.find(
    item => item.normalizedToken === '靐'
  );
  const privateSaved = finalMissingStore.find(
    item => item.normalizedToken === '齉'
  );
  assert.equal(curatedSaved?.resolvedPictogram?.source?.provider, 'tuyujia-curated');
  assert.equal(privateSaved?.source, 'device-private');
  assert.equal(
    privateSaved?.resolvedPictogram?.source?.provider,
    'device-private'
  );
  assert.deepEqual(
    autoPublishRequests,
    [],
    `检测到越权自动发布请求: ${JSON.stringify(autoPublishRequests)}`
  );

  await page.screenshot({
    path: path.join(outputDir, 'R012-pictogram-review-curation.png'),
    animations: 'disabled'
  });

  row.r012 = {
    searchCalls,
    curatedDownloads,
    curatedConfirmAttempts: row._curatedConfirmAttempts,
    aiGenCalls,
    autoPublishRequests: autoPublishRequests.length
  };
  delete row._curatedConfirmAttempts;
}

module.exports = [
  { id: 'batch4-H14', test: h14BrokenImageAndSlowCache },
  {
    id: 'batch4-H16',
    options: { viewport: { width: 360, height: 640 }, hasTouch: true },
    test: h16Narrow200Settings
  },
  { id: 'batch4-R015', test: r015Ocr120And80Guardrail },
  { id: 'batch4-R012', test: r012PictogramReviewAndCuration }
];
