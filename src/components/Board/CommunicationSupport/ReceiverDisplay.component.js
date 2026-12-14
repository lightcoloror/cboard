import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildReceiverReading,
  getReceiverRetractedPictureIndices
} from '../../../common/communicationSupport/receiverReading';
import {
  buildReceiverMeaningAssessment,
  isReceiverPunctuation
} from '../../../common/communicationSupport/receiverContract';
import PropTypes from 'prop-types';
import UndoIcon from '@material-ui/icons/Undo';
import ViewModuleIcon from '@material-ui/icons/ViewModule';
import FormatListNumberedIcon from '@material-ui/icons/FormatListNumbered';
import FullScreenDialog, {
  FullScreenDialogContent
} from '../../UI/FullScreenDialog';
import Symbol from '../Symbol';
import { RECEIVER_PATIENT_FEEDBACK } from '../../../common/communicationSupport/receiverPatientFeedback';
import { formatPictogramAttribution } from '../../../common/communicationSupport/pictogramAttribution';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import PatientActionButton from './PatientActionButton.component';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import ReceiverChoice from './ReceiverChoice.component';
import {
  getReceiverChoiceOptions,
  getSplitHandQuestions,
  isStandaloneRecipientPrompt,
  POINTED_RECIPIENT
} from '../../../common/communicationSupport/receiverChoice';
import SplitHandChoice from './SplitHandChoice.component';
import ClauseBoardRenderer, {
  hasResolvedDistinctTransferStage
} from './ClauseBoardRenderer.component';
import {
  parseLocalClauseIr,
  shouldRenderSpatialGrammar,
  validateClauseIr
} from '../../../common/communicationSupport/clauseIr';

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
  originalInputText = '',
  sequence = [],
  startSegmented = false,
  readOnly = false,
  historyNotice,
  historyActions,
  onStop,
  onClose,
  onFeedback,
  onReplay,
  onShare,
  savedChoiceId,
  onRecordChoice
}) {
  const reading = buildReceiverReading(speechText, sequence, items);
  const retracted = getReceiverRetractedPictureIndices(
    reading,
    sequence,
    items
  );
  // Remove withdrawn media before any view or share action sees it. Keep
  // the original occurrence and wording available for source alignment.
  const displayItems = retracted.size
    ? items.map((item, index) =>
        retracted.has(index)
          ? {
              id: item.id,
              label: item.label,
              originalToken: item.originalToken,
              textOnly: true,
              retracted: true
            }
          : item
      )
    : items;
  const meaning = buildReceiverMeaningAssessment(
    speechText,
    items.map(item => ({
      token: item.label,
      tile: item.textOnly ? { textOnly: true } : { tile: item }
    }))
  );
  const clauseIr = parseLocalClauseIr(speechText, items, { sequence });
  const clauseValidation = validateClauseIr(speechText, clauseIr);
  const supportsSpatial =
    shouldRenderSpatialGrammar(clauseIr) &&
    clauseValidation.ok;
  const choiceOptions = retracted.size
    ? []
    : getReceiverChoiceOptions(speechText, items, originalInputText);
  const splitHands = retracted.size
    ? []
    : getSplitHandQuestions(speechText, items, originalInputText);
  const supportsChoice =
    choiceOptions.length > 0 && (readOnly || Boolean(onRecordChoice));
  const hasTransferConfirmationGap = meaning.unresolvedMeaningItems.some(
    item => item && item.reason === 'transfer-direction-needs-confirmation'
  );
  const hasConfirmedTransfers = hasResolvedDistinctTransferStage(
    clauseIr,
    displayItems
  );
  const defaultPreferSpatial =
    supportsSpatial &&
    !supportsChoice &&
    !hasTransferConfirmationGap &&
    hasConfirmedTransfers;
  const [preferSpatial, setPreferSpatial] = useState(defaultPreferSpatial);
  const [showChoiceSource, setShowChoiceSource] = useState(false);
  const [segmentIndex, setSegmentIndex] = useState(null);
  const segment = segmentIndex === null ? null : reading.segments[segmentIndex];
  const visibleItems = segment
    ? segment.itemIndices.map(index => displayItems[index])
    : displayItems;
  const showChoice = supportsChoice && !segment && !showChoiceSource;
  const showRecipientPrompt =
    !showChoice &&
    !segment &&
    (choiceOptions.some(option => option.id === POINTED_RECIPIENT.id) ||
      isStandaloneRecipientPrompt(speechText, originalInputText));
  const visibleMeaningGaps = showChoice
    ? meaning.unresolvedMeaningItems.filter(
        item => !/^(还是|還是|定[係系]?)$/u.test(item.token)
      )
    : meaning.unresolvedMeaningItems;
  const [isSharing, setIsSharing] = useState(false);
  const [shareNotice, setShareNotice] = useState('');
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
      setPreferSpatial(defaultPreferSpatial);
      setShowChoiceSource(false);
      setSegmentIndex(startSegmented && reading.canSegment ? 0 : null);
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
    .map((item, index) => ({
      key: `${item.id || item.label}-${index}`,
      label: readOnly ? item.originalToken || item.label : item.label,
      details: formatPictogramAttribution(item.attribution)
    }))
    .filter(item => item.details);

  useEffect(
    () => {
      const stopWhenHidden = () => {
        if (document.hidden && open && !closedRef.current) {
          if (onStop) onStop();
          invalidateShare();
          setIsSharing(false);
        }
      };
      document.addEventListener('visibilitychange', stopWhenHidden);
      return () =>
        document.removeEventListener('visibilitychange', stopWhenHidden);
    },
    [open, onStop, invalidateShare]
  );

  function changeReading(index) {
    if (onStop) onStop();
    invalidateShare();
    setIsSharing(false);
    setShareNotice('');
    setSegmentIndex(index);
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
      // Use the same occurrence positions as the view, not a global word replacement.
      const spans = reading.retractedSourceSpans || [];
      const marked = new Set();
      const shareItems = spans.length
        ? displayItems.flatMap((item, index) => {
            const { start, end } = sequence[index].sourceSpan;
            const span = spans.find(range => range.start < end && range.end > start);
            if (!span) return [item];
            if (marked.has(span)) return [];
            marked.add(span);
            return [{ label: '已撤回', textOnly: true, retracted: true }];
          })
        : displayItems;
      const shareText = Array.from(speechText || '');
      for (const { start, end } of [...spans].reverse()) {
        shareText.splice(start, end - start, '〔已撤回〕');
      }
      const result = await onShare(shareItems, {
        speechText: shareText.join(''),
        isCurrent
      });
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
    if (feedback === RECEIVER_PATIENT_FEEDBACK.notUnderstood)
      onFeedback(feedback, event);
    else onFeedback(feedback);
    if (feedback === RECEIVER_PATIENT_FEEDBACK.repeatRequested) {
      if (segment && !retracted.size) onReplay(segment.text);
      else onReplay();
    }
  }

  const hasOriginalInputNote = Boolean(
    originalInputText.trim() && originalInputText !== speechText
  );
  const hasDisabledSegmentNote = Boolean(!segment && !reading.canSegment);
  const hasReadingNotes =
    hasOriginalInputNote ||
    visibleMeaningGaps.length > 0 ||
    hasDisabledSegmentNote;
  const canShowSegmentToggle = Boolean(segment || reading.canSegment);
  const hasReadingControls = Boolean(
    historyActions ||
      canShowSegmentToggle ||
      (supportsChoice && !segment) ||
      (supportsSpatial && !supportsChoice && !segment)
  );

  return (
    <FullScreenDialog
      open={open}
      onClose={handleClose}
      title={title}
      titleId={
        readOnly
          ? 'receiver-history-display-title'
          : 'receiver-live-display-title'
      }
      fullWidth
      buttons={
        !readOnly && onStop ? (
          <PatientActionButton
            action={PATIENT_ACTION_IDS.stop}
            className="CommunicationSupportPanel__receiverStop"
            color="inherit"
            variant="outlined"
            label="停止"
            ariaLabel="停止播报"
            onClick={onStop}
          />
        ) : (
          undefined
        )
      }
    >
      <FullScreenDialogContent className="CommunicationSupportPanel__displayScreen">
        <section
          className="CommunicationSupportPanel__reading CommunicationSupportPanel__reading--compact"
          aria-label="原句与分段阅读"
        >
          <p className="CommunicationSupportPanel__originalText">
            {speechText}
          </p>
          {visibleMeaningGaps.length > 0 && (
            <p className="CommunicationSupportPanel__meaningGapPill">
              需伙伴解释：
              {visibleMeaningGaps.map(item => item.token).join('、')}
            </p>
          )}
          {historyNotice && <p role="status">{historyNotice}</p>}
          {hasReadingControls && (
            <div className="CommunicationSupportPanel__readingControls">
              {historyActions}
              {canShowSegmentToggle && (
                <PatientActionButton
                  action={PATIENT_ACTION_IDS.fullscreen}
                  label={segment ? '看整句' : '一段一段看'}
                  ariaLabel={segment ? '返回完整原句和图片' : '按原文分段阅读'}
                  onClick={() => changeReading(segment ? null : 0)}
                />
              )}
              {supportsChoice && !segment && (
                <button
                  type="button"
                  className="CommunicationSupportPanel__spatialToggle"
                  onClick={() => setShowChoiceSource(current => !current)}
                >
                  {showChoiceSource ? '查看图卡选择' : '查看原图序'}
                </button>
              )}
              {supportsSpatial && !supportsChoice && !segment && (
                <button
                  type="button"
                  className="CommunicationSupportPanel__spatialToggle"
                  onClick={() => {
                    changeReading(null);
                    setPreferSpatial(prev => !prev);
                  }}
                >
                  {preferSpatial ? <ViewModuleIcon /> : <FormatListNumberedIcon />}
                  {preferSpatial ? '切换平铺图序' : '按分步语法查看'}
                </button>
              )}
            </div>
          )}
          {segment && (
            <div className="CommunicationSupportPanel__actions">
              <p aria-live="polite">
                第 {segmentIndex + 1} / {reading.segments.length} 段：
                {segment.text}
                {visibleItems.some(item => item.retracted) && (
                  <span className="CommunicationSupportPanel__retractedPicture">
                    <UndoIcon /> 含撤回图卡
                  </span>
                )}
              </p>
              <PatientActionButton
                action={PATIENT_ACTION_IDS.moveLeft}
                label="上一段"
                ariaLabel="上一段"
                disabled={segmentIndex === 0}
                onClick={() => changeReading(segmentIndex - 1)}
              />
              <PatientActionButton
                action={PATIENT_ACTION_IDS.moveRight}
                label="下一段"
                ariaLabel="下一段"
                disabled={segmentIndex === reading.segments.length - 1}
                onClick={() => changeReading(segmentIndex + 1)}
              />
            </div>
          )}
        </section>
        {!segment &&
          splitHands.length === 2 &&
          (readOnly || onRecordChoice) && (
            <SplitHandChoice
              key={speechText}
              questions={splitHands}
              readOnly={readOnly}
              savedChoiceId={savedChoiceId}
              onRecord={id => !closedRef.current && onRecordChoice?.(id)}
            />
          )}
        {showChoice && (
          <ReceiverChoice
            key={speechText}
            options={choiceOptions}
            savedChoiceId={savedChoiceId}
            readOnly={readOnly}
            onRecord={optionId =>
              !closedRef.current && onRecordChoice?.(optionId)
            }
          />
        )}
        {supportsSpatial && !supportsChoice && preferSpatial && !segment && (
          <ClauseBoardRenderer clauseIr={clauseIr} items={visibleItems} />
        )}
        {showRecipientPrompt && (
          <figure
            className="CommunicationSupportPanel__recipientPrompt"
            aria-label="指认收水的人"
          >
            {POINTED_RECIPIENT.pictures.map((src, index) => (
              <LocalSnapshotImage
                key={src}
                allowPackaged
                src={src}
                alt={['水', '递给', '指一指', '谁'][index]}
              />
            ))}
            <figcaption>请说话者指出水要递给谁，再一起核对。</figcaption>
          </figure>
        )}
        <div
          className="CommunicationSupportPanel__displayOverlay"
          role="list"
          aria-label={sequenceLabel}
          tabIndex={0}
          hidden={
            showChoice ||
            Boolean(
              supportsSpatial && !supportsChoice && preferSpatial && !segment
            )
          }
        >
          {visibleItems.map((item, index) => (
            <div
              className={`CommunicationSupportPanel__displayItem${
                item.textOnly && isReceiverPunctuation(item.label)
                  ? ' CommunicationSupportPanel__displayItem--punctuation'
                  : ''
              }`}
              role="listitem"
              key={(item.id || item.label) + '-' + index}
            >
              {item.retracted ? (
                <span className="CommunicationSupportPanel__retractedPicture">
                  <UndoIcon />
                  已撤回
                </span>
              ) : item.textOnly ? (
                <div className="CommunicationSupportPanel__textReference">
                  <strong>{item.label}</strong>
                  {!isReceiverPunctuation(item.label) && (
                    <p>尚未图示，请伙伴解释</p>
                  )}
                </div>
              ) : readOnly ? (
                <div className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--display Symbol">
                  <LocalSnapshotImage
                    src={item.image}
                    allowPackaged
                    className="Symbol__image"
                    caption={
                      <span className="Symbol__label">{item.label}</span>
                    }
                    fallback={
                      <div className="CommunicationSupportPanel__textReference">
                        <strong>{item.originalToken || item.label}</strong>
                        <p>本机图片暂不可读，请核对原词</p>
                      </div>
                    }
                  />
                </div>
              ) : (
                <Symbol
                  localOnly
                  className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--display"
                  image={item.image}
                  mediaType={item.mediaType}
                  video={item.video}
                  videoAutoPlay={item.mediaType === 'video'}
                  keyPath={item.keyPath}
                  label={item.label}
                  labelpos="Below"
                />
              )}
            </div>
          ))}
        </div>
        {!readOnly && (
          <section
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
          </section>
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
        <details>
          <summary>图片来源与照护说明</summary>
          {hasReadingNotes && (
            <section
              className="CommunicationSupportPanel__readingNotes"
              aria-label="伙伴辅助说明"
            >
              {hasOriginalInputNote && (
                <p className="CommunicationSupportPanel__textReference">
                  伙伴核对原话「{originalInputText}」
                </p>
              )}
              {visibleMeaningGaps.length > 0 && (
                <p role="status">
                  请伙伴辅助解释：
                  {visibleMeaningGaps.map(item => item.token).join('、')}
                  。文字是原话参照，不表示已经理解。
                </p>
              )}
              {hasDisabledSegmentNote && (
                <>
                  <PatientActionButton
                    action={PATIENT_ACTION_IDS.fullscreen}
                    label="一段一段看"
                    ariaLabel="按原文分段阅读"
                    disabled
                    onClick={() => changeReading(0)}
                  />
                  <p role="status">{reading.reason}</p>
                </>
              )}
            </section>
          )}
          {attributedItems.length > 0 && (
            <section
              className="CommunicationSupportPanel__displayAttribution"
              aria-label={attributionLabel}
            >
              <strong>{attributionLabel}</strong>
              <ul>
                {attributedItems.map(item => (
                  <li key={item.key}>
                    {item.label}：{item.details}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </details>
      </FullScreenDialogContent>
    </FullScreenDialog>
  );
}

ReceiverDisplay.propTypes = {
  savedChoiceId: PropTypes.string,
  onRecordChoice: PropTypes.func,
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
  originalInputText: PropTypes.string,
  sequence: PropTypes.array,
  startSegmented: PropTypes.bool,
  onStop: PropTypes.func,
  onClose: PropTypes.func.isRequired,
  onFeedback: PropTypes.func.isRequired,
  onReplay: PropTypes.func.isRequired,
  onShare: PropTypes.func
};

ReceiverDisplay.defaultProps = {
  sequenceLabel: '按顺序排列的图片序列',
  attributionLabel: '图片来源与许可',
  shareLabel: '分享图片序列',
  speechText: '',
  onShare: null
};
