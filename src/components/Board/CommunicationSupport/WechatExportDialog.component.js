import React, { useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import DialogActions from '@material-ui/core/DialogActions';
import DialogContent from '@material-ui/core/DialogContent';
import DialogTitle from '@material-ui/core/DialogTitle';
import GetAppIcon from '@material-ui/icons/GetApp';
import ShareIcon from '@material-ui/icons/Share';
import FileCopyIcon from '@material-ui/icons/FileCopy';
import CloseIcon from '@material-ui/icons/Close';
import AppsIcon from '@material-ui/icons/Apps';
import ViewAgendaIcon from '@material-ui/icons/ViewAgenda';
import ViewColumnIcon from '@material-ui/icons/ViewColumn';
import ViewStreamIcon from '@material-ui/icons/ViewStream';
import {
  RECEIVER_WECHAT_EXPORT_MODE_OPTIONS,
  RECEIVER_WECHAT_EXPORT_MODES,
  paginateReceiverShareItems
} from '../../../common/communicationSupport/communicationShare';
import {
  copyWechatBlobToClipboard,
  getWechatExportFileName,
  loadWechatExportPreferences,
  renderReceiverWechatPngBlob,
  saveWechatExportPreferences,
  shareOrDownloadWechatBlob
} from '../../../common/communicationSupport/browserCommunicationShare';
import { getReceiverShareImageKind } from '../../../common/communicationSupport/receiverSharePrivacy';
import {
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES,
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT,
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_OPTIONS,
  loadExternalSharePrivateMediaPolicy,
  saveExternalSharePrivateMediaPolicy
} from '../../../common/communicationSupport/externalSharePrivateMediaPolicy';

const MODE_ICON_MAP = {
  [RECEIVER_WECHAT_EXPORT_MODES.grid]: AppsIcon,
  [RECEIVER_WECHAT_EXPORT_MODES.twoCol]: ViewColumnIcon,
  [RECEIVER_WECHAT_EXPORT_MODES.vertical]: ViewAgendaIcon,
  [RECEIVER_WECHAT_EXPORT_MODES.singleRow]: ViewStreamIcon
};

const MODE_ALT_MAP = {
  [RECEIVER_WECHAT_EXPORT_MODES.grid]: '图语家自适应宫格预览',
  [RECEIVER_WECHAT_EXPORT_MODES.twoCol]: '图语家 2 列大图预览',
  [RECEIVER_WECHAT_EXPORT_MODES.vertical]: '图语家单列大图竖图预览',
  [RECEIVER_WECHAT_EXPORT_MODES.singleRow]: '图语家单行横图预览'
};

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
  speechText,
  publicCatalog
}) {
  const [preferences, setPreferences] = useState(() =>
    loadWechatExportPreferences()
  );
  const [privatePolicy, setPrivatePolicy] = useState(() =>
    loadExternalSharePrivateMediaPolicy()
  );
  const [selectedPrivateIndices, setSelectedPrivateIndices] = useState([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [isRendering, setIsRendering] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [renderedBlob, setRenderedBlob] = useState(null);
  const [fileName, setFileName] = useState(() =>
    getWechatExportFileName(loadWechatExportPreferences())
  );
  const [dimensions, setDimensions] = useState(null);
  const [notice, setNotice] = useState('');
  const [fallbackCount, setFallbackCount] = useState(0);
  const [privatePolicyStats, setPrivatePolicyStats] = useState(null);
  const previewUrlRef = useRef('');
  const previewBoxRef = useRef(null);
  const paginationRef = useRef(null);
  const generationRef = useRef(0);

  const { mode, showHeaderText, showCardLabels, showIndexBadges } = preferences;

  function updatePreferences(patch) {
    setPreferences(prev => {
      const next = { ...prev, ...patch };
      saveWechatExportPreferences(next);
      return next;
    });
  }

  function updatePrivatePolicy(nextPolicy) {
    const result = saveExternalSharePrivateMediaPolicy(nextPolicy);
    setPrivatePolicy(result.policy);
  }

  useEffect(() => {
    const sync = event => {
      setPrivatePolicy(
        event?.detail?.policy || loadExternalSharePrivateMediaPolicy()
      );
    };
    window.addEventListener(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT,
      sync
    );
    return () => {
      window.removeEventListener(
        EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_CHANGED_EVENT,
        sync
      );
    };
  }, []);

  useEffect(() => {
    if (open) {
      setPreferences(loadWechatExportPreferences());
      setPrivatePolicy(loadExternalSharePrivateMediaPolicy());
      setSelectedPrivateIndices([]);
      setCurrentPage(0);
    }
  }, [open, items]);

  const pages = useMemo(() => paginateReceiverShareItems(items), [items]);
  const totalPages = Math.max(1, pages.length);
  const safePageIndex = Math.min(currentPage, totalPages - 1);
  const pageOffset = useMemo(
    () =>
      pages
        .slice(0, safePageIndex)
        .reduce((sum, pageItems) => sum + pageItems.length, 0),
    [pages, safePageIndex]
  );
  const activePageItems = useMemo(
    () => (pages.length ? pages[safePageIndex] : []),
    [pages, safePageIndex]
  );
  const pageSelectedPrivateIndices = useMemo(
    () =>
      selectedPrivateIndices
        .filter(
          globalIdx =>
            globalIdx >= pageOffset &&
            globalIdx < pageOffset + activePageItems.length
        )
        .map(globalIdx => globalIdx - pageOffset),
    [selectedPrivateIndices, pageOffset, activePageItems.length]
  );

  const privateEntries = useMemo(
    () =>
      (Array.isArray(items) ? items : [])
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => getReceiverShareImageKind(item) === 'private'),
    [items]
  );
  const hasPrivateItems = privateEntries.length > 0;

  function togglePrivateIndex(index) {
    setSelectedPrivateIndices(prev =>
      prev.includes(index) ? prev.filter(v => v !== index) : [...prev, index]
    );
  }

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

    renderReceiverWechatPngBlob(activePageItems, {
      speechText,
      mode,
      showHeaderText,
      showCardLabels,
      showIndexBadges,
      policy: privatePolicy,
      selectedPrivateIndices: pageSelectedPrivateIndices,
      publicCatalog,
      includePrivate:
        privatePolicy === EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.allowPrivate,
      pageIndex: safePageIndex,
      pageCount: totalPages,
      globalIndexOffset: pageOffset,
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
        setPrivatePolicyStats(result.privatePolicyStats || null);
      })
      .catch(() => {
        if (!isCurrent()) return;
        setIsRendering(false);
        setNotice('生成导出图片失败，请重试。');
      });

    return () => {
      generationRef.current += 1;
    };
  }, [
    open,
    activePageItems,
    speechText,
    mode,
    showHeaderText,
    showCardLabels,
    showIndexBadges,
    privatePolicy,
    pageSelectedPrivateIndices,
    publicCatalog,
    safePageIndex,
    totalPages,
    pageOffset
  ]);

  useEffect(() => {
    if (open && previewBoxRef.current) {
      previewBoxRef.current.scrollTop = 0;
    }
  }, [open, safePageIndex, mode, previewUrl]);

  useEffect(() => {
    return () => {
      revokePreviewUrl();
    };
  }, []);

  function handlePageChange(nextPageIndex) {
    const clamped = Math.max(0, Math.min(totalPages - 1, nextPageIndex));
    setCurrentPage(clamped);
    if (previewBoxRef.current) {
      previewBoxRef.current.scrollTop = 0;
    }
    const anchor = paginationRef.current || previewBoxRef.current;
    if (anchor && typeof anchor.scrollIntoView === 'function') {
      anchor.scrollIntoView({ block: 'start', behavior: 'auto' });
    }
  }

  async function handleAction(destination) {
    if (!renderedBlob) return;
    if (destination === 'copy') {
      const result = await copyWechatBlobToClipboard(renderedBlob);
      setNotice(result.message || '');
      return;
    }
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
      style={{ zIndex: 1450 }}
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
          {RECEIVER_WECHAT_EXPORT_MODE_OPTIONS.map(option => {
            const IconComponent = MODE_ICON_MAP[option.value] || AppsIcon;
            const active = mode === option.value;
            return (
              <button
                key={option.value}
                type="button"
                data-export-mode={option.value}
                className={`WechatExportDialog__modeBtn${
                  active ? ' is-active' : ''
                }`}
                aria-pressed={active}
                onClick={() => updatePreferences({ mode: option.value })}
              >
                <IconComponent aria-hidden="true" fontSize="small" />
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>

        <div
          className="WechatExportDialog__toggles"
          role="group"
          aria-label="导出显示设置"
        >
          <label className="WechatExportDialog__toggle">
            <input
              type="checkbox"
              data-testid="wechat-export-toggle-header"
              checked={showHeaderText}
              onChange={event =>
                updatePreferences({ showHeaderText: event.target.checked })
              }
            />
            <span>显示顶部原句</span>
          </label>
          <label className="WechatExportDialog__toggle">
            <input
              type="checkbox"
              data-testid="wechat-export-toggle-labels"
              checked={showCardLabels}
              onChange={event =>
                updatePreferences({ showCardLabels: event.target.checked })
              }
            />
            <span>显示图卡词条（关闭放大纯图）</span>
          </label>
          <label className="WechatExportDialog__toggle">
            <input
              type="checkbox"
              data-testid="wechat-export-toggle-badges"
              checked={showIndexBadges}
              onChange={event =>
                updatePreferences({ showIndexBadges: event.target.checked })
              }
            />
            <span>显示 ①②③ 序号</span>
          </label>
        </div>

        <div
          className="WechatExportDialog__policyGroup"
          role="radiogroup"
          aria-label="私有图分享策略"
        >
          <span className="WechatExportDialog__policyLabel">
            私有图分享策略（自动记住）
          </span>
          <div className="WechatExportDialog__policyBtns">
            {EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_OPTIONS.map(option => {
              const active = privatePolicy === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-private-policy={option.value}
                  className={`WechatExportDialog__modeBtn${
                    active ? ' is-active' : ''
                  }`}
                  onClick={() => updatePrivatePolicy(option.value)}
                >
                  <span>{option.shortLabel}</span>
                </button>
              );
            })}
          </div>
          {hasPrivateItems &&
            privatePolicy ===
              EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.askEachTime && (
              <>
                <p
                  className="WechatExportDialog__privateHint"
                  data-testid="wechat-export-private-hint"
                >
                  勾选＝保留原私图；不勾选＝换公有图/文字卡
                </p>
                <ul
                  className="WechatExportDialog__privateList"
                  aria-label="逐张确认私有图卡"
                >
                  {privateEntries.map(({ item, index }) => {
                    const checked = selectedPrivateIndices.includes(index);
                    return (
                      <li
                        key={`${item.id || item.label}-private-${index}`}
                        className="WechatExportDialog__privateItem"
                      >
                        <label className="WechatExportDialog__toggle">
                          <input
                            type="checkbox"
                            data-testid={`wechat-export-private-item-${index}`}
                            checked={checked}
                            onChange={() => togglePrivateIndex(index)}
                          />
                          <span>
                            {item.label || '未命名图卡'}：
                            {checked ? '保留原私图' : '换公有图/文字卡'}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          {hasPrivateItems && privatePolicyStats && (
            <p className="WechatExportDialog__policySummary" role="status">
              {privatePolicy ===
              EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.allowPrivate
                ? `已允许直接带出 ${privatePolicyStats.includedPrivateCount} 张私图`
                : `私图处理：保留 ${privatePolicyStats.includedPrivateCount} 张 · 换公有图 ${privatePolicyStats.replacedWithPublicCount} 张 · 文字卡 ${privatePolicyStats.fallbackTextCount} 张`}
            </p>
          )}
        </div>

        {totalPages > 1 && (
          <div
            ref={paginationRef}
            className="WechatExportDialog__pagination"
            data-testid="wechat-export-pagination"
            role="navigation"
            aria-label="导出图片分页"
          >
            <button
              type="button"
              data-testid="wechat-export-page-prev"
              className="WechatExportDialog__pageBtn"
              disabled={safePageIndex <= 0}
              onClick={() => handlePageChange(safePageIndex - 1)}
            >
              上一页
            </button>
            <span className="WechatExportDialog__pageStatus" role="status">
              {`${safePageIndex + 1}/${totalPages} 页`}
            </span>
            <button
              type="button"
              data-testid="wechat-export-page-next"
              className="WechatExportDialog__pageBtn"
              disabled={safePageIndex >= totalPages - 1}
              onClick={() => handlePageChange(safePageIndex + 1)}
            >
              下一页
            </button>
          </div>
        )}

        <div
          ref={previewBoxRef}
          className="WechatExportDialog__previewBox"
          data-testid="wechat-export-preview-box"
        >
          {isRendering && (
            <p className="WechatExportDialog__status" role="status">
              正在合成高清 PNG 预览…
            </p>
          )}
          {!isRendering && previewUrl && (
            <img
              src={previewUrl}
              alt={MODE_ALT_MAP[mode] || '图语家自适应宫格预览'}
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
          {totalPages > 1 ? ` · 共 ${totalPages} 页，当前第 ${safePageIndex + 1} 页` : ''}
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
        <Button
          color="primary"
          variant="outlined"
          data-testid="wechat-export-copy-btn"
          disabled={!renderedBlob || isRendering}
          startIcon={<FileCopyIcon aria-hidden="true" />}
          onClick={() => handleAction('copy')}
        >
          一键复制图片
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
  speechText: PropTypes.string,
  publicCatalog: PropTypes.array
};

WechatExportDialog.defaultProps = {
  speechText: '',
  publicCatalog: null
};
