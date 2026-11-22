import { expect, test } from '@playwright/test';
import {
  activate,
  blockRemoteHttpRequests,
  completeCommunicationOnboarding,
  dismissBoardTour,
  installBrowserTtsHarness,
  openPatientExpression
} from './helpers/communicationSupport';
import { persistAuthenticatedUser } from './helpers/authentication';

test.use({ locale: 'zh-CN', bypassCSP: true, serviceWorkers: 'block' });

const CANDIDATE_SEL = 'button.CommunicationSupportPanel__candidate';

async function selectBoardPath(page, touch, path) {
  for (const label of path) {
    const tile = page
      .locator('button.Tile')
      .filter({
        has: page.locator('.Symbol__label', {
          hasText: new RegExp(`^${label}$`)
        })
      })
      .first();
    await expect(tile).toBeVisible();
    await activate(tile, touch);
  }
}

async function openRootAndPickPaths(page, touch, paths, { stallSpeech = false } = {}) {
  await page.addInitScript(shouldStallSpeech => {
    localStorage.setItem(
      'cboard_communication_preferences',
      JSON.stringify({
        candidateAutoplayDelaySeconds: 0,
        onboardingComplete: true
      })
    );
    if (shouldStallSpeech) {
      window.speechSynthesis.cancel = () => {};
      window.speechSynthesis.speak = () => {};
    }
  }, stallSpeech);
  if (!stallSpeech) {
    await installBrowserTtsHarness(page);
  }
  await blockRemoteHttpRequests(page);
  await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
  await dismissBoardTour(page, touch);

  for (let index = 0; index < paths.length; index += 1) {
    if (index > 0) {
      await page.goBack();
      await expect(
        page
          .locator('button.Tile .Symbol__label', { hasText: /^核心词$/ })
          .first()
      ).toBeVisible();
    }
    await selectBoardPath(page, touch, paths[index]);
  }
}

async function enterRoundOneFromOutput(page, touch, expectedWords) {
  await expect(page.locator('.Board__output .Symbol__label')).toHaveText(
    expectedWords
  );
  const panel = page.locator('.CommunicationSupportPanel');
  await openPatientExpression(panel, touch);
  await activate(
    panel.getByRole('button', { name: '确认、补说与更正' }),
    touch
  );
  await activate(panel.getByRole('button', { name: '本地成句', exact: true }), touch);
  return panel;
}

async function readHistory(page) {
  return page.evaluate(() =>
    JSON.parse(localStorage.getItem('cboard_communication_history') || '[]')
  );
}

async function withIsolatedPage(browser, baseURL, touch, fn) {
  const context = await browser.newContext({
    baseURL,
    locale: 'zh-CN',
    bypassCSP: true,
    serviceWorkers: 'block',
    hasTouch: touch
  });
  const subPage = await context.newPage();
  try {
    return await fn(subPage);
  } finally {
    await context.close();
  }
}

async function showPartnerDraftAndConfirmAssistance(page, partner, touch) {
  const showReplyBtn = partner.getByRole('button', {
    name: '展示这句回问',
    exact: true
  });
  await expect(showReplyBtn).toBeEnabled();
  await activate(showReplyBtn, touch);

  const assistanceDialog = page.getByRole('dialog', {
    name: '由伙伴辅助展示'
  });
  if (await assistanceDialog.isVisible().catch(() => false)) {
    await activate(
      assistanceDialog.getByRole('button', {
        name: '我会辅助解释，继续展示',
        exact: true
      }),
      touch
    );
  }
}

async function submitCaregiverClarificationQuestion(page, panel, touch, text) {
  const partner = panel.locator('section[aria-label="家属回问"]');
  await partner.locator('#receiver-input').fill(text);
  await activate(
    partner.getByRole('button', { name: '生成图片序列', exact: true }),
    touch
  );
  await showPartnerDraftAndConfirmAssistance(page, partner, touch);
  const latestReply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
  await expect(latestReply).toBeVisible();
  await expect(latestReply).toContainText(text);
  return partner;
}

async function readPreviewPictograms(locator) {
  await expectAllImagesLoaded(locator);
  return locator.evaluate(async root => {
    const imgs = Array.from(root.querySelectorAll('img'));
    const alts = imgs.map(node => node.getAttribute('alt') || '');
    const digests = [];
    for (const img of imgs) {
      const response = await fetch(img.currentSrc || img.src);
      const buffer = await response.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      digests.push(
        Array.from(new Uint8Array(digest))
          .map(byte => byte.toString(16).padStart(2, '0'))
          .join('')
      );
    }
    const row = root.querySelector('.CommunicationSupportPanel__candidatePictograms');
    const children = row ? Array.from(row.children) : [];
    const arrowIndices = [];
    let picIndex = 0;
    for (const child of children) {
      if (child.classList.contains('CommunicationSupportPanel__candidateTransferArrow')) {
        arrowIndices.push(picIndex);
      } else if (child.classList.contains('CommunicationSupportPanel__candidatePictogram')) {
        picIndex += 1;
      }
    }
    return {
      alts,
      digests,
      allLoaded: imgs.length > 0 && imgs.every(img => img.complete && img.naturalWidth > 0),
      arrowCount: arrowIndices.length,
      arrowBeforeIndex: arrowIndices.length === 1 ? arrowIndices[0] : -1
    };
  });
}

async function expectAllImagesLoaded(locator) {
  await expect
    .poll(async () => {
      const imgs = await locator.locator('img').evaluateAll(nodes =>
        nodes.map(node => ({
          complete: node.complete,
          naturalWidth: node.naturalWidth,
          src: node.getAttribute('src') || ''
        }))
      );
      return imgs.length > 0 && imgs.every(img => img.complete && img.naturalWidth > 0);
    })
    .toBe(true);
}

test('Scene 03: rejecting water candidates enables spill followup pictures and persists express confirmation', async ({
  page
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  await openRootAndPickPaths(page, touch, [
    ['核心词', '我'],
    ['饮品', '水']
  ]);
  const panel = await enterRoundOneFromOutput(page, touch, ['我', '水']);

  const round1 = panel.locator(CANDIDATE_SEL);
  await expect(round1).toHaveText(['我想喝水。', '请把水递给我。']);

  await activate(
    panel.getByRole('button', { name: '都不是／继续澄清' }),
    touch
  );

  // Clarification shows Scene 03 spill supplement and pictured followup choices.
  const spillSupplement = panel.locator('button[aria-label="补充图卡：洒了"]');
  await expect(spillSupplement).toBeVisible();
  await expectAllImagesLoaded(spillSupplement);

  const followup = panel.locator(CANDIDATE_SEL);
  await expect(followup).toHaveText(['水洒了。', '我要冷水。', '我不想喝水。']);
  await expectAllImagesLoaded(followup.nth(0));
  await expectAllImagesLoaded(followup.nth(1));
  await expectAllImagesLoaded(followup.nth(2));

  // No express history before patient explicit selection & confirm.
  expect((await readHistory(page)).filter(item => item.direction === 'express')).toHaveLength(0);

  await activate(followup.nth(0), touch);
  const confirmBtn = panel.getByRole('button', { name: '确认此句', exact: true });
  await expect(confirmBtn).toBeEnabled();
  await activate(confirmBtn, touch);
  await expect(
    panel.locator('.CommunicationSupportPanel__expressionMainAction')
  ).toHaveCount(2); // "更正上一条表达" + disabled "已确认"
  await expect(
    panel.getByRole('button', { name: '已确认', exact: true })
  ).toBeDisabled();

  const history = await readHistory(page);
  const express = history.filter(
    item => item.direction === 'express' && item.recordStatus === 'confirmed'
  );
  expect(express).toHaveLength(1);
  expect(express[0].sentence).toBe('水洒了。');
});

test('Scene 03: caregiver pictured clarification counts as receive only until patient confirms', async ({
  page
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  await openRootAndPickPaths(page, touch, [
    ['核心词', '我'],
    ['饮品', '水']
  ]);
  const panel = await enterRoundOneFromOutput(page, touch, ['我', '水']);
  await expect(panel.locator(CANDIDATE_SEL)).toHaveText([
    '我想喝水。',
    '请把水递给我。'
  ]);
  await activate(
    panel.getByRole('button', { name: '都不是／继续澄清' }),
    touch
  );

  const partner = await submitCaregiverClarificationQuestion(
    page,
    panel,
    touch,
    '水洒了吗？'
  );
  await expectAllImagesLoaded(
    partner.locator('.CommunicationSupportPanel__clarificationPictures')
  );

  let history = await readHistory(page);
  expect(history.filter(item => item.direction === 'receive')).toHaveLength(1);
  expect(history.filter(item => item.direction === 'express')).toHaveLength(0);

  const confirmReplyBtn = partner.getByRole('button', {
    name: '确认回问意思：水洒了。',
    exact: true
  });
  await expect(confirmReplyBtn).toBeVisible();
  await activate(confirmReplyBtn, touch);

  // Still 0 express records until explicit confirm button is pressed.
  history = await readHistory(page);
  expect(history.filter(item => item.direction === 'express')).toHaveLength(0);

  await expect(panel.locator(CANDIDATE_SEL)).toHaveText(['水洒了。']);
  const confirmBtn = panel.getByRole('button', { name: '确认此句', exact: true });
  await expect(confirmBtn).toBeEnabled();
  await activate(confirmBtn, touch);
  await expect(
    panel.getByRole('button', { name: '已确认', exact: true })
  ).toBeDisabled();

  history = await readHistory(page);
  expect(history.filter(item => item.direction === 'receive')).toHaveLength(1);
  const express = history.filter(
    item => item.direction === 'express' && item.recordStatus === 'confirmed'
  );
  expect(express).toHaveLength(1);
  expect(express[0].sentence).toBe('水洒了。');
});

test('Scene 09: action-linked meal negation followup and dual-picture supplement confirm "我不想吃饭。"', async ({
  page
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  await openRootAndPickPaths(page, touch, [
    ['核心词', '我'],
    ['食物', '蔬菜', '米饭']
  ]);
  const panel = await enterRoundOneFromOutput(page, touch, ['我', '米饭']);
  await expect(panel.locator(CANDIDATE_SEL)).toHaveText([
    '我想吃米饭。',
    '我想要米饭。'
  ]);
  await activate(
    panel.getByRole('button', { name: '都不是／继续澄清' }),
    touch
  );

  // Followup candidates show action-linked eating negation pictures.
  const followup = panel.locator(CANDIDATE_SEL);
  await expect(followup).toHaveText(['我不想吃饭。', '请把米饭递给我。']);
  await expectAllImagesLoaded(followup.nth(0));
  const srcs = await followup
    .nth(0)
    .locator('img')
    .evaluateAll(nodes => nodes.map(node => node.getAttribute('src') || ''));
  expect(srcs.some(src => src.includes('no.svg'))).toBe(true);
  expect(srcs.some(src => src.includes('38057.png'))).toBe(true);

  // Dual-picture supplement card links 不 + 吃饭 side-by-side.
  const noEatSupplement = panel.locator('button[aria-label="补充图卡：不想吃饭"]');
  await expect(noEatSupplement).toBeVisible();
  expect(await noEatSupplement.locator('img').count()).toBe(2);
  await expectAllImagesLoaded(noEatSupplement);

  await activate(noEatSupplement, touch);
  await expect(panel.locator(CANDIDATE_SEL)).toHaveText(['我不想吃饭。']);

  const confirmBtn = panel.getByRole('button', { name: '确认此句', exact: true });
  await expect(confirmBtn).toBeEnabled();
  await activate(confirmBtn, touch);
  await expect(
    panel.getByRole('button', { name: '已确认', exact: true })
  ).toBeDisabled();

  const express = (await readHistory(page)).filter(
    item => item.direction === 'express' && item.recordStatus === 'confirmed'
  );
  expect(express).toHaveLength(1);
  expect(express[0].sentence).toBe('我不想吃饭。');
});

test('Guards: double rejection does not loop and unpictured caregiver questions stay unconfirmed', async ({
  page
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  await openRootAndPickPaths(page, touch, [
    ['核心词', '我'],
    ['饮品', '水']
  ]);
  const panel = await enterRoundOneFromOutput(page, touch, ['我', '水']);

  // Reject Round 1 -> enters followup.
  await activate(
    panel.getByRole('button', { name: '都不是／继续澄清' }),
    touch
  );
  await expect(panel.locator(CANDIDATE_SEL)).toHaveText([
    '水洒了。',
    '我要冷水。',
    '我不想喝水。'
  ]);

  // Reject Round 2 -> must stop without looping or confirming.
  await activate(
    panel.getByRole('button', { name: '都不是／继续澄清' }),
    touch
  );
  await expect(panel.locator(CANDIDATE_SEL)).toHaveCount(0);
  await expect(panel).toContainText('已停止这组候选');
  await expect(page.locator('.Board__output .Symbol__label')).toHaveText([
    '我',
    '水'
  ]);

  // Unpictured caregiver question ("你要苏打水吗？") blocks picture confirmation.
  const partner = await submitCaregiverClarificationQuestion(
    page,
    panel,
    touch,
    '你要苏打水吗？'
  );
  await expect(partner).toContainText('这句回问缺少关键动作或对象图片');
  await expect(
    partner.getByRole('button', { name: /确认回问意思/ })
  ).toHaveCount(0);

  await activate(
    partner.getByRole('button', { name: '回问图卡不足，无法判断' }),
    touch
  );
  await expect(partner).toContainText('患者表示不是这个意思或无法判断');

  const history = await readHistory(page);
  expect(history.filter(item => item.direction === 'receive')).toHaveLength(1);
  expect(history.filter(item => item.direction === 'express')).toHaveLength(0);
});

test('Receiver guards: protects pictures by sourceSpan on new sentences and enforces exact person boundaries', async ({
  page
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  await blockRemoteHttpRequests(page);
  await installBrowserTtsHarness(page);

  const profile = {
    id: 'synthetic-clarify-patient',
    familyId: 'synthetic-clarify-family',
    relationship: { role: 'patient', defaultMode: 'expression' }
  };
  const careRequests = new Set();
  await page.route('**/api/care/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    careRequests.add(`${method} ${path}`);
    const body =
      path === '/api/care/profiles' && method === 'GET'
        ? [profile]
        : path === '/api/care/context' && method === 'GET'
        ? { selectedProfileId: profile.id }
        : path === '/api/care/context' && method === 'PUT' &&
          request.postDataJSON()?.profileId === profile.id
        ? { selectedProfileId: profile.id }
        : path === `/api/care/profiles/${profile.id}/favorites` && method === 'GET'
        ? { items: [] }
        : path === `/api/care/profiles/${profile.id}` && method === 'GET'
        ? {
            ...profile,
            cursor: 1,
            permissions: ['read'],
            resources: [
              {
                kind: 'board',
                id: 'synthetic-people-board',
                version: 1,
                seq: 1,
                value: {
                  name: '家人',
                  tileIds: ['person-zhangsan']
                }
              },
              {
                kind: 'tile',
                id: 'person-zhangsan',
                version: 1,
                seq: 1,
                value: {
                  label: '张三',
                  personId: 'person-zhangsan',
                  semanticDomain: 'people',
                  attribution: {
                    provider: 'device-private',
                    useScope: 'device-private'
                  }
                }
              }
            ]
          }
        : null;
    return route.fulfill({
      status: body === null ? 404 : 200,
      contentType: 'application/json',
      body: JSON.stringify(body)
    });
  });

  await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
  await dismissBoardTour(page, touch);
  await persistAuthenticatedUser(page, 'synthetic-clarify-token', {
    locale: 'zh-CN'
  });
  await page.evaluate(() =>
    localStorage.setItem(
      'care-funding-v1:playwright-private-picture-user:synthetic-clarify-patient',
      'synthetic-clarify-funding'
    )
  );
  await page.reload({ waitUntil: 'domcontentloaded' });
  await dismissBoardTour(page, touch);
  const onboarding = page.getByRole('dialog', {
    name: '双向沟通 · 第一次使用'
  });
  if (await onboarding.isVisible().catch(() => false)) {
    await completeCommunicationOnboarding(page, touch);
  }

  const panel = page.locator('.CommunicationSupportPanel');
  await activate(panel.getByRole('button', { name: '接收理解' }), touch);
  const workspace = page.getByRole('dialog', { name: '接收理解' });

  // 1) Picture-losing AI resegment on "水洒了。" is blocked and spill picture survives.
  await page.route('**/gpt/communication/resegment', route =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        contractVersion: 2,
        sourceText: '水洒了。',
        offsetUnit: 'unicode-code-point',
        requiresConfirmation: true,
        tokens: ['水洒', '了', '。'],
        segments: [
          { start: 0, end: 2, surface: '水洒' },
          { start: 2, end: 3, surface: '了' },
          { start: 3, end: 4, surface: '。' }
        ]
      })
    })
  );
  await workspace.locator('#receiver-input').fill('水洒了。');
  await activate(
    workspace.getByRole('button', { name: '生成图片序列', exact: true }),
    touch
  );
  const spillRow = workspace.locator('.CommunicationSupportPanel__matchRow').filter({
    has: page.locator('.CommunicationSupportPanel__token', { hasText: /^洒了$/ })
  });
  await expect(
    spillRow.locator('.CommunicationSupportPanel__matchPreview .Symbol[image*="spill_,_to.svg"]')
  ).toBeVisible();
  await expectAllImagesLoaded(spillRow.locator('.CommunicationSupportPanel__matchPreview'));
  await activate(
    workspace.getByRole('button', { name: 'AI 优化分词', exact: true }),
    touch
  );
  await expect(workspace).toContainText('AI 分词会丢掉已有的正确图卡，已保留当前结果。');
  await expect(
    spillRow.locator('.CommunicationSupportPanel__matchPreview .Symbol[image*="spill_,_to.svg"]')
  ).toBeVisible();
  await expectAllImagesLoaded(spillRow.locator('.CommunicationSupportPanel__matchPreview'));

  // 2) Picture-losing AI resegment on "我不想吃饭。" is blocked and meal/negation pictures survive.
  await page.unroute('**/gpt/communication/resegment');
  await page.route('**/gpt/communication/resegment', route =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        contractVersion: 2,
        sourceText: '我不想吃饭。',
        offsetUnit: 'unicode-code-point',
        requiresConfirmation: true,
        tokens: ['我', '不想吃', '饭', '。'],
        segments: [
          { start: 0, end: 1, surface: '我' },
          { start: 1, end: 4, surface: '不想吃' },
          { start: 4, end: 5, surface: '饭' },
          { start: 5, end: 6, surface: '。' }
        ]
      })
    })
  );
  await workspace.locator('#receiver-input').fill('我不想吃饭。');
  await activate(
    workspace.getByRole('button', { name: '生成图片序列', exact: true }),
    touch
  );
  const eatRow = workspace.locator('.CommunicationSupportPanel__matchRow').filter({
    has: page.locator('.CommunicationSupportPanel__token', { hasText: /^吃饭$/ })
  });
  await expect(
    eatRow.locator('.CommunicationSupportPanel__matchPreview .Symbol[image*="38057.png"]')
  ).toBeVisible();
  await expectAllImagesLoaded(eatRow.locator('.CommunicationSupportPanel__matchPreview'));
  await activate(
    workspace.getByRole('button', { name: 'AI 优化分词', exact: true }),
    touch
  );
  await expect(workspace).toContainText('AI 分词会丢掉已有的正确图卡，已保留当前结果。');
  await expect(
    eatRow.locator('.CommunicationSupportPanel__matchPreview .Symbol[image*="38057.png"]')
  ).toBeVisible();
  await expectAllImagesLoaded(eatRow.locator('.CommunicationSupportPanel__matchPreview'));

  // 3) Unregistered name "小林" stays unmatched and registered "张三" never matches "张三丰".
  await workspace.locator('#receiver-input').fill('帮我叫小林，不是张三丰。');
  await activate(
    workspace.getByRole('button', { name: '生成图片序列', exact: true }),
    touch
  );
  await expect(workspace.locator('.CommunicationSupportPanel__missing')).toContainText('小林');
  const zsfRow = workspace.locator('.CommunicationSupportPanel__matchRow').filter({
    has: page.locator('.CommunicationSupportPanel__token', { hasText: /张三/ })
  });
  await expect(zsfRow.locator('img')).toHaveCount(0);

  if (await page.getByRole('button', { name: '切换患者档案' }).count()) {
    expect(careRequests).toContain('GET /api/care/profiles');
    expect(careRequests).toContain('GET /api/care/context');
    expect(careRequests).toContain('PUT /api/care/context');
    expect(careRequests).toContain(`GET /api/care/profiles/${profile.id}`);
    await activate(workspace.getByRole('button', { name: '返回图板' }), touch);
    await expect(panel.getByRole('button', { name: '核心词', exact: true })).toBeVisible();
  }
});

test('Scene 06: rejecting water candidates offers cold-water followup & supplement and persists "我要冷水。"', async ({
  page
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  await openRootAndPickPaths(page, touch, [
    ['核心词', '我'],
    ['饮品', '水']
  ]);
  const panel = await enterRoundOneFromOutput(page, touch, ['我', '水']);
  await expect(panel.locator(CANDIDATE_SEL)).toHaveText(['我想喝水。', '请把水递给我。']);
  await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);

  const coldSupplement = panel.locator('button[aria-label="补充图卡：冷水"]');
  await expect(coldSupplement).toBeVisible();
  await expectAllImagesLoaded(coldSupplement);

  const followup = panel.locator(CANDIDATE_SEL);
  await expect(followup).toHaveText(['水洒了。', '我要冷水。', '我不想喝水。']);
  await expectAllImagesLoaded(followup.nth(1));
  const srcs = await followup.nth(1).locator('img').evaluateAll(nodes => nodes.map(n => n.getAttribute('src') || ''));
  expect(srcs.some(src => src.includes('cold_water.svg'))).toBe(true);

  await activate(followup.nth(1), touch);
  await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
  await expect(panel.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();

  const express = (await readHistory(page)).filter(
    item => item.direction === 'express' && item.recordStatus === 'confirmed'
  );
  expect(express).toHaveLength(1);
  expect(express[0].sentence).toBe('我要冷水。');
});

test('Scene 10: rejecting cup candidates offers drop followup & supplement and persists "杯子掉了。"', async ({
  page
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  await openRootAndPickPaths(page, touch, [
    ['核心词', '我'],
    ['厨房', '杯子']
  ]);
  const panel = await enterRoundOneFromOutput(page, touch, ['我', '杯子']);
  await expect(panel.locator(CANDIDATE_SEL)).toHaveText(['请把杯子递给我。', '这是我的杯子。']);
  await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);

  const dropSupplement = panel.locator('button[aria-label="补充图卡：掉了"]');
  await expect(dropSupplement).toBeVisible();
  await expectAllImagesLoaded(dropSupplement);

  const followup = panel.locator(CANDIDATE_SEL);
  await expect(followup).toHaveText(['杯子掉了。', '我找不到杯子。']);
  await expectAllImagesLoaded(followup.nth(0));
  const srcs = await followup.nth(0).locator('img').evaluateAll(nodes => nodes.map(n => n.getAttribute('src') || ''));
  expect(srcs.some(src => src.includes('cup_drop.svg'))).toBe(true);

  await activate(followup.nth(0), touch);
  await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
  await expect(panel.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();

  const express = (await readHistory(page)).filter(
    item => item.direction === 'express' && item.recordStatus === 'confirmed'
  );
  expect(express).toHaveLength(1);
  expect(express[0].sentence).toBe('杯子掉了。');
});

test('Scene 11: rejecting glasses candidates offers action-negation followup, dual supplement, and caregiver reply', async ({
  page
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  await openRootAndPickPaths(page, touch, [
    ['核心词', '我'],
    ['衣服', '配饰', '眼镜']
  ]);
  const panel = await enterRoundOneFromOutput(page, touch, ['我', '眼镜']);
  await expect(panel.locator(CANDIDATE_SEL)).toHaveText(['请把眼镜递给我。', '这是我的眼镜。']);
  await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);

  const cannotFindSup = panel.locator('button[aria-label="补充图卡：找不到"]');
  await expect(cannotFindSup).toBeVisible();
  expect(await cannotFindSup.locator('img').count()).toBe(2);
  await expectAllImagesLoaded(cannotFindSup);

  const followup = panel.locator(CANDIDATE_SEL);
  await expect(followup).toHaveText(['眼镜掉了。', '我找不到眼镜。']);
  await expectAllImagesLoaded(followup.nth(0));
  const dropFollowupInfo = await readPreviewPictograms(followup.nth(0));
  expect(dropFollowupInfo.digests[1]).not.toBe(
    await page.evaluate(async () => {
      const res = await fetch('/symbols/cboard/cup_drop.svg');
      const buf = await res.arrayBuffer();
      const dig = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(dig)).map(b => b.toString(16).padStart(2, '0')).join('');
    })
  );
  await expectAllImagesLoaded(followup.nth(1));
  const srcs = await followup.nth(1).locator('img').evaluateAll(nodes => nodes.map(n => n.getAttribute('src') || ''));
  expect(srcs.some(src => src.includes('find_search.svg'))).toBe(true);
  expect(srcs.some(src => src.includes('no.svg'))).toBe(true);
  expect(srcs.some(src => src.includes('glasses.svg'))).toBe(true);

  const partner = await submitCaregiverClarificationQuestion(
    page,
    panel,
    touch,
    '眼镜掉了，还是找不到眼镜？'
  );
  expect((await readHistory(page)).filter(item => item.direction === 'express')).toHaveLength(0);
  expect((await readHistory(page)).filter(item => item.direction === 'receive')).toHaveLength(1);

  await activate(partner.getByRole('button', { name: '选择回问意思：我找不到眼镜。', exact: true }), touch);
  expect((await readHistory(page)).filter(item => item.direction === 'express')).toHaveLength(0);
  await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
  await expect(panel.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();

  const express = (await readHistory(page)).filter(
    item => item.direction === 'express' && item.recordStatus === 'confirmed'
  );
  expect(express).toHaveLength(1);
  expect(express[0].sentence).toBe('我找不到眼镜。');
});

test('Blocker A: rejecting a clarification reply revokes staged choice, reload keeps 0 express, and active reselect confirms once', async ({
  page,
  browser,
  baseURL
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  await openRootAndPickPaths(page, touch, [
    ['核心词', '我'],
    ['饮品', '水']
  ]);
  const panel = await enterRoundOneFromOutput(page, touch, ['我', '水']);
  await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);

  const partner = await submitCaregiverClarificationQuestion(
    page,
    panel,
    touch,
    '水洒了吗？'
  );
  await expectAllImagesLoaded(partner.locator('.CommunicationSupportPanel__clarificationPictures'));

  // Stage reply choice without clicking final confirm, then deny same reply.
  await activate(
    partner.getByRole('button', { name: '确认回问意思：水洒了。', exact: true }),
    touch
  );
  await expect(panel.locator(CANDIDATE_SEL)).toHaveText(['水洒了。']);
  await expect(panel.getByRole('button', { name: '确认此句', exact: true })).toBeEnabled();

  const rejectBtn1 = partner.getByRole('button', {
    name: '不是这个意思或无法判断',
    exact: true
  });
  await expect(rejectBtn1).toContainText('不是／无法判断');
  await activate(rejectBtn1, touch);
  await expect(panel.locator(CANDIDATE_SEL)).toHaveCount(0);
  await expect(panel.getByRole('button', { name: '确认此句', exact: true })).toHaveCount(0);
  await expect(page.locator('.Board__output .Symbol__label')).toHaveText(['我', '水']);

  // Reloading must confirm 0 express records and allow restoring draft without staged reply.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await dismissBoardTour(page, touch);
  expect((await readHistory(page)).filter(item => item.direction === 'express')).toHaveLength(0);

  // Fresh flow: reject first, then actively re-select and confirm -> writes 1 express, preserved across later reject.
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    await openRootAndPickPaths(subPage, touch, [
      ['核心词', '我'],
      ['饮品', '水']
    ]);
    const panel2 = await enterRoundOneFromOutput(subPage, touch, ['我', '水']);
    await activate(panel2.getByRole('button', { name: '都不是／继续澄清' }), touch);
    const partner2 = await submitCaregiverClarificationQuestion(
      subPage,
      panel2,
      touch,
      '水洒了吗？'
    );
    await activate(
      partner2.getByRole('button', { name: '确认回问意思：水洒了。', exact: true }),
      touch
    );
    const rejectBtn2 = partner2.getByRole('button', {
      name: '不是这个意思或无法判断',
      exact: true
    });
    await expect(rejectBtn2).toContainText('不是／无法判断');
    await activate(rejectBtn2, touch);
    await expect(panel2.locator(CANDIDATE_SEL)).toHaveCount(0);

    await activate(
      partner2.getByRole('button', { name: '确认回问意思：水洒了。', exact: true }),
      touch
    );
    await activate(panel2.getByRole('button', { name: '确认此句', exact: true }), touch);
    await expect(panel2.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();

    const rejectBtn3 = partner2.getByRole('button', {
      name: '不是这个意思或无法判断',
      exact: true
    });
    await expect(rejectBtn3).toContainText('不是／无法判断');
    await activate(rejectBtn3, touch);
    await expect(panel2.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();

    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const express = (await readHistory(subPage)).filter(
      item => item.direction === 'express' && item.recordStatus === 'confirmed'
    );
    expect(express).toHaveLength(1);
    expect(express[0].sentence).toBe('水洒了。');
  });
});

test('Blocker B: transfer clarification replies invert giver/recipient wordlessly and block unknown or duplicate options', async ({
  browser,
  baseURL
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  const openCupReply = async (targetPage, question) => {
    await openRootAndPickPaths(targetPage, touch, [
      ['核心词', '我'],
      ['厨房', '杯子']
    ]);
    const panel = await enterRoundOneFromOutput(targetPage, touch, ['我', '杯子']);
    await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);
    const partner = await submitCaregiverClarificationQuestion(
      targetPage,
      panel,
      touch,
      question
    );
    return { panel, partner };
  };

  // Forward: "你把杯子递给我吗？" -> "我把杯子递给你。" with [我, 杯子, 递给, →你]
  const forwardInfo = await withIsolatedPage(browser, baseURL, touch, async subPage => {
    const { panel, partner } = await openCupReply(subPage, '你把杯子递给我吗？');
    const preview = partner.locator('.CommunicationSupportPanel__clarificationOptionPreview');
    const previewInfo = await readPreviewPictograms(preview);
    expect(previewInfo.allLoaded).toBe(true);
    expect(previewInfo.alts).toEqual(['我', '杯子', '递给', '你']);
    expect(previewInfo.arrowCount).toBe(1);
    expect(previewInfo.arrowBeforeIndex).toBe(3);
    expect(previewInfo.digests[0]).not.toBe(previewInfo.digests[3]);

    await activate(
      partner.getByRole('button', { name: '确认回问意思：我把杯子递给你。', exact: true }),
      touch
    );
    await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const express = (await readHistory(subPage)).filter(
      item => item.direction === 'express' && item.recordStatus === 'confirmed'
    );
    expect(express).toHaveLength(1);
    expect(express[0].sentence).toBe('我把杯子递给你。');
    return previewInfo;
  });

  // Reverse: "我把杯子递给你吗？" -> "你把杯子递给我。" with [你, 杯子, 递给, →我]
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    const { panel, partner } = await openCupReply(subPage, '我把杯子递给你吗？');
    const preview = partner.locator('.CommunicationSupportPanel__clarificationOptionPreview');
    const reverseInfo = await readPreviewPictograms(preview);
    expect(reverseInfo.allLoaded).toBe(true);
    expect(reverseInfo.alts).toEqual(['你', '杯子', '递给', '我']);
    expect(reverseInfo.arrowCount).toBe(1);
    expect(reverseInfo.arrowBeforeIndex).toBe(3);
    expect(reverseInfo.digests[0]).toBe(forwardInfo.digests[3]);
    expect(reverseInfo.digests[3]).toBe(forwardInfo.digests[0]);
    expect(reverseInfo.digests[1]).toBe(forwardInfo.digests[1]);
    expect(reverseInfo.digests[2]).toBe(forwardInfo.digests[2]);

    await activate(
      partner.getByRole('button', { name: '确认回问意思：你把杯子递给我。', exact: true }),
      touch
    );
    await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const express = (await readHistory(subPage)).filter(
      item => item.direction === 'express' && item.recordStatus === 'confirmed'
    );
    expect(express).toHaveLength(1);
    expect(express[0].sentence).toBe('你把杯子递给我。');
  });

  // Two-option choice & fail-closed checks
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    const { panel, partner } = await openCupReply(
      subPage,
      '你把杯子递给我，还是我把杯子递给你？'
    );
    const opt1 = partner.getByRole('button', { name: '选择回问意思：我把杯子递给你。', exact: true });
    const opt2 = partner.getByRole('button', { name: '选择回问意思：你把杯子递给我。', exact: true });
    const opt1Info = await readPreviewPictograms(opt1);
    const opt2Info = await readPreviewPictograms(opt2);
    expect(opt1Info.allLoaded).toBe(true);
    expect(opt1Info.alts).toEqual(['我', '杯子', '递给', '你']);
    expect(opt1Info.arrowBeforeIndex).toBe(3);
    expect(opt2Info.allLoaded).toBe(true);
    expect(opt2Info.alts).toEqual(['你', '杯子', '递给', '我']);
    expect(opt2Info.arrowBeforeIndex).toBe(3);
    expect(opt1Info.digests[0]).toBe(opt2Info.digests[3]);
    expect(opt1Info.digests[3]).toBe(opt2Info.digests[0]);

    // Unknown person and duplicate choices must not produce confirm buttons.
    await submitCaregiverClarificationQuestion(subPage, panel, touch, '你把杯子递给小林吗？');
    await expect(
      partner
        .locator('.CommunicationSupportPanel__clarificationReply')
        .last()
        .getByRole('button', { name: /确认回问意思|选择回问意思/ })
    ).toHaveCount(0);

    await submitCaregiverClarificationQuestion(subPage, panel, touch, '杯子掉了，还是杯子掉了？');
    await expect(
      partner
        .locator('.CommunicationSupportPanel__clarificationReply')
        .last()
        .getByRole('button', { name: /确认回问意思|选择回问意思/ })
    ).toHaveCount(0);
  });
});

test('Blocker C: repeat-clicking selected supplement candidate before immediate confirm still writes once across reload', async ({
  browser,
  baseURL
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  const scenarios = [
    {
      paths: [
        ['核心词', '我'],
        ['饮品', '水']
      ],
      initialWords: ['我', '水'],
      supplementAria: '补充图卡：洒了',
      expectedSentence: '水洒了。'
    },
    {
      paths: [
        ['核心词', '我'],
        ['衣服', '配饰', '眼镜']
      ],
      initialWords: ['我', '眼镜'],
      supplementAria: '补充图卡：在哪里',
      expectedSentence: '我的眼镜在哪里？'
    }
  ];

  for (const scenario of scenarios) {
    for (const mode of ['direct', 'repeat-click']) {
      await withIsolatedPage(browser, baseURL, touch, async subPage => {
        await openRootAndPickPaths(subPage, touch, scenario.paths, { stallSpeech: true });
        const panel = await enterRoundOneFromOutput(subPage, touch, scenario.initialWords);
        await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);
        const supplementBtn = panel.locator(`button[aria-label="${scenario.supplementAria}"]`);
        await expect(supplementBtn).toBeVisible();
        await activate(supplementBtn, touch);

        const candidateBtn = panel.locator(CANDIDATE_SEL).first();
        await expect(candidateBtn).toHaveText(scenario.expectedSentence);
        await expect(candidateBtn).toHaveAttribute('aria-pressed', 'true');
        const confirmBtn = panel.getByRole('button', { name: '确认此句', exact: true });
        await expect(confirmBtn).toBeEnabled();

        if (mode === 'repeat-click') {
          await activate(candidateBtn, touch);
          await expect(candidateBtn).toHaveAttribute('aria-pressed', 'true');
        }

        await activate(confirmBtn, touch);
        await expect(panel.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();
        // Rapid duplicate activation must not create duplicate confirmed records.
        await panel
          .locator('button[data-patient-action="confirm"]')
          .click({ force: true })
          .catch(() => {});

        await subPage.reload({ waitUntil: 'domcontentloaded' });
        const express = (await readHistory(subPage)).filter(
          item => item.direction === 'express' && item.recordStatus === 'confirmed'
        );
        expect(express).toHaveLength(1);
        expect(express[0].sentence).toBe(scenario.expectedSentence);
      });
    }
  }
});

test('Item 1: free-text missing-picture recovery, choice revocation on switch, duplicate/stale guard, and exit cleanup', async ({
  browser,
  baseURL
}, info) => {
  const touch = info.project.name.startsWith('mobile-');

  // 1) Scene 03 free-text ("你是说水洒了，还是这杯水太烫了？") -> pre-display preview + same-session recovery -> confirm "水洒了。"
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    await openRootAndPickPaths(subPage, touch, [
      ['核心词', '我'],
      ['饮品', '水']
    ]);
    const panel = await enterRoundOneFromOutput(subPage, touch, ['我', '水']);
    await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);

    const partner = panel.locator('section[aria-label="家属回问"]');
    await partner.locator('#receiver-input').fill('你是说水洒了，还是这杯水太烫了？');
    await activate(partner.getByRole('button', { name: '生成图片序列', exact: true }), touch);
    const draftPreview = partner.locator('[aria-label="回问前图文预览与校验"]');
    await expect(draftPreview).toContainText('烫');
    await expect(draftPreview).toContainText('水洒了');

    await submitCaregiverClarificationQuestion(subPage, panel, touch, '你是说水洒了，还是这杯水太烫了？');
    const firstReply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    await expect(firstReply.getByRole('button', { name: /确认回问意思|选择回问意思/ })).toHaveCount(0);
    await expect(firstReply.locator('[aria-label="同会话继续澄清恢复"]')).toContainText('烫');

    // Click in-reply short question recovery -> preview ready -> show -> confirm "水洒了。"
    await activate(firstReply.getByRole('button', { name: '改用有图短问：水洒了吗？', exact: true }), touch);
    await expect(draftPreview).toContainText('回问前校验通过');
    await showPartnerDraftAndConfirmAssistance(subPage, partner, touch);
    const spillReply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    await expectAllImagesLoaded(spillReply);
    await activate(spillReply.getByRole('button', { name: '确认回问意思：水洒了。', exact: true }), touch);
    await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
    await expect(panel.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();

    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const express = (await readHistory(subPage)).filter(
      item => item.direction === 'express' && item.recordStatus === 'confirmed'
    );
    expect(express).toHaveLength(1);
    expect(express[0].sentence).toBe('水洒了。');
  });

  // 2) Scene 09 free-text ("你是想换别的东西吃，还是现在不想吃饭？") -> recovery -> confirm "我不想吃饭。"
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    await openRootAndPickPaths(subPage, touch, [
      ['核心词', '我'],
      ['食物', '蔬菜', '米饭']
    ]);
    const panel = await enterRoundOneFromOutput(subPage, touch, ['我', '米饭']);
    await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);

    const partner = await submitCaregiverClarificationQuestion(
      subPage,
      panel,
      touch,
      '你是想换别的东西吃，还是现在不想吃饭？'
    );
    const reply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    await expect(reply.getByRole('button', { name: /确认回问意思|选择回问意思/ })).toHaveCount(0);
    await activate(reply.getByRole('button', { name: '改用有图短问：你不想吃饭吗？', exact: true }), touch);
    await expect(partner.locator('[aria-label="回问前图文预览与校验"]')).toContainText('回问前校验通过');
    await showPartnerDraftAndConfirmAssistance(subPage, partner, touch);
    const shortReply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    await expectAllImagesLoaded(shortReply);
    await activate(shortReply.getByRole('button', { name: '确认回问意思：我不想吃饭。', exact: true }), touch);
    await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);

    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const express = (await readHistory(subPage)).filter(
      item => item.direction === 'express' && item.recordStatus === 'confirmed'
    );
    expect(express).toHaveLength(1);
    expect(express[0].sentence).toBe('我不想吃饭。');
  });

  // 3) Edge cases: question switch revokes staged unconfirmed choice, duplicate doesn't double-write receive,
  //    next question still missing stays blocked, re-reject + exit leaves 0 express and preserves original cards.
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    await openRootAndPickPaths(subPage, touch, [
      ['核心词', '我'],
      ['饮品', '水']
    ]);
    const panel = await enterRoundOneFromOutput(subPage, touch, ['我', '水']);
    await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);

    const partner = await submitCaregiverClarificationQuestion(subPage, panel, touch, '水洒了吗？');
    await activate(partner.locator('.CommunicationSupportPanel__clarificationReply').last().getByRole('button', { name: '确认回问意思：水洒了。', exact: true }), touch);
    await expect(panel.locator(CANDIDATE_SEL)).toHaveText(['水洒了。']);

    // Duplicate same reply keeps receive count 1.
    await showPartnerDraftAndConfirmAssistance(subPage, partner, touch);
    expect((await readHistory(subPage)).filter(i => i.direction === 'receive')).toHaveLength(1);

    // Switch to another missing-picture question -> must revoke staged unconfirmed "水洒了。" and block new question.
    await submitCaregiverClarificationQuestion(subPage, panel, touch, '你要苏打水吗？');
    await expect(panel.locator(CANDIDATE_SEL)).toHaveCount(0);
    await expect(panel.getByRole('button', { name: '确认此句', exact: true })).toHaveCount(0);
    await expect(partner.locator('.CommunicationSupportPanel__clarificationReply').first()).toContainText('（已换下一问）');

    // Return to supplements button works, and exiting clarification preserves original tiles with 0 express.
    await activate(partner.getByRole('button', { name: '回到左侧补充图卡', exact: true }), touch);
    await activate(panel.getByRole('button', { name: '返回普通表达', exact: true }), touch);
    await expect(subPage.locator('.Board__output .Symbol__label')).toHaveText(['我', '水']);

    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const history = await readHistory(subPage);
    expect(history.filter(item => item.direction === 'express' && item.recordStatus === 'confirmed')).toHaveLength(0);
    expect(history.filter(item => item.direction === 'receive')).toHaveLength(2);
  });
});

test('Item 2: Scene 06 recovers in-session to cold/hot choices after wrong initial questions and validates both directions', async ({
  browser,
  baseURL
}, info) => {
  const touch = info.project.name.startsWith('mobile-');

  // Path A: repeat wrong initial question -> reject valid half -> reach cold/hot in same session -> test wrong reject + cold confirm.
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    await openRootAndPickPaths(subPage, touch, [
      ['核心词', '我'],
      ['饮品', '水']
    ]);
    const panel = await enterRoundOneFromOutput(subPage, touch, ['我', '水']);
    await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);

    const partner = await submitCaregiverClarificationQuestion(
      subPage,
      panel,
      touch,
      '你是说水洒了，还是这杯水太烫了？'
    );
    await activate(partner.getByRole('button', { name: '改用有图短问：水洒了吗？', exact: true }), touch);
    await showPartnerDraftAndConfirmAssistance(subPage, partner, touch);
    const spillReply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    await expectAllImagesLoaded(spillReply);
    await activate(spillReply.getByRole('button', { name: '不是这个意思或无法判断', exact: true }), touch);

    // After spill rejected, cold/hot short question surfaces first in recovery!
    const coldHotRecoveryBtn = spillReply.getByRole('button', {
      name: '改用有图短问：你要冷水，还是想喝热水？',
      exact: true
    });
    await expect(coldHotRecoveryBtn).toBeVisible();
    await activate(coldHotRecoveryBtn, touch);
    await showPartnerDraftAndConfirmAssistance(subPage, partner, touch);

    const coldHotReply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    const coldChoice = coldHotReply.getByRole('button', { name: '选择回问意思：我要冷水。', exact: true });
    const hotChoice = coldHotReply.getByRole('button', { name: '选择回问意思：我想喝热水。', exact: true });
    const coldInfo = await readPreviewPictograms(coldChoice);
    const hotInfo = await readPreviewPictograms(hotChoice);
    expect(coldInfo.allLoaded).toBe(true);
    expect(hotInfo.allLoaded).toBe(true);
    expect(coldInfo.digests.join(',')).not.toBe(hotInfo.digests.join(','));

    // Test selecting hot then rejecting revokes hot cleanly before selecting & confirming cold water.
    await activate(hotChoice, touch);
    await expect(panel.locator(CANDIDATE_SEL)).toHaveText(['我想喝热水。']);
    await activate(coldHotReply.getByRole('button', { name: '回问的两个意思都不对或无法判断', exact: true }), touch);
    await expect(panel.locator(CANDIDATE_SEL)).toHaveCount(0);

    await activate(coldChoice, touch);
    await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
    await expect(panel.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();

    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const express = (await readHistory(subPage)).filter(
      item => item.direction === 'express' && item.recordStatus === 'confirmed'
    );
    expect(express).toHaveLength(1);
    expect(express[0].sentence).toBe('我要冷水。');
  });

  // Path B: direct local cold-water supplement path persists "我要冷水。" with new cold_water pictogram.
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    await openRootAndPickPaths(subPage, touch, [
      ['核心词', '我'],
      ['饮品', '水']
    ]);
    const panel = await enterRoundOneFromOutput(subPage, touch, ['我', '水']);
    await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);
    const coldSupplement = panel.locator('button[aria-label="补充图卡：冷水"]');
    await expect(coldSupplement).toBeVisible();
    await expectAllImagesLoaded(coldSupplement);
    await activate(coldSupplement, touch);
    await expect(panel.locator(CANDIDATE_SEL)).toHaveText(['我要冷水。']);
    await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
    await expect(panel.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();

    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const express = (await readHistory(subPage)).filter(
      item => item.direction === 'express' && item.recordStatus === 'confirmed'
    );
    expect(express).toHaveLength(1);
    expect(express[0].sentence).toBe('我要冷水。');
  });
});

test('Item 3: Scene 10 uses consistent cup_drop pictogram across supplement, followup, and caregiver reply', async ({
  page
}, info) => {
  const touch = info.project.name.startsWith('mobile-');
  await openRootAndPickPaths(page, touch, [
    ['核心词', '我'],
    ['厨房', '杯子']
  ]);
  const panel = await enterRoundOneFromOutput(page, touch, ['我', '杯子']);
  await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);

  const dropSupplement = panel.locator('button[aria-label="补充图卡：掉了"]');
  await expectAllImagesLoaded(dropSupplement);
  const supSrc = await dropSupplement.locator('img').first().getAttribute('src');
  expect(supSrc).toContain('cup_drop.svg');

  const followupDrop = panel.locator(CANDIDATE_SEL).nth(0);
  const followupInfo = await readPreviewPictograms(followupDrop);
  expect(followupInfo.alts).toEqual(['杯子', '掉了']);

  const partner = await submitCaregiverClarificationQuestion(
    page,
    panel,
    touch,
    '杯子掉了，还是找不到杯子？'
  );
  const replyDropBtn = partner.getByRole('button', { name: '选择回问意思：杯子掉了。', exact: true });
  const replyCannotFindBtn = partner.getByRole('button', { name: '选择回问意思：我找不到杯子。', exact: true });
  const replyDropInfo = await readPreviewPictograms(replyDropBtn);
  const replyCannotFindInfo = await readPreviewPictograms(replyCannotFindBtn);
  expect(replyDropInfo.alts).toEqual(['杯子', '掉了']);
  expect(replyDropInfo.digests[1]).toBe(followupInfo.digests[1]);
  expect(replyCannotFindInfo.alts).toEqual(['我', '找', '不', '杯子']);

  await activate(replyDropBtn, touch);
  await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
  await expect(panel.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();

  await page.reload({ waitUntil: 'domcontentloaded' });
  const express = (await readHistory(page)).filter(
    item => item.direction === 'express' && item.recordStatus === 'confirmed'
  );
  expect(express).toHaveLength(1);
  expect(express[0].sentence).toBe('杯子掉了。');
});

test('Item 4: Scene 11 distinguishes cannot-find ([find, no]) from where location question in both orders', async ({
  browser,
  baseURL
}, info) => {
  const touch = info.project.name.startsWith('mobile-');

  // Verify both reply orders and keep both targets cleanly separated.
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    await openRootAndPickPaths(subPage, touch, [
      ['核心词', '我'],
      ['衣服', '配饰', '眼镜']
    ]);
    const panel = await enterRoundOneFromOutput(subPage, touch, ['我', '眼镜']);
    await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);

    const partner = await submitCaregiverClarificationQuestion(
      subPage,
      panel,
      touch,
      '你找不到眼镜，还是你的眼镜在哪里？'
    );
    const latest = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    const cfOpt = latest.getByRole('button', { name: '选择回问意思：我找不到眼镜。', exact: true });
    const whereOpt = latest.getByRole('button', { name: '选择回问意思：我的眼镜在哪里？', exact: true });
    const cfInfo = await readPreviewPictograms(cfOpt);
    const whereInfo = await readPreviewPictograms(whereOpt);
    expect(cfInfo.alts).toEqual(['我', '找', '不', '眼镜']);
    expect(whereInfo.alts).toEqual(['我', '眼镜', expect.stringMatching(/哪里$/)]);
    expect(cfInfo.digests.join(',')).not.toBe(whereInfo.digests.join(','));

    // Also verify swapped order ("你的眼镜在哪里，还是你找不到眼镜？") keeps identical distinct visuals and selects "我的眼镜在哪里？" cleanly.
    await submitCaregiverClarificationQuestion(
      subPage,
      panel,
      touch,
      '你的眼镜在哪里，还是你找不到眼镜？'
    );
    const swappedReply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    const swappedWhere = swappedReply.getByRole('button', { name: '选择回问意思：我的眼镜在哪里？', exact: true });
    const swappedCf = swappedReply.getByRole('button', { name: '选择回问意思：我找不到眼镜。', exact: true });
    expect((await readPreviewPictograms(swappedWhere)).alts).toEqual(['我', '眼镜', expect.stringMatching(/哪里$/)]);
    expect((await readPreviewPictograms(swappedCf)).alts).toEqual(['我', '找', '不', '眼镜']);

    // Selecting where confirms ONLY "我的眼镜在哪里？" (distinct from "我找不到眼镜。").
    await activate(swappedWhere, touch);
    await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
    await expect(panel.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();

    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const express = (await readHistory(subPage)).filter(
      item => item.direction === 'express' && item.recordStatus === 'confirmed'
    );
    expect(express).toHaveLength(1);
    expect(express[0].sentence).toBe('我的眼镜在哪里？');
  });

  // Also verify selecting cannot-find from the same two-choice confirms ONLY "我找不到眼镜。".
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    await openRootAndPickPaths(subPage, touch, [
      ['核心词', '我'],
      ['衣服', '配饰', '眼镜']
    ]);
    const panel = await enterRoundOneFromOutput(subPage, touch, ['我', '眼镜']);
    await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);
    const partner = await submitCaregiverClarificationQuestion(
      subPage,
      panel,
      touch,
      '你的眼镜在哪里，还是你找不到眼镜？'
    );
    const reply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    await activate(reply.getByRole('button', { name: '选择回问意思：我找不到眼镜。', exact: true }), touch);
    await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
    await expect(panel.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();

    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const express = (await readHistory(subPage)).filter(
      item => item.direction === 'express' && item.recordStatus === 'confirmed'
    );
    expect(express).toHaveLength(1);
    expect(express[0].sentence).toBe('我找不到眼镜。');
  });
});

test('Round 2 Task 1: scopes cup_drop.svg strictly to cup subjects and keeps glasses/phone/counterexample distinct from fall and unknown', async ({
  browser,
  baseURL
}, info) => {
  const touch = info.project.name.startsWith('mobile-');

  async function assetSha256(subPage, relPath) {
    return subPage.evaluate(async url => {
      const res = await fetch(url);
      const buf = await res.arrayBuffer();
      const dig = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(dig)).map(b => b.toString(16).padStart(2, '0')).join('');
    }, relPath);
  }

  async function checkReceiverDropCase(subPage, sentence) {
    await blockRemoteHttpRequests(subPage);
    await subPage.addInitScript(() => {
      localStorage.setItem(
        'cboard_communication_preferences',
        JSON.stringify({ candidateAutoplayDelaySeconds: 0, onboardingComplete: true })
      );
    });
    await installBrowserTtsHarness(subPage);
    await subPage.goto('/board/root', { waitUntil: 'domcontentloaded' });
    await dismissBoardTour(subPage, touch);

    const cupDropHash = await assetSha256(subPage, '/symbols/cboard/cup_drop.svg');
    const objectDropHash = await assetSha256(subPage, '/symbols/cboard/object_drop.svg');
    const fallOverHash = await assetSha256(subPage, '/symbols/mulberry/fall_over_,_to.svg');

    const panel = subPage.locator('.CommunicationSupportPanel');
    await activate(panel.getByRole('button', { name: '接收理解' }), touch);
    const ws = subPage.getByRole('dialog', { name: '接收理解' });
    await ws.waitFor({ state: 'visible' });
    await ws.locator('#receiver-input').fill(sentence);
    await activate(ws.getByRole('button', { name: '生成图片序列', exact: true }), touch);
    const qualityText = (await ws.locator('.CommunicationSupportPanel__quality').textContent()) || '';

    await activate(ws.getByRole('button', { name: '全屏展示' }), touch);
    const assistDlg = subPage.getByRole('dialog', { name: '由伙伴辅助展示' });
    await assistDlg.waitFor({ state: 'visible', timeout: 800 }).catch(() => {});
    if (await assistDlg.isVisible().catch(() => false)) {
      await activate(assistDlg.getByRole('button', { name: /继续展示/ }), touch);
    }
    const displayLayer = subPage.locator('.CommunicationPlaybackDialog__display, [aria-label="接收端全屏展示"], button[data-patient-action="understood"]').first();
    await displayLayer.waitFor({ state: 'visible' });
    const fullscreenDigests = await subPage.evaluate(async () => {
      const root =
        document.querySelector('[aria-label="接收端全屏展示"]') ||
        document.querySelector('.CommunicationPlaybackDialog') ||
        document.body;
      const imgs = Array.from(root.querySelectorAll('img')).filter(img => img.naturalWidth > 0);
      const out = [];
      for (const img of imgs) {
        const res = await fetch(img.currentSrc || img.src);
        const buf = await res.arrayBuffer();
        const dig = await crypto.subtle.digest('SHA-256', buf);
        out.push({
          alt: img.getAttribute('alt') || '',
          sha256: Array.from(new Uint8Array(dig)).map(b => b.toString(16).padStart(2, '0')).join('')
        });
      }
      return out;
    });
    const understoodBtn = subPage.locator('button[data-patient-action="understood"]').first();
    await activate(understoodBtn, touch);
    await activate(ws.getByRole('button', { name: '返回图板' }), touch);
    await ws.waitFor({ state: 'hidden' });

    return { qualityText, fullscreenDigests, cupDropHash, objectDropHash, fallOverHash };
  }

  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    const rCup = await checkReceiverDropCase(subPage, '杯子掉了');
    expect(rCup.qualityText).not.toContain('尚有意思未图示');
    expect(rCup.fullscreenDigests.some(i => i.sha256 === rCup.cupDropHash)).toBe(true);
    expect(rCup.fullscreenDigests.some(i => i.sha256 === rCup.objectDropHash)).toBe(false);
  });

  for (const [nonCupSentence, fullyPictured] of [
    ['眼镜掉了', true],
    ['手机掉了', true],
    ['杯子旁边的眼镜掉了', false]
  ]) {
    await withIsolatedPage(browser, baseURL, touch, async subPage => {
      const res = await checkReceiverDropCase(subPage, nonCupSentence);
      if (fullyPictured) {
        expect(res.qualityText).not.toContain('尚有意思未图示');
      } else {
        expect(res.qualityText).toContain('图片匹配：3/5');
      }
      expect(res.fullscreenDigests.some(i => i.sha256 === res.objectDropHash)).toBe(true);
      expect(res.fullscreenDigests.some(i => i.sha256 === res.cupDropHash)).toBe(false);
    });
  }

  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    const rPerson = await checkReceiverDropCase(subPage, '他摔倒了');
    expect(rPerson.qualityText).toContain('图片匹配：2/3');
    expect(rPerson.fullscreenDigests.some(i => i.sha256 === rPerson.fallOverHash)).toBe(true);
    expect(rPerson.fullscreenDigests.some(i => i.sha256 === rPerson.cupDropHash)).toBe(false);
    expect(rPerson.fullscreenDigests.some(i => i.sha256 === rPerson.objectDropHash)).toBe(false);
  });

  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    const rUnknown = await checkReceiverDropCase(subPage, '掉了');
    expect(rUnknown.qualityText).toContain('尚有意思未图示');
    expect(rUnknown.fullscreenDigests.some(i => i.sha256 === rUnknown.cupDropHash)).toBe(false);
    expect(rUnknown.fullscreenDigests.some(i => i.sha256 === rUnknown.objectDropHash)).toBe(false);
  });

  // Expression supplement for 眼镜 uses object_drop.svg (never cup_drop.svg) and saves "眼镜掉了。" across reload.
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    await openRootAndPickPaths(subPage, touch, [
      ['核心词', '我'],
      ['衣服', '配饰', '眼镜']
    ]);
    const panel = await enterRoundOneFromOutput(subPage, touch, ['我', '眼镜']);
    await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);
    const dropSup = panel.locator('button[aria-label="补充图卡：掉了"]');
    await expectAllImagesLoaded(dropSup);
    const supSrc = await dropSup.locator('img').first().getAttribute('src');
    expect(supSrc).toContain('object_drop.svg');
    expect(supSrc).not.toContain('cup_drop.svg');
    await activate(dropSup, touch);
    await expect(panel.locator(CANDIDATE_SEL)).toHaveText(['眼镜掉了。']);
    await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
    await expect(panel.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();
    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const express = (await readHistory(subPage)).filter(
      item => item.direction === 'express' && item.recordStatus === 'confirmed'
    );
    expect(express).toHaveLength(1);
    expect(express[0].sentence).toBe('眼镜掉了。');
  });
});

test('Round 2 Task 2: Scene 06 real spill denial excludes denied spill guesses, surfaces cold/hot immediately first, and Scene 03 stays intact', async ({
  browser,
  baseURL
}, info) => {
  const touch = info.project.name.startsWith('mobile-');

  // 1) Scene 06: deny "水洒了吗？" -> recovery immediately excludes spill and promotes cold/hot -> reject hot -> confirm cold.
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    await openRootAndPickPaths(subPage, touch, [
      ['核心词', '我'],
      ['饮品', '水']
    ]);
    const panel = await enterRoundOneFromOutput(subPage, touch, ['我', '水']);
    await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);

    const partner = await submitCaregiverClarificationQuestion(subPage, panel, touch, '水洒了吗？');
    const spillReply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    await expectAllImagesLoaded(spillReply);
    await activate(spillReply.getByRole('button', { name: '不是这个意思或无法判断', exact: true }), touch);

    const recoveryPanel = spillReply.locator('[aria-label="同会话继续澄清恢复"]');
    await expect(recoveryPanel).toContainText('患者否认了「水洒了吗？」');
    const recoveryButtons = recoveryPanel.locator('button.CommunicationSupportPanel__example');
    await expect(recoveryButtons.first()).toHaveAttribute('aria-label', '改用有图短问：你要冷水，还是想喝热水？');
    const allRecoveryLabels = await recoveryButtons.allTextContents();
    expect(allRecoveryLabels.some(t => /洒/.test(t))).toBe(false);

    await activate(recoveryButtons.first(), touch);
    await showPartnerDraftAndConfirmAssistance(subPage, partner, touch);
    const coldHotReply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    await activate(coldHotReply.getByRole('button', { name: '选择回问意思：我想喝热水。', exact: true }), touch);
    await activate(coldHotReply.getByRole('button', { name: '回问的两个意思都不对或无法判断', exact: true }), touch);
    await expect(panel.locator(CANDIDATE_SEL)).toHaveCount(0);

    await activate(coldHotReply.getByRole('button', { name: '选择回问意思：我要冷水。', exact: true }), touch);
    await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
    await expect(panel.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();

    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const express = (await readHistory(subPage)).filter(
      item => item.direction === 'express' && item.recordStatus === 'confirmed'
    );
    expect(express).toHaveLength(1);
    expect(express[0].sentence).toBe('我要冷水。');
  });

  // 2) Rejecting cold/hot too and exiting leaves 0 express records across reload.
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    await openRootAndPickPaths(subPage, touch, [
      ['核心词', '我'],
      ['饮品', '水']
    ]);
    const panel = await enterRoundOneFromOutput(subPage, touch, ['我', '水']);
    await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);
    const partner = await submitCaregiverClarificationQuestion(subPage, panel, touch, '水洒了吗？');
    const spillReply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    await activate(spillReply.getByRole('button', { name: '不是这个意思或无法判断', exact: true }), touch);
    await activate(spillReply.getByRole('button', { name: '改用有图短问：你要冷水，还是想喝热水？', exact: true }), touch);
    await showPartnerDraftAndConfirmAssistance(subPage, partner, touch);
    const coldHotReply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    await activate(coldHotReply.getByRole('button', { name: '回问的两个意思都不对或无法判断', exact: true }), touch);
    await activate(panel.getByRole('button', { name: '返回普通表达', exact: true }), touch);

    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const express = (await readHistory(subPage)).filter(
      item => item.direction === 'express' && item.recordStatus === 'confirmed'
    );
    expect(express).toHaveLength(0);
  });

  // 3) Scene 03 regression: denying "你不想喝水吗？" promotes "水洒了吗？" and confirms "水洒了。".
  await withIsolatedPage(browser, baseURL, touch, async subPage => {
    await openRootAndPickPaths(subPage, touch, [
      ['核心词', '我'],
      ['饮品', '水']
    ]);
    const panel = await enterRoundOneFromOutput(subPage, touch, ['我', '水']);
    await activate(panel.getByRole('button', { name: '都不是／继续澄清' }), touch);
    const partner = await submitCaregiverClarificationQuestion(subPage, panel, touch, '你不想喝水吗？');
    const notDrinkReply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    await activate(notDrinkReply.getByRole('button', { name: '不是这个意思或无法判断', exact: true }), touch);
    await activate(notDrinkReply.getByRole('button', { name: '改用有图短问：水洒了吗？', exact: true }), touch);
    await showPartnerDraftAndConfirmAssistance(subPage, partner, touch);
    const spillReply = partner.locator('.CommunicationSupportPanel__clarificationReply').last();
    await activate(spillReply.getByRole('button', { name: '确认回问意思：水洒了。', exact: true }), touch);
    await activate(panel.getByRole('button', { name: '确认此句', exact: true }), touch);
    await expect(panel.getByRole('button', { name: '已确认', exact: true })).toBeDisabled();

    await subPage.reload({ waitUntil: 'domcontentloaded' });
    const express = (await readHistory(subPage)).filter(
      item => item.direction === 'express' && item.recordStatus === 'confirmed'
    );
    expect(express).toHaveLength(1);
    expect(express[0].sentence).toBe('水洒了。');
  });
});
