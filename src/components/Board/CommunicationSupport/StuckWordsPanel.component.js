import React, { useCallback, useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import {
  clearStuckWords,
  getTopStuckWords,
  loadStuckWordsState,
  setStuckWordsEnabled
} from '../../../common/communicationSupport/stuckWordsTracker';

const STORAGE_WRITE_FAILURE_MESSAGE =
  '本机存储空间已满或受限，本次更改未能保存。';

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

export default function StuckWordsPanel({
  storage,
  scopeKey,
  now,
  revision,
  onChange
}) {
  const resolveNow = useCallback(
    () => (Number.isFinite(now) ? now : Date.now()),
    [now]
  );

  const [trackerState, setTrackerState] = useState(() =>
    loadStuckWordsState({ storage, scopeKey, now: resolveNow() })
  );
  const [feedback, setFeedback] = useState('');

  useEffect(
    () => {
      setTrackerState(
        loadStuckWordsState({ storage, scopeKey, now: resolveNow() })
      );
    },
    [storage, scopeKey, revision, resolveNow]
  );

  const topWords = useMemo(
    () =>
      getTopStuckWords(trackerState, {
        limit: 5,
        now: resolveNow()
      }),
    [trackerState, resolveNow]
  );

  const hasEvents = trackerState.events.length > 0;

  function handleToggleEnabled() {
    const nextEnabled = !trackerState.enabled;
    const result = setStuckWordsEnabled(nextEnabled, {
      storage,
      scopeKey,
      now: resolveNow()
    });
    if (!result.persisted) {
      setFeedback(STORAGE_WRITE_FAILURE_MESSAGE);
      return;
    }
    const nextState = {
      schemaVersion: result.schemaVersion,
      enabled: result.enabled,
      events: result.events
    };
    setTrackerState(nextState);
    setFeedback('');
    if (typeof onChange === 'function') {
      onChange(nextState);
    }
  }

  function handleClearAll() {
    if (!hasEvents) return;
    const result = clearStuckWords({
      storage,
      scopeKey,
      now: resolveNow()
    });
    if (!result.persisted || !result.cleared) {
      setFeedback(STORAGE_WRITE_FAILURE_MESSAGE);
      return;
    }
    setTrackerState(result.state);
    setFeedback('已清空本机卡壳词统计。');
    if (typeof onChange === 'function') {
      onChange(result.state);
    }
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
          disabled={!hasEvents}
          onClick={handleClearAll}
        >
          一键清空统计
        </button>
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
          className="CommunicationSupportPanel__stuckWordsFeedback"
          role="status"
          aria-live="polite"
        >
          {feedback}
        </div>
      )}

      {topWords.length > 0 ? (
        <ol
          className="CommunicationSupportPanel__stuckWordsList"
          aria-label="最近7天最常卡壳词前5名"
        >
          {topWords.map((item, index) => {
            const breakdown = formatSourceBreakdown(item);
            return (
              <li
                key={item.word}
                className="CommunicationSupportPanel__stuckWordsItem"
              >
                <span className="CommunicationSupportPanel__stuckWordsRankWord">
                  <span className="CommunicationSupportPanel__stuckWordsRank">
                    {index + 1}.
                  </span>
                  <strong className="CommunicationSupportPanel__stuckWordsWord">
                    {item.word}
                  </strong>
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
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="CommunicationSupportPanel__stuckWordsEmpty">
          最近 7
          天还没有卡壳词记录；使用「一起澄清」标卡或「缺词补图」后会自动汇总前 5
          个词。
        </p>
      )}
    </section>
  );
}

StuckWordsPanel.propTypes = {
  storage: PropTypes.object,
  scopeKey: PropTypes.string,
  now: PropTypes.number,
  revision: PropTypes.number,
  onChange: PropTypes.func
};

StuckWordsPanel.defaultProps = {
  storage: undefined,
  scopeKey: undefined,
  now: undefined,
  revision: 0,
  onChange: null
};
