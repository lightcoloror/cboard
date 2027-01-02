import {
  WECHAT_EXPORT_PREFERENCES_STORAGE_KEY,
  createBrowserCommunicationSharePort,
  getWechatExportFileName,
  loadWechatExportPreferences,
  projectWechatExportItems,
  renderReceiverWechatPngBlob,
  saveWechatExportPreferences
} from './browserCommunicationShare';

function createCanvas() {
  const context = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    font: '',
    textAlign: '',
    fillRect: jest.fn(),
    strokeRect: jest.fn(),
    fillText: jest.fn(),
    drawImage: jest.fn()
  };
  return {
    width: 0,
    height: 0,
    getContext: jest.fn(() => context),
    context
  };
}

describe('browser communication share port', () => {
  test('shares a selected expression as plain text', async () => {
    const share = jest.fn(() => Promise.resolve());
    const port = createBrowserCommunicationSharePort({
      navigatorRef: { share }
    });

    await expect(port.shareExpressionText('我想喝水。')).resolves.toEqual({
      ok: true,
      mode: 'shared',
      message: '分享面板已打开。'
    });
    expect(share).toHaveBeenCalledWith({
      title: '图语家表达',
      text: '我想喝水。'
    });
  });

  test('downloads text when the Web Share API is unavailable', async () => {
    const downloadBlob = jest.fn();
    const port = createBrowserCommunicationSharePort({
      navigatorRef: {},
      downloadBlob
    });

    const result = await port.shareExpressionText('我想喝水。');

    expect(result).toEqual(
      expect.objectContaining({ ok: true, mode: 'downloaded' })
    );
    expect(downloadBlob).toHaveBeenCalledWith(
      expect.any(Blob),
      '图语家表达.txt'
    );
  });

  test('renders and shares one ordered PNG with attribution-capable layout', async () => {
    const canvas = createCanvas();
    const share = jest.fn(() => Promise.resolve());
    const downloadBlob = jest.fn();
    const file = { name: '图语家接收图片.png' };
    const port = createBrowserCommunicationSharePort({
      navigatorRef: {
        share,
        canShare: jest.fn(() => true)
      },
      createCanvas: () => canvas,
      loadImage: source => Promise.resolve({ source }),
      canvasToBlob: () => Promise.resolve(new Blob(['png'])),
      createFile: () => file,
      downloadBlob
    });

    const result = await port.shareReceiverImage(
      [
        { id: 'want', label: '想', image: '/symbols/mulberry/want.svg' },
        { id: 'water', label: '水', image: '/symbols/mulberry/water.svg' }
      ],
      { speechText: '我想喝水' }
    );

    expect(result).toEqual(
      expect.objectContaining({ ok: true, mode: 'shared' })
    );
    expect(canvas.width).toBe(1080);
    expect(canvas.context.drawImage).toHaveBeenCalledTimes(2);
    expect(share).toHaveBeenCalledWith({
      title: '图语家接收图片',
      files: [file]
    });
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  test('does not force a download after the user cancels sharing', async () => {
    const downloadBlob = jest.fn();
    const port = createBrowserCommunicationSharePort({
      navigatorRef: {
        share: jest.fn(() =>
          Promise.reject(
            Object.assign(new Error('cancelled'), {
              name: 'AbortError'
            })
          )
        )
      },
      downloadBlob
    });

    await expect(port.shareExpressionText('我想喝水。')).resolves.toEqual({
      ok: false,
      cancelled: true,
      message: '已取消分享。'
    });
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  test('exports WeChat PNG blob, hides private photos unless opted in, and catches canvas taint errors', async () => {
    const privateItem = {
      id: 'device_private_1',
      label: '家人',
      image: 'blob:http://localhost/private-1',
      source: 'device-private'
    };
    const publicItem = {
      id: 'water',
      label: '水',
      image: '/symbols/water.svg'
    };

    expect(projectWechatExportItems([privateItem, publicItem])[0]).toMatchObject({
      image: '',
      textOnly: true
    });
    expect(
      projectWechatExportItems([privateItem, publicItem], { includePrivate: true })[0].image
    ).toBe('blob:http://localhost/private-1');

    const canvas = createCanvas();
    const okResult = await renderReceiverWechatPngBlob([publicItem, privateItem], {
      speechText: '而家饮水',
      mode: 'grid',
      dependencies: {
        createCanvas: () => canvas,
        loadMedia: () => Promise.resolve({ width: 120, height: 120 }),
        canvasToBlob: () => Promise.resolve(new Blob(['png'], { type: 'image/png' }))
      }
    });
    expect(okResult).toMatchObject({
      ok: true,
      mode: 'grid',
      columns: 2,
      loadedImageCount: 1,
      fallbackTextCount: 1,
      fileName: '图语家-自适应宫格.png'
    });

    const taintedError = Object.assign(new Error('Tainted canvases may not be exported'), {
      name: 'SecurityError'
    });
    const taintedResult = await renderReceiverWechatPngBlob([publicItem], {
      speechText: '饮水',
      dependencies: {
        createCanvas: () => createCanvas(),
        loadMedia: () => Promise.resolve({ width: 120, height: 120 }),
        canvasToBlob: () => Promise.reject(taintedError)
      }
    });
    expect(taintedResult.ok).toBe(false);
    expect(taintedResult.message).toContain('跨域限制');
  });

  test('persists 4 WeChat export preferences via boardPreferenceStorage and names pure-image files', async () => {
    window.localStorage.removeItem(WECHAT_EXPORT_PREFERENCES_STORAGE_KEY);
    expect(loadWechatExportPreferences()).toEqual({
      mode: 'grid',
      showHeaderText: true,
      showCardLabels: true,
      showIndexBadges: true
    });

    const saved = saveWechatExportPreferences({
      mode: 'vertical',
      showHeaderText: false,
      showCardLabels: false,
      showIndexBadges: false
    });
    expect(saved.ok).toBe(true);
    expect(loadWechatExportPreferences()).toEqual({
      mode: 'vertical',
      showHeaderText: false,
      showCardLabels: false,
      showIndexBadges: false
    });
    expect(getWechatExportFileName(saved.preferences)).toBe(
      '图语家-单列大图竖图-纯图.png'
    );
    expect(getWechatExportFileName({ mode: 'two-col', showCardLabels: true })).toBe(
      '图语家-2列大图.png'
    );
    expect(getWechatExportFileName({ mode: 'single-row', showCardLabels: true })).toBe(
      '图语家-单行横图.png'
    );

    const pureResult = await renderReceiverWechatPngBlob(
      [{ id: 'water', label: '水', image: '/symbols/water.svg' }],
      {
        speechText: '饮水',
        ...saved.preferences,
        dependencies: {
          createCanvas: () => createCanvas(),
          loadMedia: () => Promise.resolve({ width: 120, height: 120 }),
          canvasToBlob: () => Promise.resolve(new Blob(['png'], { type: 'image/png' }))
        }
      }
    );
    expect(pureResult).toMatchObject({
      ok: true,
      mode: 'vertical',
      showHeaderText: false,
      showCardLabels: false,
      showIndexBadges: false,
      fileName: '图语家-单列大图竖图-纯图.png'
    });

    window.localStorage.setItem(WECHAT_EXPORT_PREFERENCES_STORAGE_KEY, '{bad json');
    expect(loadWechatExportPreferences()).toEqual({
      mode: 'grid',
      showHeaderText: true,
      showCardLabels: true,
      showIndexBadges: true
    });
    window.localStorage.removeItem(WECHAT_EXPORT_PREFERENCES_STORAGE_KEY);
  });
});
