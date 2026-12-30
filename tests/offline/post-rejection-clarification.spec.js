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

async function openRootAndPickPaths(page, touch, paths) {
  await page.addInitScript(() =>
    localStorage.setItem(
      'cboard_communication_preferences',
      JSON.stringify({
        candidateAutoplayDelaySeconds: 0,
        onboardingComplete: true
      })
    )
  );
  await installBrowserTtsHarness(page);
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

async function submitCaregiverClarificationQuestion(page, panel, touch, text) {
  const partner = panel.locator('section[aria-label="家属回问"]');
  await partner.locator('#receiver-input').fill(text);
  await activate(
    partner.getByRole('button', { name: '生成图片序列', exact: true }),
    touch
  );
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
  await expect(partner.locator('.CommunicationSupportPanel__clarificationReply')).toBeVisible();
  return partner;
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
  await page.route('**/api/care/**', route => {
    const path = new URL(route.request().url()).pathname;
    const body =
      path === '/api/care/profiles'
        ? [profile]
        : path === '/api/care/context'
        ? { selectedProfileId: profile.id }
        : path.endsWith('/favorites')
        ? { items: [] }
        : {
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
          };
    return route.fulfill({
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
  expect(srcs.some(src => src.includes('cold_drink_2.svg'))).toBe(true);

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
  expect(srcs.some(src => src.includes('fall_off_,_to.svg'))).toBe(true);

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
  await expectAllImagesLoaded(followup.nth(1));
  const srcs = await followup.nth(1).locator('img').evaluateAll(nodes => nodes.map(n => n.getAttribute('src') || ''));
  expect(srcs.some(src => src.includes('find_,_to.svg'))).toBe(true);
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
