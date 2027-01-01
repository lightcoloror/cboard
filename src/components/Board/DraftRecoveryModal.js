import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { EXIT_MS } from '../Notifications/noticeSlot';
import ExpressImeIcon from './ExpressImeIcons';
import { handleDialogInput } from './externalInputGuard';

const RECOVERY_SECONDS = 8;

/**
 * Exit & Reopen One-Time Lightweight Draft Recovery Modal.
 * Zero permanent main-screen footprint (0px when closed).
 */
export default function DraftRecoveryModal({
  open,
  draftCards,
  draftSentence,
  isSpeaking,
  isScannerActive,
  onStop,
  onDefer,
  onContinue,
  onDiscard
}) {
  const [seconds, setSeconds] = useState(RECOVERY_SECONDS);
  const [leaving, setLeaving] = useState(false);
  const [paused, setPaused] = useState(false);
  const remaining = useRef(0);

  useEffect(() => {
    if (!open) return;
    remaining.current = RECOVERY_SECONDS * 1000;
    setSeconds(RECOVERY_SECONDS);
    setLeaving(false);
    setPaused(document.hidden);
    const visibility = () => setPaused(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [open]);

  useEffect(() => {
    if (!open || paused) return undefined;
    const deadline = Date.now() + remaining.current;
    const tick = setInterval(() => {
      setSeconds(Math.max(1, Math.ceil((deadline - Date.now()) / 1000)));
    }, 1000);
    let exit;
    const expiry = setTimeout(() => {
      setLeaving(true);
      exit = setTimeout(onDefer, EXIT_MS);
    }, remaining.current);
    return () => {
      remaining.current = Math.max(1200, deadline - Date.now());
      clearInterval(tick);
      clearTimeout(expiry);
      clearTimeout(exit);
    };
  }, [open, paused, onDefer]);

  if (!open) return null;
  const cards = draftCards;
  const sentence = draftSentence;
  const summaryText =
    sentence ||
    cards
      .map(card => card && card.label)
      .filter(Boolean)
      .join(' · ');

  return (
    <aside
      className="DraftNotice"
      data-leaving={leaving}
      data-paused={paused}
      onMouseEnter={() => { setPaused(true); setLeaving(false); }}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => { setPaused(true); setLeaving(false); }}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false); }}
      aria-labelledby="draft-recovery-title"
      onKeyDown={event =>
        handleDialogInput(event, {
          onBack: onDefer,
          onStop,
          isSpeaking,
          isScannerActive
        })
      }
    >
      <div className="ExpressImeModalCard">
        <div className="ExpressImeModalHero">
          <ExpressImeIcon kind="inbox" size={38} />
          <div>
            <h2 id="draft-recovery-title">有 1 份未完成的表达</h2>
            <p>{seconds} 秒后收起，可在菜单里继续</p>
          </div>
        </div>

        {cards.length > 0 && (
          <div className="ExpressImeDraftSeq" aria-label="草稿图卡预览">
            {cards.map((card, idx) => (
              <React.Fragment key={`${card.id || card.label}-${idx}`}>
                {idx > 0 && (
                  <span
                    className="ExpressImeDraftSeq__arrow"
                    aria-hidden="true"
                  >
                    →
                  </span>
                )}
                <span className="ExpressImeDraftChip">
                  {card.image ? (
                    <img src={card.image} alt="" />
                  ) : (
                    <ExpressImeIcon kind="textCard" size={30} />
                  )}
                  <span>{card.label}</span>
                </span>
              </React.Fragment>
            ))}
          </div>
        )}

        {summaryText && (
          <p className="ExpressImeHintLine" role="status">
            <ExpressImeIcon kind="info" size={18} />
            <span>{`上次未完成：「${summaryText}」`}</span>
          </p>
        )}

        <div className="ExpressImeModalBtns">
          <button
            type="button"
            id="express-ime-draft-continue"
            className="ExpressImeModalBtn ExpressImeDraftContinue"
            style={{ '--draft-countdown-duration': RECOVERY_SECONDS + 's' }}
            onClick={onContinue}
          >
            <ExpressImeIcon kind="play" size={20} />
            <span>继续这句</span>
            <span className="ExpressImeDraftContinue__progress" aria-hidden="true" />
          </button>
          <button
            type="button"
            id="express-ime-draft-discard"
            className="ExpressImeModalBtn"
            onClick={onDiscard}
          >
            <ExpressImeIcon kind="trash" size={20} />
            <span>清空重来</span>
          </button>
          <button type="button" className="ExpressImeModalBtn" onClick={onDefer}>
            <ExpressImeIcon kind="close" size={20} /><span>稍后</span>
          </button>
        </div>
      </div>
    </aside>
  );
}

DraftRecoveryModal.propTypes = {
  open: PropTypes.bool,
  draftCards: PropTypes.arrayOf(PropTypes.object),
  draftSentence: PropTypes.string,
  isSpeaking: PropTypes.bool,
  isScannerActive: PropTypes.bool,
  onStop: PropTypes.func,
  onDefer: PropTypes.func,
  onContinue: PropTypes.func.isRequired,
  onDiscard: PropTypes.func.isRequired
};

DraftRecoveryModal.defaultProps = {
  open: false,
  draftCards: [],
  draftSentence: '',
  isSpeaking: false,
  isScannerActive: false,
  onDefer: () => {},
  onStop: null
};
