import React from 'react';
import { mount, shallow } from 'enzyme';
import { act } from 'react-dom/test-utils';
import FullScreenDialog from '../../UI/FullScreenDialog';
import ReceiverDisplay from './ReceiverDisplay.component';
import {
  buildSpeechFailureDetail,
  SPEECH_FAILURE_CODES
} from '../../../providers/SpeechProvider/speechFallbackPolicy';
import PatientActionButton from './PatientActionButton.component';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';

jest.mock('../../UI/BackButton', () => () => null);
jest.mock('../Symbol', () => {
  const React = require('react');
  const { AnimatedTileContext } = require('../AnimatedTilePlayback');
  return function MockSymbol(props) {
    const animated = React.useContext(AnimatedTileContext);
    const register = animated && animated.registerMedia;
    React.useEffect(() => {
      if (props.mediaType === 'gif' && register) {
        return register({ source: props.image, label: props.label });
      }
      return undefined;
    }, [props.mediaType, props.image, props.label, register]);
    return (
      <div
        className="MockSymbol"
        data-media-type={props.mediaType || ''}
        data-playing={animated && animated.playing ? 'true' : 'false'}
      >
        {props.label}
      </div>
    );
  };
});

describe('ReceiverDisplay', () => {
  test('shows distinct local meanings for missing and broken pictures without reporting understanding', () => {
    const onFeedback = jest.fn();
    const wrapper = mount(<ReceiverDisplay open readOnly title="展示" speechText="水 呼吸困难 陌生专名"
      items={[
        { label: '水', textOnly: true },
        { label: '呼吸困难', image: '/symbols/arasaac/broken.png' },
        { label: '陌生专名', textOnly: true }
      ]} feedbackQuestion="明白了吗" understoodLabel="明白" notUnderstoodLabel="没明白"
      repeatRequestedLabel="再听" onReplay={jest.fn()} onClose={jest.fn()} onFeedback={onFeedback} />);
    try {
      const item = index => wrapper.find('.CommunicationSupportPanel__displayItem').at(index);
      expect(item(0).find('img').first().prop('src')).toBe('/symbols/mulberry/water.svg');
      item(1).find('img').first().simulate('error');
      expect(item(1).find('img[data-patient-icon="breath"]').exists()).toBe(true);
      expect(item(2).find('.CommunicationSupportPanel__textCardSvg[data-patient-icon="explain"]').exists()).toBe(true);
      expect(wrapper.text()).toContain('请伙伴核对原词');
      expect(onFeedback).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
    }
  });
  test('shows a quiet voice failure hint while keeping the pictures visible', () => {
    const oldUserAgent = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Android MicroMessenger' });
    const wrapper = mount(<ReceiverDisplay open title="展示" items={[{ id: 'water', label: '水' }]}
      feedbackQuestion="明白了吗" understoodLabel="明白" notUnderstoodLabel="不明白"
      repeatRequestedLabel="再说一次" onClose={jest.fn()} onFeedback={jest.fn()} onReplay={jest.fn()} />);
    act(() => window.dispatchEvent(new Event('tuyujia-speech-failed')));
    wrapper.update();
    expect(wrapper.text()).toContain('暂时无法播放声音，可让身边的人看图');
    expect(wrapper.text()).toContain('用 Chrome / Edge 打开后可重试播报');
    expect(wrapper.text()).toContain('复制链接');
    expect(wrapper.find('a[href="/settings/speech"]').exists()).toBe(true);
    expect(wrapper.find('.CommunicationSupportPanel__displayItem')).toHaveLength(1);

    const copyByCause = [
      [SPEECH_FAILURE_CODES.NO_VOICE_PACK, '手机没有可用的朗读声音'],
      [SPEECH_FAILURE_CODES.AUTOPLAY_BLOCKED, '浏览器还没打开声音'],
      [SPEECH_FAILURE_CODES.OFFLINE_NO_CLOUD, '现在没连上网'],
      [SPEECH_FAILURE_CODES.CLOUD_BUSY, '云端朗读这会儿太忙了']
    ];
    copyByCause.forEach(([code, copy]) => {
      const detail = buildSpeechFailureDetail(code, { isAuthenticated: true });
      act(() => {
        window.dispatchEvent(new CustomEvent('tuyujia-speech-failed', { detail }));
      });
      const notice = wrapper.update().find('p[role="status"]')
        .filterWhere(node => node.find('a[href="/settings/speech"]').exists())
        .text();
      expect(notice).toContain(copy);
      expect(notice).not.toMatch(/[①②③④]|no_voice_pack|autoplay_blocked|offline_no_cloud|cloud_busy|429|503/);
    });
    act(() => { window.dispatchEvent(new Event('tuyujia-speech-succeeded')); });
    expect(wrapper.update().text()).not.toContain('云端朗读这会儿太忙了');
    wrapper.unmount();
    if (oldUserAgent) Object.defineProperty(navigator, 'userAgent', oldUserAgent);
    else delete navigator.userAgent;
  });
  test('renders matched symbols inside the dedicated full-screen surface', () => {
    const wrapper = shallow(
      <ReceiverDisplay
        open
        title="接收端全屏展示"
        items={[
          { id: 'want', label: '想', image: '/want.svg' },
          {
            id: 'apple',
            label: '苹果',
            image: '/apple.svg',
            attribution: {
              provider: 'opensymbols',
              originalId: 'mulberry:apple',
              name: 'OpenSymbols / mulberry',
              license: 'CC BY-SA 2.0 UK',
              licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/uk/',
              author: 'Mulberry Symbols',
              authorUrl: 'https://mulberrysymbols.org/',
              sourceUrl: 'https://www.opensymbols.org/symbols/mulberry/apple',
              repoKey: 'mulberry'
            }
          }
        ]}
        feedbackQuestion="你明白了吗？"
        understoodLabel="明白了"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再说一次"
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
      />
    );

    expect(wrapper.find(FullScreenDialog).prop('fullWidth')).toBe(true);
    expect(wrapper.find(FullScreenDialog).prop('buttons')).toBeUndefined();
    expect(
      wrapper.find('.CommunicationSupportPanel__displayScreen')
    ).toHaveLength(1);
    expect(
      wrapper.find('.CommunicationSupportPanel__displayItem')
    ).toHaveLength(2);
    expect(
      wrapper.find('.CommunicationSupportPanel__displayOverlay').props()
    ).toEqual(
      expect.objectContaining({
        role: 'list',
        'aria-label': '按顺序排列的图片序列'
      })
    );
    wrapper
      .find('.CommunicationSupportPanel__displayItem')
      .forEach(item => expect(item.prop('role')).toBe('listitem'));
    wrapper.find('MockSymbol').forEach(symbol => {
      expect(symbol.prop('className')).toContain(
        'CommunicationSupportPanel__symbol--display'
      );
    });
    expect(
      wrapper.find('.CommunicationSupportPanel__displayAttribution').text()
    ).toContain(
      '苹果：OpenSymbols / mulberry · 作者：Mulberry Symbols · CC BY-SA 2.0 UK'
    );
  });
  test('keeps repeated symbols as distinct full-screen items', () => {
    const wrapper = shallow(
      <ReceiverDisplay
        open
        title="接收端全屏展示"
        items={[
          { id: 'water', label: '水', image: '/water.svg' },
          { id: 'water', label: '水', image: '/water.svg' }
        ]}
        feedbackQuestion="你明白了吗？"
        understoodLabel="明白了"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再说一次"
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
      />
    );

    const keys = wrapper
      .find('.CommunicationSupportPanel__displayItem')
      .map(item => item.key());

    expect(keys).toEqual(['water-0', 'water-1']);
  });

  test.each([
    [PATIENT_ACTION_IDS.understood, 'understood'],
    [PATIENT_ACTION_IDS.notUnderstood, 'not_understood'],
    [PATIENT_ACTION_IDS.repeat, 'repeat_requested']
  ])(
    'reports %s from a fresh display and replays only on repeat',
    (action, feedback) => {
      const onFeedback = jest.fn();
      const onReplay = jest.fn();
      const wrapper = shallow(
        <ReceiverDisplay
          open
          title="接收端全屏展示"
          items={[{ id: 'water', label: '水', image: '/water.svg' }]}
          feedbackQuestion="你明白了吗？"
          understoodLabel="明白了"
          notUnderstoodLabel="没明白"
          repeatRequestedLabel="再说一次"
          onClose={jest.fn()}
          onFeedback={onFeedback}
          onReplay={onReplay}
        />
      );

      wrapper
        .find(PatientActionButton)
        .filterWhere(button => button.prop('action') === action)
        .simulate('click', { type: 'click' });
      expect(onFeedback).toHaveBeenCalledTimes(1);
      if (feedback === 'not_understood') expect(onFeedback).toHaveBeenCalledWith(feedback, { type: 'click' });
      else expect(onFeedback).toHaveBeenCalledWith(feedback);
      expect(onReplay).toHaveBeenCalledTimes(
        action === PATIENT_ACTION_IDS.repeat ? 1 : 0
      );
    }
  );

  test('shares the confirmed sequence without closing the display', async () => {
    const onClose = jest.fn();
    const onShare = jest.fn(() =>
      Promise.resolve({ ok: true, message: '图片分享面板已打开。' })
    );
    const wrapper = shallow(
      <ReceiverDisplay
        open
        title="接收端全屏展示"
        items={[
          { id: 'want', label: '想', image: '/want.svg' },
          { id: 'water', label: '水', image: '/water.svg' }
        ]}
        speechText="我想喝水"
        feedbackQuestion="你明白了吗？"
        understoodLabel="明白了"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再说一次"
        onClose={onClose}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
        onShare={onShare}
      />
    );

    await act(async () => {
      wrapper
        .find(PatientActionButton)
        .filterWhere(
          button => button.prop('action') === PATIENT_ACTION_IDS.share
        )
        .prop('onClick')();
      expect(onShare).not.toHaveBeenCalled();
      wrapper.update().find(PatientActionButton)
        .filterWhere(button => button.prop('label') === '确认本次分享')
        .prop('onClick')();
      await Promise.resolve();
    });
    wrapper.update();

    expect(onShare).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ id: 'want' }),
        expect.objectContaining({ id: 'water' })
      ]),
      { speechText: '我想喝水', isCurrent: expect.any(Function), destination: 'share', permission: undefined }
    );
    expect(onShare.mock.calls[0][1].isCurrent()).toBe(false);
    expect(
      wrapper.find('.CommunicationSupportPanel__displayShare p').text()
    ).toContain('图片分享面板已打开');
    expect(onClose).not.toHaveBeenCalled();
  });

  test('keeps punctuation in the source while switching between compact and scroll views', () => {
    const wrapper = shallow(
      <ReceiverDisplay open title="接收端全屏展示" speechText="我，喝水。"
        items={[
          { id: 'me', label: '我', image: '/me.svg' },
          { id: 'comma', label: '，', textOnly: true },
          { id: 'water', label: '喝水', image: '/water.svg' },
          { id: 'period', label: '。', textOnly: true }
        ]}
        feedbackQuestion="你明白了吗？" understoodLabel="明白了" notUnderstoodLabel="没明白"
        repeatRequestedLabel="再说一次" onClose={jest.fn()} onFeedback={jest.fn()} onReplay={jest.fn()} />
    );
    const cards = () => wrapper.find('.CommunicationSupportPanel__displayItem');
    expect(wrapper.find('.CommunicationSupportPanel__originalText').text()).toBe('我，喝水。');
    expect(cards().map(item => item.key())).toEqual(['me-0', 'water-2']);
    expect(wrapper.find('.CommunicationSupportPanel__displayOverlay--all')).toHaveLength(1);
    shallow(wrapper.find(FullScreenDialog).prop('subHeader'))
      .find('button').filterWhere(button => button.text() === '拖动查看').simulate('click');
    expect(wrapper.find('.CommunicationSupportPanel__displayOverlay--scroll').prop('tabIndex')).toBe(0);
    expect(cards().map(item => item.key())).toEqual(['me-0', 'water-2']);
  });
});

function mountPictures(onRepairScope, handlers = {}) {
  const water = { id: 'water', label: '水', image: '/symbols/water.svg' };
  const items = [{ id: 'me', label: '我', image: '/symbols/me.svg' }, water, water];
  return mount(<ReceiverDisplay open title="看图" items={items} speechText="我，水，水"
    feedbackQuestion="明白吗" understoodLabel="明白" notUnderstoodLabel="没明白"
    repeatRequestedLabel="再说一次" onClose={jest.fn()} onFeedback={jest.fn()}
    onReplay={jest.fn()} onRepairScope={onRepairScope} {...handlers} />);
}

describe('picture-first fullscreen reception', () => {
  const dimensions = [window.innerWidth, window.innerHeight];
  let wrapper;
  const setViewport = (width, height, event = 'resize') => {
    window.innerWidth = width;
    window.innerHeight = height;
    act(() => { window.dispatchEvent(new Event(event)); });
    if (wrapper) wrapper.update();
  };

  afterEach(() => {
    wrapper.unmount();
    wrapper = null;
    setViewport(...dimensions);
  });

  test('places the original words after the pictures and keeps the controls outside the scroller', () => {
    setViewport(390, 844);
    wrapper = mountPictures();
    const body = wrapper.find('.CommunicationSupportPanel__displayBody--portrait');
    const sequence = body.find('.CommunicationSupportPanel__displayOverlay');
    const reference = body.find('.CommunicationSupportPanel__originalText');
    expect(sequence.find('[data-picture-index]')).toHaveLength(3);
    expect(reference.text()).toBe('我，水，水');
    expect(sequence.getDOMNode().compareDocumentPosition(reference.getDOMNode()) &
      Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(body.find('.CommunicationSupportPanel__displayModes')).toHaveLength(0);
    expect(body.find('.CommunicationSupportPanel__displayFeedback')).toHaveLength(0);
    expect(wrapper.find('.CommunicationSupportPanel__displayModes')).toHaveLength(1);
    expect(wrapper.find('.CommunicationSupportPanel__displayFeedback')).toHaveLength(1);
  });

  test('switches the sequence scroll axis without changing picture order', () => {
    setViewport(844, 390);
    wrapper = mountPictures();
    const track = () => wrapper.find('.CommunicationSupportPanel__displayOverlay--landscape');
    expect(track().prop('tabIndex')).toBe(0);
    setViewport(400, 400, 'orientationchange');
    expect(track()).toHaveLength(0);
    expect(wrapper.find('.CommunicationSupportPanel__displayBody--portrait').prop('tabIndex')).toBe(0);
    setViewport(844, 390);
    expect(track().find('[data-picture-index]').map(card => card.prop('data-picture-index'))).toEqual([0, 1, 2]);
  });

  test('keyboard paging and replay work without sending feedback', () => {
    const onReplay = jest.fn();
    const onFeedback = jest.fn();
    wrapper = mountPictures(undefined, { onReplay, onFeedback });
    const key = value => wrapper.find('.CommunicationSupportPanel__displayOverlay').simulate('keydown', { key: value });
    key('ArrowRight');
    expect(wrapper.find('[data-picture-index]').prop('data-picture-index')).toBe(1);
    key('ArrowLeft');
    expect(wrapper.find('[data-picture-index]').prop('data-picture-index')).toBe(0);
    key(' ');
    expect(onReplay).toHaveBeenCalledTimes(1);
    expect(onFeedback).not.toHaveBeenCalled();
  });

  test('supports touch and pointer paging, ignores diagonal motion, and keeps both buttons', () => {
    wrapper = mountPictures();
    wrapper.find('button').filterWhere(node => node.text() === '逐张放大').simulate('click');
    const track = () => wrapper.find('.CommunicationSupportPanel__displayOverlay--single');
    const index = () => track().find('[data-picture-index]').prop('data-picture-index');
    const pointer = (clientX, clientY) => ({ pointerId: 1, button: 0, clientX, clientY });
    const swipe = (x, y) => {
      track().simulate('pointerDown', pointer(100, 20));
      track().simulate('pointerUp', pointer(x, y));
    };
    swipe(160, 20);
    swipe(61, 20);
    swipe(50, 65);
    expect(index()).toBe(0);
    swipe(50, 20);
    expect(index()).toBe(1);
    track().simulate('touchStart', { touches: [{ identifier: 1, clientX: 50, clientY: 20 }] });
    track().simulate('touchEnd', {
      touches: [], changedTouches: [{ identifier: 1, clientX: 100, clientY: 20 }]
    });
    expect(index()).toBe(0);
    wrapper.find('button[aria-label="下一张"]').simulate('click');
    swipe(50, 20);
    swipe(50, 20);
    expect(index()).toBe(2);
    wrapper.find('button[aria-label="上一张"]').simulate('click');
    expect(index()).toBe(1);
  });
});

test('magnifies one picture at a time and returns to the original sequence without replay', () => {
  const replay = jest.fn();
  const wrapper = mountPictures(undefined, { onReplay: replay });
  const button = label => wrapper.find('button').filterWhere(node =>
    node.prop('aria-label') === label || node.text() === label);
  const indices = () => wrapper.find('[data-picture-index]').map(node => node.prop('data-picture-index'));
  expect(indices()).toEqual([0, 1, 2]);
  button('逐张放大').simulate('click');
  expect(indices()).toEqual([0]);
  expect(button('上一张').prop('disabled')).toBe(true);
  button('下一张').simulate('click');
  expect(indices()).toEqual([1]);
  button('下一张').simulate('click');
  expect(indices()).toEqual([2]);
  expect(button('下一张').prop('disabled')).toBe(true);
  button('上一张').simulate('click');
  expect(indices()).toEqual([1]);
  button('完整图序').simulate('click');
  expect(indices()).toEqual([0, 1, 2]);
  expect(replay).not.toHaveBeenCalled();
  wrapper.unmount();
});

test('marks a repeated picture by occurrence and keeps cancel and whole-group repair distinct', () => {
  const submit = jest.fn();
  const wrapper = mountPictures(submit);
  const button = label => wrapper.find('button').filterWhere(node =>
    node.prop('aria-label') === label || node.text() === label);
  button('没明白').simulate('click');
  button('挑出不懂的图').simulate('click');
  const secondWater = '第 3 张：水 没看懂';
  expect(wrapper.find('button.CommunicationSupportPanel__markPicture img[data-patient-icon="confused"]')).toHaveLength(3);
  button(secondWater).simulate('click');
  expect(button(secondWater).find('img[data-patient-icon="confused"]').exists()).toBe(true);
  expect(button(secondWater).prop('aria-pressed')).toBe(true);
  expect(button('第 2 张：水 没看懂').prop('aria-pressed')).toBe(false);
  button('返回原句').simulate('click');
  expect(submit).not.toHaveBeenCalled();
  expect(wrapper.find('[data-picture-index]')).toHaveLength(3);
  button('没明白').simulate('click');
  button('挑出不懂的图').simulate('click');
  expect(button('确认标记').prop('disabled')).toBe(true);
  button(secondWater).simulate('click');
  button('确认标记').simulate('click');
  expect(submit).toHaveBeenCalledWith([2], expect.anything());
  wrapper.unmount();

  const whole = mountPictures(submit);
  whole.find('button[aria-label="没明白"]').simulate('click');
  whole.find('button').filterWhere(node => node.text() === '全部没明白').simulate('click');
  expect(submit).toHaveBeenLastCalledWith(null, expect.anything());
  whole.unmount();
});

test('Wave 13F: keeps flip restore control upright outside scroll viewport, prevents 360px AppBar wrap, and inverts flipped wheel/drag scroll', () => {
  const fs = require('fs');
  const path = require('path');
  const postcss = require('postcss');

  const fsCss = postcss.parse(
    fs.readFileSync(
      path.join(__dirname, '../../UI/FullScreenDialog/FullScreenDialog.css'),
      'utf8'
    )
  );
  const compactToolbarRules = [];
  const compactTitleRules = [];
  fsCss.walkRules(rule => {
    if (rule.parent.params === '(max-width: 420px)') {
      if (rule.selector.includes('receiver-live-display-title')) {
        const decls = {};
        rule.walkDecls(({ prop, value }) => {
          decls[prop] = value;
        });
        if (rule.selector.includes('MuiToolbar-root')) {
          compactToolbarRules.push(decls);
        } else if (rule.selector.endsWith('.FullScreenDialog__title')) {
          compactTitleRules.push(decls);
        }
      }
    }
  });
  expect(compactToolbarRules[0]).toMatchObject({ 'flex-wrap': 'nowrap' });
  expect(compactTitleRules[0]).toMatchObject({
    flex: '1 1 0',
    'min-width': '0',
    overflow: 'hidden'
  });

  const shallowWrapper = shallow(
    <ReceiverDisplay
      open
      title="给对方看"
      items={[{ id: 'water', label: '水', image: '/water.svg' }]}
      feedbackQuestion="明白吗"
      understoodLabel="明白"
      notUnderstoodLabel="没明白"
      repeatRequestedLabel="再说一次"
      onClose={jest.fn()}
      onFeedback={jest.fn()}
      onReplay={jest.fn()}
    />
  );
  expect(shallowWrapper.find(FullScreenDialog).prop('buttons')).toBeUndefined();
  expect(shallowWrapper.find(FullScreenDialog).prop('subHeader')).toBeTruthy();

  const wrapper = mount(
    <ReceiverDisplay
      open
      title="给对方看"
      items={[
        { id: 'me', label: '我', image: '/symbols/me.svg' },
        { id: 'water', label: '水', image: '/symbols/water.svg' }
      ]}
      speechText="我 水"
      feedbackQuestion="明白吗"
      understoodLabel="明白"
      notUnderstoodLabel="没明白"
      repeatRequestedLabel="再说一次"
      onClose={jest.fn()}
      onFeedback={jest.fn()}
      onReplay={jest.fn()}
    />
  );
  try {
    const flipBtn = () => wrapper.find('button[aria-label="面对面翻转展示"]');
    expect(flipBtn().text()).toContain('翻给对面看');
    // Flip bar lives OUTSIDE the scrollable/rotated viewport
    expect(
      wrapper.find('.CommunicationSupportPanel__displayFlipBar').closest('.CommunicationSupportPanel__displayViewport--flipped')
    ).toHaveLength(0);

    flipBtn().simulate('click');
    wrapper.update();
    expect(flipBtn().text()).toContain('恢复同向');
    expect(flipBtn().hasClass('is-active')).toBe(true);
    const flippedViewport = wrapper
      .find('.CommunicationSupportPanel__displayViewport--flipped')
      .getDOMNode();
    expect(
      wrapper.find('.CommunicationSupportPanel__displayFlipBar').getDOMNode().parentElement
    ).not.toBe(flippedViewport);

    // Inverted vertical wheel scroll in flipped mode
    const flippedBody = flippedViewport.querySelector('.CommunicationSupportPanel__displayBody');
    Object.defineProperty(flippedBody, 'scrollHeight', {
      configurable: true,
      value: 900
    });
    Object.defineProperty(flippedBody, 'clientHeight', {
      configurable: true,
      value: 400
    });
    flippedBody.scrollTop = 100;
    const wheelEvent = new WheelEvent('wheel', {
      deltaY: 60,
      cancelable: true
    });
    flippedBody.dispatchEvent(wheelEvent);
    expect(wheelEvent.defaultPrevented).toBe(true);
    expect(flippedBody.scrollTop).toBe(40);

    // Inverted horizontal drag in scroll mode while flipped
    wrapper
      .find('button')
      .filterWhere(n => n.text() === '拖动查看')
      .simulate('click');
    const track = wrapper
      .find('.CommunicationSupportPanel__displayOverlay--scroll')
      .getDOMNode();
    Object.defineProperty(track, 'scrollWidth', { configurable: true, value: 800 });
    Object.defineProperty(track, 'clientWidth', { configurable: true, value: 300 });
    track.scrollLeft = 100;
    track.setPointerCapture = jest.fn();
    wrapper
      .find('.CommunicationSupportPanel__displayOverlay--scroll')
      .simulate('pointerDown', { pointerId: 3, pointerType: 'mouse', button: 0, clientX: 200 });
    wrapper
      .find('.CommunicationSupportPanel__displayOverlay--scroll')
      .simulate('pointerMove', { pointerId: 3, clientX: 160 });
    expect(track.scrollLeft).toBe(60);

    // 1-tap restore
    flipBtn().simulate('click');
    wrapper.update();
    expect(flipBtn().text()).toContain('翻给对面看');
    expect(
      wrapper.find('.CommunicationSupportPanel__displayViewport--flipped')
    ).toHaveLength(0);
  } finally {
    wrapper.unmount();
  }
});

test('plays animated symbols sequentially via AnimatedTileContext, pauses after 1-2 loops, supports click replay, and stays still under reduced motion', () => {
  jest.useFakeTimers();
  const originalMatchMedia = window.matchMedia;
  const mockMatchMedia = matches =>
    jest.fn().mockImplementation(query => ({
      matches: query.includes('prefers-reduced-motion') ? matches : false,
      media: query,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn()
    }));

  try {
    window.matchMedia = mockMatchMedia(false);
    const wrapper = mount(
      <ReceiverDisplay
        open
        title="动图展示"
        speechText="点头 挥手"
        items={[
          { id: 'nod', label: '点头', image: '/nod.gif', mediaType: 'gif' },
          { id: 'wave', label: '挥手', image: '/wave.gif', mediaType: 'gif' }
        ]}
        feedbackQuestion="明白了吗"
        understoodLabel="明白"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再看一次"
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
      />
    );
    expect(wrapper.find('.MockSymbol').at(0).prop('data-playing')).toBe('true');
    expect(wrapper.find('.MockSymbol').at(1).prop('data-playing')).toBe('false');

    act(() => jest.advanceTimersByTime(3200));
    wrapper.update();
    expect(wrapper.find('.MockSymbol').at(0).prop('data-playing')).toBe('false');
    expect(wrapper.find('.MockSymbol').at(1).prop('data-playing')).toBe('true');

    act(() => jest.advanceTimersByTime(3200));
    wrapper.update();
    expect(wrapper.find('.MockSymbol').at(0).prop('data-playing')).toBe('false');
    expect(wrapper.find('.MockSymbol').at(1).prop('data-playing')).toBe('false');

    // Click to replay first animated item
    wrapper.find('.CommunicationSupportPanel__animatedTileWrap').at(0).simulate('click');
    wrapper.update();
    expect(wrapper.find('.MockSymbol').at(0).prop('data-playing')).toBe('true');
    act(() => jest.advanceTimersByTime(3200));
    wrapper.update();
    expect(wrapper.find('.MockSymbol').at(0).prop('data-playing')).toBe('false');
    wrapper.unmount();

    // Respect prefers-reduced-motion: stays still
    window.matchMedia = mockMatchMedia(true);
    const stillWrapper = mount(
      <ReceiverDisplay
        open
        title="动图静帧"
        speechText="点头"
        items={[{ id: 'nod', label: '点头', image: '/nod.gif', mediaType: 'gif' }]}
        feedbackQuestion="明白了吗"
        understoodLabel="明白"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再看一次"
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
      />
    );
    expect(stillWrapper.find('.MockSymbol').at(0).prop('data-playing')).toBe('false');
    stillWrapper.unmount();
  } finally {
    window.matchMedia = originalMatchMedia;
    jest.useRealTimers();
  }
});
