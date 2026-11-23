import { filterPublicPictureTokens } from '../../../common/communicationSupport/personalPeople';
import { buildCommunicationTileCatalog } from '../../../common/communicationSupport/symbolMatching';
import { clearSavedPhraseUndoSession } from '../../../common/communicationSupport/savedPhraseUse';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { currentImageOperationEpoch } from '../../../common/communicationSupport/imageOperationEpoch';
import CareExpressionBoard from '../../Care/CareExpressionBoard';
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
import { buildExpressionOutputSignature } from '../../../common/communicationSupport/expressionPipeline';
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
import {
  applyPersonalImagePreferencesToBoards
} from '../../../common/communicationSupport/personalImagePreferences';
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
import { buildRuntimeCommunicationCatalogItem, normalizeRuntimePictogram } from '../../../common/communicationSupport/runtimePictogram';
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
import CandidatePictograms from './CandidatePictograms.component';
import {
  buildVerifiedClarificationRecoveryQuestions,
  canAdoptGlassesSearchReply,
  canAdoptToiletClarificationReply,
  buildOnlineClarificationQuestionRequest,
  expandActionNegationVisuals,
  extractClarificationReplyChoices,
  readOnlineClarificationQuestion
} from '../../../common/communicationSupport/clarificationFollowups';


function ClarificationPictures({ items, label }) {
  return (
    <ol className="CommunicationSupportPanel__clarificationPictures" aria-label={label}>
      {items.map((item, index) => (
        <li key={`${item.id || item.label}-${index}`}>
          {item.image && <LocalSnapshotImage src={item.image} allowPackaged fallback={<span>图片暂不可用</span>} />}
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
  boards = [],
  intl = null,
  rejected = false,
  rejectionReason = '',
  isLatest = true,
  askedQuestions = [],
  rejectedQuestions = [],
  uncertainQuestions = [],
  conversation = null,
  onUseRecoveryQuestion = null,
  onReturnToSupplements = null,
  onSelectOption,
  onRejectReply
}) {
  const [pictureNotice, setPictureNotice] = useState('');
  const replyRef = useRef(null);
  const sequence = reply.pictogramSequence;
  const separators = sequence.filter(item => item.originalToken === '还是');
  const separator = separators.length === 1 ? sequence.indexOf(separators[0]) : -1;
  const beforeRaw = separator > 0
    ? sequence.slice(0, separator).map(item => reply.output[item.preparedOutputIndex]).filter(Boolean) : [];
  const afterRaw = separator > 0
    ? sequence.slice(separator + 1).map(item => reply.output[item.preparedOutputIndex]).filter(Boolean) : [];
  const before = expandActionNegationVisuals(beforeRaw, boards, intl);
  const after = expandActionNegationVisuals(afterRaw, boards, intl);
  const fullOutput = expandActionNegationVisuals(reply.output || [], boards, intl);
  const checkedChoices = extractClarificationReplyChoices(reply, originalOutput, { boards, intl });
  const choices = checkedChoices.options.every(option =>
    canAdoptGlassesSearchReply(originalOutput, option.sentence, conversation, rejectedQuestions) &&
    canAdoptToiletClarificationReply(originalOutput, option.sentence, rejectedQuestions))
    ? checkedChoices : { ...checkedChoices, canConfirmByPictures: false, options: [] };
  const yesNoOption = choices.mode === 'yes-no' ? choices.options[0] : null;
  const showOptionPreview = Boolean(
    yesNoOption &&
      (yesNoOption.reviewedOutput.some(item => item?.transferRecipient) ||
        JSON.stringify(yesNoOption.reviewedOutput.map(item => item?.image || '')) !==
          JSON.stringify(
            (fullOutput || [])
              .filter(item => item && !item.textOnly && item.image)
              .map(item => item.image)
          ))
  );
  const recoveryQuestions =
    isLatest && (!choices.canConfirmByPictures || rejected)
      ? buildVerifiedClarificationRecoveryQuestions({
          originalOutput, boards, intl, askedQuestions, rejectedQuestions, uncertainQuestions, conversation, choices
        })
      : [];

  function selectVerifiedOption(option, container, expectedCount) {
    if (!isLatest || rejected) return;
    const scope = container || replyRef.current;
    const expectedImages = Number.isInteger(expectedCount)
      ? expectedCount
      : container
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
        <p>还是</p>
        <ClarificationPictures items={after} label="回问的第二个选项" />
      </> : <ClarificationPictures items={fullOutput} label="给患者看的回问图序" />}
      {!isLatest && (
        <p className="CommunicationSupportPanel__resultMeta">（已换下一问）</p>
      )}
      {!rejected && choices.canConfirmByPictures && choices.mode === 'choice' && (
        <div
          className="CommunicationSupportPanel__clarificationResponses"
          role="group"
          aria-label="回问图卡回应"
        >
          {choices.options.map((option, index) => (
            <button
              key={option.sentence}
              type="button"
              disabled={!isLatest}
              className="CommunicationSupportPanel__clarificationChoice"
              aria-label={`选择回问意思：${option.sentence}`}
              onClick={event => selectVerifiedOption(option, event.currentTarget)}
            >
              <CandidatePictograms
                pictures={option.reviewedOutput.map(item => ({
                  token: item.label,
                  image: item.image,
                  ...(item.transferRecipient ? { transferRecipient: true } : {})
                }))}
              />
              <span>{`选项 ${index + 1}：${option.sentence}`}</span>
            </button>
          ))}
          <PatientActionButton
            action={PATIENT_ACTION_IDS.clear}
            variant="outlined"
            disabled={!isLatest}
            label="都不是"
            ariaLabel="回问的选项都不是这个意思"
            onClick={() => {
              setPictureNotice('');
              onRejectReply?.(reply.id, 'denied');
            }}
          />
          <PatientActionButton
            action={PATIENT_ACTION_IDS.notUnderstood}
            variant="outlined"
            disabled={!isLatest}
            label="无法判断"
            ariaLabel="看图无法判断，继续澄清"
            onClick={() => onRejectReply?.(reply.id, 'uncertain', true)}
          />
        </div>
      )}
      {!rejected && choices.canConfirmByPictures && choices.mode === 'yes-no' && (
        <div
          className="CommunicationSupportPanel__clarificationResponses"
          role="group"
          aria-label="回问是或否"
        >
          {showOptionPreview && (
            <div
              className="CommunicationSupportPanel__clarificationOptionPreview"
              aria-label="表达者视角确认图序"
              style={{ flexBasis: '100%' }}
            >
              <CandidatePictograms
                pictures={yesNoOption.reviewedOutput.map(item => ({
                  token: item.label,
                  image: item.image,
                  ...(item.transferRecipient ? { transferRecipient: true } : {})
                }))}
              />
            </div>
          )}
          <PatientActionButton
            action={PATIENT_ACTION_IDS.confirm}
            color="primary"
            variant="outlined"
            disabled={!isLatest}
            label="是这个意思"
            ariaLabel={`确认回问意思：${yesNoOption.sentence}`}
            onClick={() =>
              selectVerifiedOption(
                yesNoOption,
                showOptionPreview
                  ? replyRef.current?.querySelector('.CommunicationSupportPanel__clarificationOptionPreview')
                  : replyRef.current?.querySelector('.CommunicationSupportPanel__clarificationPictures'),
                showOptionPreview
                  ? yesNoOption.reviewedOutput.filter(item => item && item.image).length
                  : (fullOutput || []).filter(item => item && !item.textOnly && item.image).length
              )
            }
          />
          <PatientActionButton
            action={PATIENT_ACTION_IDS.clear}
            variant="outlined"
            disabled={!isLatest}
            label="不是"
            ariaLabel="不是这个意思"
            onClick={() => {
              setPictureNotice('');
              onRejectReply?.(reply.id, 'denied');
            }}
          />
          <PatientActionButton
            action={PATIENT_ACTION_IDS.notUnderstood}
            variant="outlined"
            disabled={!isLatest}
            label="无法判断"
            ariaLabel="看图无法判断，继续澄清"
            onClick={() => onRejectReply?.(reply.id, 'uncertain', true)}
          />
        </div>
      )}
      {!rejected && !choices.canConfirmByPictures && (
        <div className="CommunicationSupportPanel__clarificationResponses">
          <p role="status">
            这句回问缺少关键动作或对象图片，患者仅看图可能无法判断，请补充有图说法或通过左侧图卡核对。
          </p>
          <PatientActionButton
            action={PATIENT_ACTION_IDS.notUnderstood}
            variant="outlined"
            label="无法判断"
            ariaLabel="回问图卡不足，无法判断"
            onClick={() => {
              setPictureNotice('');
              onRejectReply?.(reply.id, 'uncertain');
            }}
          />
        </div>
      )}
      {pictureNotice && (
        <p className="CommunicationSupportPanel__resultMeta" role="status">
          {pictureNotice}
        </p>
      )}
      {rejected && (
        <p className="CommunicationSupportPanel__resultMeta" role="status">
          患者表示不是这个意思或无法判断，原图已保留；请继续补图或换个说法。
        </p>
      )}
      {isLatest && (!choices.canConfirmByPictures || rejected) && (
        <div
          className="CommunicationSupportPanel__clarificationRecovery"
          role="group"
          aria-label="同会话继续澄清恢复"
        >
          {!choices.canConfirmByPictures && choices.missingTokens?.length > 0 && (
            <p className="CommunicationSupportPanel__resultMeta">
              缺图词：{choices.missingTokens.join('、')}
            </p>
          )}
          {!choices.canConfirmByPictures && choices.validHalfOptions?.length === 1 && (
            <p className="CommunicationSupportPanel__resultMeta">
              其中「{choices.validHalfOptions[0].rawText}」已有完整图卡，可先改用下方有图短问，展示前会先预览图文。
            </p>
          )}
          {rejected && recoveryQuestions.length > 0 && (
            <p className="CommunicationSupportPanel__resultMeta">
              {rejectionReason === 'denied' ? '已排除患者否认的意思。' : '患者请求换一种图问。'}
              可选下方有图短问，或回到左侧补图。
            </p>
          )}
          <div className="CommunicationSupportPanel__clarificationRecoveryActions">
            {recoveryQuestions.map(q => (
              <button
                key={q}
                type="button"
                className="CommunicationSupportPanel__example"
                aria-label={`改用有图短问：${q}`}
                onClick={() => onUseRecoveryQuestion && onUseRecoveryQuestion(q)}
              >
                {`改用短问：${q}`}
              </button>
            ))}
            {onReturnToSupplements && (
              <Button
                size="small"
                variant="outlined"
                aria-label="回到左侧补充图卡"
                onClick={onReturnToSupplements}
              >
                回到左侧补图
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

ClarificationReply.propTypes = {
  reply: PropTypes.object.isRequired,
  originalOutput: PropTypes.arrayOf(PropTypes.object),
  boards: PropTypes.arrayOf(PropTypes.object),
  intl: PropTypes.object,
  rejected: PropTypes.bool,
  isLatest: PropTypes.bool,
  askedQuestions: PropTypes.arrayOf(PropTypes.string),
  rejectedQuestions: PropTypes.arrayOf(PropTypes.string),
  uncertainQuestions: PropTypes.arrayOf(PropTypes.string),
  conversation: PropTypes.object,
  onUseRecoveryQuestion: PropTypes.func,
  onReturnToSupplements: PropTypes.func,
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
  receiveHint: '使用当前已加载 boards 内的 tiles 做匹配',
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
  careMode = false,
  careSharedPhrases = [],
  onCareFavoritesChanged,
  onCarePersonalImagesChanged,
  careDataVersion
}) {
  const copy = { ...DEFAULT_COPY, ...(copyOverrides || {}) };
  const scopeKey = getCommunicationStorageScopeKey();
  const panelMounted = useRef(true);
  useEffect(() => () => { panelMounted.current = false; }, []);
  const [expressionDraftEpoch, setExpressionDraftEpoch] = useState(0);
  const expressionDraftService = useMemo(() => {
    if (typeof createLocalExpressionDraft !== 'function') return null;
    try { return createLocalExpressionDraft(); }
    catch (error) {
      const unavailable = () => { throw error; };
      return { load: unavailable, save: unavailable, discard: unavailable,
        confirm: unavailable, getCurrent: () => null };
    }
  },
    // Scope switches and explicit privacy cleanup must discard in-memory heads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scopeKey, expressionDraftEpoch]);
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
  const [isExpanded, setIsExpanded] = useState(
    () =>
      (initiallyExpanded && initialMode === 'express') ||
      (autoExpandOnOutput && output.length > 0 && initialMode !== 'receive')
  );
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
  const [personalImageError, setPersonalImageError] = useState(personalImageRuntime.error || '');
  const [personalImagePreferences, setPersonalImagePreferences] = useState(
    personalImageRuntime.preferences
  );
  const [conversationSession, setConversationSession] = useState(null);
  const [clarification, setClarification] = useState(null);
  const [clarificationAdoptedChoice, setClarificationAdoptedChoice] = useState(null);
  const [clarificationRevokedReply, setClarificationRevokedReply] = useState(null);
  const [rejectedClarificationReplies, setRejectedClarificationReplies] = useState({});
  const [clarificationDraftRequest, setClarificationDraftRequest] = useState(null);
  const [onlineClarificationQuestion, setOnlineClarificationQuestion] = useState(null);
  const onlineQuestionRequest = useRef(null);
  const lastOnlineRejection = useRef(null);
  const clarificationSupplementsRef = useRef(null);
  const clarificationContext = JSON.stringify([scopeKey, conversationSession?.id, expressionDraftEpoch]);
  const clarificationOpen = Boolean(isExpanded && !showReceiver &&
    clarification?.context === clarificationContext);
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

  const speech = useCommunicationSpeechRecognition();
  const speechIsListening = speech.isListening;
  const stopSpeechListening = speech.stopListening;

  useEffect(
    () => {
      if (!showReceiver && !clarificationOpen && speechIsListening) {
        stopSpeechListening();
      }
    },
    [showReceiver, clarificationOpen, speechIsListening, stopSpeechListening]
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
        if (!isLogged || careMode) {
          return;
        }

        try {
          const settings = await API.getSettings();
          if (cancelled) {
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

        try {
          const receiverData = await loadMergedReceiverCloudData();
          if (cancelled) {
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
    [isLogged, careMode]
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

  function clearOnlineClarificationQuestion() {
    onlineQuestionRequest.current = null;
    setOnlineClarificationQuestion(null);
  }

  async function recommendClarificationQuestion(key, originalOutput, askedQuestions, rejectedQuestions, uncertainQuestions) {
    if (!textAi.available || demoMode || lastOnlineRejection.current === key) return;
    lastOnlineRejection.current = key;
    clearOnlineClarificationQuestion();
    try {
      const request = buildOnlineClarificationQuestionRequest({
        originalOutput, askedQuestions, rejectedQuestions, uncertainQuestions, boards: communicationBoards,
        intl, conversation: getConversationContext()
      });
      if (!request) return;
      const account = getExpressionAiContextKey();
      const attempt = {};
      onlineQuestionRequest.current = attempt;
      const response = await API.generateCommunicationSentences(request, { timeout: 4500 });
      if (!panelMounted.current || onlineQuestionRequest.current !== attempt ||
          account !== getExpressionAiContextKey()) return;
      const suggestion = readOnlineClarificationQuestion(
        response, request.meaningOptions, originalOutput, communicationBoards, intl, askedQuestions
      );
      if (suggestion) setOnlineClarificationQuestion({
        ...suggestion, context: clarificationContext, signature: expressionOutputSignature, account
      });
    } catch (_) {
      // Local short questions and supplement cards stay available while waiting.
    }
  }

  function openClarification(rejectedSentences = [], { localOnly = false } = {}) {
    if (!output.length || !conversationSession?.id) return;
    onCancelSpeech();
    setClarificationAdoptedChoice(null);
    setClarificationRevokedReply(null);
    setRejectedClarificationReplies({});
    setClarificationDraftRequest(null);
    setClarification({
      context: clarificationContext,
      original: output.slice(),
      replies: [],
      askedHistory: [],
      rejectedHistory: rejectedSentences,
      uncertainHistory: [],
      localOnly
    });
    if (localOnly) clearOnlineClarificationQuestion();
    else recommendClarificationQuestion(
        `${clarificationContext}:initial:${expressionOutputSignature}`,
        output, [], rejectedSentences
      );
  }

  function closeClarification() {
    if (speechIsListening) stopSpeechListening();
    clearOnlineClarificationQuestion();
    lastOnlineRejection.current = null;
    setClarificationAdoptedChoice(null);
    setClarificationRevokedReply(null);
    setRejectedClarificationReplies({});
    setClarificationDraftRequest(null);
    setClarification(null);
  }

  function focusClarificationSupplements() {
    const container = clarificationSupplementsRef.current;
    if (!container) return;
    const firstBtn =
      container.querySelector('div[aria-label="当前表达补充动作与否定"] button') ||
      container.querySelector('button');
    if (typeof container.scrollIntoView === 'function') {
      container.scrollIntoView({ behavior: 'auto', block: 'nearest' });
    }
    if (firstBtn && typeof firstBtn.focus === 'function') {
      firstBtn.focus();
    }
  }

  function handleUseClarificationRecoveryQuestion(questionText) {
    if (!questionText) return;
    clearOnlineClarificationQuestion();
    setClarificationDraftRequest({
      requestId: shortid.generate(),
      text: questionText
    });
  }

  function showClarificationReply(entry) {
    if (!clarificationOpen || scopeKey !== getCommunicationStorageScopeKey()) throw new Error('会话已切换');
    const same = clarification.replies.find(reply =>
      reply.inputText === entry.inputText && JSON.stringify(reply.pictogramSequence) === JSON.stringify(entry.pictogramSequence));
    if (same) return;
    clearOnlineClarificationQuestion();
    const saved = appendCommunicationHistory({ ...entry, sessionId: conversationSession.id, recordStatus: 'confirmed' });
    if (!loadCommunicationHistory().some(item => item.id === saved?.id)) throw new Error('未能读回这句回问');
    setClarificationAdoptedChoice(null);
    setClarificationRevokedReply({
      requestId: shortid.generate(),
      replyId: '*',
      supersededByReplyId: saved.id,
      context: clarificationContext,
      sessionId: conversationSession?.id || ''
    });
    setClarification(current => current?.context === clarificationContext
      ? {
          ...current,
          replies: [...current.replies, saved].slice(-2),
          askedHistory: [...(current.askedHistory || []), saved.inputText].filter(Boolean)
        }
      : current);
    refreshHistory();
  }

  function handleCreateReceiverDraft(entry, options) {
    if (options?.fromHistory && scopeKey !== getCommunicationStorageScopeKey()) return null;
    return options ? createReceiverDraft(entry, options) : createReceiverDraft(entry);
  }

  function handleUpdateReceiverDraft(draft, entry) {
    return updateReceiverDraft(draft, entry);
  }

  function syncReceiverCloudData() {
    if (!isLogged || careMode) return;
    loadMergedReceiverCloudData()
      .then(receiverData => {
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
    const result = disableWorkspaceCorrectionMemoryToken(receiverCorrections, {
      workspaceId: personalImageRuntime.identity.workspaceId,
      token
    });
    if (!result.changed) return false;

    overwriteReceiverCorrections(result.items);
    setReceiverCorrections(loadReceiverCorrections());
    return true;
  }

  function handleMissingTokens(entry, automatic = false) {
    const next = recordMissingTokens(entry);
    setMissingTokenRecords(next);
    if (automatic && preferences.onlinePictogramSearchEnabled && !demoMode) {
      const currentTokens = new Set((entry.tokens || []).map(normalizeMissingTokenText));
      const ids = next
        .filter(record => currentTokens.has(record.normalizedToken) &&
          record.status === 'new' && !autoSearchAttempts.current.has(record.id))
        .slice(0, 12)
        .map(record => record.id);
      ids.forEach(id => autoSearchAttempts.current.add(id));
      if (ids.length) return handleSearchMissingTokensOnline(ids, next, entry.rawText).catch(error => {
        ids.forEach(id => autoSearchAttempts.current.delete(id));
        throw error;
      });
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

  async function rankMissingPictureSuggestions(record, suggestions, currentSource) {
    if (!textAi.available || !suggestions.length) return null;
    const token = record.normalizedToken;
    const source = String(currentSource || record.rawTextSamples?.[0] || '').trim();
    const contexts = [
      [/安静|轻一点|小声|慢一点/u, 'degree'],
      [/钟|下午|上午|几点/u, 'clock-time'],
      [/帮|洗手|开窗/u, 'request-help'],
      [/回家|回去|返回/u, 'return'],
      [/聊|交谈|说话/u, 'conversation']
    ];
    const pictureContext = token === '开窗'
      ? 'open-window'
      : token === '叫' && /(?:帮我|请你|去)叫/u.test(source)
      ? 'call-person'
      : contexts.find(([pattern]) => pattern.test(source))?.[1];
    if (!pictureContext) return null;
    const byDescription = new Map();
    suggestions.slice(0, 6).forEach(picture => {
      const labels = new Set([picture.label, ...(picture.semantics?.sourceLabels || [])].filter(Boolean));
      const description = [...labels].join('／').slice(0, 48);
      // Pictures with identical descriptions supply the same evidence to a text model.
      if (description && !byDescription.has(description)) {
        byDescription.set(description, picture);
      }
    });
    if (!byDescription.size) return null;

    try {
      const response = await API.generateCommunicationSentences({
        candidateMode: 'pictogram-rank',
        pictogramLabels: [token],
        meaningOptions: [...byDescription.keys()],
        context: { pictureContext }
      }, { timeout: 2500 });
      const selected = byDescription.get(response?.candidates?.[0]);
      if (response?.isOfflineFallback !== false || !selected) return null;
      return { id: selected.id, source };
    } catch (_) {
      return null;
    }
  }

  async function handleSearchMissingTokensOnline(
    recordIds,
    records = missingTokenRecords,
    sourceText = ''
  ) {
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
    const results = await API.searchCommunicationPictograms(
      selectedRecords.map(record => record.normalizedToken)
    );
    if (
      epoch !== searchEpoch.current ||
      scopeKey !== getCommunicationStorageScopeKey()
    )
      return { foundCount: 0, candidateCount: 0 };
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
      const current = loadMissingTokens().find(item => item.id === record.id);
      if (
        !current ||
        current.status !== record.status ||
        current.updatedAt !== record.updatedAt
      )
        continue;
      const candidates =
        suggestionsByToken.get(
          normalizeMissingTokenText(record.normalizedToken)
        ) || [];
      if (!candidates.length) {
        if (current.status === 'suggested')
          reviewMissingToken(record.id, { status: 'new' });
        continue;
      }

      const contextualSuggestion = await rankMissingPictureSuggestions(record, candidates, sourceText);
      const latest = loadMissingTokens().find(item => item.id === record.id);
      if (epoch !== searchEpoch.current || scopeKey !== getCommunicationStorageScopeKey()) {
        return { foundCount, candidateCount };
      }
      if (!latest || latest.updatedAt !== current.updatedAt || latest.status !== current.status) continue;

      const updated = reviewMissingToken(record.id, {
        status: 'suggested',
        suggestedPictogramId: candidates[0].id,
        suggestedPictogram: candidates[0],
        suggestedPictograms: candidates,
        contextualSuggestion,
        source: 'online'
      });
      if (updated) {
        foundCount += 1;
        candidateCount += candidates.length;
      }
    }
    setMissingTokenRecords(loadMissingTokens());
    return { foundCount, candidateCount };
  }

  async function searchMissingExpressionPicture(term) {
    const normalized = normalizeMissingTokenText(term);
    const catalog = buildCommunicationTileCatalog(communicationBoards, intl);
    if (!filterPublicPictureTokens([normalized], catalog).length) return [];
    const records = handleMissingTokens({ tokens: [normalized], scene: 'expression' }, false);
    const record = records.find(item => item.normalizedToken === normalized);
    if (!record) return [];
    if (!getMissingTokenSuggestions(record).length) await handleSearchMissingTokensOnline([record.id], records);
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
    setClarificationAdoptedChoice(null);
    setClarificationRevokedReply(null);
    setRejectedClarificationReplies({});
    setClarification(null);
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
        `完整本机备份已导出：${stats.pictogramCount} 张图片，` +
        `${stats.expressionCount} 条沟通记录。`
    };
  }

  function handleClearPrivatePictograms() {
    const plan = clearPrivatePictograms();
    onCancelSpeech();
    setClarificationAdoptedChoice(null);
    setClarificationRevokedReply(null);
    setRejectedClarificationReplies({});
    setClarification(null);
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

    if (isLogged && !careMode && (speechChanged || displayChanged)) {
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

  function returnFromReceiver() {
    setShowReceiver(false);
    if (careMode) setIsExpanded(true);
  }

  return (
    <section
      className={`CommunicationSupportPanel CommunicationSupportPanel--grid-${
        preferences.gridColumns
      }`}
    >
      <div className="CommunicationSupportPanel__header">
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

        <div id="communication-expression-panel" hidden={!isExpanded}>
          <div className="CommunicationSupportPanel__toolbar">
            <strong>{copy.expressTab}</strong>
            {clarificationOpen ? <Button onClick={closeClarification}>返回普通表达</Button> :
              output.length > 0 && <Button color="primary" onClick={() => openClarification()}
                disabled={!conversationSession?.id}>一起澄清</Button>}
          </div>
          {isExpanded && sessionNotice && (
            <p className="CommunicationSupportPanel__sessionNotice">
              {sessionNotice}
            </p>
          )}

          {clarificationOpen && <ClarificationPictures items={clarification.original} label="患者最初选择的图卡" />}
          <div className={clarificationOpen ? 'CommunicationSupportPanel__clarification' : undefined}>
          <div ref={clarificationSupplementsRef} role={clarificationOpen ? 'region' : undefined} aria-label={clarificationOpen ? '患者补充图卡' : undefined}>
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
              clarificationMode={clarificationOpen}
              intl={intl}
            />
          )}
          <ExpressionLoopPanel
            activeBoardName={resolveBoardName(boards.find(board => board.id === activeBoardId) || {}, intl)}
            savedPhraseRequest={savedPhraseRequest && savedPhraseRequest.scopeKey === scopeKey ? savedPhraseRequest : null}
            onSavedPhraseRequestHandled={requestId => setSavedPhraseRequest(current =>
              current && current.requestId === requestId ? null : current)}
            key={`express-${scopeKey}-${expressionDraftEpoch}`}
            output={output}
            intl={intl}
            expressionDraftService={expressionDraftService}
            outputBarVisible={outputBarVisible && !clarificationOpen}
            allowLegacyOutput={false}
            active={isExpanded && !showReceiver && !showManagement && !showPreparation}
            clarificationActive={clarificationOpen}
            clarificationContext={clarificationOpen ? clarificationContext : ''}
            activeClarificationReplyIds={clarificationOpen ? clarification.replies.map(r => r.id) : []}
            latestClarificationReplyId={
              clarificationOpen && clarification.replies.length
                ? clarification.replies[clarification.replies.length - 1].id
                : ''
            }
            rejectedClarificationReplyIds={rejectedClarificationReplies}
            clarificationAdoptedChoice={clarificationAdoptedChoice}
            onClarificationAdoptedHandled={requestId =>
              setClarificationAdoptedChoice(current =>
                current && current.requestId === requestId ? null : current
              )
            }
            clarificationRevokedReply={clarificationRevokedReply}
            onClarificationRevokedHandled={requestId =>
              setClarificationRevokedReply(current =>
                current && current.requestId === requestId ? null : current
              )
            }
            onDraftConfirmed={() => {
              clearOnlineClarificationQuestion();
              refreshHistory();
            }}
            partnerClarification={Boolean(expressionDraftService)}
            latestConfirmedExpression={historyItems.find(item => item.direction === 'express' &&
              item.recordStatus === 'confirmed' && item.sessionId === conversationSession?.id)}
            renderPictureSearch={expressionDraftService ? (onAdd, onPreparingChange) => <ExpressionPictureSearch
              boards={communicationBoards} intl={intl} output={output} onAdd={onAdd}
              onPreparingChange={onPreparingChange}
              onOnlineSearch={preferences.onlinePictogramSearchEnabled && !demoMode ? searchMissingExpressionPicture : undefined}
            /> : null}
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
            onContinueClarification={clarificationOpen || !conversationSession?.id ? undefined : openClarification}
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
            candidateFeedbackSyncAvailable={isLogged}
            copyOverrides={copy}
          />
          </div>
          {clarificationOpen && (() => {
            const askedQuestions =
              clarification.askedHistory || clarification.replies.map(r => r.inputText);
            const rejectedClarificationQuestions = clarification.rejectedHistory || [];
            const uncertainClarificationQuestions = clarification.uncertainHistory || [];
            const conversation = getConversationContext();
            return <section key={clarificationContext} aria-label="家属回问"
            className="CommunicationSupportPanel__clarificationPartner">
            {clarification.replies.map((reply, replyIndex) => (
              <ClarificationReply
                key={reply.id}
                reply={reply}
                originalOutput={clarification.original}
                boards={communicationBoards}
                intl={intl}
                rejected={Boolean(rejectedClarificationReplies[reply.id])}
                rejectionReason={rejectedClarificationReplies[reply.id]}
                isLatest={replyIndex === clarification.replies.length - 1}
                askedQuestions={askedQuestions}
                rejectedQuestions={rejectedClarificationQuestions}
                uncertainQuestions={uncertainClarificationQuestions}
                conversation={conversation}
                onUseRecoveryQuestion={handleUseClarificationRecoveryQuestion}
                onReturnToSupplements={focusClarificationSupplements}
                onSelectOption={option => {
                  clearOnlineClarificationQuestion();
                  setRejectedClarificationReplies(current => {
                    const next = { ...current };
                    delete next[reply.id];
                    return next;
                  });
                  setClarificationRevokedReply(current =>
                    current && current.replyId === reply.id ? null : current
                  );
                  setClarificationAdoptedChoice({
                    requestId: shortid.generate(),
                    replyId: reply.id,
                    context: clarificationContext,
                    sessionId: conversationSession?.id || '',
                    outputSignature: expressionOutputSignature,
                    sentence: option.sentence,
                    reviewedOutput: option.reviewedOutput
                  });
                }}
                onRejectReply={(replyId, reason, hadVerifiedPictures) => {
                  if (replyIndex !== clarification.replies.length - 1 || rejectedClarificationReplies[replyId]) return;
                  const rejectedHistory = clarification.rejectedHistory || [];
                  const denied = reason === 'denied'
                    ? [...new Set([...rejectedHistory, reply.inputText])].slice(-6)
                    : rejectedHistory;
                  const uncertain = reason === 'uncertain' && hadVerifiedPictures
                    ? [...new Set([...uncertainClarificationQuestions, reply.inputText])].slice(-6)
                    : uncertainClarificationQuestions;
                  setClarification(current => current?.context === clarificationContext
                    ? { ...current, rejectedHistory: denied, uncertainHistory: uncertain } : current);
                  setRejectedClarificationReplies(current => ({
                    ...current,
                    [replyId]: reason
                  }));
                  setClarificationAdoptedChoice(current =>
                    current && current.replyId === replyId ? null : current
                  );
                  setClarificationRevokedReply({
                    requestId: shortid.generate(),
                    replyId,
                    context: clarificationContext,
                    sessionId: conversationSession?.id || ''
                  });
                  if (!clarification.localOnly && replyIndex === clarification.replies.length - 1) {
                    recommendClarificationQuestion(
                      replyId, clarification.original, askedQuestions, denied, uncertain
                    );
                  }
                }}
              />
            ))}
            <ReceiverLoopPanel
              onlineClarificationSuggestion={
                onlineClarificationQuestion?.context === clarificationContext &&
                onlineClarificationQuestion.signature === expressionOutputSignature &&
                onlineClarificationQuestion.account === getExpressionAiContextKey()
                  ? onlineClarificationQuestion : null
              }
              onUseOnlineClarificationSuggestion={handleUseClarificationRecoveryQuestion}
              boards={communicationBoards}
              intl={intl}
              onJumpBoard={onJumpBoard}
              onClarificationReply={showClarificationReply}
              clarificationOriginalOutput={clarification.original}
              clarificationAskedQuestions={askedQuestions}
              clarificationRejectedQuestions={rejectedClarificationQuestions}
              clarificationDraftRequest={clarificationDraftRequest}
              onClarificationDraftHandled={requestId =>
                setClarificationDraftRequest(current =>
                  current && current.requestId === requestId ? null : current
                )
              }
              onReturnToSupplements={focusClarificationSupplements}
              clarificationExamples={buildVerifiedClarificationRecoveryQuestions({
                originalOutput: clarification.original, boards: communicationBoards, intl,
                askedQuestions, rejectedQuestions: rejectedClarificationQuestions,
                uncertainQuestions: uncertainClarificationQuestions, conversation
              })}
              missingTokenRecords={missingTokenRecords}
              correctionMemory={correctionMemory}
              speech={speech}
              onCancelSpeech={onCancelSpeech}
              copyOverrides={{ receiveSectionTitle: '家属回问', receiveHint: '说一句或输入文字，核对图序后展示给患者。' }}
            />
          </section>;
          })()}
          </div>
        </div>
      <CommunicationReceiverDialog
        open={showReceiver}
        onClose={returnFromReceiver}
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
              onRecordCorrection={handleReceiverCorrection}
              onRecordMissingTokens={handleMissingTokens}
              allowAutomaticOnlineSearch={preferences.onlinePictogramSearchEnabled && !demoMode}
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
              onRecognizeDialectAudio={file =>
                API.recognizeCommunicationDialectAudio(file)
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
        boards={communicationBoards}
      />
      {!demoMode && (
        <CommunicationManagementDialog
          key={`management-${scopeKey}`}
          onSavedPhraseAction={(item, mode) => {
            setShowManagement(false);
            setIsExpanded(true);
            setSavedPhraseRequest({ item, mode, requestId: shortid.generate(), scopeKey });
          }}
          preparedSelection={preparedSelection}
          onPrepareSavedPhrase={request => { setPreparationRequest(request || null); setShowManagement(false); setShowPreparation(true); }}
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
