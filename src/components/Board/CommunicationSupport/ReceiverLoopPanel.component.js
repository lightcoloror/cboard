import {
  getCommunicationStorageScopeKey,
  loadPersonalImagePreferences
} from '../../../common/communicationSupport/localData';
import { findExistingImageSuggestions } from '../../../common/communicationSupport/existingImageSuggestions';
import { boardPreferenceStorage } from '../../../demoMode';
import InputImage from '../../UI/InputImage';
import { readPersonalImageBlob } from './PersonalImageManager.component';
import {
  buildAiGeneratedRuntimePictogram,
  buildDevicePrivateRuntimePictogram
} from '../../../common/communicationSupport/runtimePictogram';
import {
  COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
  loadCommunicationMethodPreferences
} from '../../../common/communicationSupport/communicationMethodPreferences';
import {
  assertCanExecuteConfirmedOutput,
  CONFIRMATION_STATUS,
  confirmDirectOutput,
  HIGH_RISK_FIELDS
} from '../../../common/communicationSupport/explicitConfirmationStateMachine';
import { canShareExpression } from '../../../common/communicationSupport/communicationShare';
import { useExplicitConfirmation } from '../../../common/communicationSupport/useExplicitConfirmation';
import { receiverDraftContentSignature } from '../../../common/communicationSupport/receiverDraftPersistence';
import { createLiveReceiverOperation } from '../../../common/communicationSupport/liveReceiverContext';
import PendingAudioResults from '../../../common/communicationSupport/PendingAudioResults';
import TransferCue from './TransferCue.component';
import ReceiverEmptyAnimation from './ReceiverEmptyAnimation.component';
import MissingPictogramComposerCard from './MissingPictogramComposerCard.component';
import {
  applyReceiverCornerLanguageSwitch,
  getReceiverLanguageShortLabel,
  loadReceiverPreferences,
  RECEIVER_LANGUAGE_OPTIONS,
  RECEIVER_LANGUAGE_PERSISTENCE_MODES,
  RECEIVER_PREFERENCES_CHANGED_EVENT
} from '../../../common/communicationSupport/receiverPreferences';
import { isLinguisticSupportLoaded, loadLinguisticSupport } from '../../../common/communicationSupport/linguisticSupport';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { WeChatSpeechHint } from './WeChatGuidance';
import PropTypes from 'prop-types';
import { equals } from 'ramda';
import { careErrorMessage } from '../../../common/communicationSupport/careErrors';
import Button from '@material-ui/core/Button';
import ActionPictogramIcon from './ActionPictogramIcon';
import ProgressiveActionIcon from './ProgressiveActionIcon';
import KeyboardIcon from '@material-ui/icons/Keyboard';
import PhotoLibraryIcon from '@material-ui/icons/PhotoLibrary';
import ImageIcon from '@material-ui/icons/Image';
import GetAppIcon from '@material-ui/icons/GetApp';
import HistoryIcon from '@material-ui/icons/History';
import ClearIcon from '@material-ui/icons/Clear';
import Dialog from '@material-ui/core/Dialog';
import {
  BOARD_DIALOG_TRANSITION_MS,
  instantBoardDialog,
  prefersReducedMotion
} from '../BoardMotionDialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import Checkbox from '@material-ui/core/Checkbox';
import FormControlLabel from '@material-ui/core/FormControlLabel';
import TextField from '@material-ui/core/TextField';
import Symbol from '../Symbol';
import ImageRepairControls from './ImageRepairControls.component';
import { repairCatalogImage } from '../../../common/communicationSupport/imageRepair';
import {
  prepareSelectedPackagedImages,
  verifyBrowserLocalImage
} from '../../../common/communicationSupport/browserImageVerification';
import { currentImageOperationEpoch } from '../../../common/communicationSupport/imageOperationEpoch';
import {
  applyCommunicationAiResegmentation,
  buildCommunicationAiResegmentRequest,
  COMMUNICATION_AI_SOFT_TIMEOUT_MS,
  DEFAULT_COMMUNICATION_AI_TIMEOUT_MS,
  DEFAULT_COMMUNICATION_MEDIA_TIMEOUT_MS,
  isCommunicationAiFallbackError,
  isCommunicationRequestTimeoutError,
  raceWithCommunicationRequestTimeout,
  resolveCommunicationRequestTimeout,
  validateResegmentSource
} from '../../../common/communicationSupport/communicationAi';
import {
  COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES,
  getCommunicationEnhancementLimitScope
} from '../../../common/communicationSupport/communicationEnhancementError';
import {
  getReceiverRepairSource,
  withReceiverRepair,
  RECEIVER_PARTNER_GUIDANCE
} from '../../../common/communicationSupport/receiverRepair';
import {
  isGrammaticalFunctionWord,
  receiverReviewMatchesSource
} from '../../../common/communicationSupport/receiverContract';
import PatientActionButton from './PatientActionButton.component';
import PatientVisualIcon from './PatientVisualIcons';
import { applyPrivateTokenProtection } from './privateTokenProtection';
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
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import ReceiverDisplay from './ReceiverDisplay.component';
import MissingTokenQueue from './MissingTokenQueue.component';
import { getPictureDestinationOptions } from '../../../common/communicationSupport/pictureDestination';
import { resolveCommunicationBoardName as resolveDestinationName } from '../../../common/communicationSupport/resolvers';
import { buildCommunicationTileCatalog } from '../../../common/communicationSupport/symbolMatching';
import { getLocalPictogramCandidates } from '../../../common/communicationSupport/pictogramSemantics';
import defaultBoards from '../../../api/boards.json';
import {
  applyMissingTokenResolutions,
  filterMissingTokenResolutionsByCorrectionMemory,
  normalizeMissingTokenText
} from '../../../common/communicationSupport/missingTokens';
import {
  buildReceiverHistoryEntry,
  buildReceiverHistoryPlayback,
  buildReceiverLoopState,
  getReceiverMissingTokens,
  buildReceiverMatchQuality,
  buildReceiverMeaningAssessment,
  prepareReceiverAssistedItems,
  isReceiverPunctuation,
  isUnverifiedManualReceiverPicture,
  buildReceiverOutputPreview,
  createReceiverReviewId,
  deleteReceiverReviewItem,
  insertReceiverReviewItem,
  moveReceiverReviewItem,

  replaceReceiverReviewItem,
  retainReceiverReviewItemAsText,
  restoreReceiverReviewOrder,
  restoreReceiverLoopState,
  buildReceiverConfirmationSnapshot
} from '../../../common/communicationSupport/receiverPipeline';
import {
  RECEIVER_CORRECTION_ACTIONS,
  buildReceiverCorrectionFromEdit,
  getEffectiveReceiverHistoryEntry
} from '../../../common/communicationSupport/receiverLifecycle';
import { RECEIVER_PATIENT_FEEDBACK } from '../../../common/communicationSupport/receiverPatientFeedback';
import {
  formatCommunicationSegmentation,
  parseCommunicationSegmentationInput
} from '../../../common/communicationSupport/segmentation';
import {
  buildImageTextRecognitionNotice,
  inspectImageTextRecognitionDraft,
  validateImageTextRecognitionFile
} from '../../../common/communicationSupport/imageTextRecognition';
import {
  buildDialectNormalizationRequest,
  buildLocalDialectNormalization,
  hasLocalDialectNormalization,
  normalizeDialectNormalizationResponse
} from '../../../common/communicationSupport/dialectNormalization';
import { buildVoiceTranscriptDraft } from '../../../common/communicationSupport/voiceTranscriptDraft';
import {
  normalizeDialectAudioRecognitionResponse,
  validateDialectAudioFile
} from '../../../common/communicationSupport/dialectAudioRecognition';
import {
  buildAsrCorrectionSuggestions,
  extractBoardHotwords
} from '../../../common/communicationSupport/asrConfidenceCorrection';

const WechatExportDialog = React.lazy(() =>
  import(/* webpackChunkName: "wechat-export" */ './WechatExportDialog.component')
);

const MAX_RECEIVER_TEXT_LENGTH = 80;
const AUTO_ONLINE_SEARCH_STORAGE_KEY = 'tuyujia-receiver-auto-online-search';

function loadAutoOnlineSearchPreference() {
  try {
    return boardPreferenceStorage().getItem(AUTO_ONLINE_SEARCH_STORAGE_KEY) === 'true';
  } catch (_) {
    return false;
  }
}

function saveAutoOnlineSearchPreference(enabled) {
  try {
    boardPreferenceStorage().setItem(
      AUTO_ONLINE_SEARCH_STORAGE_KEY,
      enabled ? 'true' : 'false'
    );
  } catch (_) {
    // Ignore storage errors in restricted contexts.
  }
}
const CAREGIVER_SAMPLE_QUESTIONS = [
  '哪里不舒服？',
  '想吃什么？',
  '要喝热水还是温水？'
];

const DEFAULT_COPY = {
  receiveSectionTitle: '文字转图片',
  receiveHint: '用现有图卡配图',
  listening: '聆听中...',
  liveAudioLevel: '实时麦克风音量',
  liveAudioPrivacy: '音量只在本机计算，不保存',
  liveAudioFallback: '正在监听；当前仅显示识别状态，识别结果仍可人工修改。',
  onDeviceSpeechTitle: '设备内语音识别',
  onDeviceSpeechHint:
    '浏览器支持时可下载中文语音包；安装后断网会自动使用本机识别，音频不发送给远端。',
  onDeviceSpeechUse: '优先在本机识别',
  onDeviceSpeechCheck: '检查本地语音包',
  onDeviceSpeechInstall: '下载本地语音包',
  onDeviceSpeechChecking: '正在检查...',
  onDeviceSpeechInstalling: '正在下载...',
  onDeviceSpeechAvailable: '中文本地语音包已就绪。',
  onDeviceSpeechDownloadable: '可下载中文本地语音包。',
  onDeviceSpeechDownloading: '浏览器正在下载中文本地语音包。',
  onDeviceSpeechUnavailable: '当前浏览器或设备暂无中文本地语音包。',
  onDeviceSpeechError: '本地语音包检查失败，仍可使用在线识别或文字输入。',
  receivePlaceholder: '哪里不舒服？',
  generateSequence: '生成图片序列',
  matching: '正在识别并出图…',
  stopRecording: '正在听… 点此结束',
  voiceInput: '按一下对着说',
  autoLanguageVoiceHint:
    '支持普通话 / 粤语自动识别，直接说即可。原话会保留供核对。',
  cantoneseDetectedNotice:
    '检测到粤语或繁体表达，可直接生成图片序列，原话会保留供核对。',
  cantoneseRecognized:
    '粤语识别原文已填入，请先修改或转换成图卡词，再手动生成图片序列。',
  dialectRestoredNotice:
    '已恢复原识别文字，可人工修改或点击「粤语转图卡词」后再生成图片序列。',
  dialectNormalize: '粤语转图卡词',
  dialectNormalizing: '转换中...',
  dialectAiApplied: '已生成可编辑的普通话图卡词草稿，请确认后再生成图片序列。',
  dialectLocalApplied: '网络增强不可用，已用本地高置信词典生成可编辑草稿。',
  dialectTimeoutLocalApplied: '网络转换超时，已用本地高置信词典生成可编辑草稿。',
  dialectRateLimitedLocalApplied:
    '增强服务请求较多，已用本地高置信词典生成可编辑草稿。',
  dialectMonthlyQuotaLocalApplied:
    '本月增强服务额度已用完，已用本地高置信词典生成可编辑草稿。',
  dialectNoChange: '没有发现可安全自动转换的词，请直接人工修改原文。',
  voiceTranscriptNeedsReview: '请核对识别文字，再转成图片。',
  dialectRestoreSource: '恢复原识别文字',
  dialectAudioUpload: '粤语录音识别',
  dialectAudioTitle: '上传粤语录音',
  dialectAudioPrivacy:
    '录音会发送到当前配置的粤语识别服务，仅用于本次转文字；CBoard 不保存录音，外部提供方会按其服务规则处理。',
  dialectAudioChoose:
    '选择 MP3、M4A、AAC、WAV、PCM、AMR 或 OGG Opus（不超过 3 MiB、60 秒）',
  dialectAudioConsent: '我同意本次录音发送到服务端和外部语音提供方进行识别',
  dialectAudioSubmit: '发送并识别',
  dialectAudioReading: '识别中...',
  dialectAudioApplied:
    '粤语识别原文已填入，请人工修改或转图卡词，再手动生成图片序列。',
  dialectAudioNoText: '没有识别到语音，请换一段更清晰的录音。',
  dialectAudioLoginRequired:
    '登录后可使用服务端粤语识别，当前仍可手工输入或尝试浏览器语音。',
  dialectAudioUnavailable:
    '服务端尚未配置粤语识别，当前仍可手工输入或尝试浏览器语音。',
  dialectAudioFailed: '粤语录音识别暂时不可用，录音没有写入沟通记录。',
  dialectAudioTimeout: '粤语录音识别超时，原输入已保留，请稍后重试或手工输入。',
  dialectAudioRateLimited:
    '粤语识别请求较多，请稍后重试；当前仍可手工输入或尝试浏览器语音。',
  dialectAudioMonthlyQuota:
    '本月增强服务额度已用完；当前仍可手工输入或尝试浏览器语音。',
  imageOcr: '图片识字',
  imageOcrTitle: '从图片提取文字',
  imageOcrPrivacy:
    '所选图片会发送到当前配置的识字服务，仅用于本次文字识别；服务端不会保存原图。',
  imageOcrChoose:
    '拍照或从相册选择 JPEG、PNG 或 WebP 图片（不超过 2 MiB，最多填入 120 字草稿）',
  imageOcrSubmit: '发送并识别',
  imageOcrReading: '识别中...',
  imageOcrApplied: '识别文字已填入，可继续人工修改后再生成图片序列。',
  imageOcrNoText: '没有识别到文字，请换一张更清晰的图片。',
  imageOcrLoginRequired: '登录后可使用图片识字，当前仍可手工输入文字。',
  imageOcrUnavailable: '服务端尚未配置图片识字，当前仍可手工输入文字。',
  imageOcrFailed: '图片识字暂时不可用，当前仍可手工输入文字。',
  imageOcrTimeout: '图片识字超时，原输入已保留，请稍后重试或手工输入。',
  imageOcrRateLimited: '图片识字请求较多，请稍后重试；当前仍可手工输入文字。',
  imageOcrMonthlyQuota: '本月增强服务额度已用完；当前仍可手工输入文字。',
  resetInput: '重新输入',

  emptyPreview: '无',
  missingLabel: '缺词提示',
  fullscreen: '全屏给 TA 看',
  shareReceiverImage: '分享图片序列',
  recentHistoryTitle: '最近历史',
  historyHint: '表达与接收都会记录',
  noHistory: '还没有本地历史。',
  replaceSymbol: '替换图片',
  searchPlaceholder: '搜索标签或同义词',
  close: '关闭',
  fullscreenTitle: '大字给 TA 看',
  attributionLabel: '图片来源与许可',
  replaceAction: '换图',
  insertAction: '后加图片',
  insertSymbol: '在此项后添加图片',
  sourceBoard: '来源板',
  moveLeft: '左移',
  moveRight: '右移',
  remove: '删除',
  unmatched: '还没有图',

  voiceUnavailable: '当前环境不支持浏览器语音输入，请使用文字输入。',
  segmentationLabel: '分开或合并词语',
  segmentationHint:
    '用 / 分开词语，改好后点应用。',
  applySegmentation: '应用并重新配图',
  segmentationRequired: '请至少保留一个词语。',
  segmentationApplied: '已重新配图。',
  segmentationNeedsReview: '还有词没有图，可以手动选图。',
  aiResegment: 'AI 优化分词',
  aiResegmenting: 'AI 分词中...',
  aiLoginRequired: '登录后可使用 AI 增强，当前结果仍可人工修改。',
  aiUnavailable: '服务端尚未配置 AI，当前结果仍可人工修改。',
  aiFailed: 'AI 服务暂时不可用，当前结果仍可人工修改。',
  aiTimeout: 'AI 分词请求超时，当前结果已保留，可继续人工修改或稍后重试。',
  aiRateLimited: 'AI 增强请求较多，请稍后重试；当前结果仍可人工修改。',
  aiMonthlyQuota: '本月 AI 增强额度已用完，当前结果仍可人工修改。',
  aiNoImprovement: 'AI 建议未完整保留原文，已保留当前结果。',
  aiPictureRegression: 'AI 分词会丢掉已有的正确图卡，已保留当前结果。',
  aiReviewChanged: '图序已更新，已保留当前结果。',
  aiApplied: 'AI 分词已应用，可以继续人工确认。',
  aiNeedsReview: 'AI 分词已应用，请继续处理未匹配词。',
  feedbackQuestion: '你明白了吗？',
  feedbackUnderstood: '明白了',
  feedbackNotUnderstood: '没明白',
  feedbackRepeatRequested: '再说一次',
  feedbackSavedUnderstood: '患者反馈：已理解。',
  feedbackSavedNotUnderstood: '患者反馈：未理解，请继续修改图片序列。',
  feedbackSavedRepeat: '患者请求再说一次。',
  feedbackSaveFailed: '患者反馈未能保存，仍可继续沟通。',
  receiverDraftRestored: '已恢复上次的配图。',
  learnFromCorrections: '提交本次人工换图和删除供审核',
  learnFromCorrectionsHint: '家人确认后，下次会用这张图。',
  expressHistoryLabel: '表达',
  receiveHistoryLabel: '接收'
};

function getCatalogItemDisplayLabel(item) {
  return (item && (item.displayLabel || (item.tile && item.tile.label))) || '';
}


function getAiFailureMessage(error, copy) {
  const limitScope = getCommunicationEnhancementLimitScope(error);
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.month) {
    return copy.aiMonthlyQuota;
  }
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.minute) {
    return copy.aiRateLimited;
  }
  if (
    error?.code !== 'AI_REQUEST_RESULT_UNKNOWN' &&
    isCommunicationRequestTimeoutError(error)
  ) {
    return copy.aiTimeout || copy.aiFailed;
  }
  if (isCommunicationAiFallbackError(error)) {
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

function getOcrFailureMessage(error, copy) {
  const limitScope = getCommunicationEnhancementLimitScope(error);
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.month) {
    return copy.imageOcrMonthlyQuota;
  }
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.minute) {
    return copy.imageOcrRateLimited;
  }
  if (isCommunicationRequestTimeoutError(error)) {
    return copy.imageOcrTimeout || copy.imageOcrFailed;
  }
  if (
    error?.response?.data?.code ||
    error?.response?.data?.error?.code ||
    error?.data?.code
  )
    return careErrorMessage(error);
  const status = error && error.response && Number(error.response.status);
  if (status === 401 || status === 403) return copy.imageOcrLoginRequired;
  if (status === 503) return copy.imageOcrUnavailable;
  return copy.imageOcrFailed;
}

function getDialectAudioFailureMessage(error, copy) {
  const limitScope = getCommunicationEnhancementLimitScope(error);
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.month) {
    return copy.dialectAudioMonthlyQuota;
  }
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.minute) {
    return copy.dialectAudioRateLimited;
  }
  if (isCommunicationRequestTimeoutError(error)) {
    return copy.dialectAudioTimeout || copy.dialectAudioFailed;
  }
  if (
    error?.response?.data?.code ||
    error?.response?.data?.error?.code ||
    error?.data?.code
  )
    return careErrorMessage(error);
  const status = error && error.response && Number(error.response.status);
  if (status === 401 || status === 403) {
    return copy.dialectAudioLoginRequired;
  }
  if (status === 503) return copy.dialectAudioUnavailable;
  if (status === 422) return copy.dialectAudioNoText;
  return copy.dialectAudioFailed;
}

function getOnDeviceSpeechStatusText(status, copy) {
  if (status === 'available') return copy.onDeviceSpeechAvailable;
  if (status === 'downloadable') return copy.onDeviceSpeechDownloadable;
  if (status === 'downloading') return copy.onDeviceSpeechDownloading;
  if (status === 'unavailable') return copy.onDeviceSpeechUnavailable;
  if (status === 'checking') return copy.onDeviceSpeechChecking;
  if (status === 'installing') return copy.onDeviceSpeechInstalling;
  return copy.onDeviceSpeechError;
}

function getOnDeviceSpeechActionLabel(status, copy) {
  if (status === 'downloadable') return copy.onDeviceSpeechInstall;
  if (status === 'checking') return copy.onDeviceSpeechChecking;
  if (status === 'installing' || status === 'downloading') {
    return copy.onDeviceSpeechInstalling;
  }
  return copy.onDeviceSpeechCheck;
}

function HistoryRow({ item, copy, onView, onViewSource, record }) {
  const title =
    item.direction === 'express'
      ? item.sentence || item.labels.join('')
      : item.inputText || item.labels.join('');

  return (
    <div
      className="CommunicationSupportPanel__historyRow"
      data-record-id={record && record.id}
      data-repair-of-record-id={record && record.repairOfRecordId}
      data-session-id={record && record.sessionId}
      data-repair-source-session-id={record && record.repairSourceSessionId}
    >
      <div className="CommunicationSupportPanel__historyTitle">{title}</div>
      <div className="CommunicationSupportPanel__meta">
        {item.direction === 'express'
          ? copy.expressHistoryLabel
          : copy.receiveHistoryLabel}{' '}
        {item.direction === 'express' && `· ${item.labels.join(' / ')}`}
      </div>
      {onView && (
        <Button onClick={onView} color="primary">
          查看确认快照
        </Button>
      )}
      {onViewSource && (
        <Button onClick={onViewSource} color="primary">
          查看更正前快照
        </Button>
      )}
    </div>
  );
}

HistoryRow.propTypes = {
  item: PropTypes.shape({
    direction: PropTypes.string.isRequired,
    sentence: PropTypes.string,
    inputText: PropTypes.string,
    labels: PropTypes.arrayOf(PropTypes.string).isRequired
  }).isRequired,
  copy: PropTypes.object.isRequired,
  onView: PropTypes.func,
  onViewSource: PropTypes.func,
  record: PropTypes.object
};

function MatchRow({
  match,
  repairTarget,
  onJumpBoard,
  onMoveLeft,
  onMoveRight,
  onDelete,
  onInsert,
  onSwap,
  onKeepText,
  onPersonPick,
  operationKey,
  candidates = [],
  existingSuggestions = [],
  preferPhoto = false,
  onCandidatePick,
  onExistingReuse,
  onQuickUploadMissing,
  onQuickGenerateMissing,
  quickGenerateBusy,
  onCancelQuickGenerate,
  quickFillStatus,
  composedPictogramClient,
  onAdoptComposedPictogram,
  copy
}) {
  const [quickUploadOpen, setQuickUploadOpen] = useState(false);
  const [quickUploadLoading, setQuickUploadLoading] = useState(false);
  const [autoComposeOpen, setAutoComposeOpen] = useState(false);
  const hasMatch = Boolean(match.tile);
  const grammarText =
    !hasMatch &&
    !match.personalReference &&
    isGrammaticalFunctionWord(match.token);
  const matchedLabel = getCatalogItemDisplayLabel(match.tile);
  const showQuickFill = !hasMatch && !grammarText && Boolean(onQuickUploadMissing);

  return (
    <div className="CommunicationSupportPanel__matchRow" data-repair-target={repairTarget ? 'true' : undefined}>
      <div className="CommunicationSupportPanel__matchMain">
        <div className="CommunicationSupportPanel__matchPreview"
          data-tile-id={hasMatch && !match.tile.textOnly ? match.tile.id : undefined}>
          {hasMatch && match.tile.textOnly ? (
            <span className="CommunicationSupportPanel__textReference">
              <PatientVisualIcon kind="textCard" size={28} />
              <span>{match.token}</span>
            </span>
          ) : hasMatch ? (
            <Symbol
              localOnly
              className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--preview"
              image={match.tile.tile.image}
              mediaType={match.tile.tile.mediaType}
              video={match.tile.tile.video}
              keyPath={match.tile.tile.keyPath}
              label={matchedLabel}
              labelpos="Below"
            />
          ) : grammarText ? (
            <span className="CommunicationSupportPanel__textReference">
              <PatientVisualIcon kind="textCard" size={28} />
              <span>{match.token}</span>
            </span>
          ) : (
            <div className="CommunicationSupportPanel__missingPreview">
              <PatientVisualIcon kind="textCard" size={28} />
              <span>{match.token}</span>
            </div>
          )}
        </div>
        <div className="CommunicationSupportPanel__matchText">
          <span className="CommunicationSupportPanel__token">
            {match.token}
          </span>
          <span
            className={
              hasMatch
                ? 'CommunicationSupportPanel__status CommunicationSupportPanel__status--ok'
                : 'CommunicationSupportPanel__status CommunicationSupportPanel__status--miss'
            }
          >
            {hasMatch
              ? match.tile.textOnly
                ? isReceiverPunctuation(match.token)
                  ? '原文标点'
                  : '暂用文字'
                : matchedLabel
              : grammarText
              ? '保留原词，无需搜图'
              : copy.unmatched}
          </span>
        </div>
      </div>
      {repairTarget !== false && <div className="CommunicationSupportPanel__matchActions">
        {candidates.length > 0 && (
          <div role="group" aria-label={`${match.token}的已有图卡候选`}>
            {candidates.map(candidate => (
              <Button
                key={candidate.sourceId}
                onClick={() => onCandidatePick(match.id, candidate.item)}
              >
                <Symbol
                  localOnly
                  image={candidate.item.tile.image}
                  label={candidate.item.displayLabel}
                  labelpos="Below"
                  className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--preview"
                />
                {candidate.item.displayLabel} ·{' '}
                {
                  {
                    equivalent: '等义候选',
                    narrower: '更具体',
                    broader: '较宽泛',
                    related: '相关'
                  }[candidate.relation]
                }{' '}
                · {candidate.hint}
              </Button>
            ))}
          </div>
        )}
        {repairTarget === undefined && hasMatch && !match.tile.textOnly && (
          <ImageRepairControls
            tile={match.tile.tile}
            operationKey={operationKey}
            onChoose={() => onSwap(match.id)}
            onKeepText={() => onKeepText(match.id)}
            onAdopt={tile =>
              onPersonPick(match.id, repairCatalogImage(match.tile, tile))
            }
          />
        )}
        {!hasMatch &&
          match.personCandidates &&
          match.personCandidates.length > 0 && (
            <div
              className="CommunicationSupportPanel__personChoices"
              role="group"
              aria-label={`确认${match.token}指谁`}
            >
              <span>请确认“{match.token}”指谁：</span>
              {match.personCandidates.map(candidate => (
                <Button
                  key={candidate.id}
                  onClick={() => onPersonPick(match.id, candidate)}
                >
                  <Symbol
                    className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--preview"
                    image={candidate.tile.image}
                    label={candidate.displayLabel}
                    labelpos="Below"
                  />
                  {candidate.displayLabel} · {candidate.boardName}
                </Button>
              ))}
            </div>
          )}
        {showQuickFill && (
          <>
            {existingSuggestions.length > 0 && onExistingReuse && (
              <div
                className="CommunicationSupportPanel__existingReuse"
                data-testid="match-row-existing-suggestions"
                role="group"
                aria-label={`为“${match.token}”优先推荐已有旧图`}
              >
                <span className="CommunicationSupportPanel__existingReuseLabel">
                  已有相似旧图（一键复用免重拍重画）：
                </span>
                <div className="CommunicationSupportPanel__existingReuseChips">
                  {existingSuggestions.map(suggestion => (
                    <Button
                      key={suggestion.id}
                      size="small"
                      variant="outlined"
                      className="CommunicationSupportPanel__existingReuseChip"
                      data-testid="existing-reuse-chip"
                      data-source-scope={suggestion.sourceScope}
                      onClick={() => onExistingReuse(match.id, suggestion)}
                    >
                      <Symbol
                        localOnly
                        image={suggestion.image}
                        label={suggestion.label}
                        labelpos="Below"
                        className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--preview"
                      />
                      <span className="CommunicationSupportPanel__existingReuseMeta">
                        <strong>{suggestion.label}</strong>
                        <span className="CommunicationSupportPanel__existingReuseBadge">
                          {suggestion.sourceBadge}
                        </span>
                      </span>
                    </Button>
                  ))}
                </div>
              </div>
            )}
            <div
              className="CommunicationSupportPanel__missingQuickFill"
              role="group"
              aria-label={`为“${match.token}”原地补图`}
            >
              <Button
                size="small"
                color="primary"
                variant="contained"
                data-prefer-photo={preferPhoto ? 'true' : undefined}
                onClick={() => setQuickUploadOpen(open => !open)}
                disabled={quickUploadLoading}
              >
                {quickUploadOpen
                  ? '收起补图'
                  : preferPhoto
                  ? '拍照/选图（推荐实拍）'
                  : '拍照/选图'}
              </Button>
              {onQuickGenerateMissing && (
                <>
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={Boolean(quickGenerateBusy)}
                    onClick={() => onQuickGenerateMissing(match.token)}
                  >
                    {quickGenerateBusy === match.token ? '正在生成...' : 'AI 生图'}
                  </Button>
                  {quickGenerateBusy === match.token && onCancelQuickGenerate && (
                    <Button
                      size="small"
                      color="secondary"
                      variant="text"
                      onClick={onCancelQuickGenerate}
                    >
                      取消生成
                    </Button>
                  )}
                </>
              )}
              {quickUploadOpen && (
                <div className="CommunicationSupportPanel__missingQuickUpload">
                  <InputImage
                    allowCapture
                    setIsLoadingImage={setQuickUploadLoading}
                    onChange={async (blob, _fileName, _hqBlob, animatedType) => {
                      const ok = await onQuickUploadMissing(
                        match.token,
                        blob,
                        animatedType
                      );
                      if (ok) setQuickUploadOpen(false);
                    }}
                  />
                </div>
              )}
              {quickFillStatus && (
                <span className="CommunicationSupportPanel__hint" role="status">
                  {quickFillStatus}
                </span>
              )}
            </div>
          </>
        )}
        {!hasMatch && (
          <Button size="small" onClick={() => onKeepText(match.id)}>
            保留文字
          </Button>
        )}
        {!hasMatch && !grammarText && (
          <details
            className="CommunicationSupportPanel__missingMoreMenu"
            data-testid="missing-more-menu"
          >
            <summary>更多补图方式</summary>
            <div className="CommunicationSupportPanel__missingMoreBody">
              <Button
                size="small"
                variant="outlined"
                data-testid="try-auto-compose-btn"
                onClick={() => setAutoComposeOpen(open => !open)}
              >
                {autoComposeOpen ? '收起自动拼凑图' : '试试自动拼凑图'}
              </Button>
              {autoComposeOpen && (
                <div
                  className="CommunicationSupportPanel__missingComposePreview"
                  data-testid="auto-compose-preview"
                >
                  {composedPictogramClient ? (
                    <MissingPictogramComposerCard
                      label={match.token}
                      recordId={`compose_${match.id}`}
                      client={composedPictogramClient}
                      onConfirmPictogram={async (runtimePictogram, rawResult) => {
                        if (onAdoptComposedPictogram) {
                          await onAdoptComposedPictogram(
                            match.id,
                            match.token,
                            runtimePictogram,
                            rawResult
                          );
                        }
                        setAutoComposeOpen(false);
                      }}
                      onFallbackTextOnly={() => {
                        setAutoComposeOpen(false);
                        onKeepText(match.id);
                      }}
                    />
                  ) : (
                    <div
                      className="CommunicationSupportPanel__missingComposeFallback"
                      role="status"
                    >
                      <p>
                        「{match.token}」当前未连接本地拼图服务，默认保留文字卡、不会自动替换。可继续拍照/选图或手动保留文字。
                      </p>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => {
                          setAutoComposeOpen(false);
                          onKeepText(match.id);
                        }}
                      >
                        仅使用纯文字卡
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </details>
        )}
        <Button color="primary" size="small" onClick={() => onSwap(match.id)}>
          {copy.replaceAction}
        </Button>
        {repairTarget === undefined && <><Button color="primary" size="small" onClick={() => onInsert(match.id)}>
          {copy.insertAction}
        </Button>
        {hasMatch && match.tile.boardId && (
          <Button
            color="primary"
            size="small"
            onClick={() => onJumpBoard(match.tile.boardId)}
          >
            {copy.sourceBoard}
          </Button>
        )}
        <Button size="small" onClick={() => onMoveLeft(match.id)}>
          {copy.moveLeft}
        </Button>
        <Button size="small" onClick={() => onMoveRight(match.id)}>
          {copy.moveRight}
        </Button>
        <Button size="small" onClick={() => onDelete(match.id)}>
          {copy.remove}
        </Button></>}
      </div>}
    </div>
  );
}

MatchRow.propTypes = {
  onPersonPick: PropTypes.func.isRequired,
  onKeepText: PropTypes.func.isRequired,
  match: PropTypes.shape({
    id: PropTypes.string.isRequired,
    token: PropTypes.string.isRequired,
    matchType: PropTypes.string.isRequired,
    tile: PropTypes.shape({
      boardId: PropTypes.string,
      boardName: PropTypes.string,
      displayLabel: PropTypes.string,
      tile: PropTypes.shape({
        label: PropTypes.string
      })
    })
  }).isRequired,
  onJumpBoard: PropTypes.func.isRequired,
  onMoveLeft: PropTypes.func.isRequired,
  onMoveRight: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  onInsert: PropTypes.func.isRequired,
  onSwap: PropTypes.func.isRequired,
  copy: PropTypes.object.isRequired
};

export default function ReceiverLoopPanel({
  preparationMode = false,
  simplified = false,
  shortPhraseSegmentation,
  externalSaveError = '',
  onConfirmPreparedPhrase,
  onClarificationReply,
  clarificationExamples = null,
  boards,
  intl,
  onJumpBoard,
  initialRecord,
  receiverRecords = [],
  receiverHistoryCorrections = [],
  getHistoryRepairStatus,
  onAppendHistory,
  onCreateDraft,
  onUpdateDraft,
  onConfirmDraft,
  onDiscardResumableRecord,
  onRecordPatientFeedback,
  onRecordAnswer,
  onReadAnswer,
  onRecordCorrection,
  onRecordMissingTokens,
  onReviewMissingToken,
  missingTokenRecords,
  historyItems,
  speech,
  onSpeak,
  onCancelSpeech,
  onEmergency,
  externalEmergencyEntry,
  onOpenClarify,
  aiAvailable,
  aiUnavailableReason,
  onAiResegment,
  aiRequestTimeoutMs,
  mediaRequestTimeoutMs,
  onInferContext,
  contextInferencePolicy,
  dialectNormalizationAvailable,
  onNormalizeDialectText,
  dialectAudioRecognitionAvailable,
  onRecognizeDialectAudio,
  imageOcrAvailable,
  onRecognizeImageText,
  onlineSearchAvailable,
  allowAutomaticOnlineSearch,
  onSearchMissingTokensOnline,
  aiImageGenerationAvailable,
  onGenerateMissingTokenPictogram,
  composedPictogramClient,
  onAdoptComposedPictogram,
  onShareReceiver,
  correctionMemory,
  copyOverrides
}) {
  const clarificationMode = Boolean(onClarificationReply);
  const liveContextOperation = useMemo(
    () =>
      createLiveReceiverOperation({
        requestContext: onInferContext,
        policy: contextInferencePolicy
      }),
    [onInferContext, contextInferencePolicy]
  );
  const copy = { ...DEFAULT_COPY, ...(copyOverrides || {}) };
  const [receiverPrefs, setReceiverPrefs] = useState(loadReceiverPreferences);
  const [sessionLanguageOverride, setSessionLanguageOverride] = useState(null);
  const weakVoiceSafeMode = receiverPrefs.weakVoiceSafeMode;
  const slowSpeechPause = receiverPrefs.slowSpeechPause === true;
  const imageOcrEnabled = receiverPrefs.imageOcrEnabled;
  const isFixedDefaultLangMode =
    receiverPrefs.languagePersistenceMode ===
    RECEIVER_LANGUAGE_PERSISTENCE_MODES.fixedDefault;
  const recognitionLanguage =
    isFixedDefaultLangMode && sessionLanguageOverride
      ? sessionLanguageOverride
      : receiverPrefs.recognitionLanguage;
  const isTempLanguageOverride = Boolean(
    isFixedDefaultLangMode &&
      sessionLanguageOverride &&
      sessionLanguageOverride !== receiverPrefs.recognitionLanguage
  );
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [langMenuClosing, setLangMenuClosing] = useState(false);
  const langMenuCloseTimerRef = useRef(null);
  const langMenuRef = useRef(null);

  const openLangMenu = () => {
    if (langMenuCloseTimerRef.current !== null) {
      window.clearTimeout(langMenuCloseTimerRef.current);
      langMenuCloseTimerRef.current = null;
    }
    setLangMenuClosing(false);
    setShowLangMenu(true);
  };

  const closeLangMenu = () => {
    if (!showLangMenu || langMenuClosing) return;
    if (langMenuCloseTimerRef.current !== null) {
      window.clearTimeout(langMenuCloseTimerRef.current);
      langMenuCloseTimerRef.current = null;
    }
    if (prefersReducedMotion()) {
      setShowLangMenu(false);
      setLangMenuClosing(false);
      return;
    }
    setLangMenuClosing(true);
    langMenuCloseTimerRef.current = window.setTimeout(() => {
      langMenuCloseTimerRef.current = null;
      setShowLangMenu(false);
      setLangMenuClosing(false);
    }, BOARD_DIALOG_TRANSITION_MS);
  };
  const [restoredReceiverState] = useState(() =>
    restoreReceiverLoopState(initialRecord, boards, { intl })
  );
  const [inputText, setInputText] = useState(() =>
    restoredReceiverState ? restoredReceiverState.inputText : ''
  );
  const [receivePhase, setReceivePhase] = useState(() =>
    restoredReceiverState && restoredReceiverState.reviewItems.length
      ? 'review'
      : 'idle'
  );
  const [reviewItems, setReviewItems] = useState(() =>
    restoredReceiverState ? restoredReceiverState.reviewItems : []
  );
  const [showSwapId, setShowSwapId] = useState(null);
  const [showInsertAfterId, setShowInsertAfterId] = useState(null);
  const [swapQuery, setSwapQuery] = useState('');
  const [showDisplay, setShowDisplay] = useState(false);
  const [displayAnswer, setDisplayAnswer] = useState(null);
  const displayAnswerRef = useRef(null);
  const receiverInputRef = useRef(null);
  const receiverReviewFocusRef = useRef(null);
  const receiverFullscreenRef = useRef(null);
  const receiverRepairTextRef = useRef(null);
  const focusReceiverRepairRef = useRef(false);
  const [historyDisplay, setHistoryDisplay] = useState(null);
  const [assistanceRequest, setAssistanceRequest] = useState(null);
  const assistanceRef = useRef(null);
  const candidatePendingRef = useRef(false);
  const [displayRecordId, setDisplayRecordId] = useState(null);
  const [activeDraft, setActiveDraftState] = useState(() =>
    restoredReceiverState ? initialRecord : null
  );
  const displayConfirmation = useExplicitConfirmation(
    JSON.stringify([
      activeDraft?.id,
      activeDraft?.workspaceId,
      activeDraft?.patientId,
      activeDraft?.sessionId
    ]),
    buildReceiverConfirmationSnapshot(inputText, reviewItems),
    inputText
  );
  const activeDraftRef = useRef(activeDraft);
  const [draftSaveError, setDraftSaveError] = useState('');
  function setActiveDraft(record) {
    setDraftSaveError('');
    activeDraftRef.current = record;
    setActiveDraftState(record);
  }
  const restoringRepairDraft =
    initialRecord?.recordStatus === 'draft' &&
    Boolean(initialRecord.repairOfRecordId);
  const restoringUnresolvedConfirmation =
    initialRecord?.recordStatus === 'confirmed' &&
    initialRecord.patientFeedback === RECEIVER_PATIENT_FEEDBACK.notUnderstood;
  const [repairSource, setRepairSource] = useState(() =>
    restoringRepairDraft
      ? getReceiverRepairSource(initialRecord, receiverRecords)
      : restoringUnresolvedConfirmation
      ? initialRecord
      : null
  );
  const [repairRequested, setRepairRequested] = useState(
    () => restoringRepairDraft || restoringUnresolvedConfirmation
  );
  const [repairEditing, setRepairEditing] = useState(
    () => restoringRepairDraft
  );

  const [repairTargets, setRepairTargets] = useState(null);

  function clearRepair() {
    setRepairTargets(null);
    setRepairSource(null);
    setRepairRequested(false);
    setRepairEditing(false);
  }
  const [showPartnerGuidance, setShowPartnerGuidance] = useState(true);
  const [storedShortPhrasePref, setStoredShortPhrasePref] = useState(
    () => loadCommunicationMethodPreferences().shortPhraseSegmentation === true
  );
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncMethodPref = () => {
      setStoredShortPhrasePref(
        loadCommunicationMethodPreferences().shortPhraseSegmentation === true
      );
    };
    window.addEventListener(
      COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
      syncMethodPref
    );
    return () => {
      window.removeEventListener(
        COMMUNICATION_METHOD_PREFERENCES_CHANGED_EVENT,
        syncMethodPref
      );
    };
  }, []);
  const effectiveShortPhraseSegmentation =
    typeof shortPhraseSegmentation === 'boolean'
      ? shortPhraseSegmentation
      : storedShortPhrasePref;
  const [startSegmented, setStartSegmented] = useState(false);
  const [clarifySuspendedDisplay, setClarifySuspendedDisplay] = useState(false);
  const [displayRestoreSnapshot, setDisplayRestoreSnapshot] = useState(null);
  const clarifiedDisplayRef = useRef(null);
  useLayoutEffect(() => {
    const clarification = clarifiedDisplayRef.current;
    if (showDisplay && !clarifySuspendedDisplay &&
        clarification?.pendingConfirmation && clarification.id === displayRecordId) {
      // The confirmation scope and snapshot now refer to the restored record.
      clarification.pendingConfirmation = false;
      confirmDisplayOriginal();
    }
  });
  const [careSharePreview, setCareSharePreview] = useState(null);
  const [carePrivateSelections, setCarePrivateSelections] = useState([]);
  const [carePrivatePolicy, setCarePrivatePolicy] = useState(
    loadExternalSharePrivateMediaPolicy
  );

  useEffect(() => {
    const syncPolicy = event => {
      setCarePrivatePolicy(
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
  const [isCareSharing, setIsCareSharing] = useState(false);
  const [careShareNotice, setCareShareNotice] = useState('');
  const [showWechatExport, setShowWechatExport] = useState(false);
  const careShareGenRef = useRef(0);
  const careSharePendingRef = useRef(false);
  const inputComposingRef = useRef(false);
  const pendingComposeMatchRef = useRef(null);
  const displayOpeningRef = useRef(false);
  const [segmentationDraft, setSegmentationDraft] = useState(() =>
    restoredReceiverState
      ? formatCommunicationSegmentation(
          restoredReceiverState.segmentation.segments
        )
      : ''
  );
  useEffect(
    () => {
      if (showDisplay || !repairRequested || !focusReceiverRepairRef.current)
        return;
      // Material UI restores the previous dialog trigger during the same commit.
      const timer = window.setTimeout(() => {
        focusReceiverRepairRef.current = false;
        receiverRepairTextRef.current?.focus();
      }, 0);
      return () => window.clearTimeout(timer);
    },
    [repairRequested, showDisplay]
  );
  useEffect(
    () => {
      const trigger = receiverReviewFocusRef.current;
      if (receivePhase !== 'review' || !trigger) return;
      receiverReviewFocusRef.current = null;
      const active = document.activeElement;
      const container = trigger.closest('.MuiDialog-container');
      // The outer receiver dialog takes focus when the matching button is disabled.
      if (
        active === trigger ||
        active === document.body ||
        active === container
      ) {
        receiverFullscreenRef.current?.focus();
      }
    },
    [receivePhase]
  );
  const [, setRestoredLinguisticsLoaded] = useState(isLinguisticSupportLoaded);
  useEffect(() => {
    if (!restoredReceiverState || isLinguisticSupportLoaded()) return;
    let current = true;
    loadLinguisticSupport().then(ready => {
      if (current && ready) setRestoredLinguisticsLoaded(true);
    });
    return () => { current = false; };
  }, [restoredReceiverState]);
  const [reviewNotice, setReviewNotice] = useState(() => {
    if (!restoredReceiverState) return '';
    return initialRecord && initialRecord.recordStatus === 'confirmed'
      ? copy.feedbackSavedNotUnderstood
      : copy.receiverDraftRestored;
  });
  const [learnFromCorrections, setLearnFromCorrections] = useState(true);
  const [isAiResegmenting, setIsAiResegmenting] = useState(false);
  const [pendingAiSuggestion, setPendingAiSuggestion] = useState(null);
  const [preferOnDeviceSpeech, setPreferOnDeviceSpeech] = useState(false);
  const [dialectSourceText, setDialectSourceText] = useState('');
  const [asrSuggestions, setAsrSuggestions] = useState([]);
  const [correctionOriginText, setCorrectionOriginText] = useState('');
  const pendingCaretRef = useRef(null);
  const localBoardHotwords = useMemo(() => extractBoardHotwords(boards), [
    boards
  ]);
  const [isDialectNormalizing, setIsDialectNormalizing] = useState(false);
  const [showDialectAudioDialog, setShowDialectAudioDialog] = useState(false);
  const [dialectAudioFile, setDialectAudioFile] = useState(null);
  const [dialectAudioConsent, setDialectAudioConsent] = useState(false);
  const [dialectAudioNotice, setDialectAudioNotice] = useState('');
  const [isDialectAudioRecognizing, setIsDialectAudioRecognizing] = useState(
    false
  );
  const [showOcrDialog, setShowOcrDialog] = useState(false);
  const [ocrImage, setOcrImage] = useState(null);
  const [isOcrReading, setIsOcrReading] = useState(false);
  const [ocrSourceText, setOcrSourceText] = useState('');
  const [inputNotice, setInputNotice] = useState('');
  const [automaticOnlineSearch, setAutomaticOnlineSearch] = useState(
    loadAutoOnlineSearchPreference
  );
  const [automaticSearchNotice, setAutomaticSearchNotice] = useState('');
  const [quickGeneratingToken, setQuickGeneratingToken] = useState('');
  const [quickFillNotices, setQuickFillNotices] = useState({});
  const [quickGeneratedCandidate, setQuickGeneratedCandidate] = useState(null);
  const quickGenAbortRef = useRef(null);
  const missingToolsRef = useRef(null);

  function updateAutomaticOnlineSearch(enabled) {
    const next = Boolean(enabled);
    setAutomaticOnlineSearch(next);
    saveAutoOnlineSearchPreference(next);
  }

  useEffect(
    () => () => {
      if (quickGenAbortRef.current) {
        quickGenAbortRef.current.abort();
        quickGenAbortRef.current = null;
      }
    },
    []
  );

  function resolveOrCreateMissingRecord(token) {
    const normalized = normalizeMissingTokenText(token);
    const existing = (missingTokenRecords || []).find(
      item => item && item.normalizedToken === normalized
    );
    if (existing) return existing;
    if (typeof onRecordMissingTokens !== 'function') return null;
    try {
      const created = onRecordMissingTokens(
        { tokens: [token], rawText: inputText, scene: 'receiver' },
        false
      );
      if (Array.isArray(created)) {
        return (
          created.find(item => item && item.normalizedToken === normalized) ||
          null
        );
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  function setQuickFillNotice(token, message) {
    const key = normalizeMissingTokenText(token);
    setQuickFillNotices(current => ({ ...current, [key]: message }));
  }

  async function handleQuickUploadMissing(token, blob, animatedType) {
    if (!onReviewMissingToken || !blob) return false;
    try {
      const record = resolveOrCreateMissingRecord(token);
      if (!record) {
        setQuickFillNotice(token, '未创建缺图记录，请稍后重试。');
        return false;
      }
      const image = await readPersonalImageBlob(blob);
      const isGif =
        animatedType === 'image/gif' ||
        String(blob?.type || '').toLowerCase() === 'image/gif' ||
        /^data:image\/gif;/i.test(String(image || ''));
      const pictogram = buildDevicePrivateRuntimePictogram({
        recordId: record.id,
        label: record.normalizedToken || token,
        image,
        ...(isGif ? { mediaType: 'gif' } : {})
      });
      if (!pictogram) {
        setQuickFillNotice(token, '图片格式无法保存，请重试。');
        return false;
      }
      const saved = onReviewMissingToken(record.id, {
        status: 'resolved',
        resolvedPictogramId: pictogram.id,
        resolvedPictogram: pictogram,
        source: 'device-private',
        reviewedByCaregiver: true
      });
      if (!saved) {
        setQuickFillNotice(token, '补图保存失败，请重试。');
        return false;
      }
      setQuickFillNotice(token, `已补好“${token}”${isGif ? '（动图）' : ''}。`);
      return true;
    } catch (_) {
      setQuickFillNotice(token, '图片读取失败，请重新拍照或选图。');
      return false;
    }
  }

  function handleCancelQuickGenerate() {
    if (quickGenAbortRef.current) {
      quickGenAbortRef.current.abort();
      quickGenAbortRef.current = null;
    }
    const token = quickGeneratingToken;
    setQuickGeneratingToken('');
    if (token) setQuickFillNotice(token, '已取消 AI 生图，可改用拍照或选图。');
  }

  async function handleQuickGenerateMissing(token) {
    if (
      !onReviewMissingToken ||
      !aiImageGenerationAvailable ||
      typeof onGenerateMissingTokenPictogram !== 'function'
    ) {
      setQuickFillNotice(token, '登录后可使用 AI 生图，当前可直接拍照或选图。');
      return;
    }
    const record = resolveOrCreateMissingRecord(token);
    if (!record) {
      setQuickFillNotice(token, '未创建缺图记录，请稍后重试。');
      return;
    }
    if (quickGenAbortRef.current) quickGenAbortRef.current.abort();
    const controller =
      typeof AbortController === 'function' ? new AbortController() : null;
    quickGenAbortRef.current = controller;
    const timeoutMs = resolveCommunicationRequestTimeout(
      mediaRequestTimeoutMs,
      DEFAULT_COMMUNICATION_MEDIA_TIMEOUT_MS
    );
    setQuickGeneratingToken(token);
    setQuickGeneratedCandidate(null);
    setQuickFillNotice(token, '');
    try {
      const result = await onGenerateMissingTokenPictogram(
        { label: record.normalizedToken || token, libraryStatus: 'missing' },
        { timeout: timeoutMs, ...(controller ? { signal: controller.signal } : {}) }
      );
      if (controller?.signal?.aborted) return;
      if (result?.visualReview === 'blocked') {
        setQuickFillNotice(token, '生成图可能表达错误含义，已拦截，请改用拍照或选图。');
        return;
      }
      const image = await readPersonalImageBlob(result.blob);
      const pictogram = buildAiGeneratedRuntimePictogram({
        recordId: record.id,
        generationId: result.generationId,
        label: record.normalizedToken || token,
        image,
        provider: result.provider,
        model: result.model
      });
      if (!pictogram) {
        setQuickFillNotice(token, 'AI 生成结果无效，请重试或改用拍照/选图。');
        return;
      }
      setQuickGeneratedCandidate({
        recordId: record.id,
        token,
        pictogram,
        provider: result.provider,
        model: result.model
      });
    } catch (error) {
      if (
        controller?.signal?.aborted ||
        error?.name === 'AbortError' ||
        error?.code === 'ERR_CANCELED'
      ) {
        setQuickFillNotice(token, '已取消 AI 生图，可改用拍照或选图。');
      } else if (
        isCommunicationRequestTimeoutError(error) ||
        /timeout/i.test(String(error?.message || ''))
      ) {
        setQuickFillNotice(
          token,
          `AI 生图超时（${Math.max(1, Math.round(timeoutMs / 1000))} 秒），请重试或改用拍照/选图。`
        );
      } else {
        setQuickFillNotice(token, 'AI 生图失败，请改用拍照或选图。');
      }
    } finally {
      if (quickGenAbortRef.current === controller) quickGenAbortRef.current = null;
      setQuickGeneratingToken('');
    }
  }

  function confirmQuickGeneratedCandidate() {
    if (!quickGeneratedCandidate || !onReviewMissingToken) return;
    const saved = onReviewMissingToken(quickGeneratedCandidate.recordId, {
      status: 'resolved',
      resolvedPictogramId: quickGeneratedCandidate.pictogram.id,
      resolvedPictogram: quickGeneratedCandidate.pictogram,
      source: 'device-private',
      reviewedByCaregiver: true
    });
    if (saved) {
      setQuickFillNotice(
        quickGeneratedCandidate.token,
        `已采用“${quickGeneratedCandidate.token}”的 AI 图符。`
      );
      setQuickGeneratedCandidate(null);
    } else {
      setQuickFillNotice(quickGeneratedCandidate.token, '保存失败，请重试。');
    }
  }

  function openMissingTools() {
    const tools = missingToolsRef.current;
    if (!tools) return;
    tools.open = true;
    tools.querySelector('summary')?.focus();
  }
  const pendingMatchTimerRef = useRef(null);
  const matchGenerationRef = useRef(0);
  const matchBoardsRef = useRef(boards);
  matchBoardsRef.current = boards;
  const aiGenerationRef = useRef(0);
  const aiContextRef = useRef(null);
  const dialectGenerationRef = useRef(0);
  const dialectAudioGenerationRef = useRef(0);
  const ocrGenerationRef = useRef(0);
  const mountedRef = useRef(true);
  const asyncTimeoutsRef = useRef(new Set());
  const restoredGapsRecordedRef = useRef(false);
  const preparationUpdateRef = useRef(onUpdateDraft);
  preparationUpdateRef.current = onUpdateDraft;

  useEffect(
    () => {
      if (
        !preparationMode ||
        !preparationUpdateRef.current ||
        !activeDraftRef.current
      )
        return;
      try {
        setActiveDraft(
          preparationUpdateRef.current(
            activeDraftRef.current,
            buildReceiverHistoryEntry(inputText, reviewItems)
          )
        );
      } catch (_) {
        setDraftSaveError('准备草稿保存失败，请保留当前页面并重试。');
      }
    },
    [preparationMode, inputText, reviewItems]
  );

  useEffect(
    () => {
      if (
        preparationMode ||
        restoredGapsRecordedRef.current ||
        !onRecordMissingTokens
      )
        return;
      restoredGapsRecordedRef.current = true;
      if (
        !restoredReceiverState ||
        !initialRecord ||
        initialRecord.recordStatus !== 'draft'
      )
        return;
      const tokens = restoredReceiverState.missingTokens.filter(
        token =>
          !missingTokenRecords.some(record => record.normalizedToken === token)
      );
      if (tokens.length) {
        try {
          onRecordMissingTokens({
            tokens,
            rawText: restoredReceiverState.inputText,
            scene: 'receiver',
            skipStuckWordStats: true
          });
        } catch (error) {
          /* A queue write failure must not prevent local review. */
        }
      }
    },
    [
      restoredReceiverState,
      initialRecord,
      missingTokenRecords,
      onRecordMissingTokens
    ]
  );

  useEffect(
    () => {
      const previous = aiContextRef.current;
      if (previous && !equals(previous.boards, boards)) {
        liveContextOperation.cancel();
        matchGenerationRef.current += 1;
        assistanceRef.current = null;
        setAssistanceRequest(null);
        setReceivePhase(phase => (phase === 'matching' ? 'idle' : phase));
      }
      aiContextRef.current = {
        inputText,
        reviewItems,
        boards,
        segmentationDraft
      };
      // A cloud refresh can recreate identical boards while a paid result is
      // arriving. Only changed board content invalidates that result.
      if (
        previous &&
        previous.inputText === inputText &&
        previous.reviewItems === reviewItems &&
        previous.segmentationDraft === segmentationDraft &&
        equals(previous.boards, boards)
      ) {
        return;
      }
      aiGenerationRef.current += 1;
      setIsAiResegmenting(false);
      setPendingAiSuggestion(null);
    },
    [inputText, reviewItems, boards, segmentationDraft, liveContextOperation]
  );

  useEffect(() => {
    const syncPrefs = event => {
      setReceiverPrefs(event?.detail || loadReceiverPreferences());
      setSessionLanguageOverride(null);
    };
    window.addEventListener(RECEIVER_PREFERENCES_CHANGED_EVENT, syncPrefs);
    return () => {
      window.removeEventListener(RECEIVER_PREFERENCES_CHANGED_EVENT, syncPrefs);
    };
  }, []);

  useEffect(() => {
    if (!showLangMenu || langMenuClosing) return undefined;
    const handleOutside = event => {
      if (langMenuRef.current && !langMenuRef.current.contains(event.target)) {
        closeLangMenu();
      }
    };
    const handleEsc = event => {
      if (event.key === 'Escape') closeLangMenu();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [showLangMenu, langMenuClosing]);

  useEffect(() => {
    const asyncTimeouts = asyncTimeoutsRef.current;
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      assistanceRef.current = null;
      if (preparationMode && onCancelSpeech) onCancelSpeech();
      matchGenerationRef.current += 1;
      aiGenerationRef.current += 1;
      dialectGenerationRef.current += 1;
      dialectAudioGenerationRef.current += 1;
      ocrGenerationRef.current += 1;
      asyncTimeouts.forEach(timeoutId => clearTimeout(timeoutId));
      asyncTimeouts.clear();
      if (pendingMatchTimerRef.current !== null) {
        window.clearTimeout(pendingMatchTimerRef.current);
      }
      if (langMenuCloseTimerRef.current !== null) {
        window.clearTimeout(langMenuCloseTimerRef.current);
        langMenuCloseTimerRef.current = null;
      }
    };
  }, []);

  const tileCatalog = useMemo(
    () => buildCommunicationTileCatalog(boards, intl),
    [boards, intl]
  );

  useEffect(
    () => {
      setReceivePhase(phase => (phase === 'matching' ? 'idle' : phase));
      return () => {
        matchGenerationRef.current += 1;
        liveContextOperation.cancel();
      };
    },
    [liveContextOperation]
  );

  // Match the existing mini-program refresh path: confirming a cached image
  // updates this review immediately, without regenerating words or losing edits.
  useEffect(
    () => {
      setReviewItems(current => {
        const next = applyMissingTokenResolutions(
          current,
          filterMissingTokenResolutionsByCorrectionMemory(
            missingTokenRecords,
            correctionMemory
          ),
          tileCatalog,
          inputText
        );
        return next.every((item, index) => item === current[index])
          ? current
          : next;
      });
    },
    [missingTokenRecords, correctionMemory, tileCatalog, inputText]
  );

  const swapResults = useMemo(
    () => {
      const query = swapQuery.trim();

      if (!query) {
        return tileCatalog.slice(0, 16);
      }

      return tileCatalog
        .filter(item => {
          return (
            item.labels.some(label => label.indexOf(query) >= 0) ||
            item.synonyms.some(synonym => synonym.indexOf(query) >= 0)
          );
        })
        .slice(0, 24);
    },
    [swapQuery, tileCatalog]
  );

  const missingTokens = useMemo(() => getReceiverMissingTokens(reviewItems), [
    reviewItems
  ]);

  const receiveOutputPreview = useMemo(
    () => {
      return buildReceiverOutputPreview(reviewItems);
    },
    [reviewItems]
  );

  const speechState = speech || null;
  const isSenseVoiceSpeech = Boolean(speechState && speechState.isSenseVoice);
  const hasDetectedDialectText = useMemo(
    () =>
      !preparationMode && hasLocalDialectNormalization(inputText, 'cantonese'),
    [inputText, preparationMode]
  );
  const effectiveInputNotice =
    inputNotice || (hasDetectedDialectText ? copy.cantoneseDetectedNotice : '');
  const isListening = Boolean(speechState && speechState.isListening);
  const speechError = speechState ? speechState.error : '';
  const speechDraftFallback =
    speechState && typeof speechState.lastInterimDraft === 'string'
      ? speechState.lastInterimDraft.trim()
      : '';
  function focusReceiverKeyboard(seedText) {
    if (isListening) {
      speechState?.stopListening?.();
    }
    if (typeof seedText === 'string' && seedText.trim() && !inputText.trim()) {
      handleInputTextChange(seedText.trim());
    }
    window.setTimeout(() => {
      const node = receiverInputRef.current;
      if (node && typeof node.focus === 'function') {
        node.focus();
        const len = String(node.value || '').length;
        if (typeof node.setSelectionRange === 'function') {
          try {
            node.setSelectionRange(len, len);
          } catch (_) {
            // Ignore selection errors on unsupported inputs.
          }
        }
      }
    }, 0);
  }
  const speechAudioLevel =
    speechState && Number.isFinite(speechState.audioLevel)
      ? Math.min(1, Math.max(0, speechState.audioLevel))
      : 0;
  const speechAudioLevelPercent = Math.round(speechAudioLevel * 100);
  const onDeviceSpeechStatus = speechState
    ? speechState.onDeviceStatus
    : 'unsupported';
  const onDeviceSpeechReady =
    onDeviceSpeechStatus === 'available' &&
    (!speechState.onDeviceLanguage ||
      speechState.onDeviceLanguage === recognitionLanguage);

  useEffect(
    () => {
      if (!onDeviceSpeechReady) setPreferOnDeviceSpeech(false);
    },
    [onDeviceSpeechReady]
  );

  function invalidatePendingMatch() {
    liveContextOperation.cancel();
    matchGenerationRef.current += 1;
    aiGenerationRef.current += 1;
    setIsAiResegmenting(false);

    if (pendingMatchTimerRef.current !== null) {
      window.clearTimeout(pendingMatchTimerRef.current);
      pendingMatchTimerRef.current = null;
    }

    return matchGenerationRef.current;
  }

  function closeSymbolPicker() {
    setShowSwapId(null);
    setShowInsertAfterId(null);
    setSwapQuery('');
  }

  async function openReviewForText(text, keyboardMatchButton, speechConcepts) {
    const generation = matchGenerationRef.current;
    const epoch = currentImageOperationEpoch();
    const scope = getCommunicationStorageScopeKey();
    const isCurrent = () =>
      generation === matchGenerationRef.current &&
      scope === getCommunicationStorageScopeKey() &&
      epoch === currentImageOperationEpoch() &&
      equals(boards, matchBoardsRef.current);
    const linguisticSupportReady = isLinguisticSupportLoaded() || await loadLinguisticSupport();
    if (!isCurrent()) return;
    const options = { intl, missingTokenRecords, correctionMemory, isCurrent };
    let result =
      !speechConcepts?.length && !preparationMode && typeof onInferContext === 'function'
        ? await liveContextOperation.run(text, boards, options)
        : buildReceiverLoopState(text, boards, options);
    if (!result || !isCurrent()) return;
    const guarded = applyPrivateTokenProtection(result, text, boards, options);
    if (guarded && isCurrent()) {
      result = guarded;
    }
    setReviewItems(result.reviewItems);
    setSegmentationDraft(
      formatCommunicationSegmentation(
        result.segmentation && result.segmentation.length
          ? result.segmentation
          : result.reviewItems.map(item => item.token)
      )
    );
    setReviewNotice(
      speechConcepts?.length
        ? `语音概念建议（请核对原话）：${speechConcepts.join('、')}`
        : !linguisticSupportReady ? '词库暂未加载，请核对原话；可重新匹配。'
        : result.contextInference?.status === 'unavailable' ? '本地结果' : ''
    );
    receiverReviewFocusRef.current = keyboardMatchButton || null;
    setReceivePhase('review');
    closeSymbolPicker();

    // Public bundled images only. Cache failures must not block text review.
    if (typeof window !== 'undefined' && window.caches) {
      prepareSelectedPackagedImages(result.reviewItems, { isCurrent }).catch(() => {});
    }

    if (result.missingTokens.length && onRecordMissingTokens) {
      try {
        const automatic = allowAutomaticOnlineSearch && automaticOnlineSearch;
        setAutomaticSearchNotice('');
        const search = onRecordMissingTokens(
          {
            tokens: result.missingTokens,
            rawText: result.inputText || String(text || '').trim(),
            scene: 'receiver'
          },
          automatic
        );
        if (search && typeof search.then === 'function') {
          setAutomaticSearchNotice('正在查找补图建议…');
          search
            .then(({ foundCount, incomplete, hasMore }) => {
              if (isCurrent())
                setAutomaticSearchNotice(
                  foundCount
                    ? '已找到补图建议，请核对后选用。'
                    : hasMore
                    ? '还有候选，可继续查下一批。'
                    : incomplete
                    ? '联网查图未完成，可重试或保留原词。'
                    : '暂时没有找到合适的图，可保留原词。'
                );
            })
            .catch(() => {
              if (isCurrent())
                setAutomaticSearchNotice('联网查图未完成，可重试或保留原词。');
            });
        }
      } catch (error) {
        // Vocabulary-gap evidence must not block the receiver flow.
      }
    }

    if (onCreateDraft) {
      try {
        const entry = withReceiverRepair(
          buildReceiverHistoryEntry(text, result.reviewItems),
          repairSource
        );
        const current = activeDraftRef.current;
        setActiveDraft(
          current && current.recordStatus === 'draft' && onUpdateDraft
            ? onUpdateDraft(current, entry)
            : onCreateDraft(entry)
        );
      } catch (error) {
        setDraftSaveError('本机草稿保存失败，请保留当前页面并重试。');
      }
    }
  }

  function scheduleReviewForText(text, keyboardMatchButton, speechConcepts) {
    const normalizedText = String(text || '');

    if (!normalizedText.trim()) {
      return;
    }

    const generation = invalidatePendingMatch();
    if (Array.from(normalizedText.trim()).length > MAX_RECEIVER_TEXT_LENGTH) {
      setInputNotice(
        '一次说一句（最多 80 字），更方便 TA 看图。建议分成两句说，已保留完整原文，不会截断。'
      );
      setReceivePhase('idle');
      return;
    }

    setReceivePhase('matching');
    const scope = getCommunicationStorageScopeKey();

    pendingMatchTimerRef.current = window.setTimeout(() => {
      if (matchGenerationRef.current !== generation || scope !== getCommunicationStorageScopeKey()) {
        return;
      }

      pendingMatchTimerRef.current = null;
      openReviewForText(normalizedText, keyboardMatchButton, speechConcepts).catch(() => {
        if (matchGenerationRef.current !== generation) return;
        setInputNotice('匹配未完成，原文已保留。请重试。');
        setReceivePhase('idle');
      });
    }, 30);
  }

  function handleInputTextChange(nextText, options = {}) {
    if (repairTargets) return;
    if (nextText !== inputText && displayConfirmation.current().confirmation) {
      displayConfirmation.send('WITHDRAW_CONFIRMATION');
      onCancelSpeech?.();
    }
    if (onCancelSpeech) onCancelSpeech();
    aiGenerationRef.current += 1;
    dialectGenerationRef.current += 1;
    dialectAudioGenerationRef.current += 1;
    ocrGenerationRef.current += 1;
    invalidatePendingMatch();
    if (repairRequested) setRepairEditing(true);
    setInputText(nextText);
    if (!nextText.trim()) {
      setDialectSourceText('');
      setCorrectionOriginText('');
    } else if (!options.preserveCorrectionOrigin) {
      setCorrectionOriginText('');
    }
    setAsrSuggestions([]);
    setInputNotice('');
    setReviewItems([]);
    setSegmentationDraft('');
    setReviewNotice('');
    setReceivePhase('idle');
    setDisplayRecordId(null);
    closeSymbolPicker();
    try {
      if (!nextText.trim() && !preparationMode) {
        if (activeDraft && onDiscardResumableRecord)
          onDiscardResumableRecord(activeDraft.id, { expected: activeDraft });
        setActiveDraft(null);
      } else {
        const entry = withReceiverRepair(
          buildReceiverHistoryEntry(nextText, []),
          repairSource
        );
        if (
          activeDraft &&
          activeDraft.recordStatus === 'draft' &&
          onUpdateDraft
        )
          setActiveDraft(onUpdateDraft(activeDraft, entry));
        else if (onCreateDraft) setActiveDraft(onCreateDraft(entry));
      }
    } catch (_) {
      setDraftSaveError('本机草稿保存失败，请保留当前页面并重试。');
    }
  }

  function handleMatch(event) {
    const keyboardMatchButton =
      !preparationMode && !clarificationMode && event?.detail === 0
        ? event.currentTarget
        : null;
    if (inputComposingRef.current) {
      pendingComposeMatchRef.current = { keyboardMatchButton };
      return;
    }
    scheduleReviewForText(inputText, keyboardMatchButton);
  }

  const meaning = buildReceiverMeaningAssessment(inputText, reviewItems);
  const originalReviewOrder = restoreReceiverReviewOrder(
    inputText,
    reviewItems
  );
  const unresolvedNegation = meaning.unresolvedMeaningItems.find(
    item => item.role === '否定'
  );
  const fallbackCatalog = useMemo(
    () => buildCommunicationTileCatalog(defaultBoards.advanced, intl),
    [intl]
  );
  const personalImagePreferences = useMemo(() => {
    try {
      return loadPersonalImagePreferences();
    } catch (_) {
      return [];
    }
  }, [boards, missingTokenRecords]);
  const meaningKey = JSON.stringify([
    inputText,
    reviewItems,
    currentImageOperationEpoch()
  ]);
  const meaningKeyRef = useRef(meaningKey);
  meaningKeyRef.current = meaningKey;
  useEffect(
    () => {
      assistanceRef.current = null;
      setAssistanceRequest(null);
    },
    [meaningKey]
  );

  function cancelAssistance() {
    assistanceRef.current = null;
    setAssistanceRequest(null);
  }

  function confirmAssistance() {
    if (
      assistanceRef.current !== meaningKeyRef.current ||
      displayOpeningRef.current
    )
      return;
    const nextItems = prepareReceiverAssistedItems(reviewItems);
    if (clarificationMode) {
      const unresolved = new Set(
        meaning.unresolvedMeaningItems.map(item => item.itemId)
      );
      cancelAssistance();
      handleOpenDisplay(
        nextItems.reduce(
          (items, item) =>
            unresolved.has(item.id)
              ? retainReceiverReviewItemAsText(items, item.id)
              : items,
          nextItems
        ),
        true
      );
      return;
    }
    try {
      const entry = withReceiverRepair(
        buildReceiverHistoryEntry(inputText, nextItems),
        repairSource
      );
      const current = activeDraftRef.current;
      // Redisplay must preserve the existing confirmation and its snapshots.
      const sameConfirmed =
        current &&
        current.recordStatus === 'confirmed' &&
        (!repairSource ||
          (current.repairOfRecordId || '') ===
            (entry.repairOfRecordId || '')) &&
        receiverDraftContentSignature(current) ===
          receiverDraftContentSignature(entry);
      const saved = sameConfirmed
        ? current
        : current && current.recordStatus === 'draft'
        ? onUpdateDraft && onUpdateDraft(current, entry)
        : onCreateDraft && onCreateDraft(entry);
      if (!saved) throw new Error('draft unavailable');
      setActiveDraft(saved);
      setReviewItems(nextItems);
      cancelAssistance();
      handleOpenDisplay(nextItems, true);
    } catch (_) {
      setDraftSaveError('辅助展示草稿未保存，请重试；原内容仍保留。');
    }
  }

  function handleOpenDisplay(displayItems = reviewItems, assisted = false) {
    if (displayOpeningRef.current) return;
    if (
      clarificationMode &&
      !receiverReviewMatchesSource(inputText, displayItems)
    ) {
      setReviewNotice('图序与原话不一致。请修改上方原话后重新配图。');
      return;
    }
    if (
      preparationMode &&
      displayItems.some(isUnverifiedManualReceiverPicture)
    ) {
      setReviewNotice('所选图卡尚未核对为等义，请换图或保留原词后再保存。');
      return;
    }
    if (
      !preparationMode &&
      !assisted &&
      buildReceiverMeaningAssessment(inputText, displayItems).requiresAssistance
    ) {
      assistanceRef.current = meaningKey;
      setAssistanceRequest(meaningKey);
      if (onCancelSpeech) onCancelSpeech();
      return;
    }
    setStartSegmented(Boolean(effectiveShortPhraseSegmentation));
    if (displayItems.some(item => !item.tile)) {
      setReviewNotice('请先处理未匹配词，避免输出时遗漏原意。');
      return;
    }
    const outputItems = buildReceiverOutputPreview(displayItems);

    if (!outputItems.length) {
      return;
    }

    displayOpeningRef.current = true;
    const historyEntry = withReceiverRepair(
      buildReceiverHistoryEntry(inputText, displayItems),
      repairSource
    );
    if (clarificationMode) {
      try {
        onClarificationReply(historyEntry);
        setReviewNotice('已在上方展示这句回问。');
      } catch (_) {
        setReviewNotice('这句回问未能保存，原话和图序已保留，请重试。');
      } finally {
        displayOpeningRef.current = false;
      }
      return;
    }
    if (preparationMode) {
      try {
        if (onConfirmPreparedPhrase) onConfirmPreparedPhrase(historyEntry);
      } finally {
        displayOpeningRef.current = false;
      }
      return;
    }
    const request = confirmDisplayOriginal(displayItems);
    if (!request) {
      displayOpeningRef.current = false;
      return;
    }

    let confirmedRecord = null;

    const currentDraft = activeDraftRef.current;
    if (
      currentDraft &&
      currentDraft.recordStatus === 'draft' &&
      onConfirmDraft
    ) {
      try {
        confirmedRecord = onConfirmDraft(currentDraft, historyEntry);
        if (!confirmedRecord) throw new Error('confirmation unavailable');
        setActiveDraft(confirmedRecord);
        // The history keeps the repair link. Subsequent input starts its own draft.
        clearRepair();
      } catch (error) {
        displayOpeningRef.current = false;
        setDraftSaveError('确认记录尚未保存，请重试；原内容仍保留。');
        return;
      }
    } else if (currentDraft && currentDraft.recordStatus === 'confirmed') {
      confirmedRecord = currentDraft;
    } else if (onAppendHistory) {
      try {
        onAppendHistory(historyEntry);
      } catch (_) {
        displayOpeningRef.current = false;
        setDraftSaveError('确认记录尚未保存，请重试；原内容仍保留。');
        return;
      }
    }

    // The receiver display owns this sequence. Only the explicit send action
    // may replace the shared board output used by the patient's expression.
    setDisplayRecordId(
      confirmedRecord && confirmedRecord.id ? confirmedRecord.id : null
    );
    displayAnswerRef.current = confirmedRecord?.receiverAnswer || null;
    setDisplayAnswer(displayAnswerRef.current);
    setShowDisplay(true);
    if (!assisted) handleReplayDisplay(request);
  }

  function confirmDisplayOriginal(items = reviewItems) {
    const snapshot = buildReceiverConfirmationSnapshot(inputText, items);
    let expected = displayConfirmation.state;
    if (expected !== displayConfirmation.current()) return null;
    if (
      !displayConfirmation.matches(snapshot) ||
      expected.status === CONFIRMATION_STATUS.rejected
    ) {
      expected = displayConfirmation.send(
        'UPDATE_INPUT_OR_CANDIDATES',
        {
          snapshot
        },
        expected
      );
    }
    const candidateId = 'receiver-original';
    displayConfirmation.send('FOCUS_CANDIDATE', { candidateId }, expected);
    const confirmed = displayConfirmation.send(
      'EXPLICIT_CONFIRM',
      {
        candidateId,
        confirmedAt: Date.now()
      },
      expected
    );
    const request = { ...confirmed.confirmation, trigger: 'explicit' };
    return assertCanExecuteConfirmedOutput(confirmed, request).allowed
      ? request
      : null;
  }

  function handleReceiverAnswer(value) {
    if (!showDisplay || !displayRecordId || !onRecordAnswer) return false;
    if (value.rejected) {
      displayAnswerRef.current = { rejected: true, answers: {} };
      setDisplayAnswer(displayAnswerRef.current);
      displayConfirmation.send('REJECT_ALL');
      invalidatePendingMatch();
      dialectGenerationRef.current += 1;
      dialectAudioGenerationRef.current += 1;
      ocrGenerationRef.current += 1;
      speech?.stopListening?.();
      onCancelSpeech?.();
    }
    try {
      const saved = onRecordAnswer(displayRecordId, value);
      if (!saved) return false;
      displayAnswerRef.current = saved;
      setDisplayAnswer(saved);
      if (activeDraftRef.current?.id === displayRecordId)
        setActiveDraft({ ...activeDraftRef.current, receiverAnswer: saved });
      return true;
    } catch (_) {
      return false;
    }
  }

  function handleConfirmDisplayPlayback() {
    if (displayAnswerRef.current?.rejected) return;
    const request = confirmDisplayOriginal();
    if (request) handleReplayDisplay(request);
  }

  function handleCloseDisplay() {
    displayOpeningRef.current = false;
    setClarifySuspendedDisplay(false);
    setDisplayRestoreSnapshot(null);
    clarifiedDisplayRef.current = null;
    displayConfirmation.send('WITHDRAW_CONFIRMATION');
    if (onCancelSpeech) {
      onCancelSpeech();
    }
    setShowDisplay(false);
    setDisplayRecordId(null);
  }

  function handleReplayDisplay(
    request = {
      ...displayConfirmation.state.confirmation,
      trigger: 'explicit'
    }
  ) {
    const clarification = clarifiedDisplayRef.current;
    const text = (clarification?.id === displayRecordId ? clarification.text : inputText).trim();
    if (
      !text ||
      !onSpeak ||
      displayAnswerRef.current?.rejected ||
      !assertCanExecuteConfirmedOutput(displayConfirmation.current(), request)
        .allowed
    )
      return false;
    onCancelSpeech?.();
    onSpeak(text, () => {});
    return true;
  }

  function handleReplayRepairOriginal() {
    const text = repairSource?.inputText?.trim();
    if (!text || !onSpeak) return;
    const state = confirmDirectOutput({
      inputText: text,
      candidates: [
        { id: 'repair-original', text, presentedFields: HIGH_RISK_FIELDS }
      ]
    });
    if (
      !assertCanExecuteConfirmedOutput(state, {
        ...state.confirmation,
        trigger: 'explicit'
      }).allowed
    )
      return;
    onCancelSpeech?.();
    onSpeak(text, () => {});
  }

  function handleShareConfirmedReceiver(items, options) {
    const request = {
      ...displayConfirmation.state.confirmation,
      trigger: 'explicit'
    };
    const isCurrent = () =>
      options.isCurrent() &&
      !displayAnswerRef.current?.rejected &&
      assertCanExecuteConfirmedOutput(displayConfirmation.current(), request)
        .allowed;
    if (
      !isCurrent() ||
      options.speechText !== inputText ||
      !equals(items, buildReceiverOutputPreview(reviewItems)) ||
      !canShareExpression(options.speechText)
    ) {
      return { ok: false, message: '请确认完整原句后再分享。' };
    }
    return onShareReceiver(items, { ...options, isCurrent });
  }

  function invalidateCaregiverShare() {
    careShareGenRef.current += 1;
    careSharePendingRef.current = false;
    setCareSharePreview(null);
    setCarePrivateSelections([]);
    setIsCareSharing(false);
  }

  useEffect(() => {
    invalidateCaregiverShare();
    setCareShareNotice('');
    return () => {
      careShareGenRef.current += 1;
      careSharePendingRef.current = false;
    };
  }, [inputText, reviewItems, receivePhase]);

  function isCaregiverShareCurrent(preview) {
    return Boolean(
      preview &&
        mountedRef.current &&
        receivePhase === 'review' &&
        preview.speechText === inputText &&
        preview.generation === careShareGenRef.current &&
        equals(preview.items, receiveOutputPreview)
    );
  }

  const carePreviewCurrent = isCaregiverShareCurrent(careSharePreview);
  const careProjectedItems = carePreviewCurrent
    ? carePrivatePolicy ===
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.replaceWithPublic
      ? applyExternalSharePrivateMediaPolicy(receiveOutputPreview, {
          policy: carePrivatePolicy
        }).items
      : projectReceiverShareItems(
          receiveOutputPreview,
          carePrivatePolicy ===
            EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.allowPrivate
            ? receiveOutputPreview
                .map((item, idx) =>
                  getReceiverShareImageKind(item) === 'private' ? idx : -1
                )
                .filter(idx => idx >= 0)
            : carePrivateSelections
        )
    : [];

  function openCaregiverSharePreview() {
    if (!receiveOutputPreview.length || careSharePendingRef.current) return;
    invalidateCaregiverShare();
    const activePolicy = loadExternalSharePrivateMediaPolicy();
    setCarePrivatePolicy(activePolicy);
    setCarePrivateSelections(
      activePolicy === EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.allowPrivate
        ? receiveOutputPreview
            .map((item, idx) =>
              getReceiverShareImageKind(item) === 'private' ? idx : -1
            )
            .filter(idx => idx >= 0)
        : []
    );
    setCareShareNotice('');
    setCareSharePreview({
      items: receiveOutputPreview,
      speechText: inputText,
      generation: careShareGenRef.current
    });
  }

  async function handleCaregiverShare(destination) {
    if (
      typeof onShareReceiver !== 'function' ||
      careSharePendingRef.current ||
      !carePreviewCurrent
    ) {
      return;
    }
    if (!canShareExpression(inputText)) {
      setCareShareNotice('请确认完整原句后再分享。');
      return;
    }
    const itemsSnapshot = receiveOutputPreview;
    const previewSnapshot = careSharePreview;
    const request = confirmDisplayOriginal(reviewItems);
    if (!request) {
      setCareShareNotice('请确认完整原句后再分享。');
      return;
    }
    let attemptActive = true;
    const isCurrent = () =>
      attemptActive &&
      isCaregiverShareCurrent(previewSnapshot) &&
      assertCanExecuteConfirmedOutput(displayConfirmation.current(), request)
        .allowed;
    careSharePendingRef.current = true;
    setIsCareSharing(true);
    setCareShareNotice('正在生成可分享图片…');
    try {
      const effectivePrivateIndices =
        carePrivatePolicy ===
        EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.allowPrivate
          ? itemsSnapshot
              .map((item, idx) =>
                getReceiverShareImageKind(item) === 'private' ? idx : -1
              )
              .filter(idx => idx >= 0)
          : carePrivatePolicy ===
            EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.askEachTime
          ? carePrivateSelections
          : [];
      const permission = effectivePrivateIndices.length
        ? createReceiverSharePermission(
            itemsSnapshot,
            effectivePrivateIndices,
            destination,
            isCurrent
          )
        : undefined;
      const result = await onShareReceiver(itemsSnapshot, {
        speechText: inputText,
        isCurrent,
        destination,
        permission,
        privatePolicy: carePrivatePolicy
      });
      if (!isCurrent()) return;
      setCareShareNotice(result?.message || '未能分享图片。可重试或下载。');
      if (result?.ok || result?.cancelled) invalidateCaregiverShare();
    } catch (_) {
      if (isCurrent()) setCareShareNotice('未能分享图片。可重试或下载。');
    } finally {
      if (isCurrent()) {
        careSharePendingRef.current = false;
        setIsCareSharing(false);
      }
      attemptActive = false;
    }
  }

  function handleFeedbackPersistenceFailure(feedback) {
    setReviewNotice(copy.feedbackSaveFailed);
    if (feedback !== RECEIVER_PATIENT_FEEDBACK.repeatRequested) {
      handleCloseDisplay();
    }
    return false;
  }

  function handleScopedRepair(outputIndices, event) {
    const targets = outputIndices && buildReceiverHistoryEntry(inputText, reviewItems)
      .pictogramSequence.flatMap((row, index) =>
        outputIndices.includes(row.preparedOutputIndex) ? [reviewItems[index].id] : []
      );
    invalidatePendingMatch();
    closeSymbolPicker();
    setRepairTargets(targets);
    handlePatientFeedback(RECEIVER_PATIENT_FEEDBACK.notUnderstood, event);
  }

  function handlePatientFeedback(feedback, event) {
    if (feedback === RECEIVER_PATIENT_FEEDBACK.notUnderstood) {
      displayConfirmation.send('WITHDRAW_CONFIRMATION');
      setRepairSource(
        activeDraftRef.current &&
          activeDraftRef.current.recordStatus === 'confirmed'
          ? activeDraftRef.current
          : null
      );
      setRepairRequested(true);
      setRepairEditing(false);
      focusReceiverRepairRef.current = event?.detail === 0;
    } else if (feedback === RECEIVER_PATIENT_FEEDBACK.understood) {
      clearRepair();
    }
    if (!displayRecordId || !onRecordPatientFeedback) {
      return handleFeedbackPersistenceFailure(feedback);
    }

    try {
      const saved = onRecordPatientFeedback(displayRecordId, feedback);
      if (!saved) {
        return handleFeedbackPersistenceFailure(feedback);
      }

      if (feedback === RECEIVER_PATIENT_FEEDBACK.repeatRequested) {
        setReviewNotice(copy.feedbackSavedRepeat);
        return true;
      }
      setReviewNotice(
        feedback === RECEIVER_PATIENT_FEEDBACK.understood
          ? copy.feedbackSavedUnderstood
          : copy.feedbackSavedNotUnderstood
      );
      handleCloseDisplay();
      return true;
    } catch (error) {
      return handleFeedbackPersistenceFailure(feedback);
    }
  }

  function applyRestoredReceiver(restored, record) {
    if (!restored) return false;
    invalidatePendingMatch();
    dialectGenerationRef.current += 1;
    dialectAudioGenerationRef.current += 1;
    ocrGenerationRef.current += 1;
    setPendingAiSuggestion(null);
    if (onCancelSpeech) onCancelSpeech();
    setInputText(restored.inputText);
    setReviewItems(restored.reviewItems);
    setSegmentationDraft(
      formatCommunicationSegmentation(
        restored.reviewItems.map(item => item.token)
      )
    );
    setReceivePhase(restored.reviewItems.length ? 'review' : 'idle');
    setActiveDraft(record);
    closeSymbolPicker();
    return true;
  }

  function applyClarifiedReceiver(record) {
    const restored = restoreReceiverLoopState(record, boards, { intl });
    if (!applyRestoredReceiver(restored, record)) return false;
    displayConfirmation.send('WITHDRAW_CONFIRMATION');
    clearRepair();
    setDisplayRecordId(record.id);
    displayAnswerRef.current = null;
    setDisplayAnswer(null);
    return true;
  }

  function restoreRepairOriginal() {
    if (!repairSource) return false;
    return applyRestoredReceiver(
      restoreReceiverLoopState(repairSource, boards, { intl }),
      repairSource
    );
  }

  function showHistoryRecord(
    record,
    startSegmented = Boolean(effectiveShortPhraseSegmentation)
  ) {
    const playback = buildReceiverHistoryPlayback(
      getEffectiveReceiverHistoryEntry(record, receiverHistoryCorrections),
      record
    );
    let repairStatus = 'unavailable';
    let answer = record.receiverAnswer;
    try {
      repairStatus = getHistoryRepairStatus?.(record.id) || repairStatus;
      if (onReadAnswer) answer = onReadAnswer(record.id);
    } catch (_) {
      /* History can still be read when the repair store is unavailable. */
    }
    setHistoryDisplay({
      record,
      playback,
      answer,
      repairStatus,
      startSegmented,
      archive: false,
      error: '',
      epoch: currentImageOperationEpoch()
    });
  }

  const historyDisplayRef = useRef(historyDisplay);
  historyDisplayRef.current = historyDisplay;

  function replayHistory(display) {
    if (
      !display ||
      historyDisplayRef.current !== display ||
      display.epoch !== currentImageOperationEpoch() ||
      !onSpeak
    )
      return;
    const { playback, record, archive } = display;
    const text = playback.inputText.trim();
    if (!text) return;
    const state = confirmDirectOutput({
      inputText: text,
      scope: [
        record.id,
        record.workspaceId,
        record.personId,
        record.sessionId,
        record.updatedAt
      ],
      sequence: archive ? record.pictogramSequence : playback.sequence,
      candidates: [
        { id: 'history-original', text, presentedFields: HIGH_RISK_FIELDS }
      ]
    });
    if (
      !assertCanExecuteConfirmedOutput(state, {
        ...state.confirmation,
        trigger: 'explicit'
      }).allowed
    )
      return;
    onCancelSpeech?.();
    onSpeak(text, () => {});
  }

  function startHistoryRepair() {
    const { record, playback, epoch } = historyDisplay;
    try {
      if (
        epoch !== currentImageOperationEpoch() ||
        getHistoryRepairStatus?.(record.id) !== 'ready'
      ) {
        throw new Error('请处理当前草稿或在原会话中更正。');
      }
      const saved = onCreateDraft?.(
        withReceiverRepair(
          buildReceiverHistoryEntry(playback.inputText, playback.reviewItems),
          record
        ),
        { fromHistory: true }
      );
      const restored = restoreReceiverLoopState(saved, boards, { intl });
      if (!applyRestoredReceiver(restored, saved))
        throw new Error('更正草稿未能恢复。');
      setRepairSource(record);
      setRepairTargets(null);
      setRepairRequested(true);
      setRepairEditing(true);
      setReviewNotice('已从这条记录开始更正，核对后重新确认。');
      setHistoryDisplay(null);
    } catch (error) {
      setHistoryDisplay(
        current => current && { ...current, error: error.message }
      );
    }
  }

  function startRepair(kind, event) {
    if (!repairSource) return;
    if (onCancelSpeech) onCancelSpeech();
    const current = activeDraftRef.current;
    if (
      !current ||
      current.recordStatus !== 'draft' ||
      current.repairOfRecordId !== repairSource.id
    ) {
      try {
        const draft =
          onCreateDraft &&
          onCreateDraft(
            withReceiverRepair(
              buildReceiverHistoryEntry(inputText, reviewItems),
              repairSource
            )
          );
        if (!draft) throw new Error('draft unavailable');
        setActiveDraft(draft);
      } catch (_) {
        setReviewNotice('修复草稿未保存，原记录仍保留，请检查本机存储后重试。');
        return;
      }
    }
    invalidatePendingMatch();
    setPendingAiSuggestion(null);
    setRepairEditing(true);
    setReviewNotice(
      kind === 'text'
        ? '请在下方手动改说，一次说一个意思；修改后重新确认。'
        : '请使用下方已有换图、补图和排序功能，修改后重新确认。'
    );
    if (kind === 'text' && event?.detail === 0)
      receiverInputRef.current?.focus();
  }

  function cancelRepair() {
    const current = activeDraftRef.current;
    try {
      if (
        current &&
        current.recordStatus === 'draft' &&
        onDiscardResumableRecord &&
        !onDiscardResumableRecord(current.id, { expected: current })
      )
        throw new Error('discard failed');
    } catch (_) {
      setReviewNotice('取消未保存，请重试；原记录仍保留。');
      return;
    }
    if (restoreRepairOriginal()) {
      closeSymbolPicker();
      setRepairTargets(null);
      setRepairEditing(false);
      setReviewNotice('已取消本次修改，原句和原图片仍保留。');
    }
  }

  function reopenRepairOriginal() {
    if (!repairSource || repairEditing) return;
    showHistoryRecord(repairSource, true);
  }

  function persistReceiverEdit(
    action,
    itemId,
    nextItems,
    holdOnFailure = false,
    learn = learnFromCorrections
  ) {
    if (repairTargets && (action !== RECEIVER_CORRECTION_ACTIONS.replace ||
      !repairTargets.includes(itemId))) return false;
    if (repairRequested) setRepairEditing(true);
    aiGenerationRef.current += 1;
    setIsAiResegmenting(false);
    if (!holdOnFailure || clarificationMode) setReviewItems(nextItems);
    if (!holdOnFailure || clarificationMode)
      setSegmentationDraft(
        formatCommunicationSegmentation(nextItems.map(item => item.token))
      );
    if (clarificationMode) return true;

    let draft = activeDraft;
    if ((!draft || draft.recordStatus !== 'draft') && onCreateDraft) {
      try {
        draft = onCreateDraft(
          withReceiverRepair(
            buildReceiverHistoryEntry(inputText, reviewItems),
            repairSource
          )
        );
        setActiveDraft(draft);
      } catch (error) {
        draft = null;
      }
    }

    if (!draft) {
      return false;
    }

    function recordCorrection() {
      if (!onRecordCorrection) return;
      try {
        onRecordCorrection(
          buildReceiverCorrectionFromEdit(
            draft,
            action,
            reviewItems,
            nextItems,
            itemId,
            { isUsedForLearning: learn }
          )
        );
      } catch (error) {
        // Corrections are maintenance data and must not block communication.
      }
    }

    if (!holdOnFailure) recordCorrection();
    if (onUpdateDraft) {
      try {
        const updated = onUpdateDraft(
          draft,
          buildReceiverHistoryEntry(inputText, nextItems)
        );
        if (!updated) throw new Error('draft unavailable');
        setActiveDraft(updated);
        if (holdOnFailure) {
          recordCorrection();
          setReviewItems(nextItems);
          setSegmentationDraft(
            formatCommunicationSegmentation(nextItems.map(item => item.token))
          );
        }
        return true;
      } catch (error) {
        setDraftSaveError('图片修改尚未保存，请保留当前页面并重试。');
        return false;
      }
    }
  }

  function moveReviewItem(itemId, offset) {
    const nextItems = moveReceiverReviewItem(reviewItems, itemId, offset);
    if (nextItems !== reviewItems) {
      persistReceiverEdit(
        RECEIVER_CORRECTION_ACTIONS.reorder,
        itemId,
        nextItems
      );
    }
  }

  function handleRestoreReviewOrder() {
    if (!originalReviewOrder) return;
    const moved = reviewItems.find(
      (item, index) => item !== originalReviewOrder[index]
    );
    const requireSavedDraft = !clarificationMode && Boolean(onUpdateDraft);
    const saved = persistReceiverEdit(
      RECEIVER_CORRECTION_ACTIONS.reorder,
      moved.id,
      originalReviewOrder,
      requireSavedDraft,
      false
    );
    if (saved || !requireSavedDraft) {
      setPendingAiSuggestion(null);
      setReviewNotice('已按原句恢复图序，已选图片都保留。');
    }
  }

  function handleDeleteReviewItem(itemId) {
    persistReceiverEdit(
      RECEIVER_CORRECTION_ACTIONS.delete,
      itemId,
      deleteReceiverReviewItem(reviewItems, itemId)
    );
    if (showSwapId === itemId || showInsertAfterId === itemId) {
      closeSymbolPicker();
    }
  }

  function handleSwapPick(candidate) {
    if (!showSwapId) {
      return;
    }

    persistReceiverEdit(
      RECEIVER_CORRECTION_ACTIONS.replace,
      showSwapId,
      replaceReceiverReviewItem(reviewItems, showSwapId, candidate)
    );
    closeSymbolPicker();
  }

  function applyDialectDraft(result, notice) {
    invalidatePendingMatch();
    setInputText(result.normalizedText);
    setDialectSourceText(result.sourceText);
    setReviewItems([]);
    setSegmentationDraft('');
    setReviewNotice('');
    setReceivePhase('idle');
    setDisplayRecordId(null);
    setInputNotice(notice);
    closeSymbolPicker();
  }

  async function handleNormalizeDialectText() {
    if (Array.from(String(inputText || '').trim()).length > MAX_RECEIVER_TEXT_LENGTH) {
      setInputNotice(
        '一次说一句（最多 80 字），更方便 TA 看图。建议分成两句说，已保留完整原文，不会截断。'
      );
      return;
    }
    const localResult = buildLocalDialectNormalization(inputText, 'cantonese');
    if (!localResult) {
      setInputNotice(copy.dialectNoChange);
      return;
    }

    const request = buildDialectNormalizationRequest({
      text: localResult.sourceText,
      dialect: 'cantonese',
      pictogramVocabulary: tileCatalog.flatMap(item => [
        item.displayLabel,
        ...item.labels,
        ...item.synonyms
      ])
    });
    const generation = dialectGenerationRef.current + 1;
    const scope = getCommunicationStorageScopeKey();
    const isCurrent = () =>
      mountedRef.current &&
      dialectGenerationRef.current === generation &&
      scope === getCommunicationStorageScopeKey();
    const timeoutMs = resolveCommunicationRequestTimeout(
      aiRequestTimeoutMs,
      COMMUNICATION_AI_SOFT_TIMEOUT_MS
    );
    const abortController =
      typeof AbortController === 'function' ? new AbortController() : null;
    let timedOut = false;
    dialectGenerationRef.current = generation;
    setIsDialectNormalizing(true);
    setInputNotice('');

    let result = null;
    let usedServer = false;
    let serverFailureNotice = '';
    if (
      dialectNormalizationAvailable &&
      typeof onNormalizeDialectText === 'function'
    ) {
      try {
        result = normalizeDialectNormalizationResponse(
          await raceWithCommunicationRequestTimeout(
            onNormalizeDialectText(request, {
              isCurrent,
              timeout: timeoutMs,
              ...(abortController ? { signal: abortController.signal } : {})
            }),
            timeoutMs,
            {
              onTimeout: () => {
                try {
                  abortController?.abort();
                } catch (_) {
                  // Ignore abort cleanup failures on timeout.
                }
                if (dialectGenerationRef.current === generation) {
                  timedOut = true;
                  dialectGenerationRef.current += 1;
                }
              },
              registerTimer: id => asyncTimeoutsRef.current.add(id),
              unregisterTimer: id => asyncTimeoutsRef.current.delete(id)
            }
          ),
          {
            sourceText: request.text,
            dialect: request.dialect
          }
        );
        usedServer = Boolean(result);
      } catch (error) {
        if (error?.code === 'AI_REQUEST_CONTEXT_CHANGED') {
          if (dialectGenerationRef.current === generation) {
            setIsDialectNormalizing(false);
          }
          return;
        }
        const limitScope = getCommunicationEnhancementLimitScope(error);
        if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.month) {
          serverFailureNotice = copy.dialectMonthlyQuotaLocalApplied;
        } else if (
          limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.minute
        ) {
          serverFailureNotice = copy.dialectRateLimitedLocalApplied;
        } else if (isCommunicationRequestTimeoutError(error)) {
          serverFailureNotice =
            copy.dialectTimeoutLocalApplied || copy.dialectLocalApplied;
        } else if (
          error?.response?.data?.code ||
          error?.response?.data?.error?.code ||
          error?.data?.code
        ) {
          serverFailureNotice = careErrorMessage(error);
        }
        result = null;
      }
    }

    const activeForTimeout =
      timedOut &&
      mountedRef.current &&
      dialectGenerationRef.current === generation + 1 &&
      scope === getCommunicationStorageScopeKey();
    if (!isCurrent() && !activeForTimeout) return;
    setIsDialectNormalizing(false);
    result = result || localResult;

    if (!result.changed) {
      setDialectSourceText(result.sourceText);
      setInputNotice(copy.dialectNoChange);
      return;
    }

    applyDialectDraft(
      result,
      usedServer
        ? copy.dialectAiApplied
        : serverFailureNotice || copy.dialectLocalApplied
    );
  }

  function closeDialectAudioDialog() {
    dialectAudioGenerationRef.current += 1;
    setShowDialectAudioDialog(false);
    setDialectAudioFile(null);
    setDialectAudioConsent(false);
    setDialectAudioNotice('');
    setIsDialectAudioRecognizing(false);
  }

  async function handleRecognizeDialectAudio() {
    const validation = validateDialectAudioFile(dialectAudioFile);
    if (!validation.valid) {
      setDialectAudioNotice(validation.message);
      return;
    }
    if (!dialectAudioConsent) {
      setDialectAudioNotice('请先确认本次录音上传授权；未授权时录音不会发送。');
      return;
    }
    if (
      !dialectAudioRecognitionAvailable ||
      typeof onRecognizeDialectAudio !== 'function'
    ) {
      setDialectAudioNotice(copy.dialectAudioLoginRequired);
      return;
    }

    const generation = dialectAudioGenerationRef.current + 1;
    const scope = getCommunicationStorageScopeKey();
    const isCurrent = () =>
      mountedRef.current &&
      dialectAudioGenerationRef.current === generation &&
      scope === getCommunicationStorageScopeKey();
    const timeoutMs = resolveCommunicationRequestTimeout(
      mediaRequestTimeoutMs,
      DEFAULT_COMMUNICATION_MEDIA_TIMEOUT_MS
    );
    let timedOut = false;
    dialectAudioGenerationRef.current = generation;
    setIsDialectAudioRecognizing(true);
    setDialectAudioNotice('');

    try {
      const result = normalizeDialectAudioRecognitionResponse(
        await raceWithCommunicationRequestTimeout(
          onRecognizeDialectAudio(dialectAudioFile, {
            isCurrent,
            timeout: timeoutMs
          }),
          timeoutMs,
          {
            onTimeout: () => {
              if (dialectAudioGenerationRef.current === generation) {
                timedOut = true;
                dialectAudioGenerationRef.current += 1;
              }
            },
            registerTimer: id => asyncTimeoutsRef.current.add(id),
            unregisterTimer: id => asyncTimeoutsRef.current.delete(id)
          }
        )
      );
      if (!isCurrent()) return;
      if (!result) {
        setDialectAudioNotice(copy.dialectAudioNoText);
        return;
      }

      invalidatePendingMatch();
      dialectGenerationRef.current += 1;
      setInputText(result.text);
      setOcrSourceText('');
      setDialectSourceText(result.text);
      setReviewItems([]);
      setSegmentationDraft('');
      setReviewNotice('');
      setReceivePhase('idle');
      setDisplayRecordId(null);
      setInputNotice(copy.dialectAudioApplied);
      closeDialectAudioDialog();
    } catch (error) {
      const activeForTimeout =
        timedOut &&
        mountedRef.current &&
        dialectAudioGenerationRef.current === generation + 1 &&
        scope === getCommunicationStorageScopeKey();
      if (
        (isCurrent() || activeForTimeout) &&
        error?.code !== 'AI_REQUEST_CONTEXT_CHANGED'
      ) {
        setDialectAudioNotice(getDialectAudioFailureMessage(error, copy));
      }
    } finally {
      if (
        dialectAudioGenerationRef.current === generation ||
        (timedOut && dialectAudioGenerationRef.current === generation + 1)
      ) {
        setIsDialectAudioRecognizing(false);
      }
    }
  }

  function closeOcrDialog() {
    ocrGenerationRef.current += 1;
    setShowOcrDialog(false);
    setOcrImage(null);
    setIsOcrReading(false);
  }

  async function handleRecognizeImageText() {
    const validation = validateImageTextRecognitionFile(ocrImage);
    if (!validation.valid) {
      setInputNotice(validation.message);
      return;
    }
    if (!imageOcrAvailable || typeof onRecognizeImageText !== 'function') {
      setInputNotice(copy.imageOcrLoginRequired);
      closeOcrDialog();
      return;
    }

    const generation = ocrGenerationRef.current + 1;
    const scope = getCommunicationStorageScopeKey();
    const isCurrent = () =>
      mountedRef.current &&
      ocrGenerationRef.current === generation &&
      scope === getCommunicationStorageScopeKey();
    const timeoutMs = resolveCommunicationRequestTimeout(
      mediaRequestTimeoutMs,
      DEFAULT_COMMUNICATION_MEDIA_TIMEOUT_MS
    );
    let timedOut = false;
    ocrGenerationRef.current = generation;
    setIsOcrReading(true);
    setInputNotice('');

    try {
      const draft = inspectImageTextRecognitionDraft(
        await raceWithCommunicationRequestTimeout(
          onRecognizeImageText(ocrImage, { isCurrent, timeout: timeoutMs }),
          timeoutMs,
          {
            onTimeout: () => {
              if (ocrGenerationRef.current === generation) {
                timedOut = true;
                ocrGenerationRef.current += 1;
              }
            },
            registerTimer: id => asyncTimeoutsRef.current.add(id),
            unregisterTimer: id => asyncTimeoutsRef.current.delete(id)
          }
        )
      );
      if (!isCurrent()) {
        return;
      }
      if (!draft.text) {
        setInputNotice(copy.imageOcrNoText);
        return;
      }

      invalidatePendingMatch();
      setInputText(draft.text);
      setOcrSourceText(draft.text);
      setDialectSourceText('');
      setAsrSuggestions([]);
      setCorrectionOriginText('');
      setReviewItems([]);
      setSegmentationDraft('');
      setReviewNotice('');
      setReceivePhase('idle');
      setDisplayRecordId(null);
      setInputNotice(buildImageTextRecognitionNotice(draft, copy));
      try {
        const entry = withReceiverRepair(
          buildReceiverHistoryEntry(draft.text, []),
          repairSource
        );
        if (
          activeDraft &&
          activeDraft.recordStatus === 'draft' &&
          onUpdateDraft
        )
          setActiveDraft(onUpdateDraft(activeDraft, entry));
        else if (onCreateDraft) setActiveDraft(onCreateDraft(entry));
      } catch (_) {
        setDraftSaveError('本机草稿保存失败，请保留当前页面并重试。');
      }
      closeOcrDialog();
    } catch (error) {
      const activeForTimeout =
        timedOut &&
        mountedRef.current &&
        ocrGenerationRef.current === generation + 1 &&
        scope === getCommunicationStorageScopeKey();
      if (
        (isCurrent() || activeForTimeout) &&
        error?.code !== 'AI_REQUEST_CONTEXT_CHANGED'
      ) {
        setInputNotice(getOcrFailureMessage(error, copy));
      }
    } finally {
      if (
        ocrGenerationRef.current === generation ||
        (timedOut && ocrGenerationRef.current === generation + 1)
      ) {
        setIsOcrReading(false);
      }
    }
  }

  function handleInsertPick(candidate) {
    if (!showInsertAfterId) {
      return;
    }

    const insertedItemId = createReceiverReviewId('review');
    persistReceiverEdit(
      RECEIVER_CORRECTION_ACTIONS.insert,
      insertedItemId,
      insertReceiverReviewItem(reviewItems, showInsertAfterId, candidate, {
        itemId: insertedItemId
      })
    );
    closeSymbolPicker();
  }

  function handleResetReceive() {
    if (preparationMode) {
      handleInputTextChange('');
      return;
    }
    aiGenerationRef.current += 1;
    dialectGenerationRef.current += 1;
    closeDialectAudioDialog();
    closeOcrDialog();
    asyncTimeoutsRef.current.forEach(timeoutId => clearTimeout(timeoutId));
    asyncTimeoutsRef.current.clear();
    invalidatePendingMatch();
    if (isListening && speechState) {
      (speechState.abortListening || speechState.stopListening)();
    }
    if (activeDraft && onDiscardResumableRecord) {
      try {
        onDiscardResumableRecord(activeDraft.id, { expected: activeDraft });
      } catch (error) {
        // Clearing the visible workspace must remain available offline.
      }
    }
    clearRepair();
    setReceivePhase('idle');
    setReviewItems([]);
    setSegmentationDraft('');
    setReviewNotice('');
    setInputText('');
    setOcrSourceText('');
    setDialectSourceText('');
    setAsrSuggestions([]);
    setCorrectionOriginText('');
    setIsDialectNormalizing(false);
    setInputNotice('');
    setShowDisplay(false);
    setActiveDraft(null);
    closeSymbolPicker();
  }

  useEffect(() => {
    if (pendingCaretRef.current == null) return;
    const caret = pendingCaretRef.current;
    pendingCaretRef.current = null;
    const input = receiverInputRef.current;
    if (input && typeof input.setSelectionRange === 'function') {
      const clamped = Math.min(Math.max(0, caret), input.value.length);
      input.setSelectionRange(clamped, clamped);
    }
  }, [inputText]);

  function replaceSelectedSpeechText(word) {
    if (repairTargets || isListening) return;
    const input = receiverInputRef.current;
    if (!input || input.value !== inputText) return;
    const { selectionStart, selectionEnd } = input;
    if (
      selectionStart == null ||
      selectionEnd == null ||
      selectionStart === selectionEnd
    ) {
      setInputNotice('请先在原话中选中要替换的一段。');
      input.focus();
      return;
    }
    const next =
      inputText.slice(0, selectionStart) +
      word +
      inputText.slice(selectionEnd);
    if (next === inputText) {
      input.focus();
      return;
    }
    if (!correctionOriginText) setCorrectionOriginText(inputText);
    pendingCaretRef.current = selectionStart + word.length;
    handleInputTextChange(next, { preserveCorrectionOrigin: true });
    input.focus();
  }

  function restoreCorrectionOrigin() {
    if (!correctionOriginText || repairTargets || isListening) return;
    const original = correctionOriginText;
    setCorrectionOriginText('');
    setAsrSuggestions([]);
    handleInputTextChange(original);
    receiverInputRef.current?.focus();
  }

  async function handleAiResegmentation() {
    if (preparationMode) return;
    if (originalReviewOrder) {
      setPendingAiSuggestion(null);
      setReviewNotice('当前图序与原句不一致。请先按原句恢复图序。');
      return;
    }
    if (!aiAvailable || typeof onAiResegment !== 'function') {
      setReviewNotice(aiUnavailableReason || copy.aiLoginRequired);
      return;
    }
    if (Array.from(String(inputText || '').trim()).length > MAX_RECEIVER_TEXT_LENGTH) {
      setReviewNotice(
        '一次说一句（最多 80 字），更方便 TA 看图。建议分成两句处理，已保留完整原文，不会截断。'
      );
      return;
    }
    if (!validateResegmentSource(inputText)) {
      setReviewNotice('AI 优化支持 1–80 字，请分成两句处理；原文已保留。');
      return;
    }

    const request = buildCommunicationAiResegmentRequest({
      text: inputText,
      reviewItems,
      boards,
      intl
    });
    const reviewKey = meaningKeyRef.current;
    const generation = aiGenerationRef.current + 1;
    const scope = getCommunicationStorageScopeKey();
    const isCurrent = () =>
      mountedRef.current &&
      aiGenerationRef.current === generation &&
      meaningKeyRef.current === reviewKey &&
      scope === getCommunicationStorageScopeKey();
    const timeoutMs = resolveCommunicationRequestTimeout(
      aiRequestTimeoutMs,
      COMMUNICATION_AI_SOFT_TIMEOUT_MS
    );
    const abortController =
      typeof AbortController === 'function' ? new AbortController() : null;
    let timedOut = false;
    aiGenerationRef.current = generation;
    setPendingAiSuggestion(null);
    setIsAiResegmenting(true);
    setReviewNotice('');

    try {
      const requestOptions = {
        isCurrent,
        timeout: timeoutMs,
        ...(abortController ? { signal: abortController.signal } : {})
      };
      const response = await raceWithCommunicationRequestTimeout(
        onAiResegment(request, requestOptions),
        timeoutMs,
        {
          onTimeout: () => {
            try {
              abortController?.abort();
            } catch (_) {
              // Ignore abort cleanup failures on timeout.
            }
            if (aiGenerationRef.current === generation) {
              timedOut = true;
              aiGenerationRef.current += 1;
            }
          },
          registerTimer: id => asyncTimeoutsRef.current.add(id),
          unregisterTimer: id => asyncTimeoutsRef.current.delete(id)
        }
      );
      if (
        !mountedRef.current ||
        aiGenerationRef.current !== generation ||
        scope !== getCommunicationStorageScopeKey()
      ) {
        return;
      }
      if (meaningKeyRef.current !== reviewKey) {
        setReviewNotice(copy.aiReviewChanged);
        return;
      }
      const applied = applyCommunicationAiResegmentation({
        currentReviewItems: reviewItems,
        response,
        text: inputText,
        boards,
        intl,
        missingTokenRecords,
        correctionMemory
      });
      if (!applied.applied) {
        setReviewNotice(
          applied.reason === 'picture-regression'
            ? copy.aiPictureRegression
            : copy.aiNoImprovement
        );
        return;
      }
      setPendingAiSuggestion({ applied, generation, reviewKey });
      setReviewNotice('AI 建议已返回，请比较后选择采用；当前结果尚未改变。');
    } catch (error) {
      const activeForTimeout =
        timedOut &&
        mountedRef.current &&
        aiGenerationRef.current === generation + 1 &&
        meaningKeyRef.current === reviewKey &&
        scope === getCommunicationStorageScopeKey();
      if (
        (isCurrent() || activeForTimeout) &&
        error?.code !== 'AI_REQUEST_CONTEXT_CHANGED'
      ) {
        setReviewNotice(getAiFailureMessage(error, copy));
      }
    } finally {
      if (
        aiGenerationRef.current === generation ||
        (timedOut && aiGenerationRef.current === generation + 1)
      ) {
        setIsAiResegmenting(false);
      }
    }
  }

  function handleAcceptAiSuggestion() {
    if (
      !pendingAiSuggestion ||
      pendingAiSuggestion.generation !== aiGenerationRef.current
    )
      return;
    if (pendingAiSuggestion.reviewKey !== meaningKeyRef.current) {
      setPendingAiSuggestion(null);
      setReviewNotice(copy.aiReviewChanged);
      return;
    }
    const { applied } = pendingAiSuggestion;
    const nextItems = applied.reviewItems;
    const nextMissingTokens = getReceiverMissingTokens(nextItems);
    if (nextMissingTokens.length && onRecordMissingTokens) {
      try {
        onRecordMissingTokens({
          tokens: nextMissingTokens,
          rawText: inputText,
          scene: 'receiver'
        });
      } catch (error) {
        // Optional missing-word recording must not block local editing.
      }
    }
    persistReceiverEdit(
      RECEIVER_CORRECTION_ACTIONS.resegment,
      'segmentation-ai',
      nextItems
    );
    setPendingAiSuggestion(null);
    setReviewNotice(
      applied.quality.needsReview ? copy.aiNeedsReview : copy.aiApplied
    );
  }

  function handleApplySegmentation() {
    const tokens = parseCommunicationSegmentationInput(segmentationDraft);

    if (!tokens.length) {
      setReviewNotice(copy.segmentationRequired);
      return;
    }

    const result = buildReceiverLoopState(inputText, boards, {
      intl,
      preSegmented: tokens,
      missingTokenRecords,
      correctionMemory
    });

    if (result.missingTokens.length && onRecordMissingTokens) {
      try {
        onRecordMissingTokens({
          tokens: result.missingTokens,
          rawText: result.inputText || inputText.trim(),
          scene: 'receiver'
        });
      } catch (error) {
        // Manual correction must remain usable when maintenance storage fails.
      }
    }

    persistReceiverEdit(
      RECEIVER_CORRECTION_ACTIONS.resegment,
      'segmentation',
      result.reviewItems
    );
    setReviewNotice(
      buildReceiverMatchQuality(result.reviewItems).needsReview
        ? copy.segmentationNeedsReview
        : copy.segmentationApplied
    );
  }

  const currentDraftEntry = withReceiverRepair(
    buildReceiverHistoryEntry(inputText, reviewItems),
    repairSource
  );
  const draftSaved = Boolean(
    activeDraft &&
      receiverDraftContentSignature(activeDraft) ===
        receiverDraftContentSignature(currentDraftEntry)
  );
  const retryDraftSave = () => {
    try {
      const current = activeDraftRef.current;
      if (!inputText.trim() && !preparationMode) {
        if (
          current &&
          onDiscardResumableRecord &&
          !onDiscardResumableRecord(current.id, { expected: current })
        )
          throw new Error('discard failed');
        setActiveDraft(null);
        return;
      }
      const saved =
        current && current.recordStatus === 'draft' && onUpdateDraft
          ? onUpdateDraft(current, currentDraftEntry)
          : onCreateDraft && onCreateDraft(currentDraftEntry);
      if (!saved) throw new Error('draft unavailable');
      setActiveDraft(saved);
    } catch (_) {
      setDraftSaveError('本机草稿保存失败，请保留当前页面并重试。');
    }
  };
  return (
    <div
      className={`CommunicationSupportPanel__content${
        !preparationMode && !clarificationMode
          ? ' CommunicationSupportPanel__content--receiver'
          : ''
      }${
        simplified ? ' CommunicationSupportPanel__content--simpleReceiver' : ''
      }`}
    >
      <Dialog
        {...instantBoardDialog}
        open={Boolean(assistanceRequest)}
        onClose={cancelAssistance}
        aria-labelledby="receiver-assistance-title"
      >
        <DialogTitle id="receiver-assistance-title">由伙伴辅助展示</DialogTitle>
        <DialogContent>
          <p>原句：{inputText}</p>
          <p>以下意思尚需解释，保留文字不代表对方已理解：</p>
          <ul>
            {meaning.unresolvedMeaningItems.map((item, index) => (
              <li key={index}>
                {item.token} · {item.explanation || item.role}
              </li>
            ))}
          </ul>
          {reviewItems.some(isUnverifiedManualReceiverPicture) && (
            <p>继续时，未核对为等义的图片将改为保留原词。</p>
          )}
          <p>{RECEIVER_PARTNER_GUIDANCE}</p>
          {draftSaveError && <p role="alert">{draftSaveError}</p>}
        </DialogContent>
        <DialogActions>
          <Button onClick={cancelAssistance}>返回复核</Button>
          <Button onClick={confirmAssistance}>我会辅助解释，继续展示</Button>
        </DialogActions>
      </Dialog>
      <div className={'CommunicationSupportPanel__section' +
        (!preparationMode && !clarificationMode && !repairTargets ? ' ReceiverWorkspace' : '')}>
        {!preparationMode && !clarificationMode && (
          <div className={externalEmergencyEntry
            ? 'CommunicationSupportPanel__rxStickyHead CommunicationSupportPanel__rxStickyHead--inline'
            : 'CommunicationSupportPanel__rxStickyHead'}>
            <div className="CommunicationSupportPanel__rxStickyTitle">
              <PhotoLibraryIcon aria-hidden="true" />
              <span>说一句话，出大图给 TA 看</span>
            </div>
            {!externalEmergencyEntry && typeof onEmergency === 'function' && (
              <button
                type="button"
                data-testid="receiver-sticky-sos"
                className="CommunicationSupportPanel__rxSosBtn"
                aria-label="紧急求助"
                onClick={() => {
                  if (onCancelSpeech) onCancelSpeech();
                  onEmergency();
                }}
              >
                <PatientVisualIcon kind="sos" size={20} />
                <span>求助</span>
              </button>
            )}
          </div>
        )}
        {(!simplified || preparationMode || clarificationMode) && (
          <div className="CommunicationSupportPanel__sectionHeader">
            <h4>{copy.receiveSectionTitle}</h4>
            <span className="CommunicationSupportPanel__hint">
              {copy.receiveHint}
            </span>
          </div>
        )}
        {!simplified && !aiAvailable && aiUnavailableReason && (
          <p role="status">{aiUnavailableReason}</p>
        )}
        {!preparationMode && !clarificationMode && !repairTargets && receivePhase !== 'review' && (
          <section
            className={`CommunicationSupportPanel__rxStageCard${
              isListening
                ? ' is-listening'
                : receivePhase === 'matching'
                ? ' is-converting'
                : ''
            }`}
            aria-live="polite"
          >
            {isListening ? (
              <div className="CommunicationSupportPanel__rxListeningStage">
                {speechState?.audioLevelAvailable ? (
                  <>
                    <div className="CommunicationSupportPanel__audioLevelCopy">
                      <strong>{copy.liveAudioLevel}</strong>
                      <span>{copy.liveAudioPrivacy}</span>
                    </div>
                    <div
                      className="CommunicationSupportPanel__audioBars"
                      role="meter"
                      aria-label={copy.liveAudioLevel}
                      aria-valuemin="0"
                      aria-valuemax="100"
                      aria-valuenow={speechAudioLevelPercent}
                      aria-valuetext={`${speechAudioLevelPercent}%`}
                    >
                      {[0.48, 0.72, 1, 0.84, 0.62, 0.76, 0.5].map(
                        (weight, index) => (
                          <span
                            key={index}
                            aria-hidden="true"
                            className="CommunicationSupportPanel__audioBar"
                            style={{
                              transform: `scaleY(${(
                                0.12 +
                                speechAudioLevel * 0.88 * weight
                              ).toFixed(3)})`
                            }}
                          />
                        )
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div
                      className="CommunicationSupportPanel__rxListeningOrb"
                      aria-hidden="true"
                    >
                      <svg
                        width="30"
                        height="30"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="#0f4c81"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z" />
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                        <path d="M12 19v3" />
                      </svg>
                    </div>
                    <p className="CommunicationSupportPanel__rxListeningCaption">
                      正在听您说话…
                    </p>
                    <span
                      className="CommunicationSupportPanel__audioLevelFallback"
                      role="status"
                    >
                      {copy.liveAudioFallback}
                    </span>
                  </>
                )}
              </div>
            ) : receivePhase === 'matching' ? (
              <div className="CommunicationSupportPanel__rxConvertingStage">
                <div
                  className="CommunicationSupportPanel__rxConvertingRing"
                  aria-hidden="true"
                />
                <p className="CommunicationSupportPanel__rxConvertingCaption">
                  正在识别并出图…
                </p>
                {inputText.trim() && (
                  <p className="CommunicationSupportPanel__rxConvertingQuote">
                    “{inputText.trim()}”
                  </p>
                )}
              </div>
            ) : (
              <div className="CommunicationSupportPanel__rxEmptyStage">
                <ReceiverEmptyAnimation />
              </div>
            )}
          </section>
        )}
        <div className="ReceiverInput">
        {preparationMode && (
          <section aria-label="伙伴提示">
            <Button
              onClick={() => setShowPartnerGuidance(value => !value)}
              aria-expanded={showPartnerGuidance}
            >
              {showPartnerGuidance ? '收起伙伴提示' : '伙伴提示'}
            </Button>
            {showPartnerGuidance && <p>{RECEIVER_PARTNER_GUIDANCE}</p>}
          </section>
        )}
        {repairRequested && (
          <section
            className="CommunicationSupportPanel__repair"
            aria-label="误解修复"
          >
            <h4>换一种方式说明</h4>
            {repairTargets && <p>只调整本人标记的图片。请选标记旁的换图，或用实物和动作解释。</p>}
            <p>
              {repairSource
                ? `原句：${repairSource.inputText}`
                : '原记录不可用；当前草稿仍可继续编辑和确认。'}
            </p>
            <Button
              onClick={() => setShowPartnerGuidance(value => !value)}
              aria-expanded={showPartnerGuidance}
            >
              {showPartnerGuidance ? '收起伙伴提示' : '伙伴提示'}
            </Button>
            {showPartnerGuidance && <p>{RECEIVER_PARTNER_GUIDANCE}</p>}
            <div className="CommunicationSupportPanel__actions">
              <PatientActionButton
                action={PATIENT_ACTION_IDS.replay}
                label="再听原句"
                ariaLabel="再听原句"
                disabled={!repairSource}
                onClick={handleReplayRepairOriginal}
              />
              <PatientActionButton
                action={PATIENT_ACTION_IDS.fullscreen}
                label="一段一段看"
                ariaLabel="重新展示原记录，不新增历史"
                disabled={!repairSource || repairEditing}
                onClick={reopenRepairOriginal}
              />
              <Button
                className="CommunicationSupportPanel__receiverMainAction"
                ref={receiverRepairTextRef}
                onClick={event => startRepair('text', event)}
                disabled={!repairSource || Boolean(repairTargets)}
              >
                我换个说法
              </Button>
              <Button
                onClick={() => startRepair('pictures')}
                disabled={!repairSource}
              >
                调整图片
              </Button>
              {(repairEditing || repairTargets) && repairSource && (
                <PatientActionButton
                  action={PATIENT_ACTION_IDS.undo}
                  label="取消修改"
                  ariaLabel="取消修改并返回原记录"
                  onClick={cancelRepair}
                />
              )}
            </div>
          </section>
        )}
        <div
          className={
            !preparationMode && !clarificationMode
              ? 'CommunicationSupportPanel__rxComposerCard'
              : 'CommunicationSupportPanel__rxComposerPlain'
          }
        >
          {!preparationMode && !clarificationMode && (
            <div
              className="CommunicationSupportPanel__rxComposerHead"
              ref={langMenuRef}
            >
              <label
                htmlFor="receiver-input"
                className="CommunicationSupportPanel__rxComposerTitle"
              >
                对 TA 说的话
              </label>
              <button
                type="button"
                className="CommunicationSupportPanel__rxLangPill"
                data-testid="receiver-lang-pill"
                data-lang-mode={receiverPrefs.languagePersistenceMode}
                data-temp-override={isTempLanguageOverride ? 'true' : 'false'}
                title={
                  isTempLanguageOverride
                    ? '本次临时切换，下次恢复默认语言'
                    : undefined
                }
                aria-haspopup="listbox"
                aria-expanded={showLangMenu && !langMenuClosing}
                aria-controls="receiver-lang-menu"
                onClick={() =>
                  showLangMenu && !langMenuClosing
                    ? closeLangMenu()
                    : openLangMenu()
                }
              >
                <span>{getReceiverLanguageShortLabel(recognitionLanguage)}</span>
                {isTempLanguageOverride && (
                  <span className="CommunicationSupportPanel__rxLangTempTag">
                    本次
                  </span>
                )}
                <span aria-hidden="true">▾</span>
              </button>
              {showLangMenu && (
                <div
                  id="receiver-lang-menu"
                  className={`CommunicationSupportPanel__rxLangMenu${
                    langMenuClosing ? ' is-closing' : ''
                  }`}
                  data-state={langMenuClosing ? 'closing' : 'open'}
                  aria-hidden={langMenuClosing || undefined}
                  role="listbox"
                  aria-label="识别语言偏好"
                >
                  {RECEIVER_LANGUAGE_OPTIONS.map(option => {
                    const selected = recognitionLanguage === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        disabled={langMenuClosing}
                        className={`CommunicationSupportPanel__rxLangOpt${
                          selected ? ' is-selected' : ''
                        }`}
                        onClick={() => {
                          const switched = applyReceiverCornerLanguageSwitch(
                            option.value,
                            receiverPrefs
                          );
                          if (switched.persisted) {
                            setReceiverPrefs(switched.preferences);
                            setSessionLanguageOverride(null);
                          } else {
                            setSessionLanguageOverride(
                              switched.sessionLanguage ===
                                receiverPrefs.recognitionLanguage
                                ? null
                                : switched.sessionLanguage
                            );
                          }
                          closeLangMenu();
                        }}
                      >
                        <span>{option.label}</span>
                        <span aria-hidden="true">{selected ? '✓' : ''}</span>
                      </button>
                    );
                  })}
                  <div
                    className="CommunicationSupportPanel__rxLangModeHint"
                    data-testid="receiver-lang-mode-hint"
                  >
                    {isFixedDefaultLangMode
                      ? '仅本次临时切换，下次恢复默认'
                      : '角标随切随记，已自动保存'}
                  </div>
                </div>
              )}
            </div>
          )}
          <div className="CommunicationSupportPanel__rxInputRow">
            <TextField
              id="receiver-input"
              fullWidth
              label={
                preparationMode || clarificationMode ? '对 TA 说的话' : undefined
              }
              inputRef={receiverInputRef}
              multiline
              minRows={1}
              maxRows={3}
              value={isListening ? speechState.interimText || inputText : inputText}
              variant="outlined"
              placeholder={copy.receivePlaceholder}
              onChange={event => {
                if (!isListening) {
                  handleInputTextChange(event.target.value);
                }
              }}
              inputProps={{
                'aria-label': '对 TA 说的话',
                onKeyDown: event => {
                  if (
                    event.key === 'Enter' &&
                    !event.shiftKey &&
                    !isListening &&
                    !inputComposingRef.current &&
                    !repairTargets &&
                    inputText.trim()
                  ) {
                    event.preventDefault();
                    scheduleReviewForText(inputText);
                  }
                },
                onCompositionStart: () => {
                  inputComposingRef.current = true;
                },
                onCompositionEnd: event => {
                  inputComposingRef.current = false;
                  const committed = event?.currentTarget?.value;
                  if (pendingComposeMatchRef.current) {
                    const pending = pendingComposeMatchRef.current;
                    pendingComposeMatchRef.current = null;
                    const finalValue =
                      typeof committed === 'string' ? committed : inputText;
                    if (typeof committed === 'string' && committed !== inputText) {
                      handleInputTextChange(committed);
                    }
                    scheduleReviewForText(
                      finalValue,
                      pending.keyboardMatchButton
                    );
                  }
                }
              }}
              InputProps={{
                startAdornment:
                  preparationMode || clarificationMode ? (
                    <KeyboardIcon aria-hidden="true" />
                  ) : (
                    undefined
                  ),
                readOnly: isListening || Boolean(repairTargets),
                endAdornment:
                  !preparationMode && !clarificationMode ? (
                    <span className="CommunicationSupportPanel__rxInputRightIcons">
                      {!isListening && !repairTargets && inputText && (
                        <button
                          type="button"
                          className="CommunicationSupportPanel__rxInlineClear"
                          aria-label="清空输入"
                          onClick={handleResetReceive}
                        >
                          <ClearIcon aria-hidden="true" />
                        </button>
                      )}
                      {imageOcrEnabled && !repairTargets && (
                        <button
                          type="button"
                          className="CommunicationSupportPanel__rxOcrCamera"
                          data-testid="receiver-ocr-camera"
                          aria-label="图片识字"
                          title="图片识字"
                          onClick={() => {
                            if (
                              !imageOcrAvailable ||
                              typeof onRecognizeImageText !== 'function'
                            ) {
                              setInputNotice(copy.imageOcrLoginRequired);
                              return;
                            }
                            setInputNotice('');
                            setOcrImage(null);
                            setShowOcrDialog(true);
                          }}
                        >
                          <svg
                            width="22"
                            height="22"
                            viewBox="0 0 24 24"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M4 9V7.5A2.5 2.5 0 0 1 6.5 5H8"
                              stroke="#0f4c81"
                              strokeWidth="2.1"
                              strokeLinecap="round"
                            />
                            <path
                              d="M16 5h1.5A2.5 2.5 0 0 1 20 7.5V9"
                              stroke="#d97706"
                              strokeWidth="2.1"
                              strokeLinecap="round"
                            />
                            <path
                              d="M20 15v1.5a2.5 2.5 0 0 1-2.5 2.5H16"
                              stroke="#146152"
                              strokeWidth="2.1"
                              strokeLinecap="round"
                            />
                            <path
                              d="M8 19H6.5A2.5 2.5 0 0 1 4 16.5V15"
                              stroke="#b91c1c"
                              strokeWidth="2.1"
                              strokeLinecap="round"
                            />
                            <circle cx="12" cy="12" r="3.4" fill="#0f4c81" />
                            <circle cx="16.5" cy="16.5" r="1.4" fill="#146152" />
                          </svg>
                        </button>
                      )}
                    </span>
                  ) : (
                    undefined
                  )
              }}
            />
          </div>
          {!preparationMode &&
            !clarificationMode &&
            !repairTargets &&
            inputText.trim() &&
            !isListening &&
            receivePhase === 'idle' && (
              <div
                className="CommunicationSupportPanel__rxInlineSubmitRow"
                data-testid="receiver-inline-submit-row"
              >
                <Button
                  className="CommunicationSupportPanel__receiverMainAction CommunicationSupportPanel__matchButton CommunicationSupportPanel__matchButton--inline"
                  disableRipple
                  startIcon={
                    <ProgressiveActionIcon
                      kind="generate"
                      size={24}
                      animatedSrc="/action-motion/generate.svg"
                    />
                  }
                  color="primary"
                  variant="contained"
                  onClick={handleMatch}
                  disabled={!inputText.trim() || isListening}
                >
                  {copy.generateSequence}
                </Button>
              </div>
            )}
          {!preparationMode && !clarificationMode && !repairTargets && receivePhase !== 'review' && (
            <div
              className="CommunicationSupportPanel__rxSampleChips"
              role="group"
              aria-label="常见问句示例"
            >
              {CAREGIVER_SAMPLE_QUESTIONS.map(sample => (
                <button
                  key={sample}
                  type="button"
                  className="CommunicationSupportPanel__rxSampleChip"
                  onClick={() => {
                    if (isListening || receivePhase === 'matching') return;
                    handleInputTextChange(sample);
                    scheduleReviewForText(sample);
                  }}
                >
                  {sample}
                </button>
              ))}
            </div>
          )}
          {!preparationMode && !clarificationMode && receivePhase !== 'review' && (
            <div className="CommunicationSupportPanel__rxMetaRow">
              <span className="CommunicationSupportPanel__iconStatus">
                <PatientVisualIcon
                  kind={
                    Array.from(inputText.trim()).length > MAX_RECEIVER_TEXT_LENGTH
                      ? 'warn'
                      : 'textCard'
                  }
                  size={16}
                />
                <span>
                  {Array.from(inputText.trim()).length > MAX_RECEIVER_TEXT_LENGTH
                    ? '内容超过 80 字，建议分成两句说（已保留完整原文，未截断）'
                    : '说完自动出图，也可直接打字或用手机语音输入法转文字'}
                </span>
              </span>
              <span
                data-testid="receiver-char-count"
                className={`CommunicationSupportPanel__rxCharCount${
                  Array.from(inputText.trim()).length > MAX_RECEIVER_TEXT_LENGTH
                    ? ' is-over'
                    : ''
                }`}
              >
                {Array.from(inputText.trim()).length} / {MAX_RECEIVER_TEXT_LENGTH}
              </span>
            </div>
          )}
        </div>
        {!preparationMode &&
          !repairTargets &&
          speechState &&
          speechState.isAvailable && (
            <div className="CommunicationSupportPanel__rxHeroVoiceWrap">
              <Button
                className={`CommunicationSupportPanel__voiceButton CommunicationSupportPanel__voiceButton--hero${
                  isListening
                    ? ' is-listening'
                    : receivePhase === 'matching'
                    ? ' is-converting'
                    : ''
                }`}
                data-state={
                  isListening
                    ? 'listening'
                    : receivePhase === 'matching'
                    ? 'converting'
                    : 'idle'
                }
                aria-busy={receivePhase === 'matching' ? 'true' : 'false'}
                disabled={receivePhase === 'matching'}
                startIcon={
                  receivePhase === 'matching' ? (
                    <span
                      className="CommunicationSupportPanel__rxBtnSpinner"
                      aria-hidden="true"
                    />
                  ) : isListening ? (
                    <svg
                      width="22"
                      height="22"
                      viewBox="0 0 24 24"
                      fill="none"
                      aria-hidden="true"
                    >
                      <rect
                        x="5"
                        y="5"
                        width="14"
                        height="14"
                        rx="3.2"
                        fill="#ffffff"
                      />
                    </svg>
                  ) : (
                    <svg
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path
                        d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z"
                        fill="rgba(255,255,255,0.22)"
                      />
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                      <path d="M12 19v3M9 22h6" />
                    </svg>
                  )
                }
                color="primary"
                variant="contained"
                onPointerDown={() => {
                  if (!isListening && receivePhase !== 'matching') {
                    speechState.pressToRecord?.();
                  }
                }}
                onClick={() => {
                  if (receivePhase === 'matching') return;
                  if (isListening) {
                    speechState.stopListening();
                    return;
                  }

                  const speechGeneration = invalidatePendingMatch();
                  const speechScope = getCommunicationStorageScopeKey();
                  dialectGenerationRef.current += 1;
                  speechState.startListening(
                    (finalText, metadata) => {
                      if (
                        !finalText?.trim() ||
                        matchGenerationRef.current !== speechGeneration ||
                        speechScope !== getCommunicationStorageScopeKey()
                      ) {
                        return false;
                      }

                      const svMeta =
                        metadata?.senseVoiceMeta ||
                        (typeof window !== 'undefined'
                          ? window.__tuyujiaLastSenseVoiceMeta || null
                          : null);
                      setAsrSuggestions(
                        buildAsrCorrectionSuggestions(
                          finalText,
                          svMeta,
                          localBoardHotwords
                        )
                      );
                      setCorrectionOriginText('');
                      setOcrSourceText('');

                      const draft =
                        Array.from(finalText.trim()).length >
                        MAX_RECEIVER_TEXT_LENGTH
                          ? { text: finalText, kind: 'original' }
                          : buildVoiceTranscriptDraft(finalText);
                      if (draft.kind === 'review') {
                        handleInputTextChange(finalText, {
                          preserveCorrectionOrigin: true
                        });
                        setAsrSuggestions(
                          buildAsrCorrectionSuggestions(
                            finalText,
                            svMeta,
                            localBoardHotwords
                          )
                        );
                        setDialectSourceText('');
                        setInputNotice(copy.voiceTranscriptNeedsReview);
                        return;
                      }

                      if (draft.kind === 'repair' || draft.kind === 'dialect') {
                        const notice =
                          draft.kind === 'dialect'
                            ? `已自动将粤语「${finalText}」转为图卡词，可核对或点「${copy.dialectRestoreSource}」`
                            : `已整理识别文字「${finalText}」，可核对或点「${copy.dialectRestoreSource}」`;
                        applyDialectDraft(
                          { sourceText: finalText, normalizedText: draft.text },
                          notice
                        );
                      } else {
                        setDialectSourceText('');
                        handleInputTextChange(finalText);
                        setAsrSuggestions(
                          buildAsrCorrectionSuggestions(
                            finalText,
                            svMeta,
                            localBoardHotwords
                          )
                        );
                      }
                      scheduleReviewForText(draft.text, null, metadata?.concepts);
                    },
                    {
                      language:
                        isSenseVoiceSpeech && !preferOnDeviceSpeech
                          ? recognitionLanguage === 'yue-HK'
                            ? 'yue-HK'
                            : 'auto'
                          : recognitionLanguage,
                      ...(isSenseVoiceSpeech &&
                        !preferOnDeviceSpeech && { omniEligible: true }),
                      processLocally:
                        Boolean(speechState && speechState.onDeviceSupported) &&
                        preferOnDeviceSpeech,
                      ...(weakVoiceSafeMode && { weakVoiceSafeMode: true }),
                      ...(slowSpeechPause && { slowSpeechPause: true })
                    }
                  );
                }}
              >
                {receivePhase === 'matching' ? (
                  '正在识别并出图…'
                ) : isListening ? (
                  <>
                    <span>正在听… 点此结束</span>
                    <span
                      className="CommunicationSupportPanel__rxBtnEq"
                      aria-hidden="true"
                    >
                      <i />
                      <i />
                      <i />
                    </span>
                  </>
                ) : (
                  '按一下对着说'
                )}
              </Button>
            </div>
          )}
        <div
          style={repairTargets ? { display: 'none' } : undefined}
          className={`CommunicationSupportPanel__actions${
            simplified ? ' CommunicationSupportPanel__simpleInputActions' : ''
          }`}
        >
          {(preparationMode || clarificationMode) && (
            <Button
              className="CommunicationSupportPanel__receiverMainAction CommunicationSupportPanel__matchButton"
              disableRipple
              startIcon={
                <ProgressiveActionIcon
                  kind="generate"
                  size={24}
                  animatedSrc="/action-motion/generate.svg"
                />
              }
              color="primary"
              variant="contained"
              onClick={handleMatch}
              disabled={
                !inputText.trim() || isListening || receivePhase === 'matching'
              }
            >
              {receivePhase === 'matching'
                ? copy.matching
                : copy.generateSequence}
            </Button>
          )}
          {!preparationMode && (
            <>
              {(speechState?.audioRecoveryAvailable ||
                ['audio_queued', 'audio_queue_paused'].includes(
                  speechState?.recognitionStatus
                )) &&
                speechState.retryAudioOutbox && (
                  <Button
                    onClick={() => {
                      void speechState.retryAudioOutbox();
                    }}
                  >
                    重试同步录音
                  </Button>
                )}
              {dialectAudioRecognitionAvailable &&
                typeof onRecognizeDialectAudio === 'function' && (
                  <Button
                    color="primary"
                    variant="outlined"
                    disabled={
                      isListening ||
                      isDialectNormalizing ||
                      isDialectAudioRecognizing
                    }
                    onClick={() => {
                      setInputNotice('');
                      setDialectAudioFile(null);
                      setDialectAudioConsent(false);
                      setDialectAudioNotice('');
                      setShowDialectAudioDialog(true);
                    }}
                  >
                    {copy.dialectAudioUpload}
                  </Button>
                )}
              {hasDetectedDialectText &&
                inputNotice !== copy.voiceTranscriptNeedsReview && (
                  <Button
                    color="primary"
                    variant="outlined"
                    disabled={
                      !inputText.trim() || isListening || isDialectNormalizing
                    }
                    onClick={handleNormalizeDialectText}
                  >
                    {isDialectNormalizing
                      ? copy.dialectNormalizing
                      : copy.dialectNormalize}
                  </Button>
                )}
              {dialectSourceText && dialectSourceText !== inputText && (
                <Button
                  color="primary"
                  variant="outlined"
                  disabled={isListening || isDialectNormalizing}
                  onClick={() => {
                    const sourceText = dialectSourceText;
                    handleInputTextChange(sourceText);
                    setDialectSourceText(sourceText);
                    setInputNotice(copy.dialectRestoredNotice);
                  }}
                >
                  {copy.dialectRestoreSource}
                </Button>
              )}
            </>
          )}
        </div>
        {!repairTargets && !preparationMode && !isListening && (
          <PendingAudioResults
            speech={speechState}
            onUse={text => {
              setDialectSourceText('');
              handleInputTextChange(text);
            }}
          />
        )}
        {!clarificationMode && (
          <div role="status" data-testid="receiver-draft-save-status">
            {externalSaveError ||
              draftSaveError ||
              (draftSaved
                ? '已保存到本机'
                : inputText
                ? '当前修改尚未保存到本机'
                : '')}
            {(externalSaveError ||
              draftSaveError ||
              (inputText && !draftSaved)) && (
              <Button onClick={retryDraftSave}>重试保存</Button>
            )}
          </div>
        )}
        {asrSuggestions.length > 0 && !repairTargets && !isListening && (
          <div
            className="CommunicationSupportPanel__asrSuggestions"
            role="region"
            aria-label="语音同音纠偏建议"
          >
            {asrSuggestions.map(suggestion => (
              <Button
                key={suggestion.id}
                size="small"
                variant="outlined"
                color="primary"
                onClick={() => {
                  if (!correctionOriginText) setCorrectionOriginText(inputText);
                  setAsrSuggestions([]);
                  handleInputTextChange(suggestion.replacementText, {
                    preserveCorrectionOrigin: true
                  });
                }}
              >
                把「{suggestion.original}」改为「{suggestion.suggested}」
              </Button>
            ))}
          </div>
        )}
        {!repairTargets && !isListening && inputText.trim() && (
          <details
            className="CommunicationSupportPanel__selectedCorrection"
            data-testid="selected-speech-correction"
          >
            <summary>改正听错的关键词</summary>
            <p>
              在原话框选中听错的一段，再点你实际说的词。漏了一段也可以直接在原话框补写。
            </p>
            <div className="CommunicationSupportPanel__selectedCorrectionActions">
              {['定', '而家', '等阵', '先', '唔', '冇', '饮', '递', '畀我', '畀佢'].map(
                word => (
                  <Button
                    key={word}
                    size="small"
                    variant="outlined"
                    onClick={() => replaceSelectedSpeechText(word)}
                  >
                    {word}
                  </Button>
                )
              )}
              <Button
                size="small"
                variant="outlined"
                onClick={() => replaceSelectedSpeechText('')}
              >
                删除选中的多听文字
              </Button>
            </div>
          </details>
        )}
        {!repairTargets &&
          !isListening &&
          correctionOriginText &&
          correctionOriginText !== inputText && (
            <div className="CommunicationSupportPanel__environmentNotice" role="status">
              <span>已局部改正，原话：{correctionOriginText}</span>{' '}
              <Button
                size="small"
                variant="text"
                color="primary"
                onClick={restoreCorrectionOrigin}
              >
                取消修改恢复原话
              </Button>
            </div>
          )}
        {!repairTargets &&
          !isListening &&
          ocrSourceText &&
          ocrSourceText !== inputText && (
            <div
              className="CommunicationSupportPanel__environmentNotice"
              role="status"
            >
              <span>识字原文已保留，可继续从原文挑句。</span>{' '}
              <Button
                size="small"
                variant="text"
                color="primary"
                onClick={() => {
                  handleInputTextChange(ocrSourceText);
                  setInputNotice(
                    buildImageTextRecognitionNotice(
                      inspectImageTextRecognitionDraft({ text: ocrSourceText }),
                      copy
                    )
                  );
                }}
              >
                恢复识字原文
              </Button>
            </div>
          )}
        {effectiveInputNotice && (
          <div
            className="CommunicationSupportPanel__environmentNotice"
            role="status"
          >
            {effectiveInputNotice}
          </div>
        )}
        {!repairTargets &&
          !isListening &&
          ocrSourceText &&
          inputText === ocrSourceText &&
          inspectImageTextRecognitionDraft({ text: ocrSourceText })
            .sentenceCandidates.length > 0 && (
            <div
              className="CommunicationSupportPanel__asrSuggestions"
              role="group"
              aria-label="从识字原文挑一句"
            >
              {inspectImageTextRecognitionDraft({
                text: ocrSourceText
              }).sentenceCandidates.map(sentence => (
                <Button
                  key={sentence}
                  size="small"
                  variant="outlined"
                  color="primary"
                  onClick={() => {
                    handleInputTextChange(sentence);
                    setInputNotice('已填入所选单句，核对后点“生成图片序列”；可随时恢复识字原文。');
                  }}
                >
                  选用单句：{sentence}
                </Button>
              ))}
            </div>
          )}
        {speechState && !speechState.isAvailable && (
          <div
            className="CommunicationSupportPanel__environmentNotice"
            role="status"
          >
            {copy.voiceUnavailable}
          </div>
        )}
        {speechError && (
          <div
            className="CommunicationSupportPanel__missing CommunicationSupportPanel__speechErrorCard"
            role="alert"
            data-testid="speech-error-draft-card"
          >
            <div className="CommunicationSupportPanel__speechErrorText">
              {speechError}
              {(inputText.trim() || speechDraftFallback) && (
                <span className="CommunicationSupportPanel__speechDraftRetained">
                  （已保留已有输入内容，绝不清空）
                </span>
              )}
            </div>
            <div className="CommunicationSupportPanel__speechErrorActions">
              {!inputText.trim() && speechDraftFallback && (
                <Button
                  size="small"
                  variant="outlined"
                  data-testid="speech-restore-interim-btn"
                  onClick={() => focusReceiverKeyboard(speechDraftFallback)}
                >
                  填入草稿：{speechDraftFallback}
                </Button>
              )}
              <Button
                size="small"
                variant="contained"
                color="primary"
                className="CommunicationSupportPanel__speechKeyboardBtn"
                data-testid="speech-error-keyboard-btn"
                startIcon={<KeyboardIcon fontSize="small" />}
                onClick={() => focusReceiverKeyboard()}
              >
                1 键切回键盘输入
              </Button>
            </div>
            <WeChatSpeechHint action="录音" />
          </div>
        )}
        {clarificationMode &&
          Array.isArray(clarificationExamples) &&
          clarificationExamples.length > 0 && (
            <div
              className="CommunicationSupportPanel__examples"
              role="group"
              aria-label="常用澄清回问示例"
            >
              {clarificationExamples.map(phrase => (
                <button
                  key={phrase}
                  type="button"
                  className="CommunicationSupportPanel__example"
                  onClick={() => handleInputTextChange(phrase)}
                >
                  {phrase}
                </button>
              ))}
            </div>
          )}
        </div>
        {receivePhase === 'review' && (
          <div className="CommunicationSupportPanel__results">
            {preparationMode && <p aria-label="待收藏完整句子">{inputText}</p>}
            <ol className="ReceiverCards" aria-label="配图">
              {receiveOutputPreview.map((item, index) => (
                <li key={index}>
                  {item.image && (
                    <Symbol
                      localOnly
                      image={item.image}
                      mediaType={item.mediaType}
                      video={item.video}
                      keyPath={item.keyPath}
                      label={item.label}
                      labelpos="Hidden"
                    />
                  )}
                  <strong>{item.label}</strong>
                </li>
              ))}
            </ol>
            {!preparationMode && !clarificationMode && (
              <>
                <div className="CommunicationSupportPanel__receiverDisplayActions">
                  <Button
                    className="CommunicationSupportPanel__receiverMainAction CommunicationSupportPanel__receiverFullscreenCta"
                    color="primary"
                    variant="contained"
                    startIcon={<ActionPictogramIcon kind="fullscreen" size={24} />}
                    ref={receiverFullscreenRef}
                    disabled={!reviewItems.length}
                    onClick={() => handleOpenDisplay()}
                  >
                    {copy.fullscreen}
                  </Button>
                  {typeof onOpenClarify === 'function' && (
                    <button
                      type="button"
                      className="CommunicationSupportPanel__clarifyLaunchBtn"
                      disabled={!reviewItems.length}
                      onClick={() =>
                        onOpenClarify({
                          source: 'receive',
                          items: receiveOutputPreview,
                          sentence: inputText,
                          preMarked: [],
                          onReturn: applyClarifiedReceiver
                        })
                      }
                    >
                      <PatientVisualIcon kind="clarify" size={20} />
                      <span>一起澄清</span>
                    </button>
                  )}
                  {receiveOutputPreview.length > 0 && (
                    <button
                      type="button"
                      className="CommunicationSupportPanel__wechatExportBtn"
                      onClick={() => setShowWechatExport(true)}
                    >
                      <ImageIcon aria-hidden="true" fontSize="small" />
                      <span>导出微信图</span>
                    </button>
                  )}
                </div>
                {showWechatExport && (
                  <React.Suspense fallback={null}>
                    <WechatExportDialog
                      open={showWechatExport}
                      onClose={() => setShowWechatExport(false)}
                      items={receiveOutputPreview}
                      speechText={inputText}
                    />
                  </React.Suspense>
                )}
              </>
            )}
            <details key={inputText} open={repairTargets ? true : undefined}>
              <summary style={{cursor:'pointer', padding:'14px 0'}}>调整配图</summary>
              {!preparationMode && !clarificationMode && (
                <>
                  {typeof onShareReceiver === 'function' &&
                    receiveOutputPreview.length > 0 && (
                      <PatientActionButton
                        action={PATIENT_ACTION_IDS.share}
                        color="primary"
                        variant="outlined"
                        onClick={openCaregiverSharePreview}
                        disabled={isCareSharing || !receiveOutputPreview.length}
                        label="分享整句"
                        ariaLabel="分享整句"
                      />
                    )}
                {typeof onShareReceiver === 'function' &&
                  (carePreviewCurrent || careShareNotice) && (
                    <section
                      className="CommunicationSupportPanel__displayShare CommunicationSupportPanel__caregiverShare"
                      aria-label="家属分享与导出预览"
                    >
                      {carePreviewCurrent && (
                        <section
                          className="CommunicationSupportPanel__sharePreview"
                          aria-label="分享和下载预览"
                        >
                          <PatientActionButton
                            action={PATIENT_ACTION_IDS.back}
                            label="收起分享预览"
                            ariaLabel="收起分享预览"
                            onClick={invalidateCaregiverShare}
                          />
                          <p>{inputText}</p>
                          <ol className="CommunicationSupportPanel__shareList">
                            {receiveOutputPreview.map((item, index) => {
                              const projected = careProjectedItems[index];
                              const kind = getReceiverShareImageKind(item);
                              const selected = carePrivateSelections.includes(
                                index
                              );
                              return (
                                <li
                                  key={`${item.id || item.label}-care-preview-${index}`}
                                  className="CommunicationSupportPanel__shareItem"
                                >
                                  <span className="CommunicationSupportPanel__shareItemLead">
                                    {projected?.image ? (
                                      <img
                                        src={projected.image}
                                        alt=""
                                        width="44"
                                        height="44"
                                      />
                                    ) : kind === 'private' ? (
                                      <PatientVisualIcon
                                        kind="lock"
                                        size={24}
                                        className="CommunicationSupportPanel__shareItemSvg"
                                      />
                                    ) : (
                                      <PatientVisualIcon
                                        kind="textCard"
                                        size={24}
                                        className="CommunicationSupportPanel__shareItemSvg"
                                      />
                                    )}
                                    <span className="CommunicationSupportPanel__shareItemLabel">
                                      {item.label}
                                    </span>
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
                                        onChange={() =>
                                          setCarePrivateSelections(curr =>
                                            curr.includes(index)
                                              ? curr.filter(v => v !== index)
                                              : [...curr, index]
                                          )
                                        }
                                        disabled={isCareSharing}
                                      />
                                      <span>
                                        本次带上<em>这张私图</em>
                                      </span>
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
                          {careProjectedItems.some(
                            (item, index) =>
                              !item?.image &&
                              receiveOutputPreview[index]?.image
                          ) && (
                            <p
                              role="status"
                              className="CommunicationSupportPanel__iconStatus"
                            >
                              <PatientVisualIcon kind="warn" size={16} />
                              <span>
                                部分图片将隐藏。若只看文字认不清，请先返回核对。
                              </span>
                            </p>
                          )}
                          <div className="CommunicationSupportPanel__actions">
                            <PatientActionButton
                              action={PATIENT_ACTION_IDS.share}
                              disabled={isCareSharing}
                              label="确认本次分享"
                              ariaLabel="确认本次分享"
                              onClick={() => handleCaregiverShare('share')}
                            />
                            <PatientActionButton
                              action={PATIENT_ACTION_IDS.save}
                              actionIcon={GetAppIcon}
                              disabled={isCareSharing}
                              label="确认本次下载"
                              ariaLabel="确认本次下载"
                              onClick={() => handleCaregiverShare('download')}
                            />
                            <PatientActionButton
                              action={PATIENT_ACTION_IDS.clear}
                              actionIcon={ClearIcon}
                              label="取消本次"
                              ariaLabel="取消本次"
                              onClick={() => {
                                invalidateCaregiverShare();
                                setCareShareNotice('已取消本次操作。');
                              }}
                            />
                          </div>
                        </section>
                      )}
                      {careShareNotice && (
                        <p
                          role="status"
                          className="CommunicationSupportPanel__iconStatus"
                        >
                          <PatientVisualIcon kind="info" size={16} />
                          <span>{careShareNotice}</span>
                        </p>
                      )}
                    </section>
                  )}
              </>
            )}
            <TransferCue text={inputText} />
            {!repairTargets && meaning.requiresAssistance && (
              <section aria-label="尚需伙伴解释" role="status">
                <p>
                  尚需解释：
                  {meaning.unresolvedMeaningItems
                    .map(
                      item => item.reason === 'manual-picture-unverified'
                        ? '请看看换的图是不是这个意思：' + item.token
                        : item.role === '完整原句' ? '完整原句：' + item.token : item.explanation || item.token
                    )
                    .join('、')}
                </p>
                {unresolvedNegation && (
                  <p role="alert">
                    原话包含「{unresolvedNegation.token}
                    」，当前图序还未可靠表达这个否定。请先补图或由伙伴解释。
                  </p>
                )}
                <p>
                  文字仅供伙伴核对原话。图片是否合适、对方是否理解仍需分别确认。
                </p>
                {reviewItems.some(row => !row.tile || row.tile.textOnly) && (
                  <Button
                    onClick={() => {
                      const item = reviewItems.find(
                        row => !row.tile || row.tile.textOnly
                      );
                      setShowSwapId(item.id);
                      setSwapQuery(item.token);
                    }}
                  >
                    选图或补图
                  </Button>
                )}
                <Button
                  onClick={event => {
                    if (
                      activeDraftRef.current &&
                      activeDraftRef.current.recordStatus === 'confirmed'
                    ) {
                      setRepairSource(activeDraftRef.current);
                      setRepairRequested(true);
                    }
                    setReviewNotice(
                      `原句参照：${inputText}。请在上方手动改说，一次说一个意思。`
                    );
                    if (onCancelSpeech) onCancelSpeech();
                    if (event?.detail === 0) receiverInputRef.current?.focus();
                  }}
                >
                  我换个说法
                </Button>
                {!preparationMode && (
                  <Button onClick={() => handleOpenDisplay()}>
                    由伙伴辅助展示
                  </Button>
                )}
                <Button
                  onClick={() => setShowPartnerGuidance(!showPartnerGuidance)}
                >
                  {showPartnerGuidance ? '收起伙伴提示' : '伙伴提示'}
                </Button>
                {showPartnerGuidance && <p>{RECEIVER_PARTNER_GUIDANCE}</p>}
              </section>
            )}
            {!repairTargets && <><div className="CommunicationSupportPanel__segmentationEditor">
              <TextField
                id="receiver-segmentation-draft"
                fullWidth
                label={copy.segmentationLabel}
                helperText={copy.segmentationHint}
                value={segmentationDraft}
                variant="outlined"
                onChange={event => setSegmentationDraft(event.target.value)}
              />
              <div className="CommunicationSupportPanel__actions">
                <Button
                  color="primary"
                  variant="outlined"
                  onClick={handleApplySegmentation}
                  disabled={
                    !parseCommunicationSegmentationInput(segmentationDraft)
                      .length
                  }
                >
                  {copy.applySegmentation}
                </Button>
                {originalReviewOrder && (
                  <Button
                    color="primary"
                    variant="outlined"
                    onClick={handleRestoreReviewOrder}
                  >
                    按原句恢复图序
                  </Button>
                )}
                {!preparationMode && !clarificationMode && (
                  <Button
                    color="primary"
                    variant="outlined"
                    onClick={handleAiResegmentation}
                    disabled={
                      !reviewItems.length || isAiResegmenting || !aiAvailable
                    }
                  >
                    {isAiResegmenting ? copy.aiResegmenting : copy.aiResegment}
                  </Button>
                )}
              </div>
              {pendingAiSuggestion && (
                <section aria-label="AI 分词建议">
                  <p>原文：{inputText}</p>
                  <p>
                    当前分词：{reviewItems.map(item => item.token).join(' / ')}
                  </p>
                  <p>
                    建议分词：
                    {pendingAiSuggestion.applied.segmentation.join(' / ')}
                  </p>
                  <Button onClick={handleAcceptAiSuggestion}>
                    采用分词建议
                  </Button>
                  <Button
                    onClick={() => {
                      setPendingAiSuggestion(null);
                      setReviewNotice('已保留当前结果。');
                    }}
                  >
                    保留当前结果
                  </Button>
                </section>
              )}
              <div
                hidden={preparationMode || clarificationMode}
                className="CommunicationSupportPanel__learningControl"
              >
                <FormControlLabel
                  control={
                    <Checkbox
                      color="primary"
                      checked={learnFromCorrections}
                      onChange={event =>
                        setLearnFromCorrections(event.target.checked)
                      }
                    />
                  }
                  label={copy.learnFromCorrections}
                />
                <span>{copy.learnFromCorrectionsHint}</span>
              </div>
              {reviewNotice && (
                <div
                  className="CommunicationSupportPanel__environmentNotice"
                  role="status"
                >
                  {reviewNotice}
                </div>
              )}
            </div>
            </>}
            <div className="CommunicationSupportPanel__matches">
              {reviewItems
                .filter(match => !isReceiverPunctuation(match.token))
                .map(match => {
                  const localCandidates = match.personalReference
                    ? []
                    : getLocalPictogramCandidates(
                        match.token,
                        tileCatalog,
                        fallbackCatalog
                      );
                  const existingTriage =
                    !match.tile && !match.personalReference
                      ? findExistingImageSuggestions(match.token, {
                          tileCatalog,
                          fallbackCatalog,
                          personalImagePreferences,
                          missingTokenRecords,
                          limit: 3
                        })
                      : { suggestions: [], preferPhoto: false };
                  return (
                  <MatchRow
                    key={match.id}
                    match={match}
                    repairTarget={repairTargets?.includes(match.id)}
                    candidates={localCandidates}
                    existingSuggestions={existingTriage.suggestions}
                    preferPhoto={existingTriage.preferPhoto}
                    onExistingReuse={(id, suggestion) => {
                      if (!suggestion || !suggestion.item) return;
                      persistReceiverEdit(
                        RECEIVER_CORRECTION_ACTIONS.replace,
                        id,
                        replaceReceiverReviewItem(
                          reviewItems,
                          id,
                          suggestion.item
                        ),
                        true
                      );
                      setQuickFillNotices(current => ({
                        ...current,
                        [normalizeMissingTokenText(match.token)]:
                          `已一键复用${suggestion.sourceBadge}「${suggestion.label}」`
                      }));
                    }}
                    onCandidatePick={async (id, candidate) => {
                      if (candidatePendingRef.current) return;
                      candidatePendingRef.current = true;
                      const key = meaningKeyRef.current;
                      const generation = matchGenerationRef.current;
                      const epoch = currentImageOperationEpoch();
                      const isCurrent = () =>
                        meaningKeyRef.current === key &&
                        generation === matchGenerationRef.current &&
                        epoch === currentImageOperationEpoch();
                      const next = replaceReceiverReviewItem(
                        reviewItems,
                        id,
                        candidate
                      );
                      try {
                        await prepareSelectedPackagedImages(
                          next.filter(item => item.id === id),
                          { isCurrent }
                        );
                        const image = await verifyBrowserLocalImage(
                          candidate.tile.image
                        );
                        if (!isCurrent()) return;
                        if (image.status !== 'available') {
                          setReviewNotice(
                            '候选图片尚未核验可用，请重试或使用已有图片修复入口。'
                          );
                          return;
                        }
                        persistReceiverEdit(
                          RECEIVER_CORRECTION_ACTIONS.replace,
                          id,
                          next,
                          true,
                          false
                        );
                      } finally {
                        candidatePendingRef.current = false;
                      }
                    }}
                    operationKey={JSON.stringify([
                      activeDraft && activeDraft.id,
                      inputText,
                      reviewItems
                    ])}
                    onPersonPick={(id, candidate) =>
                      persistReceiverEdit(
                        RECEIVER_CORRECTION_ACTIONS.replace,
                        id,
                        replaceReceiverReviewItem(reviewItems, id, candidate),
                        true
                      )
                    }
                    onJumpBoard={onJumpBoard}
                    onMoveLeft={id => moveReviewItem(id, -1)}
                    onMoveRight={id => moveReviewItem(id, 1)}
                    onDelete={handleDeleteReviewItem}
                    onInsert={id => {
                      setShowSwapId(null);
                      setShowInsertAfterId(id);
                      setSwapQuery('');
                    }}
                    onSwap={id => {
                      setShowInsertAfterId(null);
                      setShowSwapId(id);
                      setSwapQuery('');
                    }}
                    onKeepText={id => {
                      persistReceiverEdit(
                        RECEIVER_CORRECTION_ACTIONS.replace,
                        id,
                        retainReceiverReviewItemAsText(reviewItems, id)
                      );
                    }}
                    onQuickUploadMissing={
                      onReviewMissingToken ? handleQuickUploadMissing : null
                    }
                    onQuickGenerateMissing={
                      onReviewMissingToken &&
                      aiImageGenerationAvailable &&
                      onGenerateMissingTokenPictogram
                        ? handleQuickGenerateMissing
                        : null
                    }
                    quickGenerateBusy={quickGeneratingToken}
                    onCancelQuickGenerate={handleCancelQuickGenerate}
                    quickFillStatus={
                      quickFillNotices[normalizeMissingTokenText(match.token)] || ''
                    }
                    composedPictogramClient={composedPictogramClient}
                    onAdoptComposedPictogram={onAdoptComposedPictogram}
                    copy={copy}
                  />
                  );
                })}
            </div>
            {!!missingTokens.length && (
              <div className="CommunicationSupportPanel__missing">
                {copy.missingLabel}：{missingTokens.join('、')}
                {onReviewMissingToken && (
                  <Button
                    size="small"
                    color="primary"
                    onClick={openMissingTools}
                  >
                    查看缺图与补图
                  </Button>
                )}
                {allowAutomaticOnlineSearch && (
                  <FormControlLabel
                    control={
                      <Checkbox
                        size="small"
                        checked={automaticOnlineSearch}
                        onChange={event =>
                          updateAutomaticOnlineSearch(event.target.checked)
                        }
                      />
                    }
                    label="自动查公开图库（记住此偏好）"
                  />
                )}
                {automaticSearchNotice && (
                  <div role="status">{automaticSearchNotice}</div>
                )}
              </div>
            )}
            {quickGeneratedCandidate && (
              <Dialog
                open
                onClose={() => setQuickGeneratedCandidate(null)}
                fullWidth
                maxWidth="xs"
              >
                <DialogTitle>确认“{quickGeneratedCandidate.token}”的 AI 图符</DialogTitle>
                <DialogContent dividers>
                  <div className="CommunicationSupportPanel__onlineSuggestion">
                    <Symbol
                      localOnly
                      className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--online"
                      image={quickGeneratedCandidate.pictogram.image}
                      label={quickGeneratedCandidate.pictogram.label}
                      labelpos="Below"
                    />
                    <div className="CommunicationSupportPanel__onlineSuggestionCopy">
                      <span className="CommunicationSupportPanel__meta">
                        仅保存在当前设备（照护者确认后生效）
                      </span>
                      <span className="CommunicationSupportPanel__meta">
                        {quickGeneratedCandidate.provider} · {quickGeneratedCandidate.model}
                      </span>
                    </div>
                  </div>
                </DialogContent>
                <DialogActions>
                  <Button onClick={() => setQuickGeneratedCandidate(null)}>放弃</Button>
                  <Button
                    color="primary"
                    variant="contained"
                    onClick={confirmQuickGeneratedCandidate}
                  >
                    确认使用
                  </Button>
                </DialogActions>
              </Dialog>
            )}
            </details>
            {(preparationMode || clarificationMode) && (
              <div className="CommunicationSupportPanel__actions">
                {preparationMode ? (
                  <PatientActionButton
                    action={PATIENT_ACTION_IDS.save}
                    label={
                      (copyOverrides && copyOverrides.fullscreen) ||
                      '确认存为常用语'
                    }
                    ariaLabel={
                      (copyOverrides && copyOverrides.fullscreen) ||
                      '确认存为常用语'
                    }
                    onClick={() => handleOpenDisplay()}
                    disabled={
                      !receiveOutputPreview.length ||
                      reviewItems.some(item => !item.tile)
                    }
                  />
                ) : (
                  <Button
                    color="primary"
                    variant="outlined"
                    onClick={() => handleOpenDisplay()}
                    disabled={!reviewItems.length}
                  >
                    展示这句回问
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {!preparationMode && speechState && speechState.onDeviceSupported && (
        <div className="CommunicationSupportPanel__environmentNotice CommunicationSupportPanel__onDeviceSpeech">
          <strong>{copy.onDeviceSpeechTitle}</strong>
          <span>{copy.onDeviceSpeechHint}</span>
          <span>
            {getOnDeviceSpeechStatusText(onDeviceSpeechStatus, copy)}
          </span>
          <FormControlLabel
            control={
              <Checkbox
                color="primary"
                checked={preferOnDeviceSpeech}
                disabled={!onDeviceSpeechReady}
                inputProps={{
                  'aria-label': copy.onDeviceSpeechUse
                }}
                onChange={event =>
                  setPreferOnDeviceSpeech(event.target.checked)
                }
              />
            }
            label={copy.onDeviceSpeechUse}
          />
          <Button
            color="primary"
            variant="outlined"
            disabled={
              onDeviceSpeechStatus === 'checking' ||
              onDeviceSpeechStatus === 'installing' ||
              onDeviceSpeechStatus === 'downloading'
            }
            onClick={() => {
              if (
                onDeviceSpeechStatus === 'downloadable' &&
                speechState.installOnDeviceLanguage
              ) {
                void speechState.installOnDeviceLanguage(recognitionLanguage);
                return;
              }
              if (speechState.checkOnDeviceAvailability) {
                void speechState.checkOnDeviceAvailability(
                  recognitionLanguage
                );
              }
            }}
          >
            {getOnDeviceSpeechActionLabel(onDeviceSpeechStatus, copy)}
          </Button>
        </div>
      )}

      {!preparationMode && !clarificationMode && (
        <details className="CommunicationSupportPanel__section CommunicationSupportPanel__receiverTools">
          <summary><HistoryIcon aria-hidden="true" />{copy.recentHistoryTitle}</summary>
          <p className="CommunicationSupportPanel__hint">{copy.historyHint}</p>
          <div className="CommunicationSupportPanel__savedList">
            {historyItems.length ? (
              historyItems.map((item, index) => {
                const record =
                  item.direction === 'receive' &&
                  receiverRecords.find(
                    entry =>
                      entry.id === item.id && entry.recordStatus === 'confirmed'
                  );
                const hasScope =
                  record &&
                  [
                    record.patientId,
                    record.workspaceId,
                    record.sessionId
                  ].every(value => typeof value === 'string' && value.trim()) &&
                  (record.repairSourceSessionId === undefined ||
                    (typeof record.repairSourceSessionId === 'string' &&
                      record.repairSourceSessionId.trim()));
                const source =
                  hasScope && getReceiverRepairSource(record, receiverRecords);
                return (
                  <HistoryRow
                    key={item.createdAt || index}
                    item={item}
                    copy={copy}
                    record={record || null}
                    onView={
                      item.direction === 'receive'
                        ? () => showHistoryRecord(record || item)
                        : null
                    }
                    onViewSource={
                      source ? () => showHistoryRecord(source) : null
                    }
                  />
                );
              })
            ) : (
              <div className="CommunicationSupportPanel__empty">
                {copy.noHistory}
              </div>
            )}
          </div>
        </details>
      )}

      {onReviewMissingToken && (
        <details
          className="CommunicationSupportPanel__section CommunicationSupportPanel__receiverTools"
          ref={missingToolsRef}
        >
          <summary><ImageIcon aria-hidden="true" />缺图维护</summary>
          {allowAutomaticOnlineSearch && (
            <FormControlLabel
              control={
                <Checkbox
                  checked={automaticOnlineSearch}
                  onChange={event =>
                    updateAutomaticOnlineSearch(event.target.checked)
                  }
                />
              }
              label="自动联网查补图（记住此偏好，发送可查询的缺图词）"
            />
          )}
          <MissingTokenQueue
            destinationOptions={getPictureDestinationOptions(boards, board => resolveDestinationName(board, intl))}
            records={missingTokenRecords}
            catalog={tileCatalog}
            sourceText={inputText}
            onReview={onReviewMissingToken}
            onlineSearchAvailable={onlineSearchAvailable}
            onSearchOnline={onSearchMissingTokensOnline}
            aiImageGenerationAvailable={aiImageGenerationAvailable}
            onGeneratePictogram={onGenerateMissingTokenPictogram}
            aiRequestTimeoutMs={resolveCommunicationRequestTimeout(
              mediaRequestTimeoutMs,
              DEFAULT_COMMUNICATION_MEDIA_TIMEOUT_MS
            )}
          />
        </details>
      )}

      <Dialog
        {...instantBoardDialog}
        open={showDialectAudioDialog}
        onClose={closeDialectAudioDialog}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{copy.dialectAudioTitle}</DialogTitle>
        <DialogContent dividers>
          <p className="CommunicationSupportPanel__ocrPrivacy">
            {copy.dialectAudioPrivacy}
          </p>
          <TextField
            className="CommunicationSupportPanel__ocrFile"
            fullWidth
            type="file"
            variant="outlined"
            helperText={copy.dialectAudioChoose}
            inputProps={{
              accept:
                'audio/mpeg,audio/mp4,audio/aac,audio/wav,audio/x-wav,audio/pcm,audio/x-pcm,audio/amr,audio/ogg'
            }}
            onChange={event => {
              setDialectAudioFile(
                event.target.files && event.target.files.length
                  ? event.target.files[0]
                  : null
              );
              setDialectAudioNotice('');
            }}
          />
          <FormControlLabel
            control={
              <Checkbox
                color="primary"
                checked={dialectAudioConsent}
                onChange={event => {
                  setDialectAudioConsent(event.target.checked);
                  setDialectAudioNotice('');
                }}
              />
            }
            label={copy.dialectAudioConsent}
          />
          {dialectAudioNotice && (
            <div
              className="CommunicationSupportPanel__environmentNotice"
              role="alert"
            >
              {dialectAudioNotice}
            </div>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialectAudioDialog} color="primary">
            {copy.close}
          </Button>
          <Button
            onClick={handleRecognizeDialectAudio}
            color="primary"
            variant="contained"
            disabled={
              !dialectAudioFile ||
              !dialectAudioConsent ||
              isDialectAudioRecognizing
            }
          >
            {isDialectAudioRecognizing
              ? copy.dialectAudioReading
              : copy.dialectAudioSubmit}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        {...instantBoardDialog}
        open={showOcrDialog}
        onClose={closeOcrDialog}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{copy.imageOcrTitle}</DialogTitle>
        <DialogContent dividers>
          <p className="CommunicationSupportPanel__ocrPrivacy">
            {copy.imageOcrPrivacy}
          </p>
          <TextField
            className="CommunicationSupportPanel__ocrFile"
            fullWidth
            type="file"
            variant="outlined"
            helperText={copy.imageOcrChoose}
            inputProps={{ accept: 'image/jpeg,image/png,image/webp' }}
            onChange={event => {
              setOcrImage(
                event.target.files && event.target.files.length
                  ? event.target.files[0]
                  : null
              );
              setInputNotice('');
            }}
          />
          {inputNotice && (
            <div
              className="CommunicationSupportPanel__environmentNotice"
              role="alert"
            >
              {inputNotice}
            </div>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeOcrDialog} color="primary">
            {copy.close}
          </Button>
          <Button
            onClick={handleRecognizeImageText}
            color="primary"
            variant="contained"
            disabled={!ocrImage || isOcrReading}
          >
            {isOcrReading ? copy.imageOcrReading : copy.imageOcrSubmit}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        {...instantBoardDialog}
        open={Boolean(showSwapId || showInsertAfterId)}
        onClose={closeSymbolPicker}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>
          {showInsertAfterId ? copy.insertSymbol : copy.replaceSymbol}
        </DialogTitle>
        <DialogContent dividers>
          <TextField
            fullWidth
            variant="outlined"
            placeholder={copy.searchPlaceholder}
            value={swapQuery}
            onChange={event => setSwapQuery(event.target.value)}
          />
          <div className="CommunicationSupportPanel__swapGrid">
            {swapResults.map(candidate => (
              <button
                key={candidate.id}
                className="CommunicationSupportPanel__swapOption"
                onClick={() =>
                  showInsertAfterId
                    ? handleInsertPick(candidate)
                    : handleSwapPick(candidate)
                }
              >
                <Symbol
                  className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--swap"
                  image={candidate.tile.image}
                  keyPath={candidate.tile.keyPath}
                  label={getCatalogItemDisplayLabel(candidate)}
                  labelpos="Below"
                />
                <span className="CommunicationSupportPanel__meta">
                  {candidate.boardName}
                </span>
              </button>
            ))}
          </div>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeSymbolPicker} color="primary">
            {copy.close}
          </Button>
        </DialogActions>
      </Dialog>

      <ReceiverDisplay
        open={showDisplay && !clarifySuspendedDisplay}
        hideShare
        initialViewState={displayRestoreSnapshot}
        onRestoreConsumed={() => setDisplayRestoreSnapshot(null)}
        title={copy.fullscreenTitle}
        items={receiveOutputPreview}
        feedbackQuestion={copy.feedbackQuestion}
        understoodLabel={copy.feedbackUnderstood}
        notUnderstoodLabel={copy.feedbackNotUnderstood}
        repeatRequestedLabel={copy.feedbackRepeatRequested}
        attributionLabel={copy.attributionLabel}
        shareLabel={copy.shareReceiverImage}
        speechText={inputText}
        sequence={
          buildReceiverHistoryEntry(inputText, reviewItems).pictogramSequence
        }
        startSegmented={startSegmented}
        answer={displayAnswer}
        onAnswer={onRecordAnswer ? handleReceiverAnswer : null}
        onStop={onCancelSpeech}
        onEmergency={onEmergency}
        onOpenClarify={
          typeof onOpenClarify === 'function'
            ? payload => {
                setClarifySuspendedDisplay(true);
                onOpenClarify({
                  ...payload,
                  onReturn: result => {
                    const applied = applyClarifiedReceiver(result);
                    if (applied) {
                      const usesVocalization = result.output.some(item =>
                        item.vocalization && item.vocalization !== item.label
                      );
                      clarifiedDisplayRef.current = {
                        id: result.id,
                        text: usesVocalization
                          ? result.output.map(item => item.vocalization || item.label).filter(Boolean).join(' ')
                          : result.inputText,
                        pendingConfirmation: true
                      };
                    }
                    const snapshot = payload?.viewSnapshot;
                    setDisplayRestoreSnapshot(applied && snapshot
                      ? { displayMode: snapshot.displayMode, flipped: snapshot.flipped }
                      : snapshot || null);
                    setClarifySuspendedDisplay(false);
                  }
                });
              }
            : null
        }
        onClose={handleCloseDisplay}
        onFeedback={handlePatientFeedback}
        onRepairScope={handleScopedRepair}
        onReplay={() => handleReplayDisplay()}
        onConfirmPlayback={
          displayConfirmation.state.confirmation
            ? null
            : handleConfirmDisplayPlayback
        }
        onShare={onShareReceiver ? handleShareConfirmedReceiver : null}
      />
      {historyDisplay && (
        <ReceiverDisplay
          key={`${historyDisplay.record.id}-${historyDisplay.archive}`}
          open
          title={
            historyDisplay.archive ? '当时图卡 · 只读历史快照' : '历史回看'
          }
          readOnly
          answer={historyDisplay.answer}
          items={
            historyDisplay.archive
              ? historyDisplay.playback.snapshotItems
              : historyDisplay.playback.items
          }
          feedbackQuestion={copy.feedbackQuestion}
          understoodLabel={copy.feedbackUnderstood}
          notUnderstoodLabel={copy.feedbackNotUnderstood}
          repeatRequestedLabel={copy.feedbackRepeatRequested}
          attributionLabel={copy.attributionLabel}
          speechText={historyDisplay.playback.inputText}
          sequence={
            historyDisplay.archive
              ? historyDisplay.record.pictogramSequence || []
              : historyDisplay.playback.sequence
          }
          startSegmented={
            !historyDisplay.archive && historyDisplay.startSegmented
          }
          historyNotice={
            historyDisplay.archive
              ? '仅供核对当时的图卡，可能包含尚未核对的旧图。'
              : historyDisplay.playback.needsReview
              ? '部分旧图待核对，先显示原词。'
              : undefined
          }
          historyActions={
            historyDisplay.archive ? (
              <Button
                onClick={() =>
                  setHistoryDisplay(current => ({ ...current, archive: false }))
                }
              >
                回到普通回看
              </Button>
            ) : (
              <>
                {!!historyDisplay.playback.snapshotItems.length && (
                  <Button
                    onClick={() =>
                      setHistoryDisplay(current => ({
                        ...current,
                        archive: true
                      }))
                    }
                  >
                    查看当时图卡
                  </Button>
                )}
                {historyDisplay.repairStatus === 'ready' && (
                  <Button onClick={startHistoryRepair}>从这条记录更正</Button>
                )}
                {historyDisplay.repairStatus === 'draft-conflict' && (
                  <p role="status">已有其他接收草稿，请先处理该草稿。</p>
                )}
                {historyDisplay.repairStatus === 'unavailable' && (
                  <p>这条记录仅供回看。如需沟通，请新建独立表达。</p>
                )}
                {historyDisplay.error && (
                  <p role="status">{historyDisplay.error}</p>
                )}
              </>
            )
          }
          onClose={() => setHistoryDisplay(null)}
          onStop={onCancelSpeech}
          onFeedback={() => {}}
          onConfirmPlayback={() => replayHistory(historyDisplay)}
          onReplay={() => false}
        />
      )}
    </div>
  );
}

ReceiverLoopPanel.propTypes = {
  preparationMode: PropTypes.bool,
  simplified: PropTypes.bool,
  shortPhraseSegmentation: PropTypes.bool,
  externalSaveError: PropTypes.string,
  onConfirmPreparedPhrase: PropTypes.func,
  onClarificationReply: PropTypes.func,
  clarificationExamples: PropTypes.arrayOf(PropTypes.string),
  boards: PropTypes.arrayOf(PropTypes.object).isRequired,
  intl: PropTypes.object,
  initialRecord: PropTypes.object,
  receiverRecords: PropTypes.array,
  receiverHistoryCorrections: PropTypes.array,
  getHistoryRepairStatus: PropTypes.func,
  onJumpBoard: PropTypes.func.isRequired,
  onAppendHistory: PropTypes.func,
  onCreateDraft: PropTypes.func,
  onUpdateDraft: PropTypes.func,
  onConfirmDraft: PropTypes.func,
  onDiscardResumableRecord: PropTypes.func,
  onRecordPatientFeedback: PropTypes.func,
  onReadAnswer: PropTypes.func,
  onRecordAnswer: PropTypes.func,
  onRecordCorrection: PropTypes.func,
  onRecordMissingTokens: PropTypes.func,
  onReviewMissingToken: PropTypes.func,
  missingTokenRecords: PropTypes.arrayOf(PropTypes.object),
  historyItems: PropTypes.arrayOf(PropTypes.object),
  onSpeak: PropTypes.func,
  onCancelSpeech: PropTypes.func,
  externalEmergencyEntry: PropTypes.bool,
  onEmergency: PropTypes.func,
  onOpenClarify: PropTypes.func,
  speech: PropTypes.shape({
    isAvailable: PropTypes.bool,
    isSenseVoice: PropTypes.bool,
    isListening: PropTypes.bool,
    interimText: PropTypes.string,
    error: PropTypes.string,
    audioLevel: PropTypes.number,
    audioLevelAvailable: PropTypes.bool,
    recognitionStatus: PropTypes.string,
    audioRecoveryAvailable: PropTypes.bool,
    pressToRecord: PropTypes.func,
    retryAudioOutbox: PropTypes.func,
    onDeviceSupported: PropTypes.bool,
    onDeviceStatus: PropTypes.string,
    onDeviceLanguage: PropTypes.string,
    checkOnDeviceAvailability: PropTypes.func,
    installOnDeviceLanguage: PropTypes.func,
    stopListening: PropTypes.func,
    abortListening: PropTypes.func,
    startListening: PropTypes.func
  }),
  aiAvailable: PropTypes.bool,
  aiUnavailableReason: PropTypes.string,
  onAiResegment: PropTypes.func,
  aiRequestTimeoutMs: PropTypes.number,
  mediaRequestTimeoutMs: PropTypes.number,
  onInferContext: PropTypes.func,
  contextInferencePolicy: PropTypes.oneOf(['pos', 'dep']),
  dialectNormalizationAvailable: PropTypes.bool,
  onNormalizeDialectText: PropTypes.func,
  dialectAudioRecognitionAvailable: PropTypes.bool,
  onRecognizeDialectAudio: PropTypes.func,
  imageOcrAvailable: PropTypes.bool,
  onRecognizeImageText: PropTypes.func,
  onlineSearchAvailable: PropTypes.bool,
  allowAutomaticOnlineSearch: PropTypes.bool,
  onSearchMissingTokensOnline: PropTypes.func,
  aiImageGenerationAvailable: PropTypes.bool,
  onGenerateMissingTokenPictogram: PropTypes.func,
  composedPictogramClient: PropTypes.shape({
    resolve: PropTypes.func.isRequired,
    confirm: PropTypes.func
  }),
  onAdoptComposedPictogram: PropTypes.func,
  onShareReceiver: PropTypes.func,
  correctionMemory: PropTypes.shape({
    contractVersion: PropTypes.number,
    scope: PropTypes.string,
    workspaceId: PropTypes.string,
    rules: PropTypes.arrayOf(PropTypes.object)
  }),
  copyOverrides: PropTypes.object
};

ReceiverLoopPanel.defaultProps = {
  intl: null,
  initialRecord: null,
  onAppendHistory: null,
  onCreateDraft: null,
  onUpdateDraft: null,
  onConfirmDraft: null,
  onDiscardResumableRecord: null,
  onRecordPatientFeedback: null,
  onRecordCorrection: null,
  onRecordMissingTokens: null,
  historyItems: [],
  onSpeak: null,
  onCancelSpeech: null,
  onEmergency: null,
  onOpenClarify: null,
  speech: null,
  aiAvailable: false,
  aiUnavailableReason: '',
  onAiResegment: null,
  aiRequestTimeoutMs: undefined,
  mediaRequestTimeoutMs: DEFAULT_COMMUNICATION_MEDIA_TIMEOUT_MS,
  onInferContext: null,
  contextInferencePolicy: 'pos',
  dialectNormalizationAvailable: false,
  onNormalizeDialectText: null,
  dialectAudioRecognitionAvailable: false,
  onRecognizeDialectAudio: null,
  imageOcrAvailable: false,
  onRecognizeImageText: null,
  onlineSearchAvailable: false,
  allowAutomaticOnlineSearch: false,
  onSearchMissingTokensOnline: null,
  aiImageGenerationAvailable: false,
  onGenerateMissingTokenPictogram: null,
  composedPictogramClient: null,
  onAdoptComposedPictogram: null,
  onShareReceiver: null,
  correctionMemory: null,
  onReviewMissingToken: null,
  missingTokenRecords: [],
  copyOverrides: null
};
