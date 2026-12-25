import React, { useCallback, useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import {
  STUCK_WORDS_MEDICAL_DISCLAIMER,
  STUCK_WORD_ACTION_LABELS,
  STUCK_WORD_REASONS,
  STUCK_WORD_REASON_LABELS,
  STUCK_WORD_RESOLUTION_ACTIONS,
  clearStuckWords,
  getActiveStuckWordResolutions,
  getStuckWordReasonMap,
  getTopStuckWords,
  loadStuckWordsState,
  revertStuckWordResolution,
  setStuckWordReason,
  setStuckWordsEnabled
} from '../../../common/communicationSupport/stuckWordsTracker';
import {
  pinShortcutEntry,
  saveConfirmedExplanation,
  saveStuckWordPersonalImage
} from '../../../common/communicationSupport/stuckWordResolutions';
import { buildCommunicationTileCatalog } from '../../../common/communicationSupport/symbolMatching';

const STORAGE_WRITE_FAILURE_MESSAGE =
  '本机存储空间已满或受限，本次更改未能保存。';
const UNCONFIRMED_EXPLANATION_MESSAGE =
  '只有本人明确确认过的内容才能保存为已确认解释。';

function formatSourceBreakdown(item) {
  const parts = [];
  if (item.clarifyCount > 0) {
    parts.push(`澄清标卡 ${item.clarifyCount}`);
  }
  if (item.missingPictureCount > 0) {
    parts.push(`缺词补图 ${item.missingPictureCount}`);
  }
  return parts.join(' · ');
}

function findMatchingTile(catalog, word) {
  const needle = String(word || '')
    .trim()
    .toLowerCase();
  if (!needle || !Array.isArray(catalog)) return null;
  return (
    catalog.find(candidate => {
      const display = String(candidate.displayLabel || '')
        .trim()
        .toLowerCase();
      const tileLabel = String((candidate.tile && candidate.tile.label) || '')
        .trim()
        .toLowerCase();
      return display === needle || tileLabel === needle;
    }) || null
  );
}

export default function StuckWordsPanel({
  storage,
  scopeKey,
  identity,
  boards,
  intl,
  personalImagePreferences,
  onPersonalImageSave,
  onPersonalImageRollback,
  confirmedExplanationCandidate,
  now,
  revision,
  onChange
}) {
  const resolveNow = useCallback(
    () => (Number.isFinite(now) ? now : Date.now()),
    [now]
  );

  const [trackerState, setTrackerState] = useState(() =>
    loadStuckWordsState({ storage, scopeKey, identity, now: resolveNow() })
  );
  const [reasonFilter, setReasonFilter] = useState('all');
  const [expandedWord, setExpandedWord] = useState(null);
  const [activeAction, setActiveAction] = useState(null);
  const [tileIdDraft, setTileIdDraft] = useState('');
  const [boardIdDraft, setBoardIdDraft] = useState('');
  const [imageDraft, setImageDraft] = useState('');
  const [explanationDraft, setExplanationDraft] = useState('');
  const [clearResolutionsAlso, setClearResolutionsAlso] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [feedbackIsError, setFeedbackIsError] = useState(false);

  useEffect(
    () => {
      setTrackerState(
        loadStuckWordsState({ storage, scopeKey, identity, now: resolveNow() })
      );
    },
    [storage, scopeKey, identity, revision, resolveNow]
  );

  const catalog = useMemo(
    () =>
      Array.isArray(boards) && boards.length > 0
        ? buildCommunicationTileCatalog(boards, intl)
        : [],
    [boards, intl]
  );

  const topWords = useMemo(
    () =>
      getTopStuckWords(trackerState, {
        limit: 5,
        reason: reasonFilter === 'all' ? undefined : reasonFilter,
        now: resolveNow()
      }),
    [trackerState, reasonFilter, resolveNow]
  );

  const reasonMap = useMemo(
    () => getStuckWordReasonMap(trackerState, { now: resolveNow() }),
    [trackerState, resolveNow]
  );

  const hasEvents = trackerState.events.length > 0;
  const hasResolutions =
    Array.isArray(trackerState.resolutions) &&
    trackerState.resolutions.length > 0;

  function showMessage(text, isError = false) {
    setFeedback(text);
    setFeedbackIsError(Boolean(isError));
  }

  function resetActionForm() {
    setActiveAction(null);
    setTileIdDraft('');
    setBoardIdDraft('');
    setImageDraft('');
    setExplanationDraft('');
  }

  function notifyChange(nextState) {
    if (typeof onChange === 'function') {
      onChange(nextState);
    }
  }

  function handleToggleEnabled() {
    const nextEnabled = !trackerState.enabled;
    const result = setStuckWordsEnabled(nextEnabled, {
      storage,
      scopeKey,
      identity,
      now: resolveNow()
    });
    if (!result.persisted) {
      showMessage(STORAGE_WRITE_FAILURE_MESSAGE, true);
      return;
    }
    const nextState = {
      schemaVersion: result.schemaVersion,
      enabled: result.enabled,
      events: result.events,
      resolutions: result.resolutions
    };
    setTrackerState(nextState);
    showMessage('');
    notifyChange(nextState);
  }

  function handleClearAll() {
    if (!hasEvents && !(clearResolutionsAlso && hasResolutions)) return;
    const result = clearStuckWords({
      storage,
      scopeKey,
      identity,
      now: resolveNow(),
      includeResolutions: clearResolutionsAlso
    });
    if (!result.persisted || !result.cleared) {
      showMessage(STORAGE_WRITE_FAILURE_MESSAGE, true);
      return;
    }
    setTrackerState(result.state);
    setExpandedWord(null);
    resetActionForm();
    showMessage(
      clearResolutionsAlso
        ? '已清空本机卡壳词统计。同时清空了处理记录；已补个人图、已确认解释和快捷入口已保留。'
        : '已清空本机卡壳词统计。已补个人图、已确认解释和快捷入口已保留。'
    );
    notifyChange(result.state);
  }

  function handleToggleWordPanel(word) {
    if (expandedWord === word) {
      setExpandedWord(null);
      resetActionForm();
      return;
    }
    setExpandedWord(word);
    resetActionForm();
  }

  function handleSelectReason(word, reason) {
    const result = setStuckWordReason({
      word,
      reason,
      storage,
      scopeKey,
      identity,
      now: resolveNow()
    });
    if (!result.persisted) {
      showMessage(STORAGE_WRITE_FAILURE_MESSAGE, true);
      return;
    }
    setTrackerState(result.state);
    showMessage(`已标记「${word}」的原因：${STUCK_WORD_REASON_LABELS[reason]}。`);
    notifyChange(result.state);
  }

  function handleOpenAction(word, action) {
    const matched = findMatchingTile(catalog, word);
    setActiveAction(action);
    setTileIdDraft(
      (matched && matched.tile && matched.tile.id) ||
        (action === 'save_confirmed_explanation' &&
          confirmedExplanationCandidate &&
          confirmedExplanationCandidate.tileId) ||
        `word:${word}`
    );
    setBoardIdDraft(
      (matched && matched.boardId) ||
        (action === 'save_confirmed_explanation' &&
          confirmedExplanationCandidate &&
          confirmedExplanationCandidate.boardId) ||
        ''
    );
    setImageDraft('');
    setExplanationDraft(
      action === 'save_confirmed_explanation' &&
        confirmedExplanationCandidate &&
        typeof confirmedExplanationCandidate.text === 'string'
        ? confirmedExplanationCandidate.text
        : ''
    );
    showMessage('');
  }

  function handleCancelAction() {
    resetActionForm();
    showMessage('已取消本次操作，未保存任何更改。');
  }

  function handleSavePersonalImage(word, mode) {
    const currentReason = reasonMap.get(word) || null;
    const result = saveStuckWordPersonalImage({
      mode,
      word,
      reason: currentReason,
      tileId: tileIdDraft || `word:${word}`,
      boardId: boardIdDraft,
      labelSnapshot: word,
      image: imageDraft,
      identity,
      preferences: personalImagePreferences,
      onSavePreference:
        typeof onPersonalImageSave === 'function' ? onPersonalImageSave : undefined,
      onRollbackPreference:
        typeof onPersonalImageRollback === 'function'
          ? onPersonalImageRollback
          : undefined,
      storage,
      scopeKey,
      now: resolveNow()
    });
    if (!result.persisted) {
      if (result.reason === 'storage_error') {
        showMessage(
          result.imageSaved
            ? '本机图片已保存，但处理记录未能写入（存储空间已满或受限）。'
            : STORAGE_WRITE_FAILURE_MESSAGE,
          true
        );
      } else if (result.reason === 'missing_identity') {
        showMessage('请先选定个人档案后再保存个人图片。', true);
      } else if (result.reason === 'invalid_image') {
        showMessage(
          '仅支持本机图片（data:image/png|jpeg|gif|webp;base64,...）或站内静态图片路径，不允许外部链接或脚本地址。',
          true
        );
      } else {
        showMessage('请先填入有效的本机图片内容再保存。', true);
      }
      return;
    }
    setTrackerState(result.state);
    resetActionForm();
    showMessage(`已为「${word}」${STUCK_WORD_ACTION_LABELS[mode]}。`);
    notifyChange(result.state);
  }

  function handleSaveExplanation(word) {
    const currentReason = reasonMap.get(word) || null;
    const status =
      confirmedExplanationCandidate &&
      confirmedExplanationCandidate.confirmationStatus;
    const result = saveConfirmedExplanation({
      word,
      reason: currentReason,
      explanation: explanationDraft,
      confirmationStatus: status,
      tileId: tileIdDraft,
      boardId: boardIdDraft,
      storage,
      scopeKey,
      identity,
      now: resolveNow()
    });
    if (!result.persisted) {
      if (result.reason === 'unconfirmed_explanation') {
        showMessage(UNCONFIRMED_EXPLANATION_MESSAGE, true);
      } else if (result.reason === 'storage_error') {
        showMessage(
          result.rolledBack === false
            ? '解释已保存，但处理记录未能写入（存储空间已满或受限）。'
            : STORAGE_WRITE_FAILURE_MESSAGE,
          true
        );
      } else {
        showMessage('请填写简短清晰的解释（120字以内）。', true);
      }
      return;
    }
    setTrackerState(result.state);
    resetActionForm();
    showMessage(`已为「${word}」保存本人确认过的解释。`);
    notifyChange(result.state);
  }

  function handlePinShortcut(word) {
    const currentReason = reasonMap.get(word) || null;
    const result = pinShortcutEntry({
      word,
      reason: currentReason,
      tileId: tileIdDraft || `word:${word}`,
      boardId: boardIdDraft,
      label: word,
      storage,
      scopeKey,
      identity,
      now: resolveNow()
    });
    if (!result.persisted) {
      if (result.reason === 'storage_error') {
        showMessage(
          result.rolledBack === false
            ? '快捷入口已添加，但处理记录未能写入（存储空间已满或受限）。'
            : STORAGE_WRITE_FAILURE_MESSAGE,
          true
        );
      } else {
        showMessage('无法添加快捷入口，请检查目标卡片。', true);
      }
      return;
    }
    setTrackerState(result.state);
    resetActionForm();
    showMessage(
      result.duplicate
        ? `「${word}」已在快捷入口中，未重复添加且未挪动原图板。`
        : `已将「${word}」加入独立快捷入口，未挪动原图板。`
    );
    notifyChange(result.state);
  }

  function handleRevertResolution(resolution) {
    const result = revertStuckWordResolution({
      word: resolution.word,
      action: resolution.action,
      refId: resolution.refId,
      storage,
      scopeKey,
      identity,
      now: resolveNow()
    });
    if (!result.persisted) {
      showMessage(STORAGE_WRITE_FAILURE_MESSAGE, true);
      return;
    }
    setTrackerState(result.state);
    showMessage(
      `已撤销「${resolution.word}」的处理记录（${
        STUCK_WORD_ACTION_LABELS[resolution.action]
      }）。`
    );
    notifyChange(result.state);
  }

  return (
    <section
      className="CommunicationSupportPanel__stuckWordsCard"
      aria-labelledby="caregiver-stuck-words-heading"
    >
      <div className="CommunicationSupportPanel__stuckWordsHeader">
        <span className="CommunicationSupportPanel__stuckWordsBadge">
          本机小统计
        </span>
        <h3
          id="caregiver-stuck-words-heading"
          className="CommunicationSupportPanel__stuckWordsTitle"
        >
          本周最常卡壳词（仅本机最近 7 天）
        </h3>
        <p className="CommunicationSupportPanel__stuckWordsDesc">
          说明：仅记录「一起澄清」标卡词和「缺词补图」词，不记原句、不上云。
        </p>
        <p className="CommunicationSupportPanel__stuckWordsDisclaimer">
          {STUCK_WORDS_MEDICAL_DISCLAIMER}
        </p>
      </div>

      <div className="CommunicationSupportPanel__stuckWordsControls">
        <button
          type="button"
          role="switch"
          aria-checked={trackerState.enabled}
          className={`CommunicationSupportPanel__stuckWordsToggle${
            trackerState.enabled ? ' is-enabled' : ''
          }`}
          onClick={handleToggleEnabled}
        >
          {trackerState.enabled
            ? '记录本周卡壳词：已开启（点此一键关闭）'
            : '记录本周卡壳词：已关闭（点此重新开启）'}
        </button>

        <button
          type="button"
          className="CommunicationSupportPanel__stuckWordsClearBtn"
          disabled={!hasEvents && !(clearResolutionsAlso && hasResolutions)}
          onClick={handleClearAll}
        >
          一键清空统计
        </button>

        <label className="CommunicationSupportPanel__stuckWordsClearOption">
          <input
            type="checkbox"
            checked={clearResolutionsAlso}
            onChange={e => setClearResolutionsAlso(Boolean(e.target.checked))}
          />
          <span>同时清空处理记录（不删已补个人图和快捷入口）</span>
        </label>
      </div>

      {!trackerState.enabled && (
        <div
          className="CommunicationSupportPanel__stuckWordsPausedNotice"
          role="status"
        >
          已关闭本机统计，新的标卡和缺词不会被记录
        </div>
      )}

      {feedback && (
        <div
          className={`CommunicationSupportPanel__stuckWordsFeedback${
            feedbackIsError ? ' is-error' : ''
          }`}
          role="status"
          aria-live="polite"
        >
          {feedback}
        </div>
      )}

      <div
        className="CommunicationSupportPanel__stuckWordsFilterBar"
        role="group"
        aria-label="按卡壳原因筛选"
      >
        <button
          type="button"
          aria-pressed={reasonFilter === 'all'}
          className={`CommunicationSupportPanel__stuckWordsFilterChip${
            reasonFilter === 'all' ? ' is-active' : ''
          }`}
          onClick={() => setReasonFilter('all')}
        >
          全部
        </button>
        {STUCK_WORD_REASONS.map(reasonKey => (
          <button
            key={reasonKey}
            type="button"
            aria-pressed={reasonFilter === reasonKey}
            className={`CommunicationSupportPanel__stuckWordsFilterChip${
              reasonFilter === reasonKey ? ' is-active' : ''
            }`}
            onClick={() => setReasonFilter(reasonKey)}
          >
            {STUCK_WORD_REASON_LABELS[reasonKey]}
          </button>
        ))}
      </div>

      {topWords.length > 0 ? (
        <ol
          className="CommunicationSupportPanel__stuckWordsList"
          aria-label="最近7天最常卡壳词前5名"
        >
          {topWords.map((item, index) => {
            const breakdown = formatSourceBreakdown(item);
            const currentReason = reasonMap.get(item.word) || null;
            const activeResolutions = getActiveStuckWordResolutions(
              trackerState,
              { word: item.word }
            );
            const isExpanded = expandedWord === item.word;
            const isExplanationConfirmed =
              confirmedExplanationCandidate &&
              confirmedExplanationCandidate.confirmationStatus ===
                'explicitly_confirmed';

            return (
              <li
                key={item.word}
                className="CommunicationSupportPanel__stuckWordsItem"
              >
                <div className="CommunicationSupportPanel__stuckWordsRowTop">
                  <span className="CommunicationSupportPanel__stuckWordsRankWord">
                    <span className="CommunicationSupportPanel__stuckWordsRank">
                      {index + 1}.
                    </span>
                    <strong className="CommunicationSupportPanel__stuckWordsWord">
                      {item.word}
                    </strong>
                    {currentReason ? (
                      <span className="CommunicationSupportPanel__stuckWordsReasonBadge">
                        {STUCK_WORD_REASON_LABELS[currentReason]}
                      </span>
                    ) : null}
                  </span>
                  <span className="CommunicationSupportPanel__stuckWordsStats">
                    <span className="CommunicationSupportPanel__stuckWordsCount">
                      共 {item.count} 次
                    </span>
                    {breakdown ? (
                      <span className="CommunicationSupportPanel__stuckWordsBreakdown">
                        （{breakdown}）
                      </span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    className="CommunicationSupportPanel__stuckWordsManageBtn"
                    onClick={() => handleToggleWordPanel(item.word)}
                  >
                    {isExpanded ? '收起处理' : '处理这个词'}
                  </button>
                </div>

                {activeResolutions.length > 0 && (
                  <div className="CommunicationSupportPanel__stuckWordsResolutionTags">
                    {activeResolutions.map(res => (
                      <span
                        key={`${res.action}-${res.refId}`}
                        className="CommunicationSupportPanel__stuckWordsResolutionTag"
                      >
                        已{STUCK_WORD_ACTION_LABELS[res.action]}
                        {isExpanded && (
                          <button
                            type="button"
                            className="CommunicationSupportPanel__stuckWordsRevertBtn"
                            onClick={() => handleRevertResolution(res)}
                          >
                            撤销
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}

                {isExpanded && (
                  <div className="CommunicationSupportPanel__stuckWordsDrawer">
                    <div className="CommunicationSupportPanel__stuckWordsSection">
                      <span className="CommunicationSupportPanel__stuckWordsSectionLabel">
                        标一下原因（人工判断，不作医学诊断）：
                      </span>
                      <div className="CommunicationSupportPanel__stuckWordsBtnRow">
                        {STUCK_WORD_REASONS.map(reasonKey => (
                          <button
                            key={reasonKey}
                            type="button"
                            aria-pressed={currentReason === reasonKey}
                            className={`CommunicationSupportPanel__stuckWordsReasonBtn${
                              currentReason === reasonKey ? ' is-selected' : ''
                            }`}
                            onClick={() =>
                              handleSelectReason(item.word, reasonKey)
                            }
                          >
                            {STUCK_WORD_REASON_LABELS[reasonKey]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="CommunicationSupportPanel__stuckWordsSection">
                      <span className="CommunicationSupportPanel__stuckWordsSectionLabel">
                        选一项处理动作（不会自动挪动熟悉图卡）：
                      </span>
                      <div className="CommunicationSupportPanel__stuckWordsBtnRow">
                        {STUCK_WORD_RESOLUTION_ACTIONS.map(actionKey => (
                          <button
                            key={actionKey}
                            type="button"
                            aria-pressed={activeAction === actionKey}
                            className={`CommunicationSupportPanel__stuckWordsActionBtn${
                              activeAction === actionKey ? ' is-selected' : ''
                            }`}
                            onClick={() =>
                              handleOpenAction(item.word, actionKey)
                            }
                          >
                            {STUCK_WORD_ACTION_LABELS[actionKey]}
                          </button>
                        ))}
                      </div>
                    </div>

                    {(activeAction === 'add_personal_photo' ||
                      activeAction === 'replace_primary_image') && (
                      <div className="CommunicationSupportPanel__stuckWordsForm">
                        <p className="CommunicationSupportPanel__stuckWordsFormHint">
                          {activeAction === 'add_personal_photo'
                            ? '仅保存在本机个人档案下，不上传云端。'
                            : '仅替换本档案下的个人主图，保留原图卡位置。'}
                        </p>
                        <label className="CommunicationSupportPanel__stuckWordsFieldLabel">
                          本机图片地址或 Data URL
                          <input
                            type="text"
                            className="CommunicationSupportPanel__stuckWordsInput"
                            value={imageDraft}
                            onChange={e => setImageDraft(e.target.value)}
                            placeholder="例如：data:image/png;base64,..."
                          />
                        </label>
                        <div className="CommunicationSupportPanel__stuckWordsFormActions">
                          <button
                            type="button"
                            className="CommunicationSupportPanel__stuckWordsSaveBtn"
                            onClick={() =>
                              handleSavePersonalImage(item.word, activeAction)
                            }
                          >
                            保存
                          </button>
                          <button
                            type="button"
                            className="CommunicationSupportPanel__stuckWordsCancelBtn"
                            onClick={handleCancelAction}
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    )}

                    {activeAction === 'save_confirmed_explanation' && (
                      <div className="CommunicationSupportPanel__stuckWordsForm">
                        <p className="CommunicationSupportPanel__stuckWordsFormHint">
                          {isExplanationConfirmed
                            ? '当前内容已获本人明确确认，可以保存。'
                            : UNCONFIRMED_EXPLANATION_MESSAGE}
                        </p>
                        <label className="CommunicationSupportPanel__stuckWordsFieldLabel">
                          简短解释（120字以内）
                          <input
                            type="text"
                            className="CommunicationSupportPanel__stuckWordsInput"
                            value={explanationDraft}
                            onChange={e => setExplanationDraft(e.target.value)}
                            placeholder="请输入本人确认过的简短解释"
                          />
                        </label>
                        <div className="CommunicationSupportPanel__stuckWordsFormActions">
                          <button
                            type="button"
                            className="CommunicationSupportPanel__stuckWordsSaveBtn"
                            onClick={() => handleSaveExplanation(item.word)}
                          >
                            保存解释
                          </button>
                          <button
                            type="button"
                            className="CommunicationSupportPanel__stuckWordsCancelBtn"
                            onClick={handleCancelAction}
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    )}

                    {activeAction === 'pin_shortcut_entry' && (
                      <div className="CommunicationSupportPanel__stuckWordsForm">
                        <p className="CommunicationSupportPanel__stuckWordsFormHint">
                          仅加入独立「常用快捷」列表，不挪动原图板熟悉图卡。
                        </p>
                        <div className="CommunicationSupportPanel__stuckWordsFormActions">
                          <button
                            type="button"
                            className="CommunicationSupportPanel__stuckWordsSaveBtn"
                            onClick={() => handlePinShortcut(item.word)}
                          >
                            保存快捷入口
                          </button>
                          <button
                            type="button"
                            className="CommunicationSupportPanel__stuckWordsCancelBtn"
                            onClick={handleCancelAction}
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="CommunicationSupportPanel__stuckWordsEmpty">
          {reasonFilter === 'all'
            ? '最近 7 天还没有卡壳词记录；使用「一起澄清」标卡或「缺词补图」后会自动汇总前 5 个词。'
            : `最近 7 天暂无标记为「${STUCK_WORD_REASON_LABELS[reasonFilter]}」的卡壳词。`}
        </p>
      )}
    </section>
  );
}

StuckWordsPanel.propTypes = {
  storage: PropTypes.object,
  scopeKey: PropTypes.string,
  identity: PropTypes.shape({
    patientId: PropTypes.string,
    workspaceId: PropTypes.string
  }),
  boards: PropTypes.arrayOf(PropTypes.object),
  intl: PropTypes.object,
  personalImagePreferences: PropTypes.arrayOf(PropTypes.object),
  onPersonalImageSave: PropTypes.func,
  onPersonalImageRollback: PropTypes.func,
  confirmedExplanationCandidate: PropTypes.shape({
    text: PropTypes.string,
    confirmationStatus: PropTypes.string,
    tileId: PropTypes.string,
    boardId: PropTypes.string
  }),
  now: PropTypes.number,
  revision: PropTypes.number,
  onChange: PropTypes.func
};

StuckWordsPanel.defaultProps = {
  storage: undefined,
  scopeKey: undefined,
  identity: undefined,
  boards: [],
  intl: null,
  personalImagePreferences: [],
  onPersonalImageSave: null,
  onPersonalImageRollback: null,
  confirmedExplanationCandidate: null,
  now: undefined,
  revision: 0,
  onChange: null
};
