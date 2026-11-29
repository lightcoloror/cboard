import React, { useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import Paper from '@material-ui/core/Paper';
import Typography from '@material-ui/core/Typography';
import {
  buildComposedRuntimePictogram,
  buildDataUriFromBase64
} from '../../../common/communicationSupport/composedPictogramClient';

const STATUS_BADGE_MAP = {
  cache_hit: '已命中本机/家庭缓存',
  tier1_composed: '0-Token 符号拼图（可立即预览）',
  tier1_mulberry: '0-Token 符号拼图（可立即预览）',
  tier2_regenerated: 'AI 融合预览（需照护者确认）',
  circuit_broken: '已安全熔断（含义偏差，仅使用文字）'
};

function getStatusBadgeText(result) {
  if (!result) return '尚未生成预览';
  if (result.circuitBroken || result.status === 'circuit_broken') {
    return STATUS_BADGE_MAP.circuit_broken;
  }
  if (result.status === 'cache_hit' || result.cacheHit) {
    return STATUS_BADGE_MAP.cache_hit;
  }
  return (
    STATUS_BADGE_MAP[result.tier] ||
    STATUS_BADGE_MAP[result.status] ||
    '已生成预览'
  );
}

export default function MissingPictogramComposerCard({
  label,
  recordId,
  client,
  initialResult,
  allowTier2Refinement,
  onConfirmPictogram,
  onFallbackTextOnly
}) {
  const [result, setResult] = useState(initialResult || null);
  const [loadingMode, setLoadingMode] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(
    () => {
      setResult(initialResult || null);
      setErrorMessage('');
    },
    [initialResult, label]
  );

  const dataUri = useMemo(
    () => {
      if (
        !result ||
        result.circuitBroken ||
        result.status === 'circuit_broken' ||
        result.blockedImageNotReturned
      ) {
        return '';
      }
      const rawBase64 =
        result.imageBase64 || result.gifBase64 || result.pngBase64 || '';
      const mime =
        result.mimeType ||
        (result.gifBase64 ? 'image/gif' : result.pngBase64 ? 'image/png' : '');
      return buildDataUriFromBase64(mime, rawBase64);
    },
    [result]
  );

  const isCircuitBroken = Boolean(
    result && (result.circuitBroken || result.status === 'circuit_broken')
  );

  const showTier2Button = Boolean(
    allowTier2Refinement &&
      result &&
      !isCircuitBroken &&
      (result.canUpgradeToTier2 ||
        (result.recipe && result.recipe.needsRegenFallback) ||
        result.tier === 'tier1_composed' ||
        result.tier === 'tier1_mulberry')
  );

  async function handleResolve(forceRefinement) {
    if (!client || typeof client.resolve !== 'function') {
      setErrorMessage('补图客户端未配置');
      return;
    }
    setLoadingMode(forceRefinement ? 'refine' : 'resolve');
    setErrorMessage('');
    try {
      const nextResult = await client.resolve({
        label,
        forceRefinement: Boolean(forceRefinement)
      });
      if (!mountedRef.current) return;
      setResult(nextResult);
    } catch (error) {
      if (!mountedRef.current) return;
      setErrorMessage((error && error.message) || '补图生成失败，请稍后重试');
    } finally {
      if (mountedRef.current) {
        setLoadingMode(null);
      }
    }
  }

  async function handleConfirm() {
    if (!result || isCircuitBroken || !dataUri) return;
    setLoadingMode('confirm');
    setErrorMessage('');
    try {
      if (
        result.needsCaregiverConfirm &&
        client &&
        typeof client.confirm === 'function'
      ) {
        await client.confirm({
          ...(result.draftId ? { draftId: result.draftId } : {}),
          label: result.label || label,
          mimeType: result.mimeType || 'image/png',
          imageBase64:
            result.imageBase64 || result.gifBase64 || result.pngBase64,
          svg: result.svg || null,
          tier: result.tier || 'tier2_regenerated',
          recipe: result.recipe || null,
          iconicity: result.gate || null,
          license: result.license || null,
          attribution: result.attribution || null
        });
      }
      const runtimePictogram = buildComposedRuntimePictogram({
        recordId,
        response: result
      });
      if (!runtimePictogram) {
        throw new Error('图卡元数据不完整，无法入库');
      }
      if (onConfirmPictogram) {
        await onConfirmPictogram(runtimePictogram, result);
      }
    } catch (error) {
      if (mountedRef.current) {
        setErrorMessage((error && error.message) || '确认保存失败');
      }
    } finally {
      if (mountedRef.current) {
        setLoadingMode(null);
      }
    }
  }

  function handleFallbackTextOnly() {
    if (onFallbackTextOnly) {
      onFallbackTextOnly(label, result ? result.gate : null);
    }
  }

  const displayLabel = (result && result.label) || label;
  const bytesCount =
    result && result.metrics && Number.isFinite(result.metrics.imageBytes)
      ? result.metrics.imageBytes
      : result && result.metrics && Number.isFinite(result.metrics.gifBytes)
      ? result.metrics.gifBytes
      : null;
  const elapsedMs =
    result && result.metrics && Number.isFinite(result.metrics.totalMs)
      ? result.metrics.totalMs
      : null;

  return (
    <Paper
      variant="outlined"
      className="MissingPictogramComposerCard"
      style={{ padding: 16, borderRadius: 12 }}
    >
      <div
        className="MissingPictogramComposerCard__header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          marginBottom: 12
        }}
      >
        <Typography variant="subtitle1" component="h3">
          {displayLabel}
        </Typography>
        <Typography
          variant="caption"
          className="MissingPictogramComposerCard__statusBadge"
          color="textSecondary"
        >
          {getStatusBadgeText(result)}
        </Typography>
      </div>

      {isCircuitBroken && (
        <div
          role="alert"
          className="MissingPictogramComposerCard__circuitBroken"
          style={{
            padding: 12,
            borderRadius: 8,
            border: '2px solid #D97706',
            backgroundColor: '#FFFBEB',
            marginBottom: 12
          }}
        >
          <Typography variant="body2">
            安全门控拦截：图片反译未准确匹配「{displayLabel}
            」，已阻断误导图卡并降级为高对比纯文字。
          </Typography>
          {result && result.gate && result.gate.reason && (
            <Typography
              variant="caption"
              component="p"
              className="MissingPictogramComposerCard__gateReason"
            >
              拦截原因：{result.gate.reason}
              {Array.isArray(result.gate.guesses) && result.gate.guesses.length
                ? `（反译猜测：${result.gate.guesses.join('、')}）`
                : ''}
            </Typography>
          )}
          <Button
            size="small"
            variant="outlined"
            color="primary"
            onClick={handleFallbackTextOnly}
            style={{ marginTop: 8 }}
          >
            仅使用纯文字卡
          </Button>
        </div>
      )}

      {!isCircuitBroken && dataUri && (
        <div
          className="MissingPictogramComposerCard__previewWrap"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            marginBottom: 12
          }}
        >
          <img
            className="MissingPictogramComposerCard__preview"
            src={dataUri}
            alt={displayLabel}
            style={{
              width: 120,
              height: 120,
              objectFit: 'contain',
              borderRadius: 8,
              border: '1px solid #CBD5E1',
              backgroundColor: '#FFFFFF'
            }}
          />
          <div className="MissingPictogramComposerCard__meta">
            <Typography variant="caption" component="p">
              署名与许可：{result.license || 'CC BY-SA 2.0'}
            </Typography>
            {result.attribution && (
              <Typography variant="caption" component="p">
                来源：{result.attribution}
              </Typography>
            )}
            {(bytesCount !== null || elapsedMs !== null) && (
              <Typography variant="caption" component="p">
                {bytesCount !== null ? `体积：${bytesCount} B` : ''}
                {bytesCount !== null && elapsedMs !== null ? ' · ' : ''}
                {elapsedMs !== null ? `耗时：${elapsedMs} ms` : ''}
              </Typography>
            )}
          </div>
        </div>
      )}

      {errorMessage && (
        <Typography
          variant="caption"
          color="error"
          component="p"
          className="MissingPictogramComposerCard__error"
          style={{ marginBottom: 8 }}
        >
          {errorMessage}
        </Typography>
      )}

      <div
        className="MissingPictogramComposerCard__actions"
        style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
      >
        <Button
          size="small"
          variant="outlined"
          color="primary"
          disabled={loadingMode !== null}
          onClick={() => handleResolve(false)}
        >
          {loadingMode === 'resolve' ? '正在生成...' : '生成拼图预览'}
        </Button>

        {showTier2Button && (
          <Button
            size="small"
            variant="outlined"
            disabled={loadingMode !== null}
            onClick={() => handleResolve(true)}
          >
            {loadingMode === 'refine' ? '正在重绘...' : '融合重绘'}
          </Button>
        )}

        {!isCircuitBroken && dataUri && (
          <Button
            size="small"
            variant="contained"
            color="primary"
            disabled={loadingMode !== null}
            onClick={handleConfirm}
          >
            {loadingMode === 'confirm' ? '正在保存...' : '确认并采用'}
          </Button>
        )}
      </div>
    </Paper>
  );
}

MissingPictogramComposerCard.propTypes = {
  label: PropTypes.string.isRequired,
  recordId: PropTypes.string.isRequired,
  client: PropTypes.shape({
    resolve: PropTypes.func.isRequired,
    confirm: PropTypes.func
  }),
  initialResult: PropTypes.object,
  allowTier2Refinement: PropTypes.bool,
  onConfirmPictogram: PropTypes.func,
  onFallbackTextOnly: PropTypes.func
};

MissingPictogramComposerCard.defaultProps = {
  client: null,
  initialResult: null,
  allowTier2Refinement: false,
  onConfirmPictogram: null,
  onFallbackTextOnly: null
};
