const base = '/symbols/mulberry/';
const definitions = {
  今晚: ['tonight', 'tuyujia-b1-tonight.png'],
  明晚: ['tomorrow-night', 'tuyujia-b1-tomorrow-night.png'],
  两杯水: ['two-waters', 'tuyujia-b1-two-waters.png'],
  只喝两杯水: ['only-two-waters', 'tuyujia-b1-only-two-waters.png'],
  不只两杯水: ['more-than-two-waters', 'tuyujia-b1-more-than-two-waters.png'],
  只想喝杯水: ['only-a-water', 'tuyujia-b1-only-a-water.png'],
  先: ['first', 'first.svg'],
  再: ['next', 'next.svg'],
  上厕所: ['use-toilet', 'toilet_,_go_to_the.svg'],
  不是: ['not', 'no.svg']
};
const quantity = /^(喝)?(两杯水|只喝两杯水|不只两杯水|只想喝杯水)([。.!！]?)$/u;
const toilet = /^(?:(你)?(是不是|不要)?)(上厕所)(吗)?([。.!！?？]?)$/u;
const steps = /^(?:我|你|请)?先(?:吃饭|喝水)[，,\s]*再(?:吃饭|喝水)[。.!！]?$/u;

export function receiverConstructionSegments(text) {
  const trimmed = text.trim();
  const match = quantity.exec(trimmed) || toilet.exec(trimmed);
  if (match) return [text.match(/^\s*/u)[0], ...match.slice(1), text.match(/\s*$/u)[0]].filter(Boolean);
  return undefined;
}

export function receiverQualifierPicture(token, text) {
  const definition = definitions[token];
  if (!definition) return null;
  text = text.trim();
  if ((token === '先' || token === '再') && !steps.test(text)) return null;
  if (token === '上厕所' && !toilet.test(text)) return null;
  if (quantity.test(token) && !quantity.test(text)) return null;
  if (token === '不是' && !/^(?:我|你)?不是要/u.test(text)) return null;
  const [key, originalId] = definition;
  const id = 'tuyujia-receiver-' + key;
  const pictogramAttribution = {
    provider: 'mulberry',
    originalId,
    name: 'Mulberry Symbols',
    author: 'Mulberry Symbols by Steve Lee',
    authorUrl: 'https://mulberrysymbols.org',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    sourceUrl: 'https://github.com/mulberrysymbols/mulberry-symbols'
  };
  return {
    id, displayLabel: token, boardId: '', boardName: '本机沟通关系图',
    labels: [token], synonyms: [], excludeTokens: [], pictogramAttribution,
    tile: { id, label: token, vocalization: token, image: base + originalId, pictogramAttribution }
  };
}
