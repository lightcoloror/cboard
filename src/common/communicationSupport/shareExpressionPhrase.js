export function normalizeSharePhraseText(raw) {
  return String(raw || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.replace(/[ \t\f\v]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

export function isShareAbortError(error) {
  const name = String((error && error.name) || '');
  const message = String((error && error.message) || '').toLowerCase();
  return (
    name === 'AbortError' ||
    message.includes('cancel') ||
    message.includes('abort')
  );
}

export async function copyPhraseToClipboard(text, deps = {}) {
  const normalized = normalizeSharePhraseText(text);
  if (!normalized) return false;

  const cordovaClipboard =
    deps.cordovaClipboard !== undefined
      ? deps.cordovaClipboard
      : deps.useCordova !== false &&
        typeof window !== 'undefined' &&
        window.cordova &&
        window.cordova.plugins &&
        window.cordova.plugins.clipboard
      ? window.cordova.plugins.clipboard
      : null;

  if (cordovaClipboard && typeof cordovaClipboard.copy === 'function') {
    try {
      await cordovaClipboard.copy(normalized);
      return true;
    } catch (_) {}
  }

  const nav =
    deps.navigatorRef !== undefined
      ? deps.navigatorRef
      : typeof navigator === 'undefined'
      ? null
      : navigator;

  if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(normalized);
      return true;
    } catch (_) {}
  }

  const doc =
    deps.documentRef !== undefined
      ? deps.documentRef
      : typeof document === 'undefined'
      ? null
      : document;

  if (
    doc &&
    doc.body &&
    typeof doc.createElement === 'function' &&
    typeof doc.execCommand === 'function'
  ) {
    const previousActive = doc.activeElement || null;
    let textarea = null;
    try {
      textarea = doc.createElement('textarea');
      textarea.value = normalized;
      textarea.setAttribute('readonly', '');
      textarea.readOnly = true;
      textarea.setAttribute('aria-hidden', 'true');
      if (textarea.style) {
        textarea.style.position = 'fixed';
        textarea.style.top = '-9999px';
        textarea.style.left = '-9999px';
        textarea.style.opacity = '0';
        textarea.style.pointerEvents = 'none';
      }
      doc.body.appendChild(textarea);
      if (typeof textarea.focus === 'function') textarea.focus();
      if (typeof textarea.select === 'function') textarea.select();
      if (typeof textarea.setSelectionRange === 'function') {
        textarea.setSelectionRange(0, normalized.length);
      }
      return Boolean(doc.execCommand('copy'));
    } catch (_) {
      return false;
    } finally {
      if (textarea && textarea.parentNode) {
        try {
          textarea.parentNode.removeChild(textarea);
        } catch (_) {}
      }
      if (previousActive && typeof previousActive.focus === 'function') {
        try {
          previousActive.focus();
        } catch (_) {}
      }
    }
  }

  return false;
}

export async function shareExpressionPhrase(rawPhrase, deps = {}) {
  const text = normalizeSharePhraseText(rawPhrase);
  if (!text) {
    return {
      ok: false,
      mode: 'empty',
      text: '',
      message: '请先点选词语组成一句话，再点分享。'
    };
  }

  const nav =
    deps.navigatorRef !== undefined
      ? deps.navigatorRef
      : typeof navigator === 'undefined'
      ? null
      : navigator;

  const mobile =
    nav?.userAgentData?.mobile === true ||
    /Android|iPhone|iPad|iPod|Windows Phone/i.test(nav?.userAgent || '') ||
    (/^Mac/.test(nav?.platform || '') && nav?.maxTouchPoints > 1);
  const copyDirectly = deps.preferDesktopClipboard && !mobile;

  let fallbackReason = 'unsupported';
  if (!copyDirectly && nav && typeof nav.share === 'function') {
    try {
      await nav.share({ text });
      return {
        ok: true,
        mode: 'shared',
        text,
        message: '已打开系统分享。'
      };
    } catch (error) {
      fallbackReason = isShareAbortError(error) ? 'cancelled' : 'error';
    }
  }

  const copied = await copyPhraseToClipboard(text, {
    ...deps,
    navigatorRef: nav
  });
  if (copied) {
    return {
      ok: true,
      mode: copyDirectly ? 'copied' :
        fallbackReason === 'cancelled'
          ? 'copied_after_cancel'
          : 'copied_fallback',
      text,
      message: copyDirectly ? '已复制，可去微信粘贴' :
        fallbackReason === 'cancelled'
          ? '已取消系统分享，这句话也帮你复制到剪贴板了，可直接粘贴发送。'
          : '当前浏览器不支持直接分享，已把这句话复制到剪贴板，去微信或短信里粘贴即可。'
    };
  }

  return {
    ok: false,
    mode: 'failed',
    text,
    message:
      '暂时无法自动分享或复制，可点「给TA看」直接展示屏幕，或手动选中复制。'
  };
}
