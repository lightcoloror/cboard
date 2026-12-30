import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Dialog from '@material-ui/core/Dialog';
import { handleDialogInput } from './externalInputGuard';
import { instantBoardDialog } from './BoardMotionDialog';
import ExpressImeIcon from './ExpressImeIcons';
import { segmentTextIntoShortPhrases } from '../../common/communicationSupport/communicationMethodPreferences';

const isPortraitViewport = () => window.innerHeight >= window.innerWidth;
const SWIPE_MIN_DISTANCE = 40;

function CardVisual({ item, big }) {
  const [failed, setFailed] = useState(false);
  const src = item && item.image ? item.image : '';

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        className={
          big
            ? 'ExpressImeShowCard__img ExpressImeShowCard__img--big'
            : 'ExpressImeShowCard__img'
        }
        src={src}
        alt=""
        draggable={false}
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <ExpressImeIcon
      kind="textCard"
      size={big ? 112 : 64}
      className="ExpressImeShowCard__svg"
    />
  );
}

CardVisual.propTypes = {
  item: PropTypes.object,
  big: PropTypes.bool
};

export default function FullScreenSentenceDialog({
  open,
  suspended,
  mode,
  symbols,
  sentence,
  candidates,
  initialIndex,
  confirmedCandidateId,
  isSpeaking,
  shortPhraseSegmentation,
  isScannerActive,
  onClose,
  onEmergency,
  onSpeak,
  onStop,
  onConfirmCandidate,
  onOpenClarification
}) {
  const [paged, setPaged] = useState(false);
  const [index, setIndex] = useState(0);
  const [portrait, setPortrait] = useState(isPortraitViewport);
  const swipe = useRef(null);

  useEffect(() => {
    if (!open || suspended) return undefined;
    const updateOrientation = () => setPortrait(isPortraitViewport());
    updateOrientation();
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
      swipe.current = null;
    };
  }, [open, suspended]);

  useEffect(() => {
    swipe.current = null;
    if (open) {
      setPaged(false);
      setIndex(Number.isInteger(initialIndex) ? Math.max(0, initialIndex) : 0);
    }
  }, [open, mode, initialIndex]);

  if (!open) return null;

  const isCandidateMode =
    mode === 'candidate' && Array.isArray(candidates) && candidates.length > 0;
  const total = isCandidateMode ? candidates.length : symbols.length;
  const safeIndex = Math.max(0, Math.min(index, Math.max(0, total - 1)));
  const currentCandidate = isCandidateMode ? candidates[safeIndex] : null;
  const isCandidateLocked = Boolean(
    currentCandidate && confirmedCandidateId === currentCandidate.id
  );
  const showNavRow = isCandidateMode ? total >= 2 : paged && total >= 2;
  const showSequence = !isCandidateMode && !paged && symbols.length > 0;
  const activeText = isCandidateMode
    ? currentCandidate?.text || ''
    : sentence || symbols.map(item => item.label).join(' · ');

  function stepCard(offset) {
    setIndex(current => {
      const clamped = Math.min(current, total - 1);
      return Math.max(0, Math.min(total - 1, clamped + offset));
    });
  }

  function startSwipe(source, id, x, y) {
    // A physical touch can emit both pointer and touch events. Track the first.
    if (!swipe.current) swipe.current = { source, id, x, y };
  }

  function endSwipe(source, id, x, y) {
    const start = swipe.current;
    if (!start || start.source !== source || start.id !== id) return;
    swipe.current = null;
    const dx = x - start.x;
    const dy = y - start.y;
    if (Math.abs(dx) >= SWIPE_MIN_DISTANCE && Math.abs(dx) > Math.abs(dy) * 1.5) {
      stepCard(dx < 0 ? 1 : -1);
    }
  }

  const renderSentenceContent = textValue => {
    if (!shortPhraseSegmentation) return textValue;
    const split = segmentTextIntoShortPhrases(textValue);
    if (!split.isSegmented) return textValue;
    return split.segments.map((seg, sIdx) => (
      <span
        key={`seg-${sIdx}`}
        className="ExpressImeShortSegment"
        data-short-segment="true"
      >
        {seg}
      </span>
    ));
  };

  return (
    <Dialog
      {...instantBoardDialog}
      fullScreen
      open={!suspended}
      keepMounted
      onClose={onClose}
      disableEscapeKeyDown
      onKeyDown={event =>
        handleDialogInput(event, {
          onBack: onClose,
          onStop,
          isSpeaking,
          isScannerActive
        })
      }
      aria-labelledby="expression-show-title"
      className="ExpressImeOverlayDialog"
    >
      <div className="ExpressImeFullscreen">
        <header className="ExpressImeFullscreen__head">
          <button
            type="button"
            className="ExpressImeTopBtn"
            onClick={onClose}
            aria-label="返回"
          >
            <ExpressImeIcon kind="back" size={18} />
            <span>返回</span>
          </button>
          <strong id="expression-show-title" className="ExpressImeFullscreen__title">
            <ExpressImeIcon kind="fullShow" size={20} />
            <span>
              {isCandidateMode
                ? `候选逐句看 (${safeIndex + 1}/${total})`
                : '给对方看（大字）'}
            </span>
          </strong>
          {!isCandidateMode ? (
            <button
              type="button"
              className="ExpressImeTopBtn"
              onClick={() => {
                swipe.current = null;
                setPaged(current => !current);
                setIndex(0);
              }}
            >
              <ExpressImeIcon
                kind={paged ? 'allCards' : 'singleCard'}
                size={18}
              />
              <span>{paged ? '一起看' : '逐张看'}</span>
            </button>
          ) : (
            <span className="ExpressImeTopSpacer" aria-hidden="true" />
          )}
          {onEmergency && (
            <button type="button" className="ExpressImeTopBtn ExpressImeTopBtn--sos"
              aria-label="紧急求助" onClick={onEmergency}>
              <ExpressImeIcon kind="sosBell" size={20} />
              <span>求助</span>
            </button>
          )}
        </header>

        <div
          className={`ExpressImeFullscreen__body${showSequence
            ? ` ExpressImeFullscreen__body--${portrait ? 'portrait' : 'landscape'}`
            : ''}`}
          tabIndex={showSequence && portrait ? 0 : undefined}
          role={showSequence && portrait ? 'region' : undefined}
          aria-label={showSequence && portrait ? '整句图片序列' : undefined}
        >
          {isCandidateMode ? (
            <>
              <div className="ExpressImeFullscreen__stepStatus" role="status">
                <div className="ExpressImeStepDots" aria-hidden="true">
                  {candidates.map((cand, idx) => (
                    <span
                      key={cand.id || idx}
                      className={
                        idx === safeIndex
                          ? 'ExpressImeStepDot is-active'
                          : 'ExpressImeStepDot'
                      }
                    />
                  ))}
                </div>
                <span className="ExpressImeStatusLine">
                  <ExpressImeIcon
                    kind={isCandidateLocked ? 'check' : 'clock'}
                    size={16}
                  />
                  <span>
                    {`候选第 ${safeIndex + 1} / ${total} 句 · ${
                      isCandidateLocked ? 'TA 已确认' : '待 TA 点确认'
                    }`}
                  </span>
                </span>
              </div>
              <div
                className="ExpressImeShowSentence ExpressImeShowSentence--cand"
                data-short-segmented={
                  shortPhraseSegmentation ? 'true' : undefined
                }
              >
                {renderSentenceContent(currentCandidate.text)}
              </div>
              <div className="ExpressImeShowCards">
                {(currentCandidate.tokens || symbols).map((tk, idx) => (
                  <div
                    className="ExpressImeShowCard"
                    key={`${tk.id || tk.label}-${idx}`}
                  >
                    <CardVisual item={tk} />
                    <span>{tk.label}</span>
                  </div>
                ))}
              </div>
            </>
          ) : !symbols.length ? (
            <div className="ExpressImeShowEmpty" role="status">
              <ExpressImeIcon kind="textCard" size={48} />
              <span>请先点选图卡</span>
            </div>
          ) : paged ? (
            <>
              <div className="ExpressImeFullscreen__stepStatus" role="status">
                <div className="ExpressImeStepDots" aria-hidden="true">
                  {symbols.map((sym, idx) => (
                    <span
                      key={`${sym.id || sym.label}-${idx}`}
                      className={
                        idx === safeIndex
                          ? 'ExpressImeStepDot is-active'
                          : 'ExpressImeStepDot'
                      }
                    />
                  ))}
                </div>
                <span className="ExpressImeStatusLine">
                  <ExpressImeIcon kind="singleCard" size={16} />
                  <span>{`第 ${safeIndex + 1} / ${total} 张`}</span>
                </span>
              </div>
              <div
                className="ExpressImeShowCards ExpressImeShowCards--single"
                onPointerDown={event => {
                  if (event.isPrimary !== false && event.button === 0) {
                    startSwipe('pointer', event.pointerId, event.clientX, event.clientY);
                  }
                }}
                onPointerUp={event =>
                  endSwipe('pointer', event.pointerId, event.clientX, event.clientY)
                }
                onPointerCancel={() => { swipe.current = null; }}
                onPointerLeave={() => {
                  if (swipe.current?.source === 'pointer') swipe.current = null;
                }}
                onTouchStart={event => {
                  if (event.touches.length !== 1) {
                    swipe.current = null;
                    return;
                  }
                  const point = event.touches[0];
                  startSwipe('touch', point.identifier, point.clientX, point.clientY);
                }}
                onTouchEnd={event => {
                  if (event.touches.length || swipe.current?.source !== 'touch') return;
                  const point = Array.from(event.changedTouches).find(
                    touch => touch.identifier === swipe.current.id
                  );
                  if (point) endSwipe('touch', point.identifier, point.clientX, point.clientY);
                }}
                onTouchCancel={() => { swipe.current = null; }}
              >
                <div className="ExpressImeShowCard ExpressImeShowCard--big">
                  <CardVisual item={symbols[safeIndex]} big />
                  <span>{symbols[safeIndex].label}</span>
                </div>
              </div>
            </>
          ) : (
            <>
              <div
                className="ExpressImeShowSentence"
                data-short-segmented={
                  shortPhraseSegmentation ? 'true' : undefined
                }
              >
                {renderSentenceContent(activeText)}
              </div>
              <div
                className="ExpressImeShowCards ExpressImeShowCards--sequence"
                tabIndex={portrait ? undefined : 0}
                role={portrait ? undefined : 'region'}
                aria-label={portrait ? undefined : '整句图片序列'}
              >
                {symbols.map((item, idx) => (
                  <div
                    className="ExpressImeShowCard"
                    key={`${item.id || item.label}-${idx}`}
                  >
                    <CardVisual item={item} />
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <footer className="ExpressImeFullscreen__foot">
          {showNavRow && (
            <div className="ExpressImeFullscreen__footRow">
              <button
                type="button"
                className="ExpressImeModalBtn"
                disabled={safeIndex === 0}
                onClick={() => stepCard(-1)}
              >
                <ExpressImeIcon kind="back" size={20} />
                <span>{isCandidateMode ? '上一句' : '上一张'}</span>
              </button>
              <button
                type="button"
                className="ExpressImeModalBtn"
                disabled={safeIndex >= total - 1}
                onClick={() => stepCard(1)}
              >
                <span>{isCandidateMode ? '下一句' : '下一张'}</span>
                <ExpressImeIcon kind="forward" size={20} />
              </button>
            </div>
          )}
          <div className="ExpressImeFullscreen__footRow">
            <button
              type="button"
              className={
                isSpeaking
                  ? 'ExpressImeModalBtn ExpressImeModalBtn--danger'
                  : 'ExpressImeModalBtn ExpressImeModalBtn--primary'
              }
              disabled={!isSpeaking && (!activeText || (isCandidateMode && !isCandidateLocked))}
              onClick={() => {
                if (isSpeaking) {
                  if (onStop) onStop();
                } else if (onSpeak && activeText) {
                  onSpeak(activeText);
                }
              }}
            >
              <ExpressImeIcon
                kind={isSpeaking ? 'stop' : 'speak'}
                size={20}
              />
              <span>{isSpeaking ? '停止播报' : '朗读这句'}</span>
            </button>
            {isCandidateMode ? (
              <button
                type="button"
                className="ExpressImeModalBtn ExpressImeModalBtn--confirm"
                disabled={isCandidateLocked}
                onClick={() =>
                  currentCandidate &&
                  onConfirmCandidate &&
                  onConfirmCandidate(currentCandidate.id)
                }
              >
                <ExpressImeIcon kind="check" size={20} />
                <span>{isCandidateLocked ? '已确认' : '就是这句'}</span>
              </button>
            ) : null}
            {onOpenClarification && (
              <button
                type="button"
                className="ExpressImeModalBtn ExpressImeModalBtn--clarify"
                onClick={() => onOpenClarification && onOpenClarification('show', activeText)}
              >
                <ExpressImeIcon kind="clarifyDual" size={20} />
                <span>一起澄清</span>
              </button>
            )}
          </div>
        </footer>
      </div>
    </Dialog>
  );
}

FullScreenSentenceDialog.propTypes = {
  open: PropTypes.bool,
  suspended: PropTypes.bool,
  mode: PropTypes.oneOf(['seq', 'candidate']),
  symbols: PropTypes.arrayOf(PropTypes.object),
  sentence: PropTypes.string,
  candidates: PropTypes.arrayOf(PropTypes.object),
  initialIndex: PropTypes.number,
  confirmedCandidateId: PropTypes.string,
  isSpeaking: PropTypes.bool,
  shortPhraseSegmentation: PropTypes.bool,
  isScannerActive: PropTypes.bool,
  onEmergency: PropTypes.func,
  onClose: PropTypes.func.isRequired,
  onSpeak: PropTypes.func,
  onStop: PropTypes.func,
  onConfirmCandidate: PropTypes.func,
  onOpenClarification: PropTypes.func
};

FullScreenSentenceDialog.defaultProps = {
  open: false,
  suspended: false,
  mode: 'seq',
  symbols: [],
  sentence: '',
  candidates: [],
  initialIndex: 0,
  confirmedCandidateId: null,
  isSpeaking: false,
  shortPhraseSegmentation: false,
  isScannerActive: false,
  onSpeak: null,
  onStop: null,
  onConfirmCandidate: null,
  onOpenClarification: null
};
