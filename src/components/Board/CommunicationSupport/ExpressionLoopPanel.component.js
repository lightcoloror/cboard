import {
  declaredConfirmation,
  expressionProposal
} from '../../../common/communicationSupport/confirmationEvidence';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import PatientPictogram from './PatientPictogram';
import PatientVisualIcon from './PatientVisualIcons';
import { WeChatSpeechHint } from './WeChatGuidance';
import { preservesExpressionMeaning } from '../../../common/communicationSupport/phraseSuggestions';
import {
  analyzeSemanticDiff,
  shouldApplySuggestionPacket
} from '../../../common/communicationSupport/semanticDiffGuard';
import { touchPressHandlers } from '../touchPressHandlers';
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
  canShareExpression,
  formatCardIndexBadge,
  formatClarificationCandidatesWechatText,
  formatSingleCandidateWechatText
} from '../../../common/communicationSupport/communicationShare';
import { shareExpressionPhrase } from '../../../common/communicationSupport/shareExpressionPhrase';
import { attachExpressionDraftRequest } from '../../../common/communicationSupport/expressionDraft';
import { normalizeConfirmedExpressionPictures } from '../../../common/communicationSupport/storage';
import {
  assertCanExecuteConfirmedOutput,
  CONFIRMATION_STATUS,
  confirmDirectOutput,
  HIGH_RISK_FIELDS
} from '../../../common/communicationSupport/explicitConfirmationStateMachine';
import { useExplicitConfirmation } from '../../../common/communicationSupport/useExplicitConfirmation';
import Button from '@material-ui/core/Button';
import ActionPictogramIcon from './ActionPictogramIcon';
import CheckIcon from '@material-ui/icons/Check';
import EditIcon from '@material-ui/icons/Edit';
import FactCheckIcon from '@material-ui/icons/AssignmentTurnedIn';
import FullscreenIcon from '@material-ui/icons/Fullscreen';
import GroupIcon from '@material-ui/icons/Group';
import HistoryIcon from '@material-ui/icons/History';
import PersonIcon from '@material-ui/icons/Person';
import TouchAppIcon from '@material-ui/icons/TouchApp';
import UndoIcon from '@material-ui/icons/Undo';
import VolumeUpIcon from '@material-ui/icons/VolumeUp';
import {
  CANDIDATE_FEEDBACK,
  findExpressionCandidateFeedbackDraft,
  normalizeExpressionCandidates,
  toggleExpressionCandidateFeedback
} from '../../../common/communicationSupport/candidateFeedback';
import {
  applyOnlineExpressionClarifications,
  buildCommunicationAiRecommendTilesRequest,
  buildCommunicationAiSentenceRequest,
  collectRecommendCandidateTiles,
  COMMUNICATION_AI_SOFT_TIMEOUT_MS,
  filterWhitelistedTileRecommendations,
  isCommunicationAiFallbackError,
  isCommunicationRequestTimeoutError,
  mergeTileRecommendationsWithLocal,
  raceWithCommunicationRequestTimeout,
  resolveCommunicationRequestTimeout
} from '../../../common/communicationSupport/communicationAi';
import {
  buildExpressionClarificationChoices,
  evaluateClarificationContextEligibility
} from '../../../common/communicationSupport/phraseSuggestions';
import {
  COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES,
  getCommunicationEnhancementLimitScope
} from '../../../common/communicationSupport/communicationEnhancementError';
import {
  buildExpressionHistoryEntry,
  buildExpressionNegationReview,
  buildExpressionLoopState,
  buildPartnerExpressionLoopState,
  buildExpressionLoopStateFromSavedPhrase,
  buildExpressionOutputSignature,
  buildExpressionSavedPhraseEntry,
  evaluateClarificationHighlightSignal,
  EXPRESSION_CLARIFICATION_FOLLOWUP,
  EXPRESSION_NEGATION_REVIEW,
  moveExpressionOutputItem,
  persistExpressionHistoryEntry,
  removeExpressionOutputItem,
  buildExpressionConfirmationSnapshot,
  selectExpressionCandidate
} from '../../../common/communicationSupport/expressionPipeline';
import { resolveFollowupReviewedOutput } from '../../../common/communicationSupport/clarificationFollowups';
import {
  PICTOGRAM_SUGGESTION_MODES,
  buildExpressionPictogramSuggestions
} from '../../../common/communicationSupport/pictogramSuggestions';
import {
  SELECTED_TILE_AUTO_READ_DELAYS,
  DEFAULT_SELECTED_TILE_AUTO_READ_DELAY_SECONDS
} from '../../../common/communicationSupport/communicationPreferences';
import {
  SELECTED_TILE_AUTO_READ_STATUS,
  buildSelectedTileAutoReadPlan,
  createSelectedTileAutoReadController,
  isAppendedOutputSequence
} from '../../../common/communicationSupport/selectedTileAutoRead';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import CandidatePictograms, {
  buildCandidatePictureOptions
} from './CandidatePictograms.component';
import PatientActionButton from './PatientActionButton.component';
import LifeContextFilter from './LifeContextFilter.component';
import { filterSavedPhrasesByLifeContext } from '../../../common/communicationSupport/savedPhraseManagement';

const CommunicationPlaybackDialog = React.lazy(() =>
  import(
    /* webpackChunkName: "communication-playback" */ './CommunicationPlaybackDialog.component'
  )
);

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
  stopSpeech: '停止播报',
  speechUnavailable: '暂时无法播放声音，可让身边的人看图',
  replayAll: '全部重播',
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
  aiTimeout: 'AI 请求超时，已保留本地说法，可稍后重试。',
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
  pictogramSuggestionsHint: '点一下直接加入当前图片序列',
  collapseSuggestions: '收起联想',
  expandSuggestions: '显示联想',
  autoReadLabel: '亲选图卡自动朗读',
  autoReadOff: '已关闭（默认）',
  autoReadOn: '已开启',
  autoReadHint:
    '只按原序读你亲选的图卡，不读 AI 或组合句。继续选卡重计，翻找暂停。',
  autoReadCancel: '取消本次自动朗读',
  autoReadResume: '继续等待'
};

function buildLocalExpression(output) {
  return buildPartnerExpressionLoopState(output, { localOnly: true });
}

function restoreExpressionCandidateRows(pipeline, feedback) {
  if (
    pipeline.candidateProvider === EXPRESSION_NEGATION_REVIEW ||
    (pipeline.candidateProvider === EXPRESSION_CLARIFICATION_FOLLOWUP &&
      !pipeline.partnerSelected)
  ) {
    return { pipeline, feedback };
  }
  const selected =
    pipeline.candidateSentences[pipeline.selectedIndex] ||
    pipeline.candidateSentences[0];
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
    (pipeline.isOfflineFallback === false && pipeline.needsPartnerChoice)
  ) {
    return {
      pipeline:
        selected &&
        !pipeline.originalSentence &&
        !pipeline.needsPartnerChoice &&
        pipeline.candidateSentences.length === 1
          ? { ...pipeline, originalSentence: selected }
          : pipeline,
      feedback
    };
  }
  if (!Number.isInteger(pipeline.selectedIndex)) return { pipeline, feedback };
  // Restore the selected wording. It may include details only the partners
  // supplied, including in a text-only draft.
  const restored = {
    ...pipeline,
    candidateSentences: [selected],
    ...(Array.isArray(pipeline.aiCandidateIndices)
      ? {
          aiCandidateIndices: pipeline.aiCandidateIndices.includes(
            pipeline.selectedIndex
          )
            ? [0]
            : []
        }
      : {}),
    originalSentence: selected,
    selectedIndex: null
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
          {item.output
            .slice(0, 4)
            .map((outputItem, index) =>
              outputItem.image ? (
                <LocalSnapshotImage
                  className="CommunicationSupportPanel__savedImage"
                  src={outputItem.image}
                  alt=""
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
  if (code === 'AI_SENTENCE_CONTEXT_INSUFFICIENT') {
    return '已确认的上文不足以在线排序，已保留本地澄清顺序。';
  }
  const limitScope = getCommunicationEnhancementLimitScope(error);
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.month) {
    return copy.aiMonthlyQuota;
  }
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.minute) {
    return copy.aiRateLimited;
  }
  if (
    code !== 'AI_REQUEST_RESULT_UNKNOWN' &&
    isCommunicationRequestTimeoutError(error)
  ) {
    return copy.aiTimeout || copy.aiFailed;
  }
  if (
    code !== 'AI_REQUEST_RESULT_UNKNOWN' &&
    isCommunicationAiFallbackError(error)
  ) {
    return copy.aiUnavailable || copy.aiFailed;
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
  savedPhraseRequest,
  onSavedPhraseRequestHandled,
  output,
  boards,
  activeBoardId,
  activeBoardName,
  pictogramOrdering,
  savedPhrases,
  onApplyOutput,
  onContinueClarification,
  onOpenDualClarify,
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
  predictionConversationContext = conversationContext,
  aiAvailable,
  aiUnavailableReason,
  aiContextKey,
  getAiContextKey,
  onGenerateAiSentences,
  onRecommendTiles,
  aiRequestTimeoutMs,
  aiRecommendTimeoutMs,
  aiClarificationContextEnabled = false,
  aiContextDataMode = null,
  aiRecommendPrivateTileNames = false,
  aiSentencePolishEnabled = true,
  aiTileRecommendationEnabled = true,
  onAiClarificationContextChange = null,
  candidateFeedbackSyncAvailable,
  expressionDraftService,
  allowLegacyOutput = true,
  active = true,
  onDraftConfirmed,
  partnerClarification = false,
  requireSelfConfirmation = false,
  latestConfirmedExpression,
  renderPictureSearch,
  outputBarVisible = false,
  suggestionDock = null,
  clarificationActive = false,
  clarificationAdoptedChoice = null,
  onClarificationAdoptedHandled = null,
  selectedTileAutoReadEnabled = false,
  selectedTileAutoReadDelaySeconds = DEFAULT_SELECTED_TILE_AUTO_READ_DELAY_SECONDS,
  onSelectedTileAutoReadChange = null,
  onPendingRecoveryChange = null,
  emergencyActive = false,
  copyOverrides
}) {
  const copy = { ...DEFAULT_COPY, ...(copyOverrides || {}) };
  const negationReview = useMemo(
    () => buildExpressionNegationReview(output, conversationContext),
    [output, conversationContext]
  );
  const negationReviewKey = negationReview?.candidateSentences[1] || '';
  const previousNegationReviewRef = useRef(null);
  const draftLoadErrorRef = useRef('');
  const [initialDraft, setInitialDraft] = useState(() => {
    try {
      return expressionDraftService ? expressionDraftService.load() : null;
    } catch (error) {
      draftLoadErrorRef.current = error.message;
      return null;
    }
  });
  const [repairSource, setRepairSource] = useState(null);
  const [partnerText, setPartnerText] = useState('');
  const initialBlocked = Boolean(
    draftLoadErrorRef.current ||
      initialDraft?.status === 'draft' ||
      (expressionDraftService &&
        !initialDraft &&
        !allowLegacyOutput &&
        output.length)
  );
  const [restoreChoice, setRestoreChoice] = useState(
    initialBlocked ? 'pending' : 'active'
  );
  React.useLayoutEffect(
    () => {
      if (typeof onPendingRecoveryChange === 'function') {
        onPendingRecoveryChange(restoreChoice !== 'active');
      }
    },
    [restoreChoice, onPendingRecoveryChange]
  );
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [draftNotice, setDraftNotice] = useState(
    draftLoadErrorRef.current
      ? `上次表达暂时无法读取：${draftLoadErrorRef.current}。原存储未被改写。`
      : expressionDraftService &&
        !initialDraft &&
        !allowLegacyOutput &&
        output.length
      ? '旧输出无法确认所属档案，请开始新表达后重新复核。'
      : ''
  );
  const [draftSaveFailed, setDraftSaveFailed] = useState(
    Boolean(draftLoadErrorRef.current)
  );
  const [pendingAiRecovery, setPendingAiRecovery] = useState(
    initialDraft?.status === 'draft'
      ? initialDraft.snapshot.pendingAi || null
      : null
  );
  const draftReadyRef = useRef(!initialBlocked);
  const awaitingInitialClearRef = useRef(Boolean(initialDraft));
  const draftCompletedRef = useRef(initialDraft?.status === 'confirmed');
  const signedHereRef = useRef(null);
  const lastDraftSnapshotRef = useRef(null);
  const confirmPendingRef = useRef(false);
  const initialLoopStateRef = useRef(null);
  if (!initialLoopStateRef.current) {
    initialLoopStateRef.current =
      initialDraft?.status === 'draft'
        ? restoreExpressionCandidateRows(initialDraft.snapshot.pipeline, [])
            .pipeline
        : initialDraft || !allowLegacyOutput
        ? buildLocalExpression([])
        : negationReview || buildLocalExpression(output);
  }
  const initialCandidateFeedbackDraftRef = useRef(undefined);
  if (initialCandidateFeedbackDraftRef.current === undefined) {
    initialCandidateFeedbackDraftRef.current = findExpressionCandidateFeedbackDraft(
      candidateFeedbackDrafts,
      {
        sessionId: conversationSessionId,
        outputSignature: initialLoopStateRef.current.outputSignature,
        candidateSentences:
          initialDraft?.snapshot.pipeline.candidateSentences ||
          initialLoopStateRef.current.candidateSentences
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
  const effectiveAiContextDataMode =
    aiContextDataMode === 'raw' ||
    aiContextDataMode === 'redacted' ||
    aiContextDataMode === 'off'
      ? aiContextDataMode
      : aiClarificationContextEnabled
      ? 'redacted'
      : 'off';
  const [clarificationContextConsent, setClarificationContextConsent] = useState(
    effectiveAiContextDataMode !== 'off'
  );
  useEffect(() => {
    setClarificationContextConsent(effectiveAiContextDataMode !== 'off');
  }, [effectiveAiContextDataMode]);
  const hasClarificationChoices = useMemo(
    () =>
      buildExpressionClarificationChoices(
        (Array.isArray(output) ? output : [])
          .map(item => String(item?.label || '').trim())
          .filter(Boolean)
      ).length > 0,
    [output]
  );
  const localPictogramSuggestions = useMemo(
    () =>
      buildExpressionPictogramSuggestions(boards, output, pictogramOrdering, {
        activeBoardId,
        limit: 6,
        conversationContext: predictionConversationContext
      }),
    [
      activeBoardId,
      boards,
      predictionConversationContext,
      output,
      pictogramOrdering
    ]
  );
  const recommendRunRef = useRef(0);
  const recommendAbortRef = useRef(null);
  const suggestionFreezeRef = useRef(false);
  const suggestionEpochRef = useRef(0);
  const [suggestionFrozen, setSuggestionFrozen] = useState(false);
  const [confirmedSemanticDiffs, setConfirmedSemanticDiffs] = useState({});
  const [aiRecommendedState, setAiRecommendedState] = useState(null);
  const freezeSuggestions = useCallback(() => {
    if (!suggestionFreezeRef.current) {
      suggestionFreezeRef.current = true;
      suggestionEpochRef.current += 1;
      setSuggestionFrozen(true);
    }
  }, []);
  const unfreezeSuggestions = useCallback(() => {
    if (suggestionFreezeRef.current) {
      suggestionFreezeRef.current = false;
      setSuggestionFrozen(false);
    }
  }, []);
  const recommendRequestKey = `${activeBoardId || ''}|${outputSignature}|${
    predictionConversationContext?.scene || ''
  }|${effectiveAiContextDataMode}|${aiRecommendPrivateTileNames ? '1' : '0'}|${
    aiTileRecommendationEnabled ? '1' : '0'
  }`;
  useEffect(() => {
    if (
      !aiAvailable ||
      !aiTileRecommendationEnabled ||
      typeof onRecommendTiles !== 'function' ||
      !output.length ||
      !localPictogramSuggestions.tiles.length
    ) {
      if (recommendAbortRef.current) {
        try {
          recommendAbortRef.current.abort();
        } catch (_) {
          // Ignore abort cleanup failures.
        }
        recommendAbortRef.current = null;
      }
      return undefined;
    }
    const candidateTiles = collectRecommendCandidateTiles({
      boards,
      activeBoardId,
      output,
      includePrivateTileNames: Boolean(aiRecommendPrivateTileNames)
    });
    if (!candidateTiles.length) return undefined;
    const request = buildCommunicationAiRecommendTilesRequest({
      output,
      candidateTiles,
      boards,
      activeBoardId,
      context: predictionConversationContext,
      includePrivateTileNames: Boolean(aiRecommendPrivateTileNames),
      aiContextDataMode: effectiveAiContextDataMode,
      limit: 6
    });
    if (!request.candidates.length) return undefined;

    if (recommendAbortRef.current) {
      try {
        recommendAbortRef.current.abort();
      } catch (_) {
        // Ignore previous abort cleanup failures.
      }
    }
    const runId = recommendRunRef.current + 1;
    recommendRunRef.current = runId;
    const requestEpoch = suggestionEpochRef.current;
    const abortController =
      typeof AbortController === 'function' ? new AbortController() : null;
    recommendAbortRef.current = abortController;
    let active = true;
    const isCurrent = () => active && recommendRunRef.current === runId;
    const timeoutMs = resolveCommunicationRequestTimeout(
      aiRecommendTimeoutMs,
      COMMUNICATION_AI_SOFT_TIMEOUT_MS
    );

    const requestOptions = {
      isCurrent,
      timeout: timeoutMs,
      ...(abortController ? { signal: abortController.signal } : {})
    };
    Promise.resolve()
      .then(() =>
        raceWithCommunicationRequestTimeout(
          onRecommendTiles(request, requestOptions),
          timeoutMs,
          {
            onTimeout: () => {
              try {
                abortController?.abort();
              } catch (_) {
                // Ignore abort cleanup failures on timeout.
              }
            }
          }
        )
      )
      .then(response => {
        if (!isCurrent()) return;
        if (
          !shouldApplySuggestionPacket({
            frozen: suggestionFreezeRef.current,
            requestEpoch,
            currentEpoch: suggestionEpochRef.current
          })
        ) {
          return;
        }
        const verified = filterWhitelistedTileRecommendations(
          response,
          candidateTiles,
          { limit: 6 }
        );
        if (verified.isOfflineFallback) return;
        setAiRecommendedState({
          key: recommendRequestKey,
          tiles: verified.tiles,
          rejectedCount: verified.rejectedIds.length
        });
      })
      .catch(() => {
        // Silent instant fallback: local deterministic recommendations stay active.
      });

    return () => {
      active = false;
      if (recommendAbortRef.current === abortController && abortController) {
        try {
          abortController.abort();
        } catch (_) {
          // Ignore unmount abort cleanup failures.
        }
        recommendAbortRef.current = null;
      }
    };
  }, [
    activeBoardId,
    aiAvailable,
    aiRecommendPrivateTileNames,
    aiRecommendTimeoutMs,
    aiTileRecommendationEnabled,
    boards,
    effectiveAiContextDataMode,
    localPictogramSuggestions.tiles.length,
    onRecommendTiles,
    output,
    predictionConversationContext,
    recommendRequestKey
  ]);
  const pictogramSuggestions = useMemo(() => {
    if (
      !aiAvailable ||
      !aiTileRecommendationEnabled ||
      !aiRecommendedState ||
      aiRecommendedState.key !== recommendRequestKey ||
      !aiRecommendedState.tiles.length
    ) {
      return localPictogramSuggestions;
    }
    const mergedTiles = mergeTileRecommendationsWithLocal(
      { tiles: aiRecommendedState.tiles, isOfflineFallback: false },
      localPictogramSuggestions.tiles,
      { limit: 6 }
    );
    return {
      ...localPictogramSuggestions,
      tiles: mergedTiles
    };
  }, [
    aiAvailable,
    aiTileRecommendationEnabled,
    aiRecommendedState,
    localPictogramSuggestions,
    recommendRequestKey
  ]);
  const [loopState, setLoopState] = useState(() => initialLoopStateRef.current);
  const [showPictureTools, setShowPictureTools] = useState(false);
  const [partnerSuggestion, setPartnerSuggestion] = useState(null);
  const [showSentenceTools, setShowSentenceTools] = useState(false);
  const [showPictogramSuggestions, setShowPictogramSuggestions] = useState(
    true
  );
  const suggestionListRef = useRef(null);
  useEffect(
    () => {
      if (!suggestionDock) return;
      if (suggestionListRef.current) suggestionListRef.current.scrollLeft = 0;
      setShowPictogramSuggestions(true);
    },
    [suggestionDock, outputSignature]
  );
  const [stopHasFocus, setStopHasFocus] = useState(false);
  const [autoReadState, setAutoReadState] = useState({
    status: SELECTED_TILE_AUTO_READ_STATUS.idle,
    delayMs: 0,
    remainingMs: 0,
    startedAt: 0,
    plan: null
  });
  const autoReadControllerRef = useRef(null);
  const autoReadPrevOutputRef = useRef(output);
  const autoReadPrevBoardIdRef = useRef(activeBoardId);
  const autoReadPrevSessionIdRef = useRef(conversationSessionId);
  const autoReadMountedRef = useRef(true);
  const speakSentenceRef = useRef(null);
  const onCancelSpeechRef = useRef(onCancelSpeech);
  onCancelSpeechRef.current = onCancelSpeech;
  const pictureDisclosureRef = useRef(null);
  const sentenceDisclosureRef = useRef(null);
  const sequenceEditorRef = useRef(null);
  const partnerWordingRef = useRef(null);
  const confirmationActionsRef = useRef(null);
  const confirmationStatusRef = useRef(null);
  const nextFocusRef = useRef(null);
  const isNegationReview =
    loopState.candidateProvider === EXPRESSION_NEGATION_REVIEW;
  const isFollowupClarification =
    loopState.candidateProvider === EXPRESSION_CLARIFICATION_FOLLOWUP;
  const isClarificationReply =
    loopState.candidateProvider === 'clarification-reply';
  const originalWordsPending = useMemo(
    () => {
      if (
        !loopState.needsPartnerChoice ||
        loopState.candidateProvider === 'partner' ||
        isNegationReview ||
        isFollowupClarification ||
        isClarificationReply
      )
        return false;
      const local = buildLocalExpression(loopState.outputSnapshot);
      return (
        local.needsPartnerChoice &&
        loopState.candidateSentences[0] === local.candidateSentences[0]
      );
    },
    [loopState, isNegationReview, isFollowupClarification, isClarificationReply]
  );
  const candidatePictures = useMemo(
    () => {
      if (
        (!loopState.needsPartnerChoice &&
          loopState.candidateSentences.length < 2) ||
        loopState.outputSignature !== outputSignature
      )
        return new Map();
      const sentences = originalWordsPending
        ? loopState.candidateSentences.slice(1)
        : loopState.candidateSentences;
      const options = buildCandidatePictureOptions(sentences, boards);
      if (isFollowupClarification || isClarificationReply) {
        for (const sentence of sentences) {
          const reviewed = loopState.reviewedOutputsBySentence?.[sentence];
          if (
            Array.isArray(reviewed) &&
            reviewed.length &&
            reviewed.every(item => item?.image)
          ) {
            options.set(sentence, {
              sentence,
              pictures: reviewed.map(item => ({
                token: item.label || item.labelKey || '',
                image: item.image
              })),
              negationCard: reviewed.find(item => item?.label === '不'),
              needsAssistance: false
            });
          }
        }
      }
      if (isNegationReview || isFollowupClarification) {
        if (isNegationReview) {
          // A negative option must visibly carry negation even if an otherwise
          // usable affirmative image sequence could still be assembled.
          const negative = options.get(sentences[1]);
          if (negative && !negative.negationCard)
            negative.needsAssistance = true;
        }
        for (const option of options.values()) {
          if (option.needsAssistance) option.pictures = [];
        }
      }
      return options;
    },
    [
      boards,
      loopState.candidateSentences,
      loopState.needsPartnerChoice,
      loopState.outputSignature,
      loopState.reviewedOutputsBySentence,
      originalWordsPending,
      outputSignature,
      isNegationReview,
      isFollowupClarification,
      isClarificationReply
    ]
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
  const [speechFailureDetail, setSpeechFailureDetail] = useState(null);
  const [isSaved, setIsSaved] = useState(false);
  const [favoriteSaveError, setFavoriteSaveError] = useState('');
  const confirmation = useExplicitConfirmation(
    conversationSessionId,
    buildExpressionConfirmationSnapshot(loopState),
    JSON.stringify([
      outputSnapshotKey,
      active,
      clarificationActive,
      aiContextKey,
      restoreChoice
    ])
  );
  const isConfirmed =
    confirmation.state.status === CONFIRMATION_STATUS.explicitlyConfirmed;
  const hasAbstained =
    confirmation.state.status === CONFIRMATION_STATUS.abstain;
  const [expressionConfirmError, setExpressionConfirmError] = useState('');
  const [sourcePrompt, setSourcePrompt] = useState(null);
  const sourcePromptRef = useRef(null);
  const revealSourceChoices = useCallback(element => {
    const workspace = element?.closest(
      '.Board--patientBrowsing .CommunicationSupportPanel__workspace'
    );
    if (!workspace) return;
    // Let the workspace resize before moving it. Align the whole group when it
    // fits and favor the actual choice rows on very short screens.
    window.requestAnimationFrame(() => {
      if (!element.isConnected) return;
      const viewport = workspace.getBoundingClientRect();
      const group = element.getBoundingClientRect();
      const firstChoice = element.querySelector('[data-confirm-source]');
      const top =
        group.height <= workspace.clientHeight - 16
          ? group.top
          : firstChoice.getBoundingClientRect().top;
      if (group.top < viewport.top || group.bottom > viewport.bottom - 8) {
        workspace.scrollTop += top - viewport.top - 8;
      }
    });
  }, []);
  const [isSharingExpression, setIsSharingExpression] = useState(false);
  const [expressionShareNotice, setExpressionShareNotice] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isPreparingPicture, setIsPreparingPicture] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const [candidateFeedbackEntries, setCandidateFeedbackEntries] = useState(() =>
    normalizeExpressionCandidates(
      initialDraft?.status === 'draft'
        ? initialDraft.snapshot.candidateFeedbackEntries
        : initialCandidateFeedbackDraftRef.current
        ? initialCandidateFeedbackDraftRef.current.candidates
        : [],
      initialLoopStateRef.current.candidateSentences
    )
  );
  const [candidateFeedbackNotice, setCandidateFeedbackNotice] = useState('');
  const [candidatesRejected, setCandidatesRejected] = useState(
    Boolean(
      initialDraft?.status === 'draft'
        ? initialDraft.snapshot.rejected
        : initialCandidateFeedbackDraftRef.current?.rejected
    )
  );
  const candidatesRejectedRef = useRef(candidatesRejected);
  const [playbackPhrase, setPlaybackPhrase] = useState(null);
  const [candidatePreviewOpen, setCandidatePreviewOpen] = useState(false);
  const [candidatePreviewRestore, setCandidatePreviewRestore] = useState(null);
  // Never carry an attribution choice into another view, revision or mount.
  React.useLayoutEffect(
    () => {
      setSourcePrompt(null);
      return () => {
        sourcePromptRef.current = null;
      };
    },
    [
      confirmation.state,
      loopState,
      active,
      candidatePreviewOpen,
      showSentenceTools,
      showPictureTools,
      candidatesRejected,
      isPreparingPicture,
      restoreChoice,
      conversationSessionId
    ]
  );
  useEffect(
    () => {
      setCandidatePreviewOpen(false);
    },
    [active, outputSignature, conversationSessionId]
  );
  const [savedPlaybackNotice, setSavedPlaybackNotice] = useState('');
  const savedPlaybackPending = useRef(false);
  const savedPlaybackCounted = useRef(false);
  const savedRequestRef = useRef(null);
  const appliedSavedRef = useRef(null);
  const applySavedPending = useRef(false);
  const [lifeContext, setLifeContext] = useState(null);
  const contextPhrases = filterSavedPhrasesByLifeContext(
    savedPhrases,
    lifeContext
  );
  const playRunRef = useRef(0);
  const aiRunRef = useRef(0);
  const aiPendingRef = useRef(false);
  const aiTimeoutsRef = useRef(new Set());
  const previousAiContextRef = useRef(aiContextKey);
  const speechTimeoutsRef = useRef(new Set());
  const previousOutputSignatureRef = useRef(null);
  const previousOutputSnapshotRef = useRef(null);
  const previousConversationSessionRef = useRef(conversationSessionId);
  const candidateFeedbackDraftIdRef = useRef(
    initialCandidateFeedbackDraftRef.current
      ? initialCandidateFeedbackDraftRef.current.id
      : null
  );
  const playbackActiveRef = useRef(false);
  const loopStateRef = useRef(loopState);
  const stopPlaybackRef = useRef(null);
  const shareRunRef = useRef(0);
  const sharePendingRef = useRef(false);
  const shareMountedRef = useRef(true);
  const shareContextRef = useRef(null);
  const appliedClarificationChoiceRef = useRef(null);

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
      }
    },
    [output, loopState, isConfirmed, repairSource]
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

  stopPlaybackRef.current = stopPlaybackQueue;

  useEffect(() => {
    if (!expressionDraftService) return;
    // Redux's legacy output is not a second restore source. Clear its visible
    // copy until the person explicitly resumes this scope's ordered snapshot.
    if (initialDraft || initialBlocked) onApplyOutput([]);
    // This is a once-per-scope startup operation, not an output-change effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(
    () => {
      if (!draftReadyRef.current) return;
      if (awaitingInitialClearRef.current) {
        if (output.length) return;
        awaitingInitialClearRef.current = false;
      }
      const outputChanged =
        previousOutputSnapshotRef.current !== outputSnapshotKey;
      const sessionChanged =
        previousConversationSessionRef.current !== conversationSessionId;
      const negationChanged =
        previousNegationReviewRef.current !== negationReviewKey;
      const current = loopStateRef.current;
      const updateNegation =
        !draftCompletedRef.current &&
        (negationChanged || sessionChanged) &&
        (negationReview
          ? current.candidateProvider !== EXPRESSION_NEGATION_REVIEW ||
            current.candidateSentences[1] !== negationReviewKey
          : current.candidateProvider === EXPRESSION_NEGATION_REVIEW);
      const candidatesChanged = outputChanged || updateNegation;
      if (!candidatesChanged && !sessionChanged && !negationChanged) return;

      const isInitial = previousOutputSignatureRef.current === null;
      previousOutputSignatureRef.current = outputSignature;
      previousOutputSnapshotRef.current = outputSnapshotKey;
      previousConversationSessionRef.current = conversationSessionId;
      previousNegationReviewRef.current = negationReviewKey;
      const clarificationPartnerState = clarificationActive
        ? buildPartnerExpressionLoopState(output)
        : null;
      const clarificationLocalState =
        clarificationPartnerState &&
        (!clarificationPartnerState.needsPartnerChoice ||
          clarificationPartnerState.candidateSentences.length > 1)
          ? clarificationPartnerState
          : buildLocalExpression(output);
      const nextState = candidatesChanged
        ? negationReview || clarificationLocalState
        : current;

      if (candidatesChanged) {
        if (outputChanged || sessionChanged) {
          setPartnerText('');
          signedHereRef.current = null;
        }
        if (!isInitial) {
          draftCompletedRef.current = false;
        }
        if (!isInitial) {
          if (playbackActiveRef.current) stopPlaybackRef.current();
          else onCancelSpeech();
        }
        aiRunRef.current += 1;
        aiPendingRef.current = false;
        aiTimeoutsRef.current.forEach(timeoutId => clearTimeout(timeoutId));
        aiTimeoutsRef.current.clear();
        if (nextState.candidateProvider === EXPRESSION_NEGATION_REVIEW)
          setShowSentenceTools(true);
        setLoopState(nextState);
        loopStateRef.current = nextState;
        setCandidatePhase(
          nextState.candidateSentences.length ? 'ready' : 'idle'
        );
        setSpeechAvailable(true);
        setIsSaved(false);
        setFavoriteSaveError('');
        setExpressionConfirmError('');
        setIsSharingExpression(false);
        setExpressionShareNotice('');
        setIsGeneratingAi(false);
        setAiNotice('');
        setPendingAiRecovery(null);
        setConfirmedSemanticDiffs({});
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
        draftCompletedRef.current = false;
        signedHereRef.current = null;
        setRepairSource(null);
        aiRunRef.current += 1;
        aiPendingRef.current = false;
        aiTimeoutsRef.current.forEach(timeoutId => clearTimeout(timeoutId));
        aiTimeoutsRef.current.clear();
        onCancelSpeech();
      }
    },
    [
      candidateFeedbackDrafts,
      conversationSessionId,
      onCancelSpeech,
      output,
      outputSignature,
      outputSnapshotKey,
      negationReview,
      negationReviewKey,
      resetCandidateFeedback,
      active,
      partnerClarification,
      restoreChoice
    ]
  );

  // Opening clarification is not consent to replace a rejected group.
  useEffect(
    () => {
      if (clarificationActive) setShowSentenceTools(true);
    },
    [clarificationActive]
  );

  useEffect(
    () => {
      if (
        !clarificationAdoptedChoice ||
        appliedClarificationChoiceRef.current ===
          clarificationAdoptedChoice.requestId
      ) {
        return;
      }
      appliedClarificationChoiceRef.current =
        clarificationAdoptedChoice.requestId;
      const { sentence, reviewedOutput } = clarificationAdoptedChoice;
      // Consume even a blocked reply so it cannot replay after manual undo.
      if (
        sentence &&
        output.length &&
        !isConfirmed &&
        !isNegationReview &&
        !candidatesRejectedRef.current &&
        draftReadyRef.current &&
        !draftCompletedRef.current
      ) {
        cancelPendingAi();
        discardCandidateFeedbackDraft();
        const next = {
          ...buildPartnerExpressionLoopState(output),
          candidateSentences: [sentence],
          selectedIndex: 0,
          needsPartnerChoice: true,
          partnerSelected: true,
          candidateProvider: 'clarification-reply',
          ...(Array.isArray(reviewedOutput) && reviewedOutput.length
            ? { reviewedOutputsBySentence: { [sentence]: reviewedOutput } }
            : {})
        };
        draftCompletedRef.current = false;
        nextFocusRef.current = { type: 'confirm' };
        loopStateRef.current = next;
        setLoopState(next);
        setCandidateFeedbackEntries(
          normalizeExpressionCandidates([], next.candidateSentences)
        );
        setCandidateFeedbackNotice('');
        setCandidatePhase('ready');
        setShowSentenceTools(true);
        setExpressionConfirmError('');
        setAiNotice('已选定回问意思，请点击“确认”保存本次表达。');
      }
      if (onClarificationAdoptedHandled) {
        onClarificationAdoptedHandled(clarificationAdoptedChoice.requestId);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [clarificationAdoptedChoice]
  );

  useEffect(
    () => {
      if (
        !draftReadyRef.current &&
        ['reuse', 'play'].includes(savedPhraseRequest?.mode)
      )
        return;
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
      // Reconcile this render's output first. An explicit full-sentence command
      // must not be overwritten by that same render's stale output props.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [savedPhraseRequest, restoreChoice]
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

  function persistDraft(extra = {}, options = {}) {
    if (!expressionDraftService) return true;
    if (!draftReadyRef.current || draftCompletedRef.current) return false;
    try {
      expressionDraftService.save(currentDraftSnapshot(extra), options);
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
        !draftReadyRef.current ||
        draftCompletedRef.current ||
        previousOutputSnapshotRef.current !== outputSnapshotKey ||
        JSON.stringify(loopState.outputSnapshot) !== outputSnapshotKey
      )
        return;
      if (lastDraftSnapshotRef.current === draftSnapshotKey) return;
      persistDraft();
      // Snapshot is the complete local payload; no network or playback here.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    },
    [draftSnapshotKey, outputSnapshotKey, restoreChoice, expressionDraftService]
  );

  useEffect(
    () => {
      const record = expressionDraftService?.getCurrent();
      const pending =
        record?.status === 'draft' ? record.snapshot.pendingAi || null : null;
      if (active) {
        if (expressionDraftService) setPendingAiRecovery(pending);
        return;
      }
      playRunRef.current += 1;
      aiRunRef.current += 1;
      aiPendingRef.current = false;
      aiTimeoutsRef.current.forEach(timeoutId => clearTimeout(timeoutId));
      aiTimeoutsRef.current.clear();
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
      onCancelSpeech();
    },
    [active, onCancelSpeech, invalidateExpressionShare, expressionDraftService]
  );

  useEffect(
    () => {
      if (previousAiContextRef.current === aiContextKey) return;
      previousAiContextRef.current = aiContextKey;
      aiRunRef.current += 1;
      aiPendingRef.current = false;
      aiTimeoutsRef.current.forEach(timeoutId => clearTimeout(timeoutId));
      aiTimeoutsRef.current.clear();
      setIsGeneratingAi(false);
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
      onCancelSpeech();
    },
    [aiContextKey, invalidateExpressionShare, onCancelSpeech]
  );

  function continueDraft() {
    if (!initialDraft || initialDraft.status !== 'draft') return;
    let current;
    try {
      current = expressionDraftService.load();
    } catch (error) {
      setInitialDraft(null);
      setDraftSaveFailed(true);
      setDraftNotice(
        `上次表达暂时无法读取：${error.message}。原存储未被改写。`
      );
      return;
    }
    if (JSON.stringify(current) !== JSON.stringify(initialDraft)) {
      const resumable = current?.status === 'draft' ? current : null;
      setInitialDraft(resumable);
      setPendingAiRecovery(resumable?.snapshot.pendingAi || null);
      setDraftNotice(
        resumable
          ? '上次表达已在另一页面更新，请核对后选择是否继续。'
          : '上次表达已结束，可以开始新表达。'
      );
      return;
    }
    const snapshot = current.snapshot;
    const restored = restoreExpressionCandidateRows(
      snapshot.pipeline,
      snapshot.candidateFeedbackEntries || []
    );
    previousOutputSignatureRef.current = restored.pipeline.outputSignature;
    previousOutputSnapshotRef.current = JSON.stringify(
      restored.pipeline.outputSnapshot
    );
    previousConversationSessionRef.current = conversationSessionId;
    autoReadPrevOutputRef.current = restored.pipeline.outputSnapshot;
    autoReadControllerRef.current?.cancel({ stopActivePlayback: true });
    setLoopState(restored.pipeline);
    setRepairSource(snapshot.repairSource || null);
    loopStateRef.current = restored.pipeline;
    candidatesRejectedRef.current = Boolean(snapshot.rejected);
    setCandidatesRejected(Boolean(snapshot.rejected));
    setCandidateFeedbackEntries(restored.feedback);
    setCandidatePhase(
      restored.pipeline.candidateSentences.length ? 'ready' : 'idle'
    );
    draftReadyRef.current = true;
    awaitingInitialClearRef.current = false;

    setRestoreChoice('active');
    onApplyOutput(restored.pipeline.outputSnapshot);
    setDraftNotice('已恢复上次表达；请主动选择、播报或确认，不会自动播放。');
  }

  function discardAndStart() {
    try {
      if (expressionDraftService) expressionDraftService.discard();
      const empty = buildExpressionLoopState([]);
      draftReadyRef.current = true;
      draftCompletedRef.current = false;
      signedHereRef.current = null;
      previousOutputSignatureRef.current = empty.outputSignature;
      previousOutputSnapshotRef.current = '[]';
      autoReadPrevOutputRef.current = [];
      autoReadControllerRef.current?.cancel({ stopActivePlayback: true });

      loopStateRef.current = empty;
      setLoopState(empty);
      setRepairSource(null);
      candidatesRejectedRef.current = false;
      setCandidatesRejected(false);
      setCandidateFeedbackEntries([]);
      setPendingAiRecovery(null);
      setCandidatePhase('idle');

      setDraftSaveFailed(false);
      setConfirmingDiscard(false);
      setRestoreChoice('active');
      onApplyOutput([]);
      setDraftNotice('已开始新表达；原图库、收藏和历史保持不变。');
    } catch (error) {
      setDraftNotice(`无法开始新表达：${error.message}。原草稿已保留。`);
      setDraftSaveFailed(true);
    }
  }

  useEffect(
    () => {
      const speechTimeouts = speechTimeoutsRef.current;
      const aiTimeouts = aiTimeoutsRef.current;
      autoReadMountedRef.current = true;

      return () => {
        autoReadMountedRef.current = false;
        playRunRef.current += 1;
        aiRunRef.current += 1;
        aiPendingRef.current = false;
        aiTimeouts.forEach(timeoutId => clearTimeout(timeoutId));
        aiTimeouts.clear();
        playbackActiveRef.current = false;
        autoReadControllerRef.current?.dispose();
        speechTimeouts.forEach(timeoutId => window.clearTimeout(timeoutId));
        speechTimeouts.clear();
        onCancelSpeech();
      };
    },
    [onCancelSpeech]
  );

  function cancelSelectedTileAutoRead(options = {}) {
    autoReadControllerRef.current?.cancel({
      stopActivePlayback: true,
      ...options
    });
  }

  if (!autoReadControllerRef.current) {
    autoReadControllerRef.current = createSelectedTileAutoReadController({
      setTimer: (callback, delay) => window.setTimeout(callback, delay),
      clearTimer: timerId => window.clearTimeout(timerId),
      onStateChange: next => {
        if (autoReadMountedRef.current) setAutoReadState(next);
      },
      onCancelPlayback: () => {
        if (playbackActiveRef.current) {
          playbackActiveRef.current = false;
          playRunRef.current += 1;
          if (autoReadMountedRef.current) {
            setCandidatePhase(
              loopStateRef.current.candidateSentences.length ? 'done' : 'idle'
            );
          }
        }
        onCancelSpeechRef.current();
      },
      onTrigger: async (plan, isCurrent) => {
        if (!autoReadMountedRef.current || !isCurrent()) return;
        const runId = ++playRunRef.current;
        playbackActiveRef.current = true;
        if (autoReadMountedRef.current) setCandidatePhase('playing');
        let allOk = true;
        for (let i = 0; i < plan.segments.length; i += 1) {
          if (
            !autoReadMountedRef.current ||
            !isCurrent() ||
            playRunRef.current !== runId
          ) {
            return;
          }
          const segment = plan.segments[i];
          const ok = await speakSentenceRef.current(segment.text, [
            segment.tile
          ]);
          if (!ok) allOk = false;
        }
        if (autoReadMountedRef.current && playRunRef.current === runId) {
          playbackActiveRef.current = false;
          setSpeechAvailable(allOk);
          setCandidatePhase(
            loopStateRef.current.candidateSentences.length ? 'done' : 'idle'
          );
        }
      }
    });
  }

  const autoReadReviewing =
    !active ||
    emergencyActive ||
    clarificationActive ||
    isNegationReview ||
    isFollowupClarification ||
    isClarificationReply ||
    candidatesRejected ||
    restoreChoice !== 'active' ||
    Boolean(sourcePrompt);

  useEffect(
    () => {
      const prevOutput = autoReadPrevOutputRef.current;
      const prevBoardId = autoReadPrevBoardIdRef.current;
      const prevSessionId = autoReadPrevSessionIdRef.current;
      autoReadPrevOutputRef.current = output;
      autoReadPrevBoardIdRef.current = activeBoardId;
      autoReadPrevSessionIdRef.current = conversationSessionId;

      if (
        !selectedTileAutoReadEnabled ||
        autoReadReviewing ||
        prevBoardId !== activeBoardId ||
        prevSessionId !== conversationSessionId ||
        !output.length
      ) {
        cancelSelectedTileAutoRead();
        return;
      }

      if (prevOutput === output) return;

      if (isAppendedOutputSequence(prevOutput, output)) {
        const plan = buildSelectedTileAutoReadPlan(output, {
          enabled: selectedTileAutoReadEnabled,
          delaySeconds: selectedTileAutoReadDelaySeconds,
          isReviewing: autoReadReviewing
        });
        if (plan) autoReadControllerRef.current.schedule(plan);
        else cancelSelectedTileAutoRead();
        return;
      }

      cancelSelectedTileAutoRead();
    },
    [
      active,
      activeBoardId,
      autoReadReviewing,
      conversationSessionId,
      output,
      selectedTileAutoReadDelaySeconds,
      selectedTileAutoReadEnabled
    ]
  );

  function speakSentence(sentence, playbackOutput = output) {
    const runId = playRunRef.current;
    setSpeechFailureDetail(null);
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
          speechTimeoutsRef.current.delete(timeoutId);
        }
        resolve(success);
      };

      timeoutId = window.setTimeout(
        () => finish(false),
        SPEECH_COMPLETION_TIMEOUT_MS
      );
      speechTimeoutsRef.current.add(timeoutId);

      try {
        const result = onSpeak(
          sentence,
          event => {
            if (!completed && playRunRef.current === runId) {
              if (event?.reason === 'stopped') {
                playRunRef.current += 1;
                playbackActiveRef.current = false;
                if (savedPlaybackPending.current) {
                  savedPlaybackPending.current = false;
                  setSavedPlaybackNotice('播报已停止，原句和图片仍保留。');
                }
                setCandidatePhase(
                  loopStateRef.current.candidateSentences.length
                    ? 'done'
                    : 'idle'
                );
              } else if (event?.message && event?.code) {
                setSpeechFailureDetail(event);
              }
            }
            finish(!event?.error);
          },
          playbackOutput
        );
        if (result && typeof result.catch === 'function') {
          result.catch(() => finish(false));
        }
      } catch (error) {
        finish(false);
      }
    });
  }
  speakSentenceRef.current = speakSentence;

  function stopPlaybackQueue() {
    savedPlaybackPending.current = false;
    if (!playbackActiveRef.current) return;
    playbackActiveRef.current = false;
    playRunRef.current += 1;
    onCancelSpeech();
    setCandidatePhase(
      loopStateRef.current.candidateSentences.length ? 'done' : 'idle'
    );
  }

  function handlePatientInteraction(event) {
    // Leave the explicit stop button mounted until its own activation runs.
    if (event?.target?.closest?.('[data-patient-action="stop"]')) return;
    // Folding sentence tools during playback must leave the stop control usable.
    if (
      playbackActiveRef.current &&
      event?.target?.closest?.(
        'button[aria-controls="expression-sentence-tools"]'
      )
    )
      return;
    // Let auto-read pause/cancel/resume controls manage themselves.
    if (event?.target?.closest?.('[data-auto-read-control]')) return;
    // S05: Pause pending auto-read when the person touches, scrolls, or navigates.
    autoReadControllerRef.current?.pause();
  }

  function handleEditedOutput(nextOutput) {
    if (nextOutput === output) return;
    cancelSelectedTileAutoRead();
    cancelExpressionShare();
    if (playbackActiveRef.current) stopPlaybackQueue();
    else onCancelSpeech();
    if (confirmation.current().confirmation)
      confirmation.send('WITHDRAW_CONFIRMATION');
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
        expressionDraftService.save(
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
    onCancelSpeech();
    if (confirmation.current().confirmation)
      confirmation.send('WITHDRAW_CONFIRMATION');
    draftCompletedRef.current = false;
    signedHereRef.current = null;
    previousOutputSnapshotRef.current = JSON.stringify(nextOutput);
    previousOutputSignatureRef.current = nextState.outputSignature;
    loopStateRef.current = nextState;
    setLoopState(nextState);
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
    aiTimeoutsRef.current.forEach(timeoutId => clearTimeout(timeoutId));
    aiTimeoutsRef.current.clear();
    setIsGeneratingAi(false);
  }

  function handleStopPlayback() {
    cancelSelectedTileAutoRead();
    cancelPendingAi();
    stopPlaybackQueue();
  }

  function handleRejectCandidates() {
    if (!loopStateRef.current.candidateSentences.length) return;
    setPartnerText('');
    signedHereRef.current = null;
    sourcePromptRef.current = null;
    setSourcePrompt(null);
    cancelExpressionShare();
    // Change the guard synchronously, before storage or a provider callback.
    confirmation.send('REJECT_ALL');
    candidatesRejectedRef.current = true;
    setCandidatesRejected(true);
    handleStopPlayback();
    onCancelSpeech();

    draftCompletedRef.current = false;
    // Persist the stop before waiting for a render or feedback bookkeeping.
    persistDraft({ rejected: true });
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
    }
  }

  function handleNeitherCandidate() {
    handleRejectCandidates();
    if (onContinueClarification) onContinueClarification();
  }

  function handleUndoRejection() {
    if (
      !candidatesRejectedRef.current ||
      loopState !== loopStateRef.current ||
      !shareMountedRef.current
    )
      return;
    handleStopPlayback();
    try {
      const id = candidateFeedbackDraftIdRef.current;
      if (id && onDiscardCandidateFeedbackDraft(id) === false)
        throw new Error('Rejection not removed');
    } catch (_) {
      setCandidateFeedbackNotice(copy.rejectionUndoFailed);
      return;
    }
    const feedback = normalizeExpressionCandidates(
      [],
      loopStateRef.current.candidateSentences
    );
    if (
      !persistDraft({ rejected: false, candidateFeedbackEntries: feedback })
    ) {
      setCandidateFeedbackNotice(copy.rejectionUndoFailed);
      return;
    }
    candidateFeedbackDraftIdRef.current = null;
    confirmation.send('UPDATE_INPUT_OR_CANDIDATES', {
      snapshot: buildExpressionConfirmationSnapshot(loopStateRef.current),
      refresh: true
    });
    candidatesRejectedRef.current = false;
    setCandidatesRejected(false);
    setCandidateFeedbackEntries(feedback);
    setCandidateFeedbackNotice('');
    setAiNotice(copy.rejectionUndone);
    // No new request or autoplay schedule: undo only restores the choices.
  }

  function outputRequest(state = confirmation.state) {
    return { ...state.confirmation, trigger: 'explicit' };
  }

  function canExecute(request) {
    return (
      active &&
      !candidatesRejectedRef.current &&
      assertCanExecuteConfirmedOutput(confirmation.current(), request).allowed
    );
  }

  function cancelConfirmedOutput(type) {
    confirmation.send(type);
    cancelExpressionShare();
    handleStopPlayback();
    draftCompletedRef.current = false;
    signedHereRef.current = null;
  }

  function getReviewedExpressionState(state = loopState) {
    if (isFollowupClarification || isClarificationReply) {
      if (!state.partnerSelected) return null;
      const sentence = state.candidateSentences[state.selectedIndex];
      const reviewedOutput =
        state.reviewedOutputsBySentence?.[sentence] ||
        resolveFollowupReviewedOutput(sentence, boards);
      if (!Array.isArray(reviewedOutput) || !reviewedOutput.length) return null;
      return {
        ...state,
        outputSnapshot: reviewedOutput,
        outputSignature: buildExpressionOutputSignature(reviewedOutput)
      };
    }
    if (!isNegationReview || state.selectedIndex === 0) return state;
    const option = candidatePictures.get(
      state.candidateSentences[state.selectedIndex]
    );
    if (
      !state.partnerSelected ||
      !option?.negationCard ||
      option.needsAssistance
    )
      return null;
    if (state.outputSnapshot[1]?.label === '不') return state;
    // Keep the three originally chosen cards in place in the editor. Use the
    // reviewed negation card for the confirmed record, playback and favorites.
    const [subject, ...rest] = state.outputSnapshot;
    const reviewedOutput = [subject, option.negationCard, ...rest];
    return {
      ...state,
      outputSnapshot: reviewedOutput,
      outputSignature: buildExpressionOutputSignature(reviewedOutput)
    };
  }

  function handlePlayOne(index, playApproved = false, pictureButton) {
    if (
      candidatesRejectedRef.current ||
      !loopState.candidateSentences[index] ||
      (index === 0 && originalWordsPending)
    ) {
      return;
    }
    if (playApproved) {
      void handleReplayConfirmed();
      return;
    }
    const option = candidatePictures.get(loopState.candidateSentences[index]);
    if (
      !playApproved &&
      (isNegationReview ||
        isFollowupClarification ||
        option?.pictures.some(picture => picture.transferRecipient))
    ) {
      if (isConfirmed) return;
      const images = pictureButton?.querySelectorAll('img');
      if (!option || option.needsAssistance) return;
      if (
        !images ||
        images.length !== option.pictures.length ||
        Array.from(images).some(img => !img.complete || !img.naturalWidth)
      ) {
        setAiNotice('图卡还未完整显示，请稍后重试或请家属协助。');
        return;
      }
    }

    handleFocusCandidate(index);
  }

  async function handleReplayConfirmed() {
    const request = outputRequest();
    if (!canExecute(request)) return;
    const reviewed = getReviewedExpressionState();
    if (!reviewed) return;
    const runId = ++playRunRef.current;
    cancelSelectedTileAutoRead();
    playbackActiveRef.current = true;
    onCancelSpeech();
    setCandidatePhase('playing');
    setSpeechAvailable(true);
    const success = await speakSentence(
      reviewed.candidateSentences[request.candidateId],
      reviewed.outputSnapshot
    );
    if (playRunRef.current === runId && canExecute(request)) {
      playbackActiveRef.current = false;
      setSpeechAvailable(success);
      setCandidatePhase('done');
    }
  }

  function handleFocusCandidate(index) {
    if (candidatesRejectedRef.current || !loopState.candidateSentences[index])
      return;
    const current = confirmation.current();
    if (current.status === CONFIRMATION_STATUS.abstain) return;
    if (confirmation.state !== current) return;
    if (current.confirmation && current.selectedCandidateId !== index) {
      cancelConfirmedOutput('WITHDRAW_CONFIRMATION');
    }
    const option = candidatePictures.get(loopState.candidateSentences[index]);
    const pictures = !option?.needsAssistance
      ? normalizeConfirmedExpressionPictures(
          option?.pictures,
          loopState.candidateSentences[index]
        )
      : null;
    const next = selectExpressionCandidate(loopState, index, pictures);
    loopStateRef.current = next;
    setLoopState(next);
    const snapshot = buildExpressionConfirmationSnapshot(next);
    const previous = confirmation.current();
    const focused =
      JSON.stringify(snapshot) ===
      JSON.stringify(buildExpressionConfirmationSnapshot(loopState))
        ? previous
        : confirmation.send(
            'UPDATE_INPUT_OR_CANDIDATES',
            { snapshot },
            previous
          );
    confirmation.send('FOCUS_CANDIDATE', { candidateId: index }, focused);
    cancelPendingAi();
    setIsSaved(false);
    setExpressionConfirmError('');
  }

  function handleSavePhrase() {
    if (!canExecute(outputRequest()) || needsWording) return;
    cancelPendingAi();
    handlePatientInteraction();
    const reviewed = getReviewedExpressionState();
    const entry = reviewed && buildExpressionSavedPhraseEntry(reviewed);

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

  function openConfirmationSources() {
    if (
      confirmation.state !== confirmation.current() ||
      !active ||
      candidatesRejectedRef.current ||
      isConfirmed ||
      needsWording ||
      isPreparingPicture ||
      hasAbstained ||
      draftCompletedRef.current
    )
      return;
    const expected = confirmation.state;
    const mustFocus =
      expected.candidates.length !== 1 ||
      loopState.candidateProvider === 'saved-phrase';
    const candidateId =
      expected.focusedCandidateId ??
      (mustFocus ? null : expected.candidates[0]?.id ?? null);
    if (
      candidateId === null ||
      expected.status !== CONFIRMATION_STATUS.unconfirmed
    )
      return;
    const candidate = expected.candidates.find(item => item.id === candidateId);
    if (
      !candidate ||
      expected.requiredFields.some(
        field => !candidate.presentedFields.includes(field)
      )
    ) {
      setExpressionConfirmError(
        '当前图序和说法的意思尚未核对，请修改图卡或补充原句。'
      );
      return;
    }
    cancelPendingAi();
    cancelSelectedTileAutoRead();
    const prompt = {
      state: confirmation.state,
      pipeline: loopState,
      candidateId
    };
    sourcePromptRef.current = prompt;
    setSourcePrompt(prompt);
    setExpressionConfirmError('');
  }

  function handleConfirmExpression(event, basis) {
    if (
      !sourcePrompt ||
      sourcePrompt !== sourcePromptRef.current ||
      sourcePrompt.state !== confirmation.current() ||
      sourcePrompt.pipeline !== loopStateRef.current
    )
      return;
    sourcePromptRef.current = null;
    setSourcePrompt(null);
    if (basis === 'unsure') return;
    let expected = confirmation.state;
    const mustFocus =
      expected.candidates.length !== 1 ||
      loopState.candidateProvider === 'saved-phrase';
    const candidateId =
      expected.focusedCandidateId ??
      (mustFocus ? null : expected.candidates[0].id);
    if (
      !active ||
      expected !== confirmation.current() ||
      candidateId === null ||
      expected.status !== CONFIRMATION_STATUS.unconfirmed
    )
      return;
    const evidence = declaredConfirmation(
      basis,
      expressionProposal(loopState, candidateId)
    );
    if (!evidence) return;
    const candidate = expected.candidates.find(item => item.id === candidateId);
    if (
      !candidate ||
      expected.requiredFields.some(
        field => !candidate.presentedFields.includes(field)
      )
    ) {
      setExpressionConfirmError(
        '当前图序和说法的意思尚未核对，请修改图卡或补充原句。'
      );
      return;
    }
    if (
      isPreparingPicture ||
      candidatesRejectedRef.current ||
      confirmPendingRef.current ||
      draftCompletedRef.current ||
      JSON.stringify(loopState.outputSnapshot) !== outputSnapshotKey
    )
      return;
    if (needsWording) return;
    cancelPendingAi();
    cancelSelectedTileAutoRead();
    handlePatientInteraction();
    const selected = selectExpressionCandidate(loopState, candidateId);
    const reviewed = getReviewedExpressionState(selected);
    if (!reviewed) {
      setExpressionConfirmError('当前图序还不能完整表达否定，请重新核对。');
      return;
    }
    const entry = buildExpressionHistoryEntry(
      reviewed,
      candidateFeedbackEntries
    );

    if (!entry || isConfirmed) {
      return;
    }

    confirmPendingRef.current = true;
    let persisted;
    try {
      if (expressionDraftService) {
        const draft = expressionDraftService.getCurrent()?.snapshot.pipeline;
        const matchesDraft =
          draft &&
          JSON.stringify(draft.outputSnapshot) ===
            JSON.stringify(reviewed.outputSnapshot) &&
          JSON.stringify(draft.confirmedPictures || []) ===
            JSON.stringify(reviewed.confirmedPictures || []) &&
          draft.candidateSentences[candidateId] === entry.sentence &&
          expressionProposal(draft, candidateId) === evidence.proposal;
        if (!matchesDraft && !persistDraft({ pipeline: reviewed })) {
          setExpressionConfirmError(copy.expressionSaveFailed);
          return;
        }
      }
      const finalEntry = {
        ...entry,
        confirmationEvidence: evidence,
        ...(!expressionDraftService && candidateFeedbackDraftIdRef.current
          ? { id: candidateFeedbackDraftIdRef.current }
          : {}),
        sessionId: conversationSessionId,
        recordStatus: 'confirmed'
      };
      persisted = expressionDraftService
        ? expressionDraftService.confirm(finalEntry, candidateId)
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
    if (expected.focusedCandidateId !== candidateId) {
      expected = confirmation.send(
        'FOCUS_CANDIDATE',
        { candidateId },
        expected
      );
    }
    confirmation.send(
      'EXPLICIT_CONFIRM',
      { candidateId, confirmedAt: Date.now() },
      expected
    );
    loopStateRef.current = selected;
    setLoopState(selected);
    draftCompletedRef.current = true;
    signedHereRef.current = {
      id: persisted.id,
      session: conversationSessionId,
      service: expressionDraftService,
      pipeline: selected,
      outputKey: outputSnapshotKey
    };
    if (event?.detail === 0) nextFocusRef.current = { type: 'confirmed' };
    setRepairSource(null);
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
      expressionDraftService.save(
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
    previousOutputSignatureRef.current = next.outputSignature;
    previousOutputSnapshotRef.current = JSON.stringify(next.outputSnapshot);
    awaitingInitialClearRef.current = false;
    draftCompletedRef.current = false;
    signedHereRef.current = null;
    if (event?.detail === 0) nextFocusRef.current = { type: 'wording' };
    loopStateRef.current = next;
    setLoopState(next);
    setRepairSource(source);
    setPartnerText('');
    setCandidatePhase('ready');
    candidatesRejectedRef.current = false;
    candidateFeedbackDraftIdRef.current = null;
    setCandidatesRejected(false);
    setCandidateFeedbackEntries(entries);
    setExpressionConfirmError('');
    setShowSentenceTools(true);
    onApplyOutput(next.outputSnapshot);
  }

  function applyPartnerWording(event) {
    event.preventDefault();
    const sentence = partnerText.trim();
    // A queued submit must still belong to the current, unstopped turn.
    if (
      !sentence ||
      !output.length ||
      isConfirmed ||
      isNegationReview ||
      !active ||
      !shareMountedRef.current ||
      !draftReadyRef.current ||
      draftCompletedRef.current ||
      candidatesRejectedRef.current ||
      confirmation.state !== confirmation.current() ||
      loopState !== loopStateRef.current
    )
      return;
    cancelPendingAi();
    const next = {
      ...buildPartnerExpressionLoopState(output),
      candidateSentences: [sentence],
      originalSentence: sentence,
      needsPartnerChoice: true,
      partnerSelected: true,
      candidateProvider: 'partner'
    };
    draftCompletedRef.current = false;
    nextFocusRef.current = { type: 'confirm' };
    next.selectedIndex = 0;
    const revised = confirmation.send('UPDATE_INPUT_OR_CANDIDATES', {
      snapshot: buildExpressionConfirmationSnapshot(next)
    });
    confirmation.send('FOCUS_CANDIDATE', { candidateId: 0 }, revised);
    loopStateRef.current = next;
    setLoopState(next);
    resetCandidateFeedback(next);
    setCandidatePhase('ready');
    setPartnerText('');
    setExpressionConfirmError('');
  }

  async function handleCopyCandidatePlainText(mode) {
    if (candidatesRejectedRef.current || !loopState.candidateSentences.length) {
      return;
    }
    const clarifyCandidates = originalWordsPending
      ? loopState.candidateSentences.slice(1)
      : loopState.candidateSentences;
    const selectedCandidate =
      loopState.candidateSentences[loopState.selectedIndex] ||
      clarifyCandidates[0] ||
      '';
    const text =
      mode === 'clarify'
        ? formatClarificationCandidatesWechatText(output, clarifyCandidates)
        : formatSingleCandidateWechatText(selectedCandidate);
    if (!text) return;
    cancelPendingAi();
    handlePatientInteraction();
    const result = await shareExpressionPhrase(text, {
      preferDesktopClipboard: true
    });
    setExpressionShareNotice(
      (result && result.message) || '已尝试复制纯文字，请前往微信粘贴发送。'
    );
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
    const request = outputRequest();
    if (!canExecute(request)) return;
    const sentence = loopState.candidateSentences[request.candidateId] || '';
    if (
      !sentence ||
      !canShareExpression(sentence) ||
      typeof onShareExpression !== 'function'
    )
      return;

    const runId = ++shareRunRef.current;
    const isCurrent = () =>
      shareMountedRef.current &&
      canExecute(request) &&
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

    if (isConfirmed) {
      const reviewed = getReviewedExpressionState();
      const entry = reviewed && buildExpressionHistoryEntry(reviewed, next);
      if (!entry) return;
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
    const nextState = buildExpressionLoopStateFromSavedPhrase(item, undefined, {
      localOnly: true
    });
    if (startsNewExpression && expressionDraftService) {
      try {
        // An identical reviewed snapshot is a new expression only after the
        // prior confirmation finished. Persist it before changing the UI;
        // snapshot equality must not retain the completed draft or AI ticket.
        expressionDraftService.save(
          {
            pipeline: nextState,
            rejected: false,
            candidateFeedbackEntries: normalizeExpressionCandidates(
              [],
              nextState.candidateSentences
            ),
            pendingAi: null
          },
          { startNew: true }
        );
      } catch (error) {
        setExpressionConfirmError(
          '新表达暂时未能保存到本机，原内容已保留，请重试载入。'
        );
        return;
      }
      setDraftSaveFailed(false);
      setDraftNotice('已保存到本机');
      setPendingAiRecovery(null);
    }
    cancelExpressionShare();
    cancelPendingAi();
    autoReadPrevOutputRef.current = item.output;
    cancelSelectedTileAutoRead();
    handlePatientInteraction();

    onCancelSpeech();
    if (confirmation.current().confirmation)
      confirmation.send('WITHDRAW_CONFIRMATION');
    onApplyOutput(item.output);
    previousOutputSignatureRef.current = nextState.outputSignature;
    previousOutputSnapshotRef.current = JSON.stringify(item.output);
    draftCompletedRef.current = false;
    signedHereRef.current = null;

    loopStateRef.current = nextState;
    setLoopState(nextState);
    resetCandidateFeedback(nextState);
    setCandidatePhase('ready');
    setSpeechAvailable(true);
    setIsSaved(true);

    setExpressionConfirmError('');
    appliedSavedRef.current = key;
    onUseSavedPhrase(item);
  }

  async function playSavedPhrase(item, options = {}) {
    if (
      !active ||
      !draftReadyRef.current ||
      !shareMountedRef.current ||
      savedPlaybackPending.current ||
      shareContextRef.current.conversationSessionId !== conversationSessionId
    )
      return;
    const sentence = String((item && item.sentence) || '').trim();
    if (!sentence) return;
    const savedOutput = item.output || [];
    const state = confirmDirectOutput({
      output: savedOutput,
      inputText: sentence,
      candidates: [
        {
          id: 'saved-original',
          text: sentence,
          presentedFields: preservesExpressionMeaning(
            savedOutput.map(item => item.label),
            sentence
          )
            ? HIGH_RISK_FIELDS
            : []
        }
      ]
    });
    if (
      !assertCanExecuteConfirmedOutput(state, {
        ...state.confirmation,
        trigger: 'explicit'
      }).allowed
    ) {
      setSavedPlaybackNotice('图片与原句未完整对应，请载入并核对后再播报。');
      if (options.showDialog) setPlaybackPhrase(item);
      return;
    }
    if (playbackActiveRef.current) stopPlaybackQueue();
    else onCancelSpeech();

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
    cancelSelectedTileAutoRead();
    handlePatientInteraction();
    stopPlaybackQueue();
    savedPlaybackPending.current = false;
    savedPlaybackCounted.current = false;
    setPlaybackPhrase(item);
    setSavedPlaybackNotice('仅查看，点击“播报整句”才会播放。');
  }

  function handleCloseSavedPhrasePlayback() {
    savedPlaybackPending.current = false;
    savedPlaybackCounted.current = false;
    if (playbackActiveRef.current) stopPlaybackQueue();
    else onCancelSpeech();
    setPlaybackPhrase(null);
  }

  function showLocalCandidates(notice) {
    const nextState = negationReview || buildPartnerExpressionLoopState(output);
    draftCompletedRef.current = false;
    signedHereRef.current = null;
    setLoopState(nextState);
    loopStateRef.current = nextState;
    resetCandidateFeedback(nextState);
    setCandidatePhase('ready');
    setIsSaved(false);
    setFavoriteSaveError('');
    setExpressionConfirmError('');
    setAiNotice(notice);
  }

  async function handleGenerateAiCandidates(forceOnline = false) {
    if (
      isPreparingPicture ||
      candidatesRejectedRef.current ||
      !output.length ||
      aiPendingRef.current
    )
      return;
    if (hasAbstained) return;
    const startNewDraft = draftCompletedRef.current;
    if (confirmation.current().confirmation)
      cancelConfirmedOutput('WITHDRAW_CONFIRMATION');
    const expected = confirmation.current();
    cancelExpressionShare();
    stopPlaybackQueue();
    if (isNegationReview || negationReview) {
      setAiNotice('请先看图核对是否包含否定。');
      return;
    }
    if (
      (partnerClarification && !forceOnline && !pendingAiRecovery) ||
      !aiAvailable ||
      typeof onGenerateAiSentences !== 'function'
    ) {
      showLocalCandidates(
        partnerClarification ? '已按当前图卡生成本地说法。' : copy.localApplied
      );
      return;
    }

    const local = buildLocalExpression(output);
    const allTurns = Array.isArray(conversationContext?.turns)
      ? conversationContext.turns.slice(-3)
      : [];
    const lastTwoTurns = allTurns.slice(-2);
    const recentSentences =
      lastTwoTurns[lastTwoTurns.length - 1]?.direction === 'receive'
        ? lastTwoTurns
            .filter(turn => turn?.direction === 'receive')
            .map(turn => turn.text)
            .filter(Boolean)
        : [];
    const authorizedTurns = allTurns
      .filter(turn => turn && turn.recordStatus !== 'draft')
      .map(turn => turn.text)
      .filter(Boolean);
    if (!aiSentencePolishEnabled) {
      showLocalCandidates('已在「AI 辅助与数据提供范围」设置中关闭 AI 句子润色，当前使用本地规则。');
      return;
    }
    const allowClarificationContext = Boolean(clarificationContextConsent);
    const requestContextMode = allowClarificationContext
      ? effectiveAiContextDataMode === 'raw'
        ? 'raw'
        : 'redacted'
      : 'off';
    let request = buildCommunicationAiSentenceRequest({
      output,
      boards,
      candidateMode: 'clarification',
      allowClarificationContext,
      aiContextDataMode: requestContextMode,
      context: {
        scene: conversationContext?.scene,
        ...(allowClarificationContext
          ? {
              recentSentences: recentSentences.length
                ? recentSentences
                : authorizedTurns
            }
          : {})
      }
    });
    if (!pendingAiRecovery) {
      const allowed = buildExpressionClarificationChoices(
        request.pictogramLabels
      );
      if (!allowed.length) {
        setAiNotice(copy.aiNoAlternatives);
        return;
      }
      if (
        !evaluateClarificationContextEligibility(
          allowed,
          recentSentences,
          request.pictogramLabels
        ).eligible
      ) {
        showLocalCandidates('已确认的上文还不能区分两种说法，保留原顺序。');
        return;
      }
    }
    const requestContextKey =
      aiContextKey !== undefined
        ? aiContextKey
        : getAiContextKey
        ? getAiContextKey()
        : undefined;
    const matchesIntent = () =>
      confirmation.current() === expected &&
      requestContextKey !== 'unavailable' &&
      (!getAiContextKey || getAiContextKey() === requestContextKey);
    if (
      !conversationSessionId ||
      !matchesIntent() ||
      (conversationContext?.sessionId &&
        conversationContext.sessionId !== conversationSessionId)
    ) {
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
    const polishEpoch = suggestionEpochRef.current;
    const currentAiRun = () => aiRunRef.current === runId && matchesIntent();
    const timeoutMs = resolveCommunicationRequestTimeout(
      aiRequestTimeoutMs,
      COMMUNICATION_AI_SOFT_TIMEOUT_MS
    );
    const abortController =
      typeof AbortController === 'function' ? new AbortController() : null;
    let timedOut = false;
    aiRunRef.current = runId;
    aiPendingRef.current = true;
    setIsGeneratingAi(true);
    setAiNotice('');

    try {
      const requestOptions = {
        isCurrent: currentAiRun,
        timeout: timeoutMs,
        ...(abortController ? { signal: abortController.signal } : {}),
        ...(allowClarificationContext
          ? { allowClarificationContext: true }
          : {})
      };
      const response = await raceWithCommunicationRequestTimeout(
        onGenerateAiSentences(request, requestOptions),
        timeoutMs,
        {
          onTimeout: () => {
            try {
              abortController?.abort();
            } catch (_) {
              // Ignore abort cleanup failures on timeout.
            }
            if (aiRunRef.current === runId) {
              timedOut = true;
              aiRunRef.current += 1;
            }
          },
          registerTimer: id => aiTimeoutsRef.current.add(id),
          unregisterTimer: id => aiTimeoutsRef.current.delete(id)
        }
      );
      if (!currentAiRun()) return;
      if (
        !shouldApplySuggestionPacket({
          frozen: suggestionFreezeRef.current,
          requestEpoch: polishEpoch,
          currentEpoch: suggestionEpochRef.current
        })
      ) {
        return;
      }
      const nextState = applyOnlineExpressionClarifications(local, response);
      if (nextState === local) {
        setAiNotice(copy.aiNoAlternatives);
        setPendingAiRecovery(
          expressionDraftService?.getCurrent()?.snapshot?.pendingAi || null
        );
        return;
      }
      confirmation.send(
        'UPDATE_INPUT_OR_CANDIDATES',
        {
          snapshot: buildExpressionConfirmationSnapshot(nextState),
          clarification: true
        },
        expected
      );
      loopStateRef.current = nextState;
      setLoopState(nextState);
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
      setExpressionConfirmError('');
      setAiNotice(copy.aiApplied);
    } catch (error) {
      const activeForTimeout =
        timedOut && matchesIntent() && aiRunRef.current === runId + 1;
      if (
        (currentAiRun() || activeForTimeout) &&
        error?.code !== 'AI_REQUEST_CONTEXT_CHANGED'
      ) {
        const errorCode =
          error?.response?.data?.error?.code ||
          error?.response?.data?.code ||
          error?.code;
        if (
          errorCode === 'AI_SENTENCE_CONTEXT_INSUFFICIENT' ||
          (errorCode !== 'AI_REQUEST_RESULT_UNKNOWN' &&
            isCommunicationAiFallbackError(error))
        ) {
          showLocalCandidates(getAiFailureMessage(error, copy));
        } else {
          setAiNotice(getAiFailureMessage(error, copy));
        }
        setPendingAiRecovery(
          expressionDraftService?.getCurrent()?.snapshot?.pendingAi || null
        );
        // An unknown request is not a new candidate result. Never restart the
        // previous candidates' countdown while telling the user to recover it.
      }
    } finally {
      if (
        aiRunRef.current === runId ||
        (timedOut && aiRunRef.current === runId + 1)
      ) {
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

  if (restoreChoice !== 'active') {
    const snapshot = initialDraft?.snapshot;
    const sentence =
      (!snapshot?.rejected &&
        snapshot?.pipeline?.candidateSentences?.[
          snapshot.pipeline.selectedIndex
        ]) ||
      snapshot?.pipeline?.outputSnapshot?.map(item => item.label).join(' / ');
    return (
      <div
        className="CommunicationSupportPanel__section CommunicationSupportPanel__draftRestore"
        aria-label="恢复未完成表达"
      >
        <p
          id="expression-draft-save-status"
          role={draftSaveFailed ? 'alert' : 'status'}
        >
          {draftNotice || '有一份未完成的表达，请选择是否继续。'}
        </p>
        {restoreChoice !== 'later' && (
          <>
            {sentence && <p>上次表达：{sentence}</p>}
            {snapshot?.rejected && <p>上次候选已拒绝。</p>}
            {initialDraft?.updatedAt && (
              <p>
                本机保存时间：
                {new Date(initialDraft.updatedAt).toLocaleString()}
              </p>
            )}
            <div className="CommunicationSupportPanel__actions">
              <Button
                id="expression-draft-continue-button"
                variant="contained"
                color="primary"
                disabled={!snapshot}
                onClick={continueDraft}
              >
                继续上次表达
              </Button>
              <Button
                id="expression-draft-new-button"
                variant="outlined"
                onClick={() => setConfirmingDiscard(true)}
              >
                开始新表达
              </Button>
              <Button
                id="expression-draft-defer-button"
                variant="outlined"
                onClick={() => setRestoreChoice('later')}
              >
                稍后处理
              </Button>
            </div>
          </>
        )}
        {restoreChoice === 'later' && (
          <Button onClick={() => setRestoreChoice('pending')}>
            查看待恢复表达
          </Button>
        )}
        {confirmingDiscard && (
          <div role="alert">
            <p>
              将丢弃这份未完成表达；图库、收藏和历史保持不变。丢弃不代表取消已提交的
              AI 执行或退款。
            </p>
            <div className="CommunicationSupportPanel__actions">
              <Button
                id="expression-draft-confirm-new-button"
                onClick={discardAndStart}
              >
                确认开始新表达
              </Button>
              <Button onClick={() => setConfirmingDiscard(false)}>取消</Button>
            </div>
          </div>
        )}
        {Boolean(playbackPhrase) && (
          <React.Suspense fallback={null}>
            <CommunicationPlaybackDialog
              open={Boolean(playbackPhrase)}
              item={playbackPhrase}
              isSpeaking={candidatePhase === 'playing'}
              statusLabel={savedPlaybackNotice}
              replayLabel="播报整句"
              doneLabel="返回"
              onReplay={handleReplaySavedPhrase}
              onStop={onCancelSpeech}
              onClose={handleCloseSavedPhrasePlayback}
            />
          </React.Suspense>
        )}
      </div>
    );
  }

  // Leaving the view revokes live output permissions. History can explain a
  // finished turn but cannot act as a new explicit confirmation.
  const signedHere = signedHereRef.current;
  const closedTurn = Boolean(
    !isConfirmed &&
      draftCompletedRef.current &&
      !candidatesRejected &&
      output.length > 0 &&
      signedHere?.pipeline === loopState &&
      signedHere.outputKey === outputSnapshotKey &&
      signedHere.session === conversationSessionId &&
      signedHere.service === expressionDraftService
  );
  const canRepairLatest = Boolean(
    expressionDraftService &&
      latestConfirmedExpression?.output?.length &&
      latestConfirmedExpression.sessionId === conversationSessionId &&
      !repairSource
  );
  const canRepairClosed =
    closedTurn &&
    canRepairLatest &&
    signedHere.id &&
    latestConfirmedExpression.id === signedHere.id;
  const showRepairAction = closedTurn
    ? canRepairClosed
    : canRepairLatest && (isConfirmed || !output.length);

  function reopenClosedTurn() {
    draftCompletedRef.current = false;
    signedHereRef.current = null;
    setShowPictureTools(true);
  }

  const playbackInProgress = candidatePhase === 'playing';
  const proposedIndex =
    sourcePrompt?.candidateId ??
    confirmation.state.focusedCandidateId ??
    (confirmation.state.candidates.length === 1 &&
    loopState.candidateProvider !== 'saved-phrase'
      ? confirmation.state.candidates[0]?.id ?? 0
      : loopState.selectedIndex ?? 0);
  const proposedSentence = loopState.candidateSentences[proposedIndex];
  const proposal = expressionProposal(loopState, proposedIndex);
  // An exact single literal can reuse the current cards for display. It is
  // not an extra choice and does not supply evidence for a different sentence.
  const literalPictures =
    output.length > 0 &&
    loopState.outputSignature === outputSignature &&
    loopState.candidateSentences.length === 1 &&
    !candidatePictures.has(proposedSentence) &&
    output.every(card => card.label && card.image) &&
    proposedSentence === output.map(card => card.label).join('') + '。'
      ? output.map(card => ({ token: card.label, image: card.image }))
      : undefined;
  const sourceChoices = sourcePrompt &&
    sourcePrompt.state === confirmation.state &&
    sourcePrompt.pipeline === loopState &&
    active &&
    !closedTurn &&
    !candidatesRejected &&
    !isConfirmed &&
    !needsWording &&
    proposedSentence && (
      <div
        className="ExpressionSources"
        ref={revealSourceChoices}
        role="group"
        aria-label="确认当前这句的方式"
      >
        <div className="ExpressionSources__target">
          <CandidatePictograms
            pictures={
              candidatePictures.get(proposedSentence)?.pictures ||
              literalPictures
            }
          />
          <strong>
            {proposal === 'partner'
              ? '伙伴建议 · '
              : proposal === 'ai'
              ? 'AI 建议 · '
              : ''}
            {proposedSentence}
          </strong>
        </div>
        <button
          type="button"
          data-confirm-source="self"
          onClick={event => handleConfirmExpression(event, 'self')}
        >
          <PersonIcon />
          <CheckIcon />
          我确认这句
        </button>
        <button
          type="button"
          data-confirm-source="unsure"
          onClick={event => handleConfirmExpression(event, 'unsure')}
        >
          <UndoIcon />
          再看看
        </button>
        <small>伙伴代录 · 只有本人明确同意这句才选</small>
        <button
          type="button"
          data-confirm-source="pointing"
          aria-label="本人指认这句"
          onClick={event => handleConfirmExpression(event, 'pointing')}
        >
          <GroupIcon />
          <TouchAppIcon />
          本人指认
        </button>
        <button
          type="button"
          data-confirm-source="gesture"
          aria-label="约定手势同意"
          onClick={event => handleConfirmExpression(event, 'gesture')}
        >
          <GroupIcon />
          <CheckIcon />
          手势同意
        </button>
      </div>
    );
  const choiceStatus = closedTurn
    ? canRepairClosed
      ? '上句已确认'
      : '本轮已结束'
    : copy.expressionConfirmed;
  const candidateLabel = index => {
    if (index === 0 && originalWordsPending) return '原图词 · 待澄清';
    if (expressionProposal(loopState, index) === 'partner') return '伙伴建议';
    if (expressionProposal(loopState, index) === 'ai') return 'AI 建议';
    if (isFollowupClarification) return '澄清备选';
    if (isClarificationReply) return '回问确认';
    if (loopState.candidateSentences.length < 2) return undefined;
    if (loopState.needsPartnerChoice && !loopState.partnerSelected) {
      return '可能意思 · 待澄清';
    }
    return expressionProposal(loopState, index) === 'local'
      ? '整理成一句话'
      : '候选句';
  };
  const previewOffset = originalWordsPending && !hasOnlyOriginalWords ? 1 : 0;
  const canContinueClarification = Boolean(
    (onContinueClarification || clarificationActive) &&
      loopState.needsPartnerChoice &&
      !hasOnlyOriginalWords &&
      !isConfirmed
  );
  const previewCandidates =
    candidatePreviewOpen &&
    active &&
    !closedTurn &&
    !candidatesRejected &&
    loopState.outputSignature === outputSignature
      ? loopState.candidateSentences
          .slice(previewOffset)
          .map((text, index) => ({
            text,
            label: candidateLabel(index + previewOffset),
            ...(literalPictures ? { literalPictures } : {}),
            ...(candidatePictures.has(text)
              ? { pictureOption: candidatePictures.get(text) }
              : {}),
            ...(isNegationReview || isFollowupClarification
              ? { requiresPictures: true }
              : {})
          }))
      : [];
  const stopPlaybackButton = (
    <PatientActionButton
      action={PATIENT_ACTION_IDS.stop}
      color="primary"
      variant="outlined"
      onFocus={() => setStopHasFocus(true)}
      onBlur={() => setStopHasFocus(false)}
      onClick={() => {
        handleStopPlayback();
        sentenceDisclosureRef.current?.focus();
      }}
      disabled={!output.length && !isGeneratingAi && !playbackInProgress}
      label="停止"
      ariaLabel={copy.stopSpeech}
    />
  );

  const dockedSuggestions = Boolean(suggestionDock && output.length);
  const pendingSuggestion = pictogramSuggestions.tiles.find(tile =>
    partnerSuggestion?.output === output &&
    tile.id === partnerSuggestion.tileId && tile.boardId === partnerSuggestion.boardId
  );
  const suggestionStrip = pictogramSuggestions.tiles.length > 0 && (
    <div
      className="CommunicationSupportPanel__pictogramSuggestions"
      data-testid="expression-pictogram-suggestions"
      role="group"
      aria-label={
        pictogramSuggestions.mode === PICTOGRAM_SUGGESTION_MODES.recent
          ? copy.recentPictograms
          : copy.nextPictograms
      }
    >
      {!dockedSuggestions && (
        <div className="CommunicationSupportPanel__suggestionHeader">
          <strong>
            {pictogramSuggestions.mode === PICTOGRAM_SUGGESTION_MODES.recent
              ? copy.recentPictograms
              : copy.nextPictograms}
          </strong>
          <span>{copy.pictogramSuggestionsHint}</span>
          <Button
            size="small"
            className="CommunicationSupportPanel__suggestionToggle"
            data-auto-read-control="true"
            aria-expanded={showPictogramSuggestions}
            aria-controls="expression-pictogram-suggestion-list"
            onClick={() => setShowPictogramSuggestions(current => !current)}
          >
            <PatientVisualIcon kind={showPictogramSuggestions ? 'chevronUp' : 'chevronDown'} size={24} />
            {showPictogramSuggestions
              ? copy.collapseSuggestions
              : copy.expandSuggestions}
          </Button>
        </div>
      )}
      {(dockedSuggestions || showPictogramSuggestions) && (
        <div
          id="expression-pictogram-suggestion-list"
          className="CommunicationSupportPanel__suggestionList"
          ref={suggestionListRef}
          tabIndex={0}
          data-suggestion-frozen={suggestionFrozen ? 'true' : 'false'}
          data-suggestion-epoch={suggestionEpochRef.current}
          onTouchStart={freezeSuggestions}
          onPointerDown={freezeSuggestions}
          onMouseEnter={freezeSuggestions}
          onTouchEnd={unfreezeSuggestions}
          onTouchCancel={unfreezeSuggestions}
          onPointerUp={unfreezeSuggestions}
          onPointerCancel={unfreezeSuggestions}
          onMouseLeave={unfreezeSuggestions}
        >
          {pictogramSuggestions.tiles.map(tile => (
            <PatientPictogram key={`${tile.boardId}:${tile.id}`} image={tile.image} label={tile.label}
              render={(visual, needsPartner) => (
                <button type="button" className="CommunicationSupportPanel__pictogramSuggestion"
                  {...touchPressHandlers}
                  onClick={() => {
                    if (needsPartner) {
                      setPartnerSuggestion({ output, tileId: tile.id, boardId: tile.boardId });
                    } else {
                      setPartnerSuggestion(null);
                      handlePictogramSuggestion(tile);
                    }
                  }}
                  aria-label={needsPartner ? `请伙伴解释：${tile.label}` : `${copy.nextPictograms}：${tile.label}`}>
                  {visual}
                  <span>{tile.label}</span>
                </button>
              )} />
          ))}
        </div>
      )}
      {(dockedSuggestions || showPictogramSuggestions) && pendingSuggestion && (
        <div className="CommunicationSupportPanel__actions" role="group" aria-label="伙伴辅助选择">
          <p role="status" className="CommunicationSupportPanel__iconStatus">
            <PatientVisualIcon kind="explain" size={32} />
            <span>请伙伴用实物或动作解释「{pendingSuggestion.label}」，由本人决定是否加入。</span>
          </p>
          <PatientActionButton action={PATIENT_ACTION_IDS.back} label="返回联想" ariaLabel="返回联想"
            onClick={() => setPartnerSuggestion(null)} />
          <PatientActionButton action={PATIENT_ACTION_IDS.confirm} label="本人确认加入原词" ariaLabel="本人确认加入原词"
            onClick={() => {
              setPartnerSuggestion(null);
              handlePictogramSuggestion(pendingSuggestion);
            }} />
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
            startIcon={<ActionPictogramIcon kind="edit" size={24} />}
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
            {showPictureTools ? '收起图卡工具' : '编辑图卡'}
          </Button>
          {dockedSuggestions
            ? active && createPortal(suggestionStrip, suggestionDock)
            : suggestionStrip}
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
          <div id="expression-picture-tools" hidden={!showPictureTools}>
            {renderPictureSearch &&
              renderPictureSearch(
                tile => onApplyOutput([...output, tile]),
                setIsPreparingPicture
              )}
          </div>
        </div>
        {(autoReadState.status === SELECTED_TILE_AUTO_READ_STATUS.waiting ||
          autoReadState.status === SELECTED_TILE_AUTO_READ_STATUS.paused) && (
          <div
            className="CommunicationSupportPanel__autoReadStatus"
            data-testid="selected-tile-auto-read-status"
            data-auto-read-control="true"
            role="status"
            aria-live="polite"
          >
            <div className="CommunicationSupportPanel__autoReadHeader">
              <strong>
                {autoReadState.status === SELECTED_TILE_AUTO_READ_STATUS.paused
                  ? `${copy.autoReadLabel} · 已暂停`
                  : `${copy.autoReadLabel} · ${Math.ceil(
                      autoReadState.remainingMs / 1000
                    )} 秒后按原序朗读`}
              </strong>
              <div className="CommunicationSupportPanel__autoReadControls">
                {autoReadState.status ===
                  SELECTED_TILE_AUTO_READ_STATUS.paused && (
                  <Button
                    size="small"
                    variant="outlined"
                    color="primary"
                    data-auto-read-control="true"
                    onClick={() => autoReadControllerRef.current?.resume()}
                  >
                    {copy.autoReadResume}
                  </Button>
                )}
                <Button
                  size="small"
                  variant="outlined"
                  color="primary"
                  data-auto-read-control="true"
                  onClick={() => cancelSelectedTileAutoRead()}
                >
                  {copy.autoReadCancel}
                </Button>
              </div>
            </div>
            <div
              className="CommunicationSupportPanel__autoReadProgress"
              aria-hidden="true"
            >
              <div
                className={`CommunicationSupportPanel__autoReadProgressBar${
                  autoReadState.status === SELECTED_TILE_AUTO_READ_STATUS.paused
                    ? ' CommunicationSupportPanel__autoReadProgressBar--paused'
                    : ''
                }`}
                style={{
                  animationDuration: `${Math.max(
                    1,
                    autoReadState.remainingMs
                  )}ms`
                }}
              />
            </div>
          </div>
        )}
        {(closedTurn || showRepairAction) && (
          <div className="CommunicationSupportPanel__actions">
            {closedTurn && (
              <span role="status">
                <HistoryIcon />
                {choiceStatus}
              </span>
            )}
            {showRepairAction ? (
              <Button
                type="button"
                color="primary"
                variant="contained"
                startIcon={<EditIcon />}
                className="CommunicationSupportPanel__repairAction"
                onClick={startExpressionRepair}
              >
                改口，更正上一条表达
              </Button>
            ) : (
              <Button onClick={reopenClosedTurn} startIcon={<EditIcon />}>
                重新表达
              </Button>
            )}
          </div>
        )}
        <div
          className="CommunicationSupportPanel__expressionCandidates"
          hidden={closedTurn}
        >
          <Button
            className="CommunicationSupportPanel__expressionDisclosure"
            startIcon={<ActionPictogramIcon kind="confirm" size={24} />}
            ref={sentenceDisclosureRef}
            aria-expanded={showSentenceTools}
            aria-controls="expression-sentence-tools"
            onClick={() => {
              sourcePromptRef.current = null;
              setSourcePrompt(null);
              setShowSentenceTools(value => !value);
            }}
          >
            {showSentenceTools ? '收起确认与修改' : '确认或修改'}
          </Button>
          <div
            className="CommunicationSupportPanel__actions"
            hidden={!playbackInProgress && !isGeneratingAi && !stopHasFocus}
          >
            {stopPlaybackButton}
          </div>
          <div id="expression-sentence-tools" hidden={!showSentenceTools}>
            {onSelectedTileAutoReadChange && (
              <div
                className="CommunicationSupportPanel__autoReadSettings"
                data-auto-read-control="true"
                aria-label={copy.autoReadLabel}
              >
                <strong>{copy.autoReadLabel}</strong>
                <Button
                  size="small"
                  color="primary"
                  variant={
                    selectedTileAutoReadEnabled ? 'contained' : 'outlined'
                  }
                  aria-pressed={Boolean(selectedTileAutoReadEnabled)}
                  data-auto-read-control="true"
                  onClick={() => {
                    cancelSelectedTileAutoRead();
                    onSelectedTileAutoReadChange({
                      enabled: !selectedTileAutoReadEnabled,
                      delaySeconds: selectedTileAutoReadDelaySeconds
                    });
                  }}
                >
                  {selectedTileAutoReadEnabled
                    ? copy.autoReadOn
                    : copy.autoReadOff}
                </Button>
                {SELECTED_TILE_AUTO_READ_DELAYS.map(seconds => (
                  <Button
                    key={seconds}
                    size="small"
                    color="primary"
                    variant={
                      selectedTileAutoReadEnabled &&
                      selectedTileAutoReadDelaySeconds === seconds
                        ? 'contained'
                        : 'outlined'
                    }
                    aria-pressed={
                      selectedTileAutoReadEnabled &&
                      selectedTileAutoReadDelaySeconds === seconds
                    }
                    disabled={!selectedTileAutoReadEnabled}
                    data-auto-read-control="true"
                    onClick={() => {
                      cancelSelectedTileAutoRead();
                      onSelectedTileAutoReadChange({
                        enabled: selectedTileAutoReadEnabled,
                        delaySeconds: seconds
                      });
                    }}
                  >
                    {seconds} 秒
                  </Button>
                ))}
                <span className="CommunicationSupportPanel__hint">
                  {copy.autoReadHint}
                </span>
              </div>
            )}
            {!isConfirmed &&
              !candidatesRejected &&
              candidatePhase !== 'idle' && (
                <p>请先确认句子，再重播、收藏或分享。</p>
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
            {repairSource && (
              <div role="status">
                正在更正原话：{repairSource.sentence}{' '}
                <Button onClick={discardAndStart}>取消本次更正</Button>
              </div>
            )}
            {!candidatesRejected && candidatePhase !== 'idle' && (
              <div
                ref={confirmationActionsRef}
                className="CommunicationSupportPanel__actions"
              >
                <PatientActionButton
                  action={PATIENT_ACTION_IDS.confirm}
                  className="CommunicationSupportPanel__expressionMainAction"
                  color="primary"
                  variant="contained"
                  onClick={openConfirmationSources}
                  disabled={
                    closedTurn ||
                    isPreparingPicture ||
                    !loopState.candidateSentences.length ||
                    isConfirmed ||
                    needsWording ||
                    hasAbstained ||
                    ((confirmation.state.candidates.length > 1 ||
                      loopState.candidateProvider === 'saved-phrase') &&
                      confirmation.state.focusedCandidateId === null)
                  }
                  label={isConfirmed ? '已确认' : '确认'}
                  ariaLabel={
                    isConfirmed
                      ? copy.expressionConfirmed
                      : copy.confirmExpression
                  }
                />
              </div>
            )}
            {sourceChoices}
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
                    ? '整理成一句话'
                    : copy.aiCandidates
                }
                ariaLabel={
                  isGeneratingAi
                    ? copy.aiGenerating
                    : pendingAiRecovery
                    ? '核对上次结果'
                    : partnerClarification || !aiAvailable
                    ? '整理成一句话'
                    : copy.aiCandidates
                }
              />
              {!isConfirmed && !hasAbstained && (
                <Button
                  onClick={() => cancelConfirmedOutput('ABSTAIN_OR_SKIP')}
                >
                  跳过澄清
                </Button>
              )}
              {hasAbstained && (
                <p role="status">已结束澄清，请修改图卡后继续。</p>
              )}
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
                onClick={handleReplayConfirmed}
                disabled={!canExecute(outputRequest())}
                label="播报已确认句"
                ariaLabel={copy.generateAndSpeak}
              />
            </div>
            {!isNegationReview &&
              !candidatesRejected &&
              (partnerClarification || loopState.needsPartnerChoice) &&
              output.length > 0 &&
              !isConfirmed && (
                <details open={repairSource ? true : undefined}>
                  <summary>家属补充说法</summary>
                  <form onSubmit={applyPartnerWording}>
                    <label htmlFor="expression-partner-wording">
                      伙伴建议，待本人核对
                    </label>
                    <input
                      id="expression-partner-wording"
                      ref={partnerWordingRef}
                      value={partnerText}
                      maxLength={240}
                      onChange={event => {
                        const nextValue = event.target.value;
                        if (nextValue.trim()) cancelPendingAi();
                        setPartnerText(nextValue);
                      }}
                    />
                    <Button type="submit" disabled={!partnerText.trim()}>
                      提出这句建议
                    </Button>
                  </form>
                </details>
              )}
            {loopState.needsPartnerChoice &&
              !needsWording &&
              !candidatesRejected && (
                <Button
                  onClick={() => handlePlayOne(loopState.selectedIndex, true)}
                >
                  播报已选句
                </Button>
              )}
            {output.length > 0 && (
              <div className="CommunicationSupportPanel__actions">
                <PatientActionButton
                  action={PATIENT_ACTION_IDS.notUnderstood}
                  variant="outlined"
                  onClick={handleRejectCandidates}
                  label={copy.rejectCandidates}
                  ariaLabel="这组候选都不对，停止并保留图片"
                />
                {candidatesRejected && (
                  <PatientActionButton
                    action={PATIENT_ACTION_IDS.undo}
                    variant="outlined"
                    onClick={handleUndoRejection}
                    label={copy.undoRejection}
                    ariaLabel={copy.undoRejection}
                  />
                )}
              </div>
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
            {aiAvailable && output.length > 0 && hasClarificationChoices && (
              <label
                className="CommunicationSupportPanel__hint"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <input
                  type="checkbox"
                  data-testid="clarification-ai-context-toggle"
                  aria-label="允许本次澄清附带最近 1–3 句脱敏上文"
                  checked={clarificationContextConsent}
                  onChange={event => {
                    const nextValue = Boolean(event.target.checked);
                    setClarificationContextConsent(nextValue);
                    if (typeof onAiClarificationContextChange === 'function') {
                      onAiClarificationContextChange(nextValue);
                    }
                  }}
                />
                <span>
                  {effectiveAiContextDataMode === 'raw'
                    ? '附带最近 1–3 句原样上文辅助澄清（含称呼，不传私图）'
                    : '附带最近 1–3 句脱敏上文辅助澄清（已同步至 AI 数据设置）'}
                </span>
              </label>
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
              <div className="CommunicationSupportPanel__missing" role="status">
                {speechFailureDetail?.message || copy.speechUnavailable}{' '}
                {speechFailureDetail?.suggestLogin && (
                  <span>{speechFailureDetail.hint} </span>
                )}
                <a
                  className="CommunicationSupportPanel__soundLink"
                  href="/settings/speech"
                >
                  <ActionPictogramIcon kind="sound" size={24} />
                  {speechFailureDetail?.suggestEnableCloud
                    ? '开启云端朗读'
                    : '声音设置'}
                </a>
                <WeChatSpeechHint />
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
                !hasOnlyOriginalWords &&
                !isNegationReview
              }
            >
              {candidatePhase === 'playing'
                ? copy.playbackSpeaking
                : isConfirmed
                ? '这句话已确认。'
                : hasOnlyOriginalWords
                ? '请和患者核对意思，再由家属补充说法。'
                : '请选择并确认一句，再播报或分享。'}
            </div>
          )}
          {!candidatesRejected && candidatePhase !== 'idle' && (
            <div className="CommunicationSupportPanel__candidates">
              {loopState.candidateSentences.length > 0 && (
                <Button
                  className="CommunicationSupportPanel__candidateFullscreen"
                  startIcon={
                    <ActionPictogramIcon kind="fullscreen" size={24} />
                  }
                  color="primary"
                  variant="outlined"
                  aria-haspopup="dialog"
                  onClick={event => {
                    handlePatientInteraction(event);
                    setCandidatePreviewOpen(true);
                  }}
                >
                  全屏查看
                </Button>
              )}
              {loopState.needsPartnerChoice && !hasOnlyOriginalWords && (
                <p>
                  请指图选择，家属可对照下方文字核对。
                  {!clarificationActive &&
                    !isConfirmed &&
                    !originalWordsPending &&
                    typeof onContinueClarification === 'function' &&
                    evaluateClarificationHighlightSignal(
                      loopState.outputSnapshot,
                      loopState.candidateSentences
                    ).shouldHighlight && (
                      <button
                        type="button"
                        className="CommunicationSupportPanel__clarifyLaunchBtn CommunicationSupportPanel__clarifyBtn--recommended"
                        data-clarify-highlighted="true"
                        onClick={event => {
                          handlePatientInteraction(event);
                          onContinueClarification();
                        }}
                      >
                        <GroupIcon fontSize="small" />
                        <span>一起澄清核对</span>
                      </button>
                    )}
                </p>
              )}
              {isNegationReview && !isConfirmed && (
                <p role="status">
                  上一句提到否定，请对照两组图核对。
                  {[...candidatePictures.values()].some(
                    option => option.needsAssistance
                  ) && ' 本机缺少能区分意思的图片，请家属协助重新选图。'}
                </p>
              )}
              {loopState.candidateSentences.map((sentence, index) => {
                const sourceComparisonText =
                  (loopState.outputSnapshot || [])
                    .map(item => item.label)
                    .join('') || loopState.candidateSentences[0];
                const semanticDiff =
                  !isNegationReview &&
                  index > 0 &&
                  sourceComparisonText &&
                  sourceComparisonText !== sentence
                    ? analyzeSemanticDiff(sourceComparisonText, sentence)
                    : null;
                const needsSemanticConfirm = Boolean(
                  semanticDiff?.hasMeaningChange &&
                    !confirmedSemanticDiffs[sentence]
                );
                return index === 0 && originalWordsPending ? (
                  <div
                    className="CommunicationSupportPanel__candidateRow"
                    key={sentence}
                  >
                    <span>{sentence}</span>
                    <small>原图词 · 待澄清</small>
                    {!clarificationActive &&
                      !isConfirmed &&
                      typeof onContinueClarification === 'function' && (
                        <button
                          type="button"
                          className="CommunicationSupportPanel__clarifyLaunchBtn CommunicationSupportPanel__clarifyBtn--recommended"
                          data-clarify-highlighted="true"
                          onClick={event => {
                            handlePatientInteraction(event);
                            onContinueClarification();
                          }}
                        >
                          <GroupIcon fontSize="small" />
                          <span>一起澄清核对</span>
                        </button>
                      )}
                  </div>
                ) : (
                  <div
                    className="CommunicationSupportPanel__candidateRow"
                    key={sentence}
                  >
                    {candidatePictures.get(sentence)?.needsAssistance && (
                      <div className="CommunicationSupportPanel__candidateAssistedPictures">
                        <CandidatePictograms
                          pictures={candidatePictures.get(sentence).pictures}
                        />
                        <small>图序需家属辅助解释</small>
                      </div>
                    )}
                    {loopState.candidateSentences.length > 1 && (
                      <span
                        className="CommunicationSupportPanel__candidateIndexBadge"
                        aria-hidden="true"
                      >
                        {formatCardIndexBadge(index - previewOffset)}
                      </span>
                    )}
                    <button
                      className={
                        index === loopState.selectedIndex &&
                        (!loopState.needsPartnerChoice ||
                          loopState.partnerSelected)
                          ? 'CommunicationSupportPanel__candidate CommunicationSupportPanel__candidate--active'
                          : 'CommunicationSupportPanel__candidate'
                      }
                      onClick={event => {
                        if (needsSemanticConfirm) return;
                        handlePlayOne(index, false, event.currentTarget);
                      }}
                      disabled={
                        isNegationReview &&
                        (isConfirmed ||
                          candidatePictures.get(sentence)?.needsAssistance !==
                            false)
                      }
                      aria-label={sentence}
                      aria-pressed={
                        index === loopState.selectedIndex &&
                        (!loopState.needsPartnerChoice ||
                          loopState.partnerSelected)
                      }
                    >
                      {!candidatePictures.get(sentence)?.needsAssistance && (
                        <CandidatePictograms
                          pictures={
                            candidatePictures.get(sentence)?.pictures ||
                            literalPictures
                          }
                        />
                      )}
                      {sentence}
                    </button>
                    {needsSemanticConfirm && (
                      <div
                        className="CommunicationSupportPanel__semanticDiffWarning"
                        role="alert"
                        data-testid="semantic-diff-warning"
                        data-changed-categories={semanticDiff.changedCategories.join(
                          ','
                        )}
                      >
                        <div className="CommunicationSupportPanel__semanticDiffTitle">
                          关键语义变化提醒：{semanticDiff.categoryLabels.join('、')}
                        </div>
                        <div className="CommunicationSupportPanel__semanticDiffBody">
                          {semanticDiff.diffSegments.map((seg, segIndex) =>
                            seg.type === 'removed' ? (
                              <del
                                key={segIndex}
                                className="CommunicationSupportPanel__diffRemoved"
                              >
                                {seg.text}
                              </del>
                            ) : seg.type === 'added' ? (
                              <ins
                                key={segIndex}
                                className="CommunicationSupportPanel__diffAdded"
                              >
                                {seg.text}
                              </ins>
                            ) : (
                              <span key={segIndex}>{seg.text}</span>
                            )
                          )}
                        </div>
                        <Button
                          size="small"
                          variant="contained"
                          color="primary"
                          className="CommunicationSupportPanel__semanticDiffConfirmBtn"
                          data-testid="semantic-diff-confirm-btn"
                          onClick={event => {
                            const row = event.currentTarget.closest(
                              '.CommunicationSupportPanel__candidateRow'
                            );
                            const candidateBtn = row?.querySelector(
                              '.CommunicationSupportPanel__candidate'
                            );
                            setConfirmedSemanticDiffs(current => ({
                              ...current,
                              [sentence]: true
                            }));
                            handlePlayOne(index, false, candidateBtn);
                          }}
                        >
                          确认采用此句
                        </Button>
                      </div>
                    )}
                    {(loopState.candidateSentences.length > 1 ||
                      ['partner', 'ai'].includes(
                        expressionProposal(loopState, index)
                      )) && <small>{candidateLabel(index)}</small>}
                    <div
                      className="CommunicationSupportPanel__candidateFeedbackActions"
                      hidden={!showSentenceTools}
                      role="group"
                      aria-label={`评价候选句：${sentence}`}
                    >
                      <button
                        type="button"
                        className="CommunicationSupportPanel__candidateFeedback"
                        aria-label={`${copy.candidateFeedbackUp}：${sentence}`}
                        aria-pressed={
                          candidateFeedbackEntries[index] &&
                          candidateFeedbackEntries[index].feedback ===
                            CANDIDATE_FEEDBACK.up
                        }
                        onClick={() =>
                          handleCandidateFeedback(index, CANDIDATE_FEEDBACK.up)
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
                );
              })}
              {canContinueClarification && (
                <Button
                  variant="outlined"
                  color="primary"
                  onClick={handleNeitherCandidate}
                >
                  都不是／继续澄清
                </Button>
              )}
              <div
                className="CommunicationSupportPanel__candidateWechatActions"
                role="group"
                aria-label="复制或发送微信纯文字"
              >
                <button
                  type="button"
                  data-testid="expression-copy-selected-text"
                  className="CommunicationSupportPanel__wechatTextBtn"
                  disabled={!loopState.candidateSentences.length || needsWording}
                  onClick={() => handleCopyCandidatePlainText('single')}
                >
                  复制这句文字
                </button>
                {(loopState.candidateSentences.length > 1 ||
                  loopState.needsPartnerChoice) && (
                  <button
                    type="button"
                    data-testid="expression-copy-clarify-text"
                    className="CommunicationSupportPanel__wechatTextBtn"
                    onClick={() => handleCopyCandidatePlainText('clarify')}
                  >
                    复制候选给家属核对
                  </button>
                )}
              </div>
              <div
                className="CommunicationSupportPanel__candidateFeedbackStatus"
                hidden={!showSentenceTools}
                role="status"
              >
                {candidateFeedbackNotice || copy.candidateFeedbackHint}
              </div>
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
                onClick={handleReplayConfirmed}
                disabled={!canExecute(outputRequest())}
                label="重播"
                ariaLabel={copy.replayAll}
              />
              <PatientActionButton
                action={PATIENT_ACTION_IDS.save}
                color="primary"
                variant="outlined"
                onClick={handleSavePhrase}
                disabled={
                  !canExecute(outputRequest()) || isSaved || needsWording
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
                  !canExecute(outputRequest())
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
          {isConfirmed && (
            <Button
              onClick={() => cancelConfirmedOutput('WITHDRAW_CONFIRMATION')}
            >
              撤回确认
            </Button>
          )}
          {favoriteSaveError && (
            <div
              className="CommunicationSupportPanel__candidateFeedbackStatus"
              role="alert"
            >
              {favoriteSaveError}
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
      {Boolean(previewCandidates.length || playbackPhrase) && (
        <React.Suspense fallback={null}>
          <CommunicationPlaybackDialog
            open={Boolean(previewCandidates.length || playbackPhrase)}
            item={playbackPhrase}
            candidates={previewCandidates}
            initialCandidateView={candidatePreviewRestore}
            onCandidateViewRestored={() => setCandidatePreviewRestore(null)}
            referenceText={
              previewOffset && previewCandidates.length
                ? loopState.candidateSentences[0]
                : loopState.needsPartnerChoice &&
                  !loopState.partnerSelected &&
                  !isFollowupClarification &&
                  !isClarificationReply &&
                  !isNegationReview &&
                  previewCandidates.length > 1 &&
                  loopState.originalSentence
                ? loopState.originalSentence
                : undefined
            }
            onChooseCandidate={(index, pictureButton) => {
              setCandidatePreviewOpen(false);
              setCandidatePreviewRestore(null);
              handlePlayOne(index + previewOffset, false, pictureButton);
            }}
            onNeitherCandidate={
              canContinueClarification
                ? () => {
                    setCandidatePreviewOpen(false);
                    setCandidatePreviewRestore(null);
                    handleNeitherCandidate();
                  }
                : undefined
            }
            onOpenDualClarify={
              typeof onOpenDualClarify === 'function' && previewCandidates.length
                ? viewSnapshot => {
                    setCandidatePreviewOpen(false);
                    onOpenDualClarify({
                      source: 'expressCandidate',
                      items: output.slice(),
                      sentence:
                        (loopState.needsPartnerChoice && !loopState.partnerSelected
                          ? loopState.originalSentence
                          : loopState.candidateSentences[0]) ||
                        output
                          .map(item => item?.label)
                          .filter(Boolean)
                          .join(' · '),
                      preMarked: [],
                      onReturn: result => {
                        if (result) return;
                        setCandidatePreviewRestore(viewSnapshot || null);
                        setCandidatePreviewOpen(true);
                      }
                    });
                  }
                : undefined
            }
            isSpeaking={candidatePhase === 'playing'}
            statusLabel={savedPlaybackNotice}
            replayLabel="播报整句"
            doneLabel="返回"
            onReplay={handleReplaySavedPhrase}
            onStop={onCancelSpeech}
            onClose={
              previewCandidates.length
                ? () => setCandidatePreviewOpen(false)
                : handleCloseSavedPhrasePlayback
            }
          />
        </React.Suspense>
      )}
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
  onContinueClarification: PropTypes.func,
  onOpenDualClarify: PropTypes.func,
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
  predictionConversationContext: PropTypes.object,
  aiAvailable: PropTypes.bool,
  aiUnavailableReason: PropTypes.string,
  aiContextKey: PropTypes.string,
  getAiContextKey: PropTypes.func,
  onGenerateAiSentences: PropTypes.func,
  onRecommendTiles: PropTypes.func,
  aiRequestTimeoutMs: PropTypes.number,
  aiRecommendTimeoutMs: PropTypes.number,
  aiClarificationContextEnabled: PropTypes.bool,
  aiContextDataMode: PropTypes.oneOf(['off', 'redacted', 'raw']),
  aiRecommendPrivateTileNames: PropTypes.bool,
  aiSentencePolishEnabled: PropTypes.bool,
  aiTileRecommendationEnabled: PropTypes.bool,
  onAiClarificationContextChange: PropTypes.func,
  candidateFeedbackSyncAvailable: PropTypes.bool,
  expressionDraftService: PropTypes.object,
  allowLegacyOutput: PropTypes.bool,
  active: PropTypes.bool,
  onDraftConfirmed: PropTypes.func,
  partnerClarification: PropTypes.bool,
  requireSelfConfirmation: PropTypes.bool,
  latestConfirmedExpression: PropTypes.object,
  renderPictureSearch: PropTypes.func,
  outputBarVisible: PropTypes.bool,
  suggestionDock: PropTypes.object,
  clarificationActive: PropTypes.bool,
  clarificationAdoptedChoice: PropTypes.shape({
    requestId: PropTypes.string.isRequired,
    sentence: PropTypes.string.isRequired,
    reviewedOutput: PropTypes.arrayOf(PropTypes.object)
  }),
  onClarificationAdoptedHandled: PropTypes.func,
  selectedTileAutoReadEnabled: PropTypes.bool,
  selectedTileAutoReadDelaySeconds: PropTypes.number,
  onSelectedTileAutoReadChange: PropTypes.func,
  onPendingRecoveryChange: PropTypes.func,
  emergencyActive: PropTypes.bool,
  copyOverrides: PropTypes.object
};

ExpressionLoopPanel.defaultProps = {
  activeBoardId: null,
  savedPhrases: [],
  conversationContext: null,
  aiAvailable: false,
  aiUnavailableReason: '',
  onGenerateAiSentences: null,
  onRecommendTiles: null,
  aiRequestTimeoutMs: undefined,
  aiRecommendTimeoutMs: COMMUNICATION_AI_SOFT_TIMEOUT_MS,
  aiClarificationContextEnabled: false,
  aiContextDataMode: null,
  aiRecommendPrivateTileNames: false,
  aiSentencePolishEnabled: true,
  aiTileRecommendationEnabled: true,
  onAiClarificationContextChange: null,
  onUseSavedPhrase: () => {},
  onShareExpression: null,
  onSaveCandidateFeedbackDraft: () => null,
  onDiscardCandidateFeedbackDraft: () => false,
  candidateFeedbackDrafts: [],
  conversationSessionId: '',
  candidateFeedbackSyncAvailable: false,
  clarificationActive: false,
  clarificationAdoptedChoice: null,
  onClarificationAdoptedHandled: null,
  selectedTileAutoReadEnabled: false,
  selectedTileAutoReadDelaySeconds: DEFAULT_SELECTED_TILE_AUTO_READ_DELAY_SECONDS,
  onSelectedTileAutoReadChange: null,
  onPendingRecoveryChange: null,
  emergencyActive: false,
  copyOverrides: null
};
