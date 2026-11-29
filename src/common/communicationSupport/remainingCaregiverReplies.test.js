import boards from '../../api/boards.json';
import picSeePal from '../../api/corePicSeePal.json';
import messages from '../../translations/zh-CN.communication';
import { segmentChineseCommunicationText } from './segmentation';
import {
  buildReceiverLoopState,
  replaceReceiverReviewItem,
  prepareReceiverAssistedItems
} from './receiverPipeline';
import { buildReceiverMeaningAssessment } from './receiverContract';
import {
  buildCommunicationTileCatalog,
  matchTextToCommunicationTiles
} from './symbolMatching';

// Same real fixtures/entrypoints as actionBackfill.test.js: reviewed CBoard
// boards plus the core picture-see-pal set; no invented board module.
const allBoards = [...boards.advanced, ...picSeePal];
const intl = { messages, formatMessage: ({ id }) => messages[id] || id };
const catalog = buildCommunicationTileCatalog(allBoards, intl);
const SLOW_ALIAS = '慢速';
const SPEECH_REQUEST_TILE = '4676';

// segmentation.js builds its segmenter per call, so the character fallback is
// exercised by temporarily removing Intl.Segmenter and restoring it.
const withoutIntlSegmenter = run => {
  const descriptor = Object.getOwnPropertyDescriptor(Intl, 'Segmenter');
  Object.defineProperty(Intl, 'Segmenter', {
    ...(descriptor || {
      configurable: true,
      enumerable: false,
      writable: true
    }),
    value: undefined
  });
  try {
    return run();
  } finally {
    if (descriptor) Object.defineProperty(Intl, 'Segmenter', descriptor);
    else delete Intl.Segmenter;
  }
};

const segment = (text, fallback = false) =>
  fallback
    ? withoutIntlSegmenter(() => segmentChineseCommunicationText(text))
    : segmentChineseCommunicationText(text);

// Source offsets are kept in Array.from(text) code points, so every token must
// slice back out of that array in order, not out of UTF-16 units.
const expectSourceRebuild = (text, tokens) => {
  const sourcePoints = Array.from(text);
  let cursor = 0;
  tokens.forEach(token => {
    const tokenPoints = Array.from(token);
    expect(tokenPoints.length).toBeGreaterThan(0);
    expect(
      sourcePoints.slice(cursor, cursor + tokenPoints.length).join('')
    ).toBe(token);
    cursor += tokenPoints.length;
  });
  expect(cursor).toBe(sourcePoints.length);
};

const expectWholeOnBothEngines = text => {
  for (const fallback of [false, true]) {
    const result = segment(text, fallback);
    expect(result.engine).toBe(fallback ? 'char-split' : 'intl-segmenter');
    expectSourceRebuild(text, result.segments);
    expect(result.segments).toEqual([text]);
  }
};

test('both engines rebuild a mixed source by unicode code point', () => {
  const text = '慢性胃炎，说慢一点，我们一起想办法。';
  const intlResult = segment(text);
  expect(intlResult.engine).toBe('intl-segmenter');
  expectSourceRebuild(text, intlResult.segments);
  const fallbackResult = segment(text, true);
  expect(fallbackResult.engine).toBe('char-split');
  expectSourceRebuild(text, fallbackResult.segments);
  [intlResult, fallbackResult].forEach(result => {
    expect(result.segments).toContain('慢性');
    expect(result.segments).not.toContain('慢');
  });
});

test.each(['一起', '声音', '办法', '慢慢'])(
  'a protected common semantic unit stays one word on both engines: %s',
  text => expectWholeOnBothEngines(text)
);

test.each(['慢性病', '复查', '房间', '苹果手机'])(
  'a registered whole word stays one word on both engines: %s',
  text => expectWholeOnBothEngines(text)
);

test.each([
  ['我把', ['我', '把']],
  ['我帮你', ['我', '帮', '你']],
  ['慢一点', ['慢', '一点']]
])(
  'a grammar pair keeps its existing pictures visible: %s',
  (text, expected) => {
    for (const fallback of [false, true]) {
      const result = segment(text, fallback);
      expect(result.engine).toBe(fallback ? 'char-split' : 'intl-segmenter');
      expectSourceRebuild(text, result.segments);
      expect(result.segments).toEqual(expected);
    }
  }
);

test.each(['说慢一点', '请说慢一点', '慢点说', '请帮帮我', '等一下'])(
  'a complete reviewed request stays one unit on both engines: %s',
  text => expectWholeOnBothEngines(text)
);

test('a help request keeps its recipient phrase whole', () => {
  for (const fallback of [false, true]) {
    const result = segment('我帮你妈妈', fallback);
    expect(result.segments).toEqual(['我', '帮你', '妈妈']);
    expectSourceRebuild('我帮你妈妈', result.segments);
  }
});

test('a registered personal name is kept whole on both engines', () => {
  const options = { personalTerms: ['王阿姨'], contextualNames: ['王阿姨'] };
  for (const fallback of [false, true]) {
    const result = fallback
      ? withoutIntlSegmenter(() =>
          segmentChineseCommunicationText('王阿姨今天来', options)
        )
      : segmentChineseCommunicationText('王阿姨今天来', options);
    expect(result.segments).toEqual(['王阿姨', '今天', '来']);
    expectSourceRebuild('王阿姨今天来', result.segments);
  }
});

test.each(['慢性胃炎', '慢性支气管炎', '慢性便秘'])(
  'a chronic condition never borrows the speed drawing for 慢性: %s',
  text => {
    for (const fallback of [false, true]) {
      const result = segment(text, fallback);
      expect(result.segments).toContain('慢性');
      expect(result.segments).not.toContain('慢');
      expectSourceRebuild(text, result.segments);
    }
    const state = buildReceiverLoopState(text, allBoards, { intl });
    expectSourceRebuild(text, state.reviewItems.map(item => item.token));
    const chronic = state.reviewItems.find(item => item.token === '慢性');
    expect(chronic).toBeTruthy();
    expect(String(chronic.tile?.tile?.pictogramOriginalId || '')).not.toBe(
      SPEECH_REQUEST_TILE
    );
  }
);

test('慢 and the 4676 speech request never share a drawing', () => {
  const slowItems = catalog.filter(item =>
    (item.labels || []).includes(SLOW_ALIAS)
  );
  expect(slowItems.length).toBeGreaterThan(0);

  const slowState = buildReceiverLoopState('慢', allBoards, { intl });
  const slow = slowState.reviewItems.find(item => item.token === '慢');
  expect(slow).toBeTruthy();
  const slowId = String(slow.tile?.tile?.pictogramOriginalId || '');
  expect(slowId).not.toBe(SPEECH_REQUEST_TILE);

  const requestState = buildReceiverLoopState('说慢一点', allBoards, { intl });
  expectSourceRebuild(
    '说慢一点',
    requestState.reviewItems.map(item => item.token)
  );
  const request = requestState.reviewItems.find(
    item => item.token === '说慢一点'
  );
  expect(request).toBeTruthy();
  const requestId = String(request.tile?.tile?.pictogramOriginalId || '');
  expect(requestId).not.toBe(slowId);
  // The reviewed request picture, when one is available, is the repair tile.
  if (requestId) expect(requestId).toBe(SPEECH_REQUEST_TILE);
});

test('a wrong manual picture keeps the word and falls back to text', () => {
  const text = '请说慢一点';
  const state = buildReceiverLoopState(text, allBoards, { intl });
  const target = state.reviewItems.find(item => item.token === text);
  expect(target).toBeTruthy();
  const wrong = catalog.find(item =>
    (item.labels || []).includes(SLOW_ALIAS)
  ) || {
    id: 'wrong-speed',
    displayLabel: SLOW_ALIAS,
    labels: [SLOW_ALIAS],
    tile: { id: 'wrong-speed', label: SLOW_ALIAS, image: '/speed.svg' }
  };
  const changed = replaceReceiverReviewItem(
    state.reviewItems,
    target.id,
    wrong
  );
  expectSourceRebuild(text, changed.map(item => item.token));
  expect(
    buildReceiverMeaningAssessment(text, changed).unresolvedMeaningItems
  ).toContainEqual(
    expect.objectContaining({
      token: text,
      reason: 'manual-picture-unverified'
    })
  );
  const prepared = prepareReceiverAssistedItems(changed).find(
    item => item.token === text
  );
  expect(prepared.tile.textOnly).toBe(true);
});

// Compatibility contrasts for the reviewed speed/degree boundary: an exact
// whole-word catalog card wins, while aliases, explicit excludeTokens and the
// existing grammar/name guards still decide the boundary.
test('an exact whole unit card wins over the generic split', () => {
  const library = [
    {
      id: 'custom',
      tiles: [
        {
          id: 'slow',
          label: '慢一点',
          vocalization: '慢一点',
          image: '/slow.png'
        }
      ]
    }
  ];
  const result = matchTextToCommunicationTiles('慢一点', library);
  expect(result.segmentation.segments).toEqual(['慢一点']);
  expect(result.matches[0].tile.id).toBe('slow');
});

test('a request alias is not an exact whole unit', () => {
  const library = [
    {
      id: 'custom',
      tiles: [
        {
          id: 'pi-repair-slowly',
          label: '说慢一点',
          vocalization: '说慢一点',
          image: '/request.png',
          communicationSynonyms: '慢一点'
        }
      ]
    }
  ];
  const result = matchTextToCommunicationTiles('慢一点', library);
  expect(result.segmentation.segments).toEqual(['慢', '一点']);
  expect(
    result.matches.some(m => m.tile && m.tile.id === 'pi-repair-slowly')
  ).toBe(false);
});

test('excludeTokens cannot be bypassed by keeping a same-word card whole', () => {
  const library = [
    {
      id: 'custom',
      tiles: [
        {
          id: 'excluded-slow',
          label: '慢一点',
          vocalization: '慢一点',
          image: '/slow.png',
          communicationExcludeTokens: '慢一点'
        }
      ]
    }
  ];
  const result = matchTextToCommunicationTiles('慢一点', library);
  expect(result.segmentation.segments).toEqual(['慢', '一点']);
  expect(result.matches.some(m => m.tile)).toBe(false);
});

test('a registered personal name 慢一点 still wins as a whole name', () => {
  const options = { personalTerms: ['慢一点'], contextualNames: ['慢一点'] };
  for (const fallback of [false, true]) {
    const result = fallback
      ? withoutIntlSegmenter(() =>
          segmentChineseCommunicationText('慢一点', options)
        )
      : segmentChineseCommunicationText('慢一点', options);
    expect(result.segments).toEqual(['慢一点']);
  }
});

test('a whole unit card does not undo the help or negation boundaries', () => {
  const library = [
    {
      id: 'custom',
      tiles: [
        {
          id: 'slow',
          label: '慢一点',
          vocalization: '慢一点',
          image: '/slow.png'
        }
      ]
    }
  ];
  const result = matchTextToCommunicationTiles('我帮你慢一点', library);
  expect(result.segmentation.segments).toEqual(['我', '帮', '你', '慢一点']);
  expect(result.matches.map(m => m.token)).toEqual([
    '我',
    '帮',
    '你',
    '慢一点'
  ]);
  expect(result.matches.find(m => m.token === '慢一点').tile.id).toBe('slow');
  expect(segmentChineseCommunicationText('我不喝').segments).toEqual([
    '我',
    '不',
    '喝'
  ]);
});
