import { expect, test } from '@playwright/test';
import {
  activate,
  blockRemoteHttpRequests,
  completeCommunicationOnboarding,
  installBrowserTtsHarness,
  openCaregiverTools,
  openPatientExpression,
  waitForProductionServiceWorker
} from './helpers/communicationSupport';
import * as care from '../../e2e/helpers/care-communication.cjs';

async function readRecords(page) {
  return page.evaluate(scope => {
    const read = name =>
      JSON.parse(localStorage.getItem(scope + 'cboard_communication_' + name));
    return {
      history: read('history'),
      drafts: read('expression_candidate_feedback_drafts'),
      corrections: read('receiver_corrections'),
      revocations: read('correction_revocations'),
      session: read('active_session')
    };
  }, care.offlineScope);
}

async function showHistory(workspace, useTouch) {
  const details = workspace.locator('details').filter({ hasText: '最近历史' });
  if (!(await details.evaluate(element => element.open))) {
    await activate(details.locator('summary'), useTouch);
  }
  await expect(
    details.locator('.CommunicationSupportPanel__historyRow').first()
  ).toBeVisible();
}

async function reloadOffline(page) {
  const response = await page.reload({ waitUntil: 'domcontentloaded' });
  expect(response.fromServiceWorker()).toBe(true);
  await expect(
    page.getByRole('heading', { name: '双向沟通支持' })
  ).toBeVisible();
  expect(
    await page.evaluate(async () => ({
      online: navigator.onLine,
      controlled: !!navigator.serviceWorker.controller,
      reachable: await fetch('/uncached-care-offline-proof').then(
        () => true,
        () => false
      )
    }))
  ).toEqual({ online: false, controlled: true, reachable: false });
}

test.describe('Production offline - communication support', () => {
  test('restores the receiver loop and local history without network access', async ({
    context,
    page
  }, testInfo) => {
    const useTouch = testInfo.project.name.startsWith('mobile-');

    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await blockRemoteHttpRequests(context);
    await installBrowserTtsHarness(page);
    await page.goto('/board/root', { waitUntil: 'domcontentloaded' });

    await expect(
      page.getByRole('dialog', { name: '欢迎使用图语家' })
    ).toBeVisible();
    await expect(page.locator('#communication-expression-panel')).toHaveCount(
      0
    );
    await waitForProductionServiceWorker(page);
    await care.openOfflineCare(page);
    await context.setOffline(true);
    await reloadOffline(page);

    const panel = page.locator('.CommunicationSupportPanel');
    await expect(panel.getByRole('button', { name: '患者表达' })).toBeVisible();
    for (const name of ['患者表达', '接收理解', '紧急求助']) {
      const target = panel.getByRole('button', { name });
      const box = await target.boundingBox();
      expect(box).not.toBeNull();
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await openCaregiverTools(panel, useTouch);
    await activate(
      panel.getByRole('button', { name: '显示与易用性' }),
      useTouch
    );
    await activate(
      page.getByRole('button', { name: '重新查看使用引导' }),
      useTouch
    );
    await completeCommunicationOnboarding(page, useTouch);
    await activate(panel.getByRole('button', { name: '接收理解' }), useTouch);
    await expect(panel.locator('#communication-expression-panel')).toBeHidden();
    let receiverWorkspace = page.getByRole('dialog', {
      name: '接收理解'
    });
    await expect(receiverWorkspace).toBeVisible();
    const receiverInput = receiverWorkspace.getByRole('textbox', {
      name: '家属原话'
    });

    await receiverInput.fill('想喝水');
    await activate(
      receiverWorkspace.getByRole('button', { name: '生成图片序列' }),
      useTouch
    );
    const matchStatus = receiverWorkspace
      .getByRole('status')
      .filter({ hasText: /^图片匹配：/ });
    await expect(matchStatus).toContainText('已全部配图');
    const preview = receiverWorkspace.locator(
      '.CommunicationSupportPanel__resultMeta'
    );
    await expect(preview).toContainText('想');
    await expect(preview).toContainText('水');

    await activate(
      receiverWorkspace.getByRole('button', { name: '确认并全屏播报' }),
      useTouch
    );
    const display = page.getByRole('dialog', { name: '大字给 TA 看' });
    await expect(display).toBeVisible();
    await expect(
      display
        .getByRole('region', { name: '原句与分段阅读' })
        .getByText('想喝水', { exact: true })
    ).toBeVisible();
    await activate(display.getByRole('button', { name: '回退' }), useTouch);
    await expect(display).toBeHidden();
    // Display does not replace the patient's output. Transfer it explicitly.
    await expect(care.selection(page)).toHaveCount(0);
    await activate(
      receiverWorkspace.getByRole('button', { name: '发送到输出栏' }),
      useTouch
    );
    await showHistory(receiverWorkspace, useTouch);

    await expect(
      receiverWorkspace
        .locator('.CommunicationSupportPanel__historyTitle')
        .filter({ hasText: /^想喝水$/ })
    ).toBeVisible();

    await receiverInput.fill('水');
    await activate(
      receiverWorkspace.getByRole('button', { name: '生成图片序列' }),
      useTouch
    );
    const waterReviewRow = receiverWorkspace
      .locator('.CommunicationSupportPanel__matchRow')
      .filter({
        has: page.locator('.CommunicationSupportPanel__token', {
          hasText: /^水$/
        })
      });
    await activate(
      waterReviewRow.getByRole('button', { name: '换图' }),
      useTouch
    );
    const replacementDialog = page
      .getByRole('dialog')
      .filter({ hasText: '替换图片' });
    await activate(
      replacementDialog
        .locator('.CommunicationSupportPanel__swapOption')
        .filter({ hasText: '是' })
        .first(),
      useTouch
    );
    await expect(waterReviewRow).toContainText('是');

    // A different meaning can be previewed, but must never be learned.
    const invalidSwap = (await readRecords(page)).corrections;
    expect(invalidSwap).toEqual([
      expect.objectContaining({
        normalizedToken: '水',
        isUsedForLearning: false
      })
    ]);
    // Use two different bundled pictures for 想 (要 -> 我想) to cover approval.
    await receiverInput.fill('想');
    await activate(
      receiverWorkspace.getByRole('button', { name: '生成图片序列' }),
      useTouch
    );
    const want = receiverWorkspace.locator(
      '.CommunicationSupportPanel__matchRow'
    );
    await expect(want).toHaveCount(1);
    await expect(
      want.getByRole('img', { name: '要', exact: true })
    ).toBeVisible();
    await activate(want.getByRole('button', { name: '换图' }), useTouch);
    await replacementDialog.getByRole('textbox').fill('想');
    await activate(
      replacementDialog.getByRole('button', { name: '我想 饮品', exact: true }),
      useTouch
    );
    await expect(
      want.getByRole('img', { name: '我想', exact: true })
    ).toBeVisible();
    expect((await readRecords(page)).corrections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          normalizedToken: '想',
          learningStatus: 'pending_review'
        })
      ])
    );

    await activate(
      receiverWorkspace.getByRole('button', { name: '返回图板' }),
      useTouch
    );
    await expect(receiverWorkspace).toBeHidden();
    await openCaregiverTools(panel, useTouch);
    await activate(
      panel.getByRole('button', { name: '常用语与历史' }),
      useTouch
    );
    const managementDialog = page.getByRole('dialog', {
      name: '照护与数据管理'
    });
    await activate(
      managementDialog.getByRole('button', { name: '修正记忆（0）' }),
      useTouch
    );
    const correctionMemoryRow = managementDialog.locator(
      '[data-correction-token="想"]'
    );
    await expect(correctionMemoryRow).toHaveCount(0);
    await activate(
      managementDialog.getByRole('button', { name: '批准', exact: true }),
      useTouch
    );
    await expect(
      managementDialog.getByRole('button', { name: '修正记忆（1）' })
    ).toBeVisible();
    await expect(correctionMemoryRow).toContainText('偏好图：我想');
    const approved = (await readRecords(page)).corrections;
    expect(approved).toHaveLength(2);
    await activate(
      correctionMemoryRow.getByRole('button', { name: '不再记住' }),
      useTouch
    );
    await expect(managementDialog).toContainText(
      '已忘记“想”的学习规则，纠错审计仍会保留。'
    );
    await expect(correctionMemoryRow).toHaveCount(0);
    const forgotten = await readRecords(page);
    expect(forgotten.corrections).toEqual(approved);
    expect(forgotten.revocations).toEqual([
      expect.objectContaining({
        tombstones: [expect.objectContaining({ kind: 'token', target: '想' })]
      })
    ]);
    await expect(
      managementDialog.getByRole('button', { name: '修正记忆（0）' })
    ).toBeVisible();
    await activate(
      managementDialog.getByRole('button', { name: '返回沟通' }),
      useTouch
    );

    await openPatientExpression(panel, useTouch);
    const currentOutput = care.selection(page);
    await expect(currentOutput).toHaveText(['想', '喝', '水']);
    const tools = panel.getByRole('button', { name: '确认或修改' });
    await activate(tools, useTouch);
    const replay = panel.getByRole('button', { name: '全部重播' });
    await expect(replay).toBeDisabled();
    await expect(
      panel.locator('.CommunicationSupportPanel__candidate').first()
    ).toBeVisible();
    const firstCandidate = panel
      .locator('.CommunicationSupportPanel__candidateRow')
      .first();
    const helpfulFeedback = firstCandidate.getByRole('button', {
      name: /^有帮助：/
    });
    await activate(helpfulFeedback, useTouch);
    await expect(helpfulFeedback).toHaveAttribute('aria-pressed', 'true');
    await expect(
      panel.getByText('反馈已保存在本机，登录后可同步。')
    ).toBeVisible();
    const feedbackDrafts = (await readRecords(page)).drafts;
    expect(feedbackDrafts).toEqual([
      expect.objectContaining({
        candidates: expect.arrayContaining([
          expect.objectContaining({ feedback: 'up' })
        ])
      })
    ]);

    await reloadOffline(page);
    await openPatientExpression(panel, useTouch);
    await activate(
      panel.locator('#expression-draft-continue-button'),
      useTouch
    );
    await expect(currentOutput).toHaveText(['想', '喝', '水']);
    await activate(tools, useTouch);
    await expect(helpfulFeedback).toHaveAttribute('aria-pressed', 'true');
    const restoredFeedbackDrafts = (await readRecords(page)).drafts;
    expect(restoredFeedbackDrafts).toEqual(feedbackDrafts);

    await expect(replay).toBeDisabled();
    await activate(
      firstCandidate.locator('button.CommunicationSupportPanel__candidate'),
      useTouch
    );
    await activate(panel.getByRole('button', { name: '确认此句' }), useTouch);
    await expect(panel.locator('button[data-confirm-source]')).toHaveCount(4);
    expect((await readRecords(page)).history.map(row => row.direction)).toEqual(
      ['receive']
    );
    await activate(
      panel.locator('button[data-confirm-source="self"]'),
      useTouch
    );
    await expect(panel.getByRole('button', { name: '已确认' })).toBeDisabled();
    const confirmedFeedback = await readRecords(page);
    expect(confirmedFeedback.history).toHaveLength(2);
    expect(confirmedFeedback.drafts).toEqual([]);
    expect(confirmedFeedback.history).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          direction: 'express',
          candidates: expect.arrayContaining([
            expect.objectContaining({ feedback: 'up' })
          ])
        })
      ])
    );

    const confirmedExpression = confirmedFeedback.history.find(
      item => item.direction === 'express'
    );
    const confirmedReceiver = confirmedFeedback.history.find(
      item => item.direction === 'receive'
    );
    expect(confirmedExpression).toBeDefined();
    expect(confirmedReceiver).toBeDefined();
    expect(confirmedReceiver.labels).toEqual(['想', '喝', '水']);
    const reviewedCandidateSentence =
      confirmedExpression.candidates[0].sentence;
    await expect(replay).toBeEnabled();
    // Keep the browser voice pending until the user really presses Stop.
    await page.evaluate(() => {
      const harness = window.__cboardTtsHarness;
      window.speechSynthesis.speak = utterance => {
        harness.calls.push({ text: utterance.text });
        utterance.onstart?.({});
      };
    });
    await activate(replay, useTouch);
    await expect
      .poll(() =>
        page.evaluate(() => window.__cboardTtsHarness.calls.at(-1)?.text)
      )
      .toBe(confirmedExpression.sentence);
    const cancels = await page.evaluate(
      () => window.__cboardTtsHarness.cancelCount
    );
    await activate(panel.getByRole('button', { name: '停止播报' }), useTouch);
    await expect
      .poll(() => page.evaluate(() => window.__cboardTtsHarness.cancelCount))
      .toBeGreaterThan(cancels);
    await expect(replay).toBeEnabled();

    await openCaregiverTools(panel, useTouch);
    await activate(
      panel.getByRole('button', { name: '常用语与历史' }),
      useTouch
    );
    const historyReviewDialog = page.getByRole('dialog', {
      name: '照护与数据管理'
    });
    await activate(
      historyReviewDialog.getByRole('button', { name: /^沟通历史/ }),
      useTouch
    );
    const historicalFeedback = historyReviewDialog.getByRole('button', {
      name: `不符合：${reviewedCandidateSentence}`
    });
    await activate(historicalFeedback, useTouch);
    await expect(historicalFeedback).toHaveAttribute('aria-pressed', 'true');
    await expect(historyReviewDialog).toContainText(
      '候选句反馈已保存在本机，不随普通沟通历史上传。'
    );

    const receiverHistoryRow = historyReviewDialog
      .locator('.CommunicationSupportPanel__managementRow')
      .filter({ hasText: '接收' })
      .first();
    await activate(
      receiverHistoryRow.getByRole('button', { name: '修正图片' }),
      useTouch
    );
    const firstHistoryReviewItem = receiverHistoryRow
      .locator('.CommunicationSupportPanel__historyReviewItem')
      .first();
    const beforeReview = await readRecords(page);
    await activate(
      firstHistoryReviewItem.getByRole('button', { name: '换图' }),
      useTouch
    );
    const historyPictogramPicker = page.getByRole('dialog', {
      name: '选择替换图片'
    });
    await activate(
      historyPictogramPicker
        .getByRole('button', { name: '选择图片：是' })
        .first(),
      useTouch
    );
    const pending = firstHistoryReviewItem.getByRole('region', {
      name: '待核对换图'
    });
    await expect(pending).toContainText('是');
    await expect(pending).toContainText('所选图卡尚未核对为等义');
    expect((await readRecords(page)).corrections).toEqual(
      beforeReview.corrections
    );
    await activate(
      pending.getByRole('button', { name: '取消待核对换图' }),
      useTouch
    );
    await expect(pending).toBeHidden();
    await activate(
      firstHistoryReviewItem.getByRole('button', { name: '换图' }),
      useTouch
    );
    await historyPictogramPicker.getByRole('textbox').fill('想');
    await activate(
      historyPictogramPicker
        .getByRole('button', {
          name: '选择图片：我想',
          exact: true
        })
        .first(),
      useTouch
    );
    await expect(historyReviewDialog).toContainText(
      '历史图片修正已保存，原记录和修正证据均已保留。'
    );
    await expect(receiverHistoryRow).toContainText('已有照护者图片修正');
    await expect(
      firstHistoryReviewItem.getByText('我想', { exact: true }).first()
    ).toBeVisible();
    const historicalReviewState = await readRecords(page);
    expect(historicalReviewState.corrections).toHaveLength(
      beforeReview.corrections.length + 1
    );
    expect(
      historicalReviewState.history.find(
        item => item.id === confirmedReceiver.id
      )
    ).toEqual(confirmedReceiver);
    expect(
      historicalReviewState.history.find(
        item => item.id === confirmedExpression.id
      ).candidates[0].feedback
    ).toBe('down');
    expect(historicalReviewState.corrections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          expressionId: confirmedReceiver.id,
          context: 'caregiver_history_review',
          pictogramIdBefore: 'pi-home-want',
          pictogramIdAfter: 'r1oHfCqTm9Yb',
          learningStatus: 'pending_review',
          revisionBefore: expect.objectContaining({
            labels: ['要', '喝', '水'],
            pictogramSequence: confirmedReceiver.labels.map(originalToken =>
              expect.objectContaining({ originalToken })
            )
          }),
          revisionAfter: expect.objectContaining({
            labels: ['我想', '喝', '水']
          })
        })
      ])
    );
    await activate(
      historyReviewDialog.getByRole('button', { name: '返回沟通' }),
      useTouch
    );

    await activate(panel.getByRole('button', { name: '接收理解' }), useTouch);
    receiverWorkspace = page.getByRole('dialog', { name: '接收理解' });
    await expect(receiverWorkspace).toBeVisible();
    await showHistory(receiverWorkspace, useTouch);
    const historyRows = receiverWorkspace.locator(
      '.CommunicationSupportPanel__historyRow'
    );
    await expect(historyRows).toHaveCount(2);
    await expect(historyRows.filter({ hasText: '表达' })).toHaveCount(1);
    await expect(historyRows.filter({ hasText: '接收' })).toHaveCount(1);

    const conversationScene = receiverWorkspace.getByRole('group', {
      name: '当前场景'
    });
    const hospitalScene = conversationScene.getByRole('button', {
      name: /医院/
    });
    await activate(hospitalScene, useTouch);
    await expect(hospitalScene).toHaveAttribute('aria-pressed', 'true');
    await expect(conversationScene).toContainText('当前场景：医院');
    await activate(hospitalScene, useTouch);
    await expect(hospitalScene).toHaveAttribute('aria-pressed', 'false');
    await expect(conversationScene).toContainText('当前场景：未选择');
    await activate(hospitalScene, useTouch);
    await expect(hospitalScene).toHaveAttribute('aria-pressed', 'true');
    await expect(conversationScene).toContainText('当前场景：医院');
    const sessionBeforeReset = (await readRecords(page)).session;
    expect(sessionBeforeReset).toEqual(
      expect.objectContaining({ scene: 'hospital' })
    );

    await activate(
      receiverWorkspace.getByRole('button', { name: '新对话' }),
      useTouch
    );
    await expect(
      receiverWorkspace.getByText('开始新对话？当前 AI 上下文和场景将被清除。')
    ).toBeVisible();
    await activate(
      receiverWorkspace.getByRole('button', { name: '确认开始' }),
      useTouch
    );
    await expect(
      receiverWorkspace.getByText('已开始新对话，原有历史仍会保留。')
    ).toBeVisible();
    await expect(conversationScene).toContainText('当前场景：未选择');
    await expect(historyRows).toHaveCount(2);
    const sessionAfterReset = (await readRecords(page)).session;
    expect(sessionAfterReset.scene || null).toBeNull();
    expect(sessionAfterReset.id).not.toBe(sessionBeforeReset.id);

    await reloadOffline(page);
    const restoredPanel = page.locator('.CommunicationSupportPanel');
    await activate(
      restoredPanel.getByRole('button', { name: '接收理解' }),
      useTouch
    );
    receiverWorkspace = page.getByRole('dialog', { name: '接收理解' });
    await expect(receiverWorkspace).toBeVisible();
    await showHistory(receiverWorkspace, useTouch);
    await expect(
      receiverWorkspace
        .locator('.CommunicationSupportPanel__historyTitle')
        .filter({ hasText: /^想喝水$/ })
    ).toBeVisible();
    await expect(
      receiverWorkspace.locator('.CommunicationSupportPanel__historyRow')
    ).toHaveCount(2);
    const restored = await readRecords(page);
    const restoredHistory = restored.history;
    expect(restored.corrections).toEqual(historicalReviewState.corrections);
    expect(restored.revocations).toEqual(forgotten.revocations);
    expect(restoredHistory).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          direction: 'express',
          candidates: expect.arrayContaining([
            expect.objectContaining({ feedback: 'down' })
          ])
        })
      ])
    );

    await activate(
      receiverWorkspace.getByRole('button', { name: '返回图板' }),
      useTouch
    );
    await openCaregiverTools(restoredPanel, useTouch);
    await activate(
      restoredPanel.getByRole('button', { name: '常用语与历史' }),
      useTouch
    );
    const restoredManagementDialog = page.getByRole('dialog', {
      name: '照护与数据管理'
    });
    await activate(
      restoredManagementDialog.getByRole('button', { name: /^沟通历史/ }),
      useTouch
    );
    await expect(
      restoredManagementDialog.getByRole('button', {
        name: `不符合：${reviewedCandidateSentence}`
      })
    ).toHaveAttribute('aria-pressed', 'true');
    const restoredReceiverHistoryRow = restoredManagementDialog
      .locator('.CommunicationSupportPanel__managementRow')
      .filter({ hasText: '接收' })
      .first();
    await expect(restoredReceiverHistoryRow).toContainText(
      '已有照护者图片修正'
    );
    await activate(
      restoredReceiverHistoryRow.getByRole('button', { name: '修正图片' }),
      useTouch
    );
    const restoredItem = restoredReceiverHistoryRow
      .locator('.CommunicationSupportPanel__historyReviewItem')
      .first();
    await expect(
      restoredItem.getByText('我想', { exact: true }).first()
    ).toBeVisible();
    await activate(
      restoredManagementDialog.getByRole('button', { name: '修正记忆（0）' }),
      useTouch
    );
    await expect(correctionMemoryRow).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });
});
