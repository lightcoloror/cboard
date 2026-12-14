import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { shallow } from 'enzyme';
import ReceiverDisplay from '../../components/Board/CommunicationSupport/ReceiverDisplay.component';
import ClauseBoardRenderer from '../../components/Board/CommunicationSupport/ClauseBoardRenderer.component';
import Action from '../../components/Board/CommunicationSupport/PatientActionButton.component';
import { parseLocalClauseIr, shouldRenderSpatialGrammar } from './clauseIr';
import { buildReceiverReading } from './receiverReading';
import boards from '../../api/boards.json';
import messages from '../../translations/zh-CN.communication';
import {
  buildReceiverHistoryEntry,
  buildReceiverHistoryPlayback,
  buildReceiverLoopState,
  prepareReceiverAssistedItems
} from './receiverPipeline';

// Only the image widget is stubbed. Both view selectors and the actual
// spatial renderer consume the same receiver output as the live panel.
jest.mock(
  '../../components/Board/Symbol',
  () =>
    function TestSymbol() {
      return null;
    }
);

function fixture(tokens, images) {
  let offset = 0;
  const rows = tokens.map((token, index) => {
    const start = offset;
    offset += Array.from(token).length;
    const image = images[index];
    return {
      token,
      sourceSpan: { start, end: offset, offsetUnit: 'unicode-code-point' },
      matchType: 'exact',
      tile: image
        ? { id: token, tile: { label: token, image } }
        : { id: 'text-' + index, textOnly: true }
    };
  });
  const { inputText, output, pictogramSequence } = buildReceiverHistoryEntry(
    tokens.join(''),
    rows
  );
  return { speechText: inputText, items: output, sequence: pictogramSequence };
}

function display(payload) {
  return shallow(
    <ReceiverDisplay
      {...payload}
      open
      title="接收"
      feedbackQuestion="明白吗"
      understoodLabel="明白"
      notUnderstoodLabel="没明白"
      repeatRequestedLabel="重复"
      onClose={jest.fn()}
      onFeedback={jest.fn()}
      onReplay={jest.fn()}
    />
  );
}

const buttons = wrapper =>
  wrapper
    .find('button')
    .filterWhere(button => button.text() === '按分步语法查看');

const clickReading = (wrapper, label) =>
  wrapper
    .find(Action)
    .filterWhere(button => button.prop('label') === label)
    .simulate('click');

const flatPictures = wrapper =>
  wrapper.find('TestSymbol').map(symbol => symbol.prop('image'));

function renderedBoard(wrapper) {
  const root = document.createElement('div');
  root.innerHTML = renderToStaticMarkup(
    wrapper.find(ClauseBoardRenderer).getElement()
  );
  return root;
}

const clausePictures = wrapper =>
  Array.from(
    renderedBoard(wrapper).querySelectorAll('.ClauseBoardRenderer__clause'),
    section =>
      Array.from(section.querySelectorAll('img'), image =>
        image.getAttribute('src')
      )
  );

test.each([
  [
    '水太冷，我也冷',
    ['水', '太', '冷', '，', '我', '也', '冷'],
    { 0: '/water', 4: '/me', 6: '/cold' },
    [['/water'], ['/me', '/cold']]
  ],
  [
    '我也冷，水太冷',
    ['我', '也', '冷', '，', '水', '太', '冷'],
    { 0: '/me', 2: '/cold', 4: '/water' },
    [['/me', '/cold'], ['/water']]
  ],
  [
    '同名异图',
    ['杯子', '，', '杯子'],
    { 0: '/blue', 2: '/red' },
    [['/blue'], ['/red']]
  ]
])(
  'selects only the pictured occurrence after switching views: %s',
  (_, tokens, images, expected) => {
    const wrapper = display(fixture(tokens, images));
    expect(flatPictures(wrapper)).toEqual(expected.flat());
    clickReading(wrapper, '一段一段看');
    expect(flatPictures(wrapper)).toEqual(expected[0]);
    clickReading(wrapper, '下一段');
    expect(flatPictures(wrapper)).toEqual(expected[1]);
    clickReading(wrapper, '看整句');
    expect(flatPictures(wrapper)).toEqual(expected.flat());
    buttons(wrapper).simulate('click');
    expect(clausePictures(wrapper)).toEqual(expected);
  }
);

test.each([
  '我没去医院',
  '我不喝水',
  '我不是不喝水',
  '不要喝水吗？',
  '妈妈说，别喝水'
])('does not present a fact, refusal, question or quote as a ban: %s', text => {
  const wrapper = display(fixture(Array.from(text), { 0: '/first' }));
  if (buttons(wrapper).length) buttons(wrapper).simulate('click');
  const board = wrapper.find(ClauseBoardRenderer);
  if (board.length) {
    const root = renderedBoard(wrapper);
    expect(root.querySelector('.ClauseBoardRenderer__negBadge')).toBeNull();
    expect(
      root.querySelector('.ClauseBoardRenderer__tileNegOverlay')
    ).toBeNull();
    expect(root.querySelector('[aria-label*="禁止"]')).toBeNull();
  }
  expect(wrapper.find('.CommunicationSupportPanel__originalText').text()).toBe(
    text
  );
});

test('binds the same two words twice with code point offsets, not a label set', () => {
  const { speechText, sequence, items } = fixture(
    ['😀', '我', '喝水', '，', '我', '喝水'],
    { 1: '/me', 2: '/drink', 4: '/me', 5: '/drink' }
  );
  const ir = parseLocalClauseIr(speechText, items, { sequence });
  expect(ir.clauses.map(c => c.itemIndices)).toEqual([[0, 1, 2], [4, 5]]);
  expect(shouldRenderSpatialGrammar(ir)).toBe(true);
});

test.each(['index', 'id', 'text', 'offset'])(
  'rejects stale %s before splitting',
  change => {
    const { speechText, sequence, items } = fixture(['冷', '，', '冷'], {
      2: '/cold'
    });
    if (change === 'index') sequence[2].preparedOutputIndex = 0;
    if (change === 'id') items[2].id = 'stale';
    if (change === 'text') items[0] = items[2];
    if (change === 'offset') sequence[2].sourceSpan.start = 0;
    const ir = parseLocalClauseIr(speechText, items, { sequence });
    expect(shouldRenderSpatialGrammar(ir)).toBe(false);
    expect(buildReceiverReading(speechText, sequence, items).segments).toEqual(
      []
    );
  }
);

const intl = { messages, formatMessage: ({ id }) => messages[id] || id };

function localPayload(text) {
  const state = buildReceiverLoopState(text, boards.advanced, { intl });
  const safe = prepareReceiverAssistedItems(state.reviewItems, text);
  const entry = buildReceiverHistoryEntry(text, safe);
  expect(entry.pictogramSequence.map(row => row.originalToken).join('')).toBe(
    text
  );
  return {
    speechText: text,
    items: entry.output,
    sequence: entry.pictogramSequence,
    entry
  };
}

describe('bundled board integration', () => {
  test.each([
    '水太冷，我也冷',
    '我也冷，水太冷',
    '我喝水，我喝水',
    '请找眼镜盒，不是眼镜',
    '先喝水，再吃饭'
  ])(
    'keeps the confirmed image order and multiplicity in both views of %s',
    text => {
      const { items, sequence, speechText } = localPayload(text);
      const split = text.indexOf('，');
      const expected = [[], []];
      items.forEach((card, i) => {
        if (!card.textOnly && card.image) {
          expected[sequence[i].sourceSpan.start < split ? 0 : 1].push(
            card.image
          );
        }
      });
      expect(expected.every(group => group.length > 0)).toBe(true);
      if (text === '我喝水，我喝水') {
        expect(expected[0]).toHaveLength(2);
        expect(expected[0]).toEqual(expected[1]);
      }
      if (text.includes('太冷')) {
        const cold = items.filter(item => item.label === '冷');
        expect(cold.map(item => Boolean(item.image))).toEqual(
          text.startsWith('水') ? [false, true] : [true, false]
        );
      }
      if (text.includes('眼镜盒')) {
        const glasses = items.find(item => item.label === '眼镜' && item.image);
        expect(glasses).toBeDefined();
        expect(expected[0]).not.toContain(glasses.image);
      }
      const wrapper = display({ speechText, items, sequence });
      expect(flatPictures(wrapper)).toEqual(expected.flat());
      buttons(wrapper).simulate('click');
      expect(clausePictures(wrapper)).toEqual(expected);
      wrapper
        .find('button')
        .filterWhere(b => b.text() === '切换平铺图序')
        .simulate('click');
      expect(flatPictures(wrapper)).toEqual(expected.flat());
      clickReading(wrapper, '一段一段看');
      expect(flatPictures(wrapper)).toEqual(expected[0]);
      clickReading(wrapper, '下一段');
      expect(flatPictures(wrapper)).toEqual(expected[1]);
    }
  );

  test.each([
    '要不要喝水？',
    '你有没有喝水？',
    '你冷不冷？',
    '你是不是要冷水？',
    '你能不能喝水？',
    '你喝不喝水？'
  ])('keeps question fragments out of the negative picture slots: %s', text => {
    const { items, sequence } = localPayload(text);
    const ir = parseLocalClauseIr(text, items, { sequence });
    expect(ir.clauses[0].negationMarkers).toEqual([]);
    expect(ir.clauses[0].showProhibition).toBe(false);
    expect(
      items.filter(
        item =>
          item.image &&
          /^(不|不要|没有|没|不是|不能|唔|唔要)$/u.test(item.label)
      )
    ).toEqual([]);
    expect(
      items.filter(item => item.image && /\/no\.(svg|png)$/u.test(item.image))
    ).toEqual([]);
  });

  test.each([
    '我要热水，不是，要冷水。',
    '热水，唔係，要冷水。',
    '热水，热水，不是，要冷水。'
  ])(
    'withdraws one occurrence across view changes and history without changing the source: %s',
    text => {
      const { items, sequence, entry } = localPayload(text);
      const previous = items.filter(
        item => item.label === '热水' && item.image
      );
      const replacement = items.find(
        item => item.label === '冷水' && item.image
      );
      const remaining = text.startsWith('热水，热水') ? 1 : 0;
      expect(previous).toHaveLength(remaining + 1);
      expect(replacement).toBeDefined();
      const snapshot = JSON.stringify(entry);
      const history = buildReceiverHistoryPlayback(entry);
      for (const source of [{ items, sequence }, history]) {
        const wrapper = display({
          speechText: text,
          items: source.items,
          sequence: source.sequence
        });
        const assertPictures = pictures => {
          expect(
            pictures.filter(image => image === previous[0].image)
          ).toHaveLength(remaining);
          expect(pictures).toContain(replacement.image);
        };
        expect(
          wrapper.find('.CommunicationSupportPanel__retractedPicture')
        ).toHaveLength(1);
        assertPictures(flatPictures(wrapper));
        buttons(wrapper).simulate('click');
        assertPictures(clausePictures(wrapper).flat());
        expect(
          renderedBoard(wrapper).querySelector('.ClauseBoardRenderer__negBadge')
        ).toBeNull();
        clickReading(wrapper, '一段一段看');
        if (remaining) clickReading(wrapper, '下一段');
        expect(flatPictures(wrapper)).not.toContain(previous[0].image);
      }
      expect(JSON.stringify(entry)).toBe(snapshot);
    }
  );

  test('shows a prohibition only on a direct instruction', () => {
    const { speechText, sequence, items } = localPayload(
      '现在别吃药，饭后再吃'
    );
    const wrapper = display({ speechText, sequence, items });
    buttons(wrapper).simulate('click');
    const clauses = renderedBoard(wrapper).querySelectorAll(
      '.ClauseBoardRenderer__clause'
    );
    expect(clauses).toHaveLength(2);
    expect(
      clauses[0].querySelector('.ClauseBoardRenderer__negBadge')
    ).not.toBeNull();
    expect(
      clauses[1].querySelector('.ClauseBoardRenderer__negBadge')
    ).toBeNull();
  });

  test.each([
    '爸爸没有把水递给妈妈',
    '爸爸把水递给妈妈了吗？',
    '妈妈说爸爸把水递给妈妈'
  ])('does not assert a denied, questioned or reported transfer: %s', text => {
    const { items, sequence } = localPayload(text);
    const ir = parseLocalClauseIr(text, items, { sequence });
    if (text.includes('没有')) expect(ir.clauses[0].agent.label).toBe('爸爸');
    expect(shouldRenderSpatialGrammar(ir)).toBe(false);
  });
});

describe('projection boundaries', () => {
  test('an A-not-A question and a refusal keep different copies of 不, including after replay', () => {
    const text = '你喝不喝水？我不喝水。';
    const { items, entry } = localPayload(text);
    const history = buildReceiverHistoryPlayback(entry);
    for (const output of [items, history.items]) {
      const negatives = output.filter(i => i.label === '不');
      expect(negatives.map(i => Boolean(i.image))).toEqual([false, true]);
      expect(output.map(i => i.originalToken || i.label).join('')).toBe(text);
    }
  });

  test.each(['你去不去医院', '你飲唔飲水', '你要不要吃药？'])(
    'distinguishes the whole question from a split negative in %s',
    text => {
      const { items, sequence } = localPayload(text);
      const ir = parseLocalClauseIr(text, items, { sequence });
      expect(ir.clauses[0].negationMarkers).toEqual([]);
      expect(items.some(i => i.image && /^(不|唔)/u.test(i.label))).toBe(false);
      if (text.includes('吃药')) {
        expect(items.find(i => i.label === '要不要吃药').image).toContain(
          'whether-to-take-medicine'
        );
      }
    }
  );

  test('keeps actual repeated image IDs distinct and rejects a swapped packaged path on reopen', () => {
    const input = fixture(['水', '，', '水'], {
      0: '/symbols/mulberry/water.svg',
      2: '/symbols/mulberry/cold_water.svg'
    });
    const { speechText, items, sequence } = input;
    expect(items[0].id).toBe(items[2].id);
    const wrapper = display(input);
    buttons(wrapper).simulate('click');
    expect(clausePictures(wrapper)).toEqual([
      [items[0].image],
      [items[2].image]
    ]);
    const stale = [items[2], items[1], items[0]];
    const ir = parseLocalClauseIr(speechText, stale, { sequence });
    expect(shouldRenderSpatialGrammar(ir)).toBe(false);
    expect(buildReceiverReading(speechText, sequence, stale).canSegment).toBe(
      false
    );
    const replay = buildReceiverHistoryPlayback({
      inputText: speechText,
      direction: 'receive',
      pictogramSequence: sequence,
      output: stale
    });
    expect(replay.needsReview).toBe(true);
    expect(replay.items.filter(i => i.image)).toEqual([]);
  });

  test('does not persist synthetic device media in the source index', () => {
    const { sequence } = fixture(['我', '，', '你'], {
      0: 'data:image/png;base64,AAAA',
      2: 'wxfile://synthetic.png'
    });
    expect(sequence.every(row => !row.preparedImage)).toBe(true);
  });

  test('keeps a compound crossing a grammar boundary intact and does not guess missing coordinates', () => {
    const { speechText, items, sequence } = fixture(
      ['不，不去', '。', '回家'],
      {
        0: '/stay',
        2: '/home'
      }
    );
    expect(
      buildReceiverReading(speechText, sequence, items).segments[0].text
    ).toBe('不，不去。');
    for (const rows of [sequence, [], null]) {
      const ir = parseLocalClauseIr(speechText, items, { sequence: rows });
      expect(shouldRenderSpatialGrammar(ir)).toBe(false);
    }
  });

  test.each([
    '热水，不是，要冷水吗？',
    '热水，不是，你要冷水。',
    '热水，不是，要冷水还是温水？'
  ])('does not withdraw a choice for an unconfirmed change in %s', text => {
    const { speechText, items, sequence } = localPayload(text);
    const hot = items.find(i => i.label === '热水');
    const wrapper = display({ speechText, items, sequence });
    expect(hot.image).toBeTruthy();
    expect(
      wrapper.find('.CommunicationSupportPanel__retractedPicture')
    ).toHaveLength(0);
    expect(flatPictures(wrapper)).toContain(hot.image);
  });
});

describe('final occurrence checks', () => {
  test.each(['不要喝水好不好', '不要喝水，要喝茶', '别喝水行不行'])(
    'avoids a command badge for a question or change of preference in %s',
    text => {
      const { speechText, items, sequence } = localPayload(text);
      const ir = parseLocalClauseIr(text, items, { sequence });
      expect(ir.clauses[0].polarity).toBe('negated');
      expect(ir.clauses[0].showProhibition).toBe(false);
      const wrapper = display({ speechText, items, sequence });
      if (buttons(wrapper).length) {
        buttons(wrapper).simulate('click');
        expect(
          renderedBoard(wrapper).querySelector('.ClauseBoardRenderer__negBadge')
        ).toBeNull();
      }
    }
  );

  test('keeps the old choice until a replacement is actually asserted', () => {
    const { speechText, items, sequence } = localPayload(
      '热水，不是，要冷水好不好'
    );
    const wrapper = display({ speechText, items, sequence });
    expect(
      wrapper.find('.CommunicationSupportPanel__retractedPicture')
    ).toHaveLength(0);
    expect(flatPictures(wrapper)).toContain(
      items.find(item => item.label === '热水').image
    );
  });

  test('rejects a stale index even for identical restored IDs without packaged path evidence', () => {
    const { entry } = localPayload('我喝水，我喝水');
    const [first, second] = entry.pictogramSequence.filter(
      item => item.originalToken === '喝水'
    );
    expect(first.pictogramId).toEqual(second.pictogramId);
    delete second.preparedImage;
    second.preparedOutputIndex = first.preparedOutputIndex;
    const history = buildReceiverHistoryPlayback(entry);
    expect(history.needsReview).toBe(true);
    expect(
      history.items.filter(i => i.label === '喝水').map(i => Boolean(i.image))
    ).toEqual([true, false]);
  });

  test('keeps both directions when the same actors and object exchange places', () => {
    const input = fixture(
      [
        '妈妈',
        '把',
        '水',
        '递给',
        '爸爸',
        '，',
        '爸爸',
        '把',
        '水',
        '递给',
        '妈妈'
      ],
      {
        0: '/mother-a',
        2: '/water-a',
        3: '/pass',
        4: '/father-a',
        6: '/father-b',
        8: '/water-b',
        9: '/pass',
        10: '/mother-b'
      }
    );
    const wrapper = display(input);
    if (buttons(wrapper).length) buttons(wrapper).simulate('click');
    expect(clausePictures(wrapper)).toEqual([
      ['/mother-a', '/water-a', '/father-a'],
      ['/father-b', '/water-b', '/mother-b']
    ]);
  });

  test('keeps a real denial after a question with an astral character and a full stop', () => {
    const { speechText, items, sequence } = localPayload(
      '😀你冷不冷？我不喝水。'
    );
    const ir = parseLocalClauseIr(speechText, items, { sequence });
    expect(ir.clauses.map(c => c.polarity)).toEqual(['affirmed', 'negated']);
    expect(
      items.filter(i => i.label === '不').map(i => Boolean(i.image))
    ).toEqual([false, true]);
    expect(ir.clauses.map(c => c.showProhibition)).toEqual([false, false]);
    const wrapper = display({ speechText, items, sequence });
    buttons(wrapper).simulate('click');
    const groups = clausePictures(wrapper);
    expect(groups[0]).not.toContain('/symbols/mulberry/no.svg');
    expect(groups[1]).toContain('/symbols/mulberry/no.svg');
  });
});
