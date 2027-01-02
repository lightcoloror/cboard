import TransferCue from './TransferCue.component';
import { WeChatSpeechHint } from './WeChatGuidance';
import { pictureKeys, horizontalWheel } from '../pictureControls';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import useMediaQuery from '@material-ui/core/useMediaQuery';
import { AnimatedTileContext } from '../AnimatedTilePlayback';
import { buildReceiverReading, getReceiverRetraction } from '../../../common/communicationSupport/receiverReading';
import { getReceiverChoiceGroups } from '../../../common/communicationSupport/receiverChoice';
import { receiverQuestionKind, receiverStructuralToken } from '../../../common/communicationSupport/receiverSource';
import { buildReceiverMeaningAssessment, isReceiverPunctuation } from '../../../common/communicationSupport/receiverContract';
import PropTypes from 'prop-types';
import VolumeUpIcon from '@material-ui/icons/VolumeUp';
import GetAppIcon from '@material-ui/icons/GetApp';
import ClearIcon from '@material-ui/icons/Clear';
import AppsIcon from '@material-ui/icons/Apps';
import SwapHorizIcon from '@material-ui/icons/SwapHoriz';
import FilterCenterFocusIcon from '@material-ui/icons/FilterCenterFocus';
import ImageIcon from '@material-ui/icons/Image';
import {
  createReceiverSharePermission,
  getReceiverShareImageKind,
  projectReceiverShareItems
} from '../../../common/communicationSupport/receiverSharePrivacy';
import {
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES,
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT,
  applyExternalSharePrivateMediaPolicy,
  loadExternalSharePrivateMediaPolicy
} from '../../../common/communicationSupport/externalSharePrivateMediaPolicy';
import { usePictureSwipe, usePortraitViewport } from '../fullscreenPictureNavigation';
import { useScreenWakeLock } from '../../../common/communicationSupport/screenWakeLock';
import { attachExternalInputLifecycle, handleDialogInput } from '../externalInputGuard';
import { getBoardDialogTransitionDuration } from '../BoardMotionDialog';
import FullScreenDialog, {
  FullScreenDialogContent
} from '../../UI/FullScreenDialog';
import Symbol from '../Symbol';
import { RECEIVER_PATIENT_FEEDBACK } from '../../../common/communicationSupport/receiverPatientFeedback';
import { formatPictogramAttribution } from '../../../common/communicationSupport/pictogramAttribution';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import PatientActionButton from './PatientActionButton.component';
import PatientVisualIcon from './PatientVisualIcons';
import PatientPictogram from './PatientPictogram';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import ReceiverChoice from './ReceiverChoice.component';
import ClauseBoardRenderer from './ClauseBoardRenderer.component';
import {
  parseLocalClauseIr,
  shouldRenderSpatialGrammar,
  validateClauseIr
} from '../../../common/communicationSupport/clauseIr';
import {
  SPOTLIGHT_DRAG_THRESHOLD_PX,
  buildMeaningGroups,
  getNextSpotlightGroupIndex
} from '../../../common/communicationSupport/receiverSpotlight';

const WechatExportDialog = React.lazy(() =>
  import(/* webpackChunkName: "wechat-export" */ './WechatExportDialog.component')
);

const RECEIVER_ANIMATION_PLAY_MS = 3200;

function ReceiverAnimatedSymbol({
  itemKey,
  playing,
  reducedMotion,
  registerAnimatedItem,
  onReplayItem,
  repairMode,
  children
}) {
  const [registered, setRegistered] = useState(false);
  const registerMedia = useCallback(
    info => {
      setRegistered(true);
      const unregister = registerAnimatedItem(itemKey, info);
      return () => {
        setRegistered(false);
        unregister();
      };
    },
    [itemKey, registerAnimatedItem]
  );
  const contextValue = useMemo(
    () => ({ registerMedia, playing: !reducedMotion && playing }),
    [registerMedia, reducedMotion, playing]
  );
  const handleClick =
    registered && !repairMode && !reducedMotion
      ? event => {
          if (event.target?.closest?.('button, a, video')) return;
          onReplayItem(itemKey);
        }
      : undefined;
  return (
    <AnimatedTileContext.Provider value={contextValue}>
      <div
        className="CommunicationSupportPanel__animatedTileWrap"
        data-animated-registered={registered ? 'true' : undefined}
        data-animated-playing={registered && !reducedMotion && playing ? 'true' : 'false'}
        onClick={handleClick}
        role={handleClick ? 'button' : undefined}
        tabIndex={handleClick ? 0 : undefined}
        aria-label={handleClick ? '重播动图' : undefined}
        onKeyDown={
          handleClick
            ? event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onReplayItem(itemKey);
                }
              }
            : undefined
        }
      >
        {children}
      </div>
    </AnimatedTileContext.Provider>
  );
}

function UnresolvedPicture({ label, unavailable, showLabel = true }) {
  return (
    <div className="CommunicationSupportPanel__textReference" role="status">
      <PatientPictogram label={label} size={72} className="CommunicationSupportPanel__textCardSvg" />
      {showLabel && <strong>{label}</strong>}
      <p className="CommunicationSupportPanel__iconStatus">
        <PatientVisualIcon kind="explain" size={22} />
        <span>{unavailable ? '本机图片暂不可读，请伙伴核对原词' : '尚未图示，请伙伴解释'}</span>
      </p>
    </div>
  );
}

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
  hideShare = false,
  initialViewState = null,
  onRestoreConsumed,
  historyNotice,
  historyActions,
  answer,
  onAnswer,
  onStop,
  onEmergency,
  onOpenClarify,
  onClose,
  onFeedback,
  onRepairScope,
  onReplay,
  onConfirmPlayback,
  onShare
}) {
  const reading = buildReceiverReading(speechText, sequence, items);
  const meaning = buildReceiverMeaningAssessment(speechText, items.map((item, index) => ({
    token: sequence[index]?.originalToken || item.label, sourceSpan: sequence[index]?.sourceSpan,
    structural: item.structural, tile: item.textOnly ? { textOnly: true } : { tile: item }
  })));
  const retraction = getReceiverRetraction(speechText, sequence, items);
  const groups = getReceiverChoiceGroups(speechText, items);
  const questionKind = receiverQuestionKind(speechText);
  const [segmentIndex, setSegmentIndex] = useState(null);
  const segment = segmentIndex === null ? null : reading.segments[segmentIndex];
  const rowsByPictureIndex = new Map(sequence.flatMap(row => Number.isInteger(row.preparedOutputIndex)
    ? [[row.preparedOutputIndex, row]] : []));
  const visibleItems = (segment ? segment.itemIndices : items.map((_, index) => index))
    .map(index => ({ item: items[index], index, row: rowsByPictureIndex.size ? rowsByPictureIndex.get(index) : sequence[index] }))
    .filter(({ item, row }) => item && !item.structural &&
      (item.image === '/symbols/tuyujia/clause-pause.svg' || !isReceiverPunctuation(row?.originalToken || item.label)) &&
      !(item.textOnly && (groups.length || retraction) &&
        receiverStructuralToken(speechText, row?.originalToken || item.label, row?.sourceSpan?.start)));
  const [displayMode, setDisplayMode] = useState('all');
  const [pictureIndex, setPictureIndex] = useState(0);
  const [repairMode, setRepairMode] = useState(null);
  const [marked, setMarked] = useState([]);
  const [flipped, setFlipped] = useState(false);
  const [spotlightGroupIndex, setSpotlightGroupIndex] = useState(null);
  const spotlightPointerRef = useRef(null);
  const spotlight = useMemo(() => buildMeaningGroups(visibleItems), [
    visibleItems
  ]);
  const pictures = visibleItems.filter(({ item }) => item.image && !item.textOnly);
  const displayedItems = displayMode === 'single' ? pictures.slice(pictureIndex, pictureIndex + 1) : visibleItems;
  const sourceText = String(speechText || '');
  const sourcePoints = Array.from(sourceText);
  const leadingSpace = sourceText.length - sourceText.trimStart().length;
  const clauseItems = visibleItems.map(({ item, row }) => {
    const span = row?.sourceSpan;
    const sourceSpan = span?.offsetUnit === 'unicode-code-point' &&
      sourcePoints.slice(span.start, span.end).join('') === row.originalToken
      ? [
          sourcePoints.slice(0, span.start).join('').length - leadingSpace,
          sourcePoints.slice(0, span.end).join('').length - leadingSpace
        ]
      : null;
    return { ...item, originalToken: row?.originalToken || item.originalToken, clauseSourceSpan: sourceSpan };
  });
  // The B1 choice and correction flows own the scope of questions and repairs.
  const clauseIr = !segment && !retraction && !groups.length && !questionKind &&
    !/[？?]|[，,]不[，,]要/u.test(speechText)
    ? parseLocalClauseIr(speechText, clauseItems)
    : null;
  const supportsSpatial = shouldRenderSpatialGrammar(clauseIr) &&
    validateClauseIr(speechText, clauseIr).ok;
  const showSpatial = supportsSpatial && displayMode === 'spatial';
  const portrait = usePortraitViewport(open);
  const showSequence = displayMode === 'all' || displayMode === 'scroll';
  const swipeHandlers = usePictureSwipe(open && displayMode === 'single', offset =>
    stepPicture(flipped ? -offset : offset)
  );
  useScreenWakeLock(Boolean(open));
  const activeSpotlightGroup =
    !repairMode &&
    showSequence &&
    Number.isInteger(spotlightGroupIndex) &&
    spotlight.groups[spotlightGroupIndex]
      ? spotlight.groups[spotlightGroupIndex]
      : null;
  const trackRef = useRef(null);
  const screenRef = useRef(null);
  const dragRef = useRef(null);
  const [isSharing, setIsSharing] = useState(false);
  const [sharePreview, setSharePreview] = useState(null);
  const [privateSelections, setPrivateSelections] = useState([]);
  const [privateSharePolicy, setPrivateSharePolicy] = useState(
    loadExternalSharePrivateMediaPolicy
  );

  useEffect(() => {
    const syncPolicy = event => {
      setPrivateSharePolicy(
        event?.detail?.policy || loadExternalSharePrivateMediaPolicy()
      );
    };
    window.addEventListener(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT,
      syncPolicy
    );
    return () => {
      window.removeEventListener(
        EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT,
        syncPolicy
      );
    };
  }, []);
  const [shareNotice, setShareNotice] = useState('');
  const [showWechatExport, setShowWechatExport] = useState(false);
  const [speechFailed, setSpeechFailed] = useState(false);
  const prefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [animatedOrder, setAnimatedOrder] = useState([]);
  const [activeAnimatedKey, setActiveAnimatedKey] = useState(null);
  const [animatedSeqDone, setAnimatedSeqDone] = useState(false);
  const animatedTimerRef = useRef(null);
  const clearAnimatedTimer = useCallback(() => {
    if (animatedTimerRef.current !== null) {
      window.clearTimeout(animatedTimerRef.current);
      animatedTimerRef.current = null;
    }
  }, []);
  const registerAnimatedItem = useCallback(itemKey => {
    setAnimatedOrder(current =>
      current.includes(itemKey) ? current : [...current, itemKey]
    );
    return () => {
      setAnimatedOrder(current => current.filter(key => key !== itemKey));
    };
  }, []);
  const replayAnimatedItem = useCallback(
    itemKey => {
      if (prefersReducedMotion || repairMode) return;
      clearAnimatedTimer();
      setAnimatedSeqDone(true);
      setActiveAnimatedKey(itemKey);
      animatedTimerRef.current = window.setTimeout(() => {
        animatedTimerRef.current = null;
        setActiveAnimatedKey(current => (current === itemKey ? null : current));
      }, RECEIVER_ANIMATION_PLAY_MS);
    },
    [clearAnimatedTimer, prefersReducedMotion, repairMode]
  );
  useEffect(() => {
    clearAnimatedTimer();
    setAnimatedSeqDone(false);
    setActiveAnimatedKey(null);
    return clearAnimatedTimer;
  }, [open, displayMode, pictureIndex, segmentIndex, speechText, items, clearAnimatedTimer]);
  useEffect(() => {
    if (
      !open ||
      readOnly ||
      repairMode ||
      prefersReducedMotion ||
      animatedSeqDone ||
      !animatedOrder.length ||
      activeAnimatedKey !== null
    ) {
      return undefined;
    }
    const firstKey = animatedOrder[0];
    setActiveAnimatedKey(firstKey);
    return undefined;
  }, [
    open,
    readOnly,
    repairMode,
    prefersReducedMotion,
    animatedSeqDone,
    animatedOrder,
    activeAnimatedKey
  ]);
  useEffect(() => {
    if (
      !open ||
      readOnly ||
      repairMode ||
      prefersReducedMotion ||
      animatedSeqDone ||
      !activeAnimatedKey
    ) {
      return undefined;
    }
    clearAnimatedTimer();
    animatedTimerRef.current = window.setTimeout(() => {
      animatedTimerRef.current = null;
      const idx = animatedOrder.indexOf(activeAnimatedKey);
      const nextKey = idx >= 0 && idx + 1 < animatedOrder.length ? animatedOrder[idx + 1] : null;
      if (nextKey) {
        setActiveAnimatedKey(nextKey);
      } else {
        setAnimatedSeqDone(true);
        setActiveAnimatedKey(null);
      }
    }, RECEIVER_ANIMATION_PLAY_MS);
    return clearAnimatedTimer;
  }, [
    open,
    readOnly,
    repairMode,
    prefersReducedMotion,
    animatedSeqDone,
    activeAnimatedKey,
    animatedOrder,
    clearAnimatedTimer
  ]);
  useEffect(() => {
    if (!open) { setSpeechFailed(false); return undefined; }
    const handleFailure = event => setSpeechFailed(event.detail?.message ? event.detail : true);
    const handleSuccess = () => setSpeechFailed(false);
    window.addEventListener('tuyujia-speech-succeeded', handleSuccess);
    window.addEventListener('tuyujia-speech-failed', handleFailure);
    return () => {
      window.removeEventListener('tuyujia-speech-failed', handleFailure);
      window.removeEventListener('tuyujia-speech-succeeded', handleSuccess);
    };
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

  function closeSharePreview() {
    invalidateShare();
    setSharePreview(null);
    setPrivateSelections([]);
    setIsSharing(false);
  }

  useEffect(
    () => {
      closedRef.current = !open;
      invalidateShare();
      if (open && initialViewState) {
        setSegmentIndex(
          initialViewState.segmentIndex !== undefined
            ? initialViewState.segmentIndex
            : startSegmented && reading.canSegment
            ? 0
            : null
        );
        setDisplayMode(initialViewState.displayMode || 'all');
        setPictureIndex(
          Number.isInteger(initialViewState.pictureIndex)
            ? initialViewState.pictureIndex
            : 0
        );
        setRepairMode(initialViewState.repairMode || null);
        setMarked(
          Array.isArray(initialViewState.marked)
            ? initialViewState.marked.slice()
            : []
        );
        setFlipped(Boolean(initialViewState.flipped));
        if (
          trackRef.current &&
          Number.isFinite(initialViewState.scrollLeft)
        ) {
          trackRef.current.scrollLeft = initialViewState.scrollLeft;
        }
        if (
          screenRef.current &&
          Number.isFinite(initialViewState.screenScrollTop)
        ) {
          screenRef.current.scrollTop = initialViewState.screenScrollTop;
        }
        if (typeof onRestoreConsumed === 'function') {
          onRestoreConsumed();
        }
      } else {
        setSegmentIndex(startSegmented && reading.canSegment ? 0 : null);
        setDisplayMode('all');
        setPictureIndex(0);
        setRepairMode(null);
        setMarked([]);
        setSpotlightGroupIndex(null);
        setFlipped(false);
      }
      setSharePreview(null);
      setPrivateSelections([]);
      setIsSharing(false);
      setShareNotice('');
      setShowWechatExport(false);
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
    if (!open) return undefined;
    return attachExternalInputLifecycle({
      onSafeSuspend: reason => {
        onStop?.();
        if (reason !== 'hidden') return;
        invalidateShare();
        setSharePreview(null);
        setPrivateSelections([]);
        setIsSharing(false);
        setShareNotice('');
      }
    });
  }, [open, onStop, invalidateShare]);

  useEffect(() => {
    const el = screenRef.current;
    if (!open || !flipped || !el) return undefined;
    const handleWheel = event => {
      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      if (maxScroll <= 2) return;
      event.preventDefault();
      el.scrollTop = Math.min(maxScroll, Math.max(0, el.scrollTop - event.deltaY));
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [open, flipped]);

  function changeReading(index) {
    if (onStop) onStop();
    closeSharePreview();
    setShareNotice('');
    setSegmentIndex(index);
    if (displayMode === 'spatial' || displayMode === 'single') setDisplayMode('all');
  }

  function changeDisplayMode(mode) {
    if (mode === 'single') {
      if (onStop && !segment) onStop();
      setPictureIndex(0);
    }
    if (segment) changeReading(null);
    else {
      closeSharePreview();
      setShareNotice('');
    }
    setDisplayMode(mode);
    if (trackRef.current) trackRef.current.scrollLeft = 0;
    if (screenRef.current) screenRef.current.scrollTop = 0;
  }

  function startDrag(event) {
    if (displayMode !== 'scroll' || event.pointerType !== 'mouse' || event.button !== 0) return;
    const track = portrait ? screenRef.current : event.currentTarget;
    if (!track || (portrait ? track.scrollHeight <= track.clientHeight : track.scrollWidth <= track.clientWidth)) return;
    if (event.target?.closest?.('button, a, video')) return;
    dragRef.current = {
      pointerId: event.pointerId,
      track,
      position: portrait ? event.clientY : event.clientX,
      start: portrait ? track.scrollTop : track.scrollLeft
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const delta = drag.position - (portrait ? event.clientY : event.clientX);
    const next = drag.start + (flipped ? -delta : delta);
    if (portrait) drag.track.scrollTop = next;
    else drag.track.scrollLeft = next;
  }

  function isSharePreviewCurrent(preview) {
    const display = displayRef.current;
    return Boolean(
      preview &&
      !closedRef.current &&
      display.open &&
      preview.items === display.items &&
      preview.speechText === display.speechText &&
      preview.images.length === display.items.length &&
      preview.images.every((image, index) => display.items[index]?.image === image) &&
      preview.generation === shareGenerationRef.current
    );
  }

  const previewIsCurrent = isSharePreviewCurrent(sharePreview);
  const projectedItems = previewIsCurrent
    ? privateSharePolicy ===
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.replaceWithPublic
      ? applyExternalSharePrivateMediaPolicy(items, {
          policy: privateSharePolicy
        }).items
      : projectReceiverShareItems(
          items,
          privateSharePolicy ===
            EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.allowPrivate
            ? items
                .map((item, idx) =>
                  getReceiverShareImageKind(item) === 'private' ? idx : -1
                )
                .filter(idx => idx >= 0)
            : privateSelections
        )
    : [];

  function openSharePreview() {
    if (closedRef.current || !open || sharePendingRef.current) return;
    invalidateShare();
    const activePolicy = loadExternalSharePrivateMediaPolicy();
    setPrivateSharePolicy(activePolicy);
    setPrivateSelections(
      activePolicy === EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.allowPrivate
        ? items
            .map((item, idx) =>
              getReceiverShareImageKind(item) === 'private' ? idx : -1
            )
            .filter(idx => idx >= 0)
        : []
    );
    setShareNotice('');
    setSharePreview({
      items,
      speechText,
      images: items.map(item => item.image),
      generation: shareGenerationRef.current
    });
  }

  function togglePrivateSelection(index) {
    setPrivateSelections(selected => selected.includes(index)
      ? selected.filter(value => value !== index) : [...selected, index]);
  }

  async function handleShare(destination) {
    if (
      typeof onShare !== 'function' ||
      !open ||
      closedRef.current ||
      sharePendingRef.current ||
      !previewIsCurrent
    )
      return;
    let attemptActive = true;
    const isCurrent = () => attemptActive && isSharePreviewCurrent(sharePreview);
    sharePendingRef.current = true;
    setIsSharing(true);
    setShareNotice('正在生成可分享图片…');
    try {
      const effectivePrivateIndices =
        privateSharePolicy ===
        EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.allowPrivate
          ? items
              .map((item, idx) =>
                getReceiverShareImageKind(item) === 'private' ? idx : -1
              )
              .filter(idx => idx >= 0)
          : privateSharePolicy ===
            EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.askEachTime
          ? privateSelections
          : [];
      const permission = effectivePrivateIndices.length
        ? createReceiverSharePermission(
            items,
            effectivePrivateIndices,
            destination,
            isCurrent
          )
        : undefined;
      const result = await onShare(items, {
        speechText,
        isCurrent,
        destination,
        permission,
        privatePolicy: privateSharePolicy
      });
      if (!isCurrent()) return;
      setShareNotice(
        result?.message || '未能分享图片。可重试或下载。'
      );
      if (result?.ok || result?.cancelled) closeSharePreview();
    } catch (error) {
      if (isCurrent()) setShareNotice('未能分享图片。可重试或下载。');
    } finally {
      if (isCurrent()) {
        sharePendingRef.current = false;
        setIsSharing(false);
      }
      attemptActive = false;
    }
  }

  function handleClose() {
    if (closedRef.current) return;
    closedRef.current = true;
    closeSharePreview();
    if (onStop) onStop();
    onClose();
  }

  function saveReceiverAnswer(value) {
    if (value.rejected) {
      closeSharePreview();
      setShareNotice('');
    }
    return onAnswer(value);
  }

  useEffect(() => {
    setSpotlightGroupIndex(null);
  }, [displayMode, segmentIndex, repairMode, speechText]);

  function handleSpotlightPointerDown(event) {
    if (repairMode || !showSequence) return;
    spotlightPointerRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      dragged: false
    };
  }

  function handleSpotlightPointerMove(event) {
    const pointer = spotlightPointerRef.current;
    if (!pointer || pointer.pointerId !== event.pointerId || pointer.dragged) {
      return;
    }
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (Math.hypot(dx, dy) >= SPOTLIGHT_DRAG_THRESHOLD_PX) {
      pointer.dragged = true;
    }
  }

  function handleSpotlightItemToggle(event, itemIndex) {
    if (repairMode || !showSequence || closedRef.current) return;
    if (event?.target?.closest?.('button, a, video')) return;
    const pointer = spotlightPointerRef.current;
    spotlightPointerRef.current = null;
    if (pointer && pointer.dragged) return;
    const groupIdx = spotlight.itemIndexToGroup.get(itemIndex);
    if (!Number.isInteger(groupIdx)) return;
    setSpotlightGroupIndex(current =>
      current === groupIdx ? null : groupIdx
    );
  }

  function stepSpotlightGroup(delta) {
    if (!spotlight.groups.length) return;
    setSpotlightGroupIndex(current =>
      getNextSpotlightGroupIndex(current, delta, spotlight.groups.length)
    );
  }

  function handleReceiverInput(event) {
    if (
      !previewIsCurrent &&
      !repairMode &&
      !readOnly &&
      !closedRef.current &&
      activeSpotlightGroup
    ) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSpotlightGroupIndex(null);
        return;
      }
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const delta = event.key === 'ArrowLeft' ? -1 : 1;
        stepSpotlightGroup(flipped ? -delta : delta);
        return;
      }
    }
    if (!previewIsCurrent && !repairMode && !readOnly && !closedRef.current &&
        pictureKeys(event, pictures.length > 1 && (delta => {
          if (displayMode !== 'single') changeDisplayMode('single');
          stepPicture(flipped ? -delta : delta);
        }), () => segment ? onReplay(segment.text) : onReplay())) return;
    const canReject = !readOnly && !repairMode && displayMode !== 'single' &&
      onAnswer && groups.length > 0 && !answer?.rejected;
    handleDialogInput(event, {
      onBack: handleClose,
      onStop,
      onReject: canReject ? () => saveReceiverAnswer({ rejected: true }) : undefined
    });
  }

  function beginRepair(event) {
    if (!onRepairScope) {
      handleFeedback(RECEIVER_PATIENT_FEEDBACK.notUnderstood, event);
      return;
    }
    if (onStop && !segment) onStop();
    changeDisplayMode('all');
    setMarked([]);
    setRepairMode('scope');
  }

  function submitRepair(event, indices) {
    if (closedRef.current) return;
    closedRef.current = true;
    closeSharePreview();
    if (onStop) onStop();
    onRepairScope(indices, event);
  }

  function stepPicture(offset) {
    if (closedRef.current || pictureIndex + offset < 0 || pictureIndex + offset >= pictures.length) return;
    if (onStop) onStop();
    setPictureIndex(index => Math.max(0, Math.min(pictures.length - 1, index + offset)));
  }

  function handleFeedback(feedback, event) {
    if (closedRef.current) return;
    if (feedback !== RECEIVER_PATIENT_FEEDBACK.repeatRequested) {
      closedRef.current = true;
      closeSharePreview();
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

  const topButtons = !readOnly && (onStop || onEmergency) ? (
    <div className="CommunicationSupportPanel__receiverTopActions">
      {onStop && (
        <PatientActionButton
          action={PATIENT_ACTION_IDS.stop}
          className="CommunicationSupportPanel__receiverStop"
          color="inherit"
          variant="outlined"
          label="停止"
          ariaLabel="停止播报"
          onClick={onStop}
        />
      )}
      {onEmergency && (
        <button
          type="button"
          className="CommunicationSupportPanel__rxSosBtn"
          aria-label="紧急求助"
          onClick={() => {
            if (onStop) onStop();
            onEmergency();
          }}
        >
          <PatientVisualIcon kind="sos" size={20} />
          <span>求助</span>
        </button>
      )}
    </div>
  ) : undefined;

  const flipBar = (
    <div
      className={`CommunicationSupportPanel__displayFlipBar${flipped ? ' is-active' : ''}`}
      role="region"
      aria-label="面对面翻转控制"
    >
      <span className="CommunicationSupportPanel__displayFlipStatus">
        <PatientVisualIcon kind={flipped ? 'flip' : 'eye'} size={16} />
        <span>{flipped ? '已倒置给对面看' : '正向展示'}</span>
      </span>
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
  );

  const displayToolbar = (
    <div className="CommunicationSupportPanel__displayToolbar">
      {flipBar}
      {!repairMode && <div className="CommunicationSupportPanel__displayModes" role="group" aria-label="图序展示方式">
        <button type="button" aria-pressed={displayMode === 'all'} onClick={() => changeDisplayMode('all')}><PatientVisualIcon kind="gridAll" size={20} /><span>完整图序</span></button>
        <button type="button" aria-pressed={displayMode === 'scroll'} onClick={() => changeDisplayMode('scroll')}><SwapHorizIcon aria-hidden="true" /><span>拖动查看</span></button>
        <button type="button" aria-pressed={displayMode === 'single'} disabled={!pictures.length}
          onClick={() => changeDisplayMode('single')}><PatientVisualIcon kind="singleZoom" size={20} /><span>逐张放大</span></button>
        {supportsSpatial && <button type="button" aria-pressed={showSpatial}
          onClick={() => changeDisplayMode('spatial')}><PatientVisualIcon kind="structure" size={20} /><span>结构分步</span></button>}
      </div>}
      {displayMode === 'single' && <div className="CommunicationSupportPanel__actions" role="group" aria-label="逐张看图">
        <PatientActionButton action={PATIENT_ACTION_IDS.moveLeft} label="上一张" ariaLabel="上一张"
          disabled={pictureIndex === 0} onClick={() => stepPicture(-1)} />
        <span aria-live="polite">{pictureIndex + 1} / {pictures.length}</span>
        <span className="CommunicationSupportPanel__pictureProgress" aria-hidden="true">
          {pictures.map(({ index }, position) => (
            <span key={index} data-current={position === pictureIndex ? 'true' : undefined} />
          ))}
        </span>
        <PatientActionButton action={PATIENT_ACTION_IDS.moveRight} label="下一张" ariaLabel="下一张"
          disabled={pictureIndex + 1 >= pictures.length} onClick={() => stepPicture(1)} />
      </div>}
    </div>
  );

  return (
    <FullScreenDialog open={open} onClose={handleClose} onDialogKeyDown={handleReceiverInput} title={title}
      titleId={readOnly ? 'receiver-history-display-title' : 'receiver-live-display-title'} fullWidth
      transition="fade" transitionDuration={getBoardDialogTransitionDuration()}
      contentClassName={`CommunicationSupportPanel__displayViewport${flipped ? ' CommunicationSupportPanel__displayViewport--flipped' : ''}`}
      subHeader={displayToolbar}
      buttons={topButtons}>
      <FullScreenDialogContent className="CommunicationSupportPanel__displayScreen">
        <div className="CommunicationSupportPanel__displayScreenInner">
          <div
            className={`CommunicationSupportPanel__displayBody${showSequence && portrait ? ' CommunicationSupportPanel__displayBody--portrait' : ''}`}
            ref={screenRef}
            tabIndex={showSequence && portrait ? 0 : undefined}
            role={showSequence && portrait ? 'region' : undefined}
            aria-label={showSequence && portrait ? '图片和原话' : undefined}
          >
          {repairMode && <div className="CommunicationSupportPanel__actions" role="group" aria-label="没明白的范围">
            {repairMode === 'scope' ? <>
              <button type="button" className="CommunicationSupportPanel__repairScope"
                disabled={!pictures.length} onClick={() => setRepairMode('local')}>
                <FilterCenterFocusIcon aria-hidden="true" /><span>挑出不懂的图</span>
              </button>
              <button type="button" className="CommunicationSupportPanel__repairScope"
                onClick={event => submitRepair(event, null)}>
                <AppsIcon aria-hidden="true" /><span>全部没明白</span>
              </button>
            </> : <PatientActionButton action={PATIENT_ACTION_IDS.confirm}
              label="确认标记" ariaLabel="确认标记" disabled={!marked.length}
              onClick={event => submitRepair(event, marked)} />}
            {onOpenClarify && (
              <button
                type="button"
                className="CommunicationSupportPanel__clarifyLaunchBtn"
                onClick={() => {
                  if (onStop) onStop();
                  onOpenClarify({
                    source: 'rxDisplay',
                    items,
                    sentence: speechText,
                    preMarked: marked.slice(),
                    viewSnapshot: {
                      displayMode,
                      pictureIndex,
                      segmentIndex,
                      repairMode,
                      marked: marked.slice(),
                      flipped,
                      scrollLeft: trackRef.current?.scrollLeft || 0,
                      screenScrollTop: screenRef.current?.scrollTop || 0
                    }
                  });
                }}
              >
                <PatientVisualIcon kind="clarify" size={20} />
                <span>
                  {repairMode === 'local' && marked.length > 0
                    ? `带这 ${marked.length} 张进「一起澄清」专页`
                    : '进「一起澄清」双人专页'}
                </span>
              </button>
            )}
            <PatientActionButton action={PATIENT_ACTION_IDS.back} label="返回原句" ariaLabel="返回原句"
              onClick={() => { setRepairMode(null); setMarked([]); }} />
          </div>}
          {!previewIsCurrent && (
            <div>
              {showSpatial ? <ClauseBoardRenderer clauseIr={clauseIr} items={clauseItems} /> : <div
            className={`CommunicationSupportPanel__displayOverlay CommunicationSupportPanel__displayOverlay--${displayMode}${showSequence ? ` CommunicationSupportPanel__displayOverlay--${portrait ? 'portrait' : 'landscape'}` : ''}`}
            role="list"
            aria-label={sequenceLabel}
            ref={trackRef}
            onWheel={showSequence && !portrait ? horizontalWheel : undefined}
            tabIndex={showSequence && !portrait ? 0 : undefined}
            {...(displayMode === 'scroll' ? {
              onPointerDown: startDrag,
              onPointerMove: moveDrag,
              onLostPointerCapture: () => { dragRef.current = null; }
            } : swipeHandlers)}
            onDragStart={event => event.preventDefault()}
          >
            {displayedItems.map(({ item, index, row }) => {
              const sourceWord = row?.originalToken || item.originalToken || item.label;
              const groupIdx = spotlight.itemIndexToGroup.get(index);
              const isSpotlightInteractive =
                !repairMode && showSequence && Number.isInteger(groupIdx);
              const spotlightState =
                activeSpotlightGroup && isSpotlightInteractive
                  ? activeSpotlightGroup.groupIndex === groupIdx
                    ? 'active'
                    : 'dimmed'
                  : undefined;
              return (
                <div
                  className={
                    'CommunicationSupportPanel__displayItem' +
                    (retraction?.previous === index
                      ? ' CommunicationSupportPanel__displayItem--retracted'
                      : retraction?.next === index
                      ? ' CommunicationSupportPanel__displayItem--replacement'
                      : '') +
                    (item.image?.startsWith('/symbols/mulberry/tuyujia-b1-')
                      ? ' CommunicationSupportPanel__displayItem--relation'
                      : '') +
                    (spotlightState === 'active'
                      ? ' CommunicationSupportPanel__displayItem--spotlight'
                      : spotlightState === 'dimmed'
                      ? ' CommunicationSupportPanel__displayItem--dimmed'
                      : '')
                  }
                  style={item.image === '/symbols/tuyujia/clause-pause.svg' ? { width: '4rem', marginInline: '0.5rem' } : undefined}
                  data-picture-index={index}
                  data-spotlight-group={
                    isSpotlightInteractive ? groupIdx : undefined
                  }
                  data-spotlight={spotlightState}
                  data-receiver-status={retraction?.previous === index ? 'retracted' : retraction?.next === index ? 'replacement' : undefined}
                  role="listitem"
                  tabIndex={isSpotlightInteractive ? 0 : undefined}
                  onPointerDown={
                    isSpotlightInteractive
                      ? handleSpotlightPointerDown
                      : undefined
                  }
                  onPointerMove={
                    isSpotlightInteractive
                      ? handleSpotlightPointerMove
                      : undefined
                  }
                  onClick={
                    isSpotlightInteractive
                      ? event => handleSpotlightItemToggle(event, index)
                      : undefined
                  }
                  onKeyDown={
                    isSpotlightInteractive
                      ? event => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            if (event.target?.closest?.('button, a, video')) {
                              return;
                            }
                            event.preventDefault();
                            handleSpotlightItemToggle(event, index);
                          }
                        }
                      : undefined
                  }
                  key={(item.id || item.label) + '-' + index}
                >
                  {item.textOnly || (!item.image && !item.video) ? (
                    <UnresolvedPicture label={sourceWord} />
                  ) : readOnly ? (
                    <div className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--display Symbol">
                      <LocalSnapshotImage src={item.image} allowPackaged className="Symbol__image"
                        caption={<span className="Symbol__label">{item.label}</span>}
                        fallback={<UnresolvedPicture label={sourceWord} unavailable />} />
                    </div>
                  ) : (
                    <ReceiverAnimatedSymbol
                      itemKey={(item.id || item.label) + '-' + index}
                      playing={activeAnimatedKey === (item.id || item.label) + '-' + index}
                      reducedMotion={prefersReducedMotion}
                      registerAnimatedItem={registerAnimatedItem}
                      onReplayItem={replayAnimatedItem}
                      repairMode={Boolean(repairMode)}
                    >
                      <Symbol localOnly
                        className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--display"
                        image={item.image}
                        mediaType={item.mediaType}
                        video={item.video}
                        videoAutoPlay={!repairMode && displayMode !== 'single' && item.mediaType === 'video'}
                        keyPath={item.keyPath}
                        label={item.label}
                        labelpos="Below"
                        localImageFallback={<UnresolvedPicture label={sourceWord} unavailable showLabel={sourceWord !== item.label} />}
                      />
                    </ReceiverAnimatedSymbol>
                  )}
                  {repairMode === 'local' && item.image && !item.textOnly && (
                    <button type="button" className="CommunicationSupportPanel__markPicture"
                      aria-label={'第 ' + (pictures.findIndex(picture => picture.index === index) + 1) + ' 张：' + item.label + ' 没看懂'}
                      aria-pressed={marked.includes(index)}
                      onClick={() => setMarked(current => current.includes(index)
                        ? current.filter(value => value !== index) : [...current, index])}>
                      <span className="CommunicationSupportPanel__markBadge">
                        <PatientVisualIcon kind="confused" size={32} />
                        <span>不懂</span>
                      </span>
                    </button>
                  )}
                  {retraction?.previous === index && <span className="CommunicationSupportPanel__withdrawalLabel"><PatientVisualIcon kind="overturn" size={14} /><span>已撤回</span></span>}
                </div>
              );
            })}
          </div>}
            </div>
          )}
          {activeSpotlightGroup && (
            <div
              className="CommunicationSupportPanel__spotlightBar"
              data-testid="receiver-spotlight-controls"
              role="group"
              aria-label="意群聚光灯切换"
            >
              <span className="CommunicationSupportPanel__spotlightStatus">
                聚光聚焦：{activeSpotlightGroup.label}（
                {activeSpotlightGroup.groupIndex + 1} / {spotlight.groups.length}）
              </span>
              <div className="CommunicationSupportPanel__spotlightActions">
                <button
                  type="button"
                  disabled={activeSpotlightGroup.groupIndex <= 0}
                  onClick={() => stepSpotlightGroup(-1)}
                >
                  上一组
                </button>
                <button
                  type="button"
                  disabled={
                    activeSpotlightGroup.groupIndex + 1 >=
                    spotlight.groups.length
                  }
                  onClick={() => stepSpotlightGroup(1)}
                >
                  下一组
                </button>
                <button
                  type="button"
                  onClick={() => setSpotlightGroupIndex(null)}
                >
                  恢复全句
                </button>
              </div>
            </div>
          )}
          <section className="CommunicationSupportPanel__reading" aria-label="原句与分段阅读">
            <div className="CommunicationSupportPanel__readingHead">
              <p className="CommunicationSupportPanel__originalText">{speechText}</p>
            </div>
            {historyNotice && <p role="status" className="CommunicationSupportPanel__iconStatus"><PatientVisualIcon kind="info" size={18} /><span>{historyNotice}</span></p>}
            {historyActions && <div className="CommunicationSupportPanel__actions">{historyActions}</div>}
            {meaning.requiresAssistance && <p role="status" className="CommunicationSupportPanel__iconStatus"><PatientVisualIcon kind="warn" size={18} /><span>请伙伴辅助解释：{meaning.unresolvedMeaningItems.map(item => item.token).join('、')}。文字是原话参照，不表示已经理解。</span></p>}
            {!repairMode && displayMode !== 'single' && onConfirmPlayback && !answer?.rejected && (
              <PatientActionButton
                action={PATIENT_ACTION_IDS.confirm}
                label="确认并播报原句"
                ariaLabel="确认并播报原句"
                onClick={onConfirmPlayback}
              />
            )}
            {!repairMode && <><PatientActionButton action={PATIENT_ACTION_IDS.fullscreen}
              className="CommunicationSupportPanel__segmentToggle"
              label={segment ? '看整句' : '一段一段看'}
              ariaLabel={segment ? '返回完整原句和图片' : '按原文分段阅读'}
              disabled={!segment && !reading.canSegment}
              onClick={() => changeReading(segment ? null : 0)} />
            {!reading.canSegment && (
              <p role="status" className="CommunicationSupportPanel__iconStatus">
                <PatientVisualIcon kind="info" size={16} />
                <span>{reading.reason}</span>
              </p>
            )}
            {segment && <div className="CommunicationSupportPanel__actions">
              <p aria-live="polite" className="CommunicationSupportPanel__iconStatus">
                <PatientVisualIcon kind="cardsPair" size={16} />
                <span>第 {segmentIndex + 1} / {reading.segments.length} 段：{segment.text}</span>
              </p>
              <PatientActionButton action={PATIENT_ACTION_IDS.moveLeft} label="上一段" ariaLabel="上一段"
                disabled={segmentIndex === 0} onClick={() => changeReading(segmentIndex - 1)} />
              <PatientActionButton action={PATIENT_ACTION_IDS.moveRight} label="下一段" ariaLabel="下一段"
                disabled={segmentIndex === reading.segments.length - 1} onClick={() => changeReading(segmentIndex + 1)} />
            </div>}</>}
          </section>
          {!repairMode && !readOnly && !segment && !showSpatial && <TransferCue text={speechText} />}
          {questionKind === 'check' && <p role="status" className="CommunicationSupportPanel__iconStatus"><PatientVisualIcon kind="warn" size={18} /><span>请伙伴先核对否定的是哪一项，再请本人作答。</span></p>}
          {!retraction && /[，,]不[，,]要/u.test(speechText) &&
            <p role="status" className="CommunicationSupportPanel__iconStatus"><PatientVisualIcon kind="warn" size={18} /><span>请伙伴核对这次「不」指哪一张图。</span></p>}
          {open && !repairMode && displayMode !== 'single' && (readOnly || onAnswer) && <ReceiverChoice key={speechText}
            groups={groups} saved={answer} readOnly={readOnly}
            onSave={saveReceiverAnswer} />}
          {!repairMode && attributedItems.length > 0 && (
            <details className="CommunicationSupportPanel__displayAttribution">
              <summary className="CommunicationSupportPanel__iconStatus">
                <PatientVisualIcon kind="info" size={16} />
                <span>{attributionLabel}</span>
              </summary>
              <ul>
                {attributedItems.map(item => (
                  <li key={item.key}>
                    {item.label}：{item.details}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {!repairMode && displayMode !== 'single' && items.length > 0 && !answer?.rejected && (
            <div className="CommunicationSupportPanel__displayWechatExport">
              <button
                type="button"
                className="CommunicationSupportPanel__wechatExportBtn"
                onClick={() => setShowWechatExport(true)}
              >
                <ImageIcon aria-hidden="true" fontSize="small" />
                <span>导出微信图</span>
              </button>
            </div>
          )}
          {showWechatExport && (
            <React.Suspense fallback={null}>
              <WechatExportDialog
                open={showWechatExport}
                onClose={() => setShowWechatExport(false)}
                items={items}
                speechText={speechText}
              />
            </React.Suspense>
          )}
          {!hideShare && !repairMode && displayMode !== 'single' && onShare && !answer?.rejected && (
            <section className="CommunicationSupportPanel__displayShare">
              <PatientActionButton
                action={PATIENT_ACTION_IDS.share}
                color="primary"
                variant="contained"
                onClick={openSharePreview}
                disabled={isSharing || !items.length}
                label="分享整句"
                ariaLabel="分享整句"
              />
              {previewIsCurrent && (
                <section className="CommunicationSupportPanel__sharePreview" aria-label="分享和下载预览">
                  <PatientActionButton action={PATIENT_ACTION_IDS.back}
                    label="返回看原句" ariaLabel="返回看原句" onClick={closeSharePreview} />
                  <p>{speechText}</p>
                  <ol className="CommunicationSupportPanel__shareList">
                    {items.map((item, index) => {
                      const projected = projectedItems[index];
                      const kind = getReceiverShareImageKind(item);
                      const selected = privateSelections.includes(index);
                      return (
                        <li key={`${item.id || item.label}-preview-${index}`} className="CommunicationSupportPanel__shareItem">
                          <span className="CommunicationSupportPanel__shareItemLead">
                            {projected.image ? (
                              <img src={projected.image} alt="" width="44" height="44" />
                            ) : kind === 'private' ? (
                              <PatientVisualIcon kind="lock" size={24} className="CommunicationSupportPanel__shareItemSvg" />
                            ) : (
                              <PatientVisualIcon kind="textCard" size={24} className="CommunicationSupportPanel__shareItemSvg" />
                            )}
                            <span className="CommunicationSupportPanel__shareItemLabel">{item.label}</span>
                          </span>
                          {kind === 'private' && !selected && (
                            <span className="CommunicationSupportPanel__privatePlaceholder">
                              <PatientVisualIcon kind="lock" size={14} />
                              <span>私图隐藏</span>
                            </span>
                          )}
                          {kind === 'private' && (
                            <label className="CommunicationSupportPanel__privateConsent">
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={() => togglePrivateSelection(index)}
                                disabled={isSharing}
                              />
                              <span>本次带上<em>这张私图</em></span>
                            </label>
                          )}
                          {kind === 'hidden' && (
                            <span className="CommunicationSupportPanel__iconStatus">
                              <PatientVisualIcon kind="lock" size={14} />
                              <span>（图片许可待核对）</span>
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                  {projectedItems.some((item, index) => !item.image && items[index].image) && (
                    <p role="status" className="CommunicationSupportPanel__iconStatus">
                      <PatientVisualIcon kind="warn" size={16} />
                      <span>部分图片将隐藏。若只看文字认不清，请先返回核对。</span>
                    </p>
                  )}
                  <div className="CommunicationSupportPanel__actions">
                    <PatientActionButton
                      action={PATIENT_ACTION_IDS.share}
                      disabled={isSharing}
                      label="确认本次分享"
                      ariaLabel="确认本次分享"
                      onClick={() => handleShare('share')}
                    />
                    <PatientActionButton
                      action={PATIENT_ACTION_IDS.save}
                      actionIcon={GetAppIcon}
                      disabled={isSharing}
                      label="确认本次下载"
                      ariaLabel="确认本次下载"
                      onClick={() => handleShare('download')}
                    />
                    <PatientActionButton
                      action={PATIENT_ACTION_IDS.clear}
                      actionIcon={ClearIcon}
                      label="取消本次"
                      ariaLabel="取消本次"
                      onClick={() => {
                        closeSharePreview();
                        setShareNotice('已取消本次操作。');
                      }}
                    />
                  </div>
                </section>
              )}
              {shareNotice && (
                <p role="status" className="CommunicationSupportPanel__iconStatus">
                  <PatientVisualIcon kind="info" size={16} />
                  <span>{shareNotice}</span>
                </p>
              )}
            </section>
          )}
          {speechFailed && (
            <p role="status" className="CommunicationSupportPanel__iconStatus">
              <PatientVisualIcon kind="silentScreen" size={20} />
              <span>
                {speechFailed.message || '暂时无法播放声音，可让身边的人看图'}{' '}
                {speechFailed.suggestLogin && <span>{speechFailed.hint}{' '}</span>}
                <a className="CommunicationSupportPanel__soundLink" href="/settings/speech">
                  <VolumeUpIcon aria-hidden="true" />
                  {speechFailed.suggestEnableCloud ? '开启云端朗读' : '声音设置'}
                </a>
                <WeChatSpeechHint />
              </span>
            </p>
          )}
          </div>
          {!repairMode && !readOnly && <section
            className="CommunicationSupportPanel__displayFeedback"
            aria-label={feedbackQuestion}
          >
            <p className="CommunicationSupportPanel__displayFeedbackQuestion">
              <PatientVisualIcon kind="eye" size={22} />
              <span>{feedbackQuestion}</span>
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
                onClick={beginRepair}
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
                  disabled={answer?.rejected}
              />
            </div>
          </section>}
        </div>
      </FullScreenDialogContent>
    </FullScreenDialog>
  );
}

ReceiverDisplay.propTypes = {
  readOnly: PropTypes.bool,
  hideShare: PropTypes.bool,
  initialViewState: PropTypes.object,
  onRestoreConsumed: PropTypes.func,
  historyNotice: PropTypes.string,
  historyActions: PropTypes.node,
  answer: PropTypes.object,
  onAnswer: PropTypes.func,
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
  onEmergency: PropTypes.func,
  onOpenClarify: PropTypes.func,
  onClose: PropTypes.func.isRequired,
  onFeedback: PropTypes.func.isRequired,
  onRepairScope: PropTypes.func,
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
