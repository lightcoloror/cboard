import {
  CHINESE_COMMUNICATION_LEXICON,
  getChineseCommunicationSegmentationTerms
} from './chineseLexicon';
import {
  getReviewedSourceSegments,
  getReviewedArasaacSegmentationTerms
} from './reviewedArasaac';

const SPLIT_COMPOUNDS = {
  // Negation and intention stay ordered, like 不 / 想 / 吃药 versus
  // 想 / 不 / 吃药. Prohibitive 不要 and copular 不是 remain lexical units.
  不想: ['不', '想'],
  不喝: ['不', '喝'],
  不吃: ['不', '吃'],
  不去: ['不', '去'],
  只喝: ['只', '喝'],
  请帮: ['请', '帮'],
  请带: ['请', '带'],
  别加: ['别', '加'],
  我去: ['我', '去'],
  我想: ['我', '想'],
  我要: ['我', '要'],
  我喜欢: ['我', '喜欢'],
  我吃: ['我', '吃'],
  我喝: ['我', '喝'],
  我看: ['我', '看'],
  他去: ['他', '去'],
  他想: ['他', '想'],
  他要: ['他', '要'],
  她去: ['她', '去'],
  她想: ['她', '想'],
  她要: ['她', '要'],
  你去: ['你', '去'],
  你想: ['你', '想'],
  你要: ['你', '要'],
  想吃: ['想', '吃'],
  想喝: ['想', '喝'],
  想去: ['想', '去'],
  想看: ['想', '看'],
  想玩: ['想', '玩'],
  要吃: ['要', '吃'],
  要喝: ['要', '喝'],
  要去: ['要', '去'],
  要看: ['要', '看'],
  要玩: ['要', '玩'],
  冷不冷: ['冷', '不', '冷'],
  热不热: ['热', '不', '热'],
  家里人: ['家里人'],
  痛不痛: ['痛', '不', '痛'],
  不痛: ['不', '痛'],
  饮水: ['饮', '水'],
  喝茶: ['喝', '茶']
};

const OTHER_DRINK_WORDS =
  '茶|汤|湯|牛奶|奶|咖啡|果汁|橙汁|苹果汁|葡萄汁|菠萝汁|饮料|飲料|豆浆|豆漿|粥|可乐|可樂|热水|熱水|冷水|凉水|涼水|冰水|温水|溫水|温开水|溫開水|白开水|开水|開水|这个|這個|那个|那個|哪个|哪個|哪种|哪種|什么|什麼|啥|别的|別的|其他|其它|点别的|點別的';

const DRINK_CONTRAST_OTHER_DRINK_PATTERN = new RegExp(
  '(?:喝|饮|飲)(?:[一两兩三半]?[杯碗口份瓶罐盒]|一点|一點|点|點|些|个|個)?(?:' +
    OTHER_DRINK_WORDS +
    ')',
  'u'
);

const DRINK_CHOICE_CONNECTOR = '(?:还是|還是|或者|定[係系]?)';

const DRINK_CHOICE_ALTERNATIVE_PATTERN = new RegExp(
  '(?:喝水\\s*' +
    DRINK_CHOICE_CONNECTOR +
    '\\s*(?:[喝饮飲]\\s*)?(?:一点|一點|点|點)?(?:' +
    OTHER_DRINK_WORDS +
    ')|(?:' +
    OTHER_DRINK_WORDS +
    ')\\s*' +
    DRINK_CHOICE_CONNECTOR +
    '\\s*喝水)',
  'u'
);

const DRINK_NEGATION_CONTRAST_PATTERN = new RegExp(
  '(?:(?:不要|不是|别|別|不)\\s*喝水[，,、\\s]*(?:要|是|改|选|選)?\\s*(?:喝|饮|飲)?\\s*(?:' +
    OTHER_DRINK_WORDS +
    ')|(?:不要|不是|别|別|不)\\s*(?:[喝饮飲]\\s*)?(?:' +
    OTHER_DRINK_WORDS +
    ')[，,、\\s]*(?:要|是|改|选|選)?\\s*喝水)',
  'u'
);

/**
 * Split "喝水" into 喝 / 水 only when comparing or choosing among drinks.
 */
export function shouldSplitDrinkWaterInContext(text) {
  const value = String(text || '');
  if (!value.includes('喝水')) return false;
  return (
    DRINK_CONTRAST_OTHER_DRINK_PATTERN.test(value) ||
    DRINK_CHOICE_ALTERNATIVE_PATTERN.test(value) ||
    DRINK_NEGATION_CONTRAST_PATTERN.test(value)
  );
}

const MERGE_PAIRS = {
  '睡+觉': '睡觉',
  '起+床': '起床',
  '回+家': '回家',
  '吃+饭': '吃饭',
  '需+要': '需要',
  '休+息': '休息',
  '开+心': '开心',
  '伤+心': '伤心',
  '难+过': '难过',
  '害+怕': '害怕',
  '生+病': '生病',
  '洗+手': '洗手',
  '刷+牙': '刷牙',
  '不+要': '不要',
  '上+厕+所': '上厕所'
};

const BOUNDARY_CHARS = new Set([
  '，',
  '。',
  '？',
  '！',
  '、',
  ' ',
  '　',
  '的',
  '了',
  '吗',
  '呢',
  '啊',
  '吧'
]);

const SEGMENTATION_TERMS = Array.from(
  new Set(
    getChineseCommunicationSegmentationTerms().concat(
      getReviewedArasaacSegmentationTerms(),
      ['今早', '明早', '昨早', '昨晚', '明晚', '今夜', '明夜'],
      Object.keys(SPLIT_COMPOUNDS)
    )
  )
).sort((left, right) => {
  if (left.length !== right.length) {
    return right.length - left.length;
  }
  return left.localeCompare(right, 'zh-CN');
});

function createIntlSegmenter() {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') {
    return null;
  }

  try {
    return new Intl.Segmenter('zh-CN', { granularity: 'word' });
  } catch (error) {
    return null;
  }
}

const QUESTION_TERMS = ['是不是', '要不要', '可不可以', '好不好', '冷不冷'];

const PERSON_REFERENT_TERMS = CHINESE_COMMUNICATION_LEXICON.filter(
  entry => entry.category === 'people'
).flatMap(entry => [entry.zh, ...entry.synonyms]);

function normalizePersonalTerms(terms, minLength = 2, literal = false) {
  return Array.from(
    new Set(
      (terms || []).filter(
        term =>
          typeof term === 'string' &&
          term.trim().length > 0 &&
          term.length >= minLength &&
          term.length <= 64 &&
          (literal || /^[\p{L}\p{M}]+(?:[ ·•'’-][\p{L}\p{M}]+)*$/u.test(term))
      )
    )
  ).sort((left, right) => right.length - left.length);
}

const NAME_LEFT_EDGE = /[\p{L}\p{M}\p{N}·•'’\-]$/u;
const NAME_RIGHT_EDGE = /^[\p{L}\p{M}\p{N}·•'’\-]/u;
const BEFORE_PERSON = /(?:找|叫|联系|通知|等|让|谢谢|问|带|跟|和|给|对|向|要|请|的|着|是|别|连)(?:一下)?$/u;
const AFTER_PERSON = /^(?:今天|明天|昨天|早上|晚上|现在|刚才|马上|已经|正在|可以|刚|又|也|还|就|说|叫|陪|来|去|在|给|把|被|和|跟|与|不|没|要|想|会|能|请|找|等|到|回|住|让|帮|比|看|玩|喝|吃|问|递|拿|开|关|放|送|带|买|做|坐|站|走|睡|洗|刷|穿|脱|倒|热|凉|换|打|接|听|写|读|用|有|是|的|了|呢|吗|吧|啊)/u;

function hasLeftPersonBoundary(before) {
  return (
    !NAME_LEFT_EDGE.test(before) ||
    BEFORE_PERSON.test(before) ||
    SEGMENTATION_TERMS.some(term => term.length > 1 && before.endsWith(term))
  );
}

function hasRightPersonBoundary(after, registeredNames = []) {
  return (
    !after ||
    BOUNDARY_CHARS.has(after[0]) ||
    !NAME_RIGHT_EDGE.test(after) ||
    AFTER_PERSON.test(after) ||
    registeredNames.some(name => after.startsWith(name)) ||
    SEGMENTATION_TERMS.some(term => term.length > 1 && after.startsWith(term))
  );
}

function expandUnverifiedPersonSpan(
  source,
  start,
  end,
  minStart,
  registeredNames = []
) {
  if (start > minStart && !hasLeftPersonBoundary(source.slice(0, start))) {
    for (const character of Array.from(
      source.slice(minStart, start)
    ).reverse()) {
      if (!NAME_LEFT_EDGE.test(character)) break;
      start -= character.length;
      if (hasLeftPersonBoundary(source.slice(0, start))) break;
    }
  }
  if (!hasRightPersonBoundary(source.slice(end), registeredNames)) {
    for (const character of source.slice(end)) {
      if (!NAME_RIGHT_EDGE.test(character)) break;
      end += character.length;
      if (hasRightPersonBoundary(source.slice(end), registeredNames)) break;
    }
  }
  return { start, end };
}

// Existing personal-library names are authoritative within this call only.
// The narrow nickname fallback preserves text, not an inferred identity/photo.
// Do not turn 小苹果/小杯子/老人/阿司匹林 into names or add guessed names globally.
export function findCommunicationPersonSpans(
  text,
  personalTerms = [],
  { contextualNames = personalTerms } = {}
) {
  const source = String(text || '');
  const registered = new Set(normalizePersonalTerms(contextualNames, 1, true));
  const names = Array.from(
    new Set(
      normalizePersonalTerms(personalTerms).concat(Array.from(registered))
    )
  ).sort((left, right) => right.length - left.length);
  const spans = [];
  for (let index = 0; index < source.length; index += 1) {
    const named = names.find(name => source.startsWith(name, index));
    if (named && registered.has(named)) {
      const namedEnd = index + named.length;
      const { start, end } = expandUnverifiedPersonSpan(
        source,
        index,
        namedEnd,
        spans[spans.length - 1] ? spans[spans.length - 1].end : 0,
        names
      );
      if (start !== index || end !== namedEnd) {
        spans.push({
          text: source.slice(start, end),
          start,
          end,
          personal: false,
          privatePrefix: true
        });
        index = end - 1;
        continue;
      }
    }
    let token = named;
    if (!token) {
      const nickname = /^[小阿老][\u3400-\u9fff]/.exec(source.slice(index));
      if (!nickname) continue;
      // Ordinary age/relationship nouns need no guessed identity. Explicit
      // names from the current personal library were already handled above.
      if (
        /^(?:老人|老公|老婆|老伴|老友|阿姨|小孩|小儿|小朋友)/.test(
          source.slice(index)
        )
      )
        continue;
      const before = source.slice(0, index),
        after = source.slice(index + 2);
      const personSlot = /(?:找|叫|联系|通知|等|让|谢谢)(?:一下)?$/.test(
        before
      );
      // Negation/modality belongs to the action, not to a nickname fragment.
      // Keep the known-word exclusion below (小苹果、老人、阿司匹林).
      const followingPersonAction = /^(?:(?:还|也|都)?(?:不|没|没有|不会|不想|不愿))?(?:来|去|想|要|说|在|给|帮|陪|喝|吃|看|玩)/.test(
        after
      );
      const endOfName =
        !after ||
        /^[\s，。！？、；：,.!?;:的]/.test(after) ||
        followingPersonAction;
      const knownWord = SEGMENTATION_TERMS.some(
        term =>
          (term.length > 1 && source.startsWith(term, index)) ||
          source.startsWith(term, index + 1)
      );
      if (
        !endOfName ||
        knownWord ||
        !(
          personSlot ||
          (!before && !after) ||
          (followingPersonAction &&
            (!before || /(?:要|让|和|跟|[，。！？；,.!?;\n])$/.test(before)))
        )
      )
        continue;
      token = nickname[0];
    }
    spans.push({
      text: token,
      start: index,
      end: index + token.length,
      personal: !!named
    });
    index += token.length - 1;
  }
  return spans;
}

export function hasHelpPossessiveContinuation(
  token,
  followingText,
  personalTerms = [],
  extraTokens = []
) {
  // "帮帮我妈妈" asks for help for my mother, not a standalone help-me
  // request followed by mother. Likewise 谢谢你妈妈 thanks your mother.
  // Reuse people vocabulary and scoped names for both expressions.
  // extraTokens lets the tokenizer apply the same possessor test to the
  // second/third-person recipient forms (帮你/帮他/...) without changing the
  // matching-time list above or treating them as bare help requests.
  return (
    ['帮我', '请帮我', '帮帮我', '请帮帮我', '谢谢你', '谢谢您']
      .concat(extraTokens)
      .includes(token) &&
    (followingText.startsWith('的') ||
      PERSON_REFERENT_TERMS.concat(personalTerms).some(term =>
        followingText.startsWith(term)
      ))
  );
}

// Shared by segmentation and the catalog merge pass so an available phrase
// picture cannot undo these grammatical boundaries. Reviewed lexical units
// (一个人, 三点) take precedence over the quantity rule below.
//
// Each new pair is exact-token only, so it does not split words that merely
// contain the same characters (帮派/把手/慢性病 stay untouched). 我+把 keeps
// the existing 我 picture visible while 把 remains an original function word.
// 帮+你/他/她/它 keeps the existing general help hands and person pictures
// visible without turning them into a help-me request (帮我 is absent here).
// 慢+一点/点 separates the reviewed general-speed picture from the degree
// word, which stays in the original text. The merge pass uses the same pairs
// so a catalog phrase cannot rejoin these boundaries.
export function splitCommunicationGrammarPair(token) {
  const pair =
    /^([我你他她它])([是])$/.exec(token) ||
    /^([我你他她它])([把])$/.exec(token) ||
    /^(帮)([你他她它])$/.exec(token) ||
    /^(慢)(一点|点)$/.exec(token) ||
    /^(再)(来)$/.exec(token) ||
    /^([零〇一二三四五六七八九十百千万两\d]+)([个次杯碗片粒张件本瓶遍])$/.exec(
      token
    );
  return pair ? pair.slice(1) : null;
}

const CLOCK_HOUR =
  '(?:2[0-3]|1?[0-9]|二十[一二三]?|十[一二三四五六七八九]?|[零〇一二两三四五六七八九])';
const CLOCK_MINUTE =
  '(?:[0-5]?[0-9]|[零〇][一二三四五六七八九]|[一二三四五]?十[一二三四五六七八九]?|[零〇一二三四五六七八九])';
const EXPLICIT_CLOCK = new RegExp(
  '^' +
    CLOCK_HOUR +
    '(?:[:：][0-5][0-9]|点(?:半|[一三]刻|' +
    CLOCK_MINUTE +
    '分|钟))'
);
const BARE_CLOCK = new RegExp(
  '^' + CLOCK_HOUR + '点(?![半一二三四五六七八九十0-9])'
);

export function hasCommunicationClockCue(prefix) {
  return /(?:今早|明早|昨早|今晚|明晚|昨晚|今天|明天|昨天|早上|上午|中午|下午|晚上|凌晨|早晨|早|晚|从|到|在)$/.test(
    prefix
  );
}

function findSegmentationTerm(text, index, personalTerms) {
  const personal = personalTerms.find(term => text.startsWith(term, index));
  if (personal) return personal;
  // Protect clock units before the generic number/word scan. A bare 一点
  // remains ambiguous (一点水/有一点热); only explicit clock suffixes or
  // a preceding time cue qualify it. Do not interpret decimals as clocks.
  const tail = text.slice(index);
  const clock = EXPLICIT_CLOCK.exec(tail);
  if (
    clock &&
    !/[0-9零〇一二三四五六七八九十.：:]$/.test(text.slice(0, index)) &&
    !/^[0-9零〇一二三四五六七八九十]/.test(tail.slice(clock[0].length))
  )
    return clock[0];
  const clockCue = hasCommunicationClockCue(text.slice(0, index));
  const bareClock = clockCue && BARE_CLOCK.exec(tail);
  if (bareClock) return bareClock[0];
  // Numbers are a unit on both engines, including a decimal point. Keep
  // alphanumeric identifiers such as A12/B07 intact as before.
  const numberOrId = /^[A-Za-z0-9_]+(?:[.-][A-Za-z0-9_]+)*/.exec(
    text.slice(index)
  );
  if (numberOrId) return numberOrId[0];
  // A measure word in 两口水 is not the noun 口水 (saliva). Do not change
  // genuine 口水 elsewhere, nor conditional 只要 outside a quantity phrase.
  if (
    text.startsWith('口水', index) &&
    /[一二三四五六七八九十百两几数\d]$/.test(text.slice(0, index))
  )
    return '口';
  if (
    text.startsWith('只要', index) &&
    /^[半一二三四五六七八九十百两几数\d]/.test(text.slice(index + 2))
  )
    return '只';
  for (
    let termIndex = 0;
    termIndex < SEGMENTATION_TERMS.length;
    termIndex += 1
  ) {
    const term = SEGMENTATION_TERMS[termIndex];
    if (text.startsWith(term, index)) {
      if (
        hasHelpPossessiveContinuation(
          term,
          text.slice(index + term.length),
          personalTerms
        )
      )
        continue;
      // A grammatical chunk such as 我看/请帮/我想 must not consume the
      // first character of a protected concept such as 看电视/帮忙/想吐.
      // Only single-character grammatical tails participate. Reuse the same
      // vocabulary rather than adding an engine-specific merge after lookup.
      if (
        Object.prototype.hasOwnProperty.call(SPLIT_COMPOUNDS, term) &&
        SPLIT_COMPOUNDS[term].length > 1 &&
        SPLIT_COMPOUNDS[term][SPLIT_COMPOUNDS[term].length - 1].length === 1 &&
        SEGMENTATION_TERMS.some(
          action =>
            action.length > 1 &&
            !Object.prototype.hasOwnProperty.call(SPLIT_COMPOUNDS, action) &&
            text.startsWith(action, index + term.length - 1)
        )
      )
        return term.slice(0, -1);
      // Do not consume 你是/还要 when the next character starts 是不是/要不要.
      // Repeated refusals such as 不要不要/不是不是 are not questions.
      const cutsQuestion =
        !/^[不没别勿莫未]/.test(term) &&
        QUESTION_TERMS.some(question => {
          for (let offset = 1; offset < term.length; offset += 1) {
            if (
              text.startsWith(question, index + offset) &&
              index + offset + question.length > index + term.length
            )
              return true;
          }
          return false;
        });
      if (cutsQuestion) continue;
      return term;
    }
  }

  const quantity = /^[零〇一二三四五六七八九十百千万两]+[个次杯碗片粒张件本瓶遍]/.exec(
    text.slice(index)
  );
  if (quantity) return quantity[0];

  return null;
}

function segmentUnknownRun(chunk, intlSegmenter) {
  if (!chunk) {
    return [];
  }

  if (intlSegmenter) {
    return Array.from(intlSegmenter.segment(chunk)).map(
      segment => segment.segment
    );
  }

  const tokens = [];
  let asciiToken = '';

  Array.from(chunk).forEach(char => {
    if (/[A-Za-z0-9_-]/.test(char)) {
      asciiToken += char;
      return;
    }

    if (asciiToken) {
      tokens.push(asciiToken);
      asciiToken = '';
    }
    tokens.push(char);
  });

  if (asciiToken) {
    tokens.push(asciiToken);
  }

  return tokens;
}

function segmentUnknownChunk(chunk, intlSegmenter) {
  // Curated terms were already consumed before this fallback. Preserve an
  // emphatic run occurrence by occurrence instead of allowing ICU to group
  // its tail (e.g. one character followed by a two-character unknown word).
  // Ordinary two-character reduplication and known terms stay untouched.
  const repetition = /([\u3400-\u9fff])\1{2,}/g;
  const tokens = [];
  let cursor = 0;
  let match;
  while ((match = repetition.exec(chunk)) !== null) {
    tokens.push.apply(
      tokens,
      segmentUnknownRun(chunk.slice(cursor, match.index), intlSegmenter)
    );
    tokens.push.apply(tokens, Array.from(match[0]));
    cursor = match.index + match[0].length;
  }
  tokens.push.apply(
    tokens,
    segmentUnknownRun(chunk.slice(cursor), intlSegmenter)
  );

  return tokens.reduce((result, token) => {
    // Narrow grammatical pairs, not a general negation-prefix splitter:
    // keep words such as 别墅/不同 and curated 不要 intact. Each source
    // slice still goes through normal matching, including explicit unmatched.
    const pair =
      /^([我你他她它])([还也都又才只就再不没])$/.exec(token) ||
      /^([别勿莫])([给让帮碰拿推拉动走])$/.exec(token);
    result.push.apply(result, pair ? pair.slice(1) : [token]);
    return result;
  }, []);
}

function segmentWithCommunicationTerms(text, intlSegmenter, personalTerms) {
  const raw = [];
  let index = 0;

  while (index < text.length) {
    const personal = personalTerms.find(term => text.startsWith(term, index));
    if (personal) {
      raw.push(personal);
      index += personal.length;
      continue;
    }
    if (BOUNDARY_CHARS.has(text[index])) {
      raw.push(text[index]);
      index += 1;
      continue;
    }

    const knownTerm = findSegmentationTerm(text, index, personalTerms);
    if (knownTerm) {
      raw.push(knownTerm);
      index += knownTerm.length;
      continue;
    }

    const chunkStart = index;
    index += 1;
    while (
      index < text.length &&
      !BOUNDARY_CHARS.has(text[index]) &&
      !findSegmentationTerm(text, index, personalTerms)
    ) {
      index += 1;
    }

    raw.push.apply(
      raw,
      segmentUnknownChunk(text.slice(chunkStart, index), intlSegmenter)
    );
  }

  return raw;
}

export function segmentChineseCommunicationText(text, options = {}) {
  const cleaned = String(text || '');

  if (!cleaned) {
    return { segments: [], engine: 'intl-segmenter' };
  }

  const intlSegmenter = createIntlSegmenter();
  // Exact whole catalog units for the reviewed speed/degree pair. A caller
  // supplies them only when that specific whole-word card is usable; the
  // default stays the generic 慢 + 一点/点 split.
  const exactWholeUnits = new Set(
    options.exactWholeUnits instanceof Set
      ? options.exactWholeUnits
      : options.exactWholeUnits || []
  );
  // Caller-scoped person names, never cached globally across families.
  const registeredTerms = normalizePersonalTerms(
    options.contextualNames || options.personalTerms,
    1,
    true
  );
  const personalTerms = Array.from(
    new Set(
      normalizePersonalTerms([
        ...(options.personalTerms || []),
        ...findCommunicationPersonSpans(cleaned, options.personalTerms, {
          contextualNames: options.contextualNames || options.personalTerms
        }).map(span => span.text)
      ]).concat(registeredTerms)
    )
  ).sort((left, right) => right.length - left.length);
  const raw = segmentWithCommunicationTerms(
    cleaned,
    intlSegmenter,
    personalTerms
  );
  const engine = intlSegmenter ? 'intl-segmenter' : 'char-split';
  const splitDrinkWater = shouldSplitDrinkWaterInContext(cleaned);
  const split = [];
  raw.forEach((word, wordIndex) => {
    if (personalTerms.includes(word)) {
      split.push(word);
      return;
    }
    // 我帮你妈妈 / 请帮我妈妈 are help + possessor + person, not a bare
    // help-me request followed by a relative. Keep that recipient phrase whole
    // (existing priority) even though the standalone 帮你 picture pair exists.
    const recipientWhole = hasHelpPossessiveContinuation(
      word,
      raw.slice(wordIndex + 1).join(''),
      personalTerms,
      ['帮你', '帮他', '帮她', '帮它']
    );
    const grammarPair = splitCommunicationGrammarPair(word);
    // A usable exact whole-word card for the reviewed speed/degree pair wins
    // over the generic split. Only the 慢 head is eligible here; the unit is
    // not a person name, and the other grammar pairs keep their boundary.
    const keepExactWholeUnit =
      exactWholeUnits.has(word) && grammarPair && grammarPair[0] === '慢';
    const rewrite =
      getReviewedSourceSegments(word) ||
      (word === '喝水' && splitDrinkWater ? ['喝', '水'] : null) ||
      (Object.prototype.hasOwnProperty.call(SPLIT_COMPOUNDS, word) &&
        SPLIT_COMPOUNDS[word]) ||
      grammarPair;
    if (
      rewrite &&
      rewrite.join('') === word &&
      !recipientWhole &&
      !keepExactWholeUnit
    ) {
      split.push.apply(split, rewrite);
      return;
    }
    split.push(word);
  });

  const merged = [];
  let index = 0;

  while (index < split.length) {
    if (index + 2 < split.length) {
      const triKey = [split[index], split[index + 1], split[index + 2]].join(
        '+'
      );
      if (
        MERGE_PAIRS[triKey] &&
        !split
          .slice(index, index + 3)
          .some(token => personalTerms.includes(token))
      ) {
        merged.push(MERGE_PAIRS[triKey]);
        index += 3;
        continue;
      }
    }

    if (index + 1 < split.length) {
      const biKey = [split[index], split[index + 1]].join('+');
      if (
        MERGE_PAIRS[biKey] &&
        !split
          .slice(index, index + 2)
          .some(token => personalTerms.includes(token))
      ) {
        merged.push(MERGE_PAIRS[biKey]);
        index += 2;
        continue;
      }
    }

    merged.push(split[index]);
    index += 1;
  }

  return {
    segments: merged,
    engine
  };
}

export function parseCommunicationSegmentationInput(value) {
  const raw = String(value || '');
  // A JSON array makes literal spaces and separator characters round-trip.
  if (raw.trim().startsWith('[')) {
    try {
      const tokens = JSON.parse(raw);
      if (
        Array.isArray(tokens) &&
        tokens.every(token => typeof token === 'string' && token.length > 0)
      ) {
        return tokens;
      }
    } catch (error) {
      // Preserve the existing human-readable editing format for legacy input.
    }
  }
  // JSON string escaping protects literal delimiters in the existing slash UI.
  const tokens = [];
  const pattern = /("(?:\\.|[^"\\])*")|([^\s/|，,、]+)/g;
  let part;
  while ((part = pattern.exec(raw)) !== null) {
    let token = part[2];
    if (part[1]) {
      try {
        token = JSON.parse(part[1]);
      } catch (error) {
        token = part[1];
      }
    }
    if (typeof token === 'string' && token.length > 0) tokens.push(token);
  }
  return tokens;
}

export function formatCommunicationSegmentation(segments) {
  const tokens = (Array.isArray(segments) ? segments : [])
    .map(token => String(token || ''))
    .filter(token => token.length > 0);
  return tokens
    .map(token =>
      /[\s/|，,、"\\]/.test(token) || token.startsWith('[')
        ? JSON.stringify(token)
        : token
    )
    .join(' / ');
}
