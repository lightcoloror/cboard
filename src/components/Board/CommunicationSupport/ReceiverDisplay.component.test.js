import React from 'react';
import { mount, shallow } from 'enzyme';
import { act } from 'react-dom/test-utils';
import FullScreenDialog from '../../UI/FullScreenDialog';
import ReceiverDisplay from './ReceiverDisplay.component';
import Symbol from '../Symbol';
import PatientActionButton from './PatientActionButton.component';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import fs from 'fs';
import path from 'path';

jest.mock('../Symbol', () => {
  return function MockSymbol(props) {
    return <div className="MockSymbol">{props.label}</div>;
  };
});

describe('ReceiverDisplay', () => {
  test('leaves speech alone when the mounted display is closed and the page is hidden', () => {
    const onStop = jest.fn();
    const hidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    const wrapper = mount(
      <ReceiverDisplay
        open={false}
        title="接收端全屏展示"
        items={[]}
        speechText=""
        feedbackQuestion="你明白了吗？"
        understoodLabel="明白了"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再说一次"
        onStop={onStop}
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
      />
    );
    try {
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(onStop).not.toHaveBeenCalled();
    } finally {
      wrapper.unmount();
      hidden.mockRestore();
    }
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
        'aria-label': '按顺序排列的图片序列',
        tabIndex: 0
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

  test('shows the retraction on the earlier card without replacing either picture', () => {
    const originalText = '热水，唔係，要冷水。';
    let start = 0;
    const sequence = ['热水', '，', '唔', '係', '，', '要', '冷水', '。'].map(
      originalToken => {
        const end = start + originalToken.length;
        const item = {
          originalToken,
          sourceSpan: { start, end, offsetUnit: 'unicode-code-point' }
        };
        start = end;
        return item;
      }
    );
    const items = sequence.map(({ originalToken: label }) =>
      label === '热水' || label === '冷水'
        ? { label, image: '/' + (label === '热水' ? 'hot' : 'cold') + '.svg' }
        : { label, textOnly: true }
    );
    const wrapper = shallow(
      <ReceiverDisplay
        open
        title="接收端全屏展示"
        items={items}
        sequence={sequence}
        speechText={originalText}
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
      />
    );
    const rows = wrapper.find('.CommunicationSupportPanel__displayItem');
    const badge = '.CommunicationSupportPanel__retractedPicture';
    expect(rows.find(badge)).toHaveLength(1);
    expect(
      rows
        .first()
        .find(badge)
        .find('img')
        .prop('src')
    ).toBe('/symbols/mulberry/no.svg');
    expect(rows.at(6).find(badge)).toHaveLength(0);
    expect(
      wrapper.find('.CommunicationSupportPanel__originalText').text()
    ).toBe(originalText);
    expect(wrapper.find(Symbol).map(item => item.prop('image'))).toEqual([
      '/hot.svg',
      '/cold.svg'
    ]);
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
        .simulate('click');
      expect(onFeedback).toHaveBeenCalledTimes(1);
      if (action === PATIENT_ACTION_IDS.notUnderstood)
        expect(onFeedback).toHaveBeenCalledWith(feedback, undefined);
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

  test('uses a vertical strip in portrait and a horizontal strip in landscape', () => {
    const css = fs.readFileSync(
      path.join(__dirname, 'CommunicationSupportPanel.css'),
      'utf8'
    );
    const baseStart = css.indexOf(
      '.CommunicationSupportPanel__displayOverlay {'
    );
    const baseEnd = css.indexOf(
      '.CommunicationSupportPanel__displayItem {',
      baseStart
    );
    const landscapeStart = css.indexOf('@media (orientation: landscape)');
    const landscapeEnd = css.indexOf(
      '.CommunicationSupportPanel__displayFeedback {',
      landscapeStart
    );
    const baseRule = css.slice(baseStart, baseEnd);
    const landscapeRule = css.slice(landscapeStart, landscapeEnd);

    expect(baseRule).toContain('flex-direction: column');
    expect(baseRule).toContain('overflow-y: auto');
    expect(baseRule).toContain('scroll-snap-type: y proximity');
    expect(landscapeRule).toContain('flex-direction: row');
    expect(landscapeRule).toContain('overflow-x: auto');
    expect(landscapeRule).toContain('scroll-snap-type: x proximity');
  });

  test('places picture stage and feedback before secondary reading notes when segmentation is unavailable', () => {
    const wrapper = shallow(
      <ReceiverDisplay
        open
        title="接收端全屏展示"
        items={[
          { id: 'you', label: '你', image: '/you.svg' },
          { id: 'water', label: '喝水', image: '/water.svg' }
        ]}
        speechText="你想喝水吗？"
        originalInputText="你想喝水吗？"
        feedbackQuestion="你明白了吗？"
        understoodLabel="明白了"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再说一次"
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
        onShare={jest.fn()}
      />
    );

    const compact = wrapper.find(
      '.CommunicationSupportPanel__reading--compact'
    );
    const notes = wrapper.find('.CommunicationSupportPanel__readingNotes');
    expect(compact).toHaveLength(1);
    expect(notes).toHaveLength(1);
    expect(compact.find(PatientActionButton)).toHaveLength(0);
    const disabledSegment = notes
      .find(PatientActionButton)
      .filterWhere(
        button => button.prop('action') === PATIENT_ACTION_IDS.fullscreen
      );
    expect(disabledSegment).toHaveLength(1);
    expect(disabledSegment.prop('disabled')).toBe(true);
    expect(disabledSegment.prop('ariaLabel')).toBe('按原文分段阅读');
    expect(notes.text()).toContain('图片与原文暂时无法可靠分段');

    const children = wrapper
      .find('.CommunicationSupportPanel__displayScreen')
      .children();
    const order = selector =>
      children.map(node => node.is(selector)).indexOf(true);
    expect(order('.CommunicationSupportPanel__displayOverlay')).toBeGreaterThan(
      -1
    );
    expect(order('.CommunicationSupportPanel__displayOverlay')).toBeLessThan(
      order('.CommunicationSupportPanel__displayFeedback')
    );
    expect(order('.CommunicationSupportPanel__displayFeedback')).toBeLessThan(
      order('details')
    );
    expect(children.find('details').prop('open')).not.toBe(true);
    expect(
      children.find('details').find('.CommunicationSupportPanel__readingNotes')
    ).toHaveLength(1);
  });

  test('keeps enabled segment reading toggle inside the compact header when reading can segment', () => {
    const text = '不想喝热水，要冷水。';
    let cursor = 0;
    const sequence = ['不想', '喝', '热水', '，', '要', '冷水', '。'].map(
      originalToken => {
        const start = cursor;
        const end = start + originalToken.length;
        cursor = end;
        return {
          originalToken,
          sourceSpan: { start, end, offsetUnit: 'unicode-code-point' }
        };
      }
    );
    const items = sequence.map(({ originalToken }) => ({
      id: originalToken,
      label: originalToken,
      image: `/${originalToken}.svg`
    }));
    const wrapper = shallow(
      <ReceiverDisplay
        open
        title="接收端全屏展示"
        items={items}
        sequence={sequence}
        speechText={text}
        feedbackQuestion="你明白了吗？"
        understoodLabel="明白了"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再说一次"
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
      />
    );

    const compact = wrapper.find(
      '.CommunicationSupportPanel__reading--compact'
    );
    const toggle = compact
      .find(PatientActionButton)
      .filterWhere(
        button => button.prop('action') === PATIENT_ACTION_IDS.fullscreen
      );
    expect(toggle).toHaveLength(1);
    expect(toggle.prop('disabled')).toBeFalsy();
    expect(
      wrapper.find('.CommunicationSupportPanel__readingNotes')
    ).toHaveLength(0);
  });
});
