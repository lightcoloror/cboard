import { expect, test } from '@playwright/test';
import {
  activate,
  blockRemoteHttpRequests,
  installBrowserTtsHarness
} from './helpers/communicationSupport';
import * as care from '../../e2e/helpers/care-communication.cjs';
import * as board from '../../e2e/helpers/board-navigator.cjs';
import { persistAuthenticatedUser } from './helpers/authentication';

test.use({ locale: 'zh-CN', bypassCSP: true, serviceWorkers: 'block' });

const CANDIDATE_SEL = 'button.CommunicationSupportPanel__candidate';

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

const scenarios = {
  water: { path: ['饮品', '水'], choices: ['我想喝水。', '请把水递给我。'] },
  cup: { path: ['厨房', '杯子'], choices: ['请把杯子递给我。', '这是我的杯子。'] },
  glasses: { path: ['衣服', '配饰', '眼镜'], choices: ['请把眼镜递给我。', '这是我的眼镜。'] },
  rice: { path: ['食物', '蔬菜', '米饭'], choices: ['我想吃米饭。', '我想要米饭。'] }
};

async function history(page, direction) {
  return page.evaluate(({ scope, direction }) =>
    JSON.parse(localStorage.getItem(scope + 'cboard_communication_history') || '[]')
      .filter(row => row.direction === direction), { scope: care.offlineScope, direction });
}

async function rejectFirst(page, touch, key) {
  await blockRemoteHttpRequests(page);
  await installBrowserTtsHarness(page);
  await board.openBoard(page);
  await page.evaluate(scope => localStorage.setItem(
    scope + 'cboard_communication_preferences',
    JSON.stringify({ candidateAutoplayDelaySeconds: 0, onboardingComplete: true })
  ), care.offlineScope);
  await care.openOfflineCare(page);
  const { path, choices } = scenarios[key];
  const panel = page.locator('.CommunicationSupportPanel');
  const expression = page.locator('#communication-expression-panel');
  await care.selectCards(page, [['核心词', '我']]);
  for (const label of path)
    await activate(board.button(expression, '选择图卡：' + label), touch);
  const words = ['我', path.at(-1)];
  await expect(care.selection(page)).toHaveText(words);
  await activate(board.button(expression, '确认或修改'), touch);
  await activate(expression.locator('button[data-patient-action="improve"]'), touch);
  await expect(expression.locator(CANDIDATE_SEL)).toHaveText(choices);
  await expectAllImagesLoaded(expression.locator('.CommunicationSupportPanel__candidateRow'));
  await activate(board.button(expression, '都不是／继续澄清'), touch);
  // Rejection is a durable stop. It must never auto-select another sentence.
  await expect(expression.locator(CANDIDATE_SEL)).toHaveCount(0);
  await expect(board.button(expression, '撤销拒绝')).toBeVisible();
  await expect(care.selection(page)).toHaveText(words);
  expect(await history(page, 'express')).toHaveLength(0);
  return { panel, expression, words };
}

async function confirmOwnChoice(page, expression, touch, sentence) {
  await expect(expression.locator(CANDIDATE_SEL)).toHaveText([sentence]);
  // A single supplemented sentence uses its selected sequence. A caregiver
  // choice also shows the separately reviewed pictures in the candidate row.
  const choiceRow = expression.locator('.CommunicationSupportPanel__candidateRow').filter({
    has: page.getByRole('button', { name: sentence, exact: true })
  });
  await expect(choiceRow).toHaveCount(1);
  const selected = expression.getByRole('list', { name: '已选图序' });
  await expectAllImagesLoaded(selected);
  const count = await care.selection(page).count();
  await expect(selected.locator('.CommunicationSupportPanel__sequenceImage')).toHaveCount(count);
  if ((await history(page, 'receive')).length) await expectAllImagesLoaded(choiceRow);
  expect(await history(page, 'express')).toHaveLength(0);
  await activate(board.button(expression, '确认此句'), touch);
  await expect(expression.locator('button[data-confirm-source]')).toHaveCount(4);
  expect(await history(page, 'express')).toHaveLength(0);
  await activate(expression.locator('button[data-confirm-source="self"]'), touch);
  await expect.poll(() => history(page, 'express')).toHaveLength(1);
  const [row] = await history(page, 'express');
  expect(row).toMatchObject({ recordStatus: 'confirmed', sentence });
}

for (const [id, key, supplement, files, sentence] of [
  ['03', 'water', '洒了', ['spill_,_to.svg'], '水洒了。'],
  ['06', 'water', '冷水', ['cold-water.svg'], '我要冷水。'],
  ['06-ice', 'water', '冰水', ['ice-water.svg'], '我要冰水。'],
  ['09', 'rice', '不想吃饭', ['no.svg', '38057.png'], '我不想吃饭。'],
  ['10', 'cup', '掉了', ['drop-item.svg'], '杯子掉了。'],
  ['11', 'glasses', '找不到', ['search-missing.svg'], '我找不到眼镜。']
]) {
  test('Scene ' + id + ' requires a separate proposal and personal confirmation after supplement ' + supplement, async ({ page }, info) => {
    const touch = info.project.name.startsWith('mobile-');
    const { expression, words } = await rejectFirst(page, touch, key);
    const card = board.button(expression, '补充图卡：' + supplement);
    await expectAllImagesLoaded(card);
    const paths = await card.locator('img').evaluateAll(nodes =>
      nodes.map(node => new URL(node.src).pathname.split('/').pop())
    );
    expect(paths).toEqual(files);
    await activate(card, touch);
    const appended =
      supplement === '不想吃饭' ? ['不', '吃饭'] :
      supplement === '找不到' ? ['找', '不'] : [supplement];
    const selection = [...words, ...appended];
    await expect(care.selection(page)).toHaveText(selection);
    await expect(expression.locator(CANDIDATE_SEL)).toHaveText([sentence]);
    // A paraphrase may omit a card or change word order. Require the actual
    // wording to be supplied separately before a person can attest to it.
    await activate(board.button(expression, '确认此句'), touch);
    await expect(expression).toContainText('当前图序和说法的意思尚未核对');
    await expect(expression.locator('button[data-confirm-source]')).toHaveCount(0);
    expect(await history(page, 'express')).toHaveLength(0);
    const proposal = expression.locator('#expression-partner-wording');
    if (!(await proposal.isVisible())) {
      await activate(expression.locator('summary').filter({ hasText: '家属补充说法' }), touch);
    }
    await proposal.fill(sentence);
    await activate(board.button(expression, '提出这句建议'), touch);
    await expect(expression).not.toContainText('当前图序和说法的意思尚未核对');
    await expect(care.selection(page)).toHaveText(selection);
    await confirmOwnChoice(page, expression, touch, sentence);
  });
}

for (const [key, question, action, sentence] of [
  ['water', '水洒了吗？', '确认回问意思：水洒了。', '水洒了。'],
  ['glasses', '眼镜掉了，还是找不到眼镜？', '选择回问意思：我找不到眼镜。', '我找不到眼镜。']
]) {
  test('pictured caregiver question is receive-only until personal confirmation ' + question, async ({ page }, info) => {
    const touch = info.project.name.startsWith('mobile-');
    const { panel, expression } = await rejectFirst(page, touch, key);
    const partner = await submitCaregiverClarificationQuestion(page, panel, touch, question);
    await expectAllImagesLoaded(partner.locator('.CommunicationSupportPanel__clarificationPictures'));
    expect(await history(page, 'receive')).toHaveLength(1);
    const reply = board.button(partner, action);
    if (key === 'glasses') await expectAllImagesLoaded(reply);
    await activate(reply, touch);
    await expect(expression.locator(CANDIDATE_SEL)).toHaveCount(0);
    expect(await history(page, 'express')).toHaveLength(0);
    await activate(board.button(expression, '撤销拒绝'), touch);
    await expect(expression.locator(CANDIDATE_SEL)).not.toHaveText([sentence]);
    await activate(reply, touch);
    await confirmOwnChoice(page, expression, touch, sentence);
    expect(await history(page, 'receive')).toHaveLength(1);
  });
}

test('two rejections never loop and an unpictured question stays unconfirmed', async ({ page }, info) => {
  const touch = info.project.name.startsWith('mobile-');
  const { panel, expression, words } = await rejectFirst(page, touch, 'water');
  await activate(board.button(expression, '撤销拒绝'), touch);
  await expect(expression.locator(CANDIDATE_SEL)).toHaveText(scenarios.water.choices);
  await activate(board.button(expression, '都不是／继续澄清'), touch);
  await expect(expression.locator(CANDIDATE_SEL)).toHaveCount(0);
  await expect(expression).toContainText('已停止这组候选');
  await expect(care.selection(page)).toHaveText(words);
  const partner = await submitCaregiverClarificationQuestion(page, panel, touch, '你要苏打水吗？');
  await expect(partner).toContainText('这句回问缺少关键动作或对象图片');
  await expect(partner.getByRole('button', { name: /确认回问意思/ })).toHaveCount(0);
  await activate(board.button(partner, '回问图卡不足，无法判断'), touch);
  await expect(partner).toContainText('患者表示不是这个意思或无法判断');
  expect(await history(page, 'receive')).toHaveLength(1);
  expect(await history(page, 'express')).toHaveLength(0);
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

  await board.openBoard(page);
  await persistAuthenticatedUser(page, 'synthetic-clarify-token', {
    locale: 'zh-CN'
  });
  await page.evaluate(() =>
    localStorage.setItem(
      'care-funding-v1:playwright-private-picture-user:synthetic-clarify-patient',
      'synthetic-clarify-funding'
    )
  );
  await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: '双向沟通支持' })).toBeVisible();
  await care.receive(page);
  await board.showInput(page);
  const workspace = care.receiver(page);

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
