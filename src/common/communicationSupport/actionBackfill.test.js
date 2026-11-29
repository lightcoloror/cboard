import boards from '../../api/boards.json';
import messages from '../../translations/zh-CN.communication';
import {
  buildReceiverLoopState,
  replaceReceiverReviewItem,
  prepareReceiverAssistedItems,
  buildReceiverHistoryEntry,
  buildReceiverHistoryPlayback
} from './receiverPipeline';
import { buildReceiverMeaningAssessment } from './receiverContract';
import { buildCommunicationTileCatalog } from './symbolMatching';

const intl = { messages, formatMessage: ({ id }) => messages[id] || id };
const catalog = buildCommunicationTileCatalog(boards.advanced, intl);

test.each([
  ['她今天服药', '服药', '30117', '药片'],
  ['爸爸准备回家', '回家', '29714', '家'],
  ['妈妈给爸爸倒水', '倒水', '7298', '喝水']
])(
  'reviewed action survives playback while an object/other action cannot inherit its confirmation: %s',
  (text, token, sourceId, wrongLabel) => {
    const state = buildReceiverLoopState(text, boards.advanced, { intl });
    expect(state.reviewItems.map(item => item.token).join('')).toBe(text);
    const action = state.reviewItems.find(item => item.token === token);
    expect(action.tile.tile.pictogramOriginalId).toBe(sourceId);
    const entry = buildReceiverHistoryEntry(
      text,
      prepareReceiverAssistedItems(state.reviewItems)
    );
    const playback = buildReceiverHistoryPlayback(entry);
    expect(
      playback.items.some(
        item =>
          item.image?.endsWith(`/${sourceId}.png`) &&
          item.originalToken === token
      )
    ).toBe(true);
    const wrong = catalog.find(item => item.labels.includes(wrongLabel)) || {
      id: 'wrong-object',
      displayLabel: wrongLabel,
      labels: [wrongLabel],
      tile: { id: 'wrong-object', label: wrongLabel, image: '/object.svg' }
    };
    const changed = replaceReceiverReviewItem(
      state.reviewItems,
      action.id,
      wrong
    );
    expect(
      buildReceiverMeaningAssessment(text, changed).unresolvedMeaningItems
    ).toContainEqual(
      expect.objectContaining({ token, reason: 'manual-picture-unverified' })
    );
    expect(
      prepareReceiverAssistedItems(changed).find(item => item.token === token)
        .tile.textOnly
    ).toBe(true);
  }
);

test.each(['他暂时不吃药', '她今天不回家', '先别倒水', '谁来倒水'])(
  'adding action pictures never removes the original qualification: %s',
  text => {
    const state = buildReceiverLoopState(text, boards.advanced, { intl });
    const entry = buildReceiverHistoryEntry(
      text,
      prepareReceiverAssistedItems(state.reviewItems)
    );
    expect(state.reviewItems.map(item => item.token).join('')).toBe(text);
    expect(entry.inputText).toBe(text);
    expect(
      entry.pictogramSequence.map(item => item.originalToken).join('')
    ).toBe(text);
  }
);
