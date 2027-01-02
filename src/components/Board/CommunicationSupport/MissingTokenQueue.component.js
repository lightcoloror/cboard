import { reviewCue, visualHint } from '../../../common/communicationSupport/pictureReviewPolicy';
import { analyzeLabel } from '../../../common/communicationSupport/aacPictogramPolicy';
import {
  GENERAL_PICTURE_BOARD_ID,
  resolvePictureDestination,
  resolveStoredPictureDestination,
  suggestPictureClassification
} from '../../../common/communicationSupport/pictureDestination';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getSemanticCandidateHint } from '../../../common/communicationSupport/pictogramSemantics';
import { findExistingImageSuggestions } from '../../../common/communicationSupport/existingImageSuggestions';
import { loadPersonalImagePreferences } from '../../../common/communicationSupport/localData';
import API, { resolveTrustedApiMediaUrl } from '../../../api';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import TextField from '@material-ui/core/TextField';
import InputImage from '../../UI/InputImage';
import Symbol from '../Symbol';
import ImageAvailabilityLabel from './ImageAvailabilityLabel.component';
import { createImageRepairOperation } from '../../../common/communicationSupport/imageRepair';
import { currentImageOperationEpoch } from '../../../common/communicationSupport/imageOperationEpoch';
import {
  countCatalogAutoResolvedMissingTokens,
  countPendingMissingTokens,
  findSafeLocalMissingTokenResolutions,
  getMissingTokenSuggestions,
  rejectSuggestion
} from '../../../common/communicationSupport/missingTokens';
import {
  buildAiGeneratedRuntimePictogram,
  buildDevicePrivateRuntimePictogram
} from '../../../common/communicationSupport/runtimePictogram';
import { ensureTilePastelBackgroundColor } from '../../../common/communicationSupport/pastelColorGate';
import { readPersonalImageBlob } from './PersonalImageManager.component';
import {
  DEFAULT_COMMUNICATION_MEDIA_TIMEOUT_MS,
  isCommunicationRequestTimeoutError
} from '../../../common/communicationSupport/communicationAi';

const DEFAULT_COPY = {
  title: '缺图维护',
  hint: '照护者可处理本机记录的未匹配词',
  pending: '待处理',
  empty: '暂时没有需要维护的缺图词。',
  occurrences: '出现次数',
  recentSample: '最近原句',
  associate: '关联图卡',
  ignore: '忽略',
  restore: '恢复待处理',
  close: '关闭',
  search: '搜索图卡标签或同义词',
  noCandidates: '没有找到可关联的图卡。',
  associated: '已关联',
  saved: '维护结果已保存，下次生成会使用新规则。',
  failed: '维护结果保存失败，请稍后重试。',
  searchOnline: '在线搜索缺图',
  searchingOnline: '正在搜索...',
  onlineUnavailable: '在线补图不可用，离线沟通不受影响。',
  onlineFound: '在线搜索完成，请确认建议后再使用。',
  onlineEmpty: '在线搜索完成，暂时没有找到合适图片。',
  onlineFailed: '在线搜索失败，离线沟通不受影响。',
  onlineSuggestion: '在线建议',
  semanticConflict: '图片来源含义与当前词语不同，请核对图片后再决定。',
  semanticUnverified: '候选图片尚未确认含义，请结合原句核对。',
  confirmOnline: '确认使用',
  cachingOnline: '正在保存离线图片...',
  cacheFailed: '图片下载或本机保存失败，尚未采用，请重试。',
  sourceAndLicense: '来源与许可',
  choosePrivateImage: '选择本机图片',
  privateImageTitle: '建立本机私有词图',
  privateImageHint:
    '选择或拍摄患者熟悉的图片。图片和词图关联只保存在当前设备，不进入账号同步或公开图板。',
  privateImageLoading: '正在压缩并保存图片...',
  privateImageSaved: '已为“{token}”保存本机私有图片，下次生成会直接使用。',
  privateImageFailed: '本机图片读取失败，请重新选择。',
  privateImageScope: '仅本机私图，不会同步',
  generateAi: 'AI 生成图符',
  generatingAi: '正在生成...',
  aiLoginRequired: '登录后才能由照护者生成图符。',
  aiUnavailable: 'AI 图符生成尚未配置，请继续使用本机图片或在线搜索。',
  aiRateLimited: 'AI 图符生成请求过多或本月额度已用完，请稍后重试。',
  aiFailed: 'AI 图符生成失败，请继续使用本机图片或在线搜索。',
  aiPreviewTitle: '确认 AI 生成图符',
  aiPreviewHint:
    '请由照护者核对图片含义。AI 图片不会自动采用，也不能作为公开许可素材。',
  aiProvider: '生成服务',
  aiModel: '模型',
  aiScope: '仅保存在当前设备；使用受模型服务条款约束',
  aiConfirm: '确认并保存',
  aiCancel: '放弃',
  aiStop: '取消生成',
  aiCancelled: '已取消 AI 生图，可改用拍照或选图。',
  aiTimeout: 'AI 生图超时（{seconds} 秒），已停止等待，请重试或改用拍照/选图。',
  aiSaved: '已为“{token}”保存 AI 生成图符，下次生成会直接使用。',
  localResolved: '本机 CBoard 已自动解决 {count} 个过期缺图词。'
};

const routeHints = {
  use_original: '请先核对图库中的原图。',
  retry_lookup: '图库查询未完成，请先重试。',
  show_before_after: '这个动作容易看反。请并排展示同一物件先后两个状态。',
  use_sentence_card: '请用整句情景卡说清谁对什么做什么。',
  verify_label: '请先核对中文词义、原图和使用位置。'
};
const blindReviewHint = '这张图只能预览。请把原图和候选图无字盲选，再由真人核对含义和方向。';

const STATUS_LABELS = {
  new: '待处理',
  suggested: '有建议',
  resolved: '已解决',
  ignored: '已忽略'
};

function getCandidateLabel(candidate) {
  return (
    (candidate && candidate.displayLabel) ||
    (candidate &&
      candidate.tile &&
      (candidate.tile.label || candidate.tile.vocalization)) ||
    ''
  );
}

function getStatusRank(record) {
  if (record.status === 'new' || record.status === 'suggested') {
    return 0;
  }
  return record.status === 'resolved' ? 1 : 2;
}

export default function MissingTokenQueue({
  records,
  catalog,
  sourceText,
  destinationOptions,
  onReview,
  onlineSearchAvailable,
  onSearchOnline,
  aiImageGenerationAvailable,
  onGeneratePictogram,
  aiRequestTimeoutMs,
  readPrivateImage,
  downloadOnlineImage,
  copyOverrides
}) {
  const copy = { ...DEFAULT_COPY, ...(copyOverrides || {}) };
  const [activeRecordId, setActiveRecordId] = useState(null);
  const [destinations, setDestinations] = useState(() => new Map());
  const pictureDestinations = destinationOptions.some(option => option.id === GENERAL_PICTURE_BOARD_ID)
    ? destinationOptions
    : [...destinationOptions, { id: GENERAL_PICTURE_BOARD_ID, label: '通用补图' }];
  const destinationFor = record => resolvePictureDestination(record.normalizedToken, pictureDestinations,
    destinations.get(record.id));
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [privateImageRecordId, setPrivateImageRecordId] = useState(null);
  const privateSelectionRef = useRef(privateImageRecordId);
  privateSelectionRef.current = privateImageRecordId;
  const [isLoadingPrivateImage, setIsLoadingPrivateImage] = useState(false);
  const [recentLocalResolvedCount, setRecentLocalResolvedCount] = useState(0);
  const [isSearchingOnline, setIsSearchingOnline] = useState(false);
  const [generatingRecordId, setGeneratingRecordId] = useState(null);
  const [generatedCandidate, setGeneratedCandidate] = useState(null);
  const [cachingRecordId, setCachingRecordId] = useState(null);
  const cachingRef = useRef(false);
  const aiAbortControllerRef = useRef(null);
  const imagePreparationRef = useRef(createImageRepairOperation());
  const mountedRef = useRef(true);
  const recordsRef = useRef(records);
  recordsRef.current = records;
  const sourceTextRef = useRef(sourceText);
  sourceTextRef.current = sourceText;
  useEffect(
    () => () => {
      mountedRef.current = false;
      imagePreparationRef.current.cancel();
      if (aiAbortControllerRef.current) {
        aiAbortControllerRef.current.abort();
        aiAbortControllerRef.current = null;
      }
    },
    []
  );

  async function confirmOnlinePictogram(record, pictogram) {
    if (cachingRef.current) return;
    cachingRef.current = true;
    setCachingRecordId(record.id);
    try {
      // Reuse the private-image byte representation and the scoped repository.
      // A remote URL alone is never evidence of offline availability.
      const image = await imagePreparationRef.current.prepare(
        JSON.stringify([record.id, record.updatedAt, pictogram.id, pictogram.image]),
        async () => readPrivateImage(await downloadOnlineImage(pictogram))
      );
      if (!image) return;
      if (!/^data:image\/(png|jpeg|gif|webp);base64,/.test(image))
        throw new Error('Image bytes unavailable');
      const current = recordsRef.current.find(item => item.id === record.id);
      if (
        !mountedRef.current ||
        !current ||
        current.status !== 'suggested' ||
        current.updatedAt !== record.updatedAt ||
        !getMissingTokenSuggestions(current, sourceTextRef.current).some(
          item => item.id === pictogram.id && item.image === pictogram.image
        )
      )
        return;
      const coloredPictogram = ensureTilePastelBackgroundColor(
        { ...pictogram, label: record.normalizedToken, image },
        { resolvedLabel: record.normalizedToken }
      );
      const saved = applyReview(record.id, {
        status: 'resolved',
        resolvedPictogramId: pictogram.id,
        resolvedPictogram: {
          ...pictogram,
          image,
          backgroundColor: coloredPictogram.backgroundColor
        },
        source: 'online'
      });
      if (!saved) setNotice(copy.cacheFailed);
    } catch (_) {
      if (mountedRef.current) setNotice(copy.cacheFailed);
    } finally {
      cachingRef.current = false;
      if (mountedRef.current) setCachingRecordId(null);
    }
  }
  const visibleRecords = useMemo(
    () =>
      (records || [])
        .slice()
        .sort((left, right) => {
          const rankDifference = getStatusRank(left) - getStatusRank(right);
          return rankDifference || right.updatedAt - left.updatedAt;
        })
        .slice(0, 20),
    [records]
  );
  const localResolutions = useMemo(
    () => findSafeLocalMissingTokenResolutions(records, catalog),
    [catalog, records]
  );
  const localResolutionRecordIds = useMemo(
    () => new Set(localResolutions.map(item => item.recordId)),
    [localResolutions]
  );
  const persistedLocalResolvedCount = useMemo(
    () => countCatalogAutoResolvedMissingTokens(records),
    [records]
  );
  const localResolvedCount = Math.max(
    recentLocalResolvedCount,
    persistedLocalResolvedCount
  );
  const pendingCount = countPendingMissingTokens(
    records,
    localResolutionRecordIds
  );
  const activeRecord = visibleRecords.find(
    record => record.id === activeRecordId
  );
  const privateImageRecord = visibleRecords.find(
    record => record.id === privateImageRecordId
  );
  const filteredCatalog = useMemo(
    () => {
      const normalizedQuery = query.trim().toLocaleLowerCase();
      if (!normalizedQuery) {
        return (catalog || []).slice(0, 24);
      }

      return (catalog || [])
        .filter(candidate => {
          const terms = [
            getCandidateLabel(candidate),
            ...(candidate.labels || []),
            ...(candidate.synonyms || [])
          ];
          return terms.some(term =>
            String(term || '')
              .toLocaleLowerCase()
              .includes(normalizedQuery)
          );
        })
        .slice(0, 24);
    },
    [catalog, query]
  );

  useEffect(
    () => {
      if (!localResolutions.length) return;

      let resolvedCount = 0;
      localResolutions.forEach(resolution => {
        try {
          const result = onReview(resolution.recordId, {
            status: 'resolved',
            resolvedPictogramId: resolution.resolvedPictogramId,
            source: resolution.source,
            reviewedByCaregiver: false
          });
          if (result) resolvedCount += 1;
        } catch (error) {
          // A storage failure keeps the record pending for a later retry.
        }
      });

      if (resolvedCount) {
        setRecentLocalResolvedCount(current =>
          Math.max(current, resolvedCount)
        );
      }
    },
    [localResolutions, onReview]
  );

  function applyReview(recordId, review) {
    try {
      const record = recordsRef.current.find(item => item.id === recordId);
      const result = onReview(recordId, review.resolvedPictogram && record
        ? { ...review, destinationBoardId: destinationFor(record) }
        : review);
      if (!result) {
        throw new Error('Missing token review was not persisted');
      }
      setNotice(copy.saved);
      setActiveRecordId(null);
      setQuery('');
      return result;
    } catch (error) {
      setNotice(copy.failed);
      return null;
    }
  }

  async function resolveWithPrivateImage(blob, _fileName, _hqBlob, animatedType) {
    if (!privateImageRecord) return;
    const expected = privateImageRecord;
    const epoch = currentImageOperationEpoch();

    setIsLoadingPrivateImage(true);
    try {
      const image = await readPrivateImage(blob);
      const current = recordsRef.current.find(item => item.id === expected.id);
        if (!mountedRef.current || privateSelectionRef.current !== expected.id || epoch !== currentImageOperationEpoch() ||
        !current || current.updatedAt !== expected.updatedAt || current.status !== expected.status) return;
      const isGif =
        animatedType === 'image/gif' ||
        String(blob?.type || '').toLowerCase() === 'image/gif' ||
        /^data:image\/gif;/i.test(String(image || ''));
      const pictogram = buildDevicePrivateRuntimePictogram({
        recordId: privateImageRecord.id,
        label: privateImageRecord.normalizedToken,
        image,
        ...(isGif ? { mediaType: 'gif' } : {})
      });
      if (!pictogram) {
        throw new Error('Invalid device-private pictogram');
      }

      const saved = applyReview(privateImageRecord.id, {
        status: 'resolved',
        resolvedPictogramId: pictogram.id,
        resolvedPictogram: pictogram,
        source: 'device-private',
        reviewedByCaregiver: true
      });
      if (saved) {
        setNotice(
          copy.privateImageSaved.replace(
            '{token}',
            privateImageRecord.normalizedToken
          )
        );
        setPrivateImageRecordId(null);
      }
    } catch (error) {
      setNotice(copy.privateImageFailed);
    } finally {
      setIsLoadingPrivateImage(false);
    }
  }

  async function searchOnline(onlyId) {
    if (!onlineSearchAvailable || typeof onSearchOnline !== 'function') {
      setNotice(copy.onlineUnavailable);
      return;
    }
    const recordIds = visibleRecords
      .filter(
        record =>
          (typeof onlyId !== 'string' || record.id === onlyId) &&
          (record.status === 'new' || record.status === 'suggested') &&
          !localResolutionRecordIds.has(record.id)
      )
      .map(record => record.id);
    if (!recordIds.length) return;

    setIsSearchingOnline(true);
    setNotice('');
    try {
      const result = await onSearchOnline(recordIds);
      setNotice(
        result && result.foundCount ? copy.onlineFound : result?.incomplete ? copy.onlineFailed : result?.hasMore ? '还有候选，可继续查找。' : copy.onlineEmpty
      );
    } catch (error) {
      setNotice(copy.onlineFailed);
    } finally {
      setIsSearchingOnline(false);
    }
  }

  function cancelAiPictogramGeneration() {
    if (aiAbortControllerRef.current) {
      aiAbortControllerRef.current.abort();
      aiAbortControllerRef.current = null;
    }
    setGeneratingRecordId(null);
    setNotice(copy.aiCancelled);
  }

  async function generateAiPictogram(record) {
    if (!record.libraryChecked || record.nextLibraryPage || getMissingTokenSuggestions(record).length || isSearchingOnline) return;
    const policy = analyzeLabel(record.normalizedToken);
    if (policy.needsScene || policy.direction) {
      setNotice(policy.needsScene ? routeHints.use_sentence_card : routeHints.show_before_after);
      return;
    }
    const epoch = currentImageOperationEpoch();
    if (
      !aiImageGenerationAvailable ||
      typeof onGeneratePictogram !== 'function'
    ) {
      setNotice(copy.aiLoginRequired);
      return;
    }

    if (aiAbortControllerRef.current) {
      aiAbortControllerRef.current.abort();
    }
    const controller =
      typeof AbortController === 'function' ? new AbortController() : null;
    aiAbortControllerRef.current = controller;
    const timeoutMs =
      Number.isFinite(Number(aiRequestTimeoutMs)) && Number(aiRequestTimeoutMs) > 0
        ? Math.round(Number(aiRequestTimeoutMs))
        : DEFAULT_COMMUNICATION_MEDIA_TIMEOUT_MS;

    setGeneratingRecordId(record.id);
    setGeneratedCandidate(null);
    setNotice('');
    try {
      const result = await onGeneratePictogram(
        {
          label: record.normalizedToken,
          libraryStatus: 'missing'
        },
        {
          timeout: timeoutMs,
          ...(controller ? { signal: controller.signal } : {})
        }
      );
      if (controller?.signal?.aborted) return;
      const current = recordsRef.current.find(item => item.id === record.id);
      if (!mountedRef.current || !current || current.updatedAt !== record.updatedAt ||
          current.normalizedToken !== record.normalizedToken || !current.libraryChecked || current.nextLibraryPage ||
          current.status !== 'new' || epoch !== currentImageOperationEpoch()) return;
      if (result.visualReview === 'blocked') {
        setNotice('生成图可能表达相反或错误的意思，已拦截。可选择本机图片。');
        return;
      }
      if (result.route?.allowSingleImage === false) {
        const hint = routeHints[result.route.recommendation];
        setNotice(typeof hint === 'string' ? hint : copy.aiFailed);
        return;
      }
      const image = await readPrivateImage(result.blob);
      const pictogram = buildAiGeneratedRuntimePictogram({
        recordId: record.id,
        generationId: result.generationId,
        label: record.normalizedToken,
        image,
        provider: result.provider,
        model: result.model
      });
      if (!pictogram) {
        throw new Error('Invalid AI-generated pictogram');
      }
      setGeneratedCandidate({
        recordId: record.id,
        token: record.normalizedToken,
        visualReview: result.visualReview,
        previewOnly: Boolean(policy.risks.length || result.route?.requiresBlindAB ||
          result.route?.requiresHumanReview || result.route?.bucket === 'blind_ab'),
        updatedAt: record.updatedAt,
        epoch,
        pictogram,
        provider: result.provider,
        model: result.model
      });
    } catch (error) {
      const status = error && error.response && error.response.status;
      if (
        controller?.signal?.aborted ||
        error?.name === 'AbortError' ||
        error?.code === 'ERR_CANCELED'
      ) {
        if (mountedRef.current) setNotice(copy.aiCancelled);
      } else if (
        isCommunicationRequestTimeoutError(error) ||
        /timeout/i.test(String(error?.message || ''))
      ) {
        setNotice(
          copy.aiTimeout.replace('{seconds}', Math.max(1, Math.round(timeoutMs / 1000)))
        );
      } else if (status === 401) {
        setNotice(copy.aiLoginRequired);
      } else if (status === 503) {
        setNotice(copy.aiUnavailable);
      } else if (status === 429) {
        setNotice(copy.aiRateLimited);
      } else if (status === 422) {
        const decision = error.response.data?.error;
        const hint = routeHints[decision?.route?.recommendation];
        setNotice(typeof hint === 'string' ? hint : '候选图未通过可读性检查，请核对图意或改用原图。');
      } else {
        setNotice(copy.aiFailed);
      }
    } finally {
      if (aiAbortControllerRef.current === controller) {
        aiAbortControllerRef.current = null;
      }
      if (mountedRef.current) setGeneratingRecordId(null);
    }
  }

  function confirmGeneratedPictogram() {
    if (!generatedCandidate || generatedCandidate.previewOnly) return;
    const current = recordsRef.current.find(item => item.id === generatedCandidate.recordId);
    if (!current || current.updatedAt !== generatedCandidate.updatedAt || current.status !== 'new' ||
        current.normalizedToken !== generatedCandidate.token || !current.libraryChecked || current.nextLibraryPage ||
        getMissingTokenSuggestions(current).length ||
        generatedCandidate.epoch !== currentImageOperationEpoch()) {
      setGeneratedCandidate(null);
      return;
    }
    const saved = applyReview(generatedCandidate.recordId, {
      status: 'resolved',
      resolvedPictogramId: generatedCandidate.pictogram.id,
      resolvedPictogram: generatedCandidate.pictogram,
      source: 'device-private',
      reviewedByCaregiver: true
    });
    if (saved) {
      setNotice(copy.aiSaved.replace('{token}', generatedCandidate.token));
      setGeneratedCandidate(null);
    }
  }

  const personalImagePreferences = useMemo(() => {
    try {
      return loadPersonalImagePreferences();
    } catch (_) {
      return [];
    }
  }, [records, catalog]);

  function reuseExistingSuggestion(record, suggestion) {
    if (!record || !suggestion || !suggestion.item) return;
    const tile = suggestion.item.tile || {};
    const isCatalogTile = (catalog || []).some(
      candidate => candidate && candidate.tile && candidate.tile.id === tile.id
    );
    const saved =
      isCatalogTile && suggestion.sourceScope === 'public'
        ? applyReview(record.id, {
            status: 'resolved',
            resolvedPictogramId: tile.id,
            source: 'catalog',
            reviewedByCaregiver: true
          })
        : applyReview(record.id, {
            status: 'resolved',
            resolvedPictogramId: tile.id || suggestion.id,
            resolvedPictogram: {
              id: tile.id || suggestion.id,
              label: suggestion.label || record.normalizedToken,
              image: suggestion.image,
              source:
                tile.source ||
                tile.pictogramAttribution || {
                  provider:
                    suggestion.sourceScope === 'personal'
                      ? 'device-private'
                      : 'public-reuse',
                  name: suggestion.sourceBadge,
                  license:
                    suggestion.sourceScope === 'personal'
                      ? 'device-private'
                      : 'bundled'
                }
            },
            source:
              suggestion.sourceScope === 'personal'
                ? 'device-private'
                : 'catalog',
            reviewedByCaregiver: true
          });
    if (saved) {
      setNotice(
        `已为“${record.normalizedToken}”一键复用${suggestion.sourceBadge}「${suggestion.label}」。`
      );
    }
  }

  return (
    <div className="CommunicationSupportPanel__section CommunicationSupportPanel__missingQueue">
      <div className="CommunicationSupportPanel__sectionHeader">
        <div>
          <h4>{copy.title}</h4>
          <span className="CommunicationSupportPanel__hint">{copy.hint}</span>
        </div>
        <div className="CommunicationSupportPanel__queueActions">
          <span className="CommunicationSupportPanel__queueCount">
            {copy.pending} {pendingCount}
          </span>
          <Button
            color="primary"
            size="small"
            variant="outlined"
            onClick={searchOnline}
            disabled={!pendingCount || isSearchingOnline}
          >
            {isSearchingOnline ? copy.searchingOnline : copy.searchOnline}
          </Button>
        </div>
      </div>

      {localResolvedCount > 0 && (
        <div
          className="CommunicationSupportPanel__environmentNotice"
          role="status"
        >
          {copy.localResolved.replace('{count}', localResolvedCount)}
        </div>
      )}

      {notice && (
        <div
          className="CommunicationSupportPanel__environmentNotice"
          role="status"
        >
          {notice}
        </div>
      )}

      <div className="CommunicationSupportPanel__missingQueueList">
        {visibleRecords.length ? (
          visibleRecords.map(record => {
            const resolvedCandidate = (catalog || []).find(
              candidate =>
                candidate &&
                candidate.tile &&
                candidate.tile.id === record.resolvedPictogramId
            );
            const resolvedPictogram = record.resolvedPictogram;
            const onlineSuggestions = getMissingTokenSuggestions(record, sourceText);
            const isPending =
              record.status === 'new' || record.status === 'suggested';
            const existingTriage = isPending
              ? findExistingImageSuggestions(record.normalizedToken, {
                  tileCatalog: catalog,
                  personalImagePreferences,
                  missingTokenRecords: records.filter(
                    item => item && item.id !== record.id
                  ),
                  limit: 3
                })
              : { suggestions: [], preferPhoto: false };

            return (
              <article
                className="CommunicationSupportPanel__missingQueueItem"
                key={record.id}
              >
                <div className="CommunicationSupportPanel__missingQueueBody">
                  <div className="CommunicationSupportPanel__missingQueueTitle">
                    <strong>{record.normalizedToken}</strong>
                    <span
                      className={`CommunicationSupportPanel__queueStatus CommunicationSupportPanel__queueStatus--${
                        record.status
                      }`}
                    >
                      {record.status === 'suggested' &&
                      !onlineSuggestions.length
                        ? STATUS_LABELS.new
                        : STATUS_LABELS[record.status] || record.status}
                    </span>
                  </div>
                  <span className="CommunicationSupportPanel__meta">
                    {copy.occurrences}：{record.occurrenceCount}
                  </span>
                  {!!record.rawTextSamples.length && (
                    <span className="CommunicationSupportPanel__meta">
                      {copy.recentSample}：{record.rawTextSamples[0]}
                    </span>
                  )}
                  {record.status === 'resolved' &&
                    (resolvedCandidate || resolvedPictogram) && (
                      <span className="CommunicationSupportPanel__meta">
                        {copy.associated}：
                        {resolvedCandidate
                          ? getCandidateLabel(resolvedCandidate)
                          : resolvedPictogram.label}
                      </span>
                    )}
                  {record.status === 'resolved' && resolvedPictogram && (
                    <span
                      className="CommunicationSupportPanel__meta"
                      role="status"
                    >
                      <ImageAvailabilityLabel source={resolvedPictogram.image} />
                    </span>
                  )}
                  {record.status === 'resolved' &&
                    record.source === 'device-private' && (
                      <span className="CommunicationSupportPanel__meta">
                        {copy.privateImageScope}
                      </span>
                    )}
                  {isPending && existingTriage.suggestions.length > 0 && (
                    <div
                      className="CommunicationSupportPanel__existingReuse"
                      data-testid="missing-queue-existing-suggestions"
                      role="group"
                      aria-label={`为“${record.normalizedToken}”推荐已有旧图`}
                    >
                      <span className="CommunicationSupportPanel__existingReuseLabel">
                        先看已有旧图（免重拍重画）：
                      </span>
                      <div className="CommunicationSupportPanel__existingReuseChips">
                        {existingTriage.suggestions.map(suggestion => (
                          <Button
                            key={suggestion.id}
                            size="small"
                            variant="outlined"
                            className="CommunicationSupportPanel__existingReuseChip"
                            data-testid="queue-existing-reuse-chip"
                            data-source-scope={suggestion.sourceScope}
                            onClick={() =>
                              reuseExistingSuggestion(record, suggestion)
                            }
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
                  {isPending && (() => {
                    const currentDest = destinationFor(record);
                    const suggestion = suggestPictureClassification(
                      record.normalizedToken,
                      pictureDestinations
                    );
                    const chipOptions = Array.from(
                      new Set([
                        ...suggestion.candidateBoardIds,
                        GENERAL_PICTURE_BOARD_ID
                      ])
                    )
                      .map(id =>
                        pictureDestinations.find(option => option.id === id)
                      )
                      .filter(Boolean)
                      .slice(0, 4);
                    const selectDisabled = Boolean(
                      cachingRecordId ||
                        generatingRecordId ||
                        privateImageRecordId ||
                        generatedCandidate
                    );
                    return (
                      <div className="CommunicationSupportPanel__pictureDestinationWrap">
                        {chipOptions.length > 0 && (
                          <div
                            className="CommunicationSupportPanel__destinationChips"
                            role="group"
                            aria-label="推荐目标文件夹快捷选择"
                            style={{
                              display: 'flex',
                              gap: 6,
                              overflowX: 'auto',
                              marginBottom: 6
                            }}
                          >
                            {chipOptions.map((chip, idx) => {
                              const active = chip.id === currentDest;
                              const isPrimary =
                                idx === 0 &&
                                chip.id === suggestion.primaryBoardId;
                              return (
                                <button
                                  key={chip.id}
                                  type="button"
                                  disabled={selectDisabled}
                                  aria-pressed={active}
                                  style={{
                                    minHeight: 48,
                                    padding: '6px 12px',
                                    borderRadius: 999,
                                    border: active
                                      ? '1.5px solid #1a4f8a'
                                      : '1.5px solid #6e8b83',
                                    background: active ? '#e2eefb' : '#e3ece9',
                                    color: active ? '#1a4f8a' : '#1f2933',
                                    fontWeight: 800,
                                    whiteSpace: 'nowrap',
                                    cursor: 'pointer'
                                  }}
                                  onClick={() =>
                                    setDestinations(current =>
                                      new Map(current).set(record.id, chip.id)
                                    )
                                  }
                                >
                                  {isPrimary
                                    ? `★ 推荐：${chip.label}`
                                    : chip.label}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <label className="CommunicationSupportPanel__pictureDestination">
                          新图片的目标分类
                          <select
                            value={currentDest}
                            disabled={selectDisabled}
                            onChange={event => {
                              const id = event.target.value;
                              setDestinations(current =>
                                new Map(current).set(record.id, id)
                              );
                            }}
                          >
                            {pictureDestinations.map(option => (
                              <option key={option.id} value={option.id}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    );
                  })()}
                  {record.status === 'resolved' && resolvedPictogram && (
                    <span className="CommunicationSupportPanel__meta">
                      目标分类：{pictureDestinations.find(option => option.id === resolveStoredPictureDestination(record, pictureDestinations))?.label}
                    </span>
                  )}
                  {isPending && reviewCue(record.normalizedToken) && (
                    <strong>{reviewCue(record.normalizedToken)}</strong>
                  )}
                  {record.status === 'suggested' &&
                    onlineSuggestions.length > 0 && (
                      <div className="CommunicationSupportPanel__onlineSuggestions">
                        {onlineSuggestions.slice(0, 3).map((pictogram, index) => (
                          <div
                            className="CommunicationSupportPanel__onlineSuggestion"
                            key={pictogram.id}
                          >
                            <Symbol
                              className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--online"
                              image={resolveTrustedApiMediaUrl(pictogram.image)}
                              label={pictogram.label}
                              labelpos="Below"
                            />
                            <div className="CommunicationSupportPanel__onlineSuggestionCopy">
                              <span className="CommunicationSupportPanel__meta">
                                {index === 0 ? '首选' : '备选'} · {copy.onlineSuggestion}：{pictogram.label}
                              </span>
                              <span className="CommunicationSupportPanel__meta">
                                {visualHint(pictogram.visualReview)}
                              </span>
                              {pictogram.semantics &&
                                pictogram.semantics.requiresReview && (
                                  <span className="CommunicationSupportPanel__meta">
                                    {pictogram.semantics.relation === 'conflict'
                                      ? copy.semanticConflict
                                      : getSemanticCandidateHint(
                                          pictogram.semantics
                                        ) || copy.semanticUnverified}
                                  </span>
                                )}
                              <span className="CommunicationSupportPanel__meta">
                                {copy.sourceAndLicense}：{pictogram.source.name}{' '}
                                · {pictogram.source.license}
                              </span>
                              <Button
                                size="small"
                                color="primary"
                                variant="contained"
                                disabled={Boolean(cachingRecordId)}
                                onClick={() =>
                                  confirmOnlinePictogram(record, pictogram)
                                }
                              >
                                {cachingRecordId === record.id
                                  ? copy.cachingOnline
                                  : copy.confirmOnline}
                              </Button>
                              <Button size="small" disabled={Boolean(cachingRecordId) || isSearchingOnline}
                                onClick={() => applyReview(record.id, rejectSuggestion(record, pictogram))}>
                                这张不合适
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                </div>
                <div className="CommunicationSupportPanel__matchActions">
                  {isPending ? (
                    <React.Fragment>
                      <Button
                        size="small"
                        color="primary"
                        variant="outlined"
                        onClick={() => setActiveRecordId(record.id)}
                      >
                        {copy.associate}
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => setPrivateImageRecordId(record.id)}
                      >
                        {copy.choosePrivateImage}
                      </Button>
                      {record.libraryChecked && !record.nextLibraryPage && record.status === 'new' &&
                        !getMissingTokenSuggestions(record).length ? (
                          <>
                            <Button size="small" variant="outlined"
                              onClick={() => generateAiPictogram(record)}
                              disabled={Boolean(generatingRecordId) || isSearchingOnline}>
                              {generatingRecordId === record.id ? copy.generatingAi : copy.generateAi}
                            </Button>
                            {generatingRecordId === record.id && (
                              <Button
                                size="small"
                                color="secondary"
                                variant="text"
                                onClick={cancelAiPictogramGeneration}
                              >
                                {copy.aiStop}
                              </Button>
                            )}
                            {analyzeLabel(record.normalizedToken).risks.length > 0 && (
                              <span className="CommunicationSupportPanel__meta">
                                此词需要盲选和真人复核，生成的候选图仅供预览。
                              </span>
                            )}
                          </>
                        ) : record.nextLibraryPage && !onlineSuggestions.length ? (
                          <Button disabled={isSearchingOnline || !onlineSearchAvailable}
                            onClick={() => searchOnline(record.id)}>继续查下一批</Button>
                        ) : !onlineSuggestions.length && (
                          <span className="CommunicationSupportPanel__meta">
                            先查图库，没有合适的图再生成。
                          </span>
                        )}
                      <Button
                        size="small"
                        onClick={() =>
                          applyReview(record.id, { status: 'ignored' })
                        }
                      >
                        {copy.ignore}
                      </Button>
                    </React.Fragment>
                  ) : (
                    <Button
                      size="small"
                      onClick={() => applyReview(record.id, { status: 'new' })}
                    >
                      {copy.restore}
                    </Button>
                  )}
                </div>
              </article>
            );
          })
        ) : (
          <div className="CommunicationSupportPanel__empty">{copy.empty}</div>
        )}
      </div>

      <Dialog
        open={Boolean(activeRecord)}
        onClose={() => setActiveRecordId(null)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>
          {activeRecord
            ? `为“${activeRecord.normalizedToken}”关联图卡`
            : copy.associate}
        </DialogTitle>
        <DialogContent dividers>
          <TextField
            fullWidth
            variant="outlined"
            placeholder={copy.search}
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
          {filteredCatalog.length ? (
            <div className="CommunicationSupportPanel__swapGrid">
              {filteredCatalog.map(candidate => (
                <button
                  key={candidate.id}
                  className="CommunicationSupportPanel__swapOption"
                  onClick={() =>
                    applyReview(activeRecord.id, {
                      status: 'resolved',
                      resolvedPictogramId: candidate.tile.id,
                      source: 'caregiver'
                    })
                  }
                >
                  <Symbol
                    className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--swap"
                    image={candidate.tile.image}
                    keyPath={candidate.tile.keyPath}
                    label={getCandidateLabel(candidate)}
                    labelpos="Below"
                  />
                  <span className="CommunicationSupportPanel__meta">
                    {candidate.boardName}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="CommunicationSupportPanel__empty">
              {copy.noCandidates}
            </div>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setActiveRecordId(null)} color="primary">
            {copy.close}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(privateImageRecord)}
        onClose={() => setPrivateImageRecordId(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          {privateImageRecord
            ? `为“${privateImageRecord.normalizedToken}”选择本机图片`
            : copy.privateImageTitle}
        </DialogTitle>
        <DialogContent dividers>
          <p className="CommunicationSupportPanel__hint">
            {copy.privateImageHint}
          </p>
          <InputImage
            allowCapture
            onChange={resolveWithPrivateImage}
            setIsLoadingImage={setIsLoadingPrivateImage}
          />
          {isLoadingPrivateImage && (
            <p className="CommunicationSupportPanel__hint">
              {copy.privateImageLoading}
            </p>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPrivateImageRecordId(null)} color="primary">
            {copy.close}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={Boolean(generatedCandidate)}
        onClose={() => setGeneratedCandidate(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>{copy.aiPreviewTitle}</DialogTitle>
        <DialogContent dividers>
          <p className="CommunicationSupportPanel__hint">
            {generatedCandidate?.previewOnly ? blindReviewHint : copy.aiPreviewHint}
          </p>
          {generatedCandidate && (
            <div className="CommunicationSupportPanel__onlineSuggestion">
              <Symbol
                className="CommunicationSupportPanel__symbol CommunicationSupportPanel__symbol--online"
                image={generatedCandidate.pictogram.image}
                label={generatedCandidate.pictogram.label}
                labelpos="Below"
              />
              <div className="CommunicationSupportPanel__onlineSuggestionCopy">
                <span className="CommunicationSupportPanel__meta">
                  {visualHint(generatedCandidate.visualReview)}
                </span>
                <span className="CommunicationSupportPanel__meta">
                  {copy.aiProvider}：{generatedCandidate.provider}
                </span>
                <span className="CommunicationSupportPanel__meta">
                  {copy.aiModel}：{generatedCandidate.model}
                </span>
                <span className="CommunicationSupportPanel__meta">
                  {copy.aiScope}
                </span>
              </div>
            </div>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setGeneratedCandidate(null)}>
            {copy.aiCancel}
          </Button>
          <Button
            color="primary"
            variant="contained"
            disabled={Boolean(generatedCandidate?.previewOnly)}
            onClick={confirmGeneratedPictogram}
          >
            {copy.aiConfirm}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
}

MissingTokenQueue.propTypes = {
  destinationOptions: PropTypes.arrayOf(PropTypes.object),
  records: PropTypes.arrayOf(PropTypes.object),
  catalog: PropTypes.arrayOf(PropTypes.object),
  sourceText: PropTypes.string,
  onReview: PropTypes.func.isRequired,
  onlineSearchAvailable: PropTypes.bool,
  onSearchOnline: PropTypes.func,
  aiImageGenerationAvailable: PropTypes.bool,
  onGeneratePictogram: PropTypes.func,
  aiRequestTimeoutMs: PropTypes.number,
  readPrivateImage: PropTypes.func,
  downloadOnlineImage: PropTypes.func,
  copyOverrides: PropTypes.object
};

MissingTokenQueue.defaultProps = {
  destinationOptions: [],
  records: [],
  catalog: [],
  onlineSearchAvailable: false,
  onSearchOnline: null,
  aiImageGenerationAvailable: false,
  onGeneratePictogram: null,
  aiRequestTimeoutMs: DEFAULT_COMMUNICATION_MEDIA_TIMEOUT_MS,
  readPrivateImage: readPersonalImageBlob,
  downloadOnlineImage: pictogram =>
    API.downloadCommunicationPictogram(pictogram),
  copyOverrides: null
};
