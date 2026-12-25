import React from 'react';
import PropTypes from 'prop-types';
import {
  CALENDAR_PERIODS,
  CALENDAR_RELATIVE_DAYS,
  EXPLANATION_MODES,
  EXPLANATION_MODE_IDS,
  getFocusedModeCandidate
} from '../../../common/communicationSupport/clarificationModes';
import ClauseBoardRenderer from './ClauseBoardRenderer.component';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import PatientVisualIcon from './PatientVisualIcons';

function NeutralRelationAvatar({ kind }) {
  return (
    <svg
      className="ExplanationModeSwitcher__relAvatar"
      width="36"
      height="36"
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="24"
        cy="17"
        r="8.5"
        fill={kind === 'other' ? '#f1f5f9' : '#e6f2ef'}
        stroke="#1e293b"
        strokeWidth="2.2"
      />
      {kind === 'caregiver' && (
        <path
          d="M24 13v8M20 17h8"
          stroke="#146152"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      )}
      <path
        d="M11 40c0-7.5 5.6-12 13-12s13 4.5 13 12"
        fill={
          kind === 'daughter'
            ? '#e3f2ee'
            : kind === 'son'
            ? '#edf4fb'
            : kind === 'spouse'
            ? '#fef3c7'
            : '#f1f5f9'
        }
        stroke="#1e293b"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

NeutralRelationAvatar.propTypes = {
  kind: PropTypes.string
};

NeutralRelationAvatar.defaultProps = {
  kind: 'person'
};

function ModeTabIcon({ modeId }) {
  switch (modeId) {
    case EXPLANATION_MODE_IDS.sequenceStrip:
      return <PatientVisualIcon kind="structure" size={18} />;
    case EXPLANATION_MODE_IDS.calendarPicker:
      return <PatientVisualIcon kind="gridAll" size={18} />;
    case EXPLANATION_MODE_IDS.personalPhoto:
      return <PatientVisualIcon kind="singleZoom" size={18} />;
    case EXPLANATION_MODE_IDS.relationCard:
      return <PatientVisualIcon kind="clarify" size={18} />;
    case EXPLANATION_MODE_IDS.objectDemoCue:
    default:
      return <PatientVisualIcon kind="gesturePoint" size={18} />;
  }
}

ModeTabIcon.propTypes = {
  modeId: PropTypes.string.isRequired
};

export default function ExplanationModeSwitcher({
  session,
  disabled,
  onSwitchMode,
  onFocusCandidate,
  onSelectCalendarPart,
  onChangeStuckIndex,
  onStillUnclear
}) {
  if (!session) return null;

  const focusedCandidate = getFocusedModeCandidate(session);
  const focusedId = focusedCandidate ? focusedCandidate.id : null;
  const guessSet = new Set(session.partnerGuesses || []);

  return (
    <div
      className="ExplanationModeSwitcher"
      data-testid="explanation-mode-switcher"
      data-active-mode={session.mode}
    >
      <div className="ExplanationModeSwitcher__head">
        <span className="ExplanationModeSwitcher__title">
          <PatientVisualIcon kind="swap" size={17} />
          <span>
            没明白时换一种解释
            {session.stuckLabel ? ` · 只换「${session.stuckLabel}」` : ''}
          </span>
        </span>
        <span className="ExplanationModeSwitcher__meta">
          保留原话与已懂部分
        </span>
      </div>

      {/* 5 One-Tap Explanation Mode Buttons (all >= 48px) */}
      <div
        className="ExplanationModeSwitcher__tabs"
        role="group"
        aria-label="五种解释方式切换"
      >
        {EXPLANATION_MODES.map(mode => {
          const active = session.mode === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              className={`ExplanationModeSwitcher__tabBtn${
                active ? ' is-active' : ''
              }`}
              data-mode-id={mode.id}
              aria-pressed={active}
              onClick={() => onSwitchMode(mode.id)}
            >
              <ModeTabIcon modeId={mode.id} />
              <span>{mode.label}</span>
            </button>
          );
        })}
      </div>

      {/* Mode 1: sequence_strip (分段图序) */}
      {session.mode === EXPLANATION_MODE_IDS.sequenceStrip && (
        <div
          className="ExplanationModeSwitcher__panel"
          data-testid="explanation-panel-sequence_strip"
        >
          <p className="ExplanationModeSwitcher__helper">
            按顺序拆成短块，已明白的部分保持不动，只核对标「？」的卡点：
          </p>
          <div
            className="ExplanationModeSwitcher__seqGrid"
            role="list"
            aria-label="分段图序卡片"
          >
            {session.segments.map(seg => {
              const canSwitchSlot = !seg.isStuck && !seg.isNegation;
              return (
                <div
                  key={seg.id}
                  role="listitem"
                  className={`ExplanationModeSwitcher__seqCard${
                    seg.isStuck ? ' is-stuck' : ''
                  }${seg.isNegation ? ' is-negation' : ''}${
                    seg.isUnderstood && !seg.isNegation ? ' is-understood' : ''
                  }`}
                >
                  <div className="ExplanationModeSwitcher__seqTop">
                    <span className="ExplanationModeSwitcher__seqRole">
                      {seg.roleTitle}
                    </span>
                    <span
                      className={`ExplanationModeSwitcher__seqBadge${
                        seg.isStuck
                          ? ' is-warn'
                          : seg.isNegation
                          ? ' is-neg'
                          : ' is-ok'
                      }`}
                    >
                      {seg.badge}
                    </span>
                  </div>
                  <strong className="ExplanationModeSwitcher__seqText">
                    {seg.text}
                  </strong>
                  {canSwitchSlot && typeof onChangeStuckIndex === 'function' && (
                    <button
                      type="button"
                      className="ExplanationModeSwitcher__seqSwitchBtn"
                      onClick={() =>
                        onChangeStuckIndex(seg.primarySourceIndex, 'mark_stuck')
                      }
                    >
                      改标这段没明白
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {session.clauseIr && (
            <ClauseBoardRenderer
              clauseIr={session.clauseIr}
              items={session.effectiveItems}
              compact
            />
          )}

          {session.candidates.map(cand => {
            const isFocused = focusedId === cand.id;
            return (
              <button
                key={cand.id}
                type="button"
                data-testid="mode-candidate-sequence"
                className={`ExplanationModeSwitcher__candidateBtn${
                  isFocused ? ' is-focused' : ''
                }`}
                aria-pressed={isFocused}
                disabled={disabled}
                onClick={() => onFocusCandidate(cand.id)}
              >
                <PatientVisualIcon
                  kind={isFocused ? 'yes' : 'gesturePoint'}
                  size={20}
                />
                <span>{cand.displayTitle}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Mode 2: calendar_picker (日历指认) */}
      {session.mode === EXPLANATION_MODE_IDS.calendarPicker && (
        <div
          className="ExplanationModeSwitcher__panel"
          data-testid="explanation-panel-calendar_picker"
        >
          <p className="ExplanationModeSwitcher__helper">
            请本人指认哪一天、哪个时段（不会默认选中「今天」）：
          </p>
          <div
            className="ExplanationModeSwitcher__calDays"
            role="group"
            aria-label="相对日期指认"
          >
            {CALENDAR_RELATIVE_DAYS.map(dayObj => {
              const isSelectedDay = session.selectedDay === dayObj.value;
              const isPartnerDayGuess =
                !isSelectedDay &&
                Array.from(guessSet).some(term => term.includes(dayObj.value));
              return (
                <button
                  key={dayObj.value}
                  type="button"
                  data-cal-day={dayObj.value}
                  className={`ExplanationModeSwitcher__calBtn${
                    isSelectedDay ? ' is-focused' : ''
                  }${isPartnerDayGuess ? ' is-partner-guess' : ''}`}
                  aria-pressed={isSelectedDay}
                  disabled={disabled}
                  onClick={() => onSelectCalendarPart({ day: dayObj.value })}
                >
                  <strong>{dayObj.value}</strong>
                  <small>
                    {isPartnerDayGuess ? '伙伴猜 · 非确认' : dayObj.subLabel}
                  </small>
                </button>
              );
            })}
          </div>
          <div
            className="ExplanationModeSwitcher__calPeriods"
            role="group"
            aria-label="时段指认"
          >
            {CALENDAR_PERIODS.map(period => {
              const isSelectedPeriod = session.selectedPeriod === period;
              return (
                <button
                  key={period}
                  type="button"
                  data-cal-period={period}
                  className={`ExplanationModeSwitcher__calBtn${
                    isSelectedPeriod ? ' is-focused' : ''
                  }`}
                  aria-pressed={isSelectedPeriod}
                  disabled={disabled}
                  onClick={() =>
                    onSelectCalendarPart({
                      period: isSelectedPeriod ? '' : period
                    })
                  }
                >
                  <strong>{period}</strong>
                  <small>时段</small>
                </button>
              );
            })}
          </div>
          {session.temporalComparison && (
            <div
              className={`ExplanationModeSwitcher__compareBox${
                session.temporalComparison.isTodayVsTomorrowWarning
                  ? ' is-warning'
                  : ''
              }`}
              role="status"
            >
              <PatientVisualIcon
                kind={
                  session.temporalComparison.isTodayVsTomorrowWarning
                    ? 'warn'
                    : 'info'
                }
                size={18}
              />
              <span>{session.temporalComparison.hint}</span>
            </div>
          )}
        </div>
      )}

      {/* Mode 3: personal_photo (熟悉私图) */}
      {session.mode === EXPLANATION_MODE_IDS.personalPhoto && (
        <div
          className="ExplanationModeSwitcher__panel"
          data-testid="explanation-panel-personal_photo"
        >
          {session.personalPhotos.length === 0 ? (
            <div
              className="ExplanationModeSwitcher__emptyPhoto"
              role="status"
              data-testid="personal-photo-fallback"
            >
              <PatientVisualIcon kind="info" size={24} />
              <div className="ExplanationModeSwitcher__emptyPhotoBody">
                <strong>{session.personalPhotoFallback}</strong>
                <p>
                  当前档案没有绑定对应的本机熟悉照片，绝不跨档案取图或用网络图冒充。
                </p>
                <div className="ExplanationModeSwitcher__fallbackActs">
                  <button
                    type="button"
                    className="ExplanationModeSwitcher__fallbackBtn"
                    onClick={() =>
                      onSwitchMode(EXPLANATION_MODE_IDS.sequenceStrip)
                    }
                  >
                    改用分段图序
                  </button>
                  <button
                    type="button"
                    className="ExplanationModeSwitcher__fallbackBtn"
                    onClick={() =>
                      onSwitchMode(EXPLANATION_MODE_IDS.relationCard)
                    }
                  >
                    改用人物关系
                  </button>
                  <button
                    type="button"
                    className="ExplanationModeSwitcher__fallbackBtn"
                    onClick={() =>
                      onSwitchMode(EXPLANATION_MODE_IDS.calendarPicker)
                    }
                  >
                    改用日历指认
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="ExplanationModeSwitcher__photoGrid"
              role="group"
              aria-label="本机熟悉照片候选"
            >
              {session.candidates.map(cand => {
                const isFocused = focusedId === cand.id;
                return (
                  <button
                    key={cand.id}
                    type="button"
                    data-testid={`personal-photo-option-${cand.label}`}
                    className={`ExplanationModeSwitcher__photoCard${
                      isFocused ? ' is-focused' : ''
                    }`}
                    aria-pressed={isFocused}
                    disabled={disabled}
                    onClick={() => onFocusCandidate(cand.id)}
                  >
                    <LocalSnapshotImage
                      src={cand.image}
                      allowPackaged
                      className="ExplanationModeSwitcher__photoImg"
                      fallback={<PatientVisualIcon kind="textCard" size={40} />}
                    />
                    <strong>{cand.label}</strong>
                    <small>本机熟悉照片 · 点选后再确认</small>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Mode 4: relation_card (人物关系) */}
      {session.mode === EXPLANATION_MODE_IDS.relationCard && (
        <div
          className="ExplanationModeSwitcher__panel"
          data-testid="explanation-panel-relation_card"
        >
          <p className="ExplanationModeSwitcher__helper">
            请本人指认是谁（中性头像示意，不用陌生人网图冒充真人）：
          </p>
          {session.hasAmbiguousKinship && (
            <div className="ExplanationModeSwitcher__compareBox" role="status">
              <PatientVisualIcon kind="info" size={18} />
              <span>
                检测到本档案有多位家人记录，已并列展示，不会自动绑定单人；若都不对可选「其他」或点「不对」。
              </span>
            </div>
          )}
          <div
            className="ExplanationModeSwitcher__relGrid"
            role="group"
            aria-label="人物关系对比候选"
          >
            {session.candidates.map(cand => {
              const isFocused = focusedId === cand.id;
              const isPartnerGuess =
                !isFocused && (cand.isPartnerGuess || guessSet.has(cand.label));
              return (
                <button
                  key={cand.id}
                  type="button"
                  data-rel-option={cand.label}
                  className={`ExplanationModeSwitcher__relCard${
                    isFocused ? ' is-focused' : ''
                  }${isPartnerGuess ? ' is-partner-guess' : ''}`}
                  aria-pressed={isFocused}
                  disabled={disabled}
                  onClick={() => onFocusCandidate(cand.id)}
                >
                  <NeutralRelationAvatar kind={cand.avatarKind} />
                  <strong>{cand.label}</strong>
                  <small>
                    {isPartnerGuess
                      ? '伙伴猜 · 待核对'
                      : cand.isOriginalMention
                      ? '原话提到'
                      : cand.roleNote}
                  </small>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Mode 5: object_demo_cue (实物演示提示) */}
      {session.mode === EXPLANATION_MODE_IDS.objectDemoCue && (
        <div
          className="ExplanationModeSwitcher__panel"
          data-testid="explanation-panel-object_demo_cue"
        >
          <p className="ExplanationModeSwitcher__helper">
            离线无声动作指引（给身边陪伴者看，不自动发声、不开摄像头）：
          </p>
          <ol
            className="ExplanationModeSwitcher__demoList"
            aria-label="实物演示三步提示"
          >
            {session.demoSteps.map((step, idx) => (
              <li key={idx} className="ExplanationModeSwitcher__demoStep">
                <span className="ExplanationModeSwitcher__demoNum">
                  {idx + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
          {session.candidates.map(cand => {
            const isFocused = focusedId === cand.id;
            return (
              <button
                key={cand.id}
                type="button"
                data-testid="mode-candidate-demo"
                className={`ExplanationModeSwitcher__candidateBtn${
                  isFocused ? ' is-focused' : ''
                }`}
                aria-pressed={isFocused}
                disabled={disabled}
                onClick={() => onFocusCandidate(cand.id)}
              >
                <PatientVisualIcon
                  kind={isFocused ? 'yes' : 'gestureNod'}
                  size={20}
                />
                <span>{cand.displayTitle}</span>
              </button>
            );
          })}
        </div>
      )}

      {session.timedOut && session.timeoutMessage && (
        <div
          className="ExplanationModeSwitcher__compareBox"
          role="status"
          data-testid="clarify-timeout-hint"
        >
          <PatientVisualIcon kind="info" size={18} />
          <span>{session.timeoutMessage}</span>
        </div>
      )}

      {/* Explicit "Still Unclear -> Switch Explanation" Action (>= 48px) */}
      <div className="ExplanationModeSwitcher__footer">
        <button
          type="button"
          className="ExplanationModeSwitcher__unclearBtn"
          data-testid="clarify-still-unclear"
          aria-label="还不明白，换一种解释"
          onClick={onStillUnclear}
        >
          <PatientVisualIcon kind="swap" size={18} />
          <span>还不明白 · 换一种解释</span>
        </button>
      </div>
    </div>
  );
}

ExplanationModeSwitcher.propTypes = {
  session: PropTypes.object,
  disabled: PropTypes.bool,
  onSwitchMode: PropTypes.func.isRequired,
  onFocusCandidate: PropTypes.func.isRequired,
  onSelectCalendarPart: PropTypes.func.isRequired,
  onChangeStuckIndex: PropTypes.func,
  onStillUnclear: PropTypes.func.isRequired
};

ExplanationModeSwitcher.defaultProps = {
  session: null,
  disabled: false,
  onChangeStuckIndex: null
};
