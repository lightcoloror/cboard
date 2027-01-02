import React, { useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import GetAppIcon from '@material-ui/icons/GetApp';
import ShareIcon from '@material-ui/icons/Share';
import CloseIcon from '@material-ui/icons/Close';
import AppsIcon from '@material-ui/icons/Apps';
import ViewAgendaIcon from '@material-ui/icons/ViewAgenda';
import { RECEIVER_WECHAT_EXPORT_MODES } from '../../../common/communicationSupport/communicationShare';
import {
  renderReceiverWechatPngBlob,
  shareOrDownloadWechatBlob
} from '../../../common/communicationSupport/browserCommunicationShare';
import { getReceiverShareImageKind } from '../../../common/communicationSupport/receiverSharePrivacy';

function canUseWebShareFiles() {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    typeof File !== 'function'
  ) {
    return false;
  }
  try {
    const probe = new File([new Uint8Array([137, 80, 78, 71])], 'probe.png', {
      type: 'image/png'
    });
    return Boolean(navigator.canShare({ files: [probe] }));
  } catch (_) {
    return false;
  }
}

export default function WechatExportDialog({
  open,
  onClose,
  items,
  speechText
}) {
  const [mode, setMode] = useState(RECEIVER_WECHAT_EXPORT_MODES.grid);
  const [includePrivate, setIncludePrivate] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [renderedBlob, setRenderedBlob] = useState(null);
  const [fileName, setFileName] = useState('图语家-自适应宫格.png');
  const [dimensions, setDimensions] = useState(null);
  const [notice, setNotice] = useState('');
  const [fallbackCount, setFallbackCount] = useState(0);
  const previewUrlRef = useRef('');
  const generationRef = useRef(0);

  const hasPrivateItems = useMemo(
    () =>
      (Array.isArray(items) ? items : []).some(
        item => getReceiverShareImageKind(item) === 'private'
      ),
    [items]
  );

  const webShareAvailable = useMemo(() => (open ? canUseWebShareFiles() : false), [
    open
  ]);

  function revokePreviewUrl() {
    if (
      previewUrlRef.current &&
      typeof URL !== 'undefined' &&
      typeof URL.revokeObjectURL === 'function'
    ) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = '';
    }
  }

  useEffect(() => {
    if (!open) {
      generationRef.current += 1;
      revokePreviewUrl();
      setPreviewUrl('');
      setRenderedBlob(null);
      setNotice('');
      setIsRendering(false);
      return undefined;
    }

    const generation = generationRef.current + 1;
    generationRef.current = generation;
    const isCurrent = () => generationRef.current === generation;

    setIsRendering(true);
    setNotice('');
    setRenderedBlob(null);

    renderReceiverWechatPngBlob(items, {
      speechText,
      mode,
      includePrivate,
      isCurrent
    })
      .then(result => {
        if (!isCurrent()) return;
        setIsRendering(false);
        if (!result || !result.ok || !result.blob) {
          revokePreviewUrl();
          setPreviewUrl('');
          setNotice(result?.message || '生成导出图片失败，请重试。');
          return;
        }
        revokePreviewUrl();
        const url =
          typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
            ? URL.createObjectURL(result.blob)
            : '';
        previewUrlRef.current = url;
        setPreviewUrl(url);
        setRenderedBlob(result.blob);
        setFileName(result.fileName);
        setDimensions({ width: result.width, height: result.height });
        setFallbackCount(result.fallbackTextCount || 0);
      })
      .catch(() => {
        if (!isCurrent()) return;
        setIsRendering(false);
        setNotice('生成导出图片失败，请重试。');
      });

    return () => {
      generationRef.current += 1;
    };
  }, [open, items, speechText, mode, includePrivate]);

  useEffect(() => {
    return () => {
      revokePreviewUrl();
    };
  }, []);

  async function handleAction(destination) {
    if (!renderedBlob) return;
    const result = await shareOrDownloadWechatBlob(renderedBlob, fileName, {
      destination
    });
    setNotice(result.message || '');
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="wechat-export-dialog-title"
      className="WechatExportDialog"
    >
      <DialogTitle id="wechat-export-dialog-title">
        导出微信图
      </DialogTitle>
      <DialogContent className="WechatExportDialog__content">
        <div
          className="WechatExportDialog__modes"
          role="group"
          aria-label="选择导出排版"
        >
          <button
            type="button"
            className={`WechatExportDialog__modeBtn${
              mode === RECEIVER_WECHAT_EXPORT_MODES.grid ? ' is-active' : ''
            }`}
            aria-pressed={mode === RECEIVER_WECHAT_EXPORT_MODES.grid}
            onClick={() => setMode(RECEIVER_WECHAT_EXPORT_MODES.grid)}
          >
            <AppsIcon aria-hidden="true" fontSize="small" />
            <span>自适应宫格（微信推荐）</span>
          </button>
          <button
            type="button"
            className={`WechatExportDialog__modeBtn${
              mode === RECEIVER_WECHAT_EXPORT_MODES.vertical ? ' is-active' : ''
            }`}
            aria-pressed={mode === RECEIVER_WECHAT_EXPORT_MODES.vertical}
            onClick={() => setMode(RECEIVER_WECHAT_EXPORT_MODES.vertical)}
          >
            <ViewAgendaIcon aria-hidden="true" fontSize="small" />
            <span>单列大字竖图</span>
          </button>
        </div>

        {hasPrivateItems && (
          <label className="WechatExportDialog__privateToggle">
            <input
              type="checkbox"
              checked={includePrivate}
              onChange={event => setIncludePrivate(event.target.checked)}
            />
            <span>本次包含本机私图（未勾选时自动改为大字文字卡）</span>
          </label>
        )}

        <div className="WechatExportDialog__previewBox">
          {isRendering && (
            <p className="WechatExportDialog__status" role="status">
              正在合成高清 PNG 预览…
            </p>
          )}
          {!isRendering && previewUrl && (
            <img
              src={previewUrl}
              alt={
                mode === RECEIVER_WECHAT_EXPORT_MODES.vertical
                  ? '图语家单列大字竖图预览'
                  : '图语家自适应宫格预览'
              }
              className="WechatExportDialog__previewImg"
            />
          )}
          {!isRendering && !previewUrl && !notice && (
            <p className="WechatExportDialog__status">暂无可导出的图卡。</p>
          )}
        </div>

        <p className="WechatExportDialog__hint">
          手机端可长按图片直接保存或发送给微信好友
          {dimensions ? ` · ${dimensions.width}×${dimensions.height} PNG` : ''}
          {fallbackCount > 0 ? ` · ${fallbackCount} 张缺图已转为大字卡` : ''}
        </p>

        {notice && (
          <p className="WechatExportDialog__notice" role="status">
            {notice}
          </p>
        )}
      </DialogContent>
      <DialogActions className="WechatExportDialog__actions">
        <Button onClick={onClose} startIcon={<CloseIcon aria-hidden="true" />}>
          关闭
        </Button>
        {webShareAvailable && (
          <Button
            color="primary"
            variant="outlined"
            disabled={!renderedBlob || isRendering}
            startIcon={<ShareIcon aria-hidden="true" />}
            onClick={() => handleAction('share')}
          >
            系统分享
          </Button>
        )}
        <Button
          color="primary"
          variant="contained"
          disabled={!renderedBlob || isRendering}
          startIcon={<GetAppIcon aria-hidden="true" />}
          onClick={() => handleAction('download')}
        >
          下载 PNG
        </Button>
      </DialogActions>
    </Dialog>
  );
}

WechatExportDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  items: PropTypes.array.isRequired,
  speechText: PropTypes.string
};

WechatExportDialog.defaultProps = {
  speechText: ''
};
