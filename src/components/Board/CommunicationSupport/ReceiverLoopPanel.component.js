import { receiverDraftContentSignature } from '../../../common/communicationSupport/receiverDraftPersistence';
import { createLiveReceiverOperation } from '../../../common/communicationSupport/liveReceiverContext';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { subscribeSpeechInterruption } from '../../../providers/SpeechProvider/speechInterruption';
import PropTypes from 'prop-types';
import { equals } from 'ramda';
import { careErrorMessage } from '../../../common/communicationSupport/careErrors';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import Checkbox from '@material-ui/core/Checkbox';
import FormControlLabel from '@material-ui/core/FormControlLabel';
import TextField from '@material-ui/core/TextField';
import Symbol from '../Symbol';
import API, { resolveTrustedApiMediaUrl } from '../../../api';
import { readPersonalImageBlob } from './PersonalImageManager.component';
import { buildRuntimeCommunicationCatalogItem } from '../../../common/communicationSupport/runtimePictogram';
import { readReviewedPictogramImage } from '../../../common/communicationSupport/pictogramVisualReview';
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
import { receiverReviewMatchesSource } from '../../../common/communicationSupport/receiverContract';
import PatientActionButton from './PatientActionButton.component';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import ReceiverDisplay from './ReceiverDisplay.component';
import MissingTokenQueue from './MissingTokenQueue.component';
import { CBOARD_COMMUNICATION_EXAMPLE_PHRASES } from '../../../common/communicationSupport/cboardConceptProfiles';
import { receiverConceptTile } from '../../../common/communicationSupport/resolvers';
import { buildCommunicationTileCatalog } from '../../../common/communicationSupport/symbolMatching';
import {
  getPersonalPersonTerms,
  isPrivatePerson
} from '../../../common/communicationSupport/personalPeople';
import { getLocalPictogramCandidates } from '../../../common/communicationSupport/pictogramSemantics';
import defaultBoards from '../../../api/boards.json';
import {
  applyMissingTokenResolutions,
  filterMissingTokenResolutionsByCorrectionMemory,
  getReceiverOnlineSuggestions
} from '../../../common/communicationSupport/missingTokens';
import {
  buildReceiverHistoryEntry,
  buildReceiverHistoryPlayback,
  buildReceiverLoopState,
  buildReceiverMatchQuality,
  buildReceiverMeaningAssessment,
  prepareReceiverAssistedItems,
  protectReceiverDisplayItems,
  isReceiverPunctuation,
  isUnverifiedManualReceiverPicture,
  buildReceiverOutputPreview,
  createReceiverReviewId,
  deleteReceiverReviewItem,
  insertReceiverReviewItem,
  moveReceiverReviewItem,
  normalizeReceiverMatchType,
  replaceReceiverReviewItem,
  retainReceiverReviewItemAsText,
  restoreReceiverLoopState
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
  normalizeImageTextRecognitionResponse,
  validateImageTextRecognitionFile
} from '../../../common/communicationSupport/imageTextRecognition';
import {
  buildDialectNormalizationRequest,
  buildLocalDialectNormalization,
  hasLocalDialectNormalization,
  normalizeDialectNormalizationResponse
} from '../../../common/communicationSupport/dialectNormalization';
import {
  normalizeDialectAudioRecognitionResponse,
  validateDialectAudioFile
} from '../../../common/communicationSupport/dialectAudioRecognition';
import {
  buildAsrCorrectionSuggestions,
  extractBoardHotwords,
  extractPublicCareHotwords
} from '../../../common/communicationSupport/asrConfidenceCorrection';

const DEFAULT_COPY = {
  receiveSectionTitle: '文字转图片',
  receiveHint: '自动匹配当前图板中的图片',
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
  receivePlaceholder: '例如：想喝水、想要苹果、头疼',
  generateSequence: '生成图片序列',
  matching: '匹配中...',
  stopRecording: '停止录音',
  voiceInput: '语音输入',
  autoLanguageVoiceHint:
    '支持普通话 / 粤语自动识别，直接说即可；粤语语音会自动转为图卡词供核对。',
  cantoneseDetectedNotice:
    '检测到粤语或繁体表达，可点击「粤语转图卡词」转为普通话图卡词后再生成图片序列。',
  cantoneseRecognized:
    '粤语识别原文已填入，请先修改或转换成图卡词，再手动生成图片序列。',
  dialectRestoredNotice:
    '已恢复原识别文字，可人工修改或点击「粤语转图卡词」后再生成图片序列。',
  dialectNormalize: '粤语转图卡词',
  dialectNormalizing: '转换中...',
  dialectAiApplied: '已生成可编辑的普通话图卡词草稿，请确认后再生成图片序列。',
  dialectLocalApplied: '网络增强不可用，已用本地高置信词典生成可编辑草稿。',
  dialectRateLimitedLocalApplied:
    '增强服务请求较多，已用本地高置信词典生成可编辑草稿。',
  dialectMonthlyQuotaLocalApplied:
    '本月增强服务额度已用完，已用本地高置信词典生成可编辑草稿。',
  dialectNoChange: '没有发现可安全自动转换的词，请直接人工修改原文。',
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
  dialectAudioRateLimited:
    '粤语识别请求较多，请稍后重试；当前仍可手工输入或尝试浏览器语音。',
  dialectAudioMonthlyQuota:
    '本月增强服务额度已用完；当前仍可手工输入或尝试浏览器语音。',
  imageOcr: '图片识字',
  imageOcrTitle: '从图片提取文字',
  imageOcrPrivacy:
    '所选图片会发送到当前配置的识字服务，仅用于本次文字识别；服务端不会保存原图。',
  imageOcrChoose: '选择 JPEG、PNG 或 WebP 图片（不超过 2 MiB）',
  imageOcrSubmit: '发送并识别',
  imageOcrReading: '识别中...',
  imageOcrApplied: '识别文字已填入，可继续人工修改后再生成图片序列。',
  imageOcrNoText: '没有识别到文字，请换一张更清晰的图片。',
  imageOcrLoginRequired: '登录后可使用图片识字，当前仍可手工输入文字。',
  imageOcrUnavailable: '服务端尚未配置图片识字，当前仍可手工输入文字。',
  imageOcrFailed: '图片识字暂时不可用，当前仍可手工输入文字。',
  imageOcrRateLimited: '图片识字请求较多，请稍后重试；当前仍可手工输入文字。',
  imageOcrMonthlyQuota: '本月增强服务额度已用完；当前仍可手工输入文字。',
  resetInput: '重新输入',
  previewLabel: '预览图片',
  emptyPreview: '无',
  missingLabel: '缺词提示',
  sendToOutput: '发送到输出栏',
  fullscreen: '全屏展示',
  shareReceiverImage: '分享图片序列',
  recentHistoryTitle: '最近历史',
  historyHint: '表达与接收都会记录',
  noHistory: '还没有本地历史。',
  replaceSymbol: '替换图片',
  searchPlaceholder: '搜索标签或同义词',
  close: '关闭',
  fullscreenTitle: '接收端全屏展示',
  attributionLabel: '图片来源与许可',
  replaceAction: '换图',
  insertAction: '后加图片',
  insertSymbol: '在此项后添加图片',
  sourceBoard: '来源板',
  moveLeft: '左移',
  moveRight: '右移',
  remove: '删除',
  unmatched: '未匹配',
  matchSummaryLabel: '图片匹配',
  reviewRecommended: '请重点复核未匹配或部分匹配项',
  reviewReady: '已全部配图，发送前请确认',
  textReady: '文字仅供伙伴核对，仍需解释未图示的意思',
  voiceUnavailable: '当前环境不支持浏览器语音输入，请使用文字输入。',
  matchTypeExact: '精确匹配',
  matchTypeSynonym: '同义词匹配',
  matchTypeLexicon: '词典匹配',
  matchTypePartial: '部分匹配',
  matchTypeOnline: '在线补图',
  matchTypeAi: '智能重分词',
  matchTypeManual: '手工选择',
  matchTypeMissing: '未匹配',
  segmentationLabel: '分词结果（可修改）',
  segmentationHint:
    '用 / 分开词语；引号内的标点和空白属于原文，请保留。修改后请重新应用。',
  applySegmentation: '按此分词重新匹配',
  segmentationRequired: '请至少保留一个词语。',
  segmentationApplied: '已按人工分词重新匹配，可以继续确认。',
  segmentationNeedsReview: '已按人工分词重新匹配，请继续处理未匹配词。',
  aiResegment: 'AI 优化分词',
  aiResegmenting: 'AI 分词中...',
  aiLoginRequired: '登录后可使用 AI 增强，当前结果仍可人工修改。',
  aiUnavailable: '服务端尚未配置 AI，当前结果仍可人工修改。',
  aiFailed: 'AI 服务暂时不可用，当前结果仍可人工修改。',
  aiRateLimited: 'AI 增强请求较多，请稍后重试；当前结果仍可人工修改。',
  aiMonthlyQuota: '本月 AI 增强额度已用完，当前结果仍可人工修改。',
  aiNoImprovement: 'AI 建议未完整保留原文，已保留当前结果。',
  aiPictureRegression: 'AI 建议会改动已核对的图卡或文字位置，已保留当前结果。',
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
  receiverDraftRestored: '已恢复上次未完成的图片复核。',
  learnFromCorrections: '记住本次人工换图和删除',
  learnFromCorrectionsHint:
    '仅在当前工作区本机生效，可随时关闭；不会修改 CBoard 默认词典。',
  expressHistoryLabel: '表达',
  receiveHistoryLabel: '接收'
};

function getCatalogItemDisplayLabel(item) {
  return (item && (item.displayLabel || (item.tile && item.tile.label))) || '';
}

function getMatchTypeLabel(matchType, copy) {
  const normalizedMatchType = normalizeReceiverMatchType(matchType);
  const copyKey =
    'matchType' +
    normalizedMatchType.charAt(0).toUpperCase() +
    normalizedMatchType.slice(1);

  return copy[copyKey] || copy.matchTypeMissing;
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
  if (error?.response?.data?.code || error?.data?.code)
    return careErrorMessage(error);
  const limitScope = getCommunicationEnhancementLimitScope(error);
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.month) {
    return copy.imageOcrMonthlyQuota;
  }
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.minute) {
    return copy.imageOcrRateLimited;
  }
  const status = error && error.response && Number(error.response.status);
  if (status === 401 || status === 403) return copy.imageOcrLoginRequired;
  if (status === 503) return copy.imageOcrUnavailable;
  return copy.imageOcrFailed;
}

function getDialectAudioFailureMessage(error, copy) {
  if (error?.response?.data?.code || error?.data?.code)
    return careErrorMessage(error);
  const limitScope = getCommunicationEnhancementLimitScope(error);
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.month) {
    return copy.dialectAudioMonthlyQuota;
  }
  if (limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.minute) {
    return copy.dialectAudioRateLimited;
  }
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

async function prepareReceiverOnlineCandidate({ picture, review }) {
  const image = await readReviewedPictogramImage(
    picture,
    review,
    item => API.downloadCommunicationPictogram(item),
    readPersonalImageBlob
  );
  if ((await verifyBrowserLocalImage(image)).status !== 'available') {
    throw new Error('候选图片无法解码');
  }
  return buildRuntimeCommunicationCatalogItem({ ...picture, image });
}

function MatchRow({
  match,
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
  onCandidatePick,
  onlineCandidates,
  onOnlineCandidatePick,
  allowOnlinePreview,
  copy
}) {
  const hasMatch = Boolean(match.tile);
  const matchedLabel = getCatalogItemDisplayLabel(match.tile);

  return (
    <div className="CommunicationSupportPanel__matchRow">
      <div className="CommunicationSupportPanel__matchMain">
        <div className="CommunicationSupportPanel__matchPreview">
          {hasMatch && match.tile.textOnly ? (
            <span className="CommunicationSupportPanel__textReference">
              {match.token}
            </span>
          ) : hasMatch ? (
            <Symbol
              localOnly
              className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--preview"
              image={match.tile.tile.image}
              keyPath={match.tile.tile.keyPath}
              label={matchedLabel}
              labelpos="Below"
            />
          ) : (
            <div className="CommunicationSupportPanel__missingPreview">?</div>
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
              ? match.source === 'visual-review'
                ? '已暂配，可更换'
                : match.tile.textOnly
                ? isReceiverPunctuation(match.token)
                  ? '原文标点'
                  : '文字参照，仍需伙伴解释'
                : matchedLabel
              : copy.unmatched}
          </span>
          {hasMatch && (
            <span className="CommunicationSupportPanel__meta">
              {getMatchTypeLabel(match.matchType, copy)} ·{' '}
              {match.tile.boardName}
            </span>
          )}
        </div>
      </div>
      <div className="CommunicationSupportPanel__matchActions">
        {onlineCandidates.length > 0 && (
          <div role="group" aria-label={`${match.token}的在线补图候选`}>
            {onlineCandidates.map(candidate => (
              <Button
                key={candidate.picture.id}
                onClick={() => onOnlineCandidatePick(match.id, candidate)}
              >
                <Symbol
                  localOnly={
                    !(
                      allowOnlinePreview &&
                      resolveTrustedApiMediaUrl(candidate.picture.image)
                    )
                  }
                  image={candidate.picture.image}
                  label={candidate.picture.label}
                  labelpos="Below"
                  className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--preview"
                />
                {candidate.picture.label} ·{' '}
                {candidate.canPrefill ? '图义复核通过' : '请核对'}
              </Button>
            ))}
          </div>
        )}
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
        {hasMatch && !match.tile.textOnly && (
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
        {!hasMatch && (
          <Button size="small" onClick={() => onKeepText(match.id)}>
            保留文字
          </Button>
        )}
        <Button color="primary" size="small" onClick={() => onSwap(match.id)}>
          {copy.replaceAction}
        </Button>
        <Button color="primary" size="small" onClick={() => onInsert(match.id)}>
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
        </Button>
      </div>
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
  externalSaveError = '',
  onConfirmPreparedPhrase,
  onClarificationReply,
  boards,
  intl,
  onApplyOutput,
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
  onRecordChoice,
  onRecordCorrection,
  onRecordMissingTokens,
  onReviewMissingToken,
  missingTokenRecords,
  historyItems,
  speech,
  onSpeak,
  onCancelSpeech,
  aiAvailable,
  aiUnavailableReason,
  onAiResegment,
  onInferContext,
  contextInferencePolicy,
  dialectNormalizationAvailable,
  onNormalizeDialectText,
  dialectAudioRecognitionAvailable,
  onRecognizeDialectAudio,
  imageOcrAvailable,
  onRecognizeImageText,
  onlineSearchAvailable,
  onSearchMissingTokensOnline,
  aiImageGenerationAvailable,
  onGenerateMissingTokenPictogram,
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
  const [asrSuggestions, setAsrSuggestions] = useState([]);
  // Only the draft's voice origin survives a restart. The recognizer's raw
  // result and the speaker's acknowledgment belong to this open workspace.
  const [speakerSource, setSpeakerSource] = useState(() =>
    initialRecord?.recordStatus === 'draft' &&
    initialRecord.speakerReviewRequired
      ? { heard: '' }
      : null
  );
  const speakerSourceRef = useRef(speakerSource);
  const [checkedSpeakerKey, setCheckedSpeakerKey] = useState(null);

  function setVoiceSource(source) {
    speakerSourceRef.current = source;
    setSpeakerSource(source);
    setCheckedSpeakerKey(null);
  }

  function buildLocalReceiverDraft(...args) {
    const entry = buildReceiverHistoryEntry(...args);
    return speakerSourceRef.current
      ? { ...entry, speakerReviewRequired: true }
      : entry;
  }

  function clearRepair() {
    setRepairSource(null);
    setRepairRequested(false);
    setRepairEditing(false);
  }
  const [showPartnerGuidance, setShowPartnerGuidance] = useState(true);
  const [startSegmented, setStartSegmented] = useState(false);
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
  const [dialectSourceText, setDialectSourceText] = useState(
    () => initialRecord?.originalInputText || ''
  );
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
  const [inputNotice, setInputNotice] = useState('');
  const pendingMatchTimerRef = useRef(null);
  const matchGenerationRef = useRef(0);
  const matchBoardsRef = useRef(boards);
  matchBoardsRef.current = boards;
  const aiGenerationRef = useRef(0);
  const aiContextRef = useRef(null);
  const dialectGenerationRef = useRef(0);
  const dialectAudioGenerationRef = useRef(0);
  const dialectAudioAbortRef = useRef(null);
  const ocrGenerationRef = useRef(0);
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
            scene: 'receiver'
          });
        } catch (error) {
          /* A queue write failure must not prevent local review. */
        }
      }
    },
    [
      preparationMode,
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

  const receiverSpeechRef = useRef(null);
  const preparationModeRef = useRef(preparationMode);
  preparationModeRef.current = preparationMode;
  useEffect(
    () =>
      subscribeSpeechInterruption(owner => {
        if (receiverSpeechRef.current !== owner)
          receiverSpeechRef.current = null;
      }),
    []
  );
  useEffect(() => {
    return () => {
      assistanceRef.current = null;
      if (preparationModeRef.current) receiverSpeechRef.current?.cancel?.();
      matchGenerationRef.current += 1;
      aiGenerationRef.current += 1;
      dialectGenerationRef.current += 1;
      dialectAudioGenerationRef.current += 1;
      dialectAudioAbortRef.current?.abort();
      ocrGenerationRef.current += 1;
      if (pendingMatchTimerRef.current !== null) {
        window.clearTimeout(pendingMatchTimerRef.current);
      }
    };
  }, []);

  const reviewedSourceTextRef = useRef(
    String(initialRecord?.inputText || '').trim()
  );
  const onlineReviewGenerationRef = useRef(null);
  const reviewEditEpoch = useRef(0);
  const candidateRequest = useRef(0);
  const reviewItemsRef = useRef(reviewItems);
  reviewItemsRef.current = reviewItems;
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
          reviewedSourceTextRef.current
        );
        return next.every((item, index) => item === current[index])
          ? current
          : next;
      });
    },
    [missingTokenRecords, correctionMemory, tileCatalog]
  );

  useEffect(
    () => {
      if (
        receivePhase !== 'review' ||
        preparationMode ||
        clarificationMode ||
        onlineReviewGenerationRef.current !== matchGenerationRef.current
      )
        return;
      const editEpoch = reviewEditEpoch.current;
      const source = reviewedSourceTextRef.current;
      if (!source) return;
      const generation = matchGenerationRef.current;
      const epoch = currentImageOperationEpoch();
      let active = true;
      const isCurrent = () =>
        active &&
        editEpoch === reviewEditEpoch.current &&
        generation === matchGenerationRef.current &&
        epoch === currentImageOperationEpoch() &&
        equals(boards, matchBoardsRef.current);
      const pending = new Map();

      reviewItemsRef.current.forEach(item => {
        if (item.tile || item.personalReference) return;
        const candidate = getReceiverOnlineSuggestions(
          missingTokenRecords,
          item.token,
          source
        ).find(value => value.canPrefill);
        if (!candidate) return;
        const key = JSON.stringify([
          candidate.picture.id,
          candidate.picture.image,
          candidate.review.sha256
        ]);
        if (!pending.has(key)) {
          pending.set(
            key,
            prepareReceiverOnlineCandidate(candidate).catch(() => null)
          );
        }
        pending.get(key).then(tile => {
          if (!tile || !isCurrent()) return;
          setReviewItems(current =>
            current.map(row =>
              row.id === item.id &&
              row.token === item.token &&
              !row.tile &&
              !row.personalReference
                ? {
                    ...row,
                    tile,
                    matchType: 'synonym',
                    source: 'visual-review'
                  }
                : row
            )
          );
        });
      });
      return () => {
        active = false;
      };
    },
    [
      receivePhase,
      missingTokenRecords,
      inputText,
      boards,
      preparationMode,
      clarificationMode
    ]
  );

  const swapResults = useMemo(
    () => {
      const query = swapQuery.trim();

      const sourceToken = reviewItems.find(item => item.id === showSwapId)
        ?.token;
      const items = !query
        ? tileCatalog.slice(0, 16)
        : tileCatalog
            .filter(item => {
              return (
                item.labels.some(label => label.indexOf(query) >= 0) ||
                item.synonyms.some(synonym => synonym.indexOf(query) >= 0)
              );
            })
            .slice(0, 24);
      return items.map(item => receiverConceptTile(sourceToken, item));
    },
    [reviewItems, showSwapId, swapQuery, tileCatalog]
  );

  const missingTokens = useMemo(
    () => {
      return reviewItems
        .filter(item => !item.tile && !item.personalReference)
        .map(item => item.token);
    },
    [reviewItems]
  );

  const matchQuality = useMemo(() => buildReceiverMatchQuality(reviewItems), [
    reviewItems
  ]);

  const safeReviewItems = useMemo(
    () => protectReceiverDisplayItems(inputText, reviewItems),
    [inputText, reviewItems]
  );
  const receiveOutputPreview = useMemo(
    () => buildReceiverOutputPreview(reviewItems),
    [reviewItems]
  );
  const displayOutputPreview = useMemo(
    () => buildReceiverOutputPreview(safeReviewItems),
    [safeReviewItems]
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
    (!speechState.onDeviceLanguage || speechState.onDeviceLanguage === 'zh-CN');

  useEffect(
    () => {
      if (!onDeviceSpeechReady) setPreferOnDeviceSpeech(false);
    },
    [onDeviceSpeechReady]
  );

  function invalidatePendingMatch() {
    setCheckedSpeakerKey(null);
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

  async function openReviewForText(
    text,
    keyboardMatchButton,
    originalInputText,
    concepts
  ) {
    const generation = matchGenerationRef.current;
    const epoch = currentImageOperationEpoch();
    const isCurrent = () =>
      generation === matchGenerationRef.current &&
      epoch === currentImageOperationEpoch() &&
      equals(boards, matchBoardsRef.current);
    const options = {
      intl,
      missingTokenRecords,
      correctionMemory,
      isCurrent,
      concepts
    };
    const result =
      !concepts && !preparationMode && typeof onInferContext === 'function'
        ? await liveContextOperation.run(text, boards, options)
        : buildReceiverLoopState(text, boards, options);
    if (!result || !isCurrent()) return;
    // Matching is a user action. Cache only its selected bundled public assets,
    // never private references or a whole library, before the local-only viewer.
    if (typeof window !== 'undefined' && window.caches) {
      await prepareSelectedPackagedImages(result.reviewItems, { isCurrent });
      if (!isCurrent()) return;
    }
    reviewedSourceTextRef.current = String(
      result.inputText || text || ''
    ).trim();
    onlineReviewGenerationRef.current = generation;
    setReviewItems(result.reviewItems);
    setSegmentationDraft(
      formatCommunicationSegmentation(
        result.segmentation && result.segmentation.length
          ? result.segmentation
          : result.reviewItems.map(item => item.token)
      )
    );
    setReviewNotice(
      result.contextInference?.status === 'unavailable' ? '本地结果' : ''
    );
    receiverReviewFocusRef.current = keyboardMatchButton || null;
    setReceivePhase('review');
    closeSymbolPicker();

    if (result.missingTokens.length && onRecordMissingTokens) {
      try {
        onRecordMissingTokens(
          {
            tokens: result.missingTokens,
            rawText: result.inputText || String(text || '').trim(),
            scene: 'receiver'
          },
          isCurrent
        );
      } catch (error) {
        // Vocabulary-gap evidence must not block the receiver flow.
      }
    }

    if (onCreateDraft) {
      try {
        const entry = withReceiverRepair(
          buildLocalReceiverDraft(text, result.reviewItems, originalInputText),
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

  function scheduleReviewForText(
    text,
    keyboardMatchButton,
    originalInputText = '',
    concepts
  ) {
    const normalizedText = String(text || '');

    if (!normalizedText.trim()) {
      return;
    }

    const generation = invalidatePendingMatch();
    setReceivePhase('matching');

    pendingMatchTimerRef.current = window.setTimeout(() => {
      if (matchGenerationRef.current !== generation) {
        return;
      }

      pendingMatchTimerRef.current = null;
      openReviewForText(
        normalizedText,
        keyboardMatchButton,
        originalInputText,
        concepts
      );
    }, 30);
  }

  function normalizeInputForReview(text) {
    return buildLocalDialectNormalization(text, 'cantonese', {
      protectedTerms: getPersonalPersonTerms(tileCatalog),
      preserveSource: true
    });
  }

  function reviewReceiverInput(
    text,
    keyboardMatchButton,
    previousOriginal = ''
  ) {
    const normalized = normalizeInputForReview(text);
    if (normalized?.changed) {
      const original = previousOriginal || text;
      setDialectSourceText(original);
      setInputText(normalized.normalizedText);
      setInputNotice(
        `已自动将粤语「${normalized.sourceText}」转为图卡词，可核对或恢复原文。`
      );
      scheduleReviewForText(
        normalized.normalizedText,
        keyboardMatchButton,
        original
      );
      return;
    }
    setInputText(text);
    setDialectSourceText(previousOriginal);
    scheduleReviewForText(text, keyboardMatchButton, previousOriginal);
  }

  function handleInputTextChange(nextText) {
    setCheckedSpeakerKey(null);
    if (onCancelSpeech) onCancelSpeech();
    dialectGenerationRef.current += 1;
    dialectAudioGenerationRef.current += 1;
    invalidatePendingMatch();
    if (repairRequested) setRepairEditing(true);
    reviewedSourceTextRef.current = '';
    setInputText(nextText);
    setAsrSuggestions([]);
    setDialectSourceText('');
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
          buildLocalReceiverDraft(nextText, []),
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
    if (preparationMode) {
      scheduleReviewForText(inputText, keyboardMatchButton);
    } else {
      reviewReceiverInput(inputText, keyboardMatchButton, dialectSourceText);
    }
  }

  function handleApplyReceiveOutput() {
    if (preparationMode || needsSpeakerCheck) return;
    if (reviewItems.some(item => !item.tile)) {
      setReviewNotice('请先处理未匹配词，避免输出时遗漏原意。');
      return;
    }
    const outputItems = buildReceiverOutputPreview(safeReviewItems);

    if (!outputItems.length) {
      return;
    }

    onApplyOutput(outputItems);
  }

  const meaning = buildReceiverMeaningAssessment(inputText, reviewItems);
  const fallbackCatalog = useMemo(
    () => buildCommunicationTileCatalog(defaultBoards.advanced, intl),
    [intl]
  );
  const meaningKey = JSON.stringify([
    inputText,
    reviewItems,
    currentImageOperationEpoch()
  ]);
  const speakerKey = JSON.stringify([
    meaningKey,
    dialectSourceText,
    segmentationDraft
  ]);
  const speakerHasWords = /[\p{L}\p{N}]/u.test(inputText);
  const needsSpeakerCheck = Boolean(
    speakerSource && (!speakerHasWords || checkedSpeakerKey !== speakerKey)
  );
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
      needsSpeakerCheck ||
      assistanceRef.current !== meaningKeyRef.current ||
      displayOpeningRef.current
    )
      return;
    const nextItems = prepareReceiverAssistedItems(reviewItems, inputText);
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
        buildLocalReceiverDraft(inputText, nextItems, dialectSourceText),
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

  function handleOpenDisplay(items = safeReviewItems, assisted = false) {
    if (needsSpeakerCheck || displayOpeningRef.current) return;
    const displayItems = protectReceiverDisplayItems(inputText, items);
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
    setStartSegmented(false);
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
      buildReceiverHistoryEntry(inputText, displayItems, dialectSourceText),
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
    setShowDisplay(true);
    if (!assisted) handleReplayDisplay();
  }

  function handleCloseDisplay() {
    displayOpeningRef.current = false;
    stopDisplaySpeech();
    setShowDisplay(false);
    setDisplayRecordId(null);
  }

  function stopDisplaySpeech() {
    const playback = receiverSpeechRef.current;
    if (!playback?.ownedByDisplay) return;
    receiverSpeechRef.current = null;
    playback.cancel?.();
  }

  function handleReplayDisplay(segmentText, ownedByDisplay = true) {
    const text = (typeof segmentText === 'string'
      ? segmentText
      : inputText
    ).trim();
    if (!text || !onSpeak) return false;
    if (onCancelSpeech) {
      onCancelSpeech();
    }
    const playback = { cancel: onCancelSpeech, ownedByDisplay };
    receiverSpeechRef.current = playback;
    const releasePlayback = () => {
      if (receiverSpeechRef.current === playback)
        receiverSpeechRef.current = null;
    };
    onSpeak(text, releasePlayback, { playbackOwner: playback });
    return true;
  }

  function handleFeedbackPersistenceFailure(feedback) {
    setReviewNotice(copy.feedbackSaveFailed);
    if (feedback !== RECEIVER_PATIENT_FEEDBACK.repeatRequested) {
      handleCloseDisplay();
    }
    return false;
  }

  function handlePatientFeedback(feedback, event) {
    if (feedback === RECEIVER_PATIENT_FEEDBACK.notUnderstood) {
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

  function handleReceiverChoice(optionId) {
    if (
      !displayRecordId ||
      !onRecordChoice ||
      activeDraftRef.current?.id !== displayRecordId
    )
      return false;
    try {
      const saved = onRecordChoice(displayRecordId, optionId);
      if (!saved || saved.receiverChoiceId !== optionId) return false;
      setActiveDraft(saved);
      return true;
    } catch (_) {
      return false;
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
    setVoiceSource(
      record?.recordStatus === 'draft' && record.speakerReviewRequired
        ? { heard: '' }
        : null
    );
    setInputText(restored.inputText);
    setDialectSourceText(record?.originalInputText || '');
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

  function restoreRepairOriginal() {
    if (!repairSource) return false;
    return applyRestoredReceiver(
      restoreReceiverLoopState(repairSource, boards, { intl }),
      repairSource
    );
  }

  function showHistoryRecord(record, startSegmented = false) {
    const playback = buildReceiverHistoryPlayback(
      getEffectiveReceiverHistoryEntry(record, receiverHistoryCorrections),
      record
    );
    let repairStatus = 'unavailable';
    try {
      repairStatus = getHistoryRepairStatus?.(record.id) || repairStatus;
    } catch (_) {
      /* History can still be read when the repair store is unavailable. */
    }
    setHistoryDisplay({
      record,
      playback,
      repairStatus,
      startSegmented,
      archive: false,
      error: '',
      epoch: currentImageOperationEpoch()
    });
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
          buildReceiverHistoryEntry(
            playback.inputText,
            playback.reviewItems,
            record.originalInputText
          ),
          record
        ),
        { fromHistory: true }
      );
      const restored = restoreReceiverLoopState(saved, boards, { intl });
      if (!applyRestoredReceiver(restored, saved))
        throw new Error('更正草稿未能恢复。');
      setRepairSource(record);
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
              buildLocalReceiverDraft(
                inputText,
                reviewItems,
                dialectSourceText
              ),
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
    const beforeItems = reviewItemsRef.current;
    reviewEditEpoch.current += 1;
    setCheckedSpeakerKey(null);
    if (repairRequested) setRepairEditing(true);
    aiGenerationRef.current += 1;
    setIsAiResegmenting(false);
    const showEdit = () => {
      reviewItemsRef.current = nextItems;
      setReviewItems(nextItems);
      setSegmentationDraft(
        formatCommunicationSegmentation(nextItems.map(item => item.token))
      );
    };
    if (!holdOnFailure || clarificationMode) showEdit();
    if (clarificationMode) return true;

    let saved;
    try {
      const draft = activeDraftRef.current;
      const entry = buildLocalReceiverDraft(
        inputText,
        nextItems,
        dialectSourceText
      );
      saved =
        draft?.recordStatus === 'draft'
          ? onUpdateDraft?.(draft, entry)
          : onCreateDraft?.(withReceiverRepair(entry, repairSource));
      if (!saved) throw new Error('draft unavailable');
      setActiveDraft(saved);
      if (holdOnFailure) showEdit();
    } catch (_) {
      setDraftSaveError('图片修改尚未保存，请保留当前页面并重试。');
      return false;
    }

    try {
      onRecordCorrection?.(
        buildReceiverCorrectionFromEdit(
          saved,
          action,
          beforeItems,
          nextItems,
          itemId,
          {
            isUsedForLearning: learn
          }
        )
      );
    } catch (_) {
      // Corrections are maintenance data and must not block communication.
    }
    return true;
  }

  function beginCandidateSelection(id) {
    const request = ++candidateRequest.current;
    const key = meaningKeyRef.current;
    const generation = matchGenerationRef.current;
    const imageEpoch = currentImageOperationEpoch();
    const editEpoch = reviewEditEpoch.current;
    const target = reviewItemsRef.current.find(item => item.id === id);
    return () =>
      target &&
      request === candidateRequest.current &&
      key === meaningKeyRef.current &&
      generation === matchGenerationRef.current &&
      imageEpoch === currentImageOperationEpoch() &&
      editEpoch === reviewEditEpoch.current &&
      reviewItemsRef.current.includes(target);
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
    setDialectSourceText(dialectSourceText || result.sourceText);
    setReviewItems([]);
    setSegmentationDraft('');
    setReviewNotice('');
    setReceivePhase('idle');
    setDisplayRecordId(null);
    setInputNotice(notice);
    closeSymbolPicker();
  }

  async function handleNormalizeDialectText() {
    const localResult = normalizeInputForReview(inputText);
    if (!localResult) {
      setInputNotice(copy.dialectNoChange);
      return;
    }

    const request = buildDialectNormalizationRequest({
      text: localResult.sourceText,
      dialect: 'cantonese',
      pictogramVocabulary: tileCatalog
        .filter(item => !isPrivatePerson(item))
        .flatMap(item => [item.displayLabel, ...item.labels, ...item.synonyms])
    });
    const generation = dialectGenerationRef.current + 1;
    dialectGenerationRef.current = generation;
    setIsDialectNormalizing(true);
    setInputNotice('');

    let result = null;
    let usedServer = false;
    let serverFailureNotice = '';
    if (
      dialectNormalizationAvailable &&
      request.text === localResult.sourceText &&
      !getPersonalPersonTerms(tileCatalog).some(name =>
        inputText.includes(name)
      ) &&
      typeof onNormalizeDialectText === 'function'
    ) {
      try {
        result = normalizeDialectNormalizationResponse(
          await onNormalizeDialectText(request),
          {
            sourceText: request.text,
            dialect: request.dialect
          }
        );
        usedServer = Boolean(result);
      } catch (error) {
        const limitScope = getCommunicationEnhancementLimitScope(error);
        if (error?.response?.data?.code || error?.data?.code) {
          serverFailureNotice = careErrorMessage(error);
        } else if (
          limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.month
        ) {
          serverFailureNotice = copy.dialectMonthlyQuotaLocalApplied;
        } else if (
          limitScope === COMMUNICATION_ENHANCEMENT_LIMIT_SCOPES.minute
        ) {
          serverFailureNotice = copy.dialectRateLimitedLocalApplied;
        }
        result = null;
      }
    }

    if (dialectGenerationRef.current !== generation) return;
    setIsDialectNormalizing(false);
    result = result || localResult;

    if (!result.changed) {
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
    dialectAudioAbortRef.current?.abort();
    dialectAudioAbortRef.current = null;
    setShowDialectAudioDialog(false);
    setDialectAudioFile(null);
    setDialectAudioConsent(false);
    setDialectAudioNotice('');
    setIsDialectAudioRecognizing(false);
  }

  function acceptsPictogramSpeech({ text, concepts }) {
    if (!concepts.length) return false;
    const { reviewItems } = buildReceiverLoopState(text, boards, {
      intl,
      concepts
    });
    return reviewItems.some(item => item.tile && !item.tile.textOnly);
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
    dialectAudioGenerationRef.current = generation;
    const controller = new AbortController();
    dialectAudioAbortRef.current = controller;
    setIsDialectAudioRecognizing(true);
    setDialectAudioNotice('');

    try {
      const transcribe = async (file, signal) =>
        normalizeDialectAudioRecognitionResponse(
          await onRecognizeDialectAudio(file, signal)
        );
      const result = speechState?.recognizeAudioFile
        ? await speechState.recognizeAudioFile(dialectAudioFile, {
            transcribe,
            signal: controller.signal,
            vocabulary: extractPublicCareHotwords(),
            acceptsOmni: acceptsPictogramSpeech
          })
        : await transcribe(dialectAudioFile, controller.signal);
      if (dialectAudioGenerationRef.current !== generation) return;
      if (!result) {
        setDialectAudioNotice(copy.dialectAudioNoText);
        return;
      }

      invalidatePendingMatch();
      dialectGenerationRef.current += 1;
      setVoiceSource({ heard: result.text });
      setInputText(result.text);
      setDialectSourceText(result.text);
      setReviewItems([]);
      setSegmentationDraft('');
      setReviewNotice('');
      setReceivePhase('idle');
      setDisplayRecordId(null);
      setInputNotice(copy.dialectAudioApplied);
      closeDialectAudioDialog();
      if (result.concepts?.length) {
        scheduleReviewForText(result.text, null, result.text, result.concepts);
      }
    } catch (error) {
      if (dialectAudioGenerationRef.current === generation) {
        setDialectAudioNotice(getDialectAudioFailureMessage(error, copy));
      }
    } finally {
      if (dialectAudioAbortRef.current === controller) {
        dialectAudioAbortRef.current = null;
      }
      if (dialectAudioGenerationRef.current === generation) {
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
    ocrGenerationRef.current = generation;
    setIsOcrReading(true);
    setInputNotice('');

    try {
      const result = normalizeImageTextRecognitionResponse(
        await onRecognizeImageText(ocrImage)
      );
      if (ocrGenerationRef.current !== generation) {
        return;
      }
      if (!result.text) {
        setInputNotice(copy.imageOcrNoText);
        return;
      }

      invalidatePendingMatch();
      setVoiceSource(null);
      setInputText(result.text);
      setDialectSourceText('');
      setReviewItems([]);
      setSegmentationDraft('');
      setReviewNotice('');
      setReceivePhase('idle');
      setDisplayRecordId(null);
      setInputNotice(copy.imageOcrApplied);
      closeOcrDialog();
    } catch (error) {
      if (ocrGenerationRef.current === generation) {
        setInputNotice(getOcrFailureMessage(error, copy));
      }
    } finally {
      if (ocrGenerationRef.current === generation) {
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
    dialectGenerationRef.current += 1;
    closeDialectAudioDialog();
    invalidatePendingMatch();
    if (isListening && speechState) {
      speechState.stopListening();
    }
    if (activeDraft && onDiscardResumableRecord) {
      try {
        onDiscardResumableRecord(activeDraft.id, { expected: activeDraft });
      } catch (error) {
        // Clearing the visible workspace must remain available offline.
      }
    }
    clearRepair();
    setVoiceSource(null);
    setReceivePhase('idle');
    setReviewItems([]);
    setSegmentationDraft('');
    setReviewNotice('');
    setInputText('');
    setAsrSuggestions([]);
    setDialectSourceText('');
    setIsDialectNormalizing(false);
    setInputNotice('');
    setShowDisplay(false);
    setActiveDraft(null);
    closeSymbolPicker();
  }

  async function handleAiResegmentation() {
    if (preparationMode) return;
    if (!aiAvailable || typeof onAiResegment !== 'function') {
      setReviewNotice(aiUnavailableReason || copy.aiLoginRequired);
      return;
    }
    if (!validateResegmentSource(inputText)) {
      setReviewNotice('AI 优化支持 1–120 字，请分段处理；原文已保留。');
      return;
    }

    const request = buildCommunicationAiResegmentRequest({
      text: inputText,
      reviewItems,
      boards,
      intl
    });
    const generation = aiGenerationRef.current + 1;
    aiGenerationRef.current = generation;
    setPendingAiSuggestion(null);
    setIsAiResegmenting(true);
    setReviewNotice('');

    try {
      const response = await onAiResegment(request);
      if (aiGenerationRef.current !== generation) return;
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
      setPendingAiSuggestion({ applied, generation });
      setReviewNotice('AI 建议已返回，请比较后选择采用；当前结果尚未改变。');
    } catch (error) {
      if (aiGenerationRef.current === generation) {
        setReviewNotice(getAiFailureMessage(error, copy));
      }
    } finally {
      if (aiGenerationRef.current === generation) {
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
    const { applied } = pendingAiSuggestion;
    const nextItems = applied.reviewItems;
    const nextMissingTokens = nextItems
      .filter(item => !item.tile)
      .map(item => item.token);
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
    buildLocalReceiverDraft(inputText, reviewItems, dialectSourceText),
    repairSource
  );
  const draftSaved = Boolean(
    activeDraft &&
      (activeDraft.recordStatus !== 'draft' ||
        Boolean(activeDraft.speakerReviewRequired) ===
          Boolean(currentDraftEntry.speakerReviewRequired)) &&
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
  function replaceSelectedSpeechText(word) {
    const input = receiverInputRef.current;
    if (!input || input.value !== inputText) return;
    const { selectionStart, selectionEnd } = input;
    if (selectionStart === selectionEnd) {
      setInputNotice('请先在原话中选中要替换的一段。');
      input.focus();
      return;
    }
    const next =
      inputText.slice(0, selectionStart) + word + inputText.slice(selectionEnd);
    input.setSelectionRange(selectionEnd, selectionEnd);
    handleInputTextChange(next);
    input.focus();
  }

  return (
    <div
      className={`CommunicationSupportPanel__content${
        !preparationMode && !clarificationMode
          ? ' CommunicationSupportPanel__content--receiver'
          : ''
      }`}
    >
      <Dialog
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
      <div className="CommunicationSupportPanel__section">
        <div className="CommunicationSupportPanel__sectionHeader">
          <h4>{copy.receiveSectionTitle}</h4>
          <span className="CommunicationSupportPanel__hint">
            {copy.receiveHint}
          </span>
        </div>
        {!aiAvailable && aiUnavailableReason && (
          <p role="status">{aiUnavailableReason}</p>
        )}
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
                  void speechState.installOnDeviceLanguage('zh-CN');
                  return;
                }
                if (speechState.checkOnDeviceAvailability) {
                  void speechState.checkOnDeviceAvailability('zh-CN');
                }
              }}
            >
              {getOnDeviceSpeechActionLabel(onDeviceSpeechStatus, copy)}
            </Button>
          </div>
        )}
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
                onClick={() =>
                  handleReplayDisplay(repairSource.inputText, false)
                }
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
                disabled={!repairSource}
              >
                我换个说法
              </Button>
              <Button
                onClick={() => startRepair('pictures')}
                disabled={!repairSource}
              >
                调整图片
              </Button>
              {repairEditing && repairSource && (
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
        <TextField
          id="receiver-input"
          fullWidth
          label="家属原话"
          inputRef={receiverInputRef}
          multiline
          minRows={2}
          maxRows={4}
          value={isListening ? speechState.interimText || inputText : inputText}
          variant="outlined"
          placeholder={isListening ? copy.listening : copy.receivePlaceholder}
          onChange={event => {
            if (!isListening) {
              handleInputTextChange(event.target.value);
            }
          }}
          InputProps={{ readOnly: isListening }}
        />
        {speakerSource && !isListening && (
          <section
            className="CommunicationSupportPanel__environmentNotice"
            aria-label="说话者核对原话"
          >
            <strong>请刚才说话的人核对原话</strong>
            {speakerSource.heard && <p>最初听写：{speakerSource.heard}</p>}
            {inputText && inputText !== speakerSource.heard && (
              <p>当前要表达：{inputText}</p>
            )}
            <p>
              原话里有「唔／冇」吗？留意多听或漏听的字。再核对动作、选择词「定」、时间和给谁。
            </p>
            {!speakerHasWords && (
              <p role="status">没有可核对的词，请补写原话或重新录音。</p>
            )}
            <Button onClick={() => receiverInputRef.current?.focus()}>
              改正原话
            </Button>
            <details>
              <summary>改正听错的关键词</summary>
              <p>
                在原话框选中听错的一段，再点你实际说的词。漏了一段也可以直接在原话框补写。
              </p>
              {[
                '定',
                '而家',
                '等阵',
                '先',
                '唔',
                '冇',
                '饮',
                '递',
                '畀我',
                '畀佢'
              ].map(word => (
                <Button
                  key={word}
                  onClick={() => replaceSelectedSpeechText(word)}
                >
                  {word}
                </Button>
              ))}
              <Button onClick={() => replaceSelectedSpeechText('')}>
                删除选中的多听文字
              </Button>
            </details>
            {receivePhase === 'review' && (
              <Button
                color="primary"
                variant="outlined"
                disabled={!needsSpeakerCheck || !speakerHasWords}
                onClick={() => setCheckedSpeakerKey(speakerKey)}
              >
                {needsSpeakerCheck ? '我已核对这句原话' : '这句原话已核对'}
              </Button>
            )}
          </section>
        )}
        {isListening && (
          <div
            className="CommunicationSupportPanel__audioLevel"
            aria-live="polite"
          >
            {speechState.audioLevelAvailable ? (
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
              <span
                className="CommunicationSupportPanel__audioLevelFallback"
                role="status"
              >
                {copy.liveAudioFallback}
              </span>
            )}
          </div>
        )}
        <div className="CommunicationSupportPanel__actions">
          <Button
            className="CommunicationSupportPanel__receiverMainAction"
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
          {!preparationMode && (
            <>
              {speechState && speechState.isAvailable && (
                <Button
                  color="primary"
                  variant="outlined"
                  onClick={() => {
                    if (isListening) {
                      speechState.stopListening();
                      return;
                    }

                    setVoiceSource(null);
                    const speechGeneration = invalidatePendingMatch();
                    dialectGenerationRef.current += 1;
                    const publicCareHotwords = extractPublicCareHotwords();
                    const localBoardHotwords = extractBoardHotwords(boards);
                    if (typeof window !== 'undefined') {
                      window.__tuyujiaLastSenseVoiceMeta = null;
                    }
                    setAsrSuggestions([]);
                    setInputText('');
                    setDialectSourceText('');
                    setInputNotice('');
                    setReviewItems([]);
                    setReceivePhase('idle');
                    speechState.startListening(
                      (finalText, metadata) => {
                        if (matchGenerationRef.current !== speechGeneration) {
                          return;
                        }
                        if (metadata?.concepts?.length) {
                          setVoiceSource({ heard: finalText });
                          setInputText(finalText);
                          scheduleReviewForText(
                            finalText,
                            null,
                            '',
                            metadata.concepts
                          );
                          return;
                        }
                        const svMeta =
                          typeof window !== 'undefined'
                            ? window.__tuyujiaLastSenseVoiceMeta || null
                            : null;
                        setAsrSuggestions(
                          buildAsrCorrectionSuggestions(
                            finalText,
                            svMeta,
                            localBoardHotwords
                          )
                        );

                        if (finalText?.trim())
                          setVoiceSource({ heard: finalText.trim() });
                        reviewReceiverInput(finalText);
                      },
                      {
                        language: isSenseVoiceSpeech ? 'auto' : 'zh-CN',
                        processLocally:
                          !isSenseVoiceSpeech && preferOnDeviceSpeech,
                        vocabulary: publicCareHotwords,
                        acceptsOmni: acceptsPictogramSpeech
                      }
                    );
                  }}
                >
                  {isListening ? copy.stopRecording : copy.voiceInput}
                </Button>
              )}
              {speechState?.microphoneOmniAvailable && (
                <span className="CommunicationSupportPanel__hint">
                  录音会发送至阿里云百炼生成候选图卡，请在取得说话者同意后录音。
                </span>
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
              {hasDetectedDialectText && (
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
              <Button
                color="primary"
                variant="outlined"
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
                {copy.imageOcr}
              </Button>
              <Button
                color="primary"
                variant="outlined"
                onClick={handleResetReceive}
              >
                {copy.resetInput}
              </Button>
            </>
          )}
        </div>
        {!preparationMode && speechState && speechState.isAvailable && (
          <div
            className="CommunicationSupportPanel__hint"
            data-testid="receiver-auto-language-hint"
          >
            {copy.autoLanguageVoiceHint}
          </div>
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
        {effectiveInputNotice && (
          <div
            className="CommunicationSupportPanel__environmentNotice"
            role="status"
          >
            {effectiveInputNotice}
          </div>
        )}
        {asrSuggestions.length > 0 && (
          <div
            className="CommunicationSupportPanel__environmentNotice"
            role="region"
            aria-label="语音同音纠偏建议"
          >
            <span>疑似近音识别，可一键改写：</span>
            {asrSuggestions.map(item => (
              <Button
                key={item.id}
                size="small"
                color="primary"
                variant="outlined"
                style={{ marginLeft: 8 }}
                onClick={() => {
                  const next = item.replacementText;
                  setAsrSuggestions([]);
                  setDialectSourceText('');
                  setInputText(next);
                  setInputNotice(`已按近音建议改写为「${next}」`);
                  scheduleReviewForText(next);
                }}
              >
                {`「${item.original}」→「${item.suggested}」`}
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
          <div className="CommunicationSupportPanel__missing">
            {speechError}
          </div>
        )}
        {!preparationMode && !clarificationMode && (
          <div className="CommunicationSupportPanel__examples">
            {CBOARD_COMMUNICATION_EXAMPLE_PHRASES.map(phrase => (
              <button
                key={phrase}
                className="CommunicationSupportPanel__example"
                onClick={() => handleInputTextChange(phrase)}
              >
                {phrase}
              </button>
            ))}
          </div>
        )}
        {receivePhase === 'review' && (
          <div className="CommunicationSupportPanel__results">
            {preparationMode && <p aria-label="待收藏完整句子">{inputText}</p>}
            <div
              className={
                matchQuality.needsReview || meaning.requiresAssistance
                  ? 'CommunicationSupportPanel__quality CommunicationSupportPanel__quality--review'
                  : 'CommunicationSupportPanel__quality CommunicationSupportPanel__quality--ready'
              }
              role="status"
              aria-live="polite"
            >
              <strong>{copy.matchSummaryLabel}：</strong>
              {meaning.pictureCount}/{meaning.meaningfulCount}
              （不含标点；不是理解程度）
              {matchQuality.textOnlyCount > 0 && (
                <span> · 保留文字 {matchQuality.textOnlyCount} 项</span>
              )}
              <span>
                {' · '}
                {meaning.requiresAssistance
                  ? '尚有意思未图示，需要伙伴解释'
                  : matchQuality.needsReview
                  ? copy.reviewRecommended
                  : matchQuality.textOnlyCount > 0
                  ? copy.textReady
                  : copy.reviewReady}
              </span>
            </div>
            {!preparationMode && !clarificationMode && (
              <Button
                className="CommunicationSupportPanel__receiverMainAction"
                color="primary"
                variant="outlined"
                ref={receiverFullscreenRef}
                disabled={!reviewItems.length || needsSpeakerCheck}
                onClick={() => handleOpenDisplay()}
              >
                {copy.fullscreen}
              </Button>
            )}
            {meaning.requiresAssistance && (
              <section aria-label="尚需伙伴解释" role="status">
                <p>
                  尚需解释：
                  {meaning.unresolvedMeaningItems
                    .map(
                      item =>
                        `${item.token}（${item.explanation || item.role}）`
                    )
                    .join('、')}
                </p>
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
                  <Button
                    disabled={needsSpeakerCheck}
                    onClick={() => handleOpenDisplay()}
                  >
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
            <div className="CommunicationSupportPanel__segmentationEditor">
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
            <div className="CommunicationSupportPanel__resultMeta">
              {copy.previewLabel}：
              {receiveOutputPreview.map(item => item.label).join(' / ') ||
                copy.emptyPreview}
            </div>
            <div className="CommunicationSupportPanel__matches">
              {reviewItems.map(match => (
                <MatchRow
                  key={match.id}
                  match={match}
                  candidates={
                    match.personalReference
                      ? []
                      : getLocalPictogramCandidates(
                          match.token,
                          tileCatalog,
                          fallbackCatalog
                        )
                  }
                  onlineCandidates={
                    !match.personalReference &&
                    (!match.tile || match.source === 'visual-review')
                      ? getReceiverOnlineSuggestions(
                          missingTokenRecords,
                          match.token,
                          inputText
                        )
                      : []
                  }
                  allowOnlinePreview={
                    onlineSearchAvailable &&
                    onlineReviewGenerationRef.current ===
                      matchGenerationRef.current
                  }
                  onOnlineCandidatePick={async (id, candidate) => {
                    const isCurrent = beginCandidateSelection(id);
                    try {
                      const tile = await prepareReceiverOnlineCandidate(
                        candidate
                      );
                      if (!tile || !isCurrent()) return;
                      persistReceiverEdit(
                        RECEIVER_CORRECTION_ACTIONS.replace,
                        id,
                        replaceReceiverReviewItem(
                          reviewItemsRef.current,
                          id,
                          tile
                        ),
                        true,
                        false
                      );
                    } catch (_) {
                      if (isCurrent())
                        setReviewNotice('候选图片下载或核验未完成，可重试。');
                    }
                  }}
                  onCandidatePick={async (id, candidate) => {
                    if (candidatePendingRef.current) return;
                    candidatePendingRef.current = true;
                    const isCurrent = beginCandidateSelection(id);
                    const replacement = replaceReceiverReviewItem(
                      reviewItemsRef.current,
                      id,
                      candidate
                    ).filter(item => item.id === id);
                    try {
                      await prepareSelectedPackagedImages(replacement, {
                        isCurrent
                      });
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
                        replaceReceiverReviewItem(
                          reviewItemsRef.current,
                          id,
                          candidate
                        ),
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
                  copy={copy}
                />
              ))}
            </div>
            {!!missingTokens.length && (
              <div className="CommunicationSupportPanel__missing">
                {copy.missingLabel}：{missingTokens.join('、')}
              </div>
            )}
            <div className="CommunicationSupportPanel__actions">
              {!preparationMode && !clarificationMode && (
                <Button
                  color="primary"
                  variant="contained"
                  onClick={handleApplyReceiveOutput}
                  disabled={
                    needsSpeakerCheck ||
                    !receiveOutputPreview.length ||
                    missingTokens.length > 0 ||
                    safeReviewItems !== reviewItems ||
                    meaning.requiresAssistance
                  }
                >
                  {copy.sendToOutput}
                </Button>
              )}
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
                    !receiveOutputPreview.length || missingTokens.length > 0
                  }
                />
              ) : (
                clarificationMode && (
                  <Button
                    color="primary"
                    variant="outlined"
                    onClick={() => handleOpenDisplay()}
                    disabled={!reviewItems.length || needsSpeakerCheck}
                  >
                    展示这句回问
                  </Button>
                )
              )}
            </div>
          </div>
        )}
      </div>

      {!preparationMode && !clarificationMode && (
        <div className="CommunicationSupportPanel__section">
          <div className="CommunicationSupportPanel__sectionHeader">
            <h4>{copy.recentHistoryTitle}</h4>
            <span className="CommunicationSupportPanel__hint">
              {copy.historyHint}
            </span>
          </div>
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
        </div>
      )}

      {onReviewMissingToken && (
        <MissingTokenQueue
          records={missingTokenRecords}
          catalog={tileCatalog}
          sourceText={inputText}
          onReview={onReviewMissingToken}
          onlineSearchAvailable={onlineSearchAvailable}
          onSearchOnline={onSearchMissingTokensOnline}
          aiImageGenerationAvailable={aiImageGenerationAvailable}
          onGeneratePictogram={onGenerateMissingTokenPictogram}
        />
      )}

      <Dialog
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
        open={showDisplay}
        title={copy.fullscreenTitle}
        items={displayOutputPreview}
        feedbackQuestion={copy.feedbackQuestion}
        understoodLabel={copy.feedbackUnderstood}
        notUnderstoodLabel={copy.feedbackNotUnderstood}
        repeatRequestedLabel={copy.feedbackRepeatRequested}
        attributionLabel={copy.attributionLabel}
        shareLabel={copy.shareReceiverImage}
        speechText={inputText}
        originalInputText={dialectSourceText}
        sequence={
          buildReceiverHistoryEntry(inputText, safeReviewItems)
            .pictogramSequence
        }
        startSegmented={startSegmented}
        onStop={stopDisplaySpeech}
        onClose={handleCloseDisplay}
        onFeedback={handlePatientFeedback}
        onReplay={handleReplayDisplay}
        onShare={onShareReceiver}
        savedChoiceId={
          activeDraft?.id === displayRecordId
            ? activeDraft.receiverChoiceId
            : undefined
        }
        onRecordChoice={
          displayRecordId && onRecordChoice ? handleReceiverChoice : undefined
        }
      />
      {historyDisplay && (
        <ReceiverDisplay
          key={`${historyDisplay.record.id}-${historyDisplay.archive}`}
          open
          title={
            historyDisplay.archive ? '当时图卡 · 只读历史快照' : '历史回看'
          }
          readOnly
          savedChoiceId={historyDisplay.record.receiverChoiceId}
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
          originalInputText={historyDisplay.record.originalInputText}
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
          onFeedback={() => {}}
          onReplay={() => false}
        />
      )}
    </div>
  );
}

ReceiverLoopPanel.propTypes = {
  preparationMode: PropTypes.bool,
  externalSaveError: PropTypes.string,
  onConfirmPreparedPhrase: PropTypes.func,
  onClarificationReply: PropTypes.func,
  boards: PropTypes.arrayOf(PropTypes.object).isRequired,
  intl: PropTypes.object,
  initialRecord: PropTypes.object,
  receiverRecords: PropTypes.array,
  receiverHistoryCorrections: PropTypes.array,
  getHistoryRepairStatus: PropTypes.func,
  onApplyOutput: PropTypes.func,
  onJumpBoard: PropTypes.func.isRequired,
  onAppendHistory: PropTypes.func,
  onCreateDraft: PropTypes.func,
  onUpdateDraft: PropTypes.func,
  onConfirmDraft: PropTypes.func,
  onDiscardResumableRecord: PropTypes.func,
  onRecordPatientFeedback: PropTypes.func,
  onRecordChoice: PropTypes.func,
  onRecordCorrection: PropTypes.func,
  onRecordMissingTokens: PropTypes.func,
  onReviewMissingToken: PropTypes.func,
  missingTokenRecords: PropTypes.arrayOf(PropTypes.object),
  historyItems: PropTypes.arrayOf(PropTypes.object),
  onSpeak: PropTypes.func,
  onCancelSpeech: PropTypes.func,
  speech: PropTypes.shape({
    isAvailable: PropTypes.bool,
    isSenseVoice: PropTypes.bool,
    isListening: PropTypes.bool,
    interimText: PropTypes.string,
    error: PropTypes.string,
    audioLevel: PropTypes.number,
    audioLevelAvailable: PropTypes.bool,
    onDeviceSupported: PropTypes.bool,
    onDeviceStatus: PropTypes.string,
    onDeviceLanguage: PropTypes.string,
    checkOnDeviceAvailability: PropTypes.func,
    installOnDeviceLanguage: PropTypes.func,
    stopListening: PropTypes.func,
    startListening: PropTypes.func
  }),
  aiAvailable: PropTypes.bool,
  aiUnavailableReason: PropTypes.string,
  onAiResegment: PropTypes.func,
  onInferContext: PropTypes.func,
  contextInferencePolicy: PropTypes.oneOf(['pos', 'dep']),
  dialectNormalizationAvailable: PropTypes.bool,
  onNormalizeDialectText: PropTypes.func,
  dialectAudioRecognitionAvailable: PropTypes.bool,
  onRecognizeDialectAudio: PropTypes.func,
  imageOcrAvailable: PropTypes.bool,
  onRecognizeImageText: PropTypes.func,
  onlineSearchAvailable: PropTypes.bool,
  onSearchMissingTokensOnline: PropTypes.func,
  aiImageGenerationAvailable: PropTypes.bool,
  onGenerateMissingTokenPictogram: PropTypes.func,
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
  onRecordChoice: null,
  onRecordCorrection: null,
  onRecordMissingTokens: null,
  historyItems: [],
  onSpeak: null,
  onCancelSpeech: null,
  speech: null,
  aiAvailable: false,
  aiUnavailableReason: '',
  onAiResegment: null,
  onInferContext: null,
  contextInferencePolicy: 'pos',
  dialectNormalizationAvailable: false,
  onNormalizeDialectText: null,
  dialectAudioRecognitionAvailable: false,
  onRecognizeDialectAudio: null,
  imageOcrAvailable: false,
  onRecognizeImageText: null,
  onlineSearchAvailable: false,
  onSearchMissingTokensOnline: null,
  aiImageGenerationAvailable: false,
  onGenerateMissingTokenPictogram: null,
  onShareReceiver: null,
  correctionMemory: null,
  onReviewMissingToken: null,
  missingTokenRecords: [],
  copyOverrides: null
};
