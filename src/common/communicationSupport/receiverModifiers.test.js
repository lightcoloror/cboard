import boardsData from '../../api/boards.json';
import messages from '../../translations/zh-CN.communication';
import { applyCommunicationAiResegmentation } from './communicationAi';
import {
  buildReceiverHistoryEntry,
  buildReceiverHistoryPlayback,
  buildReceiverLoopState,
  restoreReceiverLoopState
} from './receiverPipeline';
import { buildPersonalPictogramTileDTO } from './pictogramMetadataSuggestion';

const boards = boardsData.advanced;
const intl = { messages, formatMessage: ({ id }) => messages[id] || id };
const FIRST = 'tuyujia-builtin-sequence-first';
const NEXT = 'tuyujia-builtin-sequence-next';
const AGAIN = 'tuyujia-builtin-repeat-action';
const PROHIBITIVE = 'tuyujia-builtin-prohibitive';
const CORRECTIVE_NO = 'tuyujia-builtin-corrective-no';

const match = (text, overrides = {}) =>
  buildReceiverLoopState(text, boards, { intl, ...overrides });
const tileFor = (state, token) => state.reviewItems.find(item => item.token === token)?.tile;

test.each([
  ['先喝水，再吃药。', '先', FIRST],
  ['先喝水，再吃药。', '再', NEXT],
  ['先刷牙再睡觉。', '再', NEXT],
  ['先吃药再喝水', '再', NEXT],
  ['吃完饭再睡觉。', '再', NEXT],
  ['刷牙以后再喝水', '再', NEXT],
  ['先坐下，然后站起来', '然后', NEXT],
  ['别给我喝冷水', '别', PROHIBITIVE],
  ['我牙痛，不是头痛', '不是', CORRECTIVE_NO],
  ['请找眼镜盒，不是眼镜', '不是', CORRECTIVE_NO],
  ['不是这个，对吗？', '不是这个', 'pi-repair-not-this'],
  ['再喝一次水', '再', AGAIN],
  ['再查第二次会议', '再', null],
  ['再喝一遍', '再', AGAIN],
  ['先喝水，再喝一遍', '再', AGAIN],
  ['要不要再吃一点？', '再', null],
  ['先喝水。再吃药。', '再', null],
  ['先喝水\n再吃药。', '再', null]
])('keeps %s and maps the occurrence %s', (text, token, expectedId) => {
  const state = match(text);
  const occurrence = state.reviewItems.find(item => item.token === token);
  expect(occurrence).toBeDefined();
  expect(occurrence.tile?.id || null).toBe(expectedId);
  expect(state.reviewItems.map(item => item.token).join('')).toBe(text);
  if (expectedId) {
    expect(state.outputPreview).toContainEqual(expect.objectContaining({ id: expectedId, label: token }));
  }
});

test('keeps the copular question whole and suppresses a split corrective picture', () => {
  const text = '你是不是不舒服？';
  expect(match(text).segmentation.segments).toContain('是不是');
  const forcedSplit = match(text, { preSegmented: ['你', '是', '不是', '不舒服', '？'], preserveSegments: true });
  expect(tileFor(forcedSplit, '不是')).toBeNull();
});

test('keeps local pictures if proposed boundaries fuse the matched occurrence', () => {
  const text = '先喝水，再吃药。';
  const currentReviewItems = match(text).reviewItems;
  const merged = applyCommunicationAiResegmentation({
    currentReviewItems, response: { tokens: ['先', '喝', '水', '，', '再吃药', '。'] },
    text, boards, intl
  });
  expect(merged).toMatchObject({ applied: false, reason: 'picture-regression' });
  expect(merged.reviewItems).toBe(currentReviewItems);
  const aligned = applyCommunicationAiResegmentation({
    currentReviewItems, response: { tokens: currentReviewItems.map(item => item.token) },
    text, boards, intl
  });
  expect(aligned.applied).toBe(true);
  expect(aligned.reviewItems.map(item => item.tile)).toEqual(currentReviewItems.map(item => item.tile));
});

test('restores and plays the distinct meanings of 再 from the original occurrences', () => {
  const text = '先喝水，再吃药。再喝一遍。';
  const state = match(text);
  const entry = buildReceiverHistoryEntry(text, state.reviewItems);
  const restored = restoreReceiverLoopState({ ...entry, recordStatus: 'draft' }, boards, { intl });
  for (const items of [restored.reviewItems, buildReceiverHistoryPlayback(entry).reviewItems]) {
    expect(items.filter(item => item.token === '再').map(item => item.tile?.id)).toEqual([NEXT, AGAIN]);
  }
});

test('keeps the original characters for room identifiers and full registered names', () => {
  const knownPerson = buildPersonalPictogramTileDTO({
    id: 'personal-known', label: '赵兰芬', image: 'data:image/png;base64,AAAA',
    boardId: 'family-test', category: 'people'
  });
  const familyBoards = [{ id: 'family-test', name: '家人', tiles: [knownPerson] }, ...boards];
  const text = '去B07，不是B17。找赵兰芬，不是赵兰芳。';
  const state = buildReceiverLoopState(text, familyBoards, { intl });
  expect(state.reviewItems.map(item => item.token).join('')).toBe(text);
  expect(state.segmentation.segments).toEqual(expect.arrayContaining(['B07', 'B17', '赵兰芬']));
  expect(tileFor(state, '赵兰芬')?.id).toBe('personal-known');
  expect(state.reviewItems.filter(item => item.token === '不是').map(item => item.tile?.id))
    .toEqual([CORRECTIVE_NO, CORRECTIVE_NO]);
  const nearNameStart = Array.from(text.slice(0, text.indexOf('赵兰芳'))).length;
  const nearNameRows = state.reviewItems.filter(item =>
    item.sourceSpan.start >= nearNameStart && item.sourceSpan.end <= nearNameStart + 3);
  expect(nearNameRows.map(item => item.token).join('')).toBe('赵兰芳');
  expect(nearNameRows.every(item => !item.tile)).toBe(true);
  const preSegmented = buildReceiverLoopState(text, familyBoards, {
    intl, preserveSegments: true,
    preSegmented: ['去', 'B07', '，', '不是', 'B17', '。', '找', '赵兰芬', '，', '不是', '赵兰芳', '。']
  });
  expect(tileFor(preSegmented, '赵兰芳')).toBeNull();
});

test.each(['missing supplement', 'older supplement'])('supplies the five receiver modifiers for a saved catalogue with %s', variant => {
  const modifierIds = new Set([FIRST, NEXT, AGAIN, PROHIBITIVE, CORRECTIVE_NO]);
  const olderBoards = boards.filter(board => variant !== 'missing supplement' || board.id !== 'tuyujia-reviewed-common-v1')
    .map(board => ({ ...board, tiles: board.tiles.filter(tile => !modifierIds.has(tile.id)) }));
  const customFirst = { id: 'custom-first', label: '先', vocalization: '先', image: '/family-instruction.png' };
  const activeBoards = [{ id: 'custom-board', name: '优先词', tiles: [customFirst] }, ...olderBoards];
  const before = JSON.stringify(activeBoards);
  const build = text => buildReceiverLoopState(text, activeBoards, { intl });
  const sequence = build('先喝水，再吃药。');
  expect(tileFor(sequence, '先')).toMatchObject({ id: 'custom-first', boardId: 'custom-board' });
  expect(tileFor(sequence, '再')).toMatchObject({ id: NEXT, boardId: '' });
  expect(tileFor(build('再喝一遍。'), '再')).toMatchObject({ id: AGAIN, boardId: '' });
  expect(tileFor(build('别喝，这不是水。'), '别')).toMatchObject({ id: PROHIBITIVE, boardId: '' });
  expect(tileFor(build('别喝，这不是水。'), '不是')).toMatchObject({ id: CORRECTIVE_NO, boardId: '' });
  expect(tileFor(build('要不要再吃一点？'), '再')).toBeNull();
  expect(tileFor(buildReceiverLoopState('先喝水。', olderBoards, { intl }), '先')).toMatchObject({ id: FIRST, boardId: '' });
  expect(JSON.stringify(activeBoards)).toBe(before);
});
