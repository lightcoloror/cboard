import boards from '../../api/boards.json';
import messages from '../../translations/zh-CN.communication';
import {
  buildReceiverLoopState,
  buildReceiverHistoryEntry,
  restoreReceiverLoopState,
  retainReceiverReviewItemAsText
} from './receiverPipeline';

const intl = { messages, formatMessage: ({ id }) => messages[id] || id };
const householdTiles = [
  {
    id: 'synthetic-household',
    tiles: [
      { id: 'synthetic-hand-soap', label: '洗手液', image: '/synthetic-hand-soap.png' },
      { id: 'synthetic-laundry-liquid', label: '洗衣液', image: '/synthetic-laundry-liquid.png' }
    ]
  }
];

// Each mutation changes one explicit slot in a synthetic utterance.
const pairs = [
  {
    id: 'AAC-01',
    base: ['我', '今晚', '', '回家', '吃饭'],
    position: 2,
    replacement: '不',
    intention: '检验否定能随接收流程保留',
    decision: '只增加不，并核对来源片段与回放内容',
    rationale: '否定丢失会改变整条表达',
    evidence: 'negationContrastRegression.test.js',
    effective_scope: '合成接收文本、图卡候选槽位和回放'
  },
  {
    id: 'AAC-02',
    base: ['我', '今晚', '', '回家', '吃饭'],
    position: 1,
    replacement: '明晚',
    intention: '检验时间变更能随接收流程保留',
    decision: '只替换时间，其他表达槽位固定',
    rationale: '误用原时间会让对方理解成另一项安排',
    evidence: 'timeActionContext.test.js',
    effective_scope: '合成接收文本、图卡候选槽位和回放'
  },
  {
    id: 'AAC-03',
    base: ['我', '要', '洗手液'],
    position: 2,
    replacement: '洗衣液',
    matching: {
      洗手液: 'synthetic-hand-soap',
      洗衣液: 'synthetic-laundry-liquid'
    },
    intention: '检验相近用品的区别',
    decision: '只替换对象，缺图时保留完整用品原词',
    rationale: '近似字形可能召回不同用品',
    evidence: 'conceptBoundaries.test.js',
    effective_scope: '合成接收文本、用品槽位和回放'
  },
  {
    id: 'AAC-04',
    base: ['我', '今晚', '', '回家', '吃饭'],
    position: 0,
    replacement: '你',
    intention: '检验主体变更能随接收流程保留',
    decision: '只替换人称，动作和时点固定',
    rationale: '主体替换改变执行人',
    evidence: 'negationContrastRegression.test.js',
    effective_scope: '合成接收文本、主体槽位和回放'
  }
];

for (const pair of pairs) {
  describe(pair.id, () => {
    const variation = pair.base.map((word, index) =>
      index === pair.position ? pair.replacement : word
    );

    test.each([
      ['base', pair.base],
      ['contrast', variation]
    ])('keeps source slots and restored playback on the %s side', (_, slots) => {
      expect(variation.filter((value, idx) => value !== pair.base[idx])).toHaveLength(1);
      const text = slots.join('');
      const expected = slots.filter(Boolean);
      const state = buildReceiverLoopState(
        text,
        pair.matching ? householdTiles : boards.advanced,
        { intl }
      );
      expect(state.reviewItems.map(item => item.token)).toEqual(expected);
      expect(state.reviewItems.map(({ sourceSpan }) =>
        Array.from(text).slice(sourceSpan.start, sourceSpan.end).join('')
      )).toEqual(expected);
      if (pair.matching) {
        const object = slots[pair.position];
        expect(state.reviewItems.find(item => item.token === object)?.tile?.id)
          .toBe(pair.matching[object]);
      }

      const reviewed = state.reviewItems.reduce(
        (items, item) => item.tile ? items : retainReceiverReviewItemAsText(items, item.id),
        state.reviewItems
      );
      const record = JSON.parse(JSON.stringify(buildReceiverHistoryEntry(text, reviewed)));
      const restored = restoreReceiverLoopState(record, [], { intl });
      expect(restored.outputPreview.map(item => item.vocalization).join('')).toBe(text);
    });
  });
}
