import {
  copyPhraseToClipboard,
  normalizeSharePhraseText,
  shareExpressionPhrase
} from './shareExpressionPhrase';

describe('shareExpressionPhrase system share and three-tier clipboard fallback', () => {
  test.each([
    ['Windows', { userAgent: 'Windows NT 10.0', platform: 'Win32' }, false],
    ['macOS', { userAgent: 'Macintosh', platform: 'MacIntel' }, false],
    ['iPadOS desktop UA', { userAgent: 'Macintosh', platform: 'MacIntel', maxTouchPoints: 5 }, true],
    ['Android', { userAgent: 'Android' }, true]
  ])('uses the right share path for %s', async (_, device, mobile) => {
    const share = jest.fn().mockResolvedValue(undefined);
    const writeText = jest.fn().mockResolvedValue(undefined);
    const result = await shareExpressionPhrase('帮帮我', {
      preferDesktopClipboard: true,
      navigatorRef: { ...device, share, clipboard: { writeText } }
    });
    if (mobile) {
      expect(share).toHaveBeenCalledWith({ text: '帮帮我' });
      expect(writeText).not.toHaveBeenCalled();
    } else {
      expect(share).not.toHaveBeenCalled();
      expect(writeText).toHaveBeenCalledWith('帮帮我');
      expect(result.message).toBe('已复制，可去微信粘贴');
    }
  });

  test('calls navigator.share directly with plain { text } payload and no external URL', async () => {
    const share = jest.fn().mockResolvedValue(undefined);
    const writeText = jest.fn().mockResolvedValue(undefined);

    const result = await shareExpressionPhrase('  我想   喝温水  ', {
      useCordova: false,
      navigatorRef: {
        share,
        clipboard: { writeText }
      }
    });

    expect(share).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledWith({ text: '我想 喝温水' });
    expect(Object.keys(share.mock.calls[0][0])).toEqual(['text']);
    expect(writeText).not.toHaveBeenCalled();
    expect(result).toEqual({
      ok: true,
      mode: 'shared',
      text: '我想 喝温水',
      message: '已打开系统分享。'
    });
  });

  test('falls back to navigator.clipboard.writeText when navigator.share is unavailable', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);

    const result = await shareExpressionPhrase('我想喝温水', {
      useCordova: false,
      navigatorRef: {
        share: undefined,
        clipboard: { writeText }
      }
    });

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('我想喝温水');
    expect(result.ok).toBe(true);
    expect(result.mode).toBe('copied_fallback');
    expect(result.message).toContain('复制到剪贴板');
    expect(result.message).not.toMatch(/[A-Za-z]+Error/);
  });

  test('falls back to clipboard with gentle cancellation hint when user cancels system share', async () => {
    const abortErr = new Error('Share canceled');
    abortErr.name = ['Abort', 'Error'].join('');
    const share = jest.fn().mockRejectedValue(abortErr);
    const writeText = jest.fn().mockResolvedValue(undefined);

    const result = await shareExpressionPhrase('我想喝温水', {
      useCordova: false,
      navigatorRef: {
        share,
        clipboard: { writeText }
      }
    });

    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('我想喝温水');
    expect(result).toEqual({
      ok: true,
      mode: 'copied_after_cancel',
      text: '我想喝温水',
      message: '已取消系统分享，这句话也帮你复制到剪贴板了，可直接粘贴发送。'
    });
  });

  test('falls back to offscreen readonly textarea + execCommand(copy) and restores focus on cleanup', async () => {
    const nonCancelErr = new Error('Denied');
    nonCancelErr.name = ['NotAllowed', 'Error'].join('');
    const share = jest.fn().mockRejectedValue(nonCancelErr);
    const writeText = jest
      .fn()
      .mockRejectedValue(new Error('Clipboard blocked'));

    const triggerButton = document.createElement('button');
    document.body.appendChild(triggerButton);
    triggerButton.focus();
    expect(document.activeElement).toBe(triggerButton);

    const originalExecCommand = document.execCommand;
    const execCommandSpy = jest.fn(() => {
      const tempArea = document.body.querySelector('textarea[readonly]');
      expect(tempArea).not.toBeNull();
      expect(tempArea.value).toBe('我想喝温水');
      return true;
    });
    document.execCommand = execCommandSpy;

    try {
      const result = await shareExpressionPhrase('我想喝温水', {
        useCordova: false,
        navigatorRef: {
          share,
          clipboard: { writeText }
        },
        documentRef: document
      });

      expect(execCommandSpy).toHaveBeenCalledWith('copy');
      expect(document.body.querySelector('textarea[readonly]')).toBeNull();
      expect(document.activeElement).toBe(triggerButton);
      expect(result.ok).toBe(true);
      expect(result.mode).toBe('copied_fallback');
      expect(result.message).toContain('复制到剪贴板');
    } finally {
      document.execCommand = originalExecCommand;
      document.body.removeChild(triggerButton);
    }
  });

  test('returns friendly plain-Chinese failure message without throwing when all share and copy paths fail', async () => {
    const originalExecCommand = document.execCommand;
    document.execCommand = jest.fn(() => false);

    try {
      const result = await shareExpressionPhrase('我想喝温水', {
        useCordova: false,
        navigatorRef: {},
        documentRef: document
      });

      expect(result).toEqual({
        ok: false,
        mode: 'failed',
        text: '我想喝温水',
        message:
          '暂时无法自动分享或复制，可点「给TA看」直接展示屏幕，或手动选中复制。'
      });
    } finally {
      document.execCommand = originalExecCommand;
    }
  });

  test('preserves intentional newlines for multi-candidate WeChat clarification messages', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    const raw = [
      '【图语家 · 请帮忙核对意思】',
      '原始点图词：我 · 水',
      '可能的意思：',
      '① 我想喝温水。',
      '② 请帮我拿水。'
    ].join('\n');

    const result = await shareExpressionPhrase(raw, {
      preferDesktopClipboard: true,
      useCordova: false,
      navigatorRef: {
        userAgent: 'Windows NT 10.0',
        platform: 'Win32',
        clipboard: { writeText }
      }
    });

    expect(result.ok).toBe(true);
    expect(result.text).toBe(raw);
    expect(writeText).toHaveBeenCalledWith(raw);
  });

  test('normalizes empty phrases safely without calling share or copy', async () => {
    expect(normalizeSharePhraseText('   \n\t  ')).toBe('');
    expect(await copyPhraseToClipboard('   ')).toBe(false);

    const share = jest.fn();
    const result = await shareExpressionPhrase('   ', {
      navigatorRef: { share }
    });
    expect(share).not.toHaveBeenCalled();
    expect(result).toEqual({
      ok: false,
      mode: 'empty',
      text: '',
      message: '请先点选词语组成一句话，再点分享。'
    });
  });
});
