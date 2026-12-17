import TransferCue from './TransferCue.component';
import { WeChatSpeechHint } from './WeChatGuidance';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { buildReceiverReading } from '../../../common/communicationSupport/receiverReading';
import { buildReceiverMeaningAssessment, isReceiverPunctuation } from '../../../common/communicationSupport/receiverContract';
import PropTypes from 'prop-types';
import VolumeUpIcon from '@material-ui/icons/VolumeUp';
import FullScreenDialog, {
  FullScreenDialogContent
} from '../../UI/FullScreenDialog';
import Symbol from '../Symbol';
import { RECEIVER_PATIENT_FEEDBACK } from '../../../common/communicationSupport/receiverPatientFeedback';
import { formatPictogramAttribution } from '../../../common/communicationSupport/pictogramAttribution';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import PatientActionButton from './PatientActionButton.component';
import LocalSnapshotImage from './LocalSnapshotImage.component';

export default function ReceiverDisplay({
  open,
  title,
  items,
  feedbackQuestion,
  understoodLabel,
  notUnderstoodLabel,
  repeatRequestedLabel,
  sequenceLabel,
  attributionLabel,
  shareLabel,
  speechText,
  sequence = [],
  startSegmented = false,
  readOnly = false,
  historyNotice,
  historyActions,
  onStop,
  onClose,
  onFeedback,
  onReplay,
  onConfirmPlayback,
  onShare
}) {
  const reading = buildReceiverReading(speechText, sequence, items);
  const meaning = buildReceiverMeaningAssessment(speechText, items.map(item => ({ token: item.label, tile: item.textOnly ? { textOnly: true } : { tile: item } })));
  const [segmentIndex, setSegmentIndex] = useState(null);
  const segment = segmentIndex === null ? null : reading.segments[segmentIndex];
  const visibleItems = (segment ? segment.itemIndices.map(index => items[index]) : items)
    .filter(item => item && !isReceiverPunctuation(item.originalToken || item.label));
  const [displayMode, setDisplayMode] = useState('all');
  const trackRef = useRef(null);
  const dragRef = useRef(null);
  const [isSharing, setIsSharing] = useState(false);
  const [shareNotice, setShareNotice] = useState('');
  const [speechFailed, setSpeechFailed] = useState(false);
  useEffect(() => {
    if (!open) { setSpeechFailed(false); return undefined; }
    const handleFailure = () => setSpeechFailed(true);
    window.addEventListener('tuyujia-speech-failed', handleFailure);
    return () => window.removeEventListener('tuyujia-speech-failed', handleFailure);
  }, [open]);
  const shareGenerationRef = useRef(0);
  const sharePendingRef = useRef(false);
  const closedRef = useRef(!open);
  const displayRef = useRef(null);
  displayRef.current = { open, items, speechText };
  const invalidateShare = useCallback(() => {
    shareGenerationRef.current += 1;
    sharePendingRef.current = false;
  }, []);

  useEffect(
    () => {
      closedRef.current = !open;
      invalidateShare();
      setSegmentIndex(startSegmented && reading.canSegment ? 0 : null);
      setDisplayMode('all');
      setIsSharing(false);
      setShareNotice('');
      return () => {
        closedRef.current = true;
        if (open && onStop) onStop();
        invalidateShare();
      };
    },
    // Reading mode is reset on each payload/open, not on parent callback rerenders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, items, speechText, startSegmented, invalidateShare]
  );
  const attributedItems = items
    .filter(item => !isReceiverPunctuation(item.originalToken || item.label))
    .map((item, index) => ({
      key: `${item.id || item.label}-${index}`,
      label: readOnly ? item.originalToken || item.label : item.label,
      details: formatPictogramAttribution(item.attribution)
    }))
    .filter(item => item.details);

  useEffect(() => {
    const stopWhenHidden = () => {
      if (document.hidden) {
        if (onStop) onStop();
        invalidateShare();
        setIsSharing(false);
      }
    };
    document.addEventListener('visibilitychange', stopWhenHidden);
    return () => document.removeEventListener('visibilitychange', stopWhenHidden);
  }, [onStop, invalidateShare]);

  function changeReading(index) {
    if (onStop) onStop();
    invalidateShare();
    setIsSharing(false);
    setShareNotice('');
    setSegmentIndex(index);
  }

  function changeDisplayMode(mode) {
    if (segment) changeReading(null);
    setDisplayMode(mode);
    if (trackRef.current) trackRef.current.scrollLeft = 0;
  }

  function startDrag(event) {
    if (displayMode !== 'scroll' || event.pointerType !== 'mouse' || event.button !== 0) return;
    const track = event.currentTarget;
    if (track.scrollWidth <= track.clientWidth) return;
    dragRef.current = { pointerId: event.pointerId, x: event.clientX, left: track.scrollLeft };
    track.setPointerCapture(event.pointerId);
  }

  function moveDrag(event) {
    const drag = dragRef.current;
    if (drag?.pointerId === event.pointerId)
      event.currentTarget.scrollLeft = drag.left + drag.x - event.clientX;
  }

  async function handleShare() {
    if (
      typeof onShare !== 'function' ||
      !open ||
      closedRef.current ||
      sharePendingRef.current
    )
      return;
    const generation = ++shareGenerationRef.current;
    const isCurrent = () =>
      !closedRef.current &&
      generation === shareGenerationRef.current &&
      displayRef.current.open &&
      displayRef.current.items === items &&
      displayRef.current.speechText === speechText;
    sharePendingRef.current = true;
    setIsSharing(true);
    setShareNotice('正在生成可分享图片…');
    try {
      const result = await onShare(items, { speechText, isCurrent });
      if (!isCurrent()) return;
      setShareNotice(
        (result && result.message) || '图片分享失败，当前沟通内容仍会保留。'
      );
    } catch (error) {
      if (isCurrent()) setShareNotice('图片分享失败，当前沟通内容仍会保留。');
    } finally {
      if (isCurrent()) {
        sharePendingRef.current = false;
        setIsSharing(false);
      }
    }
  }

  function handleClose() {
    if (closedRef.current) return;
    closedRef.current = true;
    invalidateShare();
    if (onStop) onStop();
    onClose();
  }

  function handleFeedback(feedback, event) {
    if (closedRef.current) return;
    if (feedback !== RECEIVER_PATIENT_FEEDBACK.repeatRequested) {
      closedRef.current = true;
      invalidateShare();
      if (onStop) onStop();
    }
    if (feedback === RECEIVER_PATIENT_FEEDBACK.notUnderstood) onFeedback(feedback, event);
    else onFeedback(feedback);
    if (feedback === RECEIVER_PATIENT_FEEDBACK.repeatRequested) {
      setSpeechFailed(false);
      if (segment) onReplay(segment.text);
      else onReplay();
    }
  }

  return (
    <FullScreenDialog open={open} onClose={handleClose} title={title}
      titleId={readOnly ? 'receiver-history-display-title' : 'receiver-live-display-title'} fullWidth
      buttons={!readOnly && onStop ? (
        <PatientActionButton
          action={PATIENT_ACTION_IDS.stop}
          className="CommunicationSupportPanel__receiverStop"
          color="inherit"
          variant="outlined"
          label="停止"
          ariaLabel="停止播报"
          onClick={onStop}
        />
      ) : undefined}>
      <FullScreenDialogContent className="CommunicationSupportPanel__displayScreen">
        <section className="CommunicationSupportPanel__reading" aria-label="原句与分段阅读">
          <p className="CommunicationSupportPanel__originalText">{speechText}</p>
          {historyNotice && <p role="status">{historyNotice}</p>}
          {historyActions && <div className="CommunicationSupportPanel__actions">{historyActions}</div>}
          {meaning.requiresAssistance && <p role="status">请伙伴辅助解释：{meaning.unresolvedMeaningItems.map(item => item.token).join('、')}。文字是原话参照，不表示已经理解。</p>}
          {onConfirmPlayback && (
            <PatientActionButton
              action={PATIENT_ACTION_IDS.confirm}
              label="确认并播报原句"
              ariaLabel="确认并播报原句"
              onClick={onConfirmPlayback}
            />
          )}
          <PatientActionButton action={PATIENT_ACTION_IDS.fullscreen}
            className="CommunicationSupportPanel__segmentToggle"
            label={segment ? '看整句' : '一段一段看'}
            ariaLabel={segment ? '返回完整原句和图片' : '按原文分段阅读'}
            disabled={!segment && !reading.canSegment}
            onClick={() => changeReading(segment ? null : 0)} />
          {!reading.canSegment && <p role="status">{reading.reason}</p>}
          {segment && <div className="CommunicationSupportPanel__actions">
            <p aria-live="polite">第 {segmentIndex + 1} / {reading.segments.length} 段：{segment.text}</p>
            <PatientActionButton action={PATIENT_ACTION_IDS.moveLeft} label="上一段" ariaLabel="上一段"
              disabled={segmentIndex === 0} onClick={() => changeReading(segmentIndex - 1)} />
            <PatientActionButton action={PATIENT_ACTION_IDS.moveRight} label="下一段" ariaLabel="下一段"
              disabled={segmentIndex === reading.segments.length - 1} onClick={() => changeReading(segmentIndex + 1)} />
          </div>}
        </section>
        {!readOnly && !segment && <TransferCue text={speechText} />}
        <div className="CommunicationSupportPanel__displayModes" role="group" aria-label="图序展示方式">
          <button type="button" aria-pressed={displayMode === 'all'} onClick={() => changeDisplayMode('all')}>完整图序</button>
          <button type="button" aria-pressed={displayMode === 'scroll'} onClick={() => changeDisplayMode('scroll')}>拖动查看</button>
        </div>
        <div
          className={`CommunicationSupportPanel__displayOverlay CommunicationSupportPanel__displayOverlay--${displayMode}`}
          role="list"
          aria-label={sequenceLabel}
          ref={trackRef}
          tabIndex={displayMode === 'scroll' ? 0 : undefined}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onLostPointerCapture={() => { dragRef.current = null; }}
          onDragStart={event => event.preventDefault()}
        >
          {visibleItems.map((item, index) => (
            <div
              className="CommunicationSupportPanel__displayItem"
              role="listitem"
              key={(item.id || item.label) + '-' + index}
            >
              {item.textOnly ? <div className="CommunicationSupportPanel__textReference"><strong>{item.label}</strong><p>尚未图示，请伙伴解释</p></div> : readOnly ? (
                <div className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--display Symbol">
                  <LocalSnapshotImage src={item.image} allowPackaged className="Symbol__image"
                    caption={<span className="Symbol__label">{item.label}</span>}
                    fallback={<div className="CommunicationSupportPanel__textReference">
                      <strong>{item.originalToken || item.label}</strong><p>本机图片暂不可读，请核对原词</p>
                    </div>} />
                </div>
              ) : <Symbol localOnly
                className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--display"
                image={item.image}
                mediaType={item.mediaType}
                video={item.video}
                videoAutoPlay={item.mediaType === 'video'}
                keyPath={item.keyPath}
                label={item.label}
                labelpos="Below"
              />}
            </div>
          ))}
        </div>
        {attributedItems.length > 0 && (
          <details className="CommunicationSupportPanel__displayAttribution">
            <summary>{attributionLabel}</summary>
            <ul>
              {attributedItems.map(item => (
                <li key={item.key}>
                  {item.label}：{item.details}
                </li>
              ))}
            </ul>
          </details>
        )}
        {onShare && (
          <section className="CommunicationSupportPanel__displayShare">
            <PatientActionButton
              action={PATIENT_ACTION_IDS.share}
              color="primary"
              variant="contained"
              onClick={handleShare}
              disabled={isSharing || !items.length}
              label={isSharing ? '生成中' : '分享整句'}
              ariaLabel={isSharing ? '正在生成可分享图片' : '分享整句'}
            />
            {shareNotice && <p role="status">{shareNotice}</p>}
          </section>
        )}
        {!readOnly && <section
          className="CommunicationSupportPanel__displayFeedback"
          aria-label={feedbackQuestion}
        >
          <p className="CommunicationSupportPanel__displayFeedbackQuestion">
            {feedbackQuestion}
          </p>
          <div className="CommunicationSupportPanel__displayFeedbackActions">
            <PatientActionButton
              action={PATIENT_ACTION_IDS.understood}
              className="CommunicationSupportPanel__feedbackButton CommunicationSupportPanel__feedbackButton--understood"
              onClick={() =>
                handleFeedback(RECEIVER_PATIENT_FEEDBACK.understood)
              }
              label={understoodLabel}
              ariaLabel={understoodLabel}
            />
            <PatientActionButton
              action={PATIENT_ACTION_IDS.notUnderstood}
              className="CommunicationSupportPanel__feedbackButton CommunicationSupportPanel__feedbackButton--notUnderstood"
              onClick={event =>
                handleFeedback(RECEIVER_PATIENT_FEEDBACK.notUnderstood, event)
              }
              label={notUnderstoodLabel}
              ariaLabel={notUnderstoodLabel}
            />
            <PatientActionButton
              action={PATIENT_ACTION_IDS.repeat}
              className="CommunicationSupportPanel__feedbackButton CommunicationSupportPanel__feedbackButton--repeat"
              onClick={() =>
                handleFeedback(RECEIVER_PATIENT_FEEDBACK.repeatRequested)
              }
              label={repeatRequestedLabel}
              ariaLabel={repeatRequestedLabel}
            />
          </div>
        </section>}
        {speechFailed && <p role="status">暂时无法播放声音，可让身边的人看图 <a className="CommunicationSupportPanel__soundLink" href="/settings/speech"><VolumeUpIcon aria-hidden="true" />声音设置</a><WeChatSpeechHint /></p>}
      </FullScreenDialogContent>
    </FullScreenDialog>
  );
}

ReceiverDisplay.propTypes = {
  readOnly: PropTypes.bool,
  historyNotice: PropTypes.string,
  historyActions: PropTypes.node,
  open: PropTypes.bool.isRequired,
  title: PropTypes.node.isRequired,
  items: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string,
      image: PropTypes.string,
      keyPath: PropTypes.string,
      label: PropTypes.string.isRequired
    })
  ).isRequired,
  feedbackQuestion: PropTypes.string.isRequired,
  understoodLabel: PropTypes.string.isRequired,
  notUnderstoodLabel: PropTypes.string.isRequired,
  repeatRequestedLabel: PropTypes.string.isRequired,
  sequenceLabel: PropTypes.string,
  attributionLabel: PropTypes.string,
  shareLabel: PropTypes.string,
  speechText: PropTypes.string,
  sequence: PropTypes.array,
  startSegmented: PropTypes.bool,
  onStop: PropTypes.func,
  onClose: PropTypes.func.isRequired,
  onFeedback: PropTypes.func.isRequired,
  onReplay: PropTypes.func.isRequired,
  onConfirmPlayback: PropTypes.func,
  onShare: PropTypes.func
};

ReceiverDisplay.defaultProps = {
  sequenceLabel: '按顺序排列的图片序列',
  attributionLabel: '图片来源与许可',
  shareLabel: '分享图片序列',
  speechText: '',
  onShare: null
};
