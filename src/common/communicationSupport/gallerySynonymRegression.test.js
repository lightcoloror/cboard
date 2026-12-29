import { CHINESE_COMMUNICATION_LEXICON } from './chineseLexicon';
import { DEFAULT_BOARDS } from '../../helpers';
import zh from '../../translations/zh-CN.communication';
import { searchExpressionPictograms } from './expressionPictogramSearch';
import {
  createDevicePrivatePictogramAttribution,
  getPictogramAttribution
} from './pictogramAttribution';
import { matchTextToCommunicationTiles } from './symbolMatching';
import { buildExpressionLoopState, buildExpressionHistoryEntry,
  buildExpressionLoopStateFromSavedPhrase, selectExpressionCandidate } from './expressionPipeline';

const defaults = [...DEFAULT_BOARDS.advanced, ...DEFAULT_BOARDS.picSeePal];
const intl = { messages: zh, formatMessage: ({ id }) => zh[id] || id };
const want = {
  id: 'pi-home-want',
  image: '/symbols/tuyujia/want.svg'
};

test.each(['想', '想要', '需要', '要'])('uses the core request picture for %s', term => {
  const boardTile = defaults[0].tiles.find(tile => tile.id === want.id);
  const matches = matchTextToCommunicationTiles(`我${term}喝水`, defaults, { intl }).matches;
  expect(boardTile).toMatchObject(want);
  expect(matches.find(match => match.token === term).tile.tile).toMatchObject(want);
  const { matches: suggestions } = searchExpressionPictograms(defaults, term, { intl });
  expect(suggestions[0].tile).toMatchObject(want);
  expect(suggestions.filter(item => item.tile.image === want.image).map(item => item.tile.id)).toEqual([want.id]);
  expect(getPictogramAttribution(boardTile)).toMatchObject({
    provider: 'tuyujia', originalId: 'want', license: expect.any(String)
  });
});

test('keeps a need card without the core suggestion and after a personal edit', () => {
  const board = defaults.find(item =>
    item.tiles.some(tile => tile.labelKey === 'cboard.symbol.iNeed')
  );
  const stock = board.tiles.find(tile => tile.labelKey === 'cboard.symbol.iNeed');
  const search = boards =>
    searchExpressionPictograms(boards, '需要', { intl }).matches.map(item => item.tile);
  expect(search([board])).toContainEqual(stock);

  const edited = { ...stock, backgroundColor: '#134267' };
  const choices = search([defaults[0], { ...board, tiles: [edited] }]);
  expect(choices).toContainEqual(expect.objectContaining(want));
  expect(choices).toContainEqual(edited);
});

test.each(['想妈妈', '不要水', '帮帮我'])('keeps %s outside the affirmative request sense', text => {
  const { matches } = matchTextToCommunicationTiles(text, defaults, { intl });
  expect(matches.map(match => match.token).join('')).toBe(text);
  expect(matches.some(match => match.tile?.id === want.id)).toBe(false);
});

const privateCard = (id, label, category) => ({
  id, label, vocalization: label, image: `local-private://synthetic/${id}`,
  ...(category === 'people' ? { personId: `synthetic-${id}` } : {}),
  communicationCategory: category,
  pictogramAttribution: createDevicePrivatePictogramAttribution({
    boardId: 'synthetic-board', tileId: id, author: '合成授权夹具'
  })
});

test.each([
  ['同名小林', 'people'],
  ['杯子', 'objects']
])('preserves each explicit %s selection and source through save and restore', (label, category) => {
  const a = privateCard('a', label, category);
  const b = privateCard('b', label, category);
  const boards = [{ id: 'synthetic-board', tiles: [a, b] }, ...defaults];
  const choices = searchExpressionPictograms(boards, label, { intl }).matches;
  for (const card of [a, b]) {
    expect(choices.find(match => match.tile.id === card.id).tile).toEqual(card);
  }
  if (category === 'people') {
    const [match] = matchTextToCommunicationTiles(label, boards, { intl }).matches;
    expect(match.tile).toBeNull();
    expect(match.personCandidates.map(item => item.id)).toEqual(['a', 'b']);
  }
  const selected = selectExpressionCandidate(buildExpressionLoopState([a, b, a]), 0);
  const entry = JSON.parse(JSON.stringify(buildExpressionHistoryEntry(selected)));
  const restored = buildExpressionLoopStateFromSavedPhrase(entry);
  expect(restored.outputSnapshot.map(tile => [tile.id, tile.image, getPictogramAttribution(tile)])).toEqual(
    [a, b, a].map(tile => [tile.id, tile.image, tile.pictogramAttribution])
  );
});

test('the existing dictionary groups the affirmative aliases under the request sense', () => {
  const wantEntry = CHINESE_COMMUNICATION_LEXICON.find(entry => entry.zh === '要');
  expect(wantEntry.synonyms).toEqual(expect.arrayContaining(['想', '想要', '需要']));
});
