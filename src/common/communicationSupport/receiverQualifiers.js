const base = '/symbols/mulberry/';
const definitions = [
  ['tomorrow-night', '明晚', 'tuyujia-tomorrow-night.png', 'time'],
  ['first-action', '先', 'first.svg', 'time'],
  ['next-action', '再', 'next.svg', 'time'],
  ['only-this-water', '只', 'tuyujia-water-no-extra.png', 'quantity']
];

export const receiverQualifierTiles = definitions.map(([key, label, file, category]) => ({
  id: 'tuyujia-receiver-' + key,
  label, vocalization: label, image: base + file, communicationCategory: category,
  pictogramAttribution: {
    provider: file.startsWith('tuyujia-') ? 'tuyujia-curated' : 'mulberry',
    originalId: file, name: 'Mulberry Symbols / 图语家',
    author: 'Mulberry Symbols by Steve Lee', authorUrl: 'https://mulberrysymbols.org',
    license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    sourceUrl: 'https://github.com/mulberrysymbols/mulberry-symbols/blob/master/docs/README.md#licence'
  }
}));

// An isolated 再 may mean repetition. Only attach an ordinal in a complete
// two-step instruction containing two supported actions and both markers.
const action = '(?:喝水|饮水|飲水|喝茶|饮茶|飲茶|吃饭|吃飯|食飯|休息|洗手|刷牙|回家|上厕所|去廁所)';
const steps = new RegExp('^(?:请|請)?(?:你|我|我们|我們)?\\s*先\\s*' + action +
  '[，,、\\s]*再\\s*' + action + '[。.!！\\s]*$', 'u');
const limitedWater = /^(?:我)?只(?:想|要)?[喝饮飲][一两兩二三123]杯水[。.!！\s]*$/u;

export function receiverQualifierLabel(token, inputText) {
  if (token === '明晚' || token === '明夜') return '明晚';
  const text = String(inputText || '').trim();
  if ((token === '先' || token === '再') && steps.test(text)) return token;
  if (token === '只' && limitedWater.test(text)) return token;
  return '';
}

export function qualifierPictureAgrees(item, text, aligned) {
  const card = receiverQualifierTiles.find(tile => tile.id === item.tile?.id);
  return !card || (aligned && item.tile?.tile?.image === card.image &&
    card.label === receiverQualifierLabel(item.token, text));
}
