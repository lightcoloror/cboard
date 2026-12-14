import { filterPublicPictureTokens } from '../../../common/communicationSupport/personalPeople';
import { buildCommunicationTileCatalog } from '../../../common/communicationSupport/symbolMatching';
import { syncSavedPhraseUndoPanelScope } from '../../../common/communicationSupport/savedPhraseUse';
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { currentImageOperationEpoch } from '../../../common/communicationSupport/imageOperationEpoch';
import CareExpressionBoard from '../../Care/CareExpressionBoard';
import ListenNumbersEntryButton from '../../ListenNumbers/ListenNumbersEntryButton.component';
import { useListenNumbers } from '../../ListenNumbers/ListenNumbersContext';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import shortid from 'shortid';
import API from '../../../api';
import {
  DISPLAY_SIZE_EXTRALARGE,
  DISPLAY_SIZE_LARGE,
  DISPLAY_SIZE_STANDARD
} from '../../Settings/Display/Display.constants';
import {
  createCommunicationSupportSettingsPatch,
  getCommunicationSupportSettings
} from '../../../common/communicationSupport/settingsAdapter';
import { CONVERSATION_SCENES } from '../../../common/communicationSupport/conversationSession';
import {
  buildExpressionHistoryEntry,
  buildExpressionOutputSignature,
  buildPartnerExpressionLoopState
} from '../../../common/communicationSupport/expressionPipeline';
import {
  buildWaterClarificationRequest,
  readWaterClarification,
  waterClarificationDenials
} from '../../../common/communicationSupport/waterClarification';
import { browserCommunicationSharePort } from '../../../common/communicationSupport/browserCommunicationShare';
import {
  appendCommunicationHistory,
  appendReceiverCorrection,
  buildCommunicationCloudSettingsPayload,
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
  overwriteReceiverCorrections,
  overwriteReceiverRecords,
  recordMissingTokens,
  recordReceiverChoice,
  recordReceiverPatientFeedback,
  removeExpressionCandidateFeedbackDraft,
  removePersonalImagePreference,
  resetConversationSession,
  setConversationScene,
  reviewMissingToken,
  saveExpressionCandidateFeedbackDraft,
  savePersonalImagePreference,
  saveCommunicationPreferences,
  updateReceiverDraft
} from '../../../common/communicationSupport/localData';
import { browserLocalDeviceDataPort } from '../../../common/communicationSupport/browserLocalDeviceData';
import {
  buildWorkspaceCorrectionMemory,
  disableWorkspaceCorrectionMemoryToken
} from '../../../common/communicationSupport/correctionMemory';
import { applyPersonalImagePreferencesToBoards } from '../../../common/communicationSupport/personalImagePreferences';
import { projectVisibleCommunicationBoards } from '../../../common/communicationSupport/communicationPreferences';
import {
  mergeConfirmedReceiverRecords,
  removeDeletedReceiverHistory
} from '../../../common/communicationSupport/receiverSync';
import { useCommunicationSpeechRecognition } from '../../../common/communicationSupport/communicationSpeech';
import {
  getMissingTokenSuggestions,
  normalizeMissingTokenSuggestions,
  normalizeMissingTokenText
} from '../../../common/communicationSupport/missingTokens';
import {
  buildRuntimeCommunicationCatalogItem,
  normalizeRuntimePictogram
} from '../../../common/communicationSupport/runtimePictogram';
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
import {
  addCommunicationSavedPhrase,
  markCommunicationSavedPhraseUsed
} from '../../../common/communicationSupport/savedPhraseManagement';
import { isCareSharedPhrase } from '../../../common/communicationSupport/careSharedPhrases';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import ExpressionLoopPanel from './ExpressionLoopPanel.component';
import ExpressionPictureSearch from './ExpressionPictureSearch.component';
import { resolveBoardName } from '../../../helpers';
import CommunicationAccessibilityDialog from './CommunicationAccessibilityDialog.component';
import CommunicationManagementDialog from './CommunicationManagementDialog.component';
import CommunicationOnboardingDialog from './CommunicationOnboardingDialog.component';
import CommunicationReceiverDialog from './CommunicationReceiverDialog.component';
import EmergencyCommunicationDialog from './EmergencyCommunicationDialog.component';
import CommunicationNetworkStatusNotice from './CommunicationNetworkStatusNotice.component';
import PatientActionButton from './PatientActionButton.component';
import ReceiverLoopPanel from './ReceiverLoopPanel.component';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import SavedPhrasePreparation from './SavedPhrasePreparation.component';
import './CommunicationSupportPanel.css';
import { getCareTextAiAvailability } from '../../../common/communicationSupport/careAiAvailability';
import { receiverVisualIntent } from '../../../common/communicationSupport/pictogramVisualReview';

import ReceiverChoice from './ReceiverChoice.component';
import SplitHandChoice from './SplitHandChoice.component';
import {
  getReceiverChoiceOptions,
  getSplitHandQuestions,
  isReceiverChoiceResponse
} from '../../../common/communicationSupport/receiverChoice';

function ClarificationPictures({ items, label }) {
  return (
    <ol
      className="CommunicationSupportPanel__clarificationPictures"
      aria-label={label}
    >
      {items.map((item, index) => (
        <li key={`${item.id || item.label}-${index}`}>
          {item.image && (
            <LocalSnapshotImage
              src={item.image}
              allowPackaged
              fallback={<span>图片暂不可用</span>}
            />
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

function ClarificationReply({ reply, onRecordChoice }) {
  const splitHands = getSplitHandQuestions(
    reply.inputText,
    reply.output,
    reply.originalInputText
  );
  const options = getReceiverChoiceOptions(
    reply.inputText,
    reply.output,
    reply.originalInputText
  );
  if (options.length) {
    return (
      <div>
        <p>{reply.originalInputText || reply.inputText}</p>
        <ReceiverChoice
          options={options}
          savedChoiceId={reply.receiverChoiceId}
          onRecord={onRecordChoice}
          readOnly={!onRecordChoice}
        />
      </div>
    );
  }
  const sequence = reply.pictogramSequence;
  const separators = sequence.filter(item => item.originalToken === '还是');
  const separator =
    separators.length === 1 ? sequence.indexOf(separators[0]) : -1;
  const before =
    separator > 0
      ? sequence
          .slice(0, separator)
          .map(item => reply.output[item.preparedOutputIndex])
          .filter(Boolean)
      : [];
  const after =
    separator > 0
      ? sequence
          .slice(separator + 1)
          .map(item => reply.output[item.preparedOutputIndex])
          .filter(Boolean)
      : [];
  return (
    <div>
      <p>{reply.inputText}</p>
      {splitHands.length === 2 && (
        <SplitHandChoice
          key={reply.id || reply.inputText}
          questions={splitHands}
          savedChoiceId={reply.receiverChoiceId}
          onRecord={onRecordChoice}
          readOnly={!onRecordChoice}
        />
      )}
      {separator > 0 && before.length && after.length ? (
        <>
          <ClarificationPictures items={before} label="回问的第一个选项" />
          <p>还是</p>
          <ClarificationPictures items={after} label="回问的第二个选项" />
        </>
      ) : (
        <ClarificationPictures
          items={reply.output}
          label="给患者看的回问图序"
        />
      )}
    </div>
  );
}

ClarificationReply.propTypes = {
  reply: PropTypes.object.isRequired,
  onRecordChoice: PropTypes.func
};

function WaterClarificationOption({ option, index, selected, onSelect }) {
  const [loaded, setLoaded] = useState([]);
  const ready = loaded.length === option.output.length;
  return (
    <div>
      <button
        type="button"
        aria-label={`图序 ${index + 1}`}
        aria-pressed={selected}
        disabled={!ready}
        onClick={onSelect}
      >
        <span className="CommunicationSupportPanel__waterOption">
          {option.output.map((item, position) => (
            <img
              key={item.id}
              src={item.image}
              alt={item.label}
              onLoad={event => {
                if (event.currentTarget.naturalWidth)
                  setLoaded(previous =>
                    previous.includes(position)
                      ? previous
                      : [...previous, position]
                  );
              }}
            />
          ))}
        </span>
      </button>
      <span className="CommunicationSupportPanel__waterOptionText">
        {option.sentence}
      </span>
    </div>
  );
}

WaterClarificationOption.propTypes = {
  option: PropTypes.object.isRequired,
  index: PropTypes.number.isRequired,
  selected: PropTypes.bool.isRequired,
  onSelect: PropTypes.func.isRequired
};

const DEFAULT_COPY = {
  title: '双向沟通支持',
  subtitle: '支持患者表达与照护者文字转图片沟通。',
  collapse: '收起',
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
  speechUnavailable: '当前语音引擎无法完成播报，候选句仍可继续使用。',
  replayAll: '全部重播',
  savePhrase: '收藏此句',
  shareExpression: '分享此句',
  shareReceiverImage: '分享图片序列',
  savedPhrasesTitle: '常用短句',
  savedPhrasesHint: '收藏独立保存，不随最近历史清除',
  reuse: '重用',
  noSavedPhrases: '还没有收藏的短句。',
  receiveSectionTitle: '文字转图片',
  receiveHint: '自动匹配当前图板中的图片',
  listening: '聆听中...',
  receivePlaceholder: '例如：想喝水、想要苹果、头疼',
  generateSequence: '生成图片序列',
  matching: '匹配中...',
  stopRecording: '停止录音',
  voiceInput: '语音输入',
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
  receiverDialogSubtitle: '照护者输入或说出文字，确认分词后转换为图片序列。',
  returnToBoard: '返回图板',
  previewLabel: '预览图片',
  emptyPreview: '无',
  missingLabel: '缺词提示',
  sendToOutput: '发送到输出栏',
  fullscreen: '全屏展示',
  recentHistoryTitle: '最近历史',
  historyHint: '表达与接收都会记录',
  noHistory: '还没有本地历史。',
  replaceSymbol: '替换图片',
  searchPlaceholder: '搜索标签或同义词',
  close: '关闭',
  fullscreenTitle: '接收端全屏展示',
  replaceAction: '换图',
  sourceBoard: '来源板',
  moveLeft: '左移',
  moveRight: '右移',
  remove: '删除',
  unmatched: '未匹配',
  expressHistoryLabel: '表达',
  receiveHistoryLabel: '接收'
};

const COMMUNICATION_FONT_TO_CBOARD = {
  normal: DISPLAY_SIZE_STANDARD,
  large: DISPLAY_SIZE_LARGE,
  'extra-large': DISPLAY_SIZE_EXTRALARGE
};
const CBOARD_FONT_TO_COMMUNICATION = {
  [DISPLAY_SIZE_STANDARD]: 'normal',
  [DISPLAY_SIZE_LARGE]: 'large',
  [DISPLAY_SIZE_EXTRALARGE]: 'extra-large'
};
const COMMUNICATION_GRID_TO_CBOARD = {
  2: DISPLAY_SIZE_EXTRALARGE,
  3: DISPLAY_SIZE_LARGE,
  4: DISPLAY_SIZE_STANDARD
};
const CBOARD_GRID_TO_COMMUNICATION = {
  [DISPLAY_SIZE_STANDARD]: 4,
  [DISPLAY_SIZE_LARGE]: 3,
  [DISPLAY_SIZE_EXTRALARGE]: 2
};

// Keep writes ordered across remounts of the same account. Only the latest
// pending snapshot needs to follow an in-flight update.
const settingsWriteQueues = new Map();
function queueCommunicationSettings(accountId, isCurrent, payload) {
  return new Promise(resolve => {
    let queue = settingsWriteQueues.get(accountId);
    const snapshot = { isCurrent, payload, resolve };
    if (queue) {
      queue.pending?.resolve();
      queue.pending = snapshot;
      return;
    }
    queue = { pending: snapshot };
    settingsWriteQueues.set(accountId, queue);
    async function flush() {
      while (queue.pending) {
        const next = queue.pending;
        queue.pending = null;
        try {
          if (next.isCurrent()) {
            await API.updateSettings(
              createCommunicationSupportSettingsPatch(next.payload)
            );
          }
        } catch (_) {
          // The local snapshot remains available for a later sync.
        } finally {
          next.resolve();
        }
      }
      settingsWriteQueues.delete(accountId);
    }
    void flush();
  });
}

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

function mergeCboardPreferences(
  localPreferences,
  speechRate,
  displayFontSize,
  displayUiSize
) {
  return {
    ...localPreferences,
    speechRate: Number.isFinite(Number(speechRate))
      ? Number(speechRate)
      : localPreferences.speechRate,
    fontSize:
      CBOARD_FONT_TO_COMMUNICATION[displayFontSize] ||
      localPreferences.fontSize,
    gridColumns:
      CBOARD_GRID_TO_COMMUNICATION[displayUiSize] ||
      localPreferences.gridColumns
  };
}

export default function CommunicationSupportPanel(props) {
  const scopeKey = getCommunicationStorageScopeKey();
  return (
    <CommunicationSupportStorageBoundary
      key={`${scopeKey}:${props.accountId || ''}`}
      {...props}
      scopeKey={scopeKey}
    />
  );
}

function CommunicationSupportStorageBoundary(props) {
  const readError = () => {
    try {
      loadReceiverRecords();
      loadReceiverCorrections();
      return '';
    } catch (_) {
      return '本机接收草稿暂时无法读取，原数据已保留；不会用旧内容覆盖。';
    }
  };
  const [error, setError] = useState(readError);
  if (error)
    return (
      <div role="alert">
        {error}
        <Button onClick={() => setError(readError())}>重试读取草稿</Button>
      </div>
    );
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
  onPictogramUsed,
  onCreateCommunicationBoard,
  onUpdateCommunicationBoard,
  getGalleryTileUndo,
  onChangeSpeechRate,
  onChangeDisplaySettings,
  copyOverrides,
  initialMode,
  initiallyExpanded,
  autoExpandOnOutput,
  outputBarVisible = false,
  onContinueAddingPictures,
  careMode = false,
  careSharedPhrases = [],
  onCareFavoritesChanged,
  onCarePersonalImagesChanged,
  careDataVersion,
  scopeKey
}) {
  const copy = { ...DEFAULT_COPY, ...(copyOverrides || {}) };
  const panelMounted = useRef(false);
  const activeAccountId = useRef(null);
  useLayoutEffect(
    () => {
      panelMounted.current = true;
      activeAccountId.current = accountId;
      return () => {
        panelMounted.current = false;
        activeAccountId.current = null;
      };
    },
    [accountId]
  );

  const captureCloudScope = useCallback(
    () => {
      const expectedScope = getCommunicationStorageScopeKey();
      const expectedAccountId = accountId;
      return () =>
        panelMounted.current &&
        expectedAccountId === activeAccountId.current &&
        expectedScope === scopeKey &&
        expectedScope === getCommunicationStorageScopeKey();
    },
    [accountId, scopeKey]
  );
  const [expressionDraftEpoch, setExpressionDraftEpoch] = useState(0);
  const expressionDraftService = useMemo(
    () => {
      if (typeof createLocalExpressionDraft !== 'function') return null;
      try {
        return createLocalExpressionDraft();
      } catch (error) {
        const unavailable = () => {
          throw error;
        };
        return {
          load: unavailable,
          save: unavailable,
          discard: unavailable,
          confirm: unavailable,
          getCurrent: () => null
        };
      }
    },
    // Scope switches and explicit privacy cleanup must discard in-memory heads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scopeKey, expressionDraftEpoch]
  );
  const textAi = getCareTextAiAvailability({ isLogged, accountId, careMode });
  const getExpressionAiContextKey = () => {
    let selection = null,
      funding = null;
    try {
      if (careMode && accountId) {
        selection = JSON.parse(
          window.localStorage.getItem(`care-selection-v1:${accountId}`) ||
            'null'
        );
        if (selection?.id)
          funding = window.localStorage.getItem(
            `care-funding-v1:${accountId}:${selection.id}`
          );
      }
      return JSON.stringify([
        getCommunicationStorageScopeKey(),
        accountId,
        isLogged,
        selection,
        funding
      ]);
    } catch (_) {
      return 'unavailable';
    }
  };
  const cboardSpeechRate = speechSettings && speechSettings.rate;
  const cboardFontSize = displaySettings && displaySettings.fontSize;
  const cboardUiSize = displaySettings && displaySettings.uiSize;
  const [isExpanded, setIsExpanded] = useState(
    () =>
      (initiallyExpanded && initialMode === 'express') ||
      (autoExpandOnOutput && output.length > 0 && initialMode !== 'receive')
  );
  const [expressionReviewHost, setExpressionReviewHost] = useState(null);
  const [showReceiver, setShowReceiver] = useState(
    () => initiallyExpanded && initialMode === 'receive'
  );
  const [showCaregiverTools, setShowCaregiverTools] = useState(false);
  const [savedPhrases, setSavedPhrases] = useState([]);
  const [historyItems, setHistoryItems] = useState([]);
  const [missingTokenRecords, setMissingTokenRecords] = useState([]);
  const [receiverCorrections, setReceiverCorrections] = useState(
    loadReceiverCorrections
  );
  const [personalImageRuntime] = useState(loadPersonalImageRuntime);
  const [personalImageError, setPersonalImageError] = useState(
    personalImageRuntime.error || ''
  );
  const [personalImagePreferences, setPersonalImagePreferences] = useState(
    personalImageRuntime.preferences
  );
  const [conversationSession, setConversationSession] = useState(null);
  const [clarification, setClarification] = useState(null);
  const clarificationContext = JSON.stringify([
    scopeKey,
    conversationSession?.id,
    expressionDraftEpoch
  ]);
  const waterAttempt = useRef(null);
  const pendingBoardClarification = useRef(null);
  const waterConfirming = useRef(false);
  const waterConfirmationAttempt = useRef(null);
  const waterScope = useRef(null);
  const waterScopeKey = JSON.stringify([
    clarificationContext,
    buildExpressionOutputSignature(output),
    output.map(item => [item?.image, item?.personId]),
    getExpressionAiContextKey()
  ]);
  waterScope.current = waterScopeKey;
  useEffect(
    () => {
      if (pendingBoardClarification.current?.scope !== waterScopeKey)
        pendingBoardClarification.current = null;
    },
    [waterScopeKey]
  );
  const [waterFollowup, setWaterFollowup] = useState(null);
  const activeWater =
    waterFollowup?.scope === waterScopeKey ? waterFollowup : null;
  const clarificationOpen = Boolean(
    isExpanded &&
      !showReceiver &&
      clarification?.context === clarificationContext
  );
  const [sessionNotice, setSessionNotice] = useState('');
  const [confirmingNewConversation, setConfirmingNewConversation] = useState(
    false
  );
  const [showEmergency, setShowEmergency] = useState(false);
  const [showManagement, setShowManagement] = useState(false);
  const [showPreparation, setShowPreparation] = useState(false);
  const [preparationRequest, setPreparationRequest] = useState(null);
  const [preparedSelection, setPreparedSelection] = useState(null);
  const [showAccessibility, setShowAccessibility] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const listenNumbers = useListenNumbers();
  const [preferences, setPreferences] = useState(() =>
    mergeCboardPreferences(
      loadCommunicationPreferences(),
      cboardSpeechRate,
      cboardFontSize,
      cboardUiSize
    )
  );
  const personalizedBoards = useMemo(
    () =>
      applyPersonalImagePreferencesToBoards(
        boards,
        personalImagePreferences,
        personalImageRuntime.identity
      ),
    [boards, personalImagePreferences, personalImageRuntime.identity]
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
  const correctionMemory = buildWorkspaceCorrectionMemory(receiverCorrections, {
    workspaceId: personalImageRuntime.identity.workspaceId
  });

  const speech = useCommunicationSpeechRecognition('zh-CN', {
    accountId: isLogged && !demoMode ? accountId : ''
  });
  const cancelSpeechListening = speech.cancelListening || speech.stopListening;
  const speechWorkspaceOpen =
    showReceiver || clarificationOpen || showPreparation;

  useEffect(() => (speechWorkspaceOpen ? cancelSpeechListening : undefined), [
    speechWorkspaceOpen,
    cancelSpeechListening
  ]);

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

  useEffect(
    () => {
      if (typeof document === 'undefined' || !document.body) return undefined;
      const contrastClass = 'CommunicationSupportHighContrast';
      const gridClass = `CommunicationSupportGrid--${preferences.gridColumns}`;
      document.body.classList.toggle(contrastClass, preferences.highContrast);
      document.body.classList.add(gridClass);

      return () => {
        document.body.classList.remove(contrastClass);
        document.body.classList.remove(gridClass);
      };
    },
    [preferences.gridColumns, preferences.highContrast]
  );

  useEffect(
    () => {
      if ((isExpanded || showReceiver) && !preferences.onboardingComplete) {
        setShowOnboarding(true);
      }
    },
    [isExpanded, preferences.onboardingComplete, showReceiver]
  );
  const latestSavedRef = useRef([]);
  const [savedPhraseRequest, setSavedPhraseRequest] = useState(null);
  const latestHistoryRef = useRef([]);
  const autoSearchAttempts = useRef(new Map());
  const searchEpoch = useRef(0);
  useEffect(
    () => {
      syncSavedPhraseUndoPanelScope(scopeKey);
      autoSearchAttempts.current.clear();
      searchEpoch.current += 1;
      setMissingTokenRecords(loadMissingTokens());
      return () => {
        searchEpoch.current += 1;
      };
    },
    [scopeKey]
  );

  const [storageUnavailable, setStorageUnavailable] = useState(false);
  useEffect(() => {
    const reportStorageUnavailable = () => setStorageUnavailable(true);
    try {
      setHistoryItems(loadCommunicationHistory());
      setSavedPhrases(loadCommunicationSavedPhrases(reportStorageUnavailable));
      setMissingTokenRecords(loadMissingTokens());
      setConversationSession(
        getActiveConversationSession(reportStorageUnavailable)
      );
    } catch (_) {
      reportStorageUnavailable();
    }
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
      if (!initiallyExpanded) return;
      setIsExpanded(initialMode === 'express');
      setShowReceiver(initialMode === 'receive');
    },
    [initialMode, initiallyExpanded]
  );

  useEffect(
    () => {
      let cancelled = false;

      async function loadRemoteSettings() {
        if (!isLogged || !accountId || careMode) return;
        const scopeIsCurrent = captureCloudScope();
        const isCurrent = () => !cancelled && scopeIsCurrent();
        if (!isCurrent()) return;

        try {
          const settings = await API.getSettings();
          if (!isCurrent()) return;

          const mergedSettings = mergeCommunicationSettings(
            {
              savedPhrases: loadCommunicationSavedPhrases(),
              history: loadCommunicationHistory()
            },
            getCommunicationSupportSettings(settings)
          );

          if (!isCurrent()) return;
          overwriteCommunicationSettings(mergedSettings);
          setSavedPhrases(mergedSettings.savedPhrases);
          setHistoryItems(mergedSettings.history);
          const cloudSettings = buildCommunicationCloudSettingsPayload(
            mergedSettings.savedPhrases,
            mergedSettings.history
          );
          if (!isCurrent()) return;
          await queueCommunicationSettings(accountId, isCurrent, cloudSettings);
        } catch (error) {
          // Local fallback is already loaded above.
        }

        try {
          if (!isCurrent()) return;
          const receiverData = await loadMergedReceiverCloudData();
          if (!isCurrent()) return;
          overwriteReceiverRecords(receiverData.receiverRecords);
          if (!isCurrent()) return;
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
    [isLogged, careMode, accountId, scopeKey, captureCloudScope]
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
    const isCurrent = captureCloudScope();
    if (!isCurrent()) return;
    if (careMode) {
      if (onCareFavoritesChanged)
        await onCareFavoritesChanged(nextSavedPhrases);
      return;
    }
    const payload = buildCommunicationCloudSettingsPayload(
      nextSavedPhrases,
      nextHistory
    );

    if (!isLogged || !accountId || !isCurrent()) return;

    await queueCommunicationSettings(accountId, isCurrent, payload);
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
    if (result.changed)
      overwriteCommunicationSavedPhrases(result.items, {
        expectedPhrases: current
      });
    refreshSavedPhrases();
    return result.item;
  }

  function handleAppendExpressionHistory(entry) {
    const original =
      entry?.id &&
      loadCommunicationHistory().find(
        item =>
          item.id === entry.id &&
          item.direction === 'express' &&
          item.recordStatus === 'confirmed'
      );
    const persisted = appendCommunicationHistory(
      original
        ? {
            ...original,
            candidates: entry.candidates,
            candidateSentences: entry.candidateSentences
          }
        : entry
    );
    if (entry && entry.id) {
      removeExpressionCandidateFeedbackDraft(entry.id);
    }
    refreshHistory();
    return persisted;
  }

  function handleSaveExpressionCandidateFeedbackDraft(entry) {
    return saveExpressionCandidateFeedbackDraft(entry);
  }

  function handleDiscardExpressionCandidateFeedbackDraft(id) {
    return removeExpressionCandidateFeedbackDraft(id);
  }

  function handleAppendReceiveHistory(entry) {
    appendCommunicationHistory(entry);
    refreshHistory();
  }

  function openClarification() {
    if (!output.length || !conversationSession?.id) return;
    onCancelSpeech();
    waterAttempt.current = null;
    waterConfirmationAttempt.current = null;
    setWaterFollowup(null);
    setClarification({
      context: clarificationContext,
      original: output.slice(),
      replies: []
    });
  }

  function closeClarification() {
    cancelSpeechListening();
    setClarification(null);
    waterAttempt.current = null;
    waterConfirmationAttempt.current = null;
    setWaterFollowup(null);
  }

  async function recommendWaterFollowup(original, rejected = [], asked = []) {
    const request = buildWaterClarificationRequest(original, rejected, asked);
    const attempt = {};
    waterAttempt.current = attempt;
    const scope = waterScopeKey;
    const account = getExpressionAiContextKey();
    const isCurrent = () =>
      panelMounted.current &&
      waterAttempt.current === attempt &&
      waterScope.current === scope &&
      scopeKey === getCommunicationStorageScopeKey() &&
      account === getExpressionAiContextKey();
    const state = {
      scope,
      original,
      rejected,
      asked,
      recommendation: null,
      selected: null,
      notice: ''
    };
    setWaterFollowup({
      ...state,
      notice: request ? '正在查找可看图选择的回问。' : '请继续用下方图卡回问。'
    });
    if (!request) return;
    try {
      const response = await API.generateCommunicationSentences(request, {
        isCurrent,
        timeout: 12000
      });
      if (!isCurrent()) return;
      const recommendation = readWaterClarification(response, request, asked);
      setWaterFollowup({
        ...state,
        recommendation,
        notice: recommendation ? '' : '请继续用下方图卡回问。'
      });
    } catch (_) {
      if (isCurrent())
        setWaterFollowup({
          ...state,
          notice: '在线回问暂不可用，请继续用下方图卡回问。'
        });
    }
  }

  function continueAfterCandidateRejection(rejectedSentences) {
    if (!rejectedSentences) {
      pendingBoardClarification.current = null;
      return;
    }
    const rejected = waterClarificationDenials(rejectedSentences);
    if (
      process.env.REACT_APP_CARE_ONLINE_CLARIFICATION !== 'true' ||
      demoMode ||
      !textAi.available ||
      !expressionDraftService ||
      !conversationSession?.id ||
      !buildWaterClarificationRequest(output, rejected)
    )
      return;
    if (onContinueAddingPictures && !clarificationOpen) {
      pendingBoardClarification.current = { scope: waterScopeKey, rejected };
      return;
    }
    openClarification();
    recommendWaterFollowup(output.slice(), rejected);
  }

  function openRequestedClarification() {
    const pending = pendingBoardClarification.current;
    pendingBoardClarification.current = null;
    openClarification();
    if (pending?.scope === waterScopeKey)
      recommendWaterFollowup(output.slice(), pending.rejected);
  }

  function respondToWaterFollowup(rejected) {
    if (!activeWater?.recommendation || (rejected && !activeWater.selected))
      return;
    if (!rejected) {
      setWaterFollowup({
        ...activeWater,
        recommendation: null,
        selected: null,
        notice: '请继续用下方图卡回问。'
      });
      return;
    }
    recommendWaterFollowup(
      activeWater.original,
      [...activeWater.rejected, activeWater.selected.meaning],
      [...activeWater.asked, activeWater.recommendation.signature]
    );
  }

  function confirmWaterFollowup() {
    const choice = activeWater?.selected;
    if (
      !clarificationOpen ||
      !choice ||
      waterConfirming.current ||
      !expressionDraftService ||
      !conversationSession?.id ||
      scopeKey !== getCommunicationStorageScopeKey()
    )
      return;
    waterConfirming.current = true;
    try {
      const pipeline = {
        ...buildPartnerExpressionLoopState(choice.output),
        candidateSentences: [choice.sentence],
        selectedIndex: 0,
        needsPartnerChoice: true,
        partnerSelected: true,
        candidateProvider: 'partner'
      };
      const entry = buildExpressionHistoryEntry(pipeline);
      const repairSource = expressionDraftService.getCurrent()?.snapshot
        .repairSource;
      const previous = waterConfirmationAttempt.current;
      expressionDraftService.save(
        {
          pipeline,
          rejected: false,
          candidateFeedbackEntries: [],
          repairSource
        },
        {
          startNew:
            previous?.recommendation !== activeWater.recommendation ||
            previous?.choice !== choice
        }
      );
      waterConfirmationAttempt.current = {
        recommendation: activeWater.recommendation,
        choice
      };
      const saved = expressionDraftService.confirm({
        ...entry,
        sessionId: conversationSession.id,
        recordStatus: 'confirmed'
      });
      if (!saved?.id) throw new Error('回问结果未能确认');
      const originalSignature = buildPartnerExpressionLoopState(
        activeWater.original
      ).outputSignature;
      loadExpressionCandidateFeedbackDrafts()
        .filter(
          item =>
            item.sessionId === conversationSession.id &&
            item.outputSignature === originalSignature
        )
        .forEach(item => removeExpressionCandidateFeedbackDraft(item.id));
      onApplyOutput(choice.output);
      closeClarification();
      setExpressionDraftEpoch(value => value + 1);
      refreshHistory();
    } catch (_) {
      setWaterFollowup(current =>
        current?.scope === waterScopeKey
          ? { ...current, notice: '回问结果未能确认，请重试。' }
          : current
      );
    } finally {
      waterConfirming.current = false;
    }
  }

  function showClarificationReply(entry) {
    if (!clarificationOpen || scopeKey !== getCommunicationStorageScopeKey())
      throw new Error('会话已切换');
    const same = clarification.replies.find(
      reply =>
        reply.inputText === entry.inputText &&
        JSON.stringify(reply.pictogramSequence) ===
          JSON.stringify(entry.pictogramSequence)
    );
    if (same) return;
    const saved = appendCommunicationHistory({
      ...entry,
      sessionId: conversationSession.id,
      recordStatus: 'confirmed'
    });
    if (!loadCommunicationHistory().some(item => item.id === saved?.id))
      throw new Error('未能读回这句回问');
    setClarification(current =>
      current?.context === clarificationContext
        ? { ...current, replies: [...current.replies, saved].slice(-2) }
        : current
    );
    refreshHistory();
  }

  function recordClarificationChoice(reply, responseId) {
    if (
      !clarificationOpen ||
      scopeKey !== getCommunicationStorageScopeKey() ||
      reply.id !== clarification.replies[clarification.replies.length - 1]?.id
    )
      return false;
    const history = loadCommunicationHistory();
    const target = history.find(
      record =>
        record.id === reply.id &&
        record.sessionId === conversationSession?.id &&
        record.inputText === reply.inputText
    );
    if (
      !target ||
      !isReceiverChoiceResponse(
        target.inputText,
        target.output,
        responseId,
        target.originalInputText
      )
    )
      return false;
    try {
      if (target.receiverChoiceId !== responseId) {
        overwriteCommunicationHistory(
          history.map(record =>
            record.id === target.id
              ? { ...record, receiverChoiceId: responseId }
              : record
          )
        );
      }
      const saved = loadCommunicationHistory().find(
        record =>
          record.id === target.id && record.receiverChoiceId === responseId
      );
      if (!saved) return false;
      setClarification(current =>
        current?.context === clarificationContext
          ? {
              ...current,
              replies: current.replies.map(record =>
                record.id === saved.id ? saved : record
              )
            }
          : current
      );
      refreshHistory();
      return true;
    } catch (_) {
      return false;
    }
  }

  function handleCreateReceiverDraft(entry, options) {
    if (options?.fromHistory && scopeKey !== getCommunicationStorageScopeKey())
      return null;
    return options
      ? createReceiverDraft(entry, options)
      : createReceiverDraft(entry);
  }

  function handleUpdateReceiverDraft(draft, entry) {
    return updateReceiverDraft(draft, entry);
  }

  function syncReceiverCloudData() {
    if (!isLogged || !accountId || careMode) return;
    const isCurrent = captureCloudScope();
    if (!isCurrent()) return;
    loadMergedReceiverCloudData()
      .then(receiverData => {
        if (!isCurrent()) return;
        overwriteReceiverRecords(receiverData.receiverRecords);
        if (!isCurrent()) return;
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

  function handleReceiverChoice(recordId, optionId) {
    const saved = recordReceiverChoice(recordId, optionId);
    if (saved) refreshHistory();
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
    const result = disableWorkspaceCorrectionMemoryToken(receiverCorrections, {
      workspaceId: personalImageRuntime.identity.workspaceId,
      token
    });
    if (!result.changed) return false;

    overwriteReceiverCorrections(result.items);
    setReceiverCorrections(loadReceiverCorrections());
    return true;
  }

  function handleMissingTokens(
    entry,
    automatic = true,
    isCurrent = () => true
  ) {
    const next = recordMissingTokens(entry);
    setMissingTokenRecords(next);
    if (automatic && preferences.onlinePictogramSearchEnabled && !demoMode) {
      const receiver = entry.scene === 'receiver';
      const source = receiver ? String(entry.rawText || '').trim() : '';
      if (
        receiver &&
        (!textAi.available ||
          process.env.REACT_APP_CARE_VISUAL_LOOKUP !== 'true' ||
          !source)
      )
        return next;
      const keyFor = record =>
        receiver ? JSON.stringify([record.id, source]) : record.id;
      const requested = new Set(
        (entry.tokens || []).map(normalizeMissingTokenText)
      );
      const pending = next
        .filter(record => {
          if (autoSearchAttempts.current.get(keyFor(record))?.isCurrent())
            return false;
          if (!receiver) return record.status === 'new';
          return (
            ['new', 'suggested'].includes(record.status) &&
            requested.has(record.normalizedToken) &&
            receiverVisualIntent(record.normalizedToken, source) &&
            !getMissingTokenSuggestions(record, source).length
          );
        })
        .slice(0, 12);
      if (pending.length) {
        const attempt = { isCurrent };
        pending.forEach(record =>
          autoSearchAttempts.current.set(keyFor(record), attempt)
        );
        handleSearchMissingTokensOnline(
          pending.map(record => record.id),
          next,
          source,
          isCurrent
        )
          .catch(() => {
            // Keep the missing slot and explicit search available for retry.
          })
          .finally(() => {
            pending.forEach(record => {
              const key = keyFor(record);
              if (autoSearchAttempts.current.get(key) === attempt)
                autoSearchAttempts.current.delete(key);
            });
          });
      }
    }
    return next;
  }

  function handleReviewMissingToken(recordId, review) {
    if (scopeKey !== getCommunicationStorageScopeKey()) return null;
    const updated = reviewMissingToken(recordId, review);
    if (!updated) {
      return null;
    }

    setMissingTokenRecords(loadMissingTokens());
    return updated;
  }

  async function handleSearchMissingTokensOnline(
    recordIds,
    records = missingTokenRecords,
    sourceText,
    isCurrent = () => true
  ) {
    const epoch = searchEpoch.current;
    const account = getExpressionAiContextKey();
    const requestIsCurrent = () =>
      isCurrent() &&
      epoch === searchEpoch.current &&
      scopeKey === getCommunicationStorageScopeKey() &&
      account === getExpressionAiContextKey();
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
    const results = await API.searchCommunicationPictograms(
      selectedRecords.map(record => record.normalizedToken)
    );
    if (!requestIsCurrent()) return { foundCount: 0, candidateCount: 0 };
    const suggestionsByToken = new Map();
    let foundCount = 0;
    let candidateCount = 0;

    results.forEach(result => {
      const pictogram = normalizeRuntimePictogram(result.pictogram);
      const normalizedToken = normalizeMissingTokenText(result.token);
      if (!normalizedToken || !pictogram) return;

      suggestionsByToken.set(
        normalizedToken,
        normalizeMissingTokenSuggestions(
          [...(suggestionsByToken.get(normalizedToken) || []), pictogram],
          null,
          normalizedToken
        )
      );
    });

    for (const record of selectedRecords) {
      if (!requestIsCurrent()) return { foundCount, candidateCount };
      const current = loadMissingTokens().find(item => item.id === record.id);
      if (
        !current ||
        current.status !== record.status ||
        current.updatedAt !== record.updatedAt
      )
        continue;
      let suggestions =
        suggestionsByToken.get(
          normalizeMissingTokenText(record.normalizedToken)
        ) || [];
      if (!suggestions.length) continue;
      // The source stays on-device; receiverVisualIntent returns only a fixed public meaning.
      const source = String(sourceText || '').trim();
      const visualIntent =
        process.env.REACT_APP_CARE_VISUAL_LOOKUP === 'true' &&
        textAi.available &&
        !demoMode &&
        source &&
        receiverVisualIntent(record.normalizedToken, source);
      let contextualVisualReview = current.contextualVisualReview;
      if (!visualIntent && contextualVisualReview) continue;
      if (visualIntent) {
        let reviews;
        try {
          reviews = await API.reviewCommunicationPictograms(
            suggestions,
            visualIntent,
            requestIsCurrent
          );
        } catch (_) {
          continue;
        }
        if (!Array.isArray(reviews) || !reviews.length) continue;
        const verdictFor = picture =>
          reviews.find(
            review => review.id === picture.id && review.image === picture.image
          )?.verdict;
        suggestions = suggestions.filter(picture =>
          ['match', 'uncertain'].includes(verdictFor(picture))
        );
        const preferred = suggestions.find(
          picture => verdictFor(picture) === 'match'
        );
        if (preferred)
          suggestions = [
            preferred,
            ...suggestions.filter(picture => picture !== preferred)
          ];
        contextualVisualReview = {
          intent: visualIntent.intent,
          reviews,
          preferredId: preferred?.id
        };
      }
      const latest = loadMissingTokens().find(item => item.id === record.id);
      if (!requestIsCurrent()) return { foundCount, candidateCount };
      if (
        !latest ||
        latest.status !== current.status ||
        latest.updatedAt !== current.updatedAt
      )
        continue;

      const updated = reviewMissingToken(record.id, {
        status: suggestions.length ? 'suggested' : 'new',
        suggestedPictogramId: suggestions[0]?.id,
        suggestedPictogram: suggestions[0],
        suggestedPictograms: suggestions,
        contextualVisualReview,
        source: 'online'
      });
      if (updated) {
        const visibleCount = getMissingTokenSuggestions(updated, source).length;
        foundCount += Number(visibleCount > 0);
        candidateCount += visibleCount;
      }
    }
    setMissingTokenRecords(loadMissingTokens());
    return { foundCount, candidateCount };
  }

  async function searchMissingExpressionPicture(term) {
    const normalized = normalizeMissingTokenText(term);
    const catalog = buildCommunicationTileCatalog(communicationBoards, intl);
    if (!filterPublicPictureTokens([normalized], catalog).length) return [];
    const records = handleMissingTokens(
      { tokens: [normalized], scene: 'expression' },
      false
    );
    const record = records.find(item => item.normalizedToken === normalized);
    if (!record) return [];
    if (!getMissingTokenSuggestions(record).length)
      await handleSearchMissingTokensOnline([record.id], records);
    if (scopeKey !== getCommunicationStorageScopeKey()) return [];
    return getMissingTokenSuggestions(
      loadMissingTokens().find(item => item.id === record.id)
    )
      .map(picture => buildRuntimeCommunicationCatalogItem(picture)?.tile)
      .filter(Boolean);
  }

  function handleNewConversation() {
    const nextSession = resetConversationSession();
    cancelSpeechListening();
    onCancelSpeech();
    setConversationSession(nextSession);
    setConfirmingNewConversation(false);
    setSessionNotice(copy.newConversationStarted);
    onApplyOutput([]);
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
    overwriteCommunicationSavedPhrases(nextSavedPhrases, {
      expectedPhrases: savedPhrases
    });
    const normalizedSavedPhrases = loadCommunicationSavedPhrases();
    setSavedPhrases(normalizedSavedPhrases);
    persistCommunicationSupportSettings(
      normalizedSavedPhrases,
      latestHistoryRef.current
    );
  }

  function handleCommittedSavedPhrases({
    scopeKey: committedScope,
    guard
  } = {}) {
    const epoch = searchEpoch.current;
    const current = () =>
      panelMounted.current &&
      committedScope === scopeKey &&
      scopeKey === getCommunicationStorageScopeKey() &&
      epoch === searchEpoch.current &&
      (!guard || guard());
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
    overwriteCommunicationSavedPhrases(items, {
      expectedPhrases: savedPhrases
    });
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
        overwriteCommunicationSavedPhrases(result.items, {
          expectedPhrases: savedPhrases
        });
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
      if (careMode && onCarePersonalImagesChanged)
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
      if (careMode && onCarePersonalImagesChanged)
        onCarePersonalImagesChanged(loadPersonalImagePreferences());
      return true;
    } catch (error) {
      return false;
    }
  }

  function createGallerySaveGuard(options) {
    const scope = getCommunicationStorageScopeKey();
    const epoch = currentImageOperationEpoch();
    return () =>
      scope === getCommunicationStorageScopeKey() &&
      epoch === currentImageOperationEpoch() &&
      (!options.guard || options.guard());
  }

  async function handleCreatePersonalBoard(name, options = {}) {
    const guard = createGallerySaveGuard(options);
    try {
      if (!guard()) return false;
      const id =
        options.id ||
        `${PERSONAL_COMMUNICATION_BOARD_ID_PREFIX}${shortid.generate()}`;
      const result = createPersonalCommunicationBoard(
        boards
          .filter(board => board.id !== id)
          .map(board => createBoardDTO(board)),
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
      const sourceBoard =
        options.expectedBoard || boards.find(board => board.id === boardDto.id);
      if (!sourceBoard) return false;
      const saved = await onUpdateCommunicationBoard(
        boardDTOToCboardBoard(boardDto, sourceBoard),
        {
          expectedBoard: sourceBoard,
          guard,
          ...(options.galleryDeleteTileId
            ? { galleryDeleteTileId: options.galleryDeleteTileId }
            : {})
        }
      );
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
        `完整本机备份已导出：${stats.pictogramCount} 张图片，` +
        `${stats.expressionCount} 条沟通记录。`
    };
  }

  function handleClearPrivatePictograms() {
    const plan = clearPrivatePictograms();
    onCancelSpeech();
    onApplyOutput([]);
    setExpressionDraftEpoch(current => current + 1);
    refreshPersonalImages();
    setMissingTokenRecords(loadMissingTokens());
    return {
      ok: true,
      message:
        `已清除 ${plan.removedPreferenceCount} 项个人换图和 ` +
        `${plan.removedRuntimePictogramCount} 项本机补图；` +
        '公开图库、历史和云端数据均已保留。'
    };
  }

  function handleClearAllLocalData() {
    return browserLocalDeviceDataPort.clearAllLocalData();
  }

  async function handlePreferencesChange(nextPreferences) {
    const isCurrent = captureCloudScope();
    if (!isCurrent()) return;
    const savedPreferences = saveCommunicationPreferences(nextPreferences);
    const nextDisplaySettings = {
      ...displaySettings,
      fontSize: COMMUNICATION_FONT_TO_CBOARD[savedPreferences.fontSize],
      uiSize: COMMUNICATION_GRID_TO_CBOARD[savedPreferences.gridColumns]
    };
    const speechChanged =
      Number(speechSettings.rate) !== savedPreferences.speechRate;
    const displayChanged =
      displaySettings.fontSize !== nextDisplaySettings.fontSize ||
      displaySettings.uiSize !== nextDisplaySettings.uiSize;

    setPreferences(savedPreferences);
    if (speechChanged) onChangeSpeechRate(savedPreferences.speechRate);
    if (displayChanged) onChangeDisplaySettings(nextDisplaySettings);

    if (
      isLogged &&
      accountId &&
      !careMode &&
      (speechChanged || displayChanged) &&
      isCurrent()
    ) {
      try {
        await API.updateSettings({
          display: nextDisplaySettings,
          speech: {
            ...speechSettings,
            rate: savedPreferences.speechRate
          }
        });
      } catch (error) {
        // Redux and local preferences remain available offline.
      }
    }
  }

  function handleCompleteOnboarding() {
    setShowOnboarding(false);
    handlePreferencesChange({
      ...preferences,
      onboardingComplete: true
    });
  }

  function handleReplayOnboarding() {
    setShowAccessibility(false);
    setShowOnboarding(true);
  }

  function getConversationContext() {
    try {
      return loadConversationContext({ maxTurns: 6 });
    } catch (error) {
      return { turns: [] };
    }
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

  function openReceiverDialog() {
    if (clarificationOpen) closeClarification();
    setIsExpanded(false);
    setShowReceiver(true);
  }

  return (
    <section
      className={`CommunicationSupportPanel CommunicationSupportPanel--grid-${
        preferences.gridColumns
      }`}
    >
      {onContinueAddingPictures && (
        <div
          className="CommunicationSupportPanel__expressionReviewHost"
          ref={setExpressionReviewHost}
        />
      )}
      <div className="CommunicationSupportPanel__header">
        <div>
          <h3 className="CommunicationSupportPanel__title">{copy.title}</h3>
          {(!isExpanded || !output.length) && (
            <p className="CommunicationSupportPanel__subtitle">
              {copy.subtitle}
            </p>
          )}
        </div>
        <div className="CommunicationSupportPanel__primaryActions">
          <PatientActionButton
            action={PATIENT_ACTION_IDS.express}
            color="primary"
            variant={isExpanded ? 'contained' : 'outlined'}
            onClick={toggleExpressionPanel}
            aria-expanded={isExpanded}
            aria-controls="communication-expression-panel"
            label={isExpanded ? copy.collapse : copy.expressTab}
            ariaLabel={isExpanded ? copy.collapseExpress : copy.expressTab}
          />
          <PatientActionButton
            action={PATIENT_ACTION_IDS.receive}
            color="primary"
            variant="outlined"
            onClick={openReceiverDialog}
            label={copy.receiveTab}
            ariaLabel={copy.receiverDialogTitle}
          />
          <ListenNumbersEntryButton scopeKey={scopeKey} output={output} />
          <PatientActionButton
            action={PATIENT_ACTION_IDS.emergency}
            color="secondary"
            variant="contained"
            onClick={() => setShowEmergency(true)}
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
      </div>

      <div
        id="communication-caregiver-tools"
        className="CommunicationSupportPanel__caregiverTools"
        hidden={!showCaregiverTools}
      >
        <CommunicationNetworkStatusNotice />
        <span className="CommunicationSupportPanel__caregiverToolsLabel">
          照护者设置
        </span>
        <Button
          color="primary"
          size="small"
          variant="outlined"
          onClick={() => setShowAccessibility(true)}
        >
          {copy.accessibility}
        </Button>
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

      {storageUnavailable && (
        <div
          role="status"
          className="CommunicationSupportPanel__environmentNotice"
        >
          本机存储空间不足或暂不可写，原有数据已保留，请先导出或清理后再保存
        </div>
      )}
      <div id="communication-expression-panel" hidden={!isExpanded}>
        <div className="CommunicationSupportPanel__toolbar">
          <strong>{copy.expressTab}</strong>
          {clarificationOpen ? (
            <Button onClick={closeClarification}>返回普通表达</Button>
          ) : (
            output.length > 0 && (
              <Button
                color="primary"
                onClick={openRequestedClarification}
                disabled={!conversationSession?.id}
              >
                一起澄清
              </Button>
            )
          )}
        </div>
        {isExpanded && sessionNotice && (
          <p className="CommunicationSupportPanel__sessionNotice">
            {sessionNotice}
          </p>
        )}

        {clarificationOpen && (
          <ClarificationPictures
            items={clarification.original}
            label="患者最初选择的图卡"
          />
        )}
        <div
          className={
            clarificationOpen
              ? 'CommunicationSupportPanel__clarification'
              : undefined
          }
        >
          <div
            role={clarificationOpen ? 'region' : undefined}
            aria-label={clarificationOpen ? '患者补充图卡' : undefined}
          >
            {(careMode || clarificationOpen) && isExpanded && (
              <CareExpressionBoard
                preferences={preferences}
                pictogramOrdering={pictogramOrdering}
                onPictogramUsed={onPictogramUsed}
                boards={expressionBoardDtos}
                activeBoardId={activeBoardId}
                output={output}
                onApplyOutput={onApplyOutput}
                onJumpBoard={onJumpBoard}
              />
            )}
            <ExpressionLoopPanel
              activeBoardName={resolveBoardName(
                boards.find(board => board.id === activeBoardId) || {},
                intl
              )}
              savedPhraseRequest={
                savedPhraseRequest && savedPhraseRequest.scopeKey === scopeKey
                  ? savedPhraseRequest
                  : null
              }
              onSavedPhraseRequestHandled={requestId =>
                setSavedPhraseRequest(current =>
                  current && current.requestId === requestId ? null : current
                )
              }
              key={`express-${scopeKey}-${expressionDraftEpoch}`}
              scopeKey={scopeKey}
              output={output}
              expressionDraftService={expressionDraftService}
              outputBarVisible={outputBarVisible && !clarificationOpen}
              expressionReviewHost={
                clarificationOpen ? null : expressionReviewHost
              }
              onContinueAddingPictures={
                clarificationOpen ? undefined : onContinueAddingPictures
              }
              allowLegacyOutput={false}
              active={
                isExpanded &&
                !showReceiver &&
                !showManagement &&
                !showPreparation
              }
              onDraftConfirmed={refreshHistory}
              onRejectClarification={continueAfterCandidateRejection}
              originalCardsFirst={Boolean(autoExpandOnOutput || careMode || onContinueAddingPictures)}
              partnerClarification={Boolean(expressionDraftService)}
              latestConfirmedExpression={historyItems.find(
                item =>
                  item.direction === 'express' &&
                  item.recordStatus === 'confirmed' &&
                  item.sessionId === conversationSession?.id
              )}
              renderPictureSearch={
                expressionDraftService
                  ? (onAdd, onPreparingChange) => (
                      <ExpressionPictureSearch
                        boards={communicationBoards}
                        intl={intl}
                        output={output}
                        onAdd={onAdd}
                        onPreparingChange={onPreparingChange}
                        onOnlineSearch={
                          preferences.onlinePictogramSearchEnabled && !demoMode
                            ? searchMissingExpressionPicture
                            : undefined
                        }
                      />
                    )
                  : null
              }
              boards={expressionBoardDtos}
              activeBoardId={activeBoardId}
              pictogramOrdering={pictogramOrdering}
              savedPhrases={[...savedPhrases, ...careSharedPhrases]}
              conversationContext={getConversationContext()}
              aiAvailable={textAi.available}
              aiUnavailableReason={textAi.message}
              aiContextKey={getExpressionAiContextKey()}
              getAiContextKey={getExpressionAiContextKey}
              onGenerateAiSentences={request =>
                API.generateCommunicationSentences(request)
              }
              onApplyOutput={onApplyOutput}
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
                browserCommunicationSharePort.shareExpressionText(
                  sentence,
                  options
                )
              }
              candidateAutoplayDelaySeconds={
                clarificationOpen
                  ? 0
                  : preferences.candidateAutoplayDelaySeconds
              }
              candidateFeedbackSyncAvailable={isLogged}
              copyOverrides={copy}
            />
          </div>
          {clarificationOpen && (
            <section
              key={clarificationContext}
              aria-label="家属回问"
              className="CommunicationSupportPanel__clarificationPartner"
            >
              {activeWater?.notice && <p role="status">{activeWater.notice}</p>}
              {activeWater?.recommendation && (
                <section aria-label="审核图卡回问">
                  <p>{activeWater.recommendation.question}</p>
                  {activeWater.recommendation.options.map((option, index) => (
                    <WaterClarificationOption
                      key={`${activeWater.recommendation.signature}-${
                        option.meaning
                      }`}
                      option={option}
                      index={index}
                      selected={
                        activeWater.selected?.meaning === option.meaning
                      }
                      onSelect={() =>
                        setWaterFollowup(current => ({
                          ...current,
                          selected: option
                        }))
                      }
                    />
                  ))}
                  <Button
                    disabled={!activeWater.selected}
                    onClick={confirmWaterFollowup}
                    aria-label="确认所选图序"
                  >
                    ✓ 确认
                  </Button>
                  <Button
                    disabled={!activeWater.selected}
                    onClick={() => respondToWaterFollowup(true)}
                    aria-label="否认所选图序"
                  >
                    ✕ 不是
                  </Button>
                  <Button
                    onClick={() => respondToWaterFollowup(false)}
                    aria-label="看不懂图序"
                  >
                    ？ 看不懂
                  </Button>
                </section>
              )}
              {clarification.replies.map((reply, index) => (
                <ClarificationReply
                  key={reply.id}
                  reply={reply}
                  onRecordChoice={
                    index === clarification.replies.length - 1
                      ? responseId =>
                          recordClarificationChoice(reply, responseId)
                      : undefined
                  }
                />
              ))}
              <ReceiverLoopPanel
                boards={communicationBoards}
                intl={intl}
                onJumpBoard={onJumpBoard}
                onClarificationReply={showClarificationReply}
                missingTokenRecords={missingTokenRecords}
                correctionMemory={correctionMemory}
                speech={speech}
                onCancelSpeech={onCancelSpeech}
                dialectNormalizationAvailable={isLogged}
                onNormalizeDialectText={request =>
                  API.normalizeCommunicationDialectText(request)
                }
                copyOverrides={{
                  receiveSectionTitle: '家属回问',
                  receiveHint: '说一句或输入文字，核对图序后展示给患者。'
                }}
              />
            </section>
          )}
        </div>
      </div>
      <CommunicationReceiverDialog
        open={showReceiver}
        onClose={() => setShowReceiver(false)}
        title={copy.receiverDialogTitle}
        subtitle={copy.receiverDialogSubtitle}
        closeLabel={copy.returnToBoard}
      >
        {showReceiver && (
          <div>
            <CommunicationNetworkStatusNotice />
            <div className="CommunicationSupportPanel__receiverToolbar">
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
              boards={communicationBoards}
              intl={intl}
              onApplyOutput={onApplyOutput}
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
              onRecordChoice={handleReceiverChoice}
              onRecordCorrection={handleReceiverCorrection}
              onRecordMissingTokens={(entry, isCurrent) =>
                handleMissingTokens(
                  entry,
                  typeof isCurrent === 'function',
                  isCurrent
                )
              }
              onAppendHistory={handleAppendReceiveHistory}
              onReviewMissingToken={handleReviewMissingToken}
              onlineSearchAvailable
              onSearchMissingTokensOnline={handleSearchMissingTokensOnline}
              aiImageGenerationAvailable={isLogged}
              onGenerateMissingTokenPictogram={request =>
                API.generateCommunicationPictogram(request)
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
              aiAvailable={textAi.available}
              aiUnavailableReason={textAi.message}
              onAiResegment={request => API.resegmentCommunicationText(request)}
              dialectNormalizationAvailable={isLogged}
              onNormalizeDialectText={request =>
                API.normalizeCommunicationDialectText(request)
              }
              dialectAudioRecognitionAvailable={isLogged}
              onRecognizeDialectAudio={(file, signal) =>
                API.recognizeCommunicationDialectAudio(file, signal)
              }
              imageOcrAvailable={isLogged}
              onRecognizeImageText={file =>
                API.recognizeCommunicationImageText(file)
              }
              copyOverrides={copy}
            />
          </div>
        )}
      </CommunicationReceiverDialog>
      <EmergencyCommunicationDialog
        open={showEmergency}
        onClose={() => setShowEmergency(false)}
        onSpeak={onSpeak}
        onConfirm={handleEmergencyConfirm}
      />
      {!demoMode && (
        <CommunicationManagementDialog
          key={`management-${scopeKey}`}
          onSavedPhraseAction={(item, mode) => {
            setShowManagement(false);
            if (mode === 'reuse') setShowCaregiverTools(false);
            setIsExpanded(true);
            setSavedPhraseRequest({
              item,
              mode,
              requestId: shortid.generate(),
              scopeKey
            });
          }}
          preparedSelection={preparedSelection}
          onPrepareSavedPhrase={request => {
            setPreparationRequest(request || null);
            setShowManagement(false);
            setShowPreparation(true);
          }}
          open={showManagement}
          onClose={() => setShowManagement(false)}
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
          onReceiverCorrection={handleReceiverCorrection}
          onExportDeviceData={handleExportDeviceData}
          onClearPrivatePictograms={handleClearPrivatePictograms}
          onClearAllLocalData={handleClearAllLocalData}
          onApplyOutput={onApplyOutput}
          onSpeak={onSpeak}
        />
      )}
      {showPreparation && (
        <SavedPhrasePreparation
          key={`prepare-${scopeKey}`}
          initialRequest={preparationRequest}
          boards={communicationBoards}
          intl={intl}
          speech={speech}
          onSpeak={onSpeak}
          onCancelSpeech={onCancelSpeech}
          onJumpBoard={onJumpBoard}
          missingTokenRecords={missingTokenRecords}
          correctionMemory={correctionMemory}
          onRecordMissingTokens={entry => handleMissingTokens(entry, false)}
          onlineSearchAvailable
          onSearchMissingTokensOnline={handleSearchMissingTokensOnline}
          onReviewMissingToken={handleReviewMissingToken}
          onInvalidate={() => {
            searchEpoch.current += 1;
            if (onCancelSpeech) onCancelSpeech();
          }}
          onClose={() => {
            setShowPreparation(false);
            setShowManagement(true);
          }}
          onSaved={(item, cleanupPending) => {
            setSavedPhrases(loadCommunicationSavedPhrases());
            setPreparedSelection({ ...item, cleanupPending });
            setShowPreparation(false);
            setShowManagement(true);
          }}
        />
      )}
      <CommunicationAccessibilityDialog
        open={showAccessibility}
        onClose={() => setShowAccessibility(false)}
        onReplayOnboarding={handleReplayOnboarding}
        boards={boards}
        intl={intl}
        value={preferences}
        onChange={handlePreferencesChange}
      />
      <CommunicationOnboardingDialog
        open={showOnboarding}
        onComplete={handleCompleteOnboarding}
        onRequestVoicePermission={
          listenNumbers ? listenNumbers.requestMicPermission : undefined
        }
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
  onPictogramUsed: PropTypes.func.isRequired,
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
  onContinueAddingPictures: PropTypes.func,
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
  onCreateCommunicationBoard: () => false,
  onUpdateCommunicationBoard: () => false,
  initialMode: 'express',
  initiallyExpanded: false,
  autoExpandOnOutput: false
};
