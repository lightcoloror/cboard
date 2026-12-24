import React from 'react';
import PropTypes from 'prop-types';
import Dialog from '@material-ui/core/Dialog';
import ExpressImeIcon from './ExpressImeIcons';

/**
 * Exit & Reopen One-Time Lightweight Draft Recovery Modal.
 * Zero permanent main-screen footprint (0px when closed).
 */
export default function DraftRecoveryModal({
  open,
  draftCards,
  draftSentence,
  onContinue,
  onDeferToBox,
  onDiscard
}) {
  if (!open) return null;

  const cards = Array.isArray(draftCards) ? draftCards : [];
  const summaryText =
    draftSentence ||
    cards
      .map(card => card && card.label)
      .filter(Boolean)
      .join(' · ');

  return (
    <Dialog
      open={open}
      onClose={onDeferToBox}
      aria-labelledby="draft-recovery-title"
      className="ExpressImeModalDialog"
    >
      <div className="ExpressImeModalCard">
        <div className="ExpressImeModalHero">
          <ExpressImeIcon kind="inbox" size={38} />
          <div>
            <h2 id="draft-recovery-title">有 1 份未完成的表达</h2>
            <p>平时不占主屏，关闭仍保存在草稿箱</p>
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
            className="ExpressImeModalBtn ExpressImeModalBtn--primary"
            onClick={onContinue}
          >
            <ExpressImeIcon kind="play" size={20} />
            <span>继续上次表达</span>
          </button>
          <button
            type="button"
            id="express-ime-draft-later"
            className="ExpressImeModalBtn"
            onClick={onDeferToBox}
          >
            <ExpressImeIcon kind="inbox" size={20} />
            <span>放草稿箱，先看新页面</span>
          </button>
          <button
            type="button"
            id="express-ime-draft-discard"
            className="ExpressImeModalBtn ExpressImeModalBtn--dangerGhost"
            onClick={onDiscard}
          >
            <ExpressImeIcon kind="trash" size={20} />
            <span>丢弃并开始新表达</span>
          </button>
        </div>
      </div>
    </Dialog>
  );
}

DraftRecoveryModal.propTypes = {
  open: PropTypes.bool,
  draftCards: PropTypes.arrayOf(PropTypes.object),
  draftSentence: PropTypes.string,
  onContinue: PropTypes.func.isRequired,
  onDeferToBox: PropTypes.func.isRequired,
  onDiscard: PropTypes.func.isRequired
};

DraftRecoveryModal.defaultProps = {
  open: false,
  draftCards: [],
  draftSentence: ''
};
