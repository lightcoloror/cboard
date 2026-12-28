import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import BoardMotionDialog from './BoardMotionDialog';
import ExpressImeIcon from './ExpressImeIcons';
import { handleDialogInput } from './externalInputGuard';

const RECOVERY_SECONDS = 5;

/**
 * Exit & Reopen One-Time Lightweight Draft Recovery Modal.
 * Zero permanent main-screen footprint (0px when closed).
 */
export default function DraftRecoveryModal({
  open,
  discardFailed,
  draftCards,
  draftSentence,
  isSpeaking,
  isScannerActive,
  onStop,
  onContinue,
  onDiscard
}) {
  const [seconds, setSeconds] = useState(RECOVERY_SECONDS);
  const continueRef = useRef(onContinue);
  useEffect(() => {
    continueRef.current = onContinue;
  }, [onContinue]);

  useEffect(() => {
    if (!open || discardFailed) return undefined;
    setSeconds(RECOVERY_SECONDS);
    const deadline = Date.now() + RECOVERY_SECONDS * 1000;
    const tick = setInterval(() => {
      setSeconds(Math.max(1, Math.ceil((deadline - Date.now()) / 1000)));
    }, 1000);
    const expiry = setTimeout(() => continueRef.current(), RECOVERY_SECONDS * 1000);
    return () => {
      clearInterval(tick);
      clearTimeout(expiry);
    };
  }, [open, discardFailed]);

  const lastOpenDraft = useRef({ cards: [], sentence: '' });
  const currentDraft = {
    cards: Array.isArray(draftCards) ? draftCards : [],
    sentence: draftSentence
  };
  useEffect(() => {
    if (open) lastOpenDraft.current = currentDraft;
  });
  const { cards, sentence } = open ? currentDraft : lastOpenDraft.current;
  const summaryText =
    sentence ||
    cards
      .map(card => card && card.label)
      .filter(Boolean)
      .join(' · ');

  return (
    <BoardMotionDialog
      open={open}
      onClose={onContinue}
      aria-labelledby="draft-recovery-title"
      className="ExpressImeModalDialog"
      disableEscapeKeyDown
      onKeyDown={event =>
        handleDialogInput(event, {
          onBack: onContinue,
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
            {discardFailed ? (
              <p role="alert">草稿还没清空。请重试，或选择继续这句。</p>
            ) : (
              <p>5 秒后自动继续这句</p>
            )}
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
            <span>{discardFailed ? '继续这句' : '继续这句（' + seconds + 's）'}</span>
            {!discardFailed && (
              <span className="ExpressImeDraftContinue__progress" aria-hidden="true" />
            )}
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
        </div>
      </div>
    </BoardMotionDialog>
  );
}

DraftRecoveryModal.propTypes = {
  open: PropTypes.bool,
  discardFailed: PropTypes.bool,
  draftCards: PropTypes.arrayOf(PropTypes.object),
  draftSentence: PropTypes.string,
  isSpeaking: PropTypes.bool,
  isScannerActive: PropTypes.bool,
  onStop: PropTypes.func,
  onContinue: PropTypes.func.isRequired,
  onDiscard: PropTypes.func.isRequired
};

DraftRecoveryModal.defaultProps = {
  open: false,
  discardFailed: false,
  draftCards: [],
  draftSentence: '',
  isSpeaking: false,
  isScannerActive: false,
  onStop: null
};
