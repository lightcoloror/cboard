import {
  CANTONESE_LOCAL_REPLACEMENTS,
  CANTONESE_PRE_SIMPLIFY_REPLACEMENTS,
  matchContextualCantoneseReplacement,
  simplifyTraditionalChineseText
} from './dialectNormalization';

export const drinkChoice = /^(?:你)?(?:想|要)?[喝饮飲]([水茶])(?:还是|還是|定[係系]?)(?:[喝饮飲])?([水茶])[？?]?$/u;
const toiletQuestion = /^(?:你)?(?:(?:去|上)厕所吗|(?:是不是|係唔係|系唔系)(?:去|上)厕所)[？?]?$/u;
export const handQuestion = /^(左|右)手(不?)[痛疼](?:还是|還是)(左|右)手(不?)[痛疼][？?]?$/u;

export function receiverQuestionKind(value) {
  const text = String(value || '').trim();
  const simplified = simplifyTraditionalChineseText(text);
  const drinks = drinkChoice.exec(text);
  if (drinks && drinks[1] !== drinks[2]) return 'drink';
  if (toiletQuestion.test(simplified)) return 'toilet';
  const hands = handQuestion.exec(simplified);
  if (hands && hands[1] !== hands[3]) return 'hands';
  if (/(?:水|茶).*(?:还是|還是|定[係系]?).*(?:水|茶)/u.test(text)) return 'check';
  return null;
}

const withdrawal = /^((?:(?:热水|熱水|冷水|凍水|冻水)[，,])*)(热水|熱水|冷水|凍水|冻水)[，,](?:唔[係系]|不是)[，,]要(热水|熱水|冷水|凍水|冻水)[。.!！]?$/u;
const waterTemperature = word => /[热熱]/u.test(word) ? 'hot' : 'cold';
const aliases = new Map([
  ['係唔係', '是不是'], ['系唔系', '是不是'], ['唔係', '不是'], ['唔系', '不是'],
  ['唔要', '不要'], ['唔想', '不想'], ['唔舒服', '不舒服'], ['唔好意思', '不好意思'],
  ['去厕所', '上厕所'], ['去廁所', '上厕所'], ['凍水', '冷水'], ['冻水', '冷水']
]);

export function receiverWithdrawal(value) {
  const text = String(value || '').trim();
  const match = withdrawal.exec(text);
  return match && waterTemperature(match[2]) !== waterTemperature(match[3])
    ? { preceding: Array.from(match[1]).length, previous: match[2], next: match[3], prefix: text.lastIndexOf('要') }
    : null;
}

export function isClausePause(prefix) {
  return /(?:^|[，,、\r\n])\s*(?:别|不要|停|等等|唔好)$|[，,、\r\n]\s*(?:不|不对|唔[係系])$/u.test(prefix.trim());
}

export function isChoiceLink(text) {
  return /还是|還是|或者|定[係系]/u.test(text) ||
    ['drink', 'check'].includes(receiverQuestionKind(text)) ||
    /(?:水|茶|奶|汁|汤|饭|包|面|果|粥|蛋|肉|鱼|菜|馒头)定(?:吃|喝|饮|水|茶|奶|汁|汤|饭|包|面|果|粥|蛋|肉|鱼|菜|馒头)/u.test(text);
}

export function receiverStructuralToken(text, token, start) {
  const correction = receiverWithdrawal(text);
  const leading = Array.from(String(text || '').match(/^\s*/u)[0]).length;
  if (correction && (/^(?:唔[係系]|不是)$/u.test(token) ||
      token === '要' && start === leading + correction.prefix)) return true;
  switch (receiverQuestionKind(text)) {
    case 'toilet': return /^(吗|嗎|是不是|係唔係|系唔系)$/u.test(token);
    case 'drink':
    case 'hands': return /^(还是|還是|定[係系]?)$/u.test(token);
    default: return false;
  }
}

const CANTONESE_SOURCE_ENTRIES = (() => {
  const map = new Map();
  CANTONESE_LOCAL_REPLACEMENTS.forEach(([src, dst]) => {
    // Skip Mandarin-only helper rewrites and preserve contextual 饮水/饮茶 handling below (e.g. keep 饮水机 intact).
    if (
      src === '饮水' ||
      src === '饮茶' ||
      src === '洗澡同睡觉' ||
      src === '吃药同喝水' ||
      src === dst
    ) {
      return;
    }
    map.set(src, dst);
  });
  CANTONESE_PRE_SIMPLIFY_REPLACEMENTS.forEach(([src, dst]) => {
    if (src === '飲水' || src === '飲茶') return;
    map.set(src, dst);
  });
  return Array.from(map.entries()).sort((a, b) => b[0].length - a[0].length);
})();

// Each replacement maps to its original Unicode positions. An expanded word
// can only be matched as a whole, so no row can claim a partial source span.
export function projectReceiverSource(value, names = []) {
  const text = String(value || '');
  const points = Array.from(text);
  const terms = [...names].sort((a, b) => b.length - a.length);
  const isDrinkQuestion = receiverQuestionKind(text) === 'drink';
  const bounds = [0];
  let matchedText = '';
  for (let i = 0; i < points.length;) {
    const tail = points.slice(i).join('');
    const name = terms.find(term => tail.startsWith(term));
    const drinkVerb =
      !name &&
      /^[饮飲][水茶](?=$|[\s\p{P}吗嗎吧呢啊好前后前後定还還啦咗了嘅咧喎呀啫先再和同食吃返冲沖瞓睡睇去上落坐行攞拎搵俾畀就而依唔冇咪佢我你])/u.exec(
        tail
      )?.[0];
    const cantoneseMatch = !name && !drinkVerb
      ? CANTONESE_SOURCE_ENTRIES.find(([src]) => tail.startsWith(src)) ||
        matchContextualCantoneseReplacement(tail, {
          includeTraditional: true,
          skipSources: ['饮水', '飲水'],
          prevChar: i > 0 ? points[i - 1] : ''
        })
      : null;
    const standaloneMie = !name && !drinkVerb && !cantoneseMatch &&
      points[i] === '咩' && points[i - 1] !== '咩' && points[i + 1] !== '咩';
    const word = name ||
      (drinkVerb ? points[i] : null) ||
      (cantoneseMatch ? cantoneseMatch[0] : null) ||
      (isDrinkQuestion && /^定[係系]?/u.exec(tail)?.[0]) ||
      points[i];
    let normalized = word;
    if (!name) {
      if (isDrinkQuestion && /^定[係系]?$/u.test(word)) normalized = '还是';
      else if (drinkVerb) normalized = '喝';
      else if (cantoneseMatch) normalized = cantoneseMatch[1];
      else if (standaloneMie) normalized = '什么';
      else normalized = aliases.get(word) || simplifyTraditionalChineseText(word);
    }
    const size = Array.from(word).length;
    const outputSize = Array.from(normalized).length;
    for (let offset = 1; offset <= outputSize; offset += 1) {
      bounds.push(offset === outputSize ? i + size : size === outputSize ? i + offset : null);
    }
    matchedText += normalized;
    i += size;
  }
  return { text, points, matchedText, bounds };
}
