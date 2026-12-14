import React from 'react';
import { shallow } from 'enzyme';
import { renderToStaticMarkup } from 'react-dom/server';
import boards from '../../api/boards.json';
import messages from '../../translations/zh-CN.communication';
import ReceiverDisplay from '../../components/Board/CommunicationSupport/ReceiverDisplay.component';
import ClauseBoard from '../../components/Board/CommunicationSupport/ClauseBoardRenderer.component';
import Action from '../../components/Board/CommunicationSupport/PatientActionButton.component';
import Snapshot from '../../components/Board/CommunicationSupport/LocalSnapshotImage.component';
import { parseLocalClauseIr, shouldRenderSpatialGrammar } from './clauseIr';
import {
  buildReceiverReading,
  getReceiverRetractedPictureIndices
} from './receiverReading';
import {
  buildReceiverLoopState,
  prepareReceiverAssistedItems,
  protectReceiverDisplayItems,
  buildReceiverHistoryEntry,
  buildReceiverHistoryPlayback
} from './receiverPipeline';
import {
  normalizeCommunicationReceiverRecords,
  normalizeCommunicationHistory
} from './storage';

jest.mock(
  '../../components/Board/Symbol',
  () =>
    function TestImage() {
      return null;
    }
);

const intl = { messages, formatMessage: ({ id }) => messages[id] || id };

function projections(text) {
  const { reviewItems } = buildReceiverLoopState(text, boards.advanced, {
    intl
  });
  const safe = protectReceiverDisplayItems(
    text,
    prepareReceiverAssistedItems(reviewItems, text)
  );
  const entry = buildReceiverHistoryEntry(text, safe);
  const record = {
    ...entry,
    id: 'synthetic',
    createdAt: 10,
    recordStatus: 'confirmed'
  };
  const [saved] = normalizeCommunicationReceiverRecords([record]);
  const [history] = normalizeCommunicationHistory([record]);
  const playback = buildReceiverHistoryPlayback(history);
  const archive = buildReceiverHistoryPlayback(saved);
  expect([playback.inputText, archive.inputText]).toEqual([text, text]);
  return [
    {
      items: entry.output,
      sequence: entry.pictogramSequence,
      speechText: text
    },
    {
      items: playback.items,
      sequence: playback.sequence,
      speechText: playback.inputText,
      readOnly: true
    },
    {
      items: archive.snapshotItems,
      sequence: saved.pictogramSequence,
      speechText: archive.inputText,
      readOnly: true
    }
  ];
}

function display(payload) {
  const onReplay = jest.fn();
  const onShare = jest.fn();
  const wrapper = shallow(
    <ReceiverDisplay
      open
      title="展示"
      {...payload}
      feedbackQuestion="明白吗"
      understoodLabel="明白"
      notUnderstoodLabel="没明白"
      repeatRequestedLabel="再说一次"
      onClose={jest.fn()}
      onFeedback={jest.fn()}
      onReplay={onReplay}
      onShare={payload.readOnly ? undefined : onShare}
    />
  );
  const action = label =>
    wrapper.find(Action).filterWhere(node => node.prop('label') === label);
  const switchView = label =>
    wrapper.find('button').filterWhere(node => node.text() === label);
  const images = () =>
    payload.readOnly
      ? wrapper.find(Snapshot).map(node => node.prop('src'))
      : wrapper.find('TestImage').map(node => node.prop('image'));
  const board = () => {
    const root = document.createElement('div');
    const mounted = wrapper.find(ClauseBoard);
    if (mounted.length)
      root.innerHTML = renderToStaticMarkup(mounted.getElement());
    return root;
  };
  expect(wrapper.find('.CommunicationSupportPanel__originalText').text()).toBe(
    payload.speechText
  );
  return { wrapper, action, switchView, board, images, onReplay, onShare };
}

test.each([
  '我不让爸爸把水递给我',
  '我不让爸爸把水递给妈妈',
  '能否请爸爸把水递给我',
  '可否请爸爸把水递给我'
])(
  'blocks an unasserted transfer before display and manual switching: %s',
  text => {
    for (const view of projections(text)) {
      const { board, switchView, wrapper } = display(view);
      expect(board().querySelector('[data-transfer]')).toBeNull();
      expect(switchView('按分步语法查看')).toHaveLength(0);
      const ir = parseLocalClauseIr(text, view.items, {
        sequence: view.sequence
      });
      expect(shouldRenderSpatialGrammar(ir)).toBe(false);
      if (text.includes('不让')) {
        expect(ir.clauses[0].polarity).toBe('negated');
        expect(ir.clauses[0].showProhibition).toBe(false);
      }
      wrapper.unmount();
    }
  }
);

test.each(['我要喝热水，不是，要喝冷水。', '我要一杯热水，不是，要一杯冷水。'])(
  'withdraws the old request in every projection, including replay and share: %s',
  async text => {
    const variants = projections(text);
    const original = JSON.stringify(variants);
    for (const view of variants) {
      const old = view.items.find(item => item.label === '热水').image;
      const current = view.items.find(item => item.label === '冷水').image;
      expect(old).toBeTruthy();
      expect(current).toBeTruthy();
      const {
        wrapper,
        action,
        switchView,
        board,
        images,
        onReplay,
        onShare
      } = display(view);
      const assertCurrent = pictures => {
        expect(pictures).not.toContain(old);
        expect(pictures).toContain(current);
      };
      const initial = images();
      action('一段一段看').simulate('click');
      if (!view.readOnly) {
        action('再说一次').simulate('click');
        expect(onReplay.mock.calls).toEqual([[]]);
      }
      expect(images()).not.toContain(old);
      action('下一段').simulate('click');
      action('下一段').simulate('click');
      assertCurrent(images());
      action('看整句').simulate('click');
      assertCurrent(initial);
      switchView('按分步语法查看').simulate('click');
      assertCurrent(
        Array.from(board().querySelectorAll('img'), n => n.getAttribute('src'))
      );
      switchView('切换平铺图序').simulate('click');
      assertCurrent(images());
      if (!view.readOnly) {
        await action('分享整句').prop('onClick')();
        const [items, options] = onShare.mock.calls[0];
        expect(options.speechText).toEqual(text);
        assertCurrent(items.map(item => item.image));
      }
      wrapper.unmount();
    }
    expect(JSON.stringify(variants)).toBe(original);
  }
);

test.each([
  '我要水，不是，要茶吗？',
  '我要水，不是，要茶，还是果汁？',
  '我要热水，不是，要冷水的话就告诉我。'
])('keeps unresolved corrections together and makes no choice: %s', text => {
  const [{ sequence, items }] = projections(text);
  const reading = buildReceiverReading(text, sequence, items);
  expect([
    ...getReceiverRetractedPictureIndices(reading, sequence, items)
  ]).toEqual([]);
  expect(reading.canSegment).toBe(false);
});

describe('scope controls', () => {
  test.each([
    ['我让爸爸把水递给我', [['爸爸', '水', '我']]],
    ['我把水递给爸爸', [['我', '水', '爸爸']]],
    [
      '爸爸把水递给我，我把水递给爸爸',
      [['爸爸', '水', '我'], ['我', '水', '爸爸']]
    ]
  ])('preserves the pictured roles and direction of %s', (text, expected) => {
    for (const view of projections(text)) {
      const { wrapper, switchView, board } = display(view);
      const pictures = () =>
        Array.from(board().querySelectorAll('[data-transfer]'), stage =>
          ['agent', 'object', 'recipient'].map(role =>
            stage
              .querySelector('[data-grammatical-role="' + role + '"] img')
              .getAttribute('src')
          )
        );
      const paths = expected.map(row =>
        row.map(label => view.items.find(item => item.label === label).image)
      );
      expect(pictures()).toEqual(paths);
      switchView('切换平铺图序').simulate('click');
      expect(pictures()).toEqual([]);
      switchView('按分步语法查看').simulate('click');
      expect(pictures()).toEqual(paths);
      wrapper.unmount();
    }
  });

  test.each([
    '我没让爸爸把水递给我',
    '别让爸爸把水递给我',
    '能否请爸爸把水递给我？',
    '能不能请爸爸把水递给我',
    '你让不让爸爸把水递给我',
    '如果我渴了，爸爸把水递给我'
  ])('does not reuse an earlier affirmative board for %s', text => {
    const [positive] = projections('我让爸爸把水递给我');
    const { wrapper, switchView, board } = display(positive);
    expect(board().querySelector('[data-transfer]')).not.toBeNull();
    const [next] = projections(text);
    wrapper.setProps(next);
    expect(board().querySelector('[data-transfer]')).toBeNull();
    expect(switchView('按分步语法查看')).toHaveLength(0);
    expect(
      wrapper.find('.CommunicationSupportPanel__originalText').text()
    ).toBe(text);
    wrapper.unmount();
  });

  test.each([
    ['我要喝热水，我要喝热水，不是，要喝冷水。', [1]],
    ['我要喝热水，不是，要喝冷水，不是，要喝温水。', [0, 2]],
    ['我要一杯茶，唔係，要一杯水。', [0]],
    ['我要热水，不是，要冷水。', [0]]
  ])(
    'only withdraws pictured occurrences in the corrected request bodies of %s',
    (text, withdrawn) => {
      for (const { sequence, items } of projections(text)) {
        const reading = buildReceiverReading(text, sequence, items);
        const expected = withdrawn.flatMap(i => {
          const segment = reading.segments[i];
          const prefix = segment.text.match(/^我要|^要/u)[0];
          const start = segment.start + prefix.length;
          return segment.itemIndices.filter(index => {
            const card = items[index];
            return (
              sequence[index].sourceSpan.end > start &&
              !card.textOnly &&
              Boolean(card.image)
            );
          });
        });
        expect(expected.length).toBeGreaterThanOrEqual(withdrawn.length);
        expect([...getReceiverRetractedPictureIndices(reading)]).toEqual(
          expected
        );
        expect(reading.segments.map(s => s.text).join('')).toBe(text);
      }
    }
  );

  test.each([
    '我不要喝热水，不是，要喝冷水。',
    '我要喝热水，不是，你要喝冷水。',
    '我要喝热水，不是，要不要喝冷水',
    '我要一杯热水，不是，要一杯冷水，好不好？',
    '我要喝热水，不是，不要喝冷水。',
    '我要水和茶，不是，要果汁。'
  ])(
    'does not assume an answer or replay the old request alone for %s',
    text => {
      const [view] = projections(text);
      const { action, wrapper, onReplay } = display(view);
      expect(
        wrapper.find('.CommunicationSupportPanel__retractedPicture')
      ).toHaveLength(0);
      expect(action('一段一段看').prop('disabled')).toBe(true);
      action('再说一次').simulate('click');
      expect(onReplay.mock.calls).toEqual([[]]);
      wrapper.unmount();
    }
  );

  test('ordinary parallel requests keep their individual replay', () => {
    const [view] = projections('我喝水，爸爸喝茶。');
    const { action, wrapper, onReplay } = display(view);
    action('一段一段看').simulate('click');
    action('再说一次').simulate('click');
    action('下一段').simulate('click');
    action('再说一次').simulate('click');
    expect(onReplay.mock.calls).toEqual([['我喝水，'], ['爸爸喝茶。']]);
    wrapper.unmount();
  });

  test('missing source coordinates cannot result in a guessed withdrawal or replay fragment', () => {
    const [view] = projections('我要喝热水，不是，要喝冷水。');
    delete view.sequence[0].sourceSpan;
    const { wrapper, action, onReplay } = display(view);
    expect(action('一段一段看').prop('disabled')).toBe(true);
    action('再说一次').simulate('click');
    expect(onReplay.mock.calls).toEqual([[]]);
    expect(
      wrapper.find('.CommunicationSupportPanel__retractedPicture')
    ).toHaveLength(0);
    wrapper.unmount();
  });

  test('a marker inside an indivisible token cannot leave an isolated replay', () => {
    const tokens = ['我', '要', '热水', '，', '不是，要', '冷水', '。'];
    const items = tokens.map(label => ({ label, image: '/synthetic.svg' }));
    let end = 0;
    const sequence = tokens.map(originalToken => {
      const start = end;
      end += originalToken.length;
      return {
        originalToken,
        sourceSpan: { start, end, offsetUnit: 'unicode-code-point' }
      };
    });
    const reading = buildReceiverReading(tokens.join(''), sequence, items);
    expect([...getReceiverRetractedPictureIndices(reading)]).toEqual([]);
    expect(reading.canSegment).toBe(false);
  });
});

describe('final boundaries', () => {
  test.each(['我要一杯水，不是，想要。', '我要一点水，不是，要水或果汁。'])(
    'an incomplete or disjunctive request is not an answer: %s',
    text => {
      const [view] = projections(text);
      const reading = buildReceiverReading(text, view.sequence, view.items);
      expect([...getReceiverRetractedPictureIndices(reading)]).toEqual([]);
      expect(reading.canSegment).toBe(false);
      expect(reading.segments.map(s => s.text)).toEqual([text]);
    }
  );

  test.each([
    '我要喝热水，不是，要喝冷水。',
    '我要一杯热水，不是，要一杯冷水。'
  ])(
    'a share made from the first segment cannot expose withdrawn media: %s',
    async text => {
      for (const view of projections(text)) {
        const { wrapper, action, images, onShare, onReplay } = display(view);
        const oldIndex = view.items.findIndex(item => item.label === '热水');
        const newIndex = view.items.findIndex(item => item.label === '冷水');
        action('一段一段看').simulate('click');
        expect(images()).not.toContain(view.items[oldIndex].image);
        if (view.readOnly) {
          expect(action('再说一次')).toHaveLength(0);
          expect(action('分享整句')).toHaveLength(0);
        } else {
          await action('分享整句').prop('onClick')();
          const [shared, options] = onShare.mock.calls[0];
          expect(options.speechText).toBe(text);
          expect(shared[oldIndex]).toMatchObject({
            textOnly: true,
            retracted: true
          });
          expect(shared[oldIndex].image).toBeUndefined();
          expect(shared[oldIndex].video).toBeUndefined();
          expect(shared[newIndex]).toEqual(view.items[newIndex]);
          for (let i = 0; i < 3; i++) {
            if (i) action('下一段').simulate('click');
            action('再说一次').simulate('click');
          }
          expect(onReplay.mock.calls).toEqual([[], [], []]);
        }
        wrapper.unmount();
      }
    }
  );

  test('a question immediately after a blocked transfer cannot bring back the affirmative board', () => {
    const [denied] = projections('我不让爸爸把水递给我');
    const { wrapper, action, board, switchView } = display(denied);
    const [question] = projections('是否请爸爸把水递给我');
    wrapper.setProps(question);
    expect(board().querySelector('[data-transfer]')).toBeNull();
    expect(switchView('按分步语法查看')).toHaveLength(0);
    expect(action('一段一段看').prop('disabled')).toBe(true);
    wrapper.unmount();
  });
});
