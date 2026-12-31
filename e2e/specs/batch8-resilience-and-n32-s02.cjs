const assert = require('node:assert/strict');
const path = require('node:path');
const {
  persistAuthenticatedUser
} = require('../../tests/offline/helpers/authentication.js');
const {
  boardTile,
  button,
  check,
  enter,
  generate,
  input,
  mode,
  openBoard,
  output,
  results,
  returnToParent,
  showInput
} = require('../helpers/board-navigator.cjs');

const care = require('../helpers/care-communication.cjs');

const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

const GROUP_ICON_PATH_PREFIX = 'M16 11c1.66 0 2.99-1.34 2.99-3';
const CHECK_ICON_PATH_PREFIX = 'M9 16.17L4.83 12';
const PAN_TOOL_PATH_PREFIX = 'M23 5.5V20';

async function mockedSpeech(page) {
  await page.addInitScript(() => {
    window.syntheticSpeech = [];
    if (window.speechSynthesis) {
      window.speechSynthesis.speak = utterance => {
        window.syntheticSpeech.push(utterance.text);
        setTimeout(() => {
          if (typeof utterance.onend === 'function') {
            utterance.onend(new Event('end'));
          }
          utterance.dispatchEvent(new Event('end'));
        }, 0);
      };
    }
  });
}

async function mockedControllableSpeech(page) {
  await page.addInitScript(() => {
    window.syntheticSpeechState = {
      speaking: false,
      events: [],
      speakCount: 0,
      cancelCount: 0
    };
    let activeTimer = null;
    let activeUtterance = null;
    if (window.speechSynthesis) {
      window.speechSynthesis.speak = utterance => {
        if (activeTimer) clearTimeout(activeTimer);
        activeUtterance = utterance;
        window.syntheticSpeechState.speaking = true;
        window.syntheticSpeechState.speakCount += 1;
        window.syntheticSpeechState.events.push({
          type: 'speak',
          text: utterance.text
        });
        if (typeof utterance.onstart === 'function') {
          utterance.onstart(new Event('start'));
        }
        utterance.dispatchEvent(new Event('start'));
        // Stay active for 4 seconds so the dedicated S02 stop button must interrupt real in-flight playback.
        activeTimer = setTimeout(() => {
          if (activeUtterance !== utterance) return;
          activeTimer = null;
          activeUtterance = null;
          window.syntheticSpeechState.speaking = false;
          window.syntheticSpeechState.events.push({
            type: 'end',
            text: utterance.text
          });
          if (typeof utterance.onend === 'function') {
            utterance.onend(new Event('end'));
          }
          utterance.dispatchEvent(new Event('end'));
        }, 4000);
      };
      window.speechSynthesis.cancel = () => {
        if (activeTimer) {
          clearTimeout(activeTimer);
          activeTimer = null;
        }
        activeUtterance = null;
        window.syntheticSpeechState.speaking = false;
        window.syntheticSpeechState.cancelCount += 1;
        window.syntheticSpeechState.events.push({ type: 'cancel' });
      };
    }
  });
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
  assert(measured.length > 0, label + ' 没有被测节点');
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
    `${label} 横向越界: left=${info.left}, right=${info.right}, vw=${
      info.viewportWidth
    }`
  );
  assert(info.hitInside, `${label} 中心点被遮挡`);
  return info;
}

async function readLocalCommunicationState(page) {
  return page.evaluate(offlineScope => {
    const account = 'playwright-private-picture-user';
    const profile = JSON.parse(
      localStorage.getItem('care-selection-v1:' + account)
    );
    const scope = profile
      ? 'communication-v2:' +
        account +
        ':' +
        profile.familyId +
        ':' +
        profile.id +
        ':'
      : offlineScope;
    const history = JSON.parse(
      localStorage.getItem(scope + 'cboard_communication_history')
    );
    const rawDraft = JSON.parse(
      localStorage.getItem(scope + 'cboard_communication_expression_draft_v1')
    );
    if (!Array.isArray(history) || !rawDraft)
      throw Error('Missing scoped Care records');
    const workspaceId = localStorage.getItem(
      scope + 'cboard_communication_workspace_id'
    );
    const patientId = localStorage.getItem(
      scope + 'cboard_communication_patient_id'
    );
    const draft = rawDraft[JSON.stringify([workspaceId, patientId])];
    if (
      !workspaceId ||
      !patientId ||
      !draft?.id ||
      !draft.status ||
      !draft.snapshot
    ) {
      throw Error('Missing draft for active workspace and patient');
    }
    return {
      history,
      expressHistory: history.filter(
        item => item && item.direction === 'express'
      ),
      draft
    };
  }, care.offlineScope);
}

async function n33N36N39NarrowAttributionZoomClosedTurn({
  page,
  row,
  outputDir
}) {
  await mockedSpeech(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await openBoard(page);
  await mode(page, 'express');

  // Select two cards that produce an exact single literal sentence ("我去洗澡。")
  await enter(page, '核心词');
  await boardTile(page, '我', false).click();
  await returnToParent(page);
  await enter(page, '活动');
  await boardTile(page, '去洗澡', false).click();
  await returnToParent(page);
  await check(output(page)).toHaveText(['我', '去洗澡']);
  await care.openOfflineCare(page);
  await care.selectCards(page, [['核心词', '我'], ['活动', '去洗澡']]);

  const expressionPanel = page.locator('#communication-expression-panel');
  await check(expressionPanel).toBeVisible();

  // 1. N36: single-sentence fullscreen preview renders enlarged literalPictures
  await button(expressionPanel, '全屏查看').click();
  const previewDialog = page.getByRole('dialog', { name: '全屏查看候选句' });
  await check(previewDialog).toBeVisible();
  const literalPreview = previewDialog.locator(
    '.CommunicationSupportPanel__literalPreview'
  );
  await check(literalPreview).toBeVisible();
  await check
    .poll(() =>
      literalPreview
        .locator('img')
        .evaluateAll(
          imgs =>
            imgs.length === 2 &&
            imgs.every(img => img.complete && img.naturalWidth > 0)
        )
    )
    .toBe(true);
  const literalBoxes = await literalPreview
    .locator('.CommunicationSupportPanel__candidatePictogram')
    .evaluateAll(nodes =>
      nodes.map(node => {
        const rect = node.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
      })
    );
  assert.equal(literalBoxes.length, 2, '单句放大预览未渲染 2 张原图卡');
  for (const box of literalBoxes) {
    assert(
      box.width >= 88 && box.height >= 88,
      `单句放大图卡尺寸异常: ${JSON.stringify(box)}`
    );
  }
  await assertNoHorizontalOverflow(
    previewDialog.locator('.CommunicationSupportPanel__candidatePreview'),
    '360px 单句放大预览弹窗'
  );
  await page.screenshot({
    path: path.join(outputDir, 'N36-single-literal-zoom-360.png'),
    animations: 'disabled'
  });
  await button(previewDialog, '返回表达').click();
  await check(previewDialog).toBeHidden();

  // 2. N33 & N36: 360px 4-button confirmation attribution UI + GroupIcon+CheckIcon + no PanTool
  await button(expressionPanel, '确认或修改').click();
  const confirmBtn = button(expressionPanel, '确认此句');
  await assertReachableAndClickable(confirmBtn, '360px 确认此句按钮', 48);
  await confirmBtn.click();

  const sources = expressionPanel.locator(
    '.ExpressionSources[role="group"][aria-label="确认当前这句的方式"]'
  );
  await check(sources).toBeVisible();
  await assertNoHorizontalOverflow(sources, '360px 四按钮确认归因组');
  await assertNoHorizontalOverflow(expressionPanel, '360px 患者表达面板');

  const preConfirmState = await readLocalCommunicationState(page);
  assert.equal(
    preConfirmState.expressHistory.length,
    0,
    '尚未选择归因方式前不应写入确认历史'
  );

  const sourceOrder = await sources
    .locator('button[data-confirm-source]')
    .evaluateAll(buttons =>
      buttons.map(btn => btn.getAttribute('data-confirm-source'))
    );
  assert.deepEqual(sourceOrder, ['self', 'unsure', 'pointing', 'gesture']);

  for (const key of sourceOrder) {
    await assertReachableAndClickable(
      sources.locator(`button[data-confirm-source="${key}"]`),
      `360px 确认归因按钮(${key})`,
      48
    );
  }

  // Verify gesture button uses <GroupIcon /><CheckIcon />手势同意 and zero PanTool anywhere
  const gestureCheck = await sources
    .locator('button[data-confirm-source="gesture"]')
    .evaluate(
      (btn, { groupPrefix, checkPrefix, panToolPrefix }) => {
        const paths = Array.from(btn.querySelectorAll('svg path')).map(p =>
          (p.getAttribute('d') || '').trim()
        );
        const allPagePaths = Array.from(
          document.querySelectorAll('svg path')
        ).map(p => (p.getAttribute('d') || '').trim());
        return {
          text: btn.textContent.trim(),
          ariaLabel: btn.getAttribute('aria-label'),
          svgCount: btn.querySelectorAll('svg').length,
          paths,
          hasGroupIcon: paths[0]?.startsWith(groupPrefix) === true,
          hasCheckIcon: paths[1]?.startsWith(checkPrefix) === true,
          hasPanToolInButton:
            paths.some(d => d.startsWith(panToolPrefix)) ||
            btn.outerHTML.includes('PanTool'),
          hasPanToolInPage: allPagePaths.some(d => d.startsWith(panToolPrefix))
        };
      },
      {
        groupPrefix: GROUP_ICON_PATH_PREFIX,
        checkPrefix: CHECK_ICON_PATH_PREFIX,
        panToolPrefix: PAN_TOOL_PATH_PREFIX
      }
    );
  assert.equal(gestureCheck.text, '手势同意');
  assert.equal(gestureCheck.ariaLabel, '约定手势同意');
  assert.equal(gestureCheck.svgCount, 2);
  assert.equal(
    gestureCheck.hasGroupIcon,
    true,
    '手势同意首个图标须为 GroupIcon'
  );
  assert.equal(
    gestureCheck.hasCheckIcon,
    true,
    '手势同意第二个图标须为 CheckIcon'
  );
  assert.equal(
    gestureCheck.hasPanToolInButton,
    false,
    '手势同意严禁包含 PanTool'
  );
  assert.equal(
    gestureCheck.hasPanToolInPage,
    false,
    '页面不应出现 PanTool 图标'
  );

  // Verify dark-mode and high-contrast readability on .ExpressionSources
  const darkColors = await page.evaluate(() => {
    document.body.classList.add('is-dark');
    const strong = getComputedStyle(
      document.querySelector('.ExpressionSources strong')
    ).color;
    const btn = getComputedStyle(
      document.querySelector('.ExpressionSources button')
    );
    const sample = {
      strongColor: strong,
      btnColor: btn.color,
      btnBg: btn.backgroundColor
    };
    document.body.classList.remove('is-dark');
    return sample;
  });
  assert.equal(darkColors.strongColor, 'rgb(246, 249, 252)');
  assert.equal(darkColors.btnColor, 'rgb(246, 249, 252)');

  await page.screenshot({
    path: path.join(outputDir, 'N33-N36-four-button-sources-360.png'),
    animations: 'disabled'
  });

  // Clicking "再看看" (unsure) dismisses attribution without confirming
  await sources.locator('button[data-confirm-source="unsure"]').click();
  await check(sources).toHaveCount(0);
  assert.equal(
    (await readLocalCommunicationState(page)).expressHistory.length,
    0
  );
  await check(button(expressionPanel, '全部重播')).toBeDisabled();

  // Re-open attribution and confirm via "手势同意" (gesture)
  await confirmBtn.click();
  await check(sources).toBeVisible();
  await sources.locator('button[data-confirm-source="gesture"]').click();
  await check(sources).toHaveCount(0);

  const afterConfirm = await readLocalCommunicationState(page);
  assert.equal(afterConfirm.expressHistory.length, 1);
  const confirmedRecord = afterConfirm.expressHistory[0];
  assert.equal(confirmedRecord.sentence, '我去洗澡。');
  assert.equal(confirmedRecord.recordStatus, 'confirmed');
  assert.deepEqual(confirmedRecord.confirmationEvidence, {
    operator: 'partner',
    basis: 'gesture',
    proposal: 'local',
    identityVerified: false
  });
  const confirmedDraftId = afterConfirm.draft?.id;
  assert(confirmedDraftId && confirmedRecord.id);
  assert.equal(afterConfirm.draft?.status, 'confirmed');

  // 3. N39: 3 view switchbacks -> history stays 1, shows "上句已确认", confirm disabled, "改口" opens fresh repair draft
  const switchRounds = ['tab-1', 'tab-2', 'management-dialog-3'];
  for (const kind of switchRounds) {
    if (kind.startsWith('tab-')) {
      await care.receive(page);
      await check(input(page)).toBeVisible();
      await care.express(page);
    } else {
      await button(page, '照护工具').click();
      const caregiverTools = page.locator('#communication-caregiver-tools');
      await check(caregiverTools).toBeVisible();
      await button(caregiverTools, '常用语与历史').click();
      const mgmtDialog = page.getByRole('dialog', { name: '照护与数据管理' });
      await check(mgmtDialog).toBeVisible();
      await button(mgmtDialog, '返回沟通').click();
      await check(mgmtDialog).toBeHidden();
    }

    await check(
      expressionPanel.getByRole('status').filter({ hasText: '上句已确认' })
    ).toBeVisible();
    const closedDom = await expressionPanel.evaluate(panel => {
      const candWrap = panel.querySelector(
        '.CommunicationSupportPanel__expressionCandidates'
      );
      const actionStates = {};
      for (const act of ['confirm', 'replay', 'save', 'share']) {
        const btn = panel.querySelector(`[data-patient-action="${act}"]`);
        actionStates[act] = btn ? btn.disabled : null;
      }
      return {
        candidatesHidden: Boolean(candWrap && candWrap.hidden),
        actionStates
      };
    });
    assert.equal(
      closedDom.candidatesHidden,
      true,
      `${kind} 切回后候选区未隐藏`
    );
    assert.deepEqual(closedDom.actionStates, {
      confirm: true,
      replay: true,
      save: true,
      share: true
    });

    const roundState = await readLocalCommunicationState(page);
    assert.equal(
      roundState.expressHistory.length,
      1,
      `${kind} 切回后确认历史条数不是 1`
    );
    assert.equal(roundState.expressHistory[0].id, confirmedRecord.id);
    assert.equal(roundState.draft?.id, confirmedDraftId);
  }

  await page.screenshot({
    path: path.join(outputDir, 'N39-closed-turn-360.png'),
    animations: 'disabled'
  });

  // Click "改口" -> opens fresh repair draft linked to confirmedRecord without mutating history
  const repairBtn = expressionPanel.getByRole('button', {
    name: '改口，更正上一条表达',
    exact: true
  });
  await assertReachableAndClickable(repairBtn, '360px 改口按钮', 36);
  await repairBtn.click();

  await check(
    expressionPanel.getByText('正在更正原话：我去洗澡。')
  ).toBeVisible();
  await check(button(expressionPanel, '确认此句')).toBeDisabled();

  const repairState = await readLocalCommunicationState(page);
  assert.equal(repairState.expressHistory.length, 1);
  assert.equal(repairState.draft?.status, 'draft');
  assert.notEqual(repairState.draft?.id, confirmedDraftId);
  assert.equal(
    repairState.draft?.snapshot?.repairSource?.id,
    confirmedRecord.id
  );
  assert.equal(
    repairState.draft?.snapshot?.repairSource?.sentence,
    '我去洗澡。'
  );

  // Propose new wording and confirm the repair turn cleanly
  const partnerInput = expressionPanel.locator('#expression-partner-wording');
  await check(partnerInput).toBeVisible();
  await partnerInput.fill('我晚点再去洗澡。');
  await button(expressionPanel, '提出这句建议').click();
  await check(button(expressionPanel, '确认此句')).toBeEnabled();
  await button(expressionPanel, '确认此句').click();
  await expressionPanel.locator('button[data-confirm-source="self"]').click();

  const finalState = await readLocalCommunicationState(page);
  assert.equal(finalState.expressHistory.length, 2);
  assert.deepEqual(
    finalState.expressHistory.map(item => item.sentence).sort(),
    ['我去洗澡。', '我晚点再去洗澡。'].sort()
  );
  assert.deepEqual(
    finalState.expressHistory.find(item => item.id === confirmedRecord.id),
    confirmedRecord
  );
  const repair = finalState.expressHistory.find(
    item => item.id !== confirmedRecord.id
  );
  assert.equal(repair.repairOfRecordId, confirmedRecord.id);
  assert.equal(repair.repairSourceSessionId, confirmedRecord.sessionId);
  assert.equal(repair.confirmationEvidence.basis, 'self');

  row.n33N36N39 = {
    literalZoomBoxes: literalBoxes,
    gestureIconsVerified: ['GroupIcon', 'CheckIcon'],
    panToolFound: false,
    switchbacksVerified: switchRounds.length,
    historyAfterSwitchbacks: 1,
    repairDraftLinkedToOriginal: true,
    historyAfterRepairConfirm: finalState.expressHistory.length
  };
}

async function n32RejectionBlocksStaleConfirmAndReproposal({
  page,
  row,
  outputDir
}) {
  await mockedSpeech(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await openBoard(page);
  await mode(page, 'express');

  // Tap "我" + "水" (needs clarification)
  await enter(page, '核心词');
  await boardTile(page, '我', false).click();
  await returnToParent(page);
  await enter(page, '饮品');
  await boardTile(page, '水', false).click();
  await returnToParent(page);
  await check(output(page)).toHaveText(['我', '水']);
  await care.openOfflineCare(page);
  await care.selectCards(page, [['核心词', '我'], ['饮品', '水']]);

  const expressionPanel = page.locator('#communication-expression-panel');
  await button(expressionPanel, '确认或修改').click();

  // Partner proposes wording, opens 4-button attribution, then patient rejects all ("都不对")
  const partnerSummary = expressionPanel
    .locator('summary')
    .filter({ hasText: '家属补充说法' });
  await partnerSummary.click();
  await expressionPanel
    .locator('#expression-partner-wording')
    .fill('我想喝温水。');
  await button(expressionPanel, '提出这句建议').click();
  await check(
    expressionPanel.locator('button.CommunicationSupportPanel__candidate')
  ).toHaveText(['我想喝温水。']);

  await button(expressionPanel, '确认此句').click();
  await check(expressionPanel.locator('.ExpressionSources')).toBeVisible();

  await expressionPanel
    .locator('button[data-patient-action="not-understood"]')
    .click();
  await check(expressionPanel.locator('.ExpressionSources')).toHaveCount(0);
  await check(
    expressionPanel.locator('button.CommunicationSupportPanel__candidate')
  ).toHaveCount(0);
  await check(
    expressionPanel.locator('#expression-partner-wording')
  ).toHaveCount(0);
  await check(expressionPanel).toContainText('已停止这组候选');

  // Opening "一起澄清" must NOT auto-replace or clear the rejected group
  await button(expressionPanel, '一起澄清').click();
  const clarificationSection = page.getByRole('region', { name: '家属回问' });
  await check(clarificationSection).toBeVisible();
  await check(
    expressionPanel.locator('button.CommunicationSupportPanel__candidate')
  ).toHaveCount(0);
  await check(expressionPanel).toContainText('已停止这组候选');

  // Submit a clarification reply and attempt to adopt it while rejected -> blocked & consumed
  await button(clarificationSection, '水洒了吗？').click();
  await clarificationSection
    .locator('.CommunicationSupportPanel__matchButton')
    .click();
  await check(
    clarificationSection.locator('.CommunicationSupportPanel__results')
  ).toBeVisible();
  await button(clarificationSection, '展示这句回问').click();
  const assistReply = button(page, '我会辅助解释，继续展示');
  if (await assistReply.isVisible()) {
    await assistReply.click();
    await check(page.locator('.MuiDialog-container:visible')).toHaveCount(0);
  }

  const adoptReplyBtn = clarificationSection.getByRole('button', {
    name: /^确认回问意思：/
  });
  await check(adoptReplyBtn).toBeVisible();
  await check
    .poll(() =>
      clarificationSection
        .locator('.CommunicationSupportPanel__clarificationPictures img')
        .evaluateAll(
          imgs =>
            imgs.length > 0 &&
            imgs.every(img => img.complete && img.naturalWidth > 0)
        )
    )
    .toBe(true);
  await adoptReplyBtn.click();

  // Rejection must hold; express history remains 0
  await check(
    expressionPanel.locator('button.CommunicationSupportPanel__candidate')
  ).toHaveCount(0);
  await check(expressionPanel).toContainText('已停止这组候选');
  assert.equal(
    (await readLocalCommunicationState(page)).expressHistory.length,
    0
  );

  // Manual "撤销拒绝" restores ONLY the prior candidate ("我想喝温水。") without replaying the blocked clarification reply or speaking
  const speechBeforeUndo = await page.evaluate(
    () => window.syntheticSpeech.length
  );
  await expressionPanel.locator('button[data-patient-action="undo"]').click();
  await check(
    expressionPanel.locator('button.CommunicationSupportPanel__candidate')
  ).toHaveText(['我想喝温水。']);
  assert.equal(
    await page.evaluate(() => window.syntheticSpeech.length),
    speechBeforeUndo,
    '撤销拒绝不应自动触发播报'
  );
  assert.equal(
    (await readLocalCommunicationState(page)).expressHistory.length,
    0
  );

  // Reject again and reload page -> persisted rejection stays stopped on resume
  await button(page, '返回普通表达').click();
  await expressionPanel
    .locator('button[data-patient-action="not-understood"]')
    .click();
  await check(expressionPanel).toContainText('已停止这组候选');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await check(
    page.getByRole('heading', { name: '双向沟通支持' })
  ).toBeVisible();
  await check(expressionPanel).toBeVisible();
  const recoveryRegion = page
    .getByRole('region', {
      name: '恢复未完成表达'
    })
    .or(page.locator('[aria-label="恢复未完成表达"]'));
  await check(recoveryRegion).toBeVisible();
  await check(recoveryRegion).toContainText('上次候选已拒绝。');
  await recoveryRegion.locator('#expression-draft-continue-button').click();
  await check(care.selection(page)).toHaveText(['我', '水']);
  await check(expressionPanel).toContainText('已停止这组候选');
  const rejectedState = await readLocalCommunicationState(page);
  assert.equal(rejectedState.draft.status, 'draft');
  assert.equal(rejectedState.draft.snapshot.rejected, true);
  assert.equal(rejectedState.expressHistory.length, 0);
  await check(
    page
      .locator('#communication-expression-panel')
      .locator('button.CommunicationSupportPanel__candidate')
  ).toHaveCount(0);

  await page.screenshot({
    path: path.join(outputDir, 'N32-rejection-guard-360.png'),
    animations: 'disabled'
  });

  row.n32 = {
    clarificationOpenPreservedRejection: true,
    blockedReplyConsumedWithoutOverwrite: true,
    undoRestoredPriorCandidateWithoutReplay: true,
    reloadPreservedRejectedStop: true,
    expressHistoryCount: (await readLocalCommunicationState(page))
      .expressHistory.length
  };
}

async function s02EmergencyDedicatedStopButton({ page, row, outputDir }) {
  await mockedControllableSpeech(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await openBoard(page);
  await mode(page, 'express');
  await boardTile(page, '我要喝水', false).click();
  await check(output(page)).toHaveText(['我要喝水']);

  await button(page, '紧急求助').click();
  const dialog = page.getByRole('dialog', { name: '紧急求助' });
  await check(dialog).toBeVisible();
  await check(dialog).toHaveCSS('opacity', '1');
  await check(dialog).toHaveCSS('background-color', 'rgb(255, 255, 255)');

  const backBtn = button(dialog, '返回沟通');
  const stopBtn = button(dialog, '停止播报');
  await assertReachableAndClickable(backBtn, 'S02 返回沟通按钮', 44);
  await assertReachableAndClickable(stopBtn, 'S02 停止播报按钮', 44);
  await check(stopBtn).toBeEnabled();
  await assertNoHorizontalOverflow(dialog, '360px 紧急求助弹窗');

  // Verify 360px + 200% font size header wrapping keeps zero horizontal overflow and top-left back button
  await page.locator('html').evaluate(node => {
    node.style.fontSize = '28px';
  });
  await assertNoHorizontalOverflow(dialog, '360px 200% 紧急求助弹窗');
  await assertReachableAndClickable(backBtn, '360px 200% 返回沟通按钮', 44);
  await assertReachableAndClickable(stopBtn, '360px 200% 停止播报按钮', 44);
  await page.locator('html').evaluate(node => {
    node.style.fontSize = '';
  });

  // Tap emergency phrase -> active TTS speaking === true & large text shown
  const speakCountBeforeHelp = await page.evaluate(
    () => window.syntheticSpeechState.speakCount
  );
  await dialog.locator('button[data-emergency-phrase="help"]').click();
  const display = dialog.locator(
    '.CommunicationSupportPanel__emergencyDisplay'
  );
  await check(display).toBeVisible();
  await check(display).toHaveText('帮帮我');
  await check
    .poll(() =>
      page.evaluate(() => ({
        speaking: window.syntheticSpeechState.speaking,
        speakCount: window.syntheticSpeechState.speakCount,
        lastEvent: window.syntheticSpeechState.events.at(-1)
      }))
    )
    .toEqual({
      speaking: true,
      speakCount: speakCountBeforeHelp + 1,
      lastEvent: { type: 'speak', text: '帮帮我' }
    });

  // Click dedicated "停止播报" -> cancels speech while keeping large text and dialog open
  const cancelCountBeforeFirstStop = await page.evaluate(
    () => window.syntheticSpeechState.cancelCount
  );
  await stopBtn.click();
  await check
    .poll(() =>
      page.evaluate(prev => {
        const s = window.syntheticSpeechState;
        return !s.speaking && s.cancelCount >= prev + 1;
      }, cancelCountBeforeFirstStop)
    )
    .toBe(true);
  await check(dialog).toBeVisible();
  await check(display).toBeVisible();
  await check(display).toHaveText('帮帮我');
  await check(page.getByText(/暂时无法播放声音/)).toHaveCount(0);

  await page.screenshot({
    path: path.join(outputDir, 'S02-emergency-stop-360.png'),
    animations: 'disabled'
  });

  // Tap second emergency phrase after stopping -> still speaks and stops cleanly
  await dialog.locator('button[data-emergency-phrase="pain"]').click();
  await check(display).toHaveText('我很痛');
  await check
    .poll(() => page.evaluate(() => window.syntheticSpeechState.speaking))
    .toBe(true);
  const cancelCountBeforeSecondStop = await page.evaluate(
    () => window.syntheticSpeechState.cancelCount
  );
  await stopBtn.click();
  await check
    .poll(() =>
      page.evaluate(prev => {
        const s = window.syntheticSpeechState;
        return !s.speaking && s.cancelCount >= prev + 1;
      }, cancelCountBeforeSecondStop)
    )
    .toBe(true);
  await check(dialog).toBeVisible();
  await check(display).toHaveText('我很痛');

  await backBtn.click();
  await check(dialog).toBeHidden();
  await check(output(page)).toHaveText(['我要喝水']);

  row.s02 = await page.evaluate(() => window.syntheticSpeechState);
}

async function resilience503Degradation({ page, row, outputDir }) {
  await mockedSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });

  const profile = {
    id: 'synthetic-b8-patient',
    familyId: 'synthetic-b8-family',
    relationship: { role: 'patient', defaultMode: 'expression' }
  };
  const intercepted503 = {};
  const recordHit = pathname => {
    intercepted503[pathname] = (intercepted503[pathname] || 0) + 1;
  };

  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(page.url()).origin) return route.fallback();
    if (url.pathname.startsWith('/api/care/')) {
      let json = {
        ...profile,
        cursor: 1,
        permissions: ['read'],
        resources: []
      };
      if (url.pathname === '/api/care/profiles') json = [profile];
      if (url.pathname === '/api/care/context') {
        json = { selectedProfileId: profile.id };
      }
      if (url.pathname.endsWith('/favorites')) json = { items: [] };
      return route.fulfill({ status: 200, json });
    }
    recordHit(url.pathname);
    return route.fulfill({
      status: 503,
      json: {
        error: {
          code: 'COMMUNICATION_RATE_LIMIT_UNAVAILABLE',
          message: 'Communication enhancement limit store is unavailable'
        }
      }
    });
  });

  await openBoard(page);
  await persistAuthenticatedUser(page, 'synthetic-b8-503-token', {
    locale: 'zh-CN'
  });
  await page.evaluate(
    id => {
      localStorage.setItem(
        'care-funding-v1:playwright-private-picture-user:' + id,
        'synthetic-b8-funding'
      );
      localStorage.setItem(
        'tuyujia-receiver-preferences',
        JSON.stringify({
          weakVoiceSafeMode: false,
          imageOcrEnabled: true,
          recognitionLanguage: 'zh-CN'
        })
      );
    },
    profile.id
  );
  await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
  await check(
    page.getByRole('heading', { name: '双向沟通支持' })
  ).toBeVisible();

  // 1. Local text-to-tiles + AI resegment 503 + OCR 503 inside open modal + online pictogram search 503
  await care.receive(page);
  await showInput(page);
  await input(page).fill('你想喝什么？');
  await generate(page).click();
  await check(results(page)).toBeVisible();
  const baselineTokens = await results(page)
    .locator('.CommunicationSupportPanel__token')
    .allTextContents();
  assert(baselineTokens.length >= 2);

  // AI resegment hits 503 -> clean Chinese degradation notice, zero raw Axios English text, local tiles preserved
  const aiResegBtn = button(page, 'AI 优化分词');
  await check(aiResegBtn).toBeEnabled();
  await aiResegBtn.click();
  await check(aiResegBtn).toBeEnabled();
  const resegmentNotice = results(page).locator(
    '.CommunicationSupportPanel__environmentNotice'
  );
  await check(resegmentNotice).toBeVisible();
  await check(resegmentNotice).toContainText('云端服务暂时不可用');
  assert(
    !(await resegmentNotice.textContent()).includes('Request failed'),
    'AI 分词 503 泄露了英文 Axios 状态文本'
  );
  await check(
    results(page).locator('.CommunicationSupportPanel__token')
  ).toHaveText(baselineTokens);

  // Confirm receive fullscreen display so conversationContext has an eligible receive turn for expression AI
  await results(page)
    .getByRole('button', { name: /^(全屏展示|确认并全屏播报|由伙伴辅助展示)$/ })
    .first()
    .click();
  const assist = button(page, '我会辅助解释，继续展示');
  if (await assist.isVisible()) await assist.click();
  const receiverDialog = page.getByRole('dialog', { name: '大字给 TA 看' });
  await check(receiverDialog).toBeVisible();
  await button(receiverDialog, '回退').click();
  await check(receiverDialog).toBeHidden();

  // Image OCR hits 503 -> notice MUST be visible with role="alert" INSIDE the open OCR modal dialog
  await button(care.receiver(page), '图片识字').click();
  const ocrDialog = page
    .getByRole('dialog')
    .filter({ hasText: '从图片提取文字' });
  await check(ocrDialog).toBeVisible();
  await ocrDialog.locator('input[type="file"]').setInputFiles({
    name: 'synthetic-503.png',
    mimeType: 'image/png',
    buffer: PIXEL_PNG
  });
  await button(ocrDialog, '发送并识别').click();
  const ocrAlert = ocrDialog.getByRole('alert');
  await check(ocrAlert).toBeVisible();
  await check(ocrAlert).toContainText('云端服务暂时不可用');
  assert(
    !(await ocrAlert.textContent()).includes('Request failed'),
    'OCR 弹窗 503 泄露了英文 Axios 状态文本'
  );
  await button(ocrDialog, '关闭').click();
  await check(ocrDialog).toBeHidden();
  await check(care.receiver(page)).toBeVisible();
  await check(page.locator('.MuiDialog-container:visible')).toHaveCount(1);

  // Missing token online search hits 503 -> clean Chinese fallback notice
  await input(page).fill('靐');
  await generate(page).click();
  const missingDetails = page
    .locator('details.CommunicationSupportPanel__receiverTools')
    .filter({ hasText: '缺图维护' });
  await missingDetails.locator('summary').click();
  const missingQueue = missingDetails.locator(
    '.CommunicationSupportPanel__missingQueue'
  );
  await button(missingQueue, '在线搜索缺图').click();
  await check(missingQueue).toContainText('在线搜索失败，离线沟通不受影响。');

  // 2. Local tiles-to-sentence + online AI sentence supplement 503 -> local candidates still confirm & speak
  await care.express(page);
  await care.selectCards(page, [['核心词', '我'], ['饮品', '水']]);
  await check(care.selection(page)).toHaveText(['我', '水']);

  const expressionPanel = page.locator('#communication-expression-panel');
  await button(expressionPanel, '确认或修改').click();
  const localImprove = expressionPanel.locator(
    'button[data-patient-action="improve"]'
  );
  await check(localImprove).toHaveAccessibleName('整理成一句话');
  await localImprove.click();
  const localCandidates = expressionPanel.locator(
    'button.CommunicationSupportPanel__candidate'
  );
  const beforeFailure = await localCandidates.allTextContents();
  assert(beforeFailure.length > 0, '本地候选必须先生成');
  const onlineAiBtn = button(expressionPanel, '在线补充说法');
  await check(onlineAiBtn).toBeEnabled();
  await onlineAiBtn.click();
  await check(button(expressionPanel, '核对上次结果')).toBeEnabled();
  await check(localCandidates).toHaveText(beforeFailure);
  await check(expressionPanel).toContainText('云端服务暂时不可用');
  assert(
    !(await expressionPanel.textContent()).includes('Request failed'),
    '表达端 AI 503 泄露了英文 Axios 状态文本'
  );

  // Local candidate generation, selection, 4-button confirmation, and TTS playback work normally after 503
  await button(expressionPanel, '我想喝水。').click();
  await button(expressionPanel, '确认此句').click();
  await expressionPanel.locator('button[data-confirm-source="self"]').click();
  const localRecord = (await readLocalCommunicationState(page)).expressHistory;
  assert.equal(localRecord.length, 1);
  assert.equal(localRecord[0].sentence, '我想喝水。');
  assert.equal(localRecord[0].confirmationEvidence.basis, 'self');
  const speechBefore = await page.evaluate(() => window.syntheticSpeech.length);
  await button(expressionPanel, '全部重播').click();
  await check
    .poll(() => page.evaluate(() => window.syntheticSpeech.length))
    .toBeGreaterThan(speechBefore);
  assert.match(
    await page.evaluate(() => window.syntheticSpeech.at(-1)),
    /^我想喝水。?$/
  );

  // 3. Emergency help works normally under 503
  await button(page, '紧急求助').click();
  const emergencyDialog = page.getByRole('dialog', { name: '紧急求助' });
  await check(emergencyDialog).toBeVisible();
  await emergencyDialog.locator('button[data-emergency-phrase="help"]').click();
  await check(
    emergencyDialog.locator('.CommunicationSupportPanel__emergencyDisplay')
  ).toHaveText('帮帮我');
  await button(emergencyDialog, '停止播报').click();
  await button(emergencyDialog, '返回沟通').click();
  await check(emergencyDialog).toBeHidden();

  await page.screenshot({
    path: path.join(outputDir, 'resilience-503-degradation.png'),
    animations: 'disabled'
  });

  assert(
    (intercepted503['/api/gpt/communication/resegment'] || 0) >= 1,
    '未命中 /api/gpt/communication/resegment 503'
  );
  assert(
    (intercepted503['/api/gpt/communication/ocr'] || 0) >= 1,
    '未命中 /api/gpt/communication/ocr 503'
  );
  assert(
    (intercepted503['/api/pictograms/search'] || 0) >= 1,
    '未命中 /api/pictograms/search 503'
  );
  assert(
    (intercepted503['/api/gpt/communication/sentences'] || 0) >= 1,
    '未命中 /api/gpt/communication/sentences 503'
  );

  row.resilience503 = {
    intercepted503,
    spokenCount: await page.evaluate(() => window.syntheticSpeech.length)
  };
}

async function resilienceOfflineAndTimeoutDegradation({
  page,
  row,
  outputDir
}) {
  await mockedSpeech(page);
  await page.setViewportSize({ width: 390, height: 844 });

  const profile = {
    id: 'synthetic-b8-offline-patient',
    familyId: 'synthetic-b8-offline-family',
    relationship: { role: 'patient', defaultMode: 'expression' }
  };
  let faultMode = 'timedout';
  const faultHits = { timedout: 0, internetdisconnected: 0 };
  const faults = { timedout: [], internetdisconnected: [] };

  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(page.url()).origin) return route.fallback();
    if (faultMode === 'timedout' && url.pathname.startsWith('/api/care/')) {
      let json = {
        ...profile,
        cursor: 1,
        permissions: ['read'],
        resources: []
      };
      if (url.pathname === '/api/care/profiles') json = [profile];
      if (url.pathname === '/api/care/context') {
        json = { selectedProfileId: profile.id };
      }
      if (url.pathname.endsWith('/favorites')) json = { items: [] };
      return route.fulfill({ status: 200, json });
    }
    faults[faultMode].push(url.pathname);
    faultHits[faultMode] += 1;
    return route.abort(faultMode);
  });

  await openBoard(page);
  await persistAuthenticatedUser(page, 'synthetic-b8-offline-token', {
    locale: 'zh-CN'
  });
  await page.evaluate(
    id => {
      localStorage.setItem(
        'care-funding-v1:playwright-private-picture-user:' + id,
        'synthetic-b8-offline-funding'
      );
      localStorage.setItem(
        'tuyujia-receiver-preferences',
        JSON.stringify({
          weakVoiceSafeMode: false,
          imageOcrEnabled: true,
          recognitionLanguage: 'zh-CN'
        })
      );
    },
    profile.id
  );
  await page.goto('/board/root', { waitUntil: 'domcontentloaded' });
  await check(
    page.getByRole('heading', { name: '双向沟通支持' })
  ).toBeVisible();

  // Only this case disconnects the whole browser. Wait for the real build
  // to precache first, outside the fixed 2.5 s text-matching budget.
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, {
    timeout: 90000
  });
  await check(page.locator('.App__offlineStatus')).toHaveAttribute(
    'data-offline-status',
    'ready'
  );

  // Phase A: Weak-network timeout ("timedout") on AI resegment and OCR
  await care.receive(page);
  await showInput(page);
  const localMatchStart = performance.now();
  await input(page).fill('我头疼');
  await generate(page).click();
  await check(results(page)).toBeVisible();
  const localMatchMs = Math.round(performance.now() - localMatchStart);
  assert(
    localMatchMs < 2500,
    `弱网超时环境阻塞了纯本地文字出图 (${localMatchMs} ms)`
  );

  const aiBtn = button(page, 'AI 优化分词');
  await aiBtn.click();
  await check(aiBtn).toBeEnabled();
  await check(results(page)).toContainText(/暂未收到 AI 的确定结果|超时/);

  await button(care.receiver(page), '图片识字').click();
  const ocrDialog = page
    .getByRole('dialog')
    .filter({ hasText: '从图片提取文字' });
  await check(ocrDialog).toBeVisible();
  await ocrDialog.locator('input[type="file"]').setInputFiles({
    name: 'synthetic-timeout.png',
    mimeType: 'image/png',
    buffer: PIXEL_PNG
  });
  await button(ocrDialog, '发送并识别').click();
  await check(ocrDialog.getByRole('alert')).toBeVisible();
  await check(ocrDialog.getByRole('alert')).toContainText(
    /超时|暂时不可用|无法连接/
  );
  await button(ocrDialog, '关闭').click();
  await check(ocrDialog).toBeHidden();
  await check(care.receiver(page)).toBeVisible();
  await check(page.locator('.MuiDialog-container:visible')).toHaveCount(1);

  // Phase B: sever a real app request first. Chromium can fail requests
  // before the route handler once the whole context is offline.
  faultMode = 'internetdisconnected';
  await input(page).fill('靐');
  await generate(page).click();
  const missing = care
    .receiver(page)
    .locator('details')
    .filter({ hasText: '缺图维护' });
  await missing
    .locator('summary')
    .first()
    .click();
  await button(missing, '在线搜索缺图').click();
  await check(missing).toContainText('在线搜索失败，离线沟通不受影响。');
  assert(faults.internetdisconnected.includes('/api/pictograms/search'));
  await missing
    .locator('summary')
    .first()
    .click();
  await page.context().setOffline(true);
  assert.equal(await page.evaluate(() => navigator.onLine), false);

  // Logged-in offline notification modal must be localized in Chinese with valid aria-labelledby (never English "You're Offline")
  const offlineModal = page.getByRole('dialog', { name: '当前已离线' });
  await check(offlineModal).toBeVisible();
  assert(
    !(await offlineModal.textContent()).includes("You're Offline"),
    '离线提示弹窗仍显示未汉化英文标题'
  );
  await button(offlineModal, '知道了').click();
  await check(offlineModal).toBeHidden();
  await check(care.receiver(page)).toBeVisible();
  await check(page.locator('.MuiDialog-container:visible')).toHaveCount(1);

  // The offline notice moved to the active receiver, outside the settings drawer.
  const offlineStatus = care
    .receiver(page)
    .locator('.CommunicationSupportPanel__networkStatus');
  await check(offlineStatus).toBeVisible();
  await check(offlineStatus).toContainText('当前为离线模式');
  await check(offlineStatus).toContainText(
    '图板、按词配图、朗读和本机历史仍可使用'
  );

  assert.equal(
    await page.evaluate(() =>
      fetch('/uncached-batch8-offline-proof').then(() => true, () => false)
    ),
    false
  );

  // Offline Path 1: Local text-to-tiles + fullscreen display
  await input(page).fill('请喝水');
  await generate(page).click();
  await check(results(page)).toBeVisible();
  await check
    .poll(() =>
      results(page)
        .locator('.CommunicationSupportPanel__matchPreview img')
        .evaluateAll(
          imgs =>
            imgs.length > 0 &&
            imgs.every(img => img.complete && img.naturalWidth > 0)
        )
    )
    .toBe(true);
  await results(page)
    .getByRole('button', { name: /^(全屏展示|确认并全屏播报|由伙伴辅助展示)$/ })
    .first()
    .click();
  const assist = button(page, '我会辅助解释，继续展示');
  if (await assist.isVisible()) await assist.click();
  const fullDialog = page.getByRole('dialog', { name: '大字给 TA 看' });
  await check(fullDialog).toBeVisible();
  await button(fullDialog, '回退').click();
  await check(fullDialog).toBeHidden();

  // Offline Path 2: Local tiles-to-sentence + pointing attribution + TTS playback
  await care.express(page);
  await button(page, '照护工具').click();
  await check(page.locator('#communication-caregiver-tools')).toBeVisible();
  if (await care.selection(page).count()) {
    await button(page, '清空已选图卡').click();
    await check(care.selection(page)).toHaveCount(0);
  }
  await care.selectCards(page, [['个人卫生', '洗手']]);
  await check(care.selection(page)).toHaveText(['洗手']);

  const expressionPanel = page.locator('#communication-expression-panel');
  await button(expressionPanel, '确认或修改').click();
  await button(expressionPanel, '确认此句').click();
  await expressionPanel
    .locator('button[data-confirm-source="pointing"]')
    .click();
  const state = await readLocalCommunicationState(page);
  assert.equal(state.expressHistory.length, 1);
  assert.equal(state.expressHistory[0].confirmationEvidence.basis, 'pointing');
  assert.match(state.expressHistory[0].sentence, /^洗手。?$/);

  // The precached recording takes priority over the browser voice. Observe
  // real decoded, non-silent buffers, excluding the one-sample unlock sound.
  const clip = require('../../src/providers/SpeechProvider/staticMandarinEntries.json')[
    '洗手'
  ];
  assert(clip);
  await page.evaluate(file => {
    const probe = (window.offlinePlayback = {
      hits: 0,
      played: 0,
      missing: false
    });
    const match = CacheStorage.prototype.match;
    CacheStorage.prototype.match = async function(key, ...args) {
      if (
        (typeof key === 'string' ? key : key.url) ===
        '/audio/zh-CN/' + file
      ) {
        if (probe.missing) return undefined;
        const response = await match.call(this, key, ...args);
        if (response?.ok) probe.hits += 1;
        return response;
      }
      return match.call(this, key, ...args);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(...args) {
      const result = start.apply(this, args);
      if (
        this.buffer?.duration > 0.1 &&
        this.context.state === 'running' &&
        this.buffer.getChannelData(0).some(value => Math.abs(value) > 0.001)
      ) {
        probe.played += 1;
      }
      return result;
    };
  }, clip);
  await button(expressionPanel, '全部重播').click();
  await check
    .poll(() => page.evaluate(() => window.offlinePlayback.played))
    .toBeGreaterThan(0);
  row.offlinePlayback = await page.evaluate(() => window.offlinePlayback);
  assert(row.offlinePlayback.hits > 0);

  // Simulate just this cache miss as well. No bytes are removed from storage.
  await page.evaluate(() => {
    window.offlinePlayback.missing = true;
  });
  const speechBeforeOfflinePlay = await page.evaluate(
    () => window.syntheticSpeech.length
  );
  await button(expressionPanel, '全部重播').click();
  await check
    .poll(() => page.evaluate(() => window.syntheticSpeech.length))
    .toBeGreaterThan(speechBeforeOfflinePlay);
  assert.match(
    await page.evaluate(() => window.syntheticSpeech.at(-1)),
    /^洗手。?$/
  );

  // Offline Path 3: Emergency help dialog + S02 stop button
  await button(page, '紧急求助').click();
  const emergencyDialog = page.getByRole('dialog', { name: '紧急求助' });
  await check(emergencyDialog).toBeVisible();
  await emergencyDialog.locator('button[data-emergency-phrase="help"]').click();
  await check(
    emergencyDialog.locator('.CommunicationSupportPanel__emergencyDisplay')
  ).toHaveText('帮帮我');
  await button(emergencyDialog, '停止播报').click();
  await check(
    emergencyDialog.locator('.CommunicationSupportPanel__emergencyDisplay')
  ).toHaveText('帮帮我');
  await button(emergencyDialog, '返回沟通').click();
  await check(emergencyDialog).toBeHidden();

  await page.screenshot({
    path: path.join(outputDir, 'resilience-offline-core-paths.png'),
    animations: 'disabled'
  });

  assert(faults.timedout.includes('/api/gpt/communication/resegment'));
  assert(faults.timedout.includes('/api/gpt/communication/ocr'));
  assert(faultHits.timedout >= 2, '未命中弱网超时模拟路由');
  assert(faultHits.internetdisconnected >= 1, '未命中离线断网模拟路由');

  row.resilienceOfflineTimeout = {
    localMatchMs,
    faultHits,
    faults,
    offlineHistoryCount: state.history.length
  };
}

module.exports = [
  {
    id: 'batch8-N33-N36-N39-narrow360',
    options: { viewport: { width: 360, height: 640 }, hasTouch: true },
    test: n33N36N39NarrowAttributionZoomClosedTurn
  },
  {
    id: 'batch8-N32-rejection-guard',
    options: { viewport: { width: 360, height: 640 }, hasTouch: true },
    test: n32RejectionBlocksStaleConfirmAndReproposal
  },
  {
    id: 'batch8-S02-emergency-stop',
    options: { viewport: { width: 360, height: 640 }, hasTouch: true },
    test: s02EmergencyDedicatedStopButton
  },
  {
    id: 'batch8-resilience-503',
    options: { viewport: { width: 390, height: 844 }, hasTouch: true },
    test: resilience503Degradation
  },
  {
    id: 'batch8-resilience-offline-timeout',
    options: {
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      serviceWorkers: 'allow'
    },
    test: resilienceOfflineAndTimeoutDegradation
  }
];
