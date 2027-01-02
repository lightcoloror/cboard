import { boardPreferenceStorage } from '../../demoMode';
import {
  DEFAULT_WECHAT_EXPORT_PREFERENCES,
  RECEIVER_WECHAT_EXPORT_MODES,
  buildExpressionSharePayload,
  buildReceiverShareDocument,
  buildReceiverShareLayout,
  buildReceiverWechatExportLayout,
  normalizeWechatExportPreferences,
  renderReceiverShareLayout,
  renderReceiverWechatExportLayout
} from './communicationShare';
import {
  claimReceiverSharePermission,
  getReceiverShareImageKind,
  projectReceiverShareItems
} from './receiverSharePrivacy';
import {
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES,
  applyExternalSharePrivateMediaPolicy
} from './externalSharePrivateMediaPolicy';

export const WECHAT_EXPORT_PREFERENCES_STORAGE_KEY =
  'tuyujia-wechat-export-preferences';

export function loadWechatExportPreferences() {
  try {
    const raw = boardPreferenceStorage().getItem(
      WECHAT_EXPORT_PREFERENCES_STORAGE_KEY
    );
    if (!raw) return { ...DEFAULT_WECHAT_EXPORT_PREFERENCES };
    return normalizeWechatExportPreferences(JSON.parse(raw));
  } catch (_) {
    return { ...DEFAULT_WECHAT_EXPORT_PREFERENCES };
  }
}

export function saveWechatExportPreferences(value) {
  const normalized = normalizeWechatExportPreferences(value);
  try {
    boardPreferenceStorage().setItem(
      WECHAT_EXPORT_PREFERENCES_STORAGE_KEY,
      JSON.stringify(normalized)
    );
    return { ok: true, preferences: normalized };
  } catch (_) {
    return { ok: false, preferences: normalized };
  }
}

const WECHAT_EXPORT_FILE_BASES = Object.freeze({
  [RECEIVER_WECHAT_EXPORT_MODES.grid]: '图语家-自适应宫格',
  [RECEIVER_WECHAT_EXPORT_MODES.twoCol]: '图语家-2列大图',
  [RECEIVER_WECHAT_EXPORT_MODES.vertical]: '图语家-单列大图竖图',
  [RECEIVER_WECHAT_EXPORT_MODES.singleRow]: '图语家-单行横图'
});

export function getWechatExportFileName(preferences, options = {}) {
  const normalized = normalizeWechatExportPreferences(preferences);
  const base =
    WECHAT_EXPORT_FILE_BASES[normalized.mode] || '图语家-自适应宫格';
  const suffix = normalized.showCardLabels ? '' : '-纯图';
  const pageCount = Math.max(1, Number.isInteger(options.pageCount) ? options.pageCount : 1);
  const pageIndex = Math.min(
    pageCount - 1,
    Math.max(0, Number.isInteger(options.pageIndex) ? options.pageIndex : 0)
  );
  const pageSuffix = pageCount > 1 ? `-第${pageIndex + 1}页-共${pageCount}页` : '';
  return `${base}${suffix}${pageSuffix}.png`;
}

export function canCopyImageToClipboard(
  navigatorRef,
  clipboardItemCtor = typeof ClipboardItem === 'undefined' ? null : ClipboardItem
) {
  const nav =
    navigatorRef || (typeof navigator === 'undefined' ? null : navigator);
  return Boolean(
    nav &&
      nav.clipboard &&
      typeof nav.clipboard.write === 'function' &&
      typeof clipboardItemCtor === 'function'
  );
}

export async function copyWechatBlobToClipboard(
  blob,
  { navigatorRef, clipboardItemCtor } = {}
) {
  if (!blob) {
    return { ok: false, supported: false, message: '暂无可复制的图片。' };
  }
  const nav =
    navigatorRef || (typeof navigator === 'undefined' ? null : navigator);
  const ItemCtor =
    clipboardItemCtor !== undefined
      ? clipboardItemCtor
      : typeof ClipboardItem === 'undefined'
      ? null
      : ClipboardItem;
  if (!canCopyImageToClipboard(nav, ItemCtor)) {
    return {
      ok: false,
      supported: false,
      message:
        '当前浏览器不支持一键复制图片，请点击「下载 PNG」或长按预览图保存后发到微信。'
    };
  }
  try {
    await nav.clipboard.write([new ItemCtor({ 'image/png': blob })]);
    return {
      ok: true,
      supported: true,
      message: '已复制图片，可直接去微信粘贴发送。'
    };
  } catch (_) {
    return {
      ok: false,
      supported: true,
      message: '复制图片失败，请改用「下载 PNG」或长按预览图保存。'
    };
  }
}

function isShareCancellation(error) {
  const name = String(error && error.name);
  const message = String(error && error.message).toLocaleLowerCase();
  return name === 'AbortError' || message.includes('cancel');
}

function loadBrowserImage(source, isCurrent = () => true) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    let settled = false;
    const finish = error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      if (error || !isCurrent()) reject(error || new Error('cancelled'));
      else resolve(image);
    };
    const timer = setTimeout(
      () => finish(new Error('Image load timed out')),
      10000
    );
    if (/^https?:\/\//i.test(source)) image.crossOrigin = 'anonymous';
    image.onload = () => finish();
    image.onerror = error => finish(error || new Error('Image load failed'));
    try {
      image.src = source;
    } catch (error) {
      finish(error);
    }
  });
}

function browserCanvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    if (!canvas || typeof canvas.toBlob !== 'function') {
      reject(new TypeError('Canvas PNG export is unavailable'));
      return;
    }
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new TypeError('Canvas PNG export failed'));
    }, 'image/png');
  });
}

function downloadBrowserBlob(blob, fileName, documentRef, urlRef) {
  const href = urlRef.createObjectURL(blob);
  let anchor;
  try {
    anchor = documentRef.createElement('a');
    anchor.href = href;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    documentRef.body.appendChild(anchor);
    anchor.click();
  } finally {
    try {
      if (anchor && anchor.parentNode) anchor.parentNode.removeChild(anchor);
    } finally {
      // Release only this generated download URL, never a personal source URL.
      urlRef.revokeObjectURL(href);
    }
  }
}

function createBrowserFile(blob, fileName) {
  return typeof File === 'function'
    ? new File([blob], fileName, { type: 'image/png' })
    : null;
}

function isSameOriginOrLocalUrl(source) {
  const value = String(source || '').trim();
  if (!value) return false;
  if (/^(?:data:image\/|blob:|\/(?!\/))/i.test(value)) return true;
  if (typeof window !== 'undefined' && window.location && window.location.origin) {
    try {
      return new URL(value, window.location.href).origin === window.location.origin;
    } catch (_) {
      return false;
    }
  }
  return false;
}

function captureVideoFirstFrame(videoSource, documentRef, isCurrent = () => true) {
  return new Promise((resolve, reject) => {
    if (!documentRef || typeof documentRef.createElement !== 'function') {
      reject(new Error('Document unavailable for video frame capture'));
      return;
    }
    const video = documentRef.createElement('video');
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch (_) {
        // Ignore cleanup failures
      }
    };
    const finish = (err, drawable) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (err || !isCurrent()) reject(err || new Error('cancelled'));
      else resolve(drawable);
    };
    const timer = setTimeout(() => finish(new Error('Video frame timeout')), 6000);
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    if (!isSameOriginOrLocalUrl(videoSource)) {
      video.crossOrigin = 'anonymous';
    }
    const drawFrame = () => {
      try {
        const w = Number(video.videoWidth);
        const h = Number(video.videoHeight);
        if (!(w > 0) || !(h > 0)) {
          finish(new Error('Video frame empty'));
          return;
        }
        const frameCanvas = documentRef.createElement('canvas');
        frameCanvas.width = w;
        frameCanvas.height = h;
        const frameCtx = frameCanvas.getContext('2d');
        if (!frameCtx) {
          finish(new Error('Video canvas unavailable'));
          return;
        }
        frameCtx.drawImage(video, 0, 0, w, h);
        // Probe taint immediately before handing back
        if (typeof frameCtx.getImageData === 'function') {
          frameCtx.getImageData(0, 0, 1, 1);
        }
        finish(null, frameCanvas);
      } catch (error) {
        finish(error);
      }
    };
    video.onloadeddata = () => {
      try {
        if (Number(video.currentTime) === 0) drawFrame();
        else {
          video.onseeked = drawFrame;
          video.currentTime = 0;
        }
      } catch (_) {
        drawFrame();
      }
    };
    video.onerror = err => finish(err || new Error('Video load failed'));
    video.src = videoSource;
  });
}

async function loadSafeExportMedia(block, dependencies = {}) {
  const isCurrent = dependencies.isCurrent || (() => true);
  const loadImage = dependencies.loadImage || loadBrowserImage;
  const documentRef =
    dependencies.documentRef ||
    (typeof document === 'undefined' ? null : document);
  const urlRef =
    dependencies.urlRef || (typeof URL === 'undefined' ? null : URL);
  const fetchRef =
    dependencies.fetchRef || (typeof fetch === 'function' ? fetch : null);

  if (block.source) {
    if (isSameOriginOrLocalUrl(block.source)) {
      return loadImage(block.source, isCurrent);
    }
    try {
      return await loadImage(block.source, isCurrent);
    } catch (_) {
      if (fetchRef && urlRef && typeof urlRef.createObjectURL === 'function') {
        let objectUrl = null;
        try {
          const response = await fetchRef(block.source, { mode: 'cors' });
          if (!response || !response.ok) throw new Error('Image fetch failed');
          const blob = await response.blob();
          objectUrl = urlRef.createObjectURL(blob);
          return await loadImage(objectUrl, isCurrent);
        } finally {
          if (objectUrl && typeof urlRef.revokeObjectURL === 'function') {
            urlRef.revokeObjectURL(objectUrl);
          }
        }
      }
      throw new Error('Cross-origin image unavailable');
    }
  }

  if (block.isAnimated && block.videoSource) {
    return captureVideoFirstFrame(block.videoSource, documentRef, isCurrent);
  }
  return null;
}

export function projectWechatExportItems(
  items,
  {
    includePrivate = false,
    policy = undefined,
    selectedPrivateIndices = [],
    publicCatalog = null
  } = {}
) {
  if (!Array.isArray(items)) return [];
  if (policy !== undefined) {
    return applyExternalSharePrivateMediaPolicy(items, {
      policy,
      selectedPrivateIndices,
      publicCatalog
    }).items;
  }
  return items.map(item => {
    if (!item || typeof item !== 'object') return item;
    const kind = getReceiverShareImageKind(item);
    if (kind === 'private' && !includePrivate) {
      return {
        id: item.id,
        label: item.label,
        image: '',
        textOnly: true
      };
    }
    return item;
  });
}

export async function renderReceiverWechatPngBlob(items, options = {}) {
  const {
    speechText = '',
    title = '图语家 · 微信图卡',
    mode = DEFAULT_WECHAT_EXPORT_PREFERENCES.mode,
    showHeaderText = DEFAULT_WECHAT_EXPORT_PREFERENCES.showHeaderText,
    showCardLabels = DEFAULT_WECHAT_EXPORT_PREFERENCES.showCardLabels,
    showIndexBadges = DEFAULT_WECHAT_EXPORT_PREFERENCES.showIndexBadges,
    includePrivate = false,
    policy = undefined,
    selectedPrivateIndices = [],
    publicCatalog = null,
    pageIndex = 0,
    pageCount = 1,
    globalIndexOffset = 0,
    isCurrent = () => true,
    dependencies = {}
  } = options;
  const exportPreferences = normalizeWechatExportPreferences({
    mode,
    showHeaderText,
    showCardLabels,
    showIndexBadges
  });
  const documentRef =
    dependencies.documentRef ||
    (typeof document === 'undefined' ? null : document);
  const createCanvas =
    dependencies.createCanvas ||
    (() => documentRef && documentRef.createElement('canvas'));
  const canvasToBlob = dependencies.canvasToBlob || browserCanvasToBlob;
  const loadMedia =
    dependencies.loadMedia ||
    (block => loadSafeExportMedia(block, { ...dependencies, isCurrent }));

  let privatePolicyStats = null;
  let safeItems;
  if (policy !== undefined) {
    const applied = applyExternalSharePrivateMediaPolicy(items, {
      policy,
      selectedPrivateIndices,
      publicCatalog
    });
    safeItems = applied.items;
    privatePolicyStats = applied.stats;
  } else {
    safeItems = projectWechatExportItems(items, { includePrivate });
  }
  const doc = buildReceiverShareDocument(safeItems, { title, speechText });
  const layout = buildReceiverWechatExportLayout(doc, {
    ...exportPreferences,
    pageIndex,
    pageCount,
    globalIndexOffset
  });
  if (!layout) {
    return { ok: false, message: '请先生成图卡后再导出。' };
  }

  const canvas = createCanvas();
  if (!canvas) {
    return { ok: false, message: '当前浏览器不支持生成导出图片。' };
  }
  canvas.width = layout.width;
  canvas.height = layout.height;
  const context = canvas.getContext('2d');
  if (!context) {
    return { ok: false, message: '无法创建画布，请重试。' };
  }

  const renderResult = await renderReceiverWechatExportLayout(
    context,
    layout,
    async block => {
      if (!isCurrent()) throw new Error('cancelled');
      const drawable = await loadMedia(block);
      if (!isCurrent()) throw new Error('cancelled');
      return drawable;
    }
  );
  if (!isCurrent()) {
    return { ok: false, cancelled: true, message: '已取消导出。' };
  }

  let blob;
  try {
    blob = await canvasToBlob(canvas);
  } catch (error) {
    const isTainted =
      error &&
      (error.name === 'SecurityError' ||
        /tainted|cross-origin/i.test(String(error.message || '')));
    return {
      ok: false,
      message: isTainted
        ? '部分外部图片受跨域限制，未能导出，请重试。'
        : '图片生成失败，请重试。'
    };
  }

  return {
    ok: true,
    blob,
    width: layout.width,
    height: layout.height,
    mode: layout.mode,
    showHeaderText: layout.showHeaderText,
    showCardLabels: layout.showCardLabels,
    showIndexBadges: layout.showIndexBadges,
    columns: layout.columns,
    itemCount: layout.itemCount,
    negatedCount: layout.negatedCount || 0,
    pageIndex: layout.pageIndex || 0,
    pageCount: layout.pageCount || 1,
    loadedImageCount: renderResult.loadedImageCount,
    fallbackTextCount: renderResult.fallbackTextCount,
    privatePolicyStats,
    fileName: getWechatExportFileName(exportPreferences, {
      pageIndex: layout.pageIndex || 0,
      pageCount: layout.pageCount || 1
    })
  };
}

export async function shareOrDownloadWechatBlob(
  blob,
  fileName,
  { destination = 'download', navigatorRef, documentRef, urlRef } = {}
) {
  const nav =
    navigatorRef || (typeof navigator === 'undefined' ? null : navigator);
  const doc =
    documentRef || (typeof document === 'undefined' ? null : document);
  const url = urlRef || (typeof URL === 'undefined' ? null : URL);

  if (destination === 'share') {
    const file = createBrowserFile(blob, fileName);
    const canShareFile = Boolean(
      file &&
        nav &&
        typeof nav.share === 'function' &&
        typeof nav.canShare === 'function' &&
        nav.canShare({ files: [file] })
    );
    if (canShareFile) {
      try {
        await nav.share({ title: '图语家沟通图卡', files: [file] });
        return { ok: true, mode: 'shared', message: '已打开分享面板。' };
      } catch (error) {
        if (isShareCancellation(error)) {
          return { ok: false, cancelled: true, message: '已取消分享。' };
        }
      }
    }
    return {
      ok: false,
      message: '当前浏览器不支持直接分享图片，请点击「下载 PNG」或长按预览图保存。'
    };
  }

  try {
    downloadBrowserBlob(blob, fileName, doc, url);
    return { ok: true, mode: 'downloaded', message: '已发起 PNG 下载。' };
  } catch (_) {
    return { ok: false, message: '下载失败，请长按预览图保存。' };
  }
}

export function createBrowserCommunicationSharePort(dependencies = {}) {
  const navigatorRef =
    dependencies.navigatorRef ||
    (typeof navigator === 'undefined' ? null : navigator);
  const documentRef =
    dependencies.documentRef ||
    (typeof document === 'undefined' ? null : document);
  const urlRef =
    dependencies.urlRef || (typeof URL === 'undefined' ? null : URL);
  const createCanvas =
    dependencies.createCanvas ||
    (() => documentRef && documentRef.createElement('canvas'));
  const loadImage = dependencies.loadImage || loadBrowserImage;
  const canvasToBlob = dependencies.canvasToBlob || browserCanvasToBlob;
  const createFile = dependencies.createFile || createBrowserFile;
  const downloadBlob =
    dependencies.downloadBlob ||
    ((blob, fileName) =>
      downloadBrowserBlob(blob, fileName, documentRef, urlRef));

  return {
    async shareExpressionText(sentence, options = {}) {
      const isCurrent = () => !options.isCurrent || options.isCurrent();
      const cancelled = () => ({
        ok: false,
        cancelled: true,
        message: '已取消分享。'
      });
      if (!isCurrent()) return cancelled();
      const payload = buildExpressionSharePayload(sentence);
      if (!payload) {
        return { ok: false, message: '请先选择一句话再分享。' };
      }

      if (navigatorRef && typeof navigatorRef.share === 'function') {
        try {
          await navigatorRef.share({
            title: payload.title,
            text: payload.text
          });
          if (!isCurrent()) return cancelled();
          return { ok: true, mode: 'shared', message: '分享面板已打开。' };
        } catch (error) {
          if (!isCurrent() || isShareCancellation(error)) {
            return cancelled();
          }
        }
      }

      try {
        if (!isCurrent()) return cancelled();
        downloadBlob(
          new Blob([payload.text], { type: 'text/plain;charset=utf-8' }),
          '图语家表达.txt'
        );
        return {
          ok: true,
          mode: 'downloaded',
          message: '当前浏览器不支持文字分享，已下载文本文件。'
        };
      } catch (error) {
        return {
          ok: false,
          message: '当前浏览器无法分享或下载这句话。'
        };
      }
    },

    async shareReceiverImage(items, options = {}) {
      const { destination, permission } = options;
      const grant = claimReceiverSharePermission(permission, items, destination);
      let abandoned = false;
      let timer = null;
      const isCurrent = () =>
        !abandoned &&
        (!options.isCurrent || options.isCurrent()) &&
        (!grant || grant.isCurrent());
      const cancelled = () => ({
        ok: false,
        cancelled: true,
        message: '已取消分享。'
      });
      const timeoutError = new Error('Receiver image rendering timed out');
      try {
        if (!isCurrent()) return cancelled();
        if (
          (destination !== undefined && !['share', 'download'].includes(destination)) ||
          (permission && !grant)
        ) return cancelled();
        const outputItems =
          options.privatePolicy ===
          EXTERNAL_SHARE_PRIVATE_MEDIA_POLICIES.replaceWithPublic
            ? applyExternalSharePrivateMediaPolicy(
                projectReceiverShareItems(items, grant?.selectedIndices),
                {
                  policy: options.privatePolicy,
                  publicCatalog: options.publicCatalog
                }
              ).items
            : projectReceiverShareItems(items, grant?.selectedIndices);
        const shareDocument = buildReceiverShareDocument(outputItems, options);
        const layout = buildReceiverShareLayout(shareDocument);
        if (!layout) {
          return { ok: false, message: '请先生成图片序列再分享。' };
        }

        const canvas = createCanvas();
        if (!canvas) throw new TypeError('Canvas is unavailable');
        canvas.width = layout.width;
        canvas.height = layout.height;
        const context = canvas.getContext('2d');
        const rendering = (async () => {
          const renderResult = await renderReceiverShareLayout(
            context,
            layout,
            async source => {
              if (!isCurrent()) throw new Error('cancelled');
              const image = await loadImage(source, isCurrent);
              if (!isCurrent()) throw new Error('cancelled');
              return image;
            }
          );
          if (!isCurrent()) throw new Error('cancelled');
          const blob = await canvasToBlob(canvas);
          return { renderResult, blob };
        })();
        const timeout = new Promise((_, reject) => {
          timer = setTimeout(() => {
            abandoned = true;
            reject(timeoutError);
          }, dependencies.renderTimeoutMs ?? 30000);
        });
        const { renderResult, blob } = await Promise.race([rendering, timeout]);
        clearTimeout(timer);
        timer = null;
        if (!isCurrent()) return cancelled();
        const fileName = '图语家接收图片.png';
        const failedImageCount = renderResult.failedImageCount -
          layout.imageBlocks.filter(block => !block.source).length;
        const file = destination === 'download' ? null : createFile(blob, fileName);
        const canShareFile = Boolean(
          file &&
            navigatorRef &&
            typeof navigatorRef.share === 'function' &&
            typeof navigatorRef.canShare === 'function' &&
            navigatorRef.canShare({ files: [file] })
        );

        if (!isCurrent()) return cancelled();
        if (canShareFile) {
          try {
            await navigatorRef.share({
              title: '图语家接收图片',
              files: [file]
            });
            if (!isCurrent()) return cancelled();
            return {
              ok: true,
              mode: 'shared',
              message: failedImageCount
                ? `分享面板已打开；${
                    failedImageCount
                  } 张图片加载失败，已用问号标记。`
                : '图片分享面板已打开。'
            };
          } catch (error) {
            if (!isCurrent() || isShareCancellation(error)) {
              return cancelled();
            }
          }
        }

        if (!isCurrent()) return cancelled();
        if (destination === 'share') {
          return { ok: false, message: '系统分享不可用。可重试或在预览里下载。' };
        }
        downloadBlob(blob, fileName);
        return {
          ok: true,
          mode: 'downloaded',
          message: failedImageCount
            ? `已发起图片下载；${
                failedImageCount
              } 张图片加载失败，已用问号标记。`
            : '已发起图片下载。'
        };
      } catch (error) {
        if (
          (options.isCurrent && !options.isCurrent()) ||
          (grant && !grant.isCurrent())
        ) return cancelled();
        if (error === timeoutError) {
          return {
            ok: false,
            message: '图片生成超时，当前沟通内容仍会保留，请重试。'
          };
        }
        const tooManyItems = error instanceof RangeError;
        return {
          ok: false,
          message: tooManyItems
            ? '图片数量过多，请缩短本次内容后再分享。'
            : '图片序列生成失败，当前沟通内容仍会保留。'
        };
      } finally {
        abandoned = true;
        if (timer !== null) clearTimeout(timer);
      }
    }
  };
}

export const browserCommunicationSharePort = createBrowserCommunicationSharePort();
