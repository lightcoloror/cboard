import React, { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogContent from '@material-ui/core/DialogContent';
import CandidatePictograms from './CandidatePictograms.component';
import PatientActionButton from './PatientActionButton.component';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';

function PlaybackImage({ item }) {
  const [failed, setFailed] = useState(false);
  return item.image && !failed
    ? <img className="CommunicationSupportPanel__playbackImage" src={item.image}
        alt="" onError={() => setFailed(true)} />
    : <div className="CommunicationSupportPanel__playbackMissing">图片不可用，保留文字</div>;
}

export default function CommunicationPlaybackDialog({
  open,
  item,
  candidates,
  referenceText,
  isSpeaking,
  statusLabel,
  replayLabel,
  doneLabel,
  onReplay,
  onChooseCandidate,
  onNeitherCandidate,
  onClose
}) {
  const output = item && Array.isArray(item.output) ? item.output : [];
  const sentence = item ? String(item.sentence || '').trim() : '';
  const candidatePreview = Boolean(candidates?.length);
  const [paged, setPaged] = useState(false);
  const [pageIndex, setIndex] = useState(0);
  const index = Math.min(pageIndex, Math.max(0, (candidates?.length || 0) - 1));
  const trackRef = useRef(null);
  const wasCandidatePreviewRef = useRef(false);

  useEffect(() => {
    if (open) {
      wasCandidatePreviewRef.current = candidatePreview;
    } else if (!candidatePreview && !item) {
      wasCandidatePreviewRef.current = false;
    }
    if (!open || !candidatePreview) {
      setPaged(false);
      setIndex(0);
    }
  }, [open, candidatePreview, item]);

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
    <Dialog fullScreen open={open} onClose={onClose} aria-labelledby="communication-candidate-preview-title">
      <DialogContent className="CommunicationSupportPanel__candidatePreview">
        <header className="CommunicationSupportPanel__candidatePreviewHeader">
          <Button color="primary" variant="outlined" onClick={onClose} style={{ minWidth: 44, minHeight: 44 }}>← 返回表达</Button>
          <h2 id="communication-candidate-preview-title">全屏查看候选句</h2>
        </header>
        {referenceText && <p className="CommunicationSupportPanel__candidatePreviewReference">
          原图词 · {referenceText}
        </p>}
        {candidates.length > 1 && (
          <div className="CommunicationSupportPanel__displayModes" role="group" aria-label="候选句展示方式">
            <button type="button" aria-pressed={!paged} onClick={() => changeMode(false)}>一起看</button>
            <button type="button" aria-pressed={paged} onClick={() => changeMode(true)}>逐句看</button>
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
                  <small>图序需家属辅助解释</small>
                  {onChooseCandidate && !requiresPictures && <Button aria-label={`家属辅助选择：${text}`}
                    onClick={() => onChooseCandidate(index)}>家属辅助选择</Button>}
                </>}
              </>}
            </li>
          ))}
        </ol>
        {(onNeitherCandidate || (paged && candidates.length > 1)) &&
          <footer className="CommunicationSupportPanel__candidatePreviewFooter">
            {paged && candidates.length > 1 && <div className="CommunicationSupportPanel__candidatePreviewNav">
              <Button onClick={() => moveTo(index - 1)} disabled={index === 0}>上一句</Button>
              <span aria-live="polite">{index + 1} / {candidates.length}</span>
              <Button onClick={() => moveTo(index + 1)} disabled={index >= candidates.length - 1}>下一句</Button>
            </div>}
            {onNeitherCandidate && <PatientActionButton action={PATIENT_ACTION_IDS.notUnderstood}
              label="都不是／继续澄清" ariaLabel="都不是／继续澄清"
              variant="outlined" color="primary" onClick={onNeitherCandidate} />}
          </footer>
        }
      </DialogContent>
    </Dialog>
  );

  return (
    <Dialog
      fullScreen
      open={open}
      onClose={onClose}
      aria-labelledby="communication-playback-sentence"
    >
      <DialogContent className="CommunicationSupportPanel__playbackScreen">
        <Button color="primary" variant="contained" onClick={onClose} style={{ alignSelf: 'flex-start', minWidth: 44, minHeight: 44 }}>← {doneLabel}</Button>
        <div className="CommunicationSupportPanel__playbackCard">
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
            {statusLabel}
          </div>
          <div className="CommunicationSupportPanel__playbackActions">
            <Button
              color="primary"
              variant="outlined"
              disabled={isSpeaking}
              onClick={onReplay}
            >
              {replayLabel}
            </Button>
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
  isSpeaking: PropTypes.bool,
  statusLabel: PropTypes.string.isRequired,
  replayLabel: PropTypes.string.isRequired,
  doneLabel: PropTypes.string.isRequired,
  onReplay: PropTypes.func.isRequired,
  onChooseCandidate: PropTypes.func,
  onNeitherCandidate: PropTypes.func,
  onClose: PropTypes.func.isRequired
};

CommunicationPlaybackDialog.defaultProps = {
  open: false,
  item: null,
  candidates: null,
  isSpeaking: false
};
