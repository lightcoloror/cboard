import { boardPreferenceStorage } from '../../../demoMode';
import {
  filterPublicPictureTokens,
  getPersonalPersonTerms
} from '../../../common/communicationSupport/personalPeople';
import {
  recordStuckWord,
  sanitizeStuckWord
} from '../../../common/communicationSupport/stuckWordsTracker';
import { buildCommunicationTileCatalog } from '../../../common/communicationSupport/symbolMatching';
import { clearSavedPhraseUndoSession } from '../../../common/communicationSupport/savedPhraseUse';
import { isUnreleasedPictogramSearchResult } from '../../../common/communicationSupport/pictogramSemantics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { currentImageOperationEpoch } from '../../../common/communicationSupport/imageOperationEpoch';
import { DEFAULT_COMMUNICATION_MEDIA_TIMEOUT_MS } from '../../../common/communicationSupport/communicationAi';
import {
  AI_ASSISTANCE_PREFERENCES_CHANGED_EVENT,
  AI_CONTEXT_DATA_MODES,
  normalizeAiContextDataMode
} from '../../../common/communicationSupport/communicationPreferences';
import CareExpressionBoard from '../../Care/CareExpressionBoard';
import ListenNumbersEntryButton from '../../ListenNumbers/ListenNumbersEntryButton.component';
import { WeChatBanner } from './WeChatGuidance';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import ActionPictogramIcon from './ActionPictogramIcon';
import ProgressiveActionIcon from './ProgressiveActionIcon';
import MicIcon from '@material-ui/icons/Mic';
import TouchAppIcon from '@material-ui/icons/TouchApp';
import LocalHospitalIcon from '@material-ui/icons/LocalHospital';
import shortid from 'shortid';
import { DISPLAY_SIZE_STANDARD } from '../../Settings/Display/Display.constants';
import API from '../../../api';
import { commitPreferences, mergeCboardPreferences } from './nativePreferences';
import {
  createCommunicationSupportSettingsPatch,
  getCommunicationSupportSettings
} from '../../../common/communicationSupport/settingsAdapter';
import { CONVERSATION_SCENES } from '../../../common/communicationSupport/conversationSession';
import {
  buildExpressionOutputSignature,
  evaluateClarificationHighlightSignal
} from '../../../common/communicationSupport/expressionPipeline';
import { browserCommunicationSharePort } from '../../../common/communicationSupport/browserCommunicationShare';
import {
  appendCommunicationHistory,
  appendReceiverCorrection,
  buildCommunicationCloudSettingsPayload,
  COMMUNICATION_PREFERENCES_CHANGED_EVENT,
  confirmReceiverDraft,
  clearPrivatePictograms,
  createReceiverDraft,
  createLocalExpressionDraft,
  discardResumableReceiverRecord,
  getActiveConversationSession,
  getReceiverHistoryRepairStatus,
  getCommunicationStorageScopeKey,
  loadCommunicationHistory,
  loadPersonalImagePreferences,
  loadPersonalImageRuntime,
  loadCommunicationPreferences,
  loadCommunicationSavedPhrases,
  loadConversationContext,
  loadExpressionCandidateFeedbackDrafts,
  loadMissingTokens,
  loadReceiverCorrections,
  loadReceiverRecords,
  loadResumableReceiverRecord,
  mergeCommunicationSettings,
  overwriteCommunicationHistory,
  overwriteCommunicationSavedPhrases,
  overwriteCommunicationSettings,
  loadReceiverCorrectionRevocations,
  mergeReceiverCorrectionRevocations,
  approveReceiverCorrection,
  overwriteReceiverRecords,
  recordMissingTokens,
  recordReceiverPatientFeedback,
  recordReceiverAnswer,
  removeExpressionCandidateFeedbackDraft,
  removePersonalImagePreference,
  resetConversationSession,
  subscribeConversationChanges,
  setConversationScene,
  reviewMissingToken,
  saveExpressionCandidateFeedbackDraft,
  savePersonalImagePreference,
  syncHighContrastBodyClass,
  updateReceiverDraft,
  loadRemotePreparedBoardsState,
  grantRemotePreparedBoardPermission,
  revokeRemotePreparedBoardPermission,
  stageRemotePreparedBoard,
  skipRemotePreparedBoard,
  rejectRemotePreparedBoard
} from '../../../common/communicationSupport/localData';
import {
  buildRemotePreparedTileOutputItem,
  createSimulatedHospitalPreparedBoard,
  getVisibleRemotePreparedBoards,
  normalizeRemotePreparedBoardsState
} from '../../../common/communicationSupport/remotePreparedBoards';
import { browserLocalDeviceDataPort } from '../../../common/communicationSupport/browserLocalDeviceData';
import {
  buildWorkspaceCorrectionMemory,
  forgetWorkspaceCorrectionToken,
  revokeWorkspaceCorrectionRule
} from '../../../common/communicationSupport/correctionMemory';
import {
  applyPersonalImagePreferencesToBoards
} from '../../../common/communicationSupport/personalImagePreferences';
import {
  COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
  loadCommunicationMethodPreferences,
  resolveBoardsWithRealPhotoPreference
} from '../../../common/communicationSupport/communicationMethodPreferences';
import { projectVisibleCommunicationBoards } from '../../../common/communicationSupport/communicationPreferences';
import {
  mergeConfirmedReceiverRecords,
  removeDeletedReceiverHistory
} from '../../../common/communicationSupport/receiverSync';
import { useCommunicationSpeechRecognition } from '../../../common/communicationSupport/communicationSpeech';
import {
  getMissingTokenSuggestions,
  filterMissingTokenResolutionsByCorrectionMemory,
  rejectSuggestion,
  normalizeMissingTokenSuggestions,
  normalizeMissingTokenText
} from '../../../common/communicationSupport/missingTokens';
import { GENERAL_PICTURE_BOARD_ID, getPictureDestinationOptions, resolvePictureInsertionTarget, resolveStoredPictureDestination } from '../../../common/communicationSupport/pictureDestination';
import { ensureTilePastelBackgroundColor } from '../../../common/communicationSupport/pastelColorGate';
import { deduplicateLocalPictures } from '../../../common/communicationSupport/tileDeduplication.cjs';
import { buildRuntimeCommunicationCatalogItem, getRuntimePictogramStorageState, normalizeRuntimePictogram } from '../../../common/communicationSupport/runtimePictogram';
import { createBoardDTO } from '../../../common/communicationSupport/dto';
import {
  PERSONAL_COMMUNICATION_BOARD_ID_PREFIX,
  createPersonalCommunicationBoard
} from '../../../common/communicationSupport/boardManagement';
import { boardDTOToCboardBoard } from '../../../common/communicationSupport/cboardBoardAdapter';
import {
  resolveCommunicationBoardName,
  resolveCommunicationTileLabel
} from '../../../common/communicationSupport/resolvers';
import { addCommunicationSavedPhrase, markCommunicationSavedPhraseUsed } from '../../../common/communicationSupport/savedPhraseManagement';
import { isCareSharedPhrase } from '../../../common/communicationSupport/careSharedPhrases';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import ExpressionLoopPanel from './ExpressionLoopPanel.component';
import ExpressionPictureSearch from './ExpressionPictureSearch.component';
import { resolveBoardName } from '../../../helpers';
import CommunicationOnboardingDialog from './CommunicationOnboardingDialog.component';
import CommunicationWorkspaceDrawer from './CommunicationWorkspaceDrawer.component';
import CommunicationReceiverDialog from './CommunicationReceiverDialog.component';
import DualClarificationDialog from './DualClarificationDialog.component';
import EmergencyCommunicationDialog from './EmergencyCommunicationDialog.component';
import PatientVisualIcon from './PatientVisualIcons';
import { touchPressHandlers } from '../touchPressHandlers';
import CommunicationNetworkStatusNotice from './CommunicationNetworkStatusNotice.component';
import PatientActionButton from './PatientActionButton.component';
import ReceiverLoopPanel from './ReceiverLoopPanel.component';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import SavedPhrasePreparation from './SavedPhrasePreparation.component';
import './CommunicationSupportPanel.css';
import { getCareTextAiAvailability } from '../../../common/communicationSupport/careAiAvailability';
import CandidatePictograms from './CandidatePictograms.component';
import {
  extractClarificationReplyChoices,
  getClarificationQuestionExamples
} from '../../../common/communicationSupport/clarificationFollowups';

const CommunicationManagementDialog = React.lazy(() =>
  import(
    /* webpackChunkName: "communication-management" */ './CommunicationManagementDialog.component'
  )
);

function ClarificationPictures({ items, label }) {
  return (
    <ol className="CommunicationSupportPanel__clarificationPictures" aria-label={label}>
      {items.map((item, index) => (
        <li key={`${item.id || item.label}-${index}`}>
          {item.image ? (
            <LocalSnapshotImage
              src={item.image}
              allowPackaged
              fallback={
                <span className="CommunicationSupportPanel__iconStatus">
                  <PatientVisualIcon kind="brokenImage" size={28} />
                  <span>图片暂不可用</span>
                </span>
              }
            />
          ) : (
            <PatientVisualIcon kind="textCard" size={32} />
          )}
          <span>{item.label}</span>
        </li>
      ))}
    </ol>
  );
}

ClarificationPictures.propTypes = {
  items: PropTypes.arrayOf(PropTypes.object).isRequired,
  label: PropTypes.string.isRequired
};

function ClarificationReply({
  reply,
  originalOutput,
  rejected = false,
  onSelectOption,
  onRejectReply
}) {
  const [pictureNotice, setPictureNotice] = useState('');
  const replyRef = useRef(null);
  const sequence = reply.pictogramSequence;
  const separators = sequence.filter(item => item.originalToken === '还是');
  const separator = separators.length === 1 ? sequence.indexOf(separators[0]) : -1;
  const before = separator > 0
    ? sequence.slice(0, separator).map(item => reply.output[item.preparedOutputIndex]).filter(Boolean) : [];
  const after = separator > 0
    ? sequence.slice(separator + 1).map(item => reply.output[item.preparedOutputIndex]).filter(Boolean) : [];
  const choices = extractClarificationReplyChoices(reply, originalOutput);

  function selectVerifiedOption(option, container) {
    const scope = container || replyRef.current;
    const expectedImages = container
      ? option.reviewedOutput.filter(item => item && item.image).length
      : (reply.output || []).filter(item => item && item.image).length;
    const imgs = scope ? Array.from(scope.querySelectorAll('img')) : [];
    if (
      expectedImages > 0 &&
      (imgs.length < expectedImages || imgs.some(img => !img.complete || !img.naturalWidth))
    ) {
      setPictureNotice('回问图卡还未完整显示，请稍后重试或通过左侧图卡核对。');
      return;
    }
    setPictureNotice('');
    if (onSelectOption) onSelectOption(option);
  }

  return (
    <div ref={replyRef} className="CommunicationSupportPanel__clarificationReply">
      <p>{reply.inputText}</p>
      {separator > 0 && before.length && after.length ? <>
        <ClarificationPictures items={before} label="回问的第一个选项" />
        <p className="CommunicationSupportPanel__iconStatus"><PatientVisualIcon kind="swap" size={18} /><span>还是</span></p>
        <ClarificationPictures items={after} label="回问的第二个选项" />
      </> : <ClarificationPictures items={reply.output} label="给患者看的回问图序" />}
      {choices.canConfirmByPictures && choices.mode === 'choice' && (
        <div
          className="CommunicationSupportPanel__clarificationResponses"
          role="group"
          aria-label="回问图卡回应"
        >
          {choices.options.map((option, index) => (
            <button
              key={option.sentence}
              type="button"
              className="CommunicationSupportPanel__clarificationChoice"
              aria-label={`选择回问意思：${option.sentence}`}
              onClick={event => selectVerifiedOption(option, event.currentTarget)}
            >
              <CandidatePictograms
                pictures={option.reviewedOutput.map(item => ({
                  token: item.label,
                  image: item.image
                }))}
              />
              <span>{`选项 ${index + 1}：${option.sentence}`}</span>
            </button>
          ))}
          <PatientActionButton
            action={PATIENT_ACTION_IDS.notUnderstood}
            variant="outlined"
            label="都不是／无法判断"
            ariaLabel="回问的两个意思都不对或无法判断"
            onClick={() => {
              setPictureNotice('');
              if (onRejectReply) onRejectReply(reply.id);
            }}
          />
        </div>
      )}
      {choices.canConfirmByPictures && choices.mode === 'yes-no' && (
        <div
          className="CommunicationSupportPanel__clarificationResponses"
          role="group"
          aria-label="回问是或否"
        >
          <PatientActionButton
            action={PATIENT_ACTION_IDS.confirm}
            color="primary"
            variant="outlined"
            label="是这个意思"
            ariaLabel={`确认回问意思：${choices.options[0].sentence}`}
            onClick={() =>
              selectVerifiedOption(
                choices.options[0],
                replyRef.current?.querySelector('.CommunicationSupportPanel__clarificationPictures')
              )
            }
          />
          <PatientActionButton
            action={PATIENT_ACTION_IDS.notUnderstood}
            variant="outlined"
            label="不是／无法判断"
            ariaLabel="不是这个意思或无法判断"
            onClick={() => {
              setPictureNotice('');
              if (onRejectReply) onRejectReply(reply.id);
            }}
          />
        </div>
      )}
      {!choices.canConfirmByPictures && (
        <div className="CommunicationSupportPanel__clarificationResponses">
          <p role="status" className="CommunicationSupportPanel__iconStatus">
            <PatientVisualIcon kind="warn" size={18} />
            <span>这句回问缺少关键动作或对象图片，患者仅看图可能无法判断，请补充有图说法或通过左侧图卡核对。</span>
          </p>
          <PatientActionButton
            action={PATIENT_ACTION_IDS.notUnderstood}
            variant="outlined"
            label="无法判断"
            ariaLabel="回问图卡不足，无法判断"
            onClick={() => {
              setPictureNotice('');
              if (onRejectReply) onRejectReply(reply.id);
            }}
          />
        </div>
      )}
      {pictureNotice && (
        <p className="CommunicationSupportPanel__resultMeta CommunicationSupportPanel__iconStatus" role="status">
          <PatientVisualIcon kind="warn" size={16} />
          <span>{pictureNotice}</span>
        </p>
      )}
      {rejected && (
        <p className="CommunicationSupportPanel__resultMeta CommunicationSupportPanel__iconStatus" role="status">
          <PatientVisualIcon kind="warn" size={16} />
          <span>患者表示不是这个意思或无法判断，原图已保留；请继续补图或换个说法。</span>
        </p>
      )}
    </div>
  );
}

ClarificationReply.propTypes = {
  reply: PropTypes.object.isRequired,
  originalOutput: PropTypes.arrayOf(PropTypes.object),
  rejected: PropTypes.bool,
  onSelectOption: PropTypes.func,
  onRejectReply: PropTypes.func
};

const DEFAULT_COPY = {
  title: '双向沟通支持',
  subtitle: '支持患者表达与照护者文字转图片沟通。',
  collapse: '收起',
  expand: '展开',
  expandExpress: '展开患者表达',
  expand: '展开',
  expressTab: '患者表达',
  receiveTab: '接收理解',
  expressSectionTitle: '候选句播报',
  currentBoard: '当前板',
  noBoard: '未选择',
  currentOutput: '当前输出',
  selectSymbolsFirst: '请先选图',
  generateAndSpeak: '立即全部播报',
  stopSpeech: '停止播报',
  speechUnavailable: '暂时无法播放声音，可让身边的人看图',
  replayAll: '全部重播',
  savePhrase: '收藏此句',
  shareExpression: '分享此句',
  shareReceiverImage: '分享图片序列',
  savedPhrasesTitle: '常用短句',
  savedPhrasesHint: '收藏独立保存，不随最近历史清除',
  reuse: '重用',
  noSavedPhrases: '还没有收藏的短句。',
  receiveSectionTitle: '文字转图片',
  receiveHint: '用现有图卡配图',
  listening: '聆听中...',
  receivePlaceholder: '哪里不舒服？',
  generateSequence: '生成图片序列',
  matching: '正在识别并出图…',
  stopRecording: '正在听… 点此结束',
  voiceInput: '按一下对着说',
  resetInput: '重新输入',
  newConversation: '新对话',
  newConversationQuestion: '开始新对话？当前 AI 上下文和场景将被清除。',
  confirmNewConversation: '确认开始',
  cancelNewConversation: '取消',
  newConversationStarted: '已开始新对话，原有历史仍会保留。',
  conversationScene: '当前场景',
  noConversationScene: '未选择',
  conversationSceneCleared: '已清除当前场景。',
  emergency: '紧急求助',
  management: '常用语与历史',
  accessibility: '显示与易用性',
  caregiverTools: '照护工具',
  collapseExpress: '收起患者表达',
  receiverDialogTitle: '接收理解',
  receiverDialogSubtitle: '照护者输入或说出一句话，再核对需要展示的图片。',
  returnToBoard: '返回图板',
  emptyPreview: '无',
  missingLabel: '缺词提示',
  fullscreen: '全屏给 TA 看',
  recentHistoryTitle: '最近历史',
  historyHint: '表达与接收都会记录',
  noHistory: '还没有本地历史。',
  replaceSymbol: '替换图片',
  searchPlaceholder: '搜索标签或同义词',
  close: '关闭',
  fullscreenTitle: '大字给 TA 看',
  replaceAction: '换图',
  sourceBoard: '来源板',
  moveLeft: '左移',
  moveRight: '右移',
  remove: '删除',
  unmatched: '还没有图',
  expressHistoryLabel: '表达',
  receiveHistoryLabel: '接收'
};

async function loadMergedReceiverCloudData() {
  const requestScope = getCommunicationStorageScopeKey();
  const localRecords = loadReceiverRecords();
  const response = await API.syncConfirmedReceiverRecords(localRecords);
  if (requestScope !== getCommunicationStorageScopeKey())
    throw new Error('Communication profile changed during synchronization');
  const receiverRecords = mergeConfirmedReceiverRecords(
    // A draft may have been created/edited while the request was in flight.
    loadReceiverRecords(),
    response.records,
    response.deletedRecordIds
  );
  const activeHistory = removeDeletedReceiverHistory(
    loadCommunicationHistory(),
    response.deletedRecordIds
  );
  const history = mergeCommunicationSettings(
    { savedPhrases: [], history: activeHistory },
    { savedPhrases: [], history: response.records }
  ).history;

  return { receiverRecords, history };
}

export default function CommunicationSupportPanel(props) {
  return <ScopedCommunicationSupportPanel key={getCommunicationStorageScopeKey()} {...props} />;
}

function ScopedCommunicationSupportPanel(props) {
  const readError = () => {
    try { loadReceiverRecords(); loadReceiverCorrections(); return ''; }
    catch (_) { return '本机接收草稿暂时无法读取，原数据已保留；不会用旧内容覆盖。'; }
  };
  const [error, setError] = useState(readError);
  if (error) return <div role="alert">{error}<Button onClick={() => setError(readError())}>重试读取草稿</Button></div>;
  return <CommunicationSupportWorkspace {...props} />;
}

function CommunicationSupportWorkspace({
  boards,
  output,
  activeBoardId,
  onApplyOutput,
  onJumpBoard,
  onSpeak,
  onCancelSpeech,
  intl,
  isLogged,
  accountId,
  demoMode,
  speechSettings,
  displaySettings,
  pictogramOrdering,
  predictionConversationContext,
  onPictogramUsed,
  onRevertPictogramUsage,
  onRefreshPictogramOrdering,
  onCreateCommunicationBoard,
  onUpdateCommunicationBoard,
  getGalleryTileUndo,
  onChangeSpeechRate,
  onChangeDisplaySettings,
  copyOverrides,
  initialMode,
  simplified = false,
  navigationMenu,
  onOpenGuide,
  onModeChange,
  initiallyExpanded,
  autoExpandOnOutput,
  outputBarVisible = false,
  boardWorkspace = false,
  suggestionDock = null,
  onOverlayChange,
  receiverActive,
  managementRequested,
  managementInitialTab = 'phrases',
  onCloseManagement,
  onManagedPhraseAction,
  clarificationRequest,
  onOpenEmergency,
  emergencyActive,
  careMode = false,
  careSharedPhrases = [],
  onCareFavoritesChanged,
  onCarePersonalImagesChanged,
  careDataVersion
}) {
  const boardControlsModes = receiverActive != null;
  const copy = { ...DEFAULT_COPY, ...(copyOverrides || {}) };
  const scopeKey = getCommunicationStorageScopeKey();
  const panelMounted = useRef(true);
  useEffect(() => () => { panelMounted.current = false; }, []);
  const [expressionDraftEpoch, setExpressionDraftEpoch] = useState(0);
  const [
    hasPendingExpressionRecovery,
    setHasPendingExpressionRecovery
  ] = useState(false);
  const expressionDraftService = useMemo(() => {
    if (boardControlsModes || typeof createLocalExpressionDraft !== 'function') return null;
    try { return createLocalExpressionDraft(); }
    catch (error) {
      const unavailable = () => { throw error; };
      return { load: unavailable, save: unavailable, discard: unavailable,
        confirm: unavailable, getCurrent: () => null };
    }
  },
    // Scope switches and explicit privacy cleanup must discard in-memory heads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scopeKey, expressionDraftEpoch, boardControlsModes]);
  const textAi = getCareTextAiAvailability({ isLogged, accountId, careMode });
  const getExpressionAiContextKey = () => {
    let selection = null, funding = null;
    try {
      if (careMode && accountId) {
        selection = JSON.parse(window.localStorage.getItem(`care-selection-v1:${accountId}`) || 'null');
        if (selection?.id) funding = window.localStorage.getItem(`care-funding-v1:${accountId}:${selection.id}`);
      }
      return JSON.stringify([getCommunicationStorageScopeKey(), accountId, isLogged, selection, funding]);
    } catch (_) { return 'unavailable'; }
  };
  const cboardSpeechRate = speechSettings && speechSettings.rate;
  const cboardFontSize = displaySettings && displaySettings.fontSize;
  const cboardUiSize = displaySettings && displaySettings.uiSize;
  const [savedMode] = useState(() => {
    if (!simplified) return initialMode;
    try { return boardPreferenceStorage().getItem('tuyujia-last-tab') === 'express' ? 'express' : 'receive'; }
    catch (_) { return 'receive'; }
  });
  const [isExpanded, setIsExpanded] = useState(
    () =>
      boardWorkspace ||
      (simplified && savedMode === 'express') ||
      (initiallyExpanded && initialMode === 'express') ||
      (autoExpandOnOutput && output.length > 0 && initialMode !== 'receive')
  );
  const [receiverSelected, setShowReceiver] = useState(
    () => simplified ? savedMode === 'receive' : initiallyExpanded && initialMode === 'receive'
  );
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [simpleMenuElement, setSimpleMenuElement] = useState(null);
  const workspaceTrigger = useRef(null);
  const showReceiver = receiverActive ?? (receiverSelected && (!boardWorkspace || workspaceOpen));
  const [showCaregiverTools, setShowCaregiverTools] = useState(false);
  const [savedPhrases, setSavedPhrases] = useState([]);
  const [historyItems, setHistoryItems] = useState([]);
  const [conversationRevision, setConversationRevision] = useState(0);
  useEffect(() => subscribeConversationChanges(
    () => setConversationRevision(revision => revision + 1)
  ), []);
  const [missingTokenRecords, setMissingTokenRecords] = useState([]);
  const [stuckWordsRevision, setStuckWordsRevision] = useState(0);
  const [receiverCorrections, setReceiverCorrections] = useState(
    loadReceiverCorrections
  );
  const [personalImageRuntime] = useState(loadPersonalImageRuntime);
  const [personalImageError, setPersonalImageError] = useState(personalImageRuntime.error || '');
  const [personalImagePreferences, setPersonalImagePreferences] = useState(
    personalImageRuntime.preferences
  );
  const readRemotePreparedBoardsState = () =>
    typeof loadRemotePreparedBoardsState === 'function'
      ? loadRemotePreparedBoardsState()
      : normalizeRemotePreparedBoardsState(null);
  const [remotePreparedState, setRemotePreparedState] = useState(
    readRemotePreparedBoardsState
  );
  const [conversationSession, setConversationSession] = useState(null);
  const [clarification, setClarification] = useState(null);
  const [clarificationAdoptedChoice, setClarificationAdoptedChoice] = useState(null);
  const [rejectedClarificationReplies, setRejectedClarificationReplies] = useState({});
  const clarificationContext = JSON.stringify([scopeKey, conversationSession?.id, expressionDraftEpoch]);
  const clarificationOpen = Boolean(isExpanded && !showReceiver &&
    clarification?.context === clarificationContext);
  const [sessionNotice, setSessionNotice] = useState('');
  const [confirmingNewConversation, setConfirmingNewConversation] = useState(
    false
  );
  const [showEmergency, setShowEmergency] = useState(false);
  const [dualClarifyState, setDualClarifyState] = useState(null);
  const dualClarifyResultRef = useRef(null);
  const [showManagement, setShowManagement] = useState(false);
  useEffect(() => {
    if (managementRequested) setShowManagement(true);
  }, [managementRequested]);
  const [showPreparation, setShowPreparation] = useState(false);
  const [preparationRequest, setPreparationRequest] = useState(null);
  const [preparedSelection, setPreparedSelection] = useState(null);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [preferences, setPreferences] = useState(() =>
    mergeCboardPreferences(
      loadCommunicationPreferences(),
      cboardSpeechRate,
      cboardFontSize,
      cboardUiSize
    )
  );
  const [commMethodPrefs, setCommMethodPrefs] = useState(
    loadCommunicationMethodPreferences
  );
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleCommMethodChange = () => {
      setCommMethodPrefs(loadCommunicationMethodPreferences());
    };
    window.addEventListener(
      COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
      handleCommMethodChange
    );
    return () => {
      window.removeEventListener(
        COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
        handleCommMethodChange
      );
    };
  }, []);
  const personalizedBoards = useMemo(
    () => {
      const baseBoards = applyPersonalImagePreferencesToBoards(
        boards,
        personalImagePreferences,
        personalImageRuntime.identity
      );
      return resolveBoardsWithRealPhotoPreference(baseBoards, {
        preferRealPhotos: Boolean(commMethodPrefs?.preferRealPhotos),
        personalImagePreferences,
        personalImageIdentity: personalImageRuntime.identity
      });
    },
    [
      boards,
      personalImagePreferences,
      personalImageRuntime.identity,
      commMethodPrefs
    ]
  );
  const personalPersonTerms = useMemo(
    () =>
      getPersonalPersonTerms(
        buildCommunicationTileCatalog(personalizedBoards || [], intl)
      ),
    [personalizedBoards, intl]
  );
  const handleRecordStuckWord = useCallback(
    (word, source) => {
      if (demoMode) return { recorded: false, reason: 'demo' };
      const result = recordStuckWord({
        word,
        source,
        blockedWords: personalPersonTerms
      });
      if (result.recorded) {
        setStuckWordsRevision(prev => prev + 1);
      }
      return result;
    },
    [demoMode, personalPersonTerms]
  );
  const communicationBoards = useMemo(
    () => {
      const visibleBoards = projectVisibleCommunicationBoards(
        personalizedBoards,
        preferences.hiddenBoardIds
      );
      return visibleBoards.length ? visibleBoards : personalizedBoards;
    },
    [personalizedBoards, preferences.hiddenBoardIds]
  );
  const expressionBoardDtos = useMemo(
    () =>
      isExpanded
        ? communicationBoards.map(board =>
            createBoardDTO(board, {
              resolveName: source =>
                resolveCommunicationBoardName(source, intl),
              resolveTileLabel: source =>
                resolveCommunicationTileLabel(source, intl)
            })
          )
        : [],
    [communicationBoards, intl, isExpanded]
  );
  const expressionOutputSignature = buildExpressionOutputSignature(output);
  const lastExpressionOutputRef = useRef(null);

  useEffect(
    () => {
      if (!autoExpandOnOutput || showReceiver) return;
      if (lastExpressionOutputRef.current === expressionOutputSignature) return;
      lastExpressionOutputRef.current = expressionOutputSignature;
      if (output.length) setIsExpanded(true);
    },
    [autoExpandOnOutput, expressionOutputSignature, output.length, showReceiver]
  );
  const correctionWorkspaceId = personalImageRuntime.identity.workspaceId;
  const correctionMemory = useMemo(
    () =>
      buildWorkspaceCorrectionMemory(receiverCorrections, {
        workspaceId: correctionWorkspaceId,
        revocations: loadReceiverCorrectionRevocations(correctionWorkspaceId)
      }),
    [receiverCorrections, correctionWorkspaceId]
  );

  const speech = useCommunicationSpeechRecognition();
  const speechIsListening = speech.isListening;
  const stopSpeechListening = speech.abortListening || speech.stopListening;

  useEffect(() => {
    if (simplified && onModeChange) onModeChange(showReceiver ? 'receive' : 'express');
  }, [simplified, showReceiver, onModeChange]);

  const overlayOpen = workspaceOpen || showEmergency || Boolean(dualClarifyState) || showManagement ||
    showPreparation || showOnboarding;
  useEffect(() => {
    onOverlayChange?.(overlayOpen);
  }, [onOverlayChange, overlayOpen]);

  function selectSimpleMode(mode) {
    if (speech.isListening) speech.stopListening();
    if (clarificationOpen) closeClarification();
    setIsExpanded(boardWorkspace || mode === 'express');
    setShowReceiver(mode === 'receive');
    try { boardPreferenceStorage().setItem('tuyujia-last-tab', mode); } catch (_) {}
  }

  const dualClarifyOpen = Boolean(dualClarifyState);
  useEffect(
    () => {
      if (speechIsListening && (emergencyActive || (!showReceiver && !clarificationOpen && !dualClarifyOpen))) {
        stopSpeechListening();
      }
    },
    [emergencyActive, showReceiver, clarificationOpen, dualClarifyOpen, speechIsListening, stopSpeechListening]
  );

  useEffect(
    () => {
      setPreferences(current =>
        mergeCboardPreferences(
          current,
          cboardSpeechRate,
          cboardFontSize,
          cboardUiSize
        )
      );
    },
    [cboardFontSize, cboardSpeechRate, cboardUiSize]
  );

  const highContrastBodyOwnerRef = useRef({});

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.addEventListener !== 'function'
    ) {
      return undefined;
    }
    const handlePreferencesChanged = event => {
      const nextPreferences =
        (event && event.detail) || loadCommunicationPreferences();
      if (!nextPreferences) return;
      setPreferences(mergeCboardPreferences(
        nextPreferences, cboardSpeechRate, cboardFontSize, cboardUiSize
      ));
    };
    window.addEventListener(
      COMMUNICATION_PREFERENCES_CHANGED_EVENT,
      handlePreferencesChanged
    );
    const handleAiPrefsChanged = () => {
      handlePreferencesChanged({ detail: loadCommunicationPreferences() });
    };
    window.addEventListener(
      AI_ASSISTANCE_PREFERENCES_CHANGED_EVENT,
      handleAiPrefsChanged
    );
    return () => {
      window.removeEventListener(
        COMMUNICATION_PREFERENCES_CHANGED_EVENT,
        handlePreferencesChanged
      );
      window.removeEventListener(
        AI_ASSISTANCE_PREFERENCES_CHANGED_EVENT,
        handleAiPrefsChanged
      );
    };
  }, [cboardSpeechRate, cboardFontSize, cboardUiSize]);

  useEffect(
    () => {
      if (typeof document === 'undefined' || !document.body) return undefined;
      const gridClass = `CommunicationSupportGrid--${preferences.gridColumns}`;
      document.body.classList.add(gridClass);

      return () => {
        document.body.classList.remove(gridClass);
      };
    },
    [preferences.gridColumns]
  );

  useEffect(
    () => {
      const owner = highContrastBodyOwnerRef.current;
      syncHighContrastBodyClass(owner, Boolean(preferences.highContrast));

      return () => {
        syncHighContrastBodyClass(owner, false);
      };
    },
    [preferences.highContrast]
  );

  const latestSavedRef = useRef([]);
  const [savedPhraseRequest, setSavedPhraseRequest] = useState(null);
  const latestHistoryRef = useRef([]);
  const autoSearchAttempts = useRef(new Set());
  const searchEpoch = useRef(0);
  useEffect(
    () => {
      clearSavedPhraseUndoSession({ preserveGallery: true });
      autoSearchAttempts.current.clear();
      searchEpoch.current += 1;
      setMissingTokenRecords(loadMissingTokens());
      setRemotePreparedState(readRemotePreparedBoardsState());
      return () => {
        searchEpoch.current += 1;
      };
    },
    [scopeKey]
  );

  useEffect(() => {
    setSavedPhrases(loadCommunicationSavedPhrases());
    setHistoryItems(loadCommunicationHistory());
    setMissingTokenRecords(loadMissingTokens());
    setConversationSession(getActiveConversationSession());
  }, []);

  useEffect(
    () => {
      latestSavedRef.current = savedPhrases;
    },
    [savedPhrases]
  );

  useEffect(
    () => {
      latestHistoryRef.current = historyItems;
    },
    [historyItems]
  );

  useEffect(
    () => {
      if (simplified || !initiallyExpanded) return;
      setIsExpanded(initialMode === 'express');
      setShowReceiver(initialMode === 'receive');
    },
    [initialMode, initiallyExpanded, simplified]
  );

  useEffect(
    () => {
      let cancelled = false;
      const isCurrent = () =>
        !cancelled && scopeKey === getCommunicationStorageScopeKey();

      async function loadRemoteSettings() {
        if (!isLogged || careMode) {
          return;
        }

        try {
          const settings = await API.getSettings();
          if (!isCurrent()) {
            return;
          }

          const mergedSettings = mergeCommunicationSettings(
            {
              savedPhrases: loadCommunicationSavedPhrases(),
              history: loadCommunicationHistory()
            },
            getCommunicationSupportSettings(settings)
          );

          overwriteCommunicationSettings(mergedSettings);
          setSavedPhrases(mergedSettings.savedPhrases);
          setHistoryItems(mergedSettings.history);
          const cloudSettings = buildCommunicationCloudSettingsPayload(
            mergedSettings.savedPhrases,
            mergedSettings.history
          );
          await API.updateSettings(
            createCommunicationSupportSettingsPatch(cloudSettings)
          );
        } catch (error) {
          // Local fallback is already loaded above.
        }

        if (!isCurrent()) return;
        try {
          const receiverData = await loadMergedReceiverCloudData();
          if (!isCurrent()) {
            return;
          }
          overwriteReceiverRecords(receiverData.receiverRecords);
          overwriteCommunicationHistory(receiverData.history);
          setHistoryItems(receiverData.history);
        } catch (error) {
          // Confirmed records remain local until the event API is available.
        }
      }

      loadRemoteSettings();

      return () => {
        cancelled = true;
      };
    },
    [isLogged, careMode, scopeKey]
  );

  useEffect(
    () => {
      if (!careMode) return;
      setSavedPhrases(loadCommunicationSavedPhrases());
      setPersonalImagePreferences(loadPersonalImagePreferences());
    },
    [careMode, careDataVersion]
  );

  async function persistCommunicationSupportSettings(
    nextSavedPhrases,
    nextHistory
  ) {
    if (careMode) {
      if (onCareFavoritesChanged)
        await onCareFavoritesChanged(nextSavedPhrases);
      return;
    }
    const payload = buildCommunicationCloudSettingsPayload(
      nextSavedPhrases,
      nextHistory
    );

    if (!isLogged) {
      return;
    }

    try {
      await API.updateSettings(
        createCommunicationSupportSettingsPatch(payload)
      );
    } catch (error) {
      // Keep local fallback even if remote sync fails.
    }
  }

  function refreshSavedPhrases() {
    const nextSavedPhrases = loadCommunicationSavedPhrases();
    setSavedPhrases(nextSavedPhrases);
    persistCommunicationSupportSettings(
      nextSavedPhrases,
      latestHistoryRef.current
    );
  }

  function refreshHistory() {
    const nextHistory = loadCommunicationHistory();
    setHistoryItems(nextHistory);
    // Completed communication is device-local. In care mode this must not
    // submit the projected favorites as if the user had edited them.
    if (!careMode)
      persistCommunicationSupportSettings(latestSavedRef.current, nextHistory);
  }

  function handleSavePhrase(entry) {
    // Read the authoritative collection on each attempt. The prior write may
    // have succeeded even if its receipt or UI refresh failed. A duplicate
    // sentence keeps the already reviewed image/person snapshot unchanged.
    const current = loadCommunicationSavedPhrases();
    const result = addCommunicationSavedPhrase(current, entry);
    if (!result.item) throw new Error('这条记录没有可收藏的内容');
    if (result.changed) overwriteCommunicationSavedPhrases(result.items, { expectedPhrases: current });
    refreshSavedPhrases();
    return result.item;
  }

  function handleAppendExpressionHistory(entry) {
    const original = entry?.id && loadCommunicationHistory().find(item => item.id === entry.id &&
      item.direction === 'express' && item.recordStatus === 'confirmed');
    const persisted = appendCommunicationHistory(original ? { ...original,
      candidates: entry.candidates, candidateSentences: entry.candidateSentences } : entry);
    if (entry && entry.id) {
      removeExpressionCandidateFeedbackDraft(entry.id);
    }
    refreshHistory();
    if (onRefreshPictogramOrdering) onRefreshPictogramOrdering();
    return persisted;
  }

  function handleSaveExpressionCandidateFeedbackDraft(entry) {
    return saveExpressionCandidateFeedbackDraft(entry);
  }

  function handleDiscardExpressionCandidateFeedbackDraft(id) {
    return removeExpressionCandidateFeedbackDraft(id);
  }

  function handleAppendReceiveHistory(entry) {
    const saved = appendCommunicationHistory(entry);
    refreshHistory();
    return saved;
  }

  const openDualClarification = useCallback(({
    source = 'express',
    items = null,
    sentence = '',
    preMarked = [],
    onReturn = null
  } = {}) => {
    onCancelSpeech();
    if (speechIsListening) stopSpeechListening();
    const isReceiveSource = source === 'receive' || source === 'rxDisplay';
    const resolvedItems = Array.isArray(items)
      ? items.slice()
      : isReceiveSource
      ? []
      : output.slice();
    const resolvedSentence =
      String(sentence || '').trim() ||
      resolvedItems.map(item => item?.label).filter(Boolean).join(' · ');
    const returnFocusEl =
      typeof document !== 'undefined' && document.activeElement
        ? document.activeElement
        : null;
    const returnScrollY =
      typeof window !== 'undefined' && Number.isFinite(window.scrollY)
        ? window.scrollY
        : 0;
    dualClarifyResultRef.current = null;
    setDualClarifyState({
      sessionId: shortid.generate(),
      source,
      items: resolvedItems,
      sentence: resolvedSentence,
      preMarked: Array.isArray(preMarked) ? preMarked.slice() : [],
      onReturn: typeof onReturn === 'function' ? onReturn : null,
      returnFocusEl,
      returnScrollY
    });
  }, [onCancelSpeech, speechIsListening, stopSpeechListening, output]);

  const consumedClarificationRequest = useRef(null);
  useEffect(() => {
    if (clarificationRequest && consumedClarificationRequest.current !== clarificationRequest) {
      consumedClarificationRequest.current = clarificationRequest;
      openDualClarification(clarificationRequest);
    }
  }, [clarificationRequest, openDualClarification]);

  function closeDualClarification() {
    onCancelSpeech();
    if (speechIsListening) stopSpeechListening();
    const pending = dualClarifyState;
    const result = dualClarifyResultRef.current;
    if (result?.direction === 'receive') {
      try {
        const records = loadReceiverRecords();
        const sameSession = record =>
          record.patientId === result.patientId &&
          record.workspaceId === result.workspaceId &&
          record.sessionId === result.sessionId;
        const remaining = records.filter(record => record.id !== result.id &&
          !(record.recordStatus === 'draft' && sameSession(record)));
        overwriteReceiverRecords([result, ...remaining]);
        try {
          // A draft shadows any resume pointer, including one carried from an earlier session.
          const scope = { sessionId: result.sessionId };
          const resumed = loadResumableReceiverRecord(scope);
          if (resumed) discardResumableReceiverRecord(resumed.id, { ...scope, expected: resumed });
        } catch (error) {
          overwriteReceiverRecords(records);
          throw error;
        }
      } catch (_) {
        return false;
      }
    }
    dualClarifyResultRef.current = null;
    setDualClarifyState(null);
    if (result?.direction === 'express') onApplyOutput(result.output);
    pending?.onReturn?.(result);
    if (
      typeof window !== 'undefined' &&
      typeof window.scrollTo === 'function' &&
      Number.isFinite(pending?.returnScrollY)
    ) {
      try {
        window.scrollTo(0, pending.returnScrollY);
      } catch (_) {
        // JSDOM or restricted viewport can ignore scrollTo.
      }
    }
    if (
      pending?.returnFocusEl &&
      typeof pending.returnFocusEl.focus === 'function' &&
      (typeof document === 'undefined' ||
        document.contains(pending.returnFocusEl))
    ) {
      try {
        pending.returnFocusEl.focus();
      } catch (_) {
        // Ignore unfocusable element.
      }
    }
  }

  function handleDualClarifyConfirm(confirmed) {
    if (
      !confirmed?.output?.length ||
      confirmed.sessionId !== dualClarifyState?.sessionId ||
      scopeKey !== getCommunicationStorageScopeKey()
    ) return false;
    const isReceiveSource = confirmed.source === 'receive' || confirmed.source === 'rxDisplay';
    const entry = {
      id: confirmed.confirmationId,
      contractVersion: 1,
      direction: isReceiveSource ? 'receive' : 'express',
      recordStatus: 'confirmed',
      sessionId: conversationSession?.id || '',
      sentence: confirmed.sentence,
      labels: confirmed.output.map(item => item?.label).filter(Boolean),
      output: confirmed.output,
      confirmedAt: Date.now()
    };
    if (isReceiveSource) {
      const { patientId, workspaceId } = personalImageRuntime.identity;
      entry.patientId = patientId;
      entry.workspaceId = workspaceId;
      entry.inputText = confirmed.stuckIndices?.length
        ? entry.labels.join(' ')
        : confirmed.sentence;
      entry.pictogramSequence = entry.output.flatMap((item, index) => {
        if (!item?.label) return [];
        const textOnly = item.textOnly || !item.image;
        return [{
          pictogramId: textOnly ? null : item.id,
          label: item.label,
          originalToken: item.label,
          textOnly: Boolean(textOnly),
          source: 'manual',
          matchType: 'manual',
          preparedOutputIndex: index
        }];
      });
    }
    try {
      dualClarifyResultRef.current = isReceiveSource
        ? handleAppendReceiveHistory(entry)
        : handleAppendExpressionHistory(entry);
      return Boolean(dualClarifyResultRef.current);
    } catch (_) {
      return false;
    }
  }

  function handleDualClarifyOverturn(payload) {
    const confirmationId = String(payload?.confirmationId || '').trim();
    if (!confirmationId) return;
    if (dualClarifyResultRef.current?.id === confirmationId) {
      dualClarifyResultRef.current = null;
    }
    const current = loadCommunicationHistory();
    const next = current.filter(item => item.id !== confirmationId);
    if (next.length !== current.length) {
      overwriteCommunicationHistory(next);
      refreshHistory();
    }
  }

  function openClarification(event) {
    if (!output.length || !conversationSession?.id) return;
    onCancelSpeech();
    if (boardWorkspace) {
      setShowReceiver(false);
      openWorkspace(event);
    }
    setClarificationAdoptedChoice(null);
    setRejectedClarificationReplies({});
    setClarification({ context: clarificationContext, original: output.slice(), replies: [] });
  }

  function closeClarification() {
    if (speechIsListening) stopSpeechListening();
    setClarificationAdoptedChoice(null);
    setRejectedClarificationReplies({});
    setClarification(null);
  }

  function showClarificationReply(entry) {
    if (!clarificationOpen || scopeKey !== getCommunicationStorageScopeKey()) throw new Error('会话已切换');
    const same = clarification.replies.find(reply =>
      reply.inputText === entry.inputText && JSON.stringify(reply.pictogramSequence) === JSON.stringify(entry.pictogramSequence));
    if (same) return;
    const saved = appendCommunicationHistory({ ...entry, sessionId: conversationSession.id, recordStatus: 'confirmed' });
    if (!loadCommunicationHistory().some(item => item.id === saved?.id)) throw new Error('未能读回这句回问');
    setClarification(current => current?.context === clarificationContext
      ? { ...current, replies: [...current.replies, saved].slice(-2) } : current);
    refreshHistory();
  }

  function handleCreateReceiverDraft(entry, options) {
    if (scopeKey !== getCommunicationStorageScopeKey()) return null;
    return options ? createReceiverDraft(entry, options) : createReceiverDraft(entry);
  }

  function handleUpdateReceiverDraft(draft, entry) {
    return updateReceiverDraft(draft, entry);
  }

  function syncReceiverCloudData() {
    const isCurrent = () =>
      panelMounted.current && scopeKey === getCommunicationStorageScopeKey();
    if (!isLogged || careMode || !isCurrent()) return;
    loadMergedReceiverCloudData()
      .then(receiverData => {
        if (!isCurrent()) return;
        overwriteReceiverRecords(receiverData.receiverRecords);
        overwriteCommunicationHistory(receiverData.history);
        setHistoryItems(receiverData.history);
      })
      .catch(() => {
        // Local confirmed records remain available for the next sync attempt.
      });
  }

  function handleConfirmReceiverDraft(draft, entry) {
    const confirmed = confirmReceiverDraft(draft, entry);
    refreshHistory();
    syncReceiverCloudData();
    return confirmed;
  }

  function handleReceiverPatientFeedback(recordId, feedback) {
    const saved = recordReceiverPatientFeedback(recordId, feedback);
    if (!saved) return null;

    refreshHistory();
    syncReceiverCloudData();
    return saved;
  }

  function handleReceiverCorrection(entry) {
    const saved = appendReceiverCorrection(entry);
    if (saved) {
      setReceiverCorrections(loadReceiverCorrections());
    }
    return saved;
  }

  function handleForgetCorrectionMemory(token) {
    return saveCorrectionRevocation(forgetWorkspaceCorrectionToken, token);
  }

  function saveCorrectionRevocation(revoke, target) {
    const current = buildWorkspaceCorrectionMemory(loadReceiverCorrections(), {
      workspaceId: correctionWorkspaceId,
      revocations: loadReceiverCorrectionRevocations(correctionWorkspaceId)
    });
    const next = revoke(current, target);
    if (next === current) return false;
    const { workspaceId, scopeVersion, tombstones } = next;
    mergeReceiverCorrectionRevocations({
      workspaceId,
      scopeVersion,
      tombstones
    });
    setReceiverCorrections(loadReceiverCorrections());
    return true;
  }

  function handleApproveCorrection(id) {
    if (approveReceiverCorrection(correctionWorkspaceId, id) !== true)
      return false;
    setReceiverCorrections(loadReceiverCorrections());
    return true;
  }

  function handleMissingTokens(entry, automatic = false) {
    const next = recordMissingTokens(entry);
    setMissingTokenRecords(next);
    if (
      entry &&
      entry.skipStuckWordStats !== true &&
      Array.isArray(entry.tokens)
    ) {
      const seenWords = new Set();
      entry.tokens.forEach(rawToken => {
        const sanitized = sanitizeStuckWord(rawToken, {
          blockedWords: personalPersonTerms
        });
        if (!sanitized || seenWords.has(sanitized)) return;
        seenWords.add(sanitized);
        handleRecordStuckWord(sanitized, 'missing_picture');
      });
    }
    if (automatic && preferences.onlinePictogramSearchEnabled && !demoMode) {
      const currentTokens = new Set((entry.tokens || []).map(normalizeMissingTokenText));
      const ids = next
        .filter(record => currentTokens.has(record.normalizedToken) &&
          record.status === 'new' && !autoSearchAttempts.current.has(record.id))
        .slice(0, 12)
        .map(record => record.id);
      ids.forEach(id => autoSearchAttempts.current.add(id));
      if (ids.length) return handleSearchMissingTokensOnline(ids, next, { automatic: true }).catch(error => {
        ids.forEach(id => autoSearchAttempts.current.delete(id));
        throw error;
      });
    }
    return next;
  }

  function handleReviewMissingToken(recordId, review) {
    if (scopeKey !== getCommunicationStorageScopeKey()) return null;
    let normalizedReview = review;
    if (
      review &&
      review.status === 'resolved' &&
      review.resolvedPictogram
    ) {
      const existingRecord = missingTokenRecords.find(item => item.id === recordId);
      const tokenLabel =
        existingRecord?.normalizedToken || review.resolvedPictogram.label || '';
      const coloredPictogram = ensureTilePastelBackgroundColor(
        {
          ...review.resolvedPictogram,
          label: tokenLabel || review.resolvedPictogram.label,
          vocalization: tokenLabel || review.resolvedPictogram.vocalization
        },
        {
          boardId: review.destinationBoardId || '',
          resolvedLabel: tokenLabel
        }
      );
      normalizedReview = {
        ...review,
        resolvedPictogram: {
          ...review.resolvedPictogram,
          backgroundColor: coloredPictogram.backgroundColor
        }
      };
      if (!review.manualMultiEntity) {
        const target = resolvePictureInsertionTarget(
          {
            ...coloredPictogram,
            label: tokenLabel,
            vocalization: tokenLabel,
            source: review.source || review.resolvedPictogram.source?.provider
          },
          communicationBoards,
          { destinationBoardId: review.destinationBoardId || '' }
        );
        if (target.reused && target.boardId) {
          normalizedReview = {
            ...normalizedReview,
            destinationBoardId: target.boardId
          };
        }
      }
    }
    const updated = reviewMissingToken(recordId, normalizedReview);
    if (!updated) {
      return null;
    }

    if (
      careMode &&
      onCarePersonalImagesChanged &&
      updated.status === 'resolved' &&
      updated.resolvedPictogram &&
      updated.resolvedPictogram.image
    ) {
      try {
        const resolved = updated.resolvedPictogram;
        const image = String(resolved.image || '');
        const mediaType =
          resolved.mediaType ||
          (/^data:image\/gif;/i.test(image) ? 'gif' : undefined);
        const savedPref = savePersonalImagePreference({
          tileId: resolved.id || updated.resolvedPictogramId,
          boardId: updated.destinationBoardId || 'device-private-pictograms',
          labelSnapshot: updated.normalizedToken || resolved.label || '',
          image,
          ...(mediaType ? { mediaType } : {}),
          ...(resolved.source ? { pictogramAttribution: resolved.source } : {})
        });
        const nextPreferences = loadPersonalImagePreferences();
        if (savedPref) {
          setPersonalImagePreferences(nextPreferences);
        }
        onCarePersonalImagesChanged(nextPreferences);
      } catch (_) {
        // Keep the local resolution intact even if workspace image sync rejects.
      }
    }

    setMissingTokenRecords(loadMissingTokens());
    return updated;
  }

  async function handleSearchMissingTokensOnline(
    recordIds,
    records = missingTokenRecords,
    options = {}
  ) {
    const isAutomaticSearch = Boolean(options && options.automatic === true);
    const allowExternalPhotos = !isAutomaticSearch;
    const epoch = searchEpoch.current;
    const selectedRecords = records.filter(
      record =>
        recordIds.includes(record.id) &&
        ['new', 'suggested'].includes(record.status) &&
        filterPublicPictureTokens(
          [record.normalizedToken],
          buildCommunicationTileCatalog(communicationBoards)
        ).length > 0
    );
    if (!selectedRecords.length) return { foundCount: 0, candidateCount: 0 };
    const pages = selectedRecords.map(record => record.status === 'new' ? record.nextLibraryPage || 0 : 0);
    const response = await API.searchCommunicationPictograms(
      selectedRecords.map(record => record.normalizedToken),
      { compareLibraries: true, ...(pages.some(Boolean) ? { pages } : {}) }
    );
    if (response?.composition?.decision === 'abstain') {
      return { foundCount: 0, candidateCount: 0, incomplete: true };
    }
    const results = Array.isArray(response) ? response : response?.results || [];
    const blockedTokens = new Set(results.filter(isUnreleasedPictogramSearchResult)
      .map(result => normalizeMissingTokenText(result.token)));
    const completed = new Set((response?.completedTokens || []).filter(token => !blockedTokens.has(token)));
    const more = new Set(response?.moreTokens || []);
    if (
      epoch !== searchEpoch.current ||
      scopeKey !== getCommunicationStorageScopeKey()
    )
      return { foundCount: 0, candidateCount: 0 };
    const suggestionsByToken = new Map();
    let foundCount = 0;
    let candidateCount = 0;

    results.forEach(result => {
      if (isUnreleasedPictogramSearchResult(result)) return;
      const pictogram = normalizeRuntimePictogram(result.pictogram);
      const normalizedToken = normalizeMissingTokenText(result.token);
      if (!normalizedToken || !pictogram) return;

      suggestionsByToken.set(
        normalizedToken,
        normalizeMissingTokenSuggestions(
          [...(suggestionsByToken.get(normalizedToken) || []), pictogram],
          null,
          normalizedToken,
          { allowExternalPhotos }
        )
      );
    });

    selectedRecords.forEach((record, index) => {
      const current = loadMissingTokens().find(item => item.id === record.id);
      if (
        !current ||
        current.status !== record.status ||
        current.updatedAt !== record.updatedAt
      )
        return;
      const libraryChecked = completed.has(record.normalizedToken);
      const nextLibraryPage = more.has(record.normalizedToken) ? pages[index] + 1 : 0;
      const suggestions = getMissingTokenSuggestions({
        ...current,
        allowExternalPhotos,
        suggestedPictogram: null,
        suggestedPictograms: suggestionsByToken.get(record.normalizedToken) || []
      });
      if (!suggestions.length) {
        // A failed lookup must not erase earlier suggestions or unlock generation.
        if ((libraryChecked || nextLibraryPage || current.libraryChecked) && current.status === 'new')
          reviewMissingToken(record.id, { status: 'new', libraryChecked, nextLibraryPage });
        return;
      }

      const updated = reviewMissingToken(record.id, {
        status: 'suggested', libraryChecked, nextLibraryPage,
        suggestedPictogramId: suggestions[0].id,
        suggestedPictogram: suggestions[0],
        suggestedPictograms: suggestions,
        ...(allowExternalPhotos ? { allowExternalPhotos: true } : {}),
        source: 'online'
      });
      if (updated) {
        foundCount += 1;
        candidateCount += suggestions.length;
      }
    });
    setMissingTokenRecords(loadMissingTokens());
    return { foundCount, candidateCount,
      hasMore: more.size > 0,
      incomplete: selectedRecords.some(record => !completed.has(record.normalizedToken) && !more.has(record.normalizedToken)) };
  }

  function confirmedExpressionPicture(term) {
    const record = filterMissingTokenResolutionsByCorrectionMemory(missingTokenRecords, correctionMemory)
      .find(item => item.normalizedToken === normalizeMissingTokenText(term) &&
        item.status === 'resolved' && item.reviewedByCaregiver);
    const tile = buildRuntimeCommunicationCatalogItem(record?.resolvedPictogram)?.tile;
    return tile?.image?.startsWith('data:image/') ? tile : null;
  }

  function rejectExpressionPicture(term, tile) {
    if (scopeKey !== getCommunicationStorageScopeKey()) return false;
    const record = loadMissingTokens().find(item => item.normalizedToken === normalizeMissingTokenText(term));
    if (record?.status !== 'suggested' ||
        !getMissingTokenSuggestions(record).some(p => p.id === tile.id)) return false;
    return handleReviewMissingToken(record.id, rejectSuggestion(record, tile));
  }

  async function searchMissingExpressionPicture(term) {
    const normalized = normalizeMissingTokenText(term);
    const catalog = buildCommunicationTileCatalog(communicationBoards, intl);
    if (!filterPublicPictureTokens([normalized], catalog).length) return [];
    const records = handleMissingTokens({ tokens: [normalized], scene: 'expression' }, false);
    const record = records.find(item => item.normalizedToken === normalized);
    if (!record) return [];
    if (!getMissingTokenSuggestions(record).length) {
      const result = await handleSearchMissingTokensOnline([record.id], records);
      if (result.incomplete && !result.foundCount) throw Error('Incomplete library search');
    }
    if (scopeKey !== getCommunicationStorageScopeKey()) return [];
    return getMissingTokenSuggestions(loadMissingTokens().find(item => item.id === record.id))
      .map(picture => buildRuntimeCommunicationCatalogItem(picture)?.tile).filter(Boolean);
  }

  function handleNewConversation() {
    const nextSession = resetConversationSession();
    if (speechIsListening) {
      stopSpeechListening();
    }
    onCancelSpeech();
    setConversationSession(nextSession);
    setConfirmingNewConversation(false);
    setSessionNotice(copy.newConversationStarted);
    onApplyOutput([]);
    if (onRefreshPictogramOrdering) onRefreshPictogramOrdering();
  }

  function handleConversationScene(sceneId) {
    const nextScene =
      conversationSession && conversationSession.scene === sceneId
        ? null
        : sceneId;
    const nextSession = setConversationScene(nextScene);
    if (!nextSession) return;

    setConversationSession(nextSession);
    const selected = CONVERSATION_SCENES.find(
      scene => scene.id === nextSession.scene
    );
    setSessionNotice(
      selected
        ? `${copy.conversationScene}：${selected.label}`
        : copy.conversationSceneCleared
    );
  }

  function handleEmergencyConfirm(entry) {
    appendCommunicationHistory(entry);
    refreshHistory();
  }

  function handleManagedSavedPhrasesChange(nextSavedPhrases) {
    overwriteCommunicationSavedPhrases(nextSavedPhrases, { expectedPhrases: savedPhrases });
    const normalizedSavedPhrases = loadCommunicationSavedPhrases();
    setSavedPhrases(normalizedSavedPhrases);
    persistCommunicationSupportSettings(
      normalizedSavedPhrases,
      latestHistoryRef.current
    );
  }

  function handleCommittedSavedPhrases({ scopeKey: committedScope, guard } = {}) {
    const epoch = searchEpoch.current;
    const current = () => panelMounted.current && committedScope === scopeKey &&
      scopeKey === getCommunicationStorageScopeKey() && epoch === searchEpoch.current && (!guard || guard());
    if (!current()) throw new Error('当前档案已切换，未刷新旧操作。');
    // Import/delete/undo already verified their write. Read the canonical store;
    // a second overwrite would compare against the pre-operation React state.
    const items = loadCommunicationSavedPhrases();
    if (!current()) throw new Error('当前档案已切换，未刷新旧操作。');
    latestSavedRef.current = items;
    setSavedPhrases(items);
    persistCommunicationSupportSettings(items, latestHistoryRef.current);
    return items;
  }

  function handleSavedPhraseContextChange(items) {
    // Personal organization is device-local, even with an authenticated account.
    overwriteCommunicationSavedPhrases(items, { expectedPhrases: savedPhrases });
    setSavedPhrases(loadCommunicationSavedPhrases());
  }

  function handleSavedPhraseUsed(item) {
    if (isCareSharedPhrase(item)) return;
    if (!item || !item.id) return;
    const result = markCommunicationSavedPhraseUsed(savedPhrases, item.id);
    if (result.changed) {
      if (careMode) {
        // Reading a shared favorite must not require permission to edit it.
        // Usage counters remain local; only reviewed content changes sync.
        overwriteCommunicationSavedPhrases(result.items, { expectedPhrases: savedPhrases });
        setSavedPhrases(loadCommunicationSavedPhrases());
      } else handleManagedSavedPhrasesChange(result.items);
    }
  }

  function handleManagedHistoryChange(nextHistory) {
    const previousHistory = latestHistoryRef.current;
    overwriteCommunicationHistory(nextHistory);
    const normalizedHistory = loadCommunicationHistory();
    const remainingIds = new Set(
      normalizedHistory.map(entry => entry.id).filter(Boolean)
    );
    const receiverRecords = loadReceiverRecords();
    const deletedReceiverIds = receiverRecords
      .filter(
        entry =>
          entry.recordStatus === 'confirmed' && !remainingIds.has(entry.id)
      )
      .map(entry => entry.id);
    if (deletedReceiverIds.length) {
      overwriteReceiverRecords(
        receiverRecords.filter(entry => !deletedReceiverIds.includes(entry.id))
      );
    }
    setHistoryItems(normalizedHistory);
    const deleteAll =
      previousHistory.length > 0 && normalizedHistory.length === 0;
    if (isLogged && (deleteAll || deletedReceiverIds.length)) {
      API.deleteConfirmedReceiverRecords(deletedReceiverIds, {
        deleteAll
      }).catch(() => {
        // Local deletion remains applied; the account tombstone can retry.
      });
    }
    if (!careMode)
      persistCommunicationSupportSettings(
        latestSavedRef.current,
        normalizedHistory
      );
  }

  function refreshPersonalImages() {
    const nextPreferences = loadPersonalImagePreferences();
    setPersonalImagePreferences(nextPreferences);
    setPersonalImageError('');
    onApplyOutput(output);
    return nextPreferences;
  }

  function handlePersonalImageSave(entry, options = {}) {
    const guard = createGallerySaveGuard(options);
    try {
      if (!guard()) return false;
      const saved = savePersonalImagePreference(entry);
      if (!saved || !guard()) return false;
      refreshPersonalImages();
      if (!options.localOnly && careMode && onCarePersonalImagesChanged)
        onCarePersonalImagesChanged(loadPersonalImagePreferences());
      return true;
    } catch (error) {
      return false;
    }
  }

  function handlePersonalImageRemove(tileId, boardId, options = {}) {
    const guard = createGallerySaveGuard(options);
    try {
      if (!guard()) return false;
      const removed = removePersonalImagePreference(tileId, { boardId });
      if (!removed || !guard()) return false;
      refreshPersonalImages();
      if (!options.localOnly && careMode && onCarePersonalImagesChanged)
        onCarePersonalImagesChanged(loadPersonalImagePreferences());
      return true;
    } catch (error) {
      return false;
    }
  }

  function createGallerySaveGuard(options) {
    const scope = getCommunicationStorageScopeKey();
    const epoch = currentImageOperationEpoch();
    return () => scope === getCommunicationStorageScopeKey() && epoch === currentImageOperationEpoch() &&
      (!options.guard || options.guard());
  }

  async function handleCreatePersonalBoard(name, options = {}) {
    const guard = createGallerySaveGuard(options);
    try {
      if (!guard()) return false;
      const id = options.id || `${PERSONAL_COMMUNICATION_BOARD_ID_PREFIX}${shortid.generate()}`;
      const result = createPersonalCommunicationBoard(
        boards.filter(board => board.id !== id).map(board => createBoardDTO(board)),
        {
          id,
          name
        }
      );
      const nativeBoard = boardDTOToCboardBoard(result.board);
      const saved = await onCreateCommunicationBoard(nativeBoard, { guard });
      return guard() && saved ? saved : false;
    } catch (error) {
      return false;
    }
  }

  async function handleCuratedBoardSave(boardDto, options = {}) {
    const guard = createGallerySaveGuard(options);
    try {
      if (!guard()) return false;
      const sourceBoard = options.expectedBoard || boards.find(board => board.id === boardDto.id);
      if (!sourceBoard) return false;
      const saved = await onUpdateCommunicationBoard(boardDTOToCboardBoard(boardDto, sourceBoard), {
        expectedBoard: sourceBoard, guard, ...(options.galleryDeleteTileId ? { galleryDeleteTileId: options.galleryDeleteTileId } : {})
      });
      return guard() && saved === true;
    } catch (error) {
      return false;
    }
  }

  async function handleExportDeviceData() {
    const {
      localDeviceDataExportAdapter
    } = await import('../../Settings/Export/PictureLibraryArchive.helpers');
    const stats = await localDeviceDataExportAdapter({ boards });
    return {
      ok: true,
      message:
        `完整本机备份已导出并通过内存隔离试读验真：${stats.pictogramCount} 张图片，` +
        `${stats.expressionCount} 条沟通记录。`
    };
  }

  function handleClearPrivatePictograms() {
    const plan = clearPrivatePictograms();
    onCancelSpeech();
    onApplyOutput([]);
    setExpressionDraftEpoch(current => current + 1);
    refreshPersonalImages();
    setSavedPhrases(loadCommunicationSavedPhrases());
    setHistoryItems(loadCommunicationHistory());
    setReceiverCorrections(loadReceiverCorrections());
    setMissingTokenRecords(loadMissingTokens());
    setRemotePreparedState(readRemotePreparedBoardsState());
    if (onRefreshPictogramOrdering) onRefreshPictogramOrdering();
    const scrubbedSnapshotCount =
      (plan.removedSavedPhraseImageCount || 0) +
      (plan.removedHistoryImageCount || 0);
    return {
      ok: true,
      message:
        `已清除 ${plan.removedPreferenceCount} 项个人换图、` +
        `${plan.removedRuntimePictogramCount} 项本机补图` +
        (scrubbedSnapshotCount
          ? `及 ${scrubbedSnapshotCount} 项收藏/历史中的私图引用`
          : '') +
        '；公开图库、文字记录与云端数据均已保留。'
    };
  }

  function handleGrantAndStageRemotePreparedBoard(
    draftBoard = createSimulatedHospitalPreparedBoard()
  ) {
    if (
      typeof grantRemotePreparedBoardPermission !== 'function' ||
      typeof stageRemotePreparedBoard !== 'function'
    ) {
      return { ok: false, message: '当前环境未启用本地模拟远程备图。' };
    }
    const granted = grantRemotePreparedBoardPermission();
    const staged = stageRemotePreparedBoard(draftBoard, {
      existingBoardIds: boards.map(board => board.id),
      expectedGrantId: granted.permission.grantId,
      expectedScopeVersion: granted.permission.scopeVersion
    });
    const nextState = staged.ok ? staged.state : granted;
    setRemotePreparedState(nextState);
    if (!staged.ok) {
      return {
        ok: false,
        message: '未覆盖已有图板，已保留原图板和个人偏好。'
      };
    }
    return {
      ok: true,
      message: `已模拟授权并备好「${staged.board.name}」，可直接点选或跳过，原图板未覆盖。`
    };
  }

  function handleRevokeRemotePreparedBoardPermission() {
    if (typeof revokeRemotePreparedBoardPermission !== 'function') {
      return { ok: false, message: '当前环境未启用本地模拟远程备图。' };
    }
    const revoked = revokeRemotePreparedBoardPermission();
    setRemotePreparedState(revoked);
    return {
      ok: true,
      message: '已撤回远程备图授权，远程备好图组已立即隐藏，原图板未受影响。'
    };
  }

  function handleSkipRemotePreparedBoard(boardId) {
    if (typeof skipRemotePreparedBoard !== 'function') return;
    setRemotePreparedState(skipRemotePreparedBoard(boardId));
  }

  function handleRejectRemotePreparedBoard(boardId) {
    if (typeof rejectRemotePreparedBoard !== 'function') return;
    setRemotePreparedState(rejectRemotePreparedBoard(boardId));
  }

  function handleClearAllLocalData() {
    return browserLocalDeviceDataPort.clearAllLocalData();
  }

  function handlePreferencesChange(next) {
    return commitPreferences(preferences, next, {
      displaySettings, speechSettings, isLogged, careMode, demoMode,
      onChangeSpeechRate, onChangeDisplaySettings
    }, setPreferences, setSessionNotice);
  }

  function handleCompleteOnboarding() {
    setShowOnboarding(false);
    handlePreferencesChange({
      ...preferences,
      onboardingComplete: true
    });
  }



  function toggleExpressionPanel() {
    if (isExpanded) {
      if (clarificationOpen) closeClarification();
      setIsExpanded(false);
      return;
    }

    setShowReceiver(false);
    setIsExpanded(true);
  }

  function openWorkspace(event) {
    if (!workspaceOpen) workspaceTrigger.current = event?.currentTarget;
    setWorkspaceOpen(true);
  }

  function closeWorkspace() {
    if (clarificationOpen) closeClarification();
    setWorkspaceOpen(false);
  }

  function openReceiverDialog() {
    if (clarificationOpen) closeClarification();
    setIsExpanded(false);
    setShowReceiver(true);
  }

  const destinations = getPictureDestinationOptions(communicationBoards);
  const generalBoardVisible = destinations.some(option => option.id === GENERAL_PICTURE_BOARD_ID);
  const visibleRemotePreparedBoards = useMemo(
    () =>
      getVisibleRemotePreparedBoards(remotePreparedState, {
        existingBoardIds: boards.map(board => board.id)
      }),
    [remotePreparedState, boards]
  );
  const localPictures = !demoMode && simplified && isExpanded
    ? deduplicateLocalPictures(
        filterMissingTokenResolutionsByCorrectionMemory(missingTokenRecords, correctionMemory)
          .filter(record => {
            if (record.status !== 'resolved' || !record.reviewedByCaregiver ||
              !['embedded', 'local-file'].includes(getRuntimePictogramStorageState(record.resolvedPictogram)))
              return false;
            const destination = resolveStoredPictureDestination(record, destinations);
            return activeBoardId === destination ||
              (destination === GENERAL_PICTURE_BOARD_ID && !generalBoardVisible &&
                activeBoardId === destinations[0]?.id);
          }),
        communicationBoards,
        activeBoardId
      )
    : [];

  const expressionContext = useMemo(() => {
    try {
      return loadConversationContext({ maxTurns: 6 });
    } catch (_) {
      return { turns: [] };
    }
  }, [scopeKey, historyItems, conversationSession, conversationRevision]);
  const simplifiedHeader = <>
        <div className="CommunicationSupportPanel__collapsibleHeader">
          <div><WeChatBanner /></div>
        </div>
        <div className="CommunicationSupportPanel__simpleHeader">
          <strong>{boardWorkspace ? copy.title : '图语家'}</strong>
          {!boardWorkspace && <PatientActionButton action={PATIENT_ACTION_IDS.emergency} color="secondary" variant="contained"
            onClick={() => {
              onCancelSpeech();
              setShowEmergency(true);
            }} label="紧急求助" ariaLabel="紧急求助" />}
          <details className="CommunicationSupportPanel__simpleMenu" ref={setSimpleMenuElement}
            onClick={event => event.stopPropagation()}>
            {/* Delegate menu events here, before the scanner handles clicks on document.body. */}
            {simpleMenuElement && createPortal(
              <>
                <summary aria-label="更多菜单">⋮</summary>
                <div className="CommunicationSupportPanel__simpleMenuContent">
                  <Button startIcon={<ActionPictogramIcon kind="receive" size={24} />} onClick={onOpenGuide}>使用引导</Button>
                  <ListenNumbersEntryButton />
                  <Button startIcon={<ActionPictogramIcon kind="care" size={24} />} onClick={() => setShowCaregiverTools(value => !value)}>照护工具</Button>
                  {navigationMenu}
                </div>
              </>,
              simpleMenuElement
            )}
          </details>
        </div>
        <div className="CommunicationSupportPanel__collapsibleHeader">
          <div>
            <nav className="CommunicationSupportPanel__tabs" aria-label="沟通方式">
              <Button startIcon={<ProgressiveActionIcon kind="receive" size={28} animatedSrc="/action-motion/receive.svg" />} aria-pressed={showReceiver} onClick={() => selectSimpleMode('receive')}>我说，出图给 TA 看</Button>
              <Button startIcon={<ProgressiveActionIcon kind="express" size={28} animatedSrc="/action-motion/express.svg" />} aria-pressed={isExpanded && !showReceiver} onClick={() => selectSimpleMode('express')}>TA 点图，帮 TA 说</Button>
            </nav>
          </div>
        </div>
  </>;
  const legacyHeader = <div className="CommunicationSupportPanel__header">
        <div>
          <h3 className="CommunicationSupportPanel__title">{copy.title}</h3>
          {(!isExpanded || !output.length) && <p className="CommunicationSupportPanel__subtitle">{copy.subtitle}</p>}
        </div>
        <div className="CommunicationSupportPanel__primaryActions">
          <PatientActionButton
            action={PATIENT_ACTION_IDS.express}
            color="primary"
            variant={isExpanded ? 'contained' : 'outlined'}
            onClick={toggleExpressionPanel}
            aria-expanded={isExpanded}
            aria-controls="communication-expression-panel"
            label={isExpanded ? copy.collapse : copy.expand}
            ariaLabel={isExpanded ? copy.collapseExpress : copy.expandExpress}
          />
          <PatientActionButton
            action={PATIENT_ACTION_IDS.receive}
            color="primary"
            variant="outlined"
            onClick={openReceiverDialog}
            label={copy.receiveTab}
            ariaLabel={copy.receiverDialogTitle}
          />
          <ListenNumbersEntryButton />
          <PatientActionButton
            action={PATIENT_ACTION_IDS.emergency}
            color="secondary"
            variant="contained"
            onClick={() => {
              onCancelSpeech();
              setShowEmergency(true);
            }}
            label={copy.emergency}
            ariaLabel={copy.emergency}
          />
          <Button
            color="primary"
            size="small"
            variant="outlined"
            onClick={() => setShowCaregiverTools(!showCaregiverTools)}
            aria-expanded={showCaregiverTools}
            aria-controls="communication-caregiver-tools"
          >
            {copy.caregiverTools}
          </Button>
        </div>
      </div>;

  const latestConfirmedExpression = useMemo(
    () =>
      historyItems.find(
        item =>
          item.direction === 'express' &&
          item.recordStatus === 'confirmed' &&
          item.sessionId === conversationSession?.id
      ),
    [historyItems, conversationSession]
  );
  const isCurrentOutputConfirmed = Boolean(
    latestConfirmedExpression &&
      Array.isArray(output) &&
      output.length > 0 &&
      buildExpressionOutputSignature(latestConfirmedExpression.output) ===
        buildExpressionOutputSignature(output)
  );
  const clarificationSignal = useMemo(
    () =>
      clarificationOpen || Boolean(dualClarifyState) || isCurrentOutputConfirmed
        ? { shouldHighlight: false, reason: null, hintText: '' }
        : evaluateClarificationHighlightSignal(output),
    [output, clarificationOpen, dualClarifyState, isCurrentOutputConfirmed]
  );

  const workspace = <>
      <div
        id="communication-caregiver-tools"
        className="CommunicationSupportPanel__caregiverTools"
        hidden={!showCaregiverTools}
      >
        <span className="CommunicationSupportPanel__caregiverToolsLabel">
          照护者设置
        </span>
        <Button
          color="primary"
          size="small"
          variant="outlined"
          href="/settings"
        >
          {copy.accessibility}
        </Button>
        <Button size="small" onClick={() => setShowOnboarding(true)}>重看沟通演示</Button>
        {!demoMode && (
          <Button
            color="primary"
            size="small"
            variant="outlined"
            onClick={() => setShowManagement(true)}
          >
            {copy.management}
          </Button>
        )}
      </div>

      {!boardControlsModes && <div className={simplified ? 'CommunicationSupportPanel__collapsibleHeader CommunicationSupportPanel__collapsibleExpression' : undefined}>
        <div id="communication-expression-panel" hidden={!isExpanded || showReceiver || (simplified && !boardWorkspace && !output.length && !hasPendingExpressionRecovery)}>
          <div className="CommunicationSupportPanel__toolbar" hidden={simplified && !clarificationOpen && !output.length}>
            <strong>{copy.expressTab}</strong>
            {clarificationOpen ? (
              <div className="CommunicationSupportPanel__toolbarActions">
                <Button
                  variant="outlined"
                  color="primary"
                  startIcon={<PatientVisualIcon kind="back" size={18} />}
                  onClick={closeClarification}
                  style={{ minHeight: 48 }}
                >
                  返回普通表达
                </Button>
                <button
                  type="button"
                  className="CommunicationSupportPanel__clarifyLaunchBtn"
                  onClick={() =>
                    openDualClarification({
                      source: 'express',
                      items: clarification?.original || output,
                      sentence: (clarification?.original || output)
                        .map(item => item?.label)
                        .filter(Boolean)
                        .join(' · ')
                    })
                  }
                >
                  <PatientVisualIcon kind="clarify" size={18} />
                  <span>全屏双人澄清</span>
                </button>
              </div>
            ) : (
              output.length > 0 && (
                <div className="CommunicationSupportPanel__toolbarActions">
                  <Button
                    color="primary"
                    className={
                      clarificationSignal.shouldHighlight && !clarificationOpen
                        ? 'CommunicationSupportPanel__clarifyBtn--recommended'
                        : undefined
                    }
                    data-clarify-highlighted={
                      clarificationSignal.shouldHighlight && !clarificationOpen
                        ? 'true'
                        : undefined
                    }
                    title={
                      clarificationSignal.shouldHighlight && !clarificationOpen
                        ? clarificationSignal.hintText
                        : undefined
                    }
                    startIcon={<PatientVisualIcon kind="clarify" size={18} />}
                    onClick={openClarification}
                    disabled={!conversationSession?.id}
                    style={{ minHeight: 48 }}
                  >
                    一起澄清
                  </Button>
                  {clarificationSignal.shouldHighlight && !clarificationOpen && (
                    <span
                      role="status"
                      className="CommunicationSupportPanel__clarifyHintBadge"
                    >
                      <PatientVisualIcon kind="clarify" size={14} />
                      <span>建议核对</span>
                    </span>
                  )}
                  <button
                    type="button"
                    className="CommunicationSupportPanel__clarifyLaunchBtn"
                    onClick={() =>
                      openDualClarification({
                        source: 'express',
                        items: output,
                        sentence: output
                          .map(item => item?.label)
                          .filter(Boolean)
                          .join(' · ')
                      })
                    }
                  >
                    <PatientVisualIcon kind="clarify" size={18} />
                    <span>双人全屏澄清</span>
                  </button>
                </div>
              )
            )}
          </div>
          {isExpanded && sessionNotice && (
            <p className="CommunicationSupportPanel__sessionNotice">
              {sessionNotice}
            </p>
          )}

          {clarificationOpen && <ClarificationPictures items={clarification.original} label="患者最初选择的图卡" />}
          <div className={clarificationOpen ? 'CommunicationSupportPanel__clarification' : undefined}>
          <div role={clarificationOpen ? 'region' : undefined} aria-label={clarificationOpen ? '患者补充图卡' : undefined}>
          {(careMode || clarificationOpen) && isExpanded && (
            <CareExpressionBoard
              key={JSON.stringify([clarificationContext, clarificationOpen])}
              onCancelSpeech={onCancelSpeech}
              preferences={preferences}
              pictogramOrdering={pictogramOrdering}
              onPictogramUsed={onPictogramUsed}
              onRevertPictogramUsage={onRevertPictogramUsage}
              boards={expressionBoardDtos}
              activeBoardId={activeBoardId}
              output={output}
              onApplyOutput={onApplyOutput}
              onJumpBoard={onJumpBoard}
              clarificationMode={clarificationOpen}
              originalOutput={clarificationOpen ? clarification.original : undefined}
              intl={intl}
            />
          )}
          {isExpanded && !showReceiver && visibleRemotePreparedBoards.length > 0 && (
            <section
              aria-label="家属远程备好图组"
              className="CommunicationSupportPanel__remotePreparedBoards"
            >
              {visibleRemotePreparedBoards.map(preparedBoard => (
                <article
                  key={preparedBoard.id}
                  className="CommunicationSupportPanel__remotePreparedBoard"
                >
                  <div className="CommunicationSupportPanel__remotePreparedHeader">
                    <strong>{preparedBoard.name}</strong>
                    <span className="CommunicationSupportPanel__meta">
                      不覆盖原有图板 · 仅限当前授权可用
                    </span>
                    <div className="CommunicationSupportPanel__matchActions">
                      <Button
                        size="small"
                        onClick={() => handleSkipRemotePreparedBoard(preparedBoard.id)}
                      >
                        跳过
                      </Button>
                      <Button
                        size="small"
                        onClick={() => handleRejectRemotePreparedBoard(preparedBoard.id)}
                      >
                        不用这组
                      </Button>
                    </div>
                  </div>
                  <div className="CommunicationSupportPanel__remotePreparedTiles">
                    {preparedBoard.tiles.map(tile => {
                      const tileBg = ensureTilePastelBackgroundColor(tile, {
                        boardId: preparedBoard.id,
                        resolvedLabel: tile.label
                      }).backgroundColor;
                      return (
                        <Button
                          key={tile.id}
                          variant="outlined"
                          style={{ backgroundColor: tileBg }}
                          aria-label={`选择备图：${tile.label}`}
                          onClick={() => {
                            const item = buildRemotePreparedTileOutputItem(
                              preparedBoard,
                              { ...tile, backgroundColor: tileBg }
                            );
                            if (item) onApplyOutput([...output, item]);
                          }}
                        >
                          {tile.image && <img src={tile.image} alt="" />}
                          <span>{tile.label}</span>
                        </Button>
                      );
                    })}
                  </div>
                </article>
              ))}
            </section>
          )}
          <ExpressionLoopPanel
            activeBoardName={resolveBoardName(boards.find(board => board.id === activeBoardId) || {}, intl)}
            savedPhraseRequest={savedPhraseRequest && savedPhraseRequest.scopeKey === scopeKey ? savedPhraseRequest : null}
            onSavedPhraseRequestHandled={requestId => setSavedPhraseRequest(current =>
              current && current.requestId === requestId ? null : current)}
            key={`express-${scopeKey}-${expressionDraftEpoch}`}
            output={output}
            expressionDraftService={expressionDraftService}
            outputBarVisible={outputBarVisible && !clarificationOpen}
            suggestionDock={!workspaceOpen ? suggestionDock : null}
            allowLegacyOutput={false}
            active={isExpanded && !showReceiver && !showManagement && !showPreparation}
            clarificationActive={clarificationOpen}
            clarificationAdoptedChoice={clarificationAdoptedChoice}
            onClarificationAdoptedHandled={requestId =>
              setClarificationAdoptedChoice(current =>
                current && current.requestId === requestId ? null : current
              )
            }
            onDraftConfirmed={refreshHistory}
            partnerClarification={Boolean(expressionDraftService)}
            latestConfirmedExpression={historyItems.find(item => item.direction === 'express' &&
              item.recordStatus === 'confirmed' && item.sessionId === conversationSession?.id)}
            renderPictureSearch={expressionDraftService ? (onAdd, onPreparingChange) => <ExpressionPictureSearch
              boards={communicationBoards} intl={intl} output={output} onAdd={onAdd}
              onPreparingChange={onPreparingChange}
              confirmedPicture={confirmedExpressionPicture}
              onRejectPicture={rejectExpressionPicture}
              onOnlineSearch={preferences.onlinePictogramSearchEnabled && !demoMode ? searchMissingExpressionPicture : undefined}
            /> : null}
            boards={expressionBoardDtos}
            activeBoardId={activeBoardId}
            pictogramOrdering={pictogramOrdering}
            savedPhrases={[...savedPhrases, ...careSharedPhrases]}
            conversationContext={expressionContext}
            predictionConversationContext={predictionConversationContext}
            aiAvailable={textAi.available}
            aiUnavailableReason={textAi.message}
            aiContextKey={getExpressionAiContextKey()}
            getAiContextKey={() => {
              try {
                if (
                  scopeKey !== getCommunicationStorageScopeKey() ||
                  conversationSession?.id !== getActiveConversationSession()?.id ||
                  JSON.stringify(loadConversationContext({ maxTurns: 6 })) !==
                    JSON.stringify(expressionContext)
                ) {
                  return 'unavailable';
                }
                return getExpressionAiContextKey();
              } catch (_) {
                return 'unavailable';
              }
            }}
            onGenerateAiSentences={(request, options) =>
              options === undefined
                ? API.generateCommunicationSentences(request)
                : API.generateCommunicationSentences(request, options)
            }
            onRecommendTiles={(request, options) =>
              API.recommendCommunicationTiles(request, options)
            }
            aiClarificationContextEnabled={Boolean(
              preferences.aiClarificationContextEnabled
            )}
            aiContextDataMode={normalizeAiContextDataMode(
              preferences.aiContextDataMode,
              preferences.aiClarificationContextEnabled
            )}
            aiRecommendPrivateTileNames={Boolean(
              preferences.aiRecommendPrivateTileNames
            )}
            aiSentencePolishEnabled={
              preferences.aiSentencePolishEnabled !== false
            }
            aiTileRecommendationEnabled={
              preferences.aiTileRecommendationEnabled !== false
            }
            onAiClarificationContextChange={enabled => {
              const nextMode =
                enabled === true
                  ? preferences.aiContextDataMode === AI_CONTEXT_DATA_MODES.raw
                    ? AI_CONTEXT_DATA_MODES.raw
                    : AI_CONTEXT_DATA_MODES.redacted
                  : AI_CONTEXT_DATA_MODES.off;
              handlePreferencesChange({
                ...preferences,
                aiContextDataMode: nextMode,
                aiClarificationContextEnabled:
                  nextMode !== AI_CONTEXT_DATA_MODES.off
              });
            }}
            onApplyOutput={onApplyOutput}
            onContinueClarification={clarificationOpen || !conversationSession?.id ? undefined : openClarification}
            onOpenDualClarify={openDualClarification}
            onPictogramUsed={onPictogramUsed}
            onSpeak={onSpeak}
            onCancelSpeech={onCancelSpeech}
            onSavePhrase={handleSavePhrase}
            onAppendHistory={handleAppendExpressionHistory}
            onSaveCandidateFeedbackDraft={
              handleSaveExpressionCandidateFeedbackDraft
            }
            onDiscardCandidateFeedbackDraft={
              handleDiscardExpressionCandidateFeedbackDraft
            }
            candidateFeedbackDrafts={loadExpressionCandidateFeedbackDrafts()}
            conversationSessionId={
              conversationSession ? conversationSession.id : ''
            }
            onUseSavedPhrase={handleSavedPhraseUsed}
            onShareExpression={(sentence, options) =>
              browserCommunicationSharePort.shareExpressionText(sentence, options)
            }
            candidateAutoplayDelaySeconds={
              clarificationOpen ? 0 : preferences.candidateAutoplayDelaySeconds
            }
            selectedTileAutoReadEnabled={
              !clarificationOpen &&
              !showEmergency &&
              preferences.selectedTileAutoReadEnabled === true
            }
            selectedTileAutoReadDelaySeconds={
              preferences.selectedTileAutoReadDelaySeconds
            }
            onSelectedTileAutoReadChange={({ enabled, delaySeconds }) =>
              handlePreferencesChange({
                ...preferences,
                selectedTileAutoReadEnabled: enabled === true,
                selectedTileAutoReadDelaySeconds: delaySeconds
              })
            }
            onPendingRecoveryChange={setHasPendingExpressionRecovery}
            emergencyActive={Boolean(showEmergency || emergencyActive)}
            candidateFeedbackSyncAvailable={isLogged}
            copyOverrides={copy}
          />
          </div>
          {clarificationOpen && <section key={clarificationContext} aria-label="家属回问"
            className="CommunicationSupportPanel__clarificationPartner">
            {clarification.replies.map(reply => (
              <ClarificationReply
                key={reply.id}
                reply={reply}
                originalOutput={clarification.original}
                rejected={Boolean(rejectedClarificationReplies[reply.id])}
                onSelectOption={option => {
                  setRejectedClarificationReplies(current => {
                    const next = { ...current };
                    delete next[reply.id];
                    return next;
                  });
                  setClarificationAdoptedChoice({
                    requestId: shortid.generate(),
                    sentence: option.sentence,
                    reviewedOutput: option.reviewedOutput
                  });
                }}
                onRejectReply={replyId =>
                  setRejectedClarificationReplies(current => ({
                    ...current,
                    [replyId]: true
                  }))
                }
              />
            ))}
            <ReceiverLoopPanel
              boards={communicationBoards}
              intl={intl}
              onJumpBoard={onJumpBoard}
              onClarificationReply={showClarificationReply}
              clarificationExamples={getClarificationQuestionExamples(
                clarification.original
              )}
              missingTokenRecords={missingTokenRecords}
              correctionMemory={correctionMemory}
              speech={speech}
              onCancelSpeech={onCancelSpeech}
              dialectNormalizationAvailable={isLogged}
              onNormalizeDialectText={(request, options) =>
                options === undefined
                  ? API.normalizeCommunicationDialectText(request)
                  : API.normalizeCommunicationDialectText(request, options)
              }
              copyOverrides={{ receiveSectionTitle: '家属回问', receiveHint: '说一句或输入文字，核对图序后展示给患者。' }}
            />
          </section>}
          </div>
        </div>
        </div>}
      <CommunicationReceiverDialog
        inline={simplified}
        open={showReceiver}
        onClose={() => setShowReceiver(false)}
        title={copy.receiverDialogTitle}
        subtitle={copy.receiverDialogSubtitle}
        closeLabel={copy.returnToBoard}
      >
        {(showReceiver || (simplified && !boardControlsModes)) && (
          <div>
            {!simplified && <CommunicationNetworkStatusNotice />}
            <div className="CommunicationSupportPanel__receiverToolbar" hidden={simplified}>
              <div
                className="CommunicationSupportPanel__sceneControl"
                role="group"
                aria-label={copy.conversationScene}
              >
                <span className="CommunicationSupportPanel__sceneStatus">
                  {copy.conversationScene}：
                  {
                    (
                      CONVERSATION_SCENES.find(
                        scene =>
                          conversationSession &&
                          scene.id === conversationSession.scene
                      ) || { label: copy.noConversationScene }
                    ).label
                  }
                </span>
                {CONVERSATION_SCENES.map(scene => {
                  const selected =
                    conversationSession &&
                    conversationSession.scene === scene.id;
                  return (
                    <Button
                      key={scene.id}
                      color="primary"
                      size="small"
                      variant={selected ? 'contained' : 'outlined'}
                      aria-pressed={Boolean(selected)}
                      onClick={() => handleConversationScene(scene.id)}
                    >
                      {scene.icon} {scene.label}
                    </Button>
                  );
                })}
              </div>
              {!confirmingNewConversation ? (
                <Button
                  color="primary"
                  size="small"
                  variant="outlined"
                  onClick={() => setConfirmingNewConversation(true)}
                >
                  {copy.newConversation}
                </Button>
              ) : (
                <div
                  className="CommunicationSupportPanel__newConversationConfirm"
                  role="alert"
                >
                  <span>{copy.newConversationQuestion}</span>
                  <Button
                    color="primary"
                    size="small"
                    variant="contained"
                    onClick={handleNewConversation}
                  >
                    {copy.confirmNewConversation}
                  </Button>
                  <Button
                    color="primary"
                    size="small"
                    variant="outlined"
                    onClick={() => setConfirmingNewConversation(false)}
                  >
                    {copy.cancelNewConversation}
                  </Button>
                </div>
              )}
            </div>
            {sessionNotice && (
              <p className="CommunicationSupportPanel__sessionNotice">
                {sessionNotice}
              </p>
            )}
            <ReceiverLoopPanel
              key={`receive-${scopeKey}-${
                conversationSession ? conversationSession.id : 'loading'
              }`}
              simplified={simplified}
              shortPhraseSegmentation={Boolean(
                commMethodPrefs?.shortPhraseSegmentation
              )}
              boards={communicationBoards}
              intl={intl}
              onJumpBoard={onJumpBoard}
              initialRecord={loadResumableReceiverRecord()}
              receiverRecords={loadReceiverRecords()}
              receiverHistoryCorrections={receiverCorrections}
              getHistoryRepairStatus={getReceiverHistoryRepairStatus}
              onCreateDraft={handleCreateReceiverDraft}
              onUpdateDraft={handleUpdateReceiverDraft}
              onConfirmDraft={handleConfirmReceiverDraft}
              onDiscardResumableRecord={discardResumableReceiverRecord}
              onRecordPatientFeedback={handleReceiverPatientFeedback}
              onRecordAnswer={(id, value) => scopeKey === getCommunicationStorageScopeKey()
                ? recordReceiverAnswer(id, value) : null}
              onReadAnswer={id => scopeKey === getCommunicationStorageScopeKey()
                ? loadReceiverRecords().find(record => record.id === id)?.receiverAnswer : null}
              onRecordCorrection={handleReceiverCorrection}
              onRecordMissingTokens={handleMissingTokens}
              allowAutomaticOnlineSearch={preferences.onlinePictogramSearchEnabled && !demoMode}
              onAppendHistory={handleAppendReceiveHistory}
              onReviewMissingToken={handleReviewMissingToken}
              onlineSearchAvailable
              onSearchMissingTokensOnline={handleSearchMissingTokensOnline}
              aiImageGenerationAvailable={isLogged}
              onGenerateMissingTokenPictogram={(request, options) =>
                API.generateCommunicationPictogram(request, {
                  timeout: DEFAULT_COMMUNICATION_MEDIA_TIMEOUT_MS,
                  ...(options || {})
                })
              }
              onShareReceiver={(items, options) =>
                browserCommunicationSharePort.shareReceiverImage(items, options)
              }
              missingTokenRecords={missingTokenRecords}
              correctionMemory={correctionMemory}
              historyItems={historyItems}
              speech={speech}
              onSpeak={onSpeak}
              onCancelSpeech={onCancelSpeech}
              externalEmergencyEntry={Boolean(onOpenEmergency)}
              onEmergency={onOpenEmergency || (() => {
                onCancelSpeech();
                setShowEmergency(true);
              })}
              onOpenClarify={openDualClarification}
              aiAvailable={
                textAi.available && preferences.aiResegmentationEnabled !== false
              }
              aiUnavailableReason={
                preferences.aiResegmentationEnabled === false
                  ? '已在「AI 辅助与数据提供范围」设置中关闭 AI 接收分词，当前仅使用离线词表。'
                  : textAi.message
              }
              onAiResegment={(request, options) =>
                options === undefined
                  ? API.resegmentCommunicationText(request)
                  : API.resegmentCommunicationText(request, options)
              }
              dialectNormalizationAvailable={
                isLogged && preferences.aiResegmentationEnabled !== false
              }
              onNormalizeDialectText={(request, options) =>
                options === undefined
                  ? API.normalizeCommunicationDialectText(request)
                  : API.normalizeCommunicationDialectText(request, options)
              }
              dialectAudioRecognitionAvailable={isLogged}
              onRecognizeDialectAudio={(file, options) =>
                options === undefined
                  ? API.recognizeCommunicationDialectAudio(file)
                  : API.recognizeCommunicationDialectAudio(file, options)
              }
              imageOcrAvailable={isLogged}
              onRecognizeImageText={(file, options) =>
                options === undefined
                  ? API.recognizeCommunicationImageText(file)
                  : API.recognizeCommunicationImageText(file, options)
              }
              copyOverrides={copy}
            />
          </div>
        )}
      </CommunicationReceiverDialog>
      {!showReceiver && localPictures.length > 0 && (
        <section aria-label="本机补图" className="CommunicationSupportPanel__categorizedPictures">
          <h3>{generalBoardVisible ? '本机补图' : '本机补图（含通用补图）'}</h3>
          <div className="CommunicationSupportPanel__categorizedPictureList">
            {localPictures.map(record => {
              const { tile } = buildRuntimeCommunicationCatalogItem(record.resolvedPictogram);
              const tileBg = ensureTilePastelBackgroundColor(
                {
                  ...tile,
                  label: record.normalizedToken,
                  vocalization: record.normalizedToken
                },
                {
                  boardId: activeBoardId || GENERAL_PICTURE_BOARD_ID,
                  resolvedLabel: record.normalizedToken
                }
              ).backgroundColor;
              return (
                <Button
                  key={record.id}
                  variant="outlined"
                  style={{ backgroundColor: tileBg }}
                  onClick={() => onApplyOutput([
                    ...output,
                    {
                      ...tile,
                      backgroundColor: tileBg,
                      label: record.normalizedToken,
                      vocalization: record.normalizedToken
                    }
                  ])}
                >
                  <img src={tile.image} alt="" />
                  <span>{record.normalizedToken}</span>
                </Button>
              );
            })}
          </div>
        </section>
      )}
  </>;

  const panelClass = `CommunicationSupportPanel CommunicationSupportPanel--grid-${preferences.gridColumns}`;
  return (
    <section className={boardWorkspace ? `${panelClass} CommunicationSupportPanel--boardEntry` : panelClass}>
      {boardWorkspace ? <>
        <nav className="CommunicationSupportPanel__boardActions" aria-label="图卡沟通工具" {...touchPressHandlers}>
          <PatientActionButton action={PATIENT_ACTION_IDS.emergency} color="secondary" variant="contained"
            disableRipple onClick={() => {
              onCancelSpeech();
              setShowEmergency(true);
            }} label="紧急求助" ariaLabel="紧急求助" />
          <Button
            aria-haspopup="dialog"
            disabled={!output.length || !conversationSession?.id}
            className={
              clarificationSignal.shouldHighlight && !clarificationOpen
                ? 'CommunicationSupportPanel__clarifyBtn--recommended'
                : undefined
            }
            data-clarify-highlighted={
              clarificationSignal.shouldHighlight && !clarificationOpen
                ? 'true'
                : undefined
            }
            title={
              clarificationSignal.shouldHighlight && !clarificationOpen
                ? clarificationSignal.hintText
                : undefined
            }
            startIcon={<PatientVisualIcon kind="clarify" size={18} />}
            disableRipple
            onClick={openClarification}
            style={{ minHeight: 48 }}
          >
            一起澄清
          </Button>
          <Button aria-haspopup="dialog" startIcon={<PatientVisualIcon kind="cardsPair" size={18} />}
            disableRipple onClick={openWorkspace} style={{ minHeight: 48 }}>沟通支持</Button>
        </nav>
        <CommunicationWorkspaceDrawer open={workspaceOpen} onClose={closeWorkspace}
          title={clarificationOpen ? '一起澄清' : '沟通支持'} panelClass={panelClass}
          returnFocusRef={workspaceTrigger}>
          {simplifiedHeader}
          {workspace}
        </CommunicationWorkspaceDrawer>
      </> : <>
        {receiverActive == null ? (simplified ? simplifiedHeader : legacyHeader) : receiverActive && <WeChatBanner narrate={!emergencyActive} volume={speechSettings?.volume} />}
        {workspace}
      </>}
      <CommunicationNetworkStatusNotice />
      <EmergencyCommunicationDialog
        open={showEmergency}
        onClose={() => setShowEmergency(false)}
        onSpeak={onSpeak}
        onStop={onCancelSpeech}
        onConfirm={handleEmergencyConfirm}
      />
      <DualClarificationDialog
        open={Boolean(dualClarifyState)}
        sessionId={dualClarifyState?.sessionId || ''}
        source={dualClarifyState?.source || 'express'}
        originalItems={dualClarifyState?.items || []}
        originalSentence={dualClarifyState?.sentence || ''}
        initialStuckIndices={dualClarifyState?.preMarked || []}
        boards={communicationBoards}
        personalImagePreferences={personalImagePreferences}
        identity={personalImageRuntime.identity}
        intl={intl}
        speech={speech}
        onSpeak={onSpeak}
        onCancelSpeech={onCancelSpeech}
        onPatientConfirm={handleDualClarifyConfirm}
        onPatientOverturn={handleDualClarifyOverturn}
        onRecordStuckWord={handleRecordStuckWord}
        onEmergency={onOpenEmergency}
        onClose={closeDualClarification}
      />
      {!demoMode && showManagement && (
        <React.Suspense fallback={null}>
          <CommunicationManagementDialog
            key={`management-${scopeKey}`}
            stuckWordsRevision={stuckWordsRevision}
            onSavedPhraseAction={(item, mode) => {
              setShowManagement(false);
              if (onManagedPhraseAction) {
                onManagedPhraseAction(item, mode);
                return;
              }
              setIsExpanded(true);
              setSavedPhraseRequest({ item, mode, requestId: shortid.generate(), scopeKey });
            }}
            preparedSelection={preparedSelection}
            onPrepareSavedPhrase={request => { setPreparationRequest(request || null); setShowManagement(false); setShowPreparation(true); }}
            open={showManagement}
            initialTab={managementRequested ? managementInitialTab : 'phrases'}
            onClose={() => {
              setShowManagement(false);
              onCloseManagement?.();
            }}
            boards={communicationBoards}
            editableBoards={boards}
            intl={intl}
            savedPhrases={savedPhrases}
            historyItems={historyItems}
            personalImagePreferences={personalImagePreferences}
            personalImageError={personalImageError}
            correctionMemory={correctionMemory}
            receiverCorrections={receiverCorrections}
            candidateFeedbackSyncAvailable={isLogged}
            onSavedPhrasesChange={handleManagedSavedPhrasesChange}
            onSaveHistoryPhrase={handleSavePhrase}
            onSavedPhrasesCommitted={handleCommittedSavedPhrases}
            onSavedPhraseContextChange={handleSavedPhraseContextChange}
            onHistoryChange={handleManagedHistoryChange}
            onPersonalImageSave={handlePersonalImageSave}
            onPersonalImageRemove={handlePersonalImageRemove}
            onCuratedBoardSave={handleCuratedBoardSave}
            galleryUndo={getGalleryTileUndo && getGalleryTileUndo()}
            onCreatePersonalBoard={handleCreatePersonalBoard}
            onForgetCorrectionMemory={handleForgetCorrectionMemory}
            onApproveCorrection={handleApproveCorrection}
            onRevokeCorrection={id =>
              saveCorrectionRevocation(revokeWorkspaceCorrectionRule, id)
            }
            onReceiverCorrection={handleReceiverCorrection}
            onExportDeviceData={handleExportDeviceData}
            onClearPrivatePictograms={handleClearPrivatePictograms}
            onClearAllLocalData={handleClearAllLocalData}
            remotePreparedState={remotePreparedState}
            onGrantRemotePreparedBoard={() =>
              handleGrantAndStageRemotePreparedBoard()
            }
            onRevokeRemotePreparedBoard={handleRevokeRemotePreparedBoardPermission}
            onApplyOutput={onApplyOutput}
            onSpeak={onSpeak}
          />
        </React.Suspense>
      )}
      {showPreparation && <SavedPhrasePreparation
        key={`prepare-${scopeKey}`} initialRequest={preparationRequest}
        boards={communicationBoards} intl={intl} speech={speech}
        onSpeak={onSpeak} onCancelSpeech={onCancelSpeech} onJumpBoard={onJumpBoard}
        missingTokenRecords={missingTokenRecords} correctionMemory={correctionMemory}
        onRecordMissingTokens={entry => handleMissingTokens(entry, false)}
        onlineSearchAvailable onSearchMissingTokensOnline={handleSearchMissingTokensOnline}
        onReviewMissingToken={handleReviewMissingToken}
        onInvalidate={() => { searchEpoch.current += 1; if (onCancelSpeech) onCancelSpeech(); }}
        onClose={() => { setShowPreparation(false); setShowManagement(true); }}
        onSaved={(item, cleanupPending) => {
          setSavedPhrases(loadCommunicationSavedPhrases());
          setPreparedSelection({ ...item, cleanupPending });
          setShowPreparation(false); setShowManagement(true);
        }} />}
      <CommunicationOnboardingDialog
        open={showOnboarding}
        onComplete={handleCompleteOnboarding}
      />
    </section>
  );
}

CommunicationSupportPanel.propTypes = {
  boards: PropTypes.arrayOf(PropTypes.object).isRequired,
  output: PropTypes.arrayOf(PropTypes.object).isRequired,
  activeBoardId: PropTypes.string,
  intl: PropTypes.object,
  isLogged: PropTypes.bool,
  accountId: PropTypes.string,
  demoMode: PropTypes.bool,
  speechSettings: PropTypes.object,
  displaySettings: PropTypes.object,
  pictogramOrdering: PropTypes.object.isRequired,
  predictionConversationContext: PropTypes.object,
  onPictogramUsed: PropTypes.func.isRequired,
  onRevertPictogramUsage: PropTypes.func,
  onRefreshPictogramOrdering: PropTypes.func,
  onCreateCommunicationBoard: PropTypes.func,
  onUpdateCommunicationBoard: PropTypes.func,
  onChangeSpeechRate: PropTypes.func.isRequired,
  onChangeDisplaySettings: PropTypes.func.isRequired,
  onApplyOutput: PropTypes.func.isRequired,
  onJumpBoard: PropTypes.func.isRequired,
  onSpeak: PropTypes.func.isRequired,
  onCancelSpeech: PropTypes.func.isRequired,
  copyOverrides: PropTypes.object,
  initialMode: PropTypes.oneOf(['express', 'receive']),
  initiallyExpanded: PropTypes.bool,
  autoExpandOnOutput: PropTypes.bool,
  outputBarVisible: PropTypes.bool,
  boardWorkspace: PropTypes.bool,
  suggestionDock: PropTypes.object,
  onOverlayChange: PropTypes.func,
  receiverActive: PropTypes.bool,
  managementRequested: PropTypes.bool,
  managementInitialTab: PropTypes.string,
  onCloseManagement: PropTypes.func,
  onManagedPhraseAction: PropTypes.func,
  clarificationRequest: PropTypes.object,
  onOpenEmergency: PropTypes.func,
  emergencyActive: PropTypes.bool,
  careMode: PropTypes.bool,
  careSharedPhrases: PropTypes.arrayOf(PropTypes.object),
  careDataVersion: PropTypes.string,
  onCareFavoritesChanged: PropTypes.func,
  onCarePersonalImagesChanged: PropTypes.func
};

CommunicationSupportPanel.defaultProps = {
  activeBoardId: null,
  intl: null,
  isLogged: false,
  accountId: '',
  demoMode: false,
  speechSettings: { rate: 1 },
  displaySettings: {
    fontSize: DISPLAY_SIZE_STANDARD,
    uiSize: DISPLAY_SIZE_STANDARD
  },
  copyOverrides: null,
  onRevertPictogramUsage: () => {},
  onRefreshPictogramOrdering: () => {},
  onCreateCommunicationBoard: () => false,
  onUpdateCommunicationBoard: () => false,
  initialMode: 'express',
  initiallyExpanded: false,
  autoExpandOnOutput: false
};
