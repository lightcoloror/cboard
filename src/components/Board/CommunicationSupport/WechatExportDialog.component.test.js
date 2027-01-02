import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import WechatExportDialog from './WechatExportDialog.component';
import CandidateSentencesDialog from '../CandidateSentencesDialog';
import {
  WECHAT_EXPORT_PREFERENCES_STORAGE_KEY,
  copyWechatBlobToClipboard,
  loadWechatExportPreferences,
  renderReceiverWechatPngBlob
} from '../../../common/communicationSupport/browserCommunicationShare';
import {
  EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_STORAGE_KEY,
  loadExternalSharePrivateMediaPolicy
} from '../../../common/communicationSupport/externalSharePrivateMediaPolicy';
import { shareExpressionPhrase } from '../../../common/communicationSupport/shareExpressionPhrase';

jest.mock(
  '../../../common/communicationSupport/browserCommunicationShare',
  () => {
    const actual = jest.requireActual(
      '../../../common/communicationSupport/browserCommunicationShare'
    );
    return {
      ...actual,
      renderReceiverWechatPngBlob: jest.fn()
    };
  }
);

jest.mock('../../../common/communicationSupport/shareExpressionPhrase', () => {
  const actual = jest.requireActual(
    '../../../common/communicationSupport/shareExpressionPhrase'
  );
  return {
    ...actual,
    shareExpressionPhrase: jest.fn()
  };
});

describe('WechatExportDialog 4 preferences and CandidateSentencesDialog plain-text WeChat actions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.removeItem(WECHAT_EXPORT_PREFERENCES_STORAGE_KEY);
    window.localStorage.removeItem(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_STORAGE_KEY
    );
    renderReceiverWechatPngBlob.mockResolvedValue({
      ok: true,
      blob: new Blob(['png'], { type: 'image/png' }),
      width: 1080,
      height: 1120,
      mode: 'grid',
      fileName: '图语家-自适应宫格.png',
      fallbackTextCount: 0
    });
    shareExpressionPhrase.mockResolvedValue({
      ok: true,
      mode: 'copied',
      message: '已复制，可去微信粘贴'
    });
  });

  afterEach(() => {
    window.localStorage.removeItem(WECHAT_EXPORT_PREFERENCES_STORAGE_KEY);
    window.localStorage.removeItem(
      EXTERNAL_SHARE_PRIVATE_MEDIA_POLICY_STORAGE_KEY
    );
  });

  test('renders 4 layout modes and 3 independent switches and persists changes', async () => {
    const items = [
      { id: '1', label: '水', image: '/symbols/water.svg' },
      { id: '2', label: '吃药', image: '/symbols/medicine.svg' }
    ];
    let wrapper;
    await act(async () => {
      wrapper = mount(
        <WechatExportDialog
          open
          onClose={jest.fn()}
          items={items}
          speechText="喝水吃药"
        />
      );
      await Promise.resolve();
    });
    wrapper.update();

    expect(wrapper.find('[data-export-mode]').map(n => n.text())).toEqual([
      '自适应宫格（推荐）',
      '2 列大图',
      '单列大图竖图',
      '单行横图'
    ]);

    await act(async () => {
      wrapper.find('[data-export-mode="vertical"]').simulate('click');
      wrapper
        .find('[data-testid="wechat-export-toggle-header"]')
        .simulate('change', { target: { checked: false } });
      wrapper
        .find('[data-testid="wechat-export-toggle-labels"]')
        .simulate('change', { target: { checked: false } });
      wrapper
        .find('[data-testid="wechat-export-toggle-badges"]')
        .simulate('change', { target: { checked: false } });
      await Promise.resolve();
    });
    wrapper.update();

    expect(loadWechatExportPreferences()).toEqual({
      mode: 'vertical',
      showHeaderText: false,
      showCardLabels: false,
      showIndexBadges: false
    });
    expect(renderReceiverWechatPngBlob).toHaveBeenLastCalledWith(
      items,
      expect.objectContaining({
        mode: 'vertical',
        showHeaderText: false,
        showCardLabels: false,
        showIndexBadges: false
      })
    );

    wrapper.unmount();

    // Reopen fresh mount to confirm persistence is restored.
    await act(async () => {
      wrapper = mount(
        <WechatExportDialog
          open
          onClose={jest.fn()}
          items={items}
          speechText="喝水吃药"
        />
      );
      await Promise.resolve();
    });
    wrapper.update();
    expect(
      wrapper.find('[data-export-mode="vertical"]').prop('aria-pressed')
    ).toBe(true);
    expect(
      wrapper
        .find('[data-testid="wechat-export-toggle-labels"]')
        .prop('checked')
    ).toBe(false);
    wrapper.unmount();
  });

  test('renders 3-way private media policy selector, persists choice, and supports per-card confirm in ask-each-time mode', async () => {
    const items = [
      {
        id: 'device_private_1',
        label: '喝水',
        image: 'blob:http://localhost/private-water',
        source: 'device-private'
      },
      {
        id: 'device_private_2',
        label: '外婆家的杯子',
        image: 'blob:http://localhost/private-cup',
        source: 'device-private'
      }
    ];
    const publicCatalog = [
      {
        label: '喝水',
        image: '/symbols/tuyujia/drink-water.svg',
        pictogramProvider: 'tuyujia',
        pictogramOriginalId: 'drink-water'
      }
    ];
    let wrapper;
    await act(async () => {
      wrapper = mount(
        <WechatExportDialog
          open
          onClose={jest.fn()}
          items={items}
          speechText="喝水外婆家的杯子"
          publicCatalog={publicCatalog}
        />
      );
      await Promise.resolve();
    });
    wrapper.update();

    expect(
      wrapper.find('[data-private-policy]').map(n => n.prop('data-private-policy'))
    ).toEqual(['ask-each-time', 'allow-private', 'replace-with-public']);
    expect(
      wrapper.find('[data-private-policy="ask-each-time"]').prop('aria-checked')
    ).toBe(true);
    expect(
      wrapper.find('[data-testid="wechat-export-private-hint"]').text()
    ).toBe('勾选＝保留原私图；不勾选＝换公有图/文字卡');
    expect(
      wrapper.find('[data-testid="wechat-export-private-item-0"]')
    ).toHaveLength(1);
    expect(
      wrapper.find('[data-testid="wechat-export-private-item-1"]')
    ).toHaveLength(1);
    expect(wrapper.find('.WechatExportDialog__privateItem').at(0).text()).toBe(
      '喝水：换公有图/文字卡'
    );
    expect(wrapper.find('.WechatExportDialog__privateItem').at(1).text()).toBe(
      '外婆家的杯子：换公有图/文字卡'
    );
    expect(wrapper.find('.WechatExportDialog__privateList').text()).not.toContain(
      '退化为文字卡'
    );

    await act(async () => {
      wrapper
        .find('[data-testid="wechat-export-private-item-0"]')
        .simulate('change', { target: { checked: true } });
      await Promise.resolve();
    });
    wrapper.update();
    expect(wrapper.find('.WechatExportDialog__privateItem').at(0).text()).toBe(
      '喝水：保留原私图'
    );
    expect(wrapper.find('.WechatExportDialog__privateItem').at(1).text()).toBe(
      '外婆家的杯子：换公有图/文字卡'
    );
    expect(renderReceiverWechatPngBlob).toHaveBeenLastCalledWith(
      items,
      expect.objectContaining({
        policy: 'ask-each-time',
        selectedPrivateIndices: [0]
      })
    );

    await act(async () => {
      wrapper
        .find('[data-private-policy="replace-with-public"]')
        .simulate('click');
      await Promise.resolve();
    });
    wrapper.update();
    expect(loadExternalSharePrivateMediaPolicy()).toBe('replace-with-public');
    expect(
      wrapper.find('[data-testid="wechat-export-private-item-0"]')
    ).toHaveLength(0);
    expect(renderReceiverWechatPngBlob).toHaveBeenLastCalledWith(
      items,
      expect.objectContaining({
        policy: 'replace-with-public',
        includePrivate: false
      })
    );

    await act(async () => {
      wrapper.find('[data-private-policy="allow-private"]').simulate('click');
      await Promise.resolve();
    });
    wrapper.update();
    expect(loadExternalSharePrivateMediaPolicy()).toBe('allow-private');
    expect(renderReceiverWechatPngBlob).toHaveBeenLastCalledWith(
      items,
      expect.objectContaining({
        policy: 'allow-private',
        includePrivate: true
      })
    );

    wrapper.unmount();

    // Fresh mount restores persisted policy
    await act(async () => {
      wrapper = mount(
        <WechatExportDialog
          open
          onClose={jest.fn()}
          items={items}
          speechText="喝水外婆家的杯子"
          publicCatalog={publicCatalog}
        />
      );
      await Promise.resolve();
    });
    wrapper.update();
    expect(
      wrapper.find('[data-private-policy="allow-private"]').prop('aria-checked')
    ).toBe(true);
    wrapper.unmount();
  });

  test('CandidateSentencesDialog copies single sentence or multi-candidate clarification text with ①②③', async () => {
    const symbols = [
      { id: 's1', label: '我', image: '/symbols/i.svg' },
      { id: 's2', label: '水', image: '/symbols/water.svg' }
    ];
    const candidates = [
      { id: 'c1', text: '我想喝温水。', tag: '整理句' },
      { id: 'c2', text: '请帮我拿水。', tag: '可能意思 · 待澄清' }
    ];
    const wrapper = mount(
      <CandidateSentencesDialog
        open
        symbols={symbols}
        candidates={candidates}
        confirmedId="c2"
        onClose={jest.fn()}
        onRefreshBatch={jest.fn()}
        onToggleAutoRead={jest.fn()}
        onStartAutoCountdown={jest.fn()}
        onCancelAutoCountdown={jest.fn()}
        onAuditionCandidate={jest.fn()}
        onConfirmCandidate={jest.fn()}
        onOverturnConfirmation={jest.fn()}
        onShowCandidatePaged={jest.fn()}
        onSaveConfirmedPhrase={jest.fn()}
        onSpeakConfirmed={jest.fn()}
        onRejectAll={jest.fn()}
        onUndoReject={jest.fn()}
        onEscalateClarify={jest.fn()}
      />
    );

    await act(async () => {
      wrapper.find('[data-testid="candidate-dialog-copy-single"]').simulate('click');
      await Promise.resolve();
    });
    expect(shareExpressionPhrase).toHaveBeenCalledWith('请帮我拿水。', {
      preferDesktopClipboard: true
    });

    await act(async () => {
      wrapper.find('[data-testid="candidate-dialog-copy-clarify"]').simulate('click');
      await Promise.resolve();
    });
    expect(shareExpressionPhrase).toHaveBeenLastCalledWith(
      [
        '【图语家 · 请帮忙核对意思】',
        '原始点图词：我 · 水',
        '可能的意思：',
        '① 我想喝温水。',
        '② 请帮我拿水。'
      ].join('\n'),
      { preferDesktopClipboard: true }
    );
    wrapper.unmount();
  });

  test('N02 paginates >9 cards with prev/next preview and maps copy image clipboard success & fallback notice', async () => {
    const items = Array.from({ length: 11 }, (_, idx) => ({
      id: `p-${idx}`,
      label: idx === 10 ? '不要' : `词${idx + 1}`,
      image: `/symbols/p-${idx}.svg`
    }));
    const originalClipboard = navigator.clipboard;
    const originalClipboardItem = global.ClipboardItem;
    const mockWrite = jest.fn().mockResolvedValue(undefined);
    class MockClipboardItem {
      constructor(data) {
        this.data = data;
      }
    }
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { write: mockWrite }
    });
    global.ClipboardItem = MockClipboardItem;

    let wrapper;
    try {
      await act(async () => {
        wrapper = mount(
          <WechatExportDialog
            open
            onClose={jest.fn()}
            items={items}
            speechText="多图分页测试"
          />
        );
        await Promise.resolve();
      });
      wrapper.update();

      expect(wrapper.find('[data-testid="wechat-export-pagination"]')).toHaveLength(1);
      expect(wrapper.find('.WechatExportDialog__pageStatus').text()).toBe('1/2 页');
      expect(renderReceiverWechatPngBlob).toHaveBeenLastCalledWith(
        items.slice(0, 9),
        expect.objectContaining({
          pageIndex: 0,
          pageCount: 2,
          globalIndexOffset: 0
        })
      );

      const previewBox = wrapper
        .find('[data-testid="wechat-export-preview-box"]')
        .getDOMNode();
      const paginationNode = wrapper
        .find('[data-testid="wechat-export-pagination"]')
        .getDOMNode();
      previewBox.scrollTop = 180;
      const scrollIntoViewMock = jest.fn();
      paginationNode.scrollIntoView = scrollIntoViewMock;

      await act(async () => {
        wrapper.find('[data-testid="wechat-export-page-next"]').simulate('click');
        await Promise.resolve();
      });
      wrapper.update();
      expect(wrapper.find('.WechatExportDialog__pageStatus').text()).toBe('2/2 页');
      expect(previewBox.scrollTop).toBe(0);
      expect(scrollIntoViewMock).toHaveBeenCalledWith({
        block: 'start',
        behavior: 'auto'
      });
      expect(renderReceiverWechatPngBlob).toHaveBeenLastCalledWith(
        items.slice(9),
        expect.objectContaining({
          pageIndex: 1,
          pageCount: 2,
          globalIndexOffset: 9
        })
      );

      await act(async () => {
        wrapper
          .find('button[data-testid="wechat-export-copy-btn"]')
          .simulate('click');
        await Promise.resolve();
      });
      wrapper.update();
      expect(mockWrite).toHaveBeenCalledTimes(1);
      expect(wrapper.find('.WechatExportDialog__notice').text()).toContain('已复制图片');

      // Unsupported clipboard fallback gives clear Chinese guidance
      const fallback = await copyWechatBlobToClipboard(
        new Blob(['png'], { type: 'image/png' }),
        { navigatorRef: {}, clipboardItemCtor: null }
      );
      expect(fallback).toMatchObject({ ok: false, supported: false });
      expect(fallback.message).toContain('不支持一键复制图片');
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: originalClipboard
      });
      global.ClipboardItem = originalClipboardItem;
      if (wrapper) wrapper.unmount();
    }
  });
});
