import boards from '../../api/boards.json';
import zh from '../../translations/zh-CN.communication';
import {
  matchTextToCommunicationTiles,
  buildCommunicationTileCatalog
} from './symbolMatching';
import { buildReceiverLoopState } from './receiverPipeline';
import { buildDevicePrivateRuntimePictogram } from './runtimePictogram';
import { getPictogramAttribution } from './pictogramAttribution';

const intl = { messages: zh, formatMessage: ({ id }) => zh[id] || id };

// Synthetic PNG payloads keep this file self-contained. The persisted tile
// shape (inline data URI, random id, no provider/owner/attribution) mirrors the
// real UI-created tile captured in priority-tile-evidence.json, whose image
// bytes were reduced to a length and SHA256 there.
const UPLOAD_PNG = 'data:image/png;base64,c3ludGhldGljLXVzZXItdXBsb2Fk';
const SHARED_PNG = 'data:image/png;base64,c2hhcmVkLXVzZXItdXBsb2Fk';
const PRIVATE_PNG = 'data:image/png;base64,c3ludGhldGljLXByaXZhdGU=';

function boardWithTiles(tiles, id = 'personal-root') {
  return {
    id,
    name: 'Cboard Classic Home',
    nameKey: 'cboard.board.home',
    author: 'Cboard',
    isPublic: false,
    hidden: false,
    tiles
  };
}

// The UI "add card + upload PNG" flow persists exactly this shape: an inline
// image, an arbitrary tile id and no pictogram provenance fields.
function uploadedTile({ id, label, image = UPLOAD_PNG, synonyms }) {
  return {
    id,
    label,
    labelKey: '',
    vocalization: '',
    image,
    mediaType: 'image',
    video: '',
    loadBoard: '',
    sound: '',
    type: 'button',
    backgroundColor: '#fff176',
    linkedBoard: false,
    ...(synonyms ? { communicationSynonyms: synonyms } : {})
  };
}

function chosenTile(text, boardList) {
  const state = buildReceiverLoopState(text, boardList, { intl });
  const item = state.reviewItems.find(review => review.token === text);
  expect(item).toBeTruthy();
  return item.tile;
}

function matchOf(text, boardList, options = {}) {
  const result = matchTextToCommunicationTiles(text, boardList, {
    intl,
    ...options
  });
  const match = result.matches.find(item => item.token === text);
  expect(match).toBeTruthy();
  return match;
}

test('a plain UI-uploaded PNG keeps priority over the later generic 吃饭 default', () => {
  const upload = uploadedTile({ id: 'R7mQ2xLp9', label: '吃饭' });
  const withUpload = [...boards.advanced, boardWithTiles([upload])];

  // Sanity-check the evidence shape this regression depends on.
  expect(upload.pictogramProvider).toBeUndefined();
  expect(upload.pictogramOriginalId).toBeUndefined();
  expect(getPictogramAttribution(upload)).toBeNull();
  expect(buildCommunicationTileCatalog(withUpload, intl).some(
    item => item.id === upload.id && item.tile === upload
  )).toBe(true);

  const winner = chosenTile('吃饭', withUpload);
  expect(winner.id).toBe(upload.id);
  expect(winner.tile.image).toBe(upload.image);

  // The reviewed public default is untouched and still wins when nobody
  // uploaded a same-label picture.
  const defaultWinner = chosenTile('吃饭', boards.advanced);
  expect(defaultWinner.tile.pictogramOriginalId).toBe('38057');
  expect(defaultWinner.tile.image).not.toBe(upload.image);
});

test('the same same-stage rule holds for another word, not just the 吃饭 fixture', () => {
  const upload = uploadedTile({ id: 'H6nB8vCq3', label: '回家' });
  const withUpload = [...boards.advanced, boardWithTiles([upload])];

  expect(chosenTile('回家', withUpload).id).toBe(upload.id);
  expect(chosenTile('回家', withUpload).tile.image).toBe(upload.image);
  expect(
    chosenTile('回家', boards.advanced).tile.pictogramOriginalId
  ).toBe('29714');
});

test('an explicit device-private picture keeps its same-label priority', () => {
  const privatePicture = buildDevicePrivateRuntimePictogram({
    recordId: 'synthetic-private-return-home',
    label: '回家',
    image: PRIVATE_PNG
  });
  const withPrivate = [
    ...boards.advanced,
    boardWithTiles([privatePicture], 'personal-private')
  ];
  const winner = chosenTile('回家', withPrivate);

  expect(winner.id).toBe(privatePicture.id);
  expect(winner.tile.image).toBe(privatePicture.image);
});

test('an embedded public-gallery cache is not treated as a user upload', () => {
  const cachedPublic = {
    ...uploadedTile({
      id: 'C9aCh3dPb2',
      label: '回家',
      image: 'data:image/png;base64,cHVibGljLWdhbGxlcnktY2FjaGU='
    }),
    // The source already declares a public provider: it stays public even
    // though the image bytes are now inlined.
    pictogramProvider: 'arasaac',
    pictogramOriginalId: '29714'
  };
  const cachedBoards = [
    ...boards.advanced,
    boardWithTiles([cachedPublic], 'cached-public')
  ];

  // The earlier public default must remain the same-stage winner. If the
  // inline cache were mistaken for a user upload it would gain the same-stage
  // preference and displace the default.
  expect(chosenTile('回家', cachedBoards).id).not.toBe(cachedPublic.id);

  // A genuine upload placed after the cache still wins, so the preference is
  // keyed to the upload shape and not to every inline data URI.
  const upload = uploadedTile({ id: 'U8pL0aD6x', label: '回家' });
  const mixed = [
    ...boards.advanced,
    boardWithTiles([cachedPublic], 'cached-public'),
    boardWithTiles([upload], 'personal-root')
  ];
  expect(chosenTile('回家', mixed).id).toBe(upload.id);
});

test('one uploaded image reused under two labels only prioritizes its own exact label', () => {
  const mealUpload = uploadedTile({
    id: 'S4mE1aM7b',
    label: '吃饭',
    image: SHARED_PNG
  });
  const homeUpload = uploadedTile({
    id: 'S4mE1aM7c',
    label: '回家',
    image: SHARED_PNG
  });
  const shared = [
    ...boards.advanced,
    boardWithTiles([mealUpload, homeUpload])
  ];

  expect(chosenTile('回家', shared).id).toBe(homeUpload.id);
  expect(chosenTile('吃饭', shared).id).toBe(mealUpload.id);
});

test('an uploaded picture alias cannot outrank the exact public word', () => {
  const aliasUpload = uploadedTile({
    id: 'A1iAs2P9q',
    label: '吃',
    image: UPLOAD_PNG,
    synonyms: '吃饭'
  });
  const list = [...boards.advanced, boardWithTiles([aliasUpload])];
  const match = matchOf('吃饭', list);

  expect(match.matchType).toBe('exact');
  expect(match.tile.id).not.toBe(aliasUpload.id);
  expect(match.tile.tile.pictogramOriginalId).toBe('38057');
});

test('a near-synonym upload does not climb over the exact public word', () => {
  const synonymUpload = uploadedTile({
    id: 'N4yN0m1t8',
    label: '用餐',
    image: UPLOAD_PNG,
    synonyms: '吃饭'
  });
  const list = [...boards.advanced, boardWithTiles([synonymUpload])];
  const match = matchOf('吃饭', list);

  expect(match.matchType).toBe('exact');
  expect(match.tile.id).not.toBe(synonymUpload.id);
});

test('inline SVG icons and temporary blob URLs are not user uploads', () => {
  const svgIcon = uploadedTile({
    id: 'SvgIc0nTmp1',
    label: '吃饭',
    image:
      'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4='
  });
  const blobTile = uploadedTile({
    id: 'B1obTmp2Url3',
    label: '回家',
    image:
      'blob:http://127.0.0.1:18991/0b4b1a1e-0000-4000-8000-000000000000'
  });
  const list = [...boards.advanced, boardWithTiles([svgIcon, blobTile])];

  // A system/bundled SVG inline icon and a temporary object URL are not the
  // persisted bitmap upload shape, so they receive no same-stage preference.
  expect(chosenTile('吃饭', list).id).not.toBe(svgIcon.id);
  expect(chosenTile('回家', list).id).not.toBe(blobTile.id);
});

test('the protected 吃饭 alias stays unmatched and a neutral synthetic alias keeps its own stage', () => {
  // chineseLexicon treats 吃饭 as exactOnly: a picture labelled 吃 must not
  // claim the complete action through an alias. The original none/null boundary
  // is correct, and the same-word preference never changes it because it only
  // applies to exact, same-own-label matches.
  const protectedAlias = uploadedTile({
    id: 'A1iAs2P9r',
    label: '吃',
    image: UPLOAD_PNG,
    synonyms: '吃饭'
  });
  const protectedOnly = matchOf('吃饭', [boardWithTiles([protectedAlias])]);
  expect(protectedOnly.tile).toBeNull();
  expect(protectedOnly.matchType).toBe('none');

  // The same guard keeps an explicit private picture alias switched off.
  const privateAlias = {
    ...buildDevicePrivateRuntimePictogram({
      recordId: 'synthetic-private-alias',
      label: '吃',
      image: PRIVATE_PNG
    }),
    communicationSynonyms: '吃饭'
  };
  const privateOnly = matchOf('吃饭', [
    boardWithTiles([privateAlias], 'personal-private')
  ]);
  expect(privateOnly.tile).toBeNull();

  // A neutral synthetic alias (no protected action/role) still matches at its
  // normal synonym stage; inline data URI identity never promotes it to exact.
  // preSegmented keeps this assertion independent of the dictionary segmenter.
  const neutralUpload = uploadedTile({
    id: 'N3uTrA1a5S',
    label: '哔哔',
    image: UPLOAD_PNG,
    synonyms: '嘟嘟'
  });
  const neutralOnly = matchOf('嘟嘟', [boardWithTiles([neutralUpload])], {
    preSegmented: ['嘟嘟']
  });
  expect(neutralOnly.matchType).toBe('synonym');
  expect(neutralOnly.tile.id).toBe(neutralUpload.id);
});
