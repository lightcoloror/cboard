import { consumeBoardOutput } from '../../ListenNumbers/boardReturnSnapshot';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import OriginalCardReview from './OriginalCardReview.component';
import {
  getCupTransferReview,
  getExpressionPictureChoices,
  getOrderedExpressionPictureChoices
} from '../../../common/communicationSupport/expressionPictureChoices';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import PropTypes from 'prop-types';
import { createPortal } from 'react-dom';
import ImageRepairControls from './ImageRepairControls.component';
import ExpressionSequenceSort from './ExpressionSequenceSort.component';
import { careErrorMessage } from '../../../common/communicationSupport/careErrors';
import {
  attachExpressionDraftRequest,
  hasResumableExpressionDraft
} from '../../../common/communicationSupport/expressionDraft';
import Button from '@material-ui/core/Button';
import AddPhotoAlternateOutlinedIcon from '@material-ui/icons/AddPhotoAlternateOutlined';
import PlayArrowIcon from '@material-ui/icons/PlayArrow';
import HistoryIcon from '@material-ui/icons/History';
import BookmarkBorderIcon from '@material-ui/icons/BookmarkBorder';
import { createCandidateAutoplayController } from '../../../common/communicationSupport/candidateAutoplay';
import {
  CANDIDATE_FEEDBACK,
  findExpressionCandidateFeedbackDraft,
  normalizeExpressionCandidates,
  toggleExpressionCandidateFeedback
} from '../../../common/communicationSupport/candidateFeedback';
import {
  applyOnlineExpressionClarifications,
  buildCommunicationAiSentenceRequest
} from '../../../common/communicationSupport/communicationAi';
import { buildExpressionClarificationChoices } from '../../../common/communicationSupport/phraseSuggestions';
import {
  COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES,
  getCommunicationEnhancementLimitScope
} from '../../../common/communicationSupport/communicationEnhancementError';
import {
  buildExpressionHistoryEntry,
  buildExpressionLoopState,
  buildPartnerExpressionLoopState,
  buildExpressionLoopStateFromSavedPhrase,
  buildExpressionOutputSignature,
  buildExpressionSavedPhraseEntry,
  moveExpressionOutputItem,
  persistExpressionHistoryEntry,
  removeExpressionOutputItem,
  selectExpressionCandidate
} from '../../../common/communicationSupport/expressionPipeline';
import {
  PICTOGRAM_SUGGESTION_MODES,
  buildExpressionPictogramSuggestions
} from '../../../common/communicationSupport/pictogramSuggestions';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import CommunicationPlaybackDialog from './CommunicationPlaybackDialog.component';
import PatientActionButton from './PatientActionButton.component';
import LifeContextFilter from './LifeContextFilter.component';
import { filterSavedPhrasesByLifeContext } from '../../../common/communicationSupport/savedPhraseManagement';

const DRAFT_SELECTION_SETTLE_MS = 2000;
const DRAFT_KEEP_SECONDS = 15;

const DEFAULT_COPY = {
  expressSectionTitle: '候选句播报',
  currentBoard: '当前板',
  noBoard: '未选择',
  currentOutput: '当前输出',
  rejectCandidates: '都不对',
  undoRejection: '撤销拒绝',
  candidatesRejected:
    '已停止这组候选。图片已保留，请调整图片，或撤销拒绝后手动选择。',
  rejectionSaveFailed:
    '本次已停止，但拒绝状态未能保存，重开页面可能丢失；请重试保存。',
  rejectionUndoFailed: '撤销未能保存，候选仍保持停止，请重试。',
  rejectionUndone: '已恢复候选，请手动选择；不会自动播报或再次调用 AI。',
  adjustOutput: '调整已选图片顺序',
  moveLeft: '左移',
  moveRight: '右移',
  removeSelected: '删除',
  selectSymbolsFirst: '请先选图',
  generateAndSpeak: '立即全部播报',
  stopSpeech: '停止播报',
  speechUnavailable: '当前语音引擎无法完成播报，候选句仍可继续使用。',
  replayAll: '全部重播',
  autoplayEnabled: '秒无操作后自动播报；触摸或滚动可取消。',
  autoplayDisabled: '自动播报已关闭，可手动选择一句或全部播报。',
  autoplayPaused: '当前不会自动播报，请手动选择一句或全部播报。',
  savePhrase: '收藏此句',
  phraseSaved: '已收藏',
  confirmExpression: '确认此句',
  expressionConfirmed: '已确认',
  expressionSaveFailed: '表达未能保存，图片和候选句已保留，请重试。',
  shareExpression: '分享此句',
  sharingExpression: '正在准备分享…',
  savedPhrasesTitle: '常用短句',
  savedPhrasesHint: '收藏独立保存，不随最近历史清除',
  quickPlay: '一键播报',
  reuse: '重用',
  playbackSpeaking: '正在播报',
  playbackReady: '可重播或完成',
  playbackReplay: '重播',
  playbackDone: '完成',
  noSavedPhrases: '还没有收藏的短句。',
  aiCandidates: '在线补充说法',
  aiGenerating: 'AI 生成中...',
  aiLoginRequired: '登录后可使用 AI 增强，当前继续使用本地规则。',
  aiUnavailable: '服务端尚未配置 AI，当前继续使用本地规则。',
  aiFailed: 'AI 服务暂时不可用，当前继续使用本地规则。',
  aiRateLimited: 'AI 增强请求较多，请稍后重试；当前继续使用本地候选句。',
  aiMonthlyQuota: '本月 AI 增强额度已用完，当前继续使用本地候选句。',
  aiApplied: '已补充在线说法。请一起核对，再选一句播报。',
  aiNoAlternatives: '没有找到需要补充的不同说法，当前表达已保留。',
  localApplied: '已生成本地候选句；点击一句播报，再确认或收藏。',
  candidateFeedbackUp: '有帮助',
  candidateFeedbackDown: '不符合',
  candidateFeedbackHint: '评价不会打断朗读；反馈会和这次表达一起保存。',
  candidateFeedbackSaved: '反馈已保存，并会纳入下次云同步。',
  candidateFeedbackLocal: '反馈已保存在本机，登录后可同步。',
  candidateFeedbackCancelled: '已取消这条反馈。',
  candidateFeedbackFailed: '反馈未能保存，请稍后重试。',
  recentPictograms: '最近使用',
  nextPictograms: '接下来可能需要',
  pictogramSuggestionsHint: '点一下直接加入当前图片序列'
};

function buildLocalExpression(output) {
  const local = buildPartnerExpressionLoopState(output, { localOnly: true });
  const choices = getExpressionPictureChoices(local.outputSnapshot);
  return choices.length
    ? {
        ...local,
        candidateSentences: choices.map(choice => choice.sentence),
        needsPartnerChoice: true,
        partnerSelected: false
      }
    : local;
}

function ExpressionPictureOptions({
  choices,
  selectedSentence,
  onSelect,
  actionPrompt,
  confirmed
}) {
  const [loaded, setLoaded] = useState([]);
  const [failed, setFailed] = useState(false);
  const ready =
    !failed &&
    loaded.length ===
      choices.reduce((count, choice) => count + choice.output.length, 0);
  return (
    <>
      {choices.map((choice, index) => (
        <div
          className="CommunicationSupportPanel__candidateRow"
          key={choice.sentence}
        >
          <button
            type="button"
            className={`CommunicationSupportPanel__candidate${
              selectedSentence === choice.sentence
                ? ' CommunicationSupportPanel__candidate--active'
                : ''
            }`}
            aria-label={actionPrompt || '图序 ' + (index + 1)}
            aria-pressed={selectedSentence === choice.sentence}
            disabled={!ready || confirmed}
            onClick={() => onSelect(index)}
          >
            <span
              className="CommunicationSupportPanel__waterOption"
              data-contrast-axis={choice.contrastAxis || ''}
              data-polarity={
                choice.clauseIr && choice.clauseIr.clauses[0]
                  ? choice.clauseIr.clauses[0].polarity
                  : 'affirmed'
              }
            >
              {choice.output.map((card, position) => (
                <img
                  key={card.id}
                  src={card.image}
                  alt=""
                  onError={() => setFailed(true)}
                  onLoad={event => {
                    const key = index + ':' + position;
                    if (event.currentTarget.naturalWidth)
                      setLoaded(previous =>
                        previous.includes(key) ? previous : [...previous, key]
                      );
                  }}
                />
              ))}
              {selectedSentence === choice.sentence && (
                <strong
                  aria-hidden="true"
                  className="CommunicationSupportPanel__pictureChoiceCheck"
                >
                  ✓
                </strong>
              )}
            </span>
          </button>
          <span className="CommunicationSupportPanel__waterOptionText">
            {choice.sentence}
          </span>
        </div>
      ))}
      {failed && (
        <p role="alert">图序还没加载完整，请从图片板补图或一起澄清。</p>
      )}
    </>
  );
}

ExpressionPictureOptions.propTypes = {
  confirmed: PropTypes.bool,
  actionPrompt: PropTypes.string,
  choices: PropTypes.array.isRequired,
  selectedSentence: PropTypes.string,
  onSelect: PropTypes.func.isRequired
};
ExpressionPictureOptions.defaultProps = {
  selectedSentence: '',
  actionPrompt: '',
  confirmed: false
};

function clearRejectedSelection(pipeline) {
  // The draft contract requires a valid index. It is not consent to row 0.
  return {
    ...pipeline,
    selectedIndex: 0,
    needsPartnerChoice: true,
    partnerSelected: false
  };
}

function restoreExpressionCandidateRows(pipeline, feedback, rejected) {
  // A refused group has no accepted row. Preserve every option for undo.
  if (rejected) return { pipeline: clearRejectedSelection(pipeline), feedback };
  const selected = pipeline.candidateSentences[pipeline.selectedIndex];
  const local = buildLocalExpression(pipeline.outputSnapshot);
  if (
    !pipeline.needsPartnerChoice &&
    pipeline.candidateProvider !== 'partner' &&
    local.needsPartnerChoice &&
    selected === local.candidateSentences[0]
  ) {
    const restored = { ...local, partnerSelected: false };
    return {
      pipeline: restored,
      feedback: normalizeExpressionCandidates([], restored.candidateSentences)
    };
  }
  if (
    pipeline.candidateSentences.length <= 1 ||
    (pipeline.isOfflineFallback === false && pipeline.needsPartnerChoice) ||
    (pipeline.needsPartnerChoice &&
      getOrderedExpressionPictureChoices(pipeline).length > 0)
  ) {
    return { pipeline, feedback };
  }
  // Restore the selected wording. It may include details only the partners
  // supplied, including in a text-only draft.
  const restored = {
    ...pipeline,
    candidateSentences: [selected],
    selectedIndex: 0
  };
  return {
    pipeline: restored,
    feedback: restored.candidateSentences.map(
      sentence =>
        feedback.find(entry => entry.sentence === sentence) || {
          sentence,
          feedback: null
        }
    )
  };
}

const SPEECH_COMPLETION_TIMEOUT_MS = 12000;

function SavedPhraseRow({
  item,
  onApply,
  onPlay,
  onView,
  playLabel,
  reuseLabel
}) {
  return (
    <div className="CommunicationSupportPanel__savedRow">
      <div className="CommunicationSupportPanel__savedContent">
        <div className="CommunicationSupportPanel__savedImages">
          {item.output.slice(0, 4).map((outputItem, index) =>
            outputItem.image ? (
              <LocalSnapshotImage
                className="CommunicationSupportPanel__savedImage"
                src={outputItem.image}
                alt=""
                allowPackaged
                fallback={
                  <span
                    className="CommunicationSupportPanel__meta"
                    role="status"
                  >
                    {outputItem.label || '图卡'} · 本机图片暂不可用
                  </span>
                }
                key={`${outputItem.id || outputItem.label}-${index}`}
              />
            ) : null
          )}
        </div>
        <div className="CommunicationSupportPanel__savedSentence">
          {item.sentence}
        </div>
        <div className="CommunicationSupportPanel__meta">
          {item.output.map(outputItem => outputItem.label).join(' / ')}
        </div>
      </div>
      <div className="CommunicationSupportPanel__savedActions">
        <Button size="small" onClick={() => onView(item)}>
          查看整句
        </Button>
        <Button
          color="primary"
          size="small"
          variant="contained"
          onClick={() => onPlay(item)}
        >
          {playLabel}
        </Button>
        <Button color="primary" size="small" onClick={() => onApply(item)}>
          {reuseLabel}
        </Button>
      </div>
    </div>
  );
}

function getAiFailureMessage(error, copy) {
  const code =
    error?.response?.data?.error?.code ||
    error?.response?.data?.code ||
    error?.code;
  if (
    code === 'AI_SENTENCE_NO_CLARIFICATIONS' ||
    code === 'AI_SENTENCE_MEANING_MISMATCH'
  ) {
    return copy.aiNoAlternatives;
  }
  const limitScope = getCommunicationEnhancementLimitScope(error);
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.month) {
    return copy.aiMonthlyQuota;
  }
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.minute) {
    return copy.aiRateLimited;
  }
  if (
    error?.response?.data?.code ||
    error?.response?.data?.error?.code ||
    error?.data?.code ||
    error?.code?.startsWith('AI_REQUEST_')
  )
    return careErrorMessage(error);
  const status = error && error.response && Number(error.response.status);
  if (status === 401 || status === 403) return copy.aiLoginRequired;
  if (status === 503) return copy.aiUnavailable;
  return copy.aiFailed;
}

SavedPhraseRow.propTypes = {
  item: PropTypes.shape({
    sentence: PropTypes.string.isRequired,
    output: PropTypes.arrayOf(PropTypes.object).isRequired
  }).isRequired,
  onApply: PropTypes.func.isRequired,
  onPlay: PropTypes.func.isRequired,
  playLabel: PropTypes.string.isRequired,
  reuseLabel: PropTypes.string.isRequired
};

export default function ExpressionLoopPanel({
  scopeKey,
  savedPhraseRequest,
  onSavedPhraseRequestHandled,
  output,
  boards,
  activeBoardId,
  activeBoardName,
  pictogramOrdering,
  savedPhrases,
  onApplyOutput,
  onPictogramUsed,
  onSpeak,
  onCancelSpeech,
  onSavePhrase,
  onAppendHistory,
  onSaveCandidateFeedbackDraft,
  onDiscardCandidateFeedbackDraft,
  candidateFeedbackDrafts,
  conversationSessionId,
  onUseSavedPhrase,
  onShareExpression,
  conversationContext,
  aiAvailable,
  aiUnavailableReason,
  aiContextKey,
  getAiContextKey,
  onGenerateAiSentences,
  candidateAutoplayDelaySeconds,
  candidateFeedbackSyncAvailable,
  expressionDraftService,
  allowLegacyOutput = true,
  active = true,
  onDraftConfirmed,
  onRejectClarification,
  partnerClarification = false,
  originalCardsFirst = false,
  latestConfirmedExpression,
  renderPictureSearch,
  outputBarVisible = false,
  expressionReviewHost,
  onContinueAddingPictures,
  copyOverrides
}) {
  const copy = { ...DEFAULT_COPY, ...(copyOverrides || {}) };
  const initialDraftRef = useRef(undefined);
  const draftLoadErrorRef = useRef('');
  if (initialDraftRef.current === undefined) {
    try {
      initialDraftRef.current = expressionDraftService
        ? expressionDraftService.load()
        : null;
    } catch (error) {
      initialDraftRef.current = null;
      draftLoadErrorRef.current = error.message;
    }
  }
  const initialDraft = initialDraftRef.current;
  const [repairSource, setRepairSource] = useState(null);
  const [partnerText, setPartnerText] = useState('');
  const preserveReturnRef = useRef(null);
  if (preserveReturnRef.current === null)
    preserveReturnRef.current = consumeBoardOutput(scopeKey, output);
  const clearInitialOutputRef = useRef(
    !preserveReturnRef.current &&
      Boolean(expressionDraftService && (initialDraft || !allowLegacyOutput))
  );
  const [storedDraft, setStoredDraft] = useState(initialDraft);
  const [waitingDraftId, setWaitingDraftId] = useState(null);
  const [draftCountdown, setDraftCountdown] = useState(null);
  const draftStartedRef = useRef(false);
  const [draftNotice, setDraftNotice] = useState(
    draftLoadErrorRef.current
      ? `上次表达暂时无法读取：${draftLoadErrorRef.current}。原存储未被改写。`
      : expressionDraftService &&
        !initialDraft &&
        !allowLegacyOutput &&
        output.length
      ? '旧输出无法确认所属档案，请重新选图。'
      : ''
  );
  const [draftSaveFailed, setDraftSaveFailed] = useState(
    Boolean(draftLoadErrorRef.current)
  );
  const [pendingAiRecovery, setPendingAiRecovery] = useState(null);
  const draftCompletedRef = useRef(initialDraft?.status === 'confirmed');
  const lastDraftSnapshotRef = useRef(null);
  const confirmPendingRef = useRef(false);
  const initialLoopStateRef = useRef(null);
  if (!initialLoopStateRef.current)
    initialLoopStateRef.current = buildLocalExpression(
      initialDraft || !allowLegacyOutput ? [] : output
    );
  const initialCandidateFeedbackDraftRef = useRef(undefined);
  if (initialCandidateFeedbackDraftRef.current === undefined) {
    initialCandidateFeedbackDraftRef.current = findExpressionCandidateFeedbackDraft(
      candidateFeedbackDrafts,
      {
        sessionId: conversationSessionId,
        outputSignature: initialLoopStateRef.current.outputSignature,
        candidateSentences: initialLoopStateRef.current.candidateSentences
      }
    );
  }
  const outputSignature = useMemo(
    () => buildExpressionOutputSignature(output),
    [output]
  );
  // Legacy feedback signatures contain only ID and label. Lifecycle checks
  // additionally include the ordered snapshots so same-name people never merge.
  const outputSnapshotKey = JSON.stringify(output);
  const pictogramSuggestions = useMemo(
    () =>
      buildExpressionPictogramSuggestions(boards, output, pictogramOrdering, {
        activeBoardId,
        limit: 6
      }),
    [activeBoardId, boards, output, pictogramOrdering]
  );
  const [loopState, setLoopState] = useState(() => initialLoopStateRef.current);
  const [showPictureTools, setShowPictureTools] = useState(false);
  const [showSentenceTools, setShowSentenceTools] = useState(false);
  const [cardStage, setCardStage] = useState('cards');
  const hasOriginalCards = originalCardsFirst && output.some(tile => tile.image);
  const [stopHasFocus, setStopHasFocus] = useState(false);
  const pictureDisclosureRef = useRef(null);
  const sentenceDisclosureRef = useRef(null);
  const sequenceEditorRef = useRef(null);
  const partnerWordingRef = useRef(null);
  const confirmationActionsRef = useRef(null);
  const continuePicturesRef = useRef(null);
  const pictureToolsRef = useRef(null);
  const confirmationStatusRef = useRef(null);
  const nextFocusRef = useRef(null);
  const originalWordsPending = useMemo(
    () => {
      if (
        !loopState.needsPartnerChoice ||
        loopState.candidateProvider === 'partner' ||
        getExpressionPictureChoices(loopState.outputSnapshot).some(
          choice => choice.sentence === loopState.candidateSentences[0]
        )
      )
        return false;
      const local = buildLocalExpression(loopState.outputSnapshot);
      return (
        local.needsPartnerChoice &&
        loopState.candidateSentences[0] === local.candidateSentences[0]
      );
    },
    [loopState]
  );
  const needsWording =
    loopState.needsPartnerChoice === true &&
    (!loopState.partnerSelected ||
      (originalWordsPending && loopState.selectedIndex === 0));
  const hasOnlyOriginalWords =
    originalWordsPending && loopState.candidateSentences.length === 1;
  const [candidatePhase, setCandidatePhase] = useState(() =>
    initialLoopStateRef.current.candidateSentences.length ? 'ready' : 'idle'
  );
  const [speechAvailable, setSpeechAvailable] = useState(true);
  const [pendingAutoplayDelayMs, setPendingAutoplayDelayMs] = useState(0);
  const [isSaved, setIsSaved] = useState(false);
  const [favoriteSaveError, setFavoriteSaveError] = useState('');
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [expressionConfirmError, setExpressionConfirmError] = useState('');
  const [isSharingExpression, setIsSharingExpression] = useState(false);
  const [expressionShareNotice, setExpressionShareNotice] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isPreparingPicture, setIsPreparingPicture] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const [candidateFeedbackEntries, setCandidateFeedbackEntries] = useState(() =>
    normalizeExpressionCandidates(
      initialCandidateFeedbackDraftRef.current
        ? initialCandidateFeedbackDraftRef.current.candidates
        : [],
      initialLoopStateRef.current.candidateSentences
    )
  );
  const [candidateFeedbackNotice, setCandidateFeedbackNotice] = useState('');
  const [candidatesRejected, setCandidatesRejected] = useState(
    Boolean(initialCandidateFeedbackDraftRef.current?.rejected)
  );
  const candidatesRejectedRef = useRef(candidatesRejected);
  const [playbackPhrase, setPlaybackPhrase] = useState(null);
  const [savedPlaybackNotice, setSavedPlaybackNotice] = useState('');
  const savedPlaybackPending = useRef(false);
  const savedPlaybackCounted = useRef(false);
  const savedRequestRef = useRef(null);
  const appliedSavedRef = useRef(null);
  const applySavedPending = useRef(false);
  const [replacedByReuse, setReplacedByReuse] = useState(null);
  const [reviewScrollNonce, setReviewScrollNonce] = useState(0);
  const [lifeContext, setLifeContext] = useState(null);
  const contextPhrases = filterSavedPhrasesByLifeContext(
    savedPhrases,
    lifeContext
  );
  const playRunRef = useRef(0);
  const aiRunRef = useRef(0);
  const aiPendingRef = useRef(false);
  const previousAiContextRef = useRef(aiContextKey);
  const speechWaitersRef = useRef(new Set());
  const cancelSpeechPlayback = useCallback(
    () => {
      speechWaitersRef.current.forEach(finish => finish(false));
      onCancelSpeech();
    },
    [onCancelSpeech]
  );
  const previousOutputSignatureRef = useRef(null);
  const previousOutputSnapshotRef = useRef(null);
  const previousConversationSessionRef = useRef(conversationSessionId);
  const previousAutoplayDelayRef = useRef(null);
  const candidateFeedbackDraftIdRef = useRef(
    initialCandidateFeedbackDraftRef.current
      ? initialCandidateFeedbackDraftRef.current.id
      : null
  );
  const playbackActiveRef = useRef(false);
  const loopStateRef = useRef(loopState);
  const autoplayPlayRef = useRef(null);
  const autoplayStopRef = useRef(null);
  const autoplayControllerRef = useRef(null);
  const shareRunRef = useRef(0);
  const sharePendingRef = useRef(false);
  const shareMountedRef = useRef(true);
  const shareContextRef = useRef(null);
  const restoredAutoplayPausedRef = useRef(clearInitialOutputRef.current);

  useEffect(
    () => {
      const request = nextFocusRef.current;
      if (!request) return;
      nextFocusRef.current = null;
      if (request.type === 'sequence') {
        const row = sequenceEditorRef.current?.children[request.index];
        const action = row?.querySelector(
          `[data-patient-action="${request.action}"]:not(:disabled)`
        );
        const alternate = row?.querySelector(
          '[data-patient-action="move-left"]:not(:disabled), [data-patient-action="move-right"]:not(:disabled)'
        );
        (action || alternate || pictureDisclosureRef.current)?.focus();
      } else if (request.type === 'confirm') {
        const confirm = confirmationActionsRef.current?.querySelector(
          '[data-patient-action="confirm"]:not(:disabled)'
        );
        (confirm || sentenceDisclosureRef.current)?.focus();
      } else if (request.type === 'confirmed') {
        (
          confirmationStatusRef.current || sentenceDisclosureRef.current
        )?.focus();
      } else if (request.type === 'wording') {
        (partnerWordingRef.current || sentenceDisclosureRef.current)?.focus();
      } else if (request.type === 'continue-pictures') {
        continuePicturesRef.current?.focus({ preventScroll: true });
      } else if (request.type === 'picture-tools') {
        pictureToolsRef.current?.focus();
      }
    },
    [
      output,
      loopState,
      isConfirmed,
      repairSource,
      candidatesRejected,
      showPictureTools
    ]
  );

  useEffect(
    () => {
      if (!reviewScrollNonce || !expressionReviewHost) return;
      const scroller = expressionReviewHost.closest?.(
        '.Board__communicationSupport'
      );
      if (scroller) scroller.scrollTop = 0;
    },
    [reviewScrollNonce, expressionReviewHost]
  );

  loopStateRef.current = loopState;
  shareContextRef.current = {
    outputSignature,
    outputSnapshotKey,
    conversationSessionId,
    candidateSentences: loopState.candidateSentences,
    selectedIndex: loopState.selectedIndex
  };

  const invalidateExpressionShare = useCallback(() => {
    shareRunRef.current += 1;
    sharePendingRef.current = false;
  }, []);
  const cancelExpressionShare = useCallback(
    () => {
      invalidateExpressionShare();
      setIsSharingExpression(false);
      setExpressionShareNotice('');
    },
    [invalidateExpressionShare]
  );

  useEffect(
    () => {
      shareMountedRef.current = true;
      cancelExpressionShare();
      return () => {
        shareMountedRef.current = false;
        invalidateExpressionShare();
      };
    },
    [
      outputSignature,
      outputSnapshotKey,
      conversationSessionId,
      loopState.candidateSentences,
      loopState.selectedIndex,
      cancelExpressionShare,
      invalidateExpressionShare
    ]
  );

  const discardCandidateFeedbackDraft = useCallback(
    () => {
      const draftId = candidateFeedbackDraftIdRef.current;
      if (draftId) onDiscardCandidateFeedbackDraft(draftId);
      candidateFeedbackDraftIdRef.current = null;
    },
    [onDiscardCandidateFeedbackDraft]
  );

  const resetCandidateFeedback = useCallback(
    nextState => {
      // Keep an explicit rejection attached to its old sequence for reopening.
      if (!candidatesRejectedRef.current) discardCandidateFeedbackDraft();
      candidateFeedbackDraftIdRef.current = null;
      candidatesRejectedRef.current = false;
      setCandidatesRejected(false);
      setCandidateFeedbackEntries(
        normalizeExpressionCandidates([], nextState.candidateSentences)
      );
      setCandidateFeedbackNotice('');
    },
    [discardCandidateFeedbackDraft]
  );

  if (!autoplayControllerRef.current) {
    autoplayControllerRef.current = createCandidateAutoplayController({
      setTimer: (callback, delay) => window.setTimeout(callback, delay),
      clearTimer: timeoutId => window.clearTimeout(timeoutId),
      playCandidates: candidateSentences =>
        autoplayPlayRef.current(candidateSentences),
      stopPlayback: () => autoplayStopRef.current(),
      onPendingChange: setPendingAutoplayDelayMs
    });
  }

  autoplayPlayRef.current = candidateSentences =>
    playCandidates({
      ...loopStateRef.current,
      candidateSentences,
      selectedIndex: 0
    });
  autoplayStopRef.current = stopPlaybackQueue;

  useEffect(() => {
    if (!expressionDraftService) return;
    // Redux's legacy output is not a second restore source. Clear its visible
    // copy until the person explicitly resumes this scope's ordered snapshot.
    if (clearInitialOutputRef.current && output.length) onApplyOutput([]);
    // This is a once-per-scope startup operation, not an output-change effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => {
      if (clearInitialOutputRef.current) {
        if (output.length) return;
        clearInitialOutputRef.current = false;
      }
      const outputChanged =
        previousOutputSnapshotRef.current !== outputSnapshotKey;
      const sessionChanged =
        previousConversationSessionRef.current !== conversationSessionId;
      const delayChanged =
        previousAutoplayDelayRef.current !== candidateAutoplayDelaySeconds;
      if (!outputChanged && !delayChanged && !sessionChanged) return;

      const isInitial = previousOutputSignatureRef.current === null;
      previousOutputSignatureRef.current = outputSignature;
      previousOutputSnapshotRef.current = outputSnapshotKey;
      previousConversationSessionRef.current = conversationSessionId;
      previousAutoplayDelayRef.current = candidateAutoplayDelaySeconds;
      const nextState = outputChanged
        ? buildLocalExpression(output)
        : loopStateRef.current;

      if (outputChanged || sessionChanged) setCardStage('cards');
      if (outputChanged) {
        if (!isInitial) {
          draftCompletedRef.current = false;
          restoredAutoplayPausedRef.current = false;
          setReplacedByReuse(null);
        }
        if (!isInitial) {
          if (playbackActiveRef.current) autoplayStopRef.current();
          else cancelSpeechPlayback();
        }
        aiRunRef.current += 1;
        aiPendingRef.current = false;
        setLoopState(nextState);
        setCandidatePhase(
          nextState.candidateSentences.length ? 'ready' : 'idle'
        );
        setSpeechAvailable(true);
        setIsSaved(false);
        setFavoriteSaveError('');
        setIsConfirmed(false);
        setExpressionConfirmError('');
        setIsSharingExpression(false);
        setExpressionShareNotice('');
        setIsGeneratingAi(false);
        setAiNotice('');
        setPendingAiRecovery(null);
        if (!isInitial) resetCandidateFeedback(nextState);
        const draft = findExpressionCandidateFeedbackDraft(
          candidateFeedbackDrafts,
          {
            sessionId: conversationSessionId,
            outputSignature,
            candidateSentences: nextState.candidateSentences
          }
        );
        candidateFeedbackDraftIdRef.current = draft?.id || null;
        candidatesRejectedRef.current = Boolean(draft?.rejected);
        setCandidatesRejected(candidatesRejectedRef.current);
        setCandidateFeedbackEntries(
          normalizeExpressionCandidates(
            draft?.candidates || [],
            nextState.candidateSentences
          )
        );
      }

      if (sessionChanged) {
        setRepairSource(null);
        setReplacedByReuse(null);
        aiRunRef.current += 1;
        aiPendingRef.current = false;
        cancelSpeechPlayback();
      }
      if (
        candidatesRejectedRef.current ||
        !active ||
        restoredAutoplayPausedRef.current ||
        hasOriginalCards ||
        sessionChanged ||
        nextState.needsPartnerChoice
      ) {
        autoplayControllerRef.current.cancel();
        return;
      }
      autoplayControllerRef.current.schedule(
        nextState.candidateSentences,
        candidateAutoplayDelaySeconds
      );
    },
    [
      candidateAutoplayDelaySeconds,
      candidateFeedbackDrafts,
      conversationSessionId,
      cancelSpeechPlayback,
      output,
      outputSignature,
      outputSnapshotKey,
      resetCandidateFeedback,
      hasOriginalCards,
      active,
      partnerClarification
    ]
  );

  useEffect(
    () => {
      if (
        !savedPhraseRequest ||
        savedRequestRef.current === savedPhraseRequest.requestId
      )
        return;
      savedRequestRef.current = savedPhraseRequest.requestId;
      if (savedPhraseRequest.mode === 'reuse')
        handleApplySavedPhrase(savedPhraseRequest.item);
      else if (savedPhraseRequest.mode === 'play')
        handlePlaySavedPhrase(savedPhraseRequest.item);
      else handleViewSavedPhrase(savedPhraseRequest.item);
      if (onSavedPhraseRequestHandled)
        onSavedPhraseRequestHandled(savedPhraseRequest.requestId);
    },
    // Reconcile this render's output first. An explicit full-sentence command
    // must not be overwritten by that same render's stale output props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [savedPhraseRequest]
  );

  function currentDraftSnapshot(extra = {}) {
    return {
      pipeline: loopStateRef.current,
      rejected: candidatesRejectedRef.current,
      candidateFeedbackEntries,
      ...(repairSource ? { repairSource } : {}),
      ...extra
    };
  }

  function saveLiveDraft(snapshot, options = {}) {
    if (
      !draftStartedRef.current &&
      !snapshot.pipeline.outputSnapshot.length &&
      !snapshot.pipeline.candidateSentences.length
    )
      return false;
    const deferPrevious =
      options.deferPrevious !== undefined
        ? options.deferPrevious
        : !draftStartedRef.current;
    const saved = expressionDraftService.save(snapshot, {
      ...options,
      deferPrevious
    });
    if (deferPrevious && !options.keepPrevious) {
      const deferred = saved?.recovery?.find(
        entry =>
          !entry.kept &&
          !storedDraft?.recovery?.some(
            prior => prior.draft.id === entry.draft.id
          )
      );
      if (deferred) setWaitingDraftId(deferred.draft.id);
    }
    draftStartedRef.current = true;
    setStoredDraft(saved);
    return saved;
  }

  function persistDraft(extra = {}, options = {}) {
    if (!expressionDraftService) return true;
    if (draftCompletedRef.current) return false;
    try {
      if (!saveLiveDraft(currentDraftSnapshot(extra), options)) {
        return !draftLoadErrorRef.current;
      }
      draftLoadErrorRef.current = '';
      lastDraftSnapshotRef.current = JSON.stringify(currentDraftSnapshot());
      setDraftSaveFailed(false);
      setDraftNotice('已保存到本机');
      return true;
    } catch (error) {
      setDraftSaveFailed(true);
      setDraftNotice(
        `本次修改尚未保存：${error.message}。当前内容已保留，请重试。`
      );
      return false;
    }
  }

  const draftSnapshotKey = JSON.stringify({
    pipeline: loopState,
    rejected: candidatesRejected,
    candidateFeedbackEntries,
    ...(repairSource ? { repairSource } : {})
  });
  useEffect(
    () => {
      if (
        !expressionDraftService ||
        draftCompletedRef.current ||
        previousOutputSnapshotRef.current !== outputSnapshotKey ||
        JSON.stringify(loopState.outputSnapshot) !== outputSnapshotKey
      )
        return;
      if (lastDraftSnapshotRef.current === draftSnapshotKey) return;
      persistDraft();
    },
    // Snapshot is the complete local payload; no network or playback here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draftSnapshotKey, outputSnapshotKey, expressionDraftService]
  );

  const recovery = storedDraft?.recovery || [];
  const waitingDraft = recovery.find(
    entry => entry.draft.id === waitingDraftId
  );
  const lastUnfinishedId =
    waitingDraft && !waitingDraft.kept ? waitingDraftId : null;
  const durableCurrentId =
    output.length &&
    JSON.stringify(storedDraft?.snapshot.pipeline.outputSnapshot) ===
      outputSnapshotKey
      ? storedDraft.id
      : null;
  const updateDraftRecovery = useCallback(
    (id, options) => {
      try {
        const saved = expressionDraftService.resolveRecovery(id, options);
        setStoredDraft(saved);
      } catch (error) {
        setDraftSaveFailed(true);
        setDraftNotice(`上次表达仍保留：${error.message}`);
      }
    },
    [expressionDraftService]
  );

  useEffect(
    () => {
      setDraftCountdown(null);
      if (!active || !durableCurrentId || !lastUnfinishedId || draftSaveFailed)
        return undefined;

      let settleTimer;
      let countdownTimer;
      function pause() {
        clearTimeout(settleTimer);
        clearInterval(countdownTimer);
        setDraftCountdown(null);
      }
      function schedule() {
        pause();
        if (document.hidden) return;
        settleTimer = setTimeout(() => {
          let remaining = DRAFT_KEEP_SECONDS;
          setDraftCountdown(remaining);
          countdownTimer = setInterval(() => {
            remaining -= 1;
            setDraftCountdown(remaining || null);
            if (remaining) return;
            clearInterval(countdownTimer);
            updateDraftRecovery(lastUnfinishedId, {
              keep: false,
              currentId: durableCurrentId,
              output: JSON.parse(outputSnapshotKey)
            });
          }, 1000);
        }, DRAFT_SELECTION_SETTLE_MS);
      }
      schedule();
      document.addEventListener('visibilitychange', schedule);
      return () => {
        clearTimeout(settleTimer);
        clearInterval(countdownTimer);
        document.removeEventListener('visibilitychange', schedule);
      };
    },
    [
      active,
      conversationSessionId,
      draftSaveFailed,
      durableCurrentId,
      lastUnfinishedId,
      outputSnapshotKey,
      updateDraftRecovery
    ]
  );

  useEffect(
    () => {
      const record = expressionDraftService?.getCurrent();
      const pending =
        draftStartedRef.current && record?.status === 'draft'
          ? record.snapshot.pendingAi || null
          : null;
      if (active) {
        if (expressionDraftService) setPendingAiRecovery(pending);
        return;
      }
      setCardStage('cards');
      autoplayControllerRef.current.cancel();
      playRunRef.current += 1;
      aiRunRef.current += 1;
      aiPendingRef.current = false;
      playbackActiveRef.current = false;
      invalidateExpressionShare();
      setIsSharingExpression(false);
      setExpressionShareNotice('');
      setIsGeneratingAi(false);
      setCandidatePhase(
        loopStateRef.current.candidateSentences.length ? 'done' : 'idle'
      );
      savedPlaybackPending.current = false;
      setPlaybackPhrase(null);
      if (expressionDraftService) setPendingAiRecovery(pending);
      cancelSpeechPlayback();
    },
    [
      active,
      cancelSpeechPlayback,
      invalidateExpressionShare,
      expressionDraftService
    ]
  );

  useEffect(
    () => {
      if (previousAiContextRef.current === aiContextKey) return;
      previousAiContextRef.current = aiContextKey;
      aiRunRef.current += 1;
      aiPendingRef.current = false;
      setIsGeneratingAi(false);
      autoplayControllerRef.current.cancel();
      playRunRef.current += 1;
      playbackActiveRef.current = false;
      invalidateExpressionShare();
      setIsSharingExpression(false);
      setExpressionShareNotice('');
      setCandidatePhase(
        loopStateRef.current.candidateSentences.length ? 'done' : 'idle'
      );
      savedPlaybackPending.current = false;
      setPlaybackPhrase(null);
      cancelSpeechPlayback();
    },
    [aiContextKey, invalidateExpressionShare, cancelSpeechPlayback]
  );

  function continueDraft(id) {
    if (output.length || loopStateRef.current.candidateSentences.length) return;
    let record;
    try {
      record = expressionDraftService.resume(id);
    } catch (error) {
      setDraftSaveFailed(true);
      setDraftNotice(`无法继续上次表达：${error.message}`);
      return;
    }
    const snapshot = record.snapshot;
    const restored = restoreExpressionCandidateRows(
      snapshot.pipeline,
      snapshot.candidateFeedbackEntries || [],
      snapshot.rejected
    );
    previousOutputSignatureRef.current = restored.pipeline.outputSignature;
    previousOutputSnapshotRef.current = JSON.stringify(
      restored.pipeline.outputSnapshot
    );
    previousConversationSessionRef.current = conversationSessionId;
    previousAutoplayDelayRef.current = candidateAutoplayDelaySeconds;
    cancelExpressionShare();
    handleStopPlayback();
    setLoopState(restored.pipeline);
    setRepairSource(snapshot.repairSource || null);
    loopStateRef.current = restored.pipeline;
    candidatesRejectedRef.current = Boolean(snapshot.rejected);
    setCandidatesRejected(Boolean(snapshot.rejected));
    setCandidateFeedbackEntries(restored.feedback);
    candidateFeedbackDraftIdRef.current =
      findExpressionCandidateFeedbackDraft(candidateFeedbackDrafts, {
        sessionId: conversationSessionId,
        outputSignature: snapshot.pipeline.outputSignature,
        candidateSentences: snapshot.pipeline.candidateSentences
      })?.id || null;
    setCandidatePhase(
      restored.pipeline.candidateSentences.length ? 'ready' : 'idle'
    );
    draftStartedRef.current = true;
    draftCompletedRef.current = false;
    clearInitialOutputRef.current = false;
    restoredAutoplayPausedRef.current = true;
    setWaitingDraftId(null);
    setReplacedByReuse(null);
    setStoredDraft(record);
    setPendingAiRecovery(snapshot.pendingAi || null);
    setDraftSaveFailed(false);
    onApplyOutput(restored.pipeline.outputSnapshot);
    setDraftNotice('已恢复上次表达；请主动选择、播报或确认，不会自动播放。');
  }

  function discardAndStart() {
    try {
      if (expressionDraftService)
        setStoredDraft(expressionDraftService.discard());
      const empty = buildExpressionLoopState([]);
      draftCompletedRef.current = false;
      previousOutputSignatureRef.current = empty.outputSignature;
      previousOutputSnapshotRef.current = '[]';
      restoredAutoplayPausedRef.current = true;
      loopStateRef.current = empty;
      setLoopState(empty);
      setRepairSource(null);
      candidatesRejectedRef.current = false;
      setCandidatesRejected(false);
      setCandidateFeedbackEntries([]);
      setPendingAiRecovery(null);
      setCandidatePhase('idle');
      setIsConfirmed(false);
      setReplacedByReuse(null);
      setDraftSaveFailed(false);
      onApplyOutput([]);
      setDraftNotice('已开始新表达；原图库、收藏和历史保持不变。');
    } catch (error) {
      setDraftNotice(`无法开始新表达：${error.message}。原草稿已保留。`);
      setDraftSaveFailed(true);
    }
  }

  useEffect(
    () => {
      return () => {
        autoplayControllerRef.current.cancel({
          stopActivePlayback: false
        });
        playRunRef.current += 1;
        aiRunRef.current += 1;
        playbackActiveRef.current = false;
        cancelSpeechPlayback();
      };
    },
    [cancelSpeechPlayback]
  );

  function speakSentence(sentence, playbackOutput = output) {
    return new Promise(resolve => {
      let completed = false;
      let timeoutId = null;
      const finish = success => {
        if (completed) {
          return;
        }

        completed = true;
        if (timeoutId !== null) {
          window.clearTimeout(timeoutId);
          speechWaitersRef.current.delete(finish);
        }
        resolve(success);
      };

      timeoutId = window.setTimeout(
        () => finish(false),
        SPEECH_COMPLETION_TIMEOUT_MS
      );
      speechWaitersRef.current.add(finish);

      try {
        const result = onSpeak(sentence, () => finish(true), playbackOutput);
        if (result && typeof result.catch === 'function') {
          result.catch(() => finish(false));
        }
      } catch (error) {
        finish(false);
      }
    });
  }

  async function playCandidates(state) {
    if (candidatesRejectedRef.current || !state.candidateSentences.length) {
      return;
    }

    cancelExpressionShare();
    const runId = playRunRef.current + 1;
    playRunRef.current = runId;
    playbackActiveRef.current = true;
    cancelSpeechPlayback();
    setCandidatePhase('playing');
    setSpeechAvailable(true);

    for (let index = 0; index < state.candidateSentences.length; index += 1) {
      if (playRunRef.current !== runId) {
        return;
      }

      setLoopState(current => selectExpressionCandidate(current, index));
      const success = await speakSentence(state.candidateSentences[index]);

      if (playRunRef.current !== runId) {
        return;
      }

      if (!success) {
        setSpeechAvailable(false);
      }
    }

    if (playRunRef.current === runId) {
      playbackActiveRef.current = false;
      setCandidatePhase('done');
    }
  }

  function stopPlaybackQueue() {
    savedPlaybackPending.current = false;
    if (!playbackActiveRef.current) return;
    playbackActiveRef.current = false;
    playRunRef.current += 1;
    cancelSpeechPlayback();
    setCandidatePhase(
      loopStateRef.current.candidateSentences.length ? 'done' : 'idle'
    );
  }

  function handlePatientInteraction(event) {
    // Leave the explicit stop button mounted until its own activation runs.
    if (
      event?.target?.closest?.(
        '[data-patient-action="stop"], [data-keep-expression-draft]'
      )
    )
      return;
    // Folding sentence tools during playback must leave the stop control usable.
    if (
      playbackActiveRef.current &&
      event?.target?.closest?.(
        'button[aria-controls="expression-sentence-tools"]'
      )
    )
      return;
    const cancelled = autoplayControllerRef.current.cancel({
      stopActivePlayback: false
    });
    if (cancelled.hadActive || playbackActiveRef.current) {
      stopPlaybackQueue();
    }
  }

  function handleEditedOutput(nextOutput) {
    if (nextOutput === output) return;
    cancelExpressionShare();
    autoplayControllerRef.current.cancel({
      stopActivePlayback: false
    });
    if (playbackActiveRef.current) stopPlaybackQueue();
    else cancelSpeechPlayback();
    onApplyOutput(nextOutput);
  }

  function handleMoveOutput(index, offset, event) {
    const nextOutput = moveExpressionOutputItem(output, index, offset);
    if (nextOutput !== output && event?.detail === 0) {
      nextFocusRef.current = {
        type: 'sequence',
        index: index + offset,
        action:
          offset < 0
            ? PATIENT_ACTION_IDS.moveLeft
            : PATIENT_ACTION_IDS.moveRight
      };
    }
    handleEditedOutput(nextOutput);
  }

  function repairOutputImage(index, tile) {
    const nextOutput = output.map((item, i) => (i === index ? tile : item));
    const nextState = {
      ...loopStateRef.current,
      outputSnapshot: nextOutput,
      outputSignature: buildExpressionOutputSignature(nextOutput)
    };
    try {
      if (expressionDraftService)
        saveLiveDraft(
          currentDraftSnapshot({ pipeline: nextState, pendingAi: null }),
          {
            startNew:
              expressionDraftService.getCurrent()?.status === 'confirmed'
          }
        );
    } catch (_) {
      setDraftSaveFailed(true);
      setDraftNotice('图片修改尚未保存，请重试确认。');
      return false;
    }
    cancelExpressionShare();
    cancelPendingAi();
    autoplayControllerRef.current.cancel();
    cancelSpeechPlayback();
    restoredAutoplayPausedRef.current = true;
    draftCompletedRef.current = false;
    previousOutputSnapshotRef.current = JSON.stringify(nextOutput);
    previousOutputSignatureRef.current = nextState.outputSignature;
    loopStateRef.current = nextState;
    setLoopState(nextState);
    setIsConfirmed(false);
    setIsSaved(false);
    setFavoriteSaveError('');
    onApplyOutput(nextOutput);
    return true;
  }

  function handleRemoveOutput(index, event) {
    const nextOutput = removeExpressionOutputItem(output, index);
    if (nextOutput !== output && event?.detail === 0) {
      nextFocusRef.current = {
        type: 'sequence',
        index: Math.min(index, nextOutput.length - 1),
        action: PATIENT_ACTION_IDS.remove
      };
    }
    handleEditedOutput(nextOutput);
  }

  function cancelPendingAi() {
    if (!aiPendingRef.current) return;
    aiRunRef.current += 1;
    aiPendingRef.current = false;
    setIsGeneratingAi(false);
  }

  function handleStopPlayback() {
    cancelPendingAi();
    autoplayControllerRef.current.cancel({
      stopActivePlayback: false
    });
    stopPlaybackQueue();
  }

  function changeCardStage(next) {
    cancelExpressionShare();
    handleStopPlayback();
    cancelSpeechPlayback();
    if (next !== 'check') {
      setShowSentenceTools(false);
      // A tentative click must not survive skipping or refusing the group.
      const current = loopStateRef.current;
      if (current.needsPartnerChoice && current.partnerSelected && !isConfirmed) {
        const cleared = { ...current, partnerSelected: false, selectedIndex: 0 };
        loopStateRef.current = cleared;
        setLoopState(cleared);
      }
    }
    setCardStage(next);
  }

  function handleRejectCandidates(event) {
    if (hasOriginalCards) changeCardStage('cards');
    if (!loopStateRef.current.candidateSentences.length) return;
    if (event?.detail === 0)
      nextFocusRef.current = { type: 'continue-pictures' };
    cancelExpressionShare();
    // Change the guard synchronously, before storage or a provider callback.
    candidatesRejectedRef.current = true;
    setCandidatesRejected(true);
    const cleared = clearRejectedSelection(loopStateRef.current);
    loopStateRef.current = cleared;
    setLoopState(cleared);
    handleStopPlayback();
    cancelSpeechPlayback();
    setIsConfirmed(false);
    draftCompletedRef.current = false;
    setIsSaved(false);
    setFavoriteSaveError('');
    setAiNotice('');
    setExpressionConfirmError('');
    setExpressionShareNotice('');
    // A confirmed history ID is not a pending-feedback ID. A failed rejection
    // save must not make undo try to delete the confirmed history record.
    if (isConfirmed) candidateFeedbackDraftIdRef.current = null;
    try {
      const draft = onSaveCandidateFeedbackDraft({
        ...(!isConfirmed && candidateFeedbackDraftIdRef.current
          ? { id: candidateFeedbackDraftIdRef.current }
          : {}),
        outputSignature: loopStateRef.current.outputSignature,
        candidates: candidateFeedbackEntries,
        rejected: true
      });
      if (!draft?.id) throw new Error('Rejection not saved');
      candidateFeedbackDraftIdRef.current = draft.id;
      setCandidateFeedbackNotice('');
    } catch (_) {
      setCandidateFeedbackNotice(copy.rejectionSaveFailed);
      return;
    }
    if (onRejectClarification)
      onRejectClarification(
        hasOriginalCards ? null : loopStateRef.current.candidateSentences.slice()
      );
  }

  function continueAddingPictures() {
    if (onContinueAddingPictures) {
      onContinueAddingPictures();
    } else if (showPictureTools) {
      pictureToolsRef.current?.focus();
    } else {
      nextFocusRef.current = { type: 'picture-tools' };
      setShowPictureTools(true);
    }
  }

  function handleUndoRejection() {
    if (!candidatesRejectedRef.current) return;
    handleStopPlayback();
    try {
      const id = candidateFeedbackDraftIdRef.current;
      if (id && onDiscardCandidateFeedbackDraft(id) === false)
        throw new Error('Rejection not removed');
    } catch (_) {
      setCandidateFeedbackNotice(copy.rejectionUndoFailed);
      return;
    }
    candidateFeedbackDraftIdRef.current = null;
    // Legacy feedback-only drafts can have no saved choice guard.
    const unselected = clearRejectedSelection(loopStateRef.current);
    loopStateRef.current = unselected;
    setLoopState(unselected);
    candidatesRejectedRef.current = false;
    setCandidatesRejected(false);
    if (onContinueAddingPictures && onRejectClarification)
      onRejectClarification(null);
    setCandidateFeedbackEntries(
      normalizeExpressionCandidates([], loopStateRef.current.candidateSentences)
    );
    setCandidateFeedbackNotice('');
    setAiNotice(copy.rejectionUndone);
    // No new request or autoplay schedule: undo only restores the choices.
  }

  function handleReplayAll() {
    if (
      candidatesRejectedRef.current ||
      loopStateRef.current.needsPartnerChoice
    )
      return;
    cancelPendingAi();
    autoplayControllerRef.current.cancel();
    setIsSaved(false);
    setFavoriteSaveError('');
    setExpressionConfirmError('');
    // Playback consumes the current set, including AI and restored favorites.
    // It must never regenerate templates or issue another AI request.
    return playCandidates({ ...loopStateRef.current, selectedIndex: 0 });
  }

  async function handlePlayOne(index, playApproved = false) {
    if (
      candidatesRejectedRef.current ||
      !loopState.candidateSentences[index] ||
      (index === 0 && originalWordsPending)
    ) {
      return;
    }

    cancelExpressionShare();
    cancelPendingAi();
    autoplayControllerRef.current.cancel();
    if (loopState.needsPartnerChoice && !playApproved) {
      setLoopState(current => selectExpressionCandidate(current, index));
      setExpressionConfirmError('');
      return;
    }
    const runId = playRunRef.current + 1;
    playRunRef.current = runId;
    playbackActiveRef.current = true;
    cancelSpeechPlayback();
    setLoopState(current => selectExpressionCandidate(current, index));
    setCandidatePhase('playing');
    setSpeechAvailable(true);
    setIsSaved(false);
    setFavoriteSaveError('');
    if (index !== loopState.selectedIndex) {
      setIsConfirmed(false);
      draftCompletedRef.current = false;
    }
    setExpressionConfirmError('');

    const success = await speakSentence(loopState.candidateSentences[index]);

    if (playRunRef.current === runId) {
      playbackActiveRef.current = false;
      setSpeechAvailable(success);
      setCandidatePhase('done');
    }
  }

  function handleSavePhrase() {
    if (candidatesRejectedRef.current || needsWording) return;
    cancelPendingAi();
    handlePatientInteraction();
    const entry = buildExpressionSavedPhraseEntry(loopState);

    if (!entry || isSaved) {
      return;
    }

    try {
      if (onSavePhrase(entry) === false) throw new Error('本次收藏尚未保存。');
      setFavoriteSaveError('');
      setIsSaved(true);
    } catch (error) {
      setFavoriteSaveError(
        `${error.message ||
          '常用语保存失败。'} 当前表达已保留，请整理后或稍后重试收藏。`
      );
    }
  }

  function handleConfirmExpression(event) {
    if (
      isPreparingPicture ||
      candidatesRejectedRef.current ||
      confirmPendingRef.current ||
      draftCompletedRef.current
    )
      return;
    if (needsWording) return;
    cancelPendingAi();
    handlePatientInteraction();
    const entry = buildExpressionHistoryEntry(
      loopState,
      candidateFeedbackEntries
    );

    if (!entry || isConfirmed) {
      return;
    }

    confirmPendingRef.current = true;
    let persisted;
    try {
      if (expressionDraftService && !persistDraft()) return;
      const finalEntry = {
        ...entry,
        ...(!expressionDraftService && candidateFeedbackDraftIdRef.current
          ? { id: candidateFeedbackDraftIdRef.current }
          : {}),
        sessionId: conversationSessionId,
        recordStatus: 'confirmed'
      };
      persisted = expressionDraftService
        ? expressionDraftService.confirm(finalEntry)
        : persistExpressionHistoryEntry(finalEntry, onAppendHistory);
    } catch (error) {
      setExpressionConfirmError(
        `${copy.expressionSaveFailed} ${error.message}`
      );
      return;
    } finally {
      confirmPendingRef.current = false;
    }
    if (!persisted) {
      setExpressionConfirmError(copy.expressionSaveFailed);
      return;
    }
    if (persisted && persisted.id) {
      candidateFeedbackDraftIdRef.current = persisted.id;
    }
    setExpressionConfirmError('');
    draftCompletedRef.current = true;
    if (event?.detail === 0) nextFocusRef.current = { type: 'confirmed' };
    setIsConfirmed(true);
    setRepairSource(null);
    setReplacedByReuse(null);
    if (onDraftConfirmed) onDraftConfirmed(persisted);
    if (expressionDraftService)
      setDraftNotice('已确认，上次未完成草稿已结束。');
  }

  function startExpressionRepair(event) {
    const original = latestConfirmedExpression;
    if (
      !expressionDraftService ||
      !original?.output?.length ||
      original.sessionId !== conversationSessionId
    )
      return;
    const source = {
      id: original.id,
      sessionId: original.sessionId,
      sentence: original.sentence
    };
    const next = {
      ...buildPartnerExpressionLoopState(original.output),
      candidateSentences: [source.sentence],
      needsPartnerChoice: true,
      partnerSelected: false
    };
    const entries = normalizeExpressionCandidates([], next.candidateSentences);
    try {
      saveLiveDraft(
        {
          pipeline: next,
          rejected: false,
          candidateFeedbackEntries: entries,
          repairSource: source
        },
        { startNew: true }
      );
    } catch (error) {
      setExpressionConfirmError(error.message);
      return;
    }
    cancelPendingAi();
    autoplayControllerRef.current.cancel();
    previousOutputSignatureRef.current = next.outputSignature;
    previousOutputSnapshotRef.current = JSON.stringify(next.outputSnapshot);
    clearInitialOutputRef.current = false;
    draftCompletedRef.current = false;
    restoredAutoplayPausedRef.current = true;
    if (event?.detail === 0) nextFocusRef.current = { type: 'wording' };
    loopStateRef.current = next;
    setLoopState(next);
    setRepairSource(source);
    setPartnerText('');
    setIsConfirmed(false);
    setCandidatePhase('ready');
    candidatesRejectedRef.current = false;
    candidateFeedbackDraftIdRef.current = null;
    setCandidatesRejected(false);
    setCandidateFeedbackEntries(entries);
    setExpressionConfirmError('');
    onApplyOutput(next.outputSnapshot);
  }

  function applyPartnerWording(event) {
    event.preventDefault();
    const sentence = partnerText.trim();
    if (!sentence || !output.length || isConfirmed) return;
    cancelPendingAi();
    autoplayControllerRef.current.cancel();
    const next = {
      ...buildPartnerExpressionLoopState(output),
      candidateSentences: [sentence],
      needsPartnerChoice: true,
      partnerSelected: true,
      candidateProvider: 'partner'
    };
    draftCompletedRef.current = false;
    candidatesRejectedRef.current = false;
    nextFocusRef.current = { type: 'confirm' };
    setCardStage('check');
    setCandidatesRejected(false);
    loopStateRef.current = next;
    setLoopState(next);
    resetCandidateFeedback(next);
    setCandidatePhase('ready');
    setPartnerText('');
    setExpressionConfirmError('');
  }

  async function handleShareExpression() {
    if (
      candidatesRejectedRef.current ||
      sharePendingRef.current ||
      needsWording ||
      !shareMountedRef.current ||
      loopState.outputSignature !== outputSignature
    )
      return;
    const sentence =
      loopState.candidateSentences[loopState.selectedIndex] || '';
    if (!sentence || typeof onShareExpression !== 'function') return;

    const runId = ++shareRunRef.current;
    const isCurrent = () =>
      shareMountedRef.current &&
      !candidatesRejectedRef.current &&
      shareRunRef.current === runId &&
      shareContextRef.current.outputSignature === outputSignature &&
      shareContextRef.current.outputSnapshotKey === outputSnapshotKey &&
      shareContextRef.current.conversationSessionId === conversationSessionId &&
      shareContextRef.current.candidateSentences ===
        loopState.candidateSentences &&
      shareContextRef.current.selectedIndex === loopState.selectedIndex;
    if (!isCurrent()) return;
    sharePendingRef.current = true;
    // Sharing is an explicit choice: freeze the chosen candidate for keyboard
    // activation too, without regenerating text or starting speech.
    cancelPendingAi();
    handlePatientInteraction();
    setIsSharingExpression(true);
    setExpressionShareNotice(copy.sharingExpression);
    try {
      const result = await onShareExpression(sentence, { isCurrent });
      if (!isCurrent()) return;
      setExpressionShareNotice(
        (result && result.message) || '当前环境无法完成分享，表达内容仍会保留。'
      );
    } catch (error) {
      if (isCurrent())
        setExpressionShareNotice('当前环境无法完成分享，表达内容仍会保留。');
    } finally {
      if (isCurrent()) {
        sharePendingRef.current = false;
        setIsSharingExpression(false);
      }
    }
  }

  function handleCandidateFeedback(candidateIndex, feedback) {
    if (candidatesRejectedRef.current) return;
    const next = toggleExpressionCandidateFeedback(
      candidateFeedbackEntries,
      candidateIndex,
      feedback
    );
    setCandidateFeedbackEntries(next);

    const entry = buildExpressionHistoryEntry(loopState, next);
    if (!entry) return;

    if (isConfirmed) {
      const persisted = persistExpressionHistoryEntry(
        {
          ...entry,
          ...(candidateFeedbackDraftIdRef.current
            ? { id: candidateFeedbackDraftIdRef.current }
            : {}),
          recordStatus: 'confirmed'
        },
        onAppendHistory
      );
      if (persisted && persisted.id) {
        candidateFeedbackDraftIdRef.current = persisted.id;
        setCandidateFeedbackNotice(
          candidateFeedbackSyncAvailable
            ? copy.candidateFeedbackSaved
            : copy.candidateFeedbackLocal
        );
      } else {
        setCandidateFeedbackNotice(copy.candidateFeedbackFailed);
      }
      return;
    }

    if (!next.some(candidate => candidate.feedback)) {
      discardCandidateFeedbackDraft();
      setCandidateFeedbackNotice(copy.candidateFeedbackCancelled);
      return;
    }

    const draft = onSaveCandidateFeedbackDraft({
      ...(candidateFeedbackDraftIdRef.current
        ? { id: candidateFeedbackDraftIdRef.current }
        : {}),
      outputSignature: loopState.outputSignature,
      candidates: next
    });
    if (draft && draft.id) {
      candidateFeedbackDraftIdRef.current = draft.id;
      setCandidateFeedbackNotice(
        candidateFeedbackSyncAvailable
          ? copy.candidateFeedbackSaved
          : copy.candidateFeedbackLocal
      );
    } else {
      setCandidateFeedbackNotice(copy.candidateFeedbackFailed);
    }
  }

  function handleApplySavedPhrase(item) {
    if (applySavedPending.current) return;
    applySavedPending.current = true;
    Promise.resolve().then(() => {
      applySavedPending.current = false;
    });
    const key = JSON.stringify([item.id, item.sentence, item.output]);
    const startsNewExpression =
      draftCompletedRef.current ||
      expressionDraftService?.getCurrent()?.status === 'confirmed';
    if (
      !startsNewExpression &&
      appliedSavedRef.current === key &&
      loopStateRef.current.candidateSentences[0] === item.sentence &&
      outputSignature === buildExpressionOutputSignature(item.output)
    )
      return;
    // Reusing the same rejected sequence first requires an explicit undo.
    if (
      candidatesRejectedRef.current &&
      buildExpressionOutputSignature(item.output) === outputSignature
    )
      return;
    const hasUnfinishedExpression =
      !startsNewExpression &&
      (output.length > 0 || loopStateRef.current.candidateSentences.length > 0);
    const priorSnapshot = hasUnfinishedExpression
      ? JSON.parse(JSON.stringify(currentDraftSnapshot()))
      : null;
    const nextState = buildExpressionLoopStateFromSavedPhrase(item, undefined, {
      localOnly: true
    });
    const nextFeedbackEntries = normalizeExpressionCandidates(
      [],
      nextState.candidateSentences
    );
    const nextDraftSnapshot = {
      pipeline: nextState,
      rejected: false,
      candidateFeedbackEntries: nextFeedbackEntries,
      pendingAi: null
    };
    let deferredDraftId = null;
    if (
      expressionDraftService &&
      (startsNewExpression || hasUnfinishedExpression)
    ) {
      try {
        if (hasUnfinishedExpression) {
          const currentRecord = expressionDraftService.getCurrent();
          if (
            !hasResumableExpressionDraft(currentRecord) ||
            !draftStartedRef.current ||
            draftSaveFailed
          ) {
            saveLiveDraft(priorSnapshot);
          }
          const priorDraftId = expressionDraftService.getCurrent()?.id || null;
          const saved = saveLiveDraft(nextDraftSnapshot, {
            startNew: true,
            deferPrevious: true,
            keepPrevious: true
          });
          deferredDraftId =
            saved?.recovery?.find(entry => entry.draft.id === priorDraftId)
              ?.draft.id || null;
        } else {
          // An identical reviewed snapshot is a new expression only after the
          // prior confirmation finished. Persist it before changing the UI;
          // snapshot equality must not retain the completed draft or AI ticket.
          saveLiveDraft(nextDraftSnapshot, { startNew: true });
        }
      } catch (error) {
        setExpressionConfirmError(
          '新表达暂时未能保存到本机，原内容已保留，请重试载入。'
        );
        return;
      }
      lastDraftSnapshotRef.current = JSON.stringify({
        pipeline: nextState,
        rejected: false,
        candidateFeedbackEntries: nextFeedbackEntries
      });
      setDraftSaveFailed(false);
      setDraftNotice('已保存到本机');
      setPendingAiRecovery(null);
    }
    cancelExpressionShare();
    cancelPendingAi();
    handlePatientInteraction();

    autoplayControllerRef.current.cancel();
    cancelSpeechPlayback();
    onApplyOutput(item.output);
    previousOutputSignatureRef.current = nextState.outputSignature;
    previousOutputSnapshotRef.current = JSON.stringify(item.output);
    draftCompletedRef.current = false;
    restoredAutoplayPausedRef.current = true;
    loopStateRef.current = nextState;
    setLoopState(nextState);
    setRepairSource(null);
    resetCandidateFeedback(nextState);
    setCandidatePhase('ready');
    setSpeechAvailable(true);
    setIsSaved(true);
    setIsConfirmed(false);
    setExpressionConfirmError('');
    appliedSavedRef.current = key;
    setReplacedByReuse(
      hasUnfinishedExpression
        ? { draftId: deferredDraftId, snapshot: priorSnapshot }
        : null
    );
    setReviewScrollNonce(value => value + 1);
    onUseSavedPhrase(item);
  }

  function handleUndoSavedPhraseReuse() {
    if (!replacedByReuse) return;
    let snapshot = replacedByReuse.snapshot;
    if (expressionDraftService && replacedByReuse.draftId) {
      try {
        const restoredRecord = expressionDraftService.resume(
          replacedByReuse.draftId,
          { dropCurrent: true }
        );
        setStoredDraft(restoredRecord);
        snapshot = restoredRecord.snapshot;
      } catch (error) {
        setExpressionConfirmError(`暂时无法恢复替换前的图序：${error.message}`);
        return;
      }
    }
    const restored = restoreExpressionCandidateRows(
      snapshot.pipeline,
      snapshot.candidateFeedbackEntries || [],
      snapshot.rejected
    );
    previousOutputSignatureRef.current = restored.pipeline.outputSignature;
    previousOutputSnapshotRef.current = JSON.stringify(
      restored.pipeline.outputSnapshot
    );
    appliedSavedRef.current = null;
    cancelExpressionShare();
    cancelPendingAi();
    handleStopPlayback();
    setLoopState(restored.pipeline);
    setRepairSource(snapshot.repairSource || null);
    loopStateRef.current = restored.pipeline;
    candidatesRejectedRef.current = Boolean(snapshot.rejected);
    setCandidatesRejected(Boolean(snapshot.rejected));
    setCandidateFeedbackEntries(restored.feedback);
    const nextDraftId =
      findExpressionCandidateFeedbackDraft(candidateFeedbackDrafts, {
        sessionId: conversationSessionId,
        outputSignature: restored.pipeline.outputSignature,
        candidateSentences: restored.pipeline.candidateSentences
      })?.id || null;
    if (
      candidateFeedbackDraftIdRef.current &&
      candidateFeedbackDraftIdRef.current !== nextDraftId
    ) {
      onDiscardCandidateFeedbackDraft(candidateFeedbackDraftIdRef.current);
    }
    candidateFeedbackDraftIdRef.current = nextDraftId;
    setCandidatePhase(
      restored.pipeline.candidateSentences.length ? 'ready' : 'idle'
    );
    draftStartedRef.current = true;
    draftCompletedRef.current = false;
    restoredAutoplayPausedRef.current = true;
    setPendingAiRecovery(snapshot.pendingAi || null);
    setIsSaved(false);
    setFavoriteSaveError('');
    setIsConfirmed(false);
    setExpressionConfirmError('');
    setDraftSaveFailed(false);
    lastDraftSnapshotRef.current = JSON.stringify({
      pipeline: restored.pipeline,
      rejected: Boolean(snapshot.rejected),
      candidateFeedbackEntries: restored.feedback,
      ...(snapshot.repairSource ? { repairSource: snapshot.repairSource } : {})
    });
    onApplyOutput(restored.pipeline.outputSnapshot);
    setReplacedByReuse(null);
    setReviewScrollNonce(value => value + 1);
    setDraftNotice('已恢复替换前的图序。');
  }

  async function playSavedPhrase(item, options = {}) {
    if (savedPlaybackPending.current) return;
    const sentence = String((item && item.sentence) || '').trim();
    if (!sentence) return;

    autoplayControllerRef.current.cancel({
      stopActivePlayback: false
    });
    if (playbackActiveRef.current) stopPlaybackQueue();
    else cancelSpeechPlayback();

    const runId = playRunRef.current + 1;
    playRunRef.current = runId;
    playbackActiveRef.current = true;
    savedPlaybackPending.current = true;
    if (options.showDialog) {
      setPlaybackPhrase(item);
      savedPlaybackCounted.current = false;
    }
    setSavedPlaybackNotice('正在播报整句…');
    setCandidatePhase('playing');
    setSpeechAvailable(true);

    const success = await speakSentence(sentence, item.output || []);
    if (playRunRef.current === runId) {
      savedPlaybackPending.current = false;
      playbackActiveRef.current = false;
      setSpeechAvailable(success);
      setSavedPlaybackNotice(
        success ? '播报完成，可重听或返回。' : '播报未完成，原句和图片仍保留。'
      );
      if (success && !savedPlaybackCounted.current) {
        savedPlaybackCounted.current = true;
        onUseSavedPhrase(item);
      }
      setCandidatePhase(
        loopStateRef.current.candidateSentences.length ? 'done' : 'idle'
      );
    }
  }

  function handlePlaySavedPhrase(item) {
    return playSavedPhrase(item, {
      showDialog: true,
      recordUsage: true
    });
  }

  function handleReplaySavedPhrase() {
    return playSavedPhrase(playbackPhrase);
  }

  function handleViewSavedPhrase(item) {
    cancelExpressionShare();
    cancelPendingAi();
    handlePatientInteraction();
    autoplayControllerRef.current.cancel();
    stopPlaybackQueue();
    savedPlaybackPending.current = false;
    savedPlaybackCounted.current = false;
    setPlaybackPhrase(item);
    setSavedPlaybackNotice('仅查看，点击“播报整句”才会播放。');
  }

  function handleCloseSavedPhrasePlayback() {
    savedPlaybackPending.current = false;
    savedPlaybackCounted.current = false;
    autoplayControllerRef.current.cancel({
      stopActivePlayback: false
    });
    if (playbackActiveRef.current) stopPlaybackQueue();
    else cancelSpeechPlayback();
    setPlaybackPhrase(null);
  }

  async function handleGenerateAiCandidates(forceOnline = false) {
    if (
      isPreparingPicture ||
      candidatesRejectedRef.current ||
      !output.length ||
      aiPendingRef.current
    )
      return;
    const startNewDraft = draftCompletedRef.current;
    cancelExpressionShare();
    autoplayControllerRef.current.cancel();
    stopPlaybackQueue();
    if (
      (partnerClarification && !forceOnline && !pendingAiRecovery) ||
      !aiAvailable ||
      typeof onGenerateAiSentences !== 'function'
    ) {
      const nextState = buildLocalExpression(output);
      draftCompletedRef.current = false;
      setLoopState(nextState);
      resetCandidateFeedback(nextState);
      setCandidatePhase('ready');
      setIsSaved(false);
      setFavoriteSaveError('');
      setIsConfirmed(false);
      setExpressionConfirmError('');
      setAiNotice(
        partnerClarification ? '已按当前图卡生成本地说法。' : copy.localApplied
      );
      if (!nextState.needsPartnerChoice)
        autoplayControllerRef.current.schedule(
          nextState.candidateSentences,
          candidateAutoplayDelaySeconds
        );
      return;
    }

    const local = buildLocalExpression(output);
    let request = buildCommunicationAiSentenceRequest({
      output,
      boards,
      candidateMode: 'clarification',
      context: conversationContext
    });
    if (
      !pendingAiRecovery &&
      process.env.REACT_APP_CARE_PICTURE_CANDIDATES === 'true' &&
      (getOrderedExpressionPictureChoices(local).length > 0 ||
        request.pictogramLabels.join(' ') === '我 水') &&
      !request.context.clarificationHint
    ) {
      setAiNotice('当前上文不足以在线排序，可以先看已有图序或继续澄清。');
      return;
    }
    if (
      !pendingAiRecovery &&
      !buildExpressionClarificationChoices(request.pictogramLabels).length
    ) {
      setAiNotice(copy.aiNoAlternatives);
      return;
    }
    draftCompletedRef.current = false;
    if (expressionDraftService) {
      if (!persistDraft({}, { startNew: startNewDraft })) return;
      try {
        request = attachExpressionDraftRequest(request, expressionDraftService);
      } catch (error) {
        setAiNotice(error.message);
        return;
      }
    }
    const runId = aiRunRef.current + 1;
    const requestContextKey = getAiContextKey
      ? getAiContextKey()
      : aiContextKey;
    const currentAiRun = () =>
      aiRunRef.current === runId &&
      (!getAiContextKey || getAiContextKey() === requestContextKey);
    aiRunRef.current = runId;
    aiPendingRef.current = true;
    setIsGeneratingAi(true);
    setAiNotice('');

    try {
      const response = await onGenerateAiSentences(request);
      if (!currentAiRun()) return;
      const nextState = applyOnlineExpressionClarifications(local, response);
      if (nextState === local) {
        setAiNotice(copy.aiNoAlternatives);
        setPendingAiRecovery(
          expressionDraftService?.getCurrent()?.snapshot?.pendingAi || null
        );
        return;
      }
      setLoopState(nextState);
      loopStateRef.current = nextState;
      resetCandidateFeedback(nextState);
      draftCompletedRef.current = false;
      setPendingAiRecovery(null);
      if (expressionDraftService)
        persistDraft({
          pendingAi: null,
          candidateFeedbackEntries: normalizeExpressionCandidates(
            [],
            nextState.candidateSentences
          )
        });
      setCandidatePhase('ready');
      setIsSaved(false);
      setFavoriteSaveError('');
      setIsConfirmed(false);
      setExpressionConfirmError('');
      setAiNotice(copy.aiApplied);
    } catch (error) {
      if (currentAiRun()) {
        setAiNotice(getAiFailureMessage(error, copy));
        setPendingAiRecovery(
          expressionDraftService?.getCurrent()?.snapshot?.pendingAi || null
        );
        // An unknown request is not a new candidate result. Never restart the
        // previous candidates' countdown while telling the user to recover it.
      }
    } finally {
      if (aiRunRef.current === runId) {
        aiPendingRef.current = false;
        setIsGeneratingAi(false);
      }
    }
  }

  function handlePictogramSuggestion(tile) {
    cancelExpressionShare();
    onPictogramUsed(tile.boardId, tile.id);
    onApplyOutput([...output, tile]);
  }

  const canResume = !output.length && !loopState.candidateSentences.length;
  const resumableDrafts = canResume
    ? [
        ...(!draftStartedRef.current && hasResumableExpressionDraft(storedDraft)
          ? [storedDraft]
          : []),
        ...recovery.map(entry => entry.draft)
      ]
    : [];
  const orderedPictures = getOrderedExpressionPictureChoices(loopState);
  const actionReview =
    hasOnlyOriginalWords && !repairSource
      ? getCupTransferReview(loopState.outputSnapshot)
      : null;
  const hasPictureChoices = orderedPictures.length > 0 || Boolean(actionReview);
  const useOriginalCards = hasOriginalCards && !repairSource && !isConfirmed;
  const showCandidates = !useOriginalCards || cardStage === 'check';
  function chooseTransferAction() {
    if (!actionReview || candidatesRejectedRef.current || isConfirmed) return;
    cancelExpressionShare();
    handleStopPlayback();
    const next = {
      ...loopState,
      candidateSentences: actionReview.directions.map(
        choice => choice.sentence
      ),
      selectedIndex: 0,
      needsPartnerChoice: true,
      partnerSelected: false
    };
    loopStateRef.current = next;
    setLoopState(next);
    resetCandidateFeedback(next);
    setCandidatePhase('ready');
    setExpressionConfirmError('');
  }
  const playbackInProgress =
    pendingAutoplayDelayMs > 0 || candidatePhase === 'playing';
  const stopPlaybackButton = (
    <PatientActionButton
      action={PATIENT_ACTION_IDS.stop}
      color="primary"
      variant="outlined"
      onFocus={() => setStopHasFocus(true)}
      onBlur={() => setStopHasFocus(false)}
      onClick={event => {
        handleStopPlayback();
        if (event.detail === 0) {
          const nextAction = confirmationActionsRef.current?.querySelector(
            'button:not(:disabled)'
          );
          (nextAction || sentenceDisclosureRef.current)?.focus({
            preventScroll: true
          });
        }
      }}
      disabled={!output.length && !isGeneratingAi && !playbackInProgress}
      label="停止"
      ariaLabel={copy.stopSpeech}
    />
  );

  const expressionReview = (
    <div className="CommunicationSupportPanel__expressionReview">
      {useOriginalCards && active && (
        <OriginalCardReview
          output={output}
          stage={cardStage}
          offerCheck={hasPictureChoices}
          rejected={candidatesRejected}
          onStage={changeCardStage}
          onReject={handleRejectCandidates}
          onAdd={() => {
            changeCardStage('cards');
            continueAddingPictures();
          }}
        />
      )}
      {(candidatesRejected ||
        (showCandidates && candidatePhase !== 'idle') ||
        isGeneratingAi) && (
        <div
          className={
            hasPictureChoices
              ? 'CommunicationSupportPanel__expressionQuickReview CommunicationSupportPanel__expressionQuickReview--pictures'
              : 'CommunicationSupportPanel__expressionQuickReview'
          }
        >
          {!candidatesRejected && candidatePhase !== 'idle' && (
            <div className="CommunicationSupportPanel__candidates">
              {!hasPictureChoices && output.some(tile => tile.image) && (
                <div
                  className="CommunicationSupportPanel__candidatePictures"
                  aria-label="已选图片"
                >
                  {output
                    .filter(tile => tile.image)
                    .map((tile, index) => (
                      <LocalSnapshotImage
                        key={index}
                        src={tile.image}
                        alt={tile.label || ''}
                        allowPackaged
                      />
                    ))}
                </div>
              )}
              {loopState.needsPartnerChoice && !hasOnlyOriginalWords && !useOriginalCards && (
                <p>请双方核对后选择合适的说法。</p>
              )}
              {actionReview ? (
                <ExpressionPictureOptions
                  key={JSON.stringify(
                    actionReview.prompt.output.map(item => item.image)
                  )}
                  choices={[actionReview.prompt]}
                  actionPrompt="选择动作：递给"
                  onSelect={chooseTransferAction}
                />
              ) : hasPictureChoices ? (
                <ExpressionPictureOptions
                  key={JSON.stringify(
                    orderedPictures.map(choice => [
                      choice.sentence,
                      ...choice.output.map(item => item.image)
                    ])
                  )}
                  choices={orderedPictures}
                  confirmed={isConfirmed}
                  selectedSentence={
                    loopState.partnerSelected
                      ? loopState.candidateSentences[loopState.selectedIndex]
                      : ''
                  }
                  onSelect={index => handlePlayOne(index)}
                />
              ) : (
                loopState.candidateSentences.map((sentence, index) =>
                  index === 0 && originalWordsPending ? (
                    <div
                      className="CommunicationSupportPanel__candidateRow"
                      key={sentence}
                    >
                      <span>{sentence}</span>
                      <small>原图词 · 待澄清</small>
                    </div>
                  ) : (
                    <div
                      className="CommunicationSupportPanel__candidateRow"
                      key={sentence}
                    >
                      <button
                        className={
                          index === loopState.selectedIndex &&
                          (!loopState.needsPartnerChoice ||
                            loopState.partnerSelected)
                            ? 'CommunicationSupportPanel__candidate CommunicationSupportPanel__candidate--active'
                            : 'CommunicationSupportPanel__candidate'
                        }
                        onClick={() => handlePlayOne(index)}
                        aria-pressed={
                          index === loopState.selectedIndex &&
                          (!loopState.needsPartnerChoice ||
                            loopState.partnerSelected)
                        }
                      >
                        <PlayArrowIcon aria-hidden="true" fontSize="small" />
                        {sentence}
                      </button>
                      {loopState.candidateSentences.length > 1 && (
                        <small>{index === 0 ? '本地成句' : '在线建议'}</small>
                      )}
                      <div
                        className="CommunicationSupportPanel__candidateFeedbackActions"
                        hidden={!showSentenceTools}
                        role="group"
                        aria-label={`评价候选句：${sentence}`}
                      >
                        <button
                          type="button"
                          className="CommunicationSupportPanel__candidateFeedback"
                          aria-label={`${
                            copy.candidateFeedbackUp
                          }：${sentence}`}
                          aria-pressed={
                            candidateFeedbackEntries[index] &&
                            candidateFeedbackEntries[index].feedback ===
                              CANDIDATE_FEEDBACK.up
                          }
                          onClick={() =>
                            handleCandidateFeedback(
                              index,
                              CANDIDATE_FEEDBACK.up
                            )
                          }
                        >
                          👍 {copy.candidateFeedbackUp}
                        </button>
                        <button
                          type="button"
                          className="CommunicationSupportPanel__candidateFeedback"
                          aria-label={`${
                            copy.candidateFeedbackDown
                          }：${sentence}`}
                          aria-pressed={
                            candidateFeedbackEntries[index] &&
                            candidateFeedbackEntries[index].feedback ===
                              CANDIDATE_FEEDBACK.down
                          }
                          onClick={() =>
                            handleCandidateFeedback(
                              index,
                              CANDIDATE_FEEDBACK.down
                            )
                          }
                        >
                          👎 {copy.candidateFeedbackDown}
                        </button>
                      </div>
                    </div>
                  )
                )
              )}
              <div
                className="CommunicationSupportPanel__candidateFeedbackStatus"
                hidden={!showSentenceTools}
                role="status"
              >
                {candidateFeedbackNotice || copy.candidateFeedbackHint}
              </div>
            </div>
          )}
          <div
            className="CommunicationSupportPanel__expressionReviewActions"
            ref={confirmationActionsRef}
          >
            {!candidatesRejected && candidatePhase !== 'idle' && (
              <PatientActionButton
                action={PATIENT_ACTION_IDS.confirm}
                className="CommunicationSupportPanel__expressionMainAction"
                color="primary"
                variant="contained"
                onClick={handleConfirmExpression}
                disabled={
                  isPreparingPicture ||
                  !loopState.candidateSentences.length ||
                  isConfirmed ||
                  needsWording
                }
                label={isConfirmed ? '已确认' : '确认'}
                ariaLabel={
                  isConfirmed
                    ? copy.expressionConfirmed
                    : copy.confirmExpression
                }
              />
            )}
            {candidatesRejected ? (
              <>
                <Button
                  id="expression-continue-pictures"
                  ref={continuePicturesRef}
                  variant="contained"
                  color="primary"
                  startIcon={<AddPhotoAlternateOutlinedIcon />}
                  onClick={continueAddingPictures}
                >
                  继续补图
                </Button>
                <PatientActionButton
                  action={PATIENT_ACTION_IDS.undo}
                  variant="outlined"
                  onClick={handleUndoRejection}
                  label={copy.undoRejection}
                  ariaLabel={copy.undoRejection}
                />
              </>
            ) : (
              output.length > 0 && (
                <PatientActionButton
                  action={PATIENT_ACTION_IDS.notUnderstood}
                  variant="outlined"
                  onClick={handleRejectCandidates}
                  label={copy.rejectCandidates}
                  ariaLabel="这组候选都不对，停止并保留图片"
                />
              )
            )}
          </div>
        </div>
      )}
      {(playbackInProgress || isGeneratingAi || stopHasFocus) && (
        <div className="CommunicationSupportPanel__expressionReviewPlayback">
          {stopPlaybackButton}
        </div>
      )}
      {isConfirmed && (
        <p
          ref={confirmationStatusRef}
          tabIndex={-1}
          className="CommunicationSupportPanel__resultMeta"
        >
          {copy.expressionConfirmed}
        </p>
      )}
      {candidatesRejected && (
        <div
          className="CommunicationSupportPanel__environmentNotice"
          role="status"
        >
          {copy.candidatesRejected}
          {candidateFeedbackNotice && (
            <p role="alert">{candidateFeedbackNotice}</p>
          )}
        </div>
      )}
      {expressionConfirmError && (
        <div
          className="CommunicationSupportPanel__candidateFeedbackStatus"
          role="alert"
        >
          {expressionConfirmError}
        </div>
      )}
      {replacedByReuse && (
        <div className="CommunicationSupportPanel__reuseUndo" role="status">
          <span>已替换当前图序，原表达已暂存。</span>
          <PatientActionButton
            action={PATIENT_ACTION_IDS.undo}
            size="small"
            variant="outlined"
            label="撤销替换"
            ariaLabel="撤销常用语替换，恢复替换前的图序"
            onClick={handleUndoSavedPhraseReuse}
          />
        </div>
      )}
      {resumableDrafts.length > 0 && (
        <div className="CommunicationSupportPanel__draftRecovery">
          <Button
            id="expression-draft-continue-button"
            startIcon={<HistoryIcon />}
            onClick={() => continueDraft(resumableDrafts[0].id)}
          >
            继续上次表达
          </Button>
          {resumableDrafts.length > 1 && (
            <details>
              <summary>更早的表达</summary>
              {resumableDrafts.slice(1).map(record => {
                const pipeline = record.snapshot.pipeline;
                return (
                  <Button
                    key={record.id}
                    onClick={() => continueDraft(record.id)}
                  >
                    {pipeline.outputSnapshot
                      .filter(tile => tile.image)
                      .slice(0, 3)
                      .map((tile, index) => (
                        <LocalSnapshotImage
                          key={index}
                          src={tile.image}
                          alt=""
                          allowPackaged
                        />
                      ))}
                    <span>
                      {(!record.snapshot.rejected &&
                        (!pipeline.needsPartnerChoice || pipeline.partnerSelected) &&
                        pipeline.candidateSentences[pipeline.selectedIndex]) ||
                        pipeline.outputSnapshot
                          .map(tile => tile.label)
                          .join('、')}
                    </span>
                  </Button>
                );
              })}
            </details>
          )}
        </div>
      )}
      {!canResume && waitingDraft && (
        <div className="CommunicationSupportPanel__draftRecovery">
          {waitingDraft?.kept && <span role="status">已保留上次表达</span>}
          {lastUnfinishedId && (
            <Button
              id="expression-draft-keep-button"
              data-keep-expression-draft
              startIcon={<BookmarkBorderIcon />}
              aria-label="保留上次表达"
              onClick={() =>
                updateDraftRecovery(lastUnfinishedId, { keep: true })
              }
            >
              保留上次表达
              {draftCountdown !== null && (
                <span
                  className="CommunicationSupportPanel__draftCountdown"
                  aria-hidden="true"
                >
                  {draftCountdown} 秒
                </span>
              )}
            </Button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div
      className="CommunicationSupportPanel__content CommunicationSupportPanel__content--expression"
      onMouseDownCapture={handlePatientInteraction}
      onTouchStartCapture={handlePatientInteraction}
      onWheelCapture={handlePatientInteraction}
      onScrollCapture={handlePatientInteraction}
    >
      {expressionReviewHost && active
        ? createPortal(expressionReview, expressionReviewHost)
        : expressionReview}
      {expressionDraftService && (
        <div
          className="CommunicationSupportPanel__draftStatus"
          hidden={!showPictureTools && !showSentenceTools && !draftSaveFailed}
        >
          <p
            id="expression-draft-save-status"
            role={draftSaveFailed ? 'alert' : 'status'}
          >
            {draftNotice}
          </p>
          {draftSaveFailed && (
            <Button onClick={() => persistDraft()}>重试保存表达</Button>
          )}
        </div>
      )}
      <div className="CommunicationSupportPanel__section CommunicationSupportPanel__expressionSection">
        <div className="CommunicationSupportPanel__expressionEditor">
          <div
            className="CommunicationSupportPanel__sectionHeader"
            hidden={outputBarVisible && !showPictureTools}
          >
            <h4>已选图卡</h4>
            <span
              className="CommunicationSupportPanel__hint"
              hidden={!showPictureTools}
            >
              {copy.currentBoard}：{activeBoardName || copy.noBoard}
            </span>
          </div>
          {!output.length && (
            <p className="CommunicationSupportPanel__resultMeta">
              {copy.selectSymbolsFirst}
            </p>
          )}
          <Button
            className="CommunicationSupportPanel__expressionDisclosure"
            ref={pictureDisclosureRef}
            aria-expanded={showPictureTools}
            aria-controls={[
              'expression-picture-tools',
              ...(showPictureTools && output.length > 1
                ? ['expression-sequence-sort']
                : []),
              ...output.map((_, index) => `expression-picture-actions-${index}`)
            ].join(' ')}
            onClick={() => setShowPictureTools(value => !value)}
          >
            {showPictureTools ? '收起图卡工具' : '调序、删除与补图'}
          </Button>
          {showPictureTools && output.length > 1 && (
            <ExpressionSequenceSort
              sequence={output}
              onMove={(from, to) => handleMoveOutput(from, to - from)}
            />
          )}
          {output.length > 0 && (
            <div
              ref={sequenceEditorRef}
              className={`CommunicationSupportPanel__sequenceEditor${
                showPictureTools
                  ? ' CommunicationSupportPanel__sequenceEditor--editing'
                  : ''
              }`}
              hidden={outputBarVisible && !showPictureTools}
              role="list"
              aria-label="已选图序"
            >
              {output.map((item, index) => (
                <div
                  className="CommunicationSupportPanel__sequenceItem"
                  role="listitem"
                  key={`${item.id || item.label}-${index}`}
                >
                  {item.image && (
                    <img
                      className="CommunicationSupportPanel__sequenceImage"
                      src={item.image}
                      alt=""
                      onLoad={event => {
                        event.currentTarget.style.display = '';
                        const notice = event.currentTarget.nextElementSibling;
                        if (notice) notice.hidden = true;
                      }}
                      onError={event => {
                        event.currentTarget.style.display = 'none';
                        const notice = event.currentTarget.nextElementSibling;
                        if (notice) notice.hidden = false;
                      }}
                    />
                  )}
                  {item.image && (
                    <span
                      hidden
                      className="CommunicationSupportPanel__sequenceMissing"
                    >
                      图片不可用，保留文字
                    </span>
                  )}
                  <span className="CommunicationSupportPanel__sequenceLabel">
                    {item.label}
                  </span>
                  <div
                    id={`expression-picture-actions-${index}`}
                    className="CommunicationSupportPanel__sequenceActions"
                    hidden={!showPictureTools}
                  >
                    <PatientActionButton
                      action={PATIENT_ACTION_IDS.moveLeft}
                      size="small"
                      variant="outlined"
                      disabled={index === 0}
                      onClick={event => handleMoveOutput(index, -1, event)}
                      label={copy.moveLeft}
                      ariaLabel={`${copy.moveLeft}第${index + 1}张图：${
                        item.label
                      }`}
                    />
                    <PatientActionButton
                      action={PATIENT_ACTION_IDS.moveRight}
                      size="small"
                      variant="outlined"
                      disabled={index === output.length - 1}
                      onClick={event => handleMoveOutput(index, 1, event)}
                      label={copy.moveRight}
                      ariaLabel={`${copy.moveRight}第${index + 1}张图：${
                        item.label
                      }`}
                    />
                    <PatientActionButton
                      action={PATIENT_ACTION_IDS.remove}
                      size="small"
                      variant="outlined"
                      onClick={event => handleRemoveOutput(index, event)}
                      label={copy.removeSelected}
                      ariaLabel={`${copy.removeSelected}第${index + 1}张图：${
                        item.label
                      }`}
                    />
                    <details className="CommunicationSupportPanel__sequenceRepair">
                      <summary>检查或修复图片</summary>
                      <ImageRepairControls
                        tile={item}
                        operationKey={JSON.stringify([
                          conversationSessionId,
                          index,
                          output
                        ])}
                        onAdopt={tile => repairOutputImage(index, tile)}
                        onKeepText={() =>
                          repairOutputImage(index, { ...item, image: '' })
                        }
                      />
                    </details>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div
            id="expression-picture-tools"
            ref={pictureToolsRef}
            tabIndex={-1}
            aria-label="补图工具"
            hidden={!showPictureTools}
          >
            {renderPictureSearch &&
              renderPictureSearch(
                tile => onApplyOutput([...output, tile]),
                setIsPreparingPicture
              )}
            {pictogramSuggestions.tiles.length > 0 && (
              <div
                className="CommunicationSupportPanel__pictogramSuggestions"
                aria-label={
                  pictogramSuggestions.mode ===
                  PICTOGRAM_SUGGESTION_MODES.recent
                    ? copy.recentPictograms
                    : copy.nextPictograms
                }
              >
                <div className="CommunicationSupportPanel__suggestionHeader">
                  <strong>
                    {pictogramSuggestions.mode ===
                    PICTOGRAM_SUGGESTION_MODES.recent
                      ? copy.recentPictograms
                      : copy.nextPictograms}
                  </strong>
                  <span>{copy.pictogramSuggestionsHint}</span>
                </div>
                <div className="CommunicationSupportPanel__suggestionList">
                  {pictogramSuggestions.tiles.map(tile => (
                    <button
                      className="CommunicationSupportPanel__pictogramSuggestion"
                      key={`${tile.boardId}:${tile.id}`}
                      onClick={() => handlePictogramSuggestion(tile)}
                      aria-label={`${copy.nextPictograms}：${tile.label}`}
                    >
                      {tile.image && <img src={tile.image} alt="" />}
                      <span>{tile.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        <div className="CommunicationSupportPanel__expressionCandidates">
          <Button
            className="CommunicationSupportPanel__expressionDisclosure"
            ref={sentenceDisclosureRef}
            aria-expanded={showSentenceTools}
            aria-controls="expression-sentence-tools"
            onClick={() => {
              if (useOriginalCards && !showSentenceTools && !candidatesRejected)
                setCardStage('check');
              setShowSentenceTools(value => !value);
            }}
          >
            {showSentenceTools ? '收起句子工具' : '确认、补说与更正'}
          </Button>
          <div
            id="expression-sentence-tools"
            hidden={!showSentenceTools && !(showCandidates && hasPictureChoices)}
          >
            {repairSource && (
              <div role="status">
                正在更正原话：{repairSource.sentence}{' '}
                <Button onClick={discardAndStart}>取消本次更正</Button>
              </div>
            )}
            {expressionDraftService &&
              latestConfirmedExpression?.output?.length > 0 &&
              !repairSource &&
              (isConfirmed || !output.length) && (
                <Button
                  className="CommunicationSupportPanel__expressionMainAction"
                  onClick={startExpressionRepair}
                >
                  更正上一条表达
                </Button>
              )}
            <div className="CommunicationSupportPanel__actions">
              <PatientActionButton
                action={PATIENT_ACTION_IDS.improve}
                color="primary"
                variant="outlined"
                onClick={() => handleGenerateAiCandidates()}
                disabled={
                  isPreparingPicture ||
                  candidatesRejected ||
                  !output.length ||
                  isGeneratingAi
                }
                label={
                  isGeneratingAi
                    ? '生成中'
                    : pendingAiRecovery
                    ? '核对上次结果'
                    : partnerClarification || !aiAvailable
                    ? '本地成句'
                    : copy.aiCandidates
                }
                ariaLabel={
                  isGeneratingAi
                    ? copy.aiGenerating
                    : pendingAiRecovery
                    ? '核对上次结果'
                    : partnerClarification || !aiAvailable
                    ? '本地成句'
                    : copy.aiCandidates
                }
              />
              {partnerClarification && aiAvailable && !pendingAiRecovery && (
                <Button
                  disabled={
                    isPreparingPicture ||
                    candidatesRejected ||
                    !output.length ||
                    isGeneratingAi
                  }
                  onClick={() => handleGenerateAiCandidates(true)}
                >
                  在线补充说法
                </Button>
              )}
              <PatientActionButton
                action={PATIENT_ACTION_IDS.playAll}
                color="primary"
                variant="contained"
                onClick={handleReplayAll}
                disabled={
                  candidatesRejected ||
                  loopState.needsPartnerChoice ||
                  !loopState.candidateSentences.length
                }
                label="全播"
                ariaLabel={copy.generateAndSpeak}
              />
            </div>
            {(partnerClarification || loopState.needsPartnerChoice) &&
              output.length > 0 &&
              !isConfirmed && (
                <details open={repairSource ? true : undefined}>
                  <summary>家属补充说法</summary>
                  <form onSubmit={applyPartnerWording}>
                    <label htmlFor="expression-partner-wording">
                      共同确认的说法
                    </label>
                    <input
                      id="expression-partner-wording"
                      ref={partnerWordingRef}
                      value={partnerText}
                      maxLength={240}
                      onChange={event => setPartnerText(event.target.value)}
                    />
                    <Button type="submit" disabled={!partnerText.trim()}>
                      使用这句说法
                    </Button>
                  </form>
                </details>
              )}
            {loopState.needsPartnerChoice &&
              !needsWording &&
              !candidatesRejected &&
              (!hasPictureChoices || isConfirmed) && (
                <Button
                  onClick={() => handlePlayOne(loopState.selectedIndex, true)}
                >
                  播报已选句
                </Button>
              )}
            {!aiAvailable && aiUnavailableReason && (
              <p role="status">{aiUnavailableReason}</p>
            )}
            {aiNotice && (
              <div
                className="CommunicationSupportPanel__environmentNotice"
                role="status"
              >
                {aiNotice}
              </div>
            )}
            {!speechAvailable && (
              <div className="CommunicationSupportPanel__missing">
                {copy.speechUnavailable}
              </div>
            )}
          </div>
          {!candidatesRejected && candidatePhase !== 'idle' && (
            <div
              className="CommunicationSupportPanel__resultMeta"
              role="status"
              hidden={
                !showSentenceTools &&
                !playbackInProgress &&
                !hasOnlyOriginalWords
              }
            >
              {actionReview
                ? '先看动作图。符合就点图，不符合可点「都不对」保留原图。'
                : hasOnlyOriginalWords
                ? '请和患者核对意思，再由家属补充说法。'
                : pendingAutoplayDelayMs
                ? `${pendingAutoplayDelayMs / 1000} ${copy.autoplayEnabled}`
                : candidatePhase === 'playing'
                ? copy.playbackSpeaking
                : candidateAutoplayDelaySeconds
                ? copy.autoplayPaused
                : copy.autoplayDisabled}
            </div>
          )}
          {!candidatesRejected && candidatePhase !== 'idle' && (
            <div
              className="CommunicationSupportPanel__actions"
              hidden={!showSentenceTools}
            >
              <PatientActionButton
                action={PATIENT_ACTION_IDS.replay}
                color="primary"
                variant="outlined"
                onClick={handleReplayAll}
                disabled={
                  !loopState.candidateSentences.length ||
                  loopState.needsPartnerChoice === true
                }
                label="重播"
                ariaLabel={copy.replayAll}
              />
              <PatientActionButton
                action={PATIENT_ACTION_IDS.save}
                color="primary"
                variant="outlined"
                onClick={handleSavePhrase}
                disabled={
                  !loopState.candidateSentences.length ||
                  isSaved ||
                  needsWording
                }
                label={isSaved ? '已收藏' : '收藏'}
                ariaLabel={isSaved ? copy.phraseSaved : copy.savePhrase}
              />
              <PatientActionButton
                action={PATIENT_ACTION_IDS.share}
                id="communication-expression-share"
                color="primary"
                variant="outlined"
                onClick={handleShareExpression}
                disabled={
                  isSharingExpression ||
                  needsWording ||
                  !loopState.candidateSentences[loopState.selectedIndex]
                }
                label={isSharingExpression ? '准备中' : '分享'}
                ariaLabel={
                  isSharingExpression
                    ? copy.sharingExpression
                    : copy.shareExpression
                }
              />
            </div>
          )}
          {favoriteSaveError && (
            <div
              className="CommunicationSupportPanel__candidateFeedbackStatus"
              role="alert"
            >
              {favoriteSaveError}
            </div>
          )}
          {expressionShareNotice && (
            <div
              className="CommunicationSupportPanel__candidateFeedbackStatus"
              role="status"
            >
              {expressionShareNotice}
            </div>
          )}
        </div>
      </div>

      <details className="CommunicationSupportPanel__section CommunicationSupportPanel__savedDisclosure">
        <summary>{copy.savedPhrasesTitle}</summary>
        <p className="CommunicationSupportPanel__hint">
          {copy.savedPhrasesHint}
        </p>
        <LifeContextFilter
          items={savedPhrases}
          value={lifeContext}
          onChange={setLifeContext}
        />
        <div className="CommunicationSupportPanel__savedList">
          {contextPhrases.length ? (
            contextPhrases.map(item => (
              <SavedPhraseRow
                key={`${item.careSharedReadOnly ? 'shared' : 'own'}:${item.id ||
                  item.sentence}`}
                item={item}
                onApply={handleApplySavedPhrase}
                onPlay={handlePlaySavedPhrase}
                onView={handleViewSavedPhrase}
                playLabel={copy.quickPlay}
                reuseLabel={
                  item.careSharedReadOnly ? '重用家庭共享' : copy.reuse
                }
              />
            ))
          ) : (
            <div className="CommunicationSupportPanel__empty">
              {savedPhrases.length
                ? '这个情境还没有常用语，可在照护工具中整理。'
                : copy.noSavedPhrases}
            </div>
          )}
        </div>
      </details>
      <CommunicationPlaybackDialog
        open={Boolean(playbackPhrase)}
        item={playbackPhrase}
        isSpeaking={candidatePhase === 'playing'}
        statusLabel={savedPlaybackNotice}
        replayLabel="播报整句"
        doneLabel="返回"
        onReplay={handleReplaySavedPhrase}
        onClose={handleCloseSavedPhrasePlayback}
      />
    </div>
  );
}

ExpressionLoopPanel.propTypes = {
  savedPhraseRequest: PropTypes.object,
  onSavedPhraseRequestHandled: PropTypes.func,
  output: PropTypes.arrayOf(PropTypes.object).isRequired,
  boards: PropTypes.arrayOf(PropTypes.object).isRequired,
  activeBoardId: PropTypes.string,
  pictogramOrdering: PropTypes.object.isRequired,
  savedPhrases: PropTypes.arrayOf(PropTypes.object),
  onApplyOutput: PropTypes.func.isRequired,
  onPictogramUsed: PropTypes.func.isRequired,
  onSpeak: PropTypes.func.isRequired,
  onCancelSpeech: PropTypes.func.isRequired,
  onSavePhrase: PropTypes.func.isRequired,
  onAppendHistory: PropTypes.func.isRequired,
  onSaveCandidateFeedbackDraft: PropTypes.func,
  onDiscardCandidateFeedbackDraft: PropTypes.func,
  candidateFeedbackDrafts: PropTypes.arrayOf(PropTypes.object),
  conversationSessionId: PropTypes.string,
  onUseSavedPhrase: PropTypes.func,
  onShareExpression: PropTypes.func,
  conversationContext: PropTypes.object,
  aiAvailable: PropTypes.bool,
  aiUnavailableReason: PropTypes.string,
  aiContextKey: PropTypes.string,
  getAiContextKey: PropTypes.func,
  onGenerateAiSentences: PropTypes.func,
  candidateAutoplayDelaySeconds: PropTypes.number,
  candidateFeedbackSyncAvailable: PropTypes.bool,
  expressionDraftService: PropTypes.object,
  allowLegacyOutput: PropTypes.bool,
  active: PropTypes.bool,
  onDraftConfirmed: PropTypes.func,
  originalCardsFirst: PropTypes.bool,
  partnerClarification: PropTypes.bool,
  onRejectClarification: PropTypes.func,
  latestConfirmedExpression: PropTypes.object,
  renderPictureSearch: PropTypes.func,
  outputBarVisible: PropTypes.bool,
  expressionReviewHost: PropTypes.object,
  onContinueAddingPictures: PropTypes.func,
  copyOverrides: PropTypes.object
};

ExpressionLoopPanel.defaultProps = {
  activeBoardId: null,
  savedPhrases: [],
  conversationContext: null,
  aiAvailable: false,
  aiUnavailableReason: '',
  onGenerateAiSentences: null,
  onUseSavedPhrase: () => {},
  onShareExpression: null,
  onSaveCandidateFeedbackDraft: () => null,
  onDiscardCandidateFeedbackDraft: () => false,
  candidateFeedbackDrafts: [],
  conversationSessionId: '',
  candidateAutoplayDelaySeconds: 15,
  candidateFeedbackSyncAvailable: false,
  copyOverrides: null
};
