import { advanced } from '../../api/boards.json';
import { getPictureDestinationOptions, resolvePictureDestination, GENERAL_PICTURE_BOARD_ID } from './pictureDestination';
import { normalizeCommunicationMissingTokens } from './storage';
import { reviewMissingTokenRecord } from './missingTokens';

const options = getPictureDestinationOptions(advanced);

test.each([
  ['奶茶', 'HJmKTw2vT-'], ['果汁', 'HJmKTw2vT-'], ['牛奶', 'HJmKTw2vT-'],
  ['面条', 'r1-FTvnvaW'], ['鸡蛋', 'r1-FTvnvaW'],
  ['发烧', 'SkmWY6DhwpW'], ['咳嗽', 'SkmWY6DhwpW'], ['膝盖', 'rJ3FTw2D6b'],
  ['奶奶', 'SkUlYTw3wT-'], ['阿姨', 'SkUlYTw3wT-'], ['打开门', 'SywlK6Phv6Z'],
  ['车站', 'S1uxKpvhPpb'], ['左边', 'SkNbtaP3vaZ'], ['明天', 'BJRtpPnP6b'],
  ['药物', 'SkmWY6DhwpW'], ['电视机', 'rypgFTD3wT-'], ['公共汽车', 'HJfWFav3vp-'],
  ['生气', 'HkYF6DnP6-'], ['牙刷', 'H1iZY6DnvT-'], ['饭盒', 'BJ2lK6v3DaZ'],
  [' 罕见合成词𪚥 ', GENERAL_PICTURE_BOARD_ID]
])('%s uses its existing category', (word, boardId) => {
  expect(resolvePictureDestination(word, options)).toBe(boardId);
});

test('a manual destination wins, including the general folder or a fixed personal board', () => {
  const personal = { id: 'personal', name: '家里的图板', isFixed: true };
  const available = getPictureDestinationOptions([...advanced, personal]);
  expect(resolvePictureDestination('果汁', available, 'personal')).toBe(personal.id);
  expect(resolvePictureDestination('果汁', available, GENERAL_PICTURE_BOARD_ID)).toBe(GENERAL_PICTURE_BOARD_ID);
  expect(resolvePictureDestination('果汁', available, 'deleted')).toBe('HJmKTw2vT-');
  expect(resolvePictureDestination('果汁', [])).toBe(GENERAL_PICTURE_BOARD_ID);
  expect(personal).toEqual({ id: 'personal', name: '家里的图板', isFixed: true });
});

test('a reviewed image keeps its manually chosen category through storage normalization', () => {
  const record = { id: 'token', normalizedToken: '果汁', status: 'new' };
  const picture = {
    id: 'juice', label: '果汁', image: 'data:image/png;base64,YQ==',
    source: { provider: 'arasaac', originalId: '1', name: 'ARASAAC', license: 'CC BY-NC-SA', sourceUrl: 'https://arasaac.org/pictograms/1' }
  };
  const reviewed = reviewMissingTokenRecord([record], record.id, {
    status: 'resolved', resolvedPictogram: picture, destinationBoardId: 'personal'
  });
  const stored = normalizeCommunicationMissingTokens(JSON.parse(JSON.stringify(reviewed)));
  expect(stored[0]).toMatchObject({ destinationBoardId: 'personal', resolvedPictogramId: picture.id });
  expect(reviewMissingTokenRecord(stored, record.id, { status: 'new' })[0]).not.toHaveProperty('destinationBoardId');
});
