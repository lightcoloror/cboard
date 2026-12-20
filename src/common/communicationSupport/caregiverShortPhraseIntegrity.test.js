import boards from '../../api/boards.json';
import messages from '../../translations/zh-CN.communication';
import { transferTemplate } from './pictureReviewPolicy';
import {
  buildReceiverHistoryEntry,
  buildReceiverLoopState,
  buildReceiverMeaningAssessment,
  prepareReceiverAssistedItems
} from './receiverPipeline';

const intl = { messages, formatMessage: ({ id }) => messages[id] || id };
const water = 'SystfA56X5KZ';
const towel = 'rJdVBR56mqYZ';
const give = 'SkZ2m0qTmqY-';
const take = 'SkDh7RcaQcYZ';
const help = 'reviewed-common-4570';
const me = 'pi-core-i';
const you = 'pi-core-you';
const mother = 'SyGs70qpX5FZ';
const lightOn = 'tuyujia-builtin-light-on';
const lightOff = 'tuyujia-builtin-light-off';
const now = 'SyWmXR5pX5F-';
const eat = 'tuyujia-builtin-eat';
const drink = 'ryctMA9amqtZ';
const tomorrow = 'SJVQQRca7qKZ';
const go = 'SJH2QR9aQqFZ';

const cases = {
  role: {
    positive: [
      ['你给我水', '你/给/我/水', [you, give, me, water], [], { outgoing: false }],
      ['我给你水', '我/给/你/水', [me, give, you, water], [], { outgoing: true }],
      ['妈妈帮我拿毛巾', '妈妈/帮/我/拿/毛巾', [mother, help, me, take, towel], [], null],
      ['我帮妈妈拿毛巾', '我/帮/妈妈/拿/毛巾', [me, help, mother, take, towel], [], null]
    ],
    negative: [
      ['给水', '给/水', [give, water], [['给', 'transfer-participants-unclear']], null],
      ['你给水', '你/给/水', [you, give, water], [['给', 'transfer-participants-unclear']], null],
      ['给我水', '给/我/水', [give, me, water], [['给', 'transfer-participants-unclear']], null],
      ['我给妈妈', '我/给/妈妈', [me, give, mother], [['给', 'transfer-object-unclear']], null],
      ['他给我水', '他/给/我/水', ['pi-core-they', give, me, water], [], null]
    ]
  },
  action: {
    positive: [
      ['拿毛巾', '拿/毛巾', [take, towel]],
      ['开灯', '开灯', [lightOn]],
      ['关灯', '关灯', [lightOff]],
      ['吃药', '吃药', ['reviewed-action-30117']]
    ],
    negative: [
      ['毛巾', '毛巾', [towel]],
      ['帮我毛巾', '帮/我/毛巾', [help, me, towel], [['帮', 'help-action-unclear']]],
      ['想水', '想/水', ['pi-home-want', water], [['想', 'intent-action-unclear']]],
      ['要水', '要/水', ['pi-home-want', water]],
      ['放下毛巾', '放下/毛巾', [null, towel], [['放下', 'missing-picture']]],
      ['加水', '加水', [null], [['加水', 'missing-picture']]]
    ]
  },
  negation: {
    positive: [
      ['不要加水', '不要/加水', ['pi-home-dont-want', null], [['加水', 'missing-picture']]],
      ['别开灯', '别/开灯', [null, lightOn], [['别', 'missing-picture']]],
      ['不是现在吃', '不是/现在/吃', [null, now, eat], [['不是', 'missing-picture']]],
      ['今晚不回家吃饭', '今晚/不/回家/吃饭', ['tuyujia-receiver-tonight', 'SkBQMRqpX5t-', 'reviewed-action-29714', 'reviewed-common-38057']]
    ],
    negative: [
      ['现在吃', '现在/吃', [now, eat]],
      ['不要现在吃', '不要/现在/吃', ['pi-home-dont-want', now, eat]],
      ['别，你给我水', '别/，/你/给/我/水', [null, 'text-separator-1', you, give, me, water], [['别', 'missing-picture']], null]
    ]
  },
  time: {
    positive: [
      ['现在喝水', '现在/喝/水', [now, drink, water]],
      ['等一下吃药', '等一下/吃药', ['pi-repair-wait', 'reviewed-action-30117']],
      ['明天上午去医院', '明天/上午/去/医院', [tomorrow, 'HJHXm0cT79FW', go, null], [['医院', 'missing-picture']]],
      ['明天下午去医院', '明天/下午/去/医院', [tomorrow, 'BJU770cTm5t-', go, null], [['医院', 'missing-picture']]]
    ],
    negative: [
      ['晚点喝水', '晚点/喝/水', [null, drink, water], [['晚点', 'missing-picture']]],
      ['明天上午', '明天/上午', [tomorrow, 'HJHXm0cT79FW']],
      ['喝水', '喝/水', [drink, water]]
    ]
  }
};

function checkPhrase(text, segmentation, ids, gaps = [], cue) {
  const state = buildReceiverLoopState(text, boards.advanced, { intl });
  expect(state.inputText).toBe(text);
  expect(state.reviewItems.map(item => item.token)).toEqual(segmentation.split('/'));
  expect(state.reviewItems.map(item => item.tile?.id || null)).toEqual(ids);
  for (const { token, sourceSpan } of state.reviewItems) {
    expect(Array.from(text).slice(sourceSpan.start, sourceSpan.end).join('')).toBe(token);
  }
  const meaning = buildReceiverMeaningAssessment(text, state.reviewItems);
  expect(meaning.requiresAssistance).toBe(gaps.length > 0);
  expect(meaning.unresolvedMeaningItems.map(gap => [gap.token, gap.reason])).toEqual(gaps);
  const assisted = prepareReceiverAssistedItems(state.reviewItems);
  const history = buildReceiverHistoryEntry(text, assisted);
  expect(history.pictogramSequence.map(item => item.originalToken).join('')).toBe(text);
  expect(history.output.map(item => item.vocalization).join('')).toBe(text);
  if (cue === null) expect(transferTemplate(text)).toBeNull();
  if (cue) expect(transferTemplate(text)).toEqual({ ...cue, negative: false, label: text });
}

function checkBothTokenizers(phrase) {
  checkPhrase(...phrase);
  const descriptor = Object.getOwnPropertyDescriptor(Intl, 'Segmenter');
  try {
    Object.defineProperty(Intl, 'Segmenter', { configurable: true, value: undefined });
    checkPhrase(...phrase);
  } finally {
    Object.defineProperty(Intl, 'Segmenter', descriptor);
  }
}

for (const [dimension, groups] of Object.entries(cases)) {
  describe(dimension, () => {
    for (const [kind, phrases] of Object.entries(groups)) {
      test.each(phrases)(`${kind} %s`, (...phrase) => checkBothTokenizers(phrase));
    }
  });
}

test('explicit transfer cue preserves quantity and punctuation in the original label', () => {
  const text = '我给你一杯水！';
  expect(transferTemplate(text)).toEqual({ negative: false, outgoing: true, label: text });
});

describe('holdout', () => {
  test.each([
    ['妈妈给水', '妈妈/给/水', [mother, give, water], [['给', 'transfer-participants-unclear']]],
    ['别加水', '别/加水', [null, null], [['别', 'missing-picture'], ['加水', 'missing-picture']]],
    ['晚点开灯', '晚点/开灯', [null, lightOn], [['晚点', 'missing-picture']]]
  ])('%s', (...phrase) => checkBothTokenizers(phrase));
});
