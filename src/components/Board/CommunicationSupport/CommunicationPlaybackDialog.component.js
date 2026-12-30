import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import { instantBoardDialog } from '../BoardMotionDialog';
import DialogContent from '@material-ui/core/DialogContent';
import CandidatePictograms from './CandidatePictograms.component';
import PatientActionButton from './PatientActionButton.component';
import PatientVisualIcon from './PatientVisualIcons';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';

function PlaybackImage({ item }) {
  const [failed, setFailed] = useState(false);
  return item.image && !failed
    ? <img className="CommunicationSupportPanel__playbackImage" src={item.image}
        alt="" onError={() => setFailed(true)} />
    : (
        <div className="CommunicationSupportPanel__playbackMissing">
          <PatientVisualIcon kind="textCard" size={40} />
          <span>图片不可用，保留文字</span>
        </div>
      );
}

export default function CommunicationPlaybackDialog({
  open,
  item,
  candidates,
  referenceText,
  initialCandidateView,
  onCandidateViewRestored,
  isSpeaking,
  statusLabel,
  replayLabel,
  doneLabel,
  onReplay,
  onStop,
  onChooseCandidate,
  onNeitherCandidate,
  onOpenDualClarify,
  onClose
}) {
  const output = item && Array.isArray(item.output) ? item.output : [];
  const sentence = item ? String(item.sentence || '').trim() : '';
  const candidatePreview = Boolean(candidates?.length);
  const [paged, setPaged] = useState(false);
  const [pageIndex, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const index = Math.min(pageIndex, Math.max(0, (candidates?.length || 0) - 1));
  const trackRef = useRef(null);
  const wasCandidatePreviewRef = useRef(false);

  useEffect(() => {
    if (open) {
      wasCandidatePreviewRef.current = candidatePreview;
      if (candidatePreview && initialCandidateView) {
        setPaged(Boolean(initialCandidateView.paged));
        setIndex(
          Number.isInteger(initialCandidateView.pageIndex)
            ? initialCandidateView.pageIndex
            : 0
        );
        if (
          trackRef.current &&
          Number.isFinite(initialCandidateView.scrollLeft)
        ) {
          trackRef.current.scrollLeft = initialCandidateView.scrollLeft;
        }
        onCandidateViewRestored?.();
      }
    } else if (!candidatePreview && !item) {
      wasCandidatePreviewRef.current = false;
    }
    if (!open) {
      setFlipped(false);
    }
    if (!open || !candidatePreview) {
      setPaged(false);
      setIndex(0);
    }
  }, [open, candidatePreview, item, initialCandidateView, onCandidateViewRestored]);

  function changeMode(nextPaged) {
    if (trackRef.current) trackRef.current.scrollLeft = 0;
    setIndex(0);
    setPaged(nextPaged);
  }

  function moveTo(nextIndex) {
    trackRef.current?.children[nextIndex]?.scrollIntoView({ block: 'nearest', inline: 'start' });
  }

  if (!open && !item && !candidatePreview) {
    return null;
  }

  if (candidatePreview || (!open && wasCandidatePreviewRef.current)) return (
    <Dialog {...instantBoardDialog} fullScreen open={open} onClose={onClose} aria-labelledby="communication-candidate-preview-title">
      <DialogContent className="CommunicationSupportPanel__candidatePreview">
        <header className="CommunicationSupportPanel__candidatePreviewHeader">
          <Button
            color="primary"
            variant="outlined"
            startIcon={<PatientVisualIcon kind="back" size={18} />}
            onClick={onClose}
            style={{ minWidth: 48, minHeight: 48 }}
          >
            返回表达
          </Button>
          <h2
            id="communication-candidate-preview-title"
            className="CommunicationSupportPanel__iconStatus"
          >
            <PatientVisualIcon kind="eye" size={22} />
            <span>全屏查看候选句</span>
          </h2>
        </header>
        {referenceText && <p className="CommunicationSupportPanel__candidatePreviewReference">
          <PatientVisualIcon kind="lock" size={16} />
          <span>原图词 · {referenceText}</span>
        </p>}
        {candidates.length > 1 && (
          <div className="CommunicationSupportPanel__displayModes" role="group" aria-label="候选句展示方式">
            <button type="button" aria-pressed={!paged} onClick={() => changeMode(false)}>
              <PatientVisualIcon kind="gridAll" size={18} />
              <span>一起看</span>
            </button>
            <button type="button" aria-pressed={paged} onClick={() => changeMode(true)}>
              <PatientVisualIcon kind="singleZoom" size={18} />
              <span>逐句看</span>
            </button>
          </div>
        )}
        <ol className={'CommunicationSupportPanel__candidatePreviewList' +
            (paged ? ' CommunicationSupportPanel__candidatePreviewList--paged' : '')}
          aria-label="当前候选句" ref={trackRef} tabIndex={paged ? 0 : undefined}
          onScroll={event => {
            const track = event.currentTarget;
            if (paged && track.clientWidth) setIndex(Math.round(track.scrollLeft / track.clientWidth));
          }}>
          {candidates.map(({ text, label, pictureOption, literalPictures, requiresPictures }, index) => (
            <li key={text} className="CommunicationSupportPanel__candidatePreviewSentence">
              {label && <small>{label}</small>}
              {pictureOption && !pictureOption.needsAssistance && onChooseCandidate ? (
                <button type="button" className="CommunicationSupportPanel__candidate CommunicationSupportPanel__candidatePreviewChoice"
                  onClick={event => onChooseCandidate(index, event.currentTarget)} aria-label={text}>
                  <CandidatePictograms pictures={pictureOption.pictures} />
                  <span>{text}</span>
                </button>
              ) : <>
                {literalPictures ? (
                  <div className="CommunicationSupportPanel__literalPreview">
                    <CandidatePictograms pictures={literalPictures} />
                  </div>
                ) : (
                  <CandidatePictograms pictures={pictureOption?.pictures} />
                )}
                <p>{text}</p>
                {pictureOption?.needsAssistance && <>
                  <small className="CommunicationSupportPanel__iconStatus">
                    <PatientVisualIcon kind="warn" size={15} />
                    <span>图序需家属辅助解释</span>
                  </small>
                  {onChooseCandidate && !requiresPictures && <Button aria-label={`家属辅助选择：${text}`}
                    onClick={() => onChooseCandidate(index)}>家属辅助选择</Button>}
                </>}
              </>}
            </li>
          ))}
        </ol>
        {(onNeitherCandidate || onOpenDualClarify || (paged && candidates.length > 1)) &&
          <footer className="CommunicationSupportPanel__candidatePreviewFooter">
            {paged && candidates.length > 1 && <div className="CommunicationSupportPanel__candidatePreviewNav">
              <Button variant="outlined" onClick={() => moveTo(index - 1)} disabled={index === 0}>
                <PatientVisualIcon kind="back" size={16} />
                <span>上一句</span>
              </Button>
              <span
                className="CommunicationSupportPanel__candidatePreviewPagePos CommunicationSupportPanel__iconStatus"
                aria-live="polite"
              >
                <PatientVisualIcon kind="cardsPair" size={16} />
                <span>{index + 1} / {candidates.length}</span>
              </span>
              <Button variant="outlined" onClick={() => moveTo(index + 1)} disabled={index >= candidates.length - 1}>
                <span>下一句</span>
                <PatientVisualIcon kind="chevronDown" size={16} />
              </Button>
            </div>}
            <div className="CommunicationSupportPanel__candidatePreviewFootActions">
              {onNeitherCandidate && <PatientActionButton action={PATIENT_ACTION_IDS.notUnderstood}
                label="都不是／继续澄清" ariaLabel="都不是／继续澄清"
                variant="outlined" color="primary" onClick={onNeitherCandidate} />}
              {onOpenDualClarify && (
                <button
                  type="button"
                  className="CommunicationSupportPanel__clarifyLaunchBtn"
                  onClick={() =>
                    onOpenDualClarify({
                      paged,
                      pageIndex: index,
                      scrollLeft: trackRef.current?.scrollLeft || 0
                    })
                  }
                >
                  <PatientVisualIcon kind="clarify" size={18} />
                  <span>进「一起澄清」专页</span>
                </button>
              )}
            </div>
          </footer>
        }
      </DialogContent>
    </Dialog>
  );

  return (
    <Dialog
      {...instantBoardDialog}
      fullScreen
      open={open}
      onClose={onClose}
      aria-labelledby="communication-playback-sentence"
    >
      <DialogContent className="CommunicationSupportPanel__playbackScreen">
        <div className="CommunicationSupportPanel__playbackTopBar">
          <Button
            color="primary"
            variant="contained"
            startIcon={<PatientVisualIcon kind="back" size={18} />}
            onClick={onClose}
            style={{ minWidth: 48, minHeight: 48 }}
          >
            {doneLabel}
          </Button>
          <button
            type="button"
            className={`CommunicationSupportPanel__displayFlipBtn${flipped ? ' is-active' : ''}`}
            aria-pressed={flipped}
            aria-label="面对面翻转展示"
            onClick={() => setFlipped(prev => !prev)}
          >
            <PatientVisualIcon kind="flip" size={18} />
            <span>{flipped ? '恢复同向' : '翻给对面看'}</span>
          </button>
        </div>
        <div
          className={`CommunicationSupportPanel__playbackCard${flipped ? ' is-flipped' : ''}`}
          data-flipped={flipped ? 'true' : 'false'}
        >
          {output.length > 0 && (
            <div className="CommunicationSupportPanel__playbackImages">
              {output.map((outputItem, index) => (
                <figure
                  className="CommunicationSupportPanel__playbackFigure"
                  key={`${outputItem.id || outputItem.label}-${index}`}
                >
                  <PlaybackImage key={outputItem.image || 'missing'} item={outputItem} />
                  <figcaption className="CommunicationSupportPanel__playbackLabel">
                    {outputItem.label}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
          <div
            id="communication-playback-sentence"
            className="CommunicationSupportPanel__playbackSentence"
          >
            {sentence}
          </div>
          <div
            className="CommunicationSupportPanel__playbackStatus"
            role="status"
            aria-live="polite"
          >
            <PatientVisualIcon kind={isSpeaking ? 'speak' : 'info'} size={18} />
            <span>{statusLabel}</span>
          </div>
          <div className="CommunicationSupportPanel__playbackActions">
            {isSpeaking && typeof onStop === 'function' ? (
              <Button
                className="CommunicationSupportPanel__playbackStopBtn"
                color="secondary"
                variant="contained"
                startIcon={<PatientVisualIcon kind="stop" size={18} />}
                onClick={onStop}
                style={{ minWidth: 48, minHeight: 48 }}
              >
                停止
              </Button>
            ) : (
              <Button
                color="primary"
                variant="outlined"
                startIcon={<PatientVisualIcon kind="speak" size={18} />}
                disabled={isSpeaking}
                onClick={onReplay}
                style={{ minWidth: 48, minHeight: 48 }}
              >
                {replayLabel}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

CommunicationPlaybackDialog.propTypes = {
  open: PropTypes.bool,
  item: PropTypes.shape({
    sentence: PropTypes.string.isRequired,
    output: PropTypes.arrayOf(PropTypes.object).isRequired
  }),
  candidates: PropTypes.arrayOf(PropTypes.shape({
    text: PropTypes.string.isRequired,
    label: PropTypes.string,
    pictureOption: PropTypes.object,
    literalPictures: PropTypes.arrayOf(PropTypes.object),
    requiresPictures: PropTypes.bool
  })),
  referenceText: PropTypes.string,
  initialCandidateView: PropTypes.object,
  onCandidateViewRestored: PropTypes.func,
  isSpeaking: PropTypes.bool,
  statusLabel: PropTypes.string.isRequired,
  replayLabel: PropTypes.string.isRequired,
  doneLabel: PropTypes.string.isRequired,
  onReplay: PropTypes.func.isRequired,
  onStop: PropTypes.func,
  onChooseCandidate: PropTypes.func,
  onNeitherCandidate: PropTypes.func,
  onOpenDualClarify: PropTypes.func,
  onClose: PropTypes.func.isRequired
};

CommunicationPlaybackDialog.defaultProps = {
  open: false,
  item: null,
  candidates: null,
  initialCandidateView: null,
  onCandidateViewRestored: null,
  isSpeaking: false,
  onStop: null,
  onOpenDualClarify: null
};
