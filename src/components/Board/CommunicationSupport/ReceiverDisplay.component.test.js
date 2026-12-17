import React from 'react';
import { mount, shallow } from 'enzyme';
import { act } from 'react-dom/test-utils';
import FullScreenDialog from '../../UI/FullScreenDialog';
import ReceiverDisplay from './ReceiverDisplay.component';
import PatientActionButton from './PatientActionButton.component';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';

jest.mock('../../UI/BackButton', () => () => null);
jest.mock('../Symbol', () => {
  return function MockSymbol(props) {
    return <div className="MockSymbol">{props.label}</div>;
  };
});

describe('ReceiverDisplay', () => {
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
      await Promise.resolve();
    });
    wrapper.update();

    expect(onShare).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ id: 'want' }),
        expect.objectContaining({ id: 'water' })
      ]),
      { speechText: '我想喝水', isCurrent: expect.any(Function) }
    );
    expect(onShare.mock.calls[0][1].isCurrent()).toBe(true);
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
    expect(cards().map(item => item.key())).toEqual(['me-0', 'water-1']);
    expect(wrapper.find('.CommunicationSupportPanel__displayOverlay--all')).toHaveLength(1);
    wrapper.find('button').filterWhere(button => button.text() === '拖动查看').simulate('click');
    expect(wrapper.find('.CommunicationSupportPanel__displayOverlay--scroll').prop('tabIndex')).toBe(0);
    expect(cards().map(item => item.key())).toEqual(['me-0', 'water-1']);
  });
});
