import {
  hasReceiverQuestion,
  isQuestionNegationAt,
  receiverSourceSpans
} from './receiverReading';

export const CLAUSE_IR_VERSION = 'clause-ir.v1';

export const CRITICAL_MODIFIERS = Object.freeze([
  '空腹',
  '饭前',
  '饭后',
  '半片',
  '一片',
  '两片',
  '冷水',
  '热水',
  '温水',
  '左手',
  '右手',
  '急着',
  '可以等'
]);

const TEMPORAL_TERMS = Object.freeze([
  '明天早上',
  '明早',
  '今天早上',
  '今早',
  '晚上',
  '睡前',
  '饭前',
  '饭后',
  '现在',
  '等一下',
  '一会儿',
  '早上',
  '中午',
  '下午'
]);

// Consume lexical exceptions and A-not-A questions before looking for a
// prohibition. Only the capturing branch is a negative operator.
const NEGATION_RE = /不得不|没关系|没事|没问题|特别|分别|区别|别人|要不要|能不能|可不可以|是不是|有没有|想不想|吃不吃|喝不喝|係唔係|要唔要|(不要再|不想|不要|不能|不是|不许|不可|不准|不让|不讓|不允许|不(?=叫|托|请|喝|吃|去|递|拿|给|把|用|需要|回|想)|唔[係系好想要使]|唔(?=飲|饮|食|畀|俾)|别|没|勿|暂停|停止|禁止)/gu;
const LEADING_NEGATION_RE = /^(?:不要再|不要|不能|不想|不许|不准|唔好|别|没|勿|禁止|暂停|停止)+/u;
const NON_PARTICIPANT_RE = /^(?:不要再|不要|不能|不想|别|没|勿|禁止|暂停|停止|现在|明天|今天|饭前|饭后|早上|中午|下午|晚上|睡前|可以|应该|必须|一起|先|再|然后|之后|请|麻烦|劳驾)$/u;
const AMBIGUOUS_REFERENCE = /^(?:[他她它佢](?:们|哋)?|自己|本人|这[个些]|那[个些]|[呢嗰]個|谁|哪[个位])$/u;
const CONDITION_RE = /如果|假如|除非|只要.+就|只有.+才|要是.+就|等(?!一下|一会儿|一阵)[^。！？!?；;]+再/u;
const PUNCT_STRIP_RE = /^[，。；、,.;！!？?\s]+|[，。；、,.;！!？?\s]+$/gu;
const LEADING_CONJ_RE = /^(?:但是|不过|可是|而是|但|然后|之后|接着|最后|并且|而且|再(?!见))/u;
const CONTRAST_MARKERS = Object.freeze(['但是', '不过', '可是', '而是', '但']);

function negations(text) {
  return Array.from(text.matchAll(NEGATION_RE)).filter(
    match => match[1] && !isQuestionNegationAt(text, match.index)
  );
}

// A negative statement, a correction or a reported instruction is not a
// command to the listener. Reserve the badge for direct, explicit prohibitions.
const DIRECT_PROHIBITION = /^(?:请|麻烦)?(?:你|您)?(?:现在|先|暂时|再|饭前|饭后|睡前)*(?:别|不要|禁止|勿|不许|不准|唔好)(?:再|先|马上)?(?:喝|飲|饮|吃|食|服|去|拿|给|递|把|将|走|动|碰|开|关|用|吸|跑|站|坐|下|上|过|离|出|进|做|停|打|推|拉)/u;
const NON_DIRECT_CONTEXT = /[“”「」『』"]|说|說|讲|講|问|問|告诉|转告|提醒|嘱咐|叮嘱|吩咐|[，,]\s*(?:而是|不是|唔[係系]|(?:我|你)?(?:要|想要)|换成|改成)/u;

function hasIndirectContext(text) {
  return NON_DIRECT_CONTEXT.test(text) || hasReceiverQuestion(text);
}

export function hasClauseCondition(text) {
  return CONDITION_RE.test(text);
}

function isQuotativeLeadClause(clauseText) {
  const trimmed = String(clauseText || '').trim();
  if (!trimmed) return false;
  if (/^(?:可以|能不能|能否)?请问$/u.test(trimmed)) return false;
  if (/(递给|拿给|交给|递来|给我|给你)/u.test(trimmed)) return false;
  const stripped = trimmed.replace(/(?:说话|讲话|问题|学问|问号|问候)/gu, '');
  return /(?:(?:说|讲)(?:[我你他她]?|给[^，。；！？!?]+)?$|(?:问|告诉|转告|嘱咐|叮嘱|交代|提醒|吩咐)[^，。；！？!?]*$)/u.test(
    stripped
  );
}

function cleanText(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function findContrastSplitIndex(chunk) {
  let best = null;
  for (const marker of CONTRAST_MARKERS) {
    let searchFrom = 2;
    while (searchFrom <= chunk.length - marker.length - 1) {
      const idx = chunk.indexOf(marker, searchFrom);
      if (idx === -1) break;
      const tailLen = chunk.length - (idx + marker.length);
      const isBuDan = marker === '但' && chunk[idx - 1] === '不';
      const minTail = marker.length >= 2 ? 1 : 2;
      if (!isBuDan && idx >= 2 && tailLen >= minTail) {
        if (
          !best ||
          idx < best.idx ||
          (idx === best.idx && marker.length > best.marker.length)
        ) {
          best = { idx, marker };
        }
        break;
      }
      searchFrom = idx + 1;
    }
  }
  return best ? best.idx : -1;
}

function splitChunkOnContrast(base, trimmed) {
  const idx = findContrastSplitIndex(trimmed);
  if (idx <= 0) return [[base, trimmed]];
  return [
    [base, trimmed.slice(0, idx)],
    ...splitChunkOnContrast(base + idx, trimmed.slice(idx))
  ];
}

function splitClauseSpans(sourceText) {
  const text = String(sourceText || '');
  if (!text.trim()) return [];

  const rough = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    if ('，。；！？,;!?\n'.includes(text[i])) {
      if (i > start) rough.push([start, i]);
      start = i + 1;
    }
  }
  if (start < text.length) rough.push([start, text.length]);

  const finalSpans = [];
  for (const [s, e] of rough) {
    const chunk = text.slice(s, e);
    const trimmed = chunk.replace(PUNCT_STRIP_RE, '');
    if (!trimmed) continue;
    const leadOffset = chunk.indexOf(trimmed);
    const chunkBase = s + leadOffset;

    for (const [base, subTrimmed] of splitChunkOnContrast(chunkBase, trimmed)) {
      // 再 can mean repetition under a prohibition. Never split 不要再吃药
      // into a prohibition with no action and an affirmative medication step.
      const ordered = /^(?:请|麻烦)?(?:你|我|我们|妈妈|爸爸|护士|医生)?先(?!生)/u.test(
        subTrimmed
      );
      let step = 0;
      for (const marker of subTrimmed.matchAll(
        /然后|之后|(?:饭后|饭前|睡前)(?=再|才)|再(?!见)/gu
      )) {
        const at = marker.index;
        if (at <= step || at + marker[0].length === subTrimmed.length) continue;
        const head = subTrimmed.slice(step, at);
        if (
          marker[0] === '再' &&
          (!ordered ||
            /(?:先|不|不要|不能|不用|不必|不准|不许|别|勿|唔好|禁止|饭后|饭前|睡前|然后|之后)$/u.test(
              head
            ))
        )
          continue;
        if (/^(?:请|先|再|等|现在|别|不要|不能|之后|然后)+$/u.test(head))
          continue;
        finalSpans.push([base + step, base + at]);
        step = at;
      }
      finalSpans.push([base + step, base + subTrimmed.length]);
    }
  }

  return finalSpans;
}

function resolveParticipantRef(tokenText, roleHint, matchedLocalPeople = []) {
  const clean = String(tokenText || '').trim();
  if (!clean || AMBIGUOUS_REFERENCE.test(clean)) return null;
  if (clean === '我') {
    return { role: roleHint, localRef: 'SELF', label: '我' };
  }
  if (clean === '你' || clean === '照护者' || clean === '家人') {
    return { role: roleHint, localRef: 'CAREGIVER', label: clean };
  }
  const matches = (matchedLocalPeople || []).filter(
    p => p && p.name && clean === String(p.name).trim()
  );
  if (matches.length > 1) return null;
  const [matched] = matches;
  if (matched) {
    return {
      role: roleHint,
      localRef: matched.placeholder || `PERSON_${matched.id || matched.name}`,
      label: matched.name
    };
  }
  return { role: roleHint, localRef: clean, label: clean };
}

function getKnownParticipantNames(items = [], matchedLocalPeople = []) {
  const names = new Set([
    '照护者',
    '家人',
    '妈妈',
    '爸爸',
    '爷爷',
    '奶奶',
    '外公',
    '外婆',
    '哥哥',
    '姐姐',
    '弟弟',
    '妹妹',
    '医生',
    '护士',
    '阿姨',
    '叔叔',
    '他',
    '她',
    '佢',
    '自己',
    '你',
    '我'
  ]);
  for (const person of matchedLocalPeople || []) {
    if (person && person.name) names.add(String(person.name).trim());
  }
  for (const item of items || []) {
    if (!item || item.textOnly) continue;
    const tok = String(item.originalToken || item.label || '').trim();
    if (
      tok &&
      (item.personId || item.isSelf || item.devicePrivate || names.has(tok))
    ) {
      names.add(tok);
    }
  }
  return Array.from(names)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
}

function snapKnownParticipant(tokenText, knownNames = []) {
  const token = String(tokenText || '').trim();
  if (!token || NON_PARTICIPANT_RE.test(token)) return '';
  const withoutPunctuation = token.replace(/[。！？!?，,、\s]+$/u, '') || token;
  const withoutNegation = withoutPunctuation
    .replace(LEADING_NEGATION_RE, '')
    .trim();
  if (NON_PARTICIPANT_RE.test(withoutNegation)) return '';
  if (knownNames.includes(withoutNegation)) return withoutNegation;
  const cleaned =
    withoutNegation.replace(/[吧吗呀啊呢啦哦嘛了。！？!?，,、\s]+$/u, '') ||
    withoutNegation;
  return NON_PARTICIPANT_RE.test(cleaned) ? '' : cleaned;
}

function stripTellPrefix(cur, knownNames = []) {
  const verbMatch = cur.match(
    /^[\u4e00-\u9fff]{1,4}?(?:告诉|转告|嘱咐|叮嘱|交代|提醒|吩咐|问)(?![：:，,\s])(.+)$/u
  );
  if (!verbMatch) return null;
  const rest = verbMatch[1].trim();
  if (!/(递给|拿给|交给|递来|给我|给你)/u.test(rest)) return null;
  const addressees = Array.from(new Set([...knownNames, '他', '她'])).sort(
    (a, b) => b.length - a.length
  );
  for (const name of addressees) {
    if (rest.startsWith(name) && !rest.slice(name.length).startsWith('的')) {
      const afterName = rest
        .slice(name.length)
        .replace(/^[：:，,\s]+/u, '')
        .trim();
      if (/(递给|拿给|交给|递来|给我|给你)/u.test(afterName)) {
        return afterName;
      }
    }
  }
  if (/^(?:把|将|递给|拿给|交给|递来|给我|给你)/u.test(rest)) {
    return rest;
  }
  const punctSplit = rest.match(/^[^：:，,\s]+[：:，,\s]+(.+)$/u);
  if (punctSplit && /(递给|拿给|交给|递来|给我|给你)/u.test(punctSplit[1])) {
    return punctSplit[1].trim();
  }
  const nonPunctTransfer = rest.match(
    /^([\u4e00-\u9fff]+?)(把|将|递给|拿给|交给|递来|给我|给你)(.*)$/u
  );
  if (nonPunctTransfer) {
    const prefix = nonPunctTransfer[1];
    const tail = `${nonPunctTransfer[2]}${nonPunctTransfer[3]}`;
    if (prefix.length >= 2 && /[我你]$/u.test(prefix)) {
      return `${prefix.slice(-1)}${tail}`;
    }
    return tail;
  }
  return null;
}

function stripRequestPrefix(segment) {
  return String(segment || '')
    .trim()
    .replace(
      /^(?:(?:可以请问?|能不能请问?|能否请问?|请问|能不能|能否|麻烦|劳驾|请|让|叫)\s*)+/u,
      ''
    );
}

function normalizeTransferSegment(segment, knownNames = []) {
  let cur = stripRequestPrefix(segment);
  // Strip quotative frame ("妈妈说爸爸把水递给妈妈" -> "爸爸把水递给妈妈")
  const quoteMatch = cur.match(
    /^[\u4e00-\u9fff]{1,4}?(?:(?:说|讲)[：:，,\s]*|问[：:，,\s]+)(.+)$/u
  );
  const quotedClause = quoteMatch
    ? quoteMatch[1].trim()
    : stripTellPrefix(cur, knownNames);
  let hadQuotePrefix = false;
  if (quotedClause && /(递给|拿给|交给|递来|给我|给你)/u.test(quotedClause)) {
    cur = stripRequestPrefix(quotedClause);
    hadQuotePrefix = true;
  } else {
    // Strip permissive outer causative ("妈妈让爸爸把水递给妈妈") only if an explicit inner agent precedes 把/将
    const outerCausative = cur.match(
      /^(?:我|你|他|她|照护者|家人|[\u4e00-\u9fff]{1,3})(?:让|叫|托|请)[：:，,\s]*(.+)$/u
    );
    if (
      outerCausative &&
      /^(?:我|你|照护者|家人|[\u4e00-\u9fff]{1,4})(?:把|将).*(?:递给|拿给|交给|递来|给)/u.test(
        outerCausative[1].trim()
      )
    ) {
      cur = outerCausative[1].trim();
    }
  }
  // Remove polite marker between explicit agent and 把/将 ("爸爸请把水递给妈妈")
  cur = cur.replace(
    /^((?:我|你|照护者|家人|[\u4e00-\u9fff]{1,4}))(?:请|麻烦|劳驾)+(把|将)/u,
    '$1$2'
  );
  const unmarked = cur.replace(/^(?:先|再|然后|之后)/u, '');
  const hadLeadingNegation = LEADING_NEGATION_RE.test(unmarked);
  const normalizedSeg = unmarked.replace(LEADING_NEGATION_RE, '').trim();
  return {
    normalizedSeg,
    hadQuotePrefix,
    hadLeadingNegation,
    sequenced: cur !== unmarked
  };
}

// In 递给爸爸一杯水 the recipient ends before the quantity. Do not cut
// possessives such as 妈妈的医生 or guess an object after a bare 给.
const HANDOVER_OBJECT = /^(?:[一二两三四五六七八九十半\d]+[杯瓶碗片本件个把支条])?(?:药片|药|水|冷水|热水|温水|茶|杯子|勺子|眼镜盒|眼镜|衣服|钥匙|毛巾|手机|书|纸巾|苹果|它|这个|那个|门|窗|电视|脸)[吧吗呀啊呢啦哦嘛了]*$/u;

function extractParticipants(
  segment,
  items = [],
  matchedLocalPeople = [],
  options = {}
) {
  const knownNames = getKnownParticipantNames(items, matchedLocalPeople);
  const {
    normalizedSeg,
    hadQuotePrefix,
    hadLeadingNegation,
    sequenced
  } = normalizeTransferSegment(segment, knownNames);
  const hasQuoteContext =
    hadQuotePrefix || Boolean(options.precededByQuoteClause);
  const beforeRecipient =
    normalizedSeg.match(
      /^([\u4e00-\u9fff]{0,6}?)(?:把|将)(.{1,12}?)(?:递给|拿给|交给|递来|给)(.*)$/u
    ) ||
    normalizedSeg.match(
      /^([\u4e00-\u9fff]{0,6}?)[递遞]([^给給畀俾]{1,12}?)[给給畀俾](.+)$/u
    );
  const afterRecipient =
    !beforeRecipient &&
    normalizedSeg.match(
      /^([\u4e00-\u9fff]{0,6}?)(递给|拿给|交给|递来|给)(.*)$/u
    );
  const transferMatch = beforeRecipient || afterRecipient;
  if (transferMatch) {
    const recipientText = transferMatch[3];
    const recipientPrefix =
      afterRecipient &&
      knownNames.find(
        name =>
          recipientText.startsWith(name) &&
          HANDOVER_OBJECT.test(recipientText.slice(name.length))
      );
    // 给我打电话 / 给你倒水 describe a beneficiary, not an exchange.
    if (afterRecipient && transferMatch[2] === '给' && !recipientPrefix) {
      return {
        agent: null,
        recipient: null,
        transferredObject: null,
        transferAction: null
      };
    }
    const rawRecipient = snapKnownParticipant(
      recipientPrefix || recipientText,
      knownNames
    );
    const implicitAgent =
      !hasQuoteContext &&
      !hadLeadingNegation &&
      !sequenced &&
      (beforeRecipient || rawRecipient === '我')
        ? '照护者'
        : '';
    const rawAgent = snapKnownParticipant(
      transferMatch[1]
        ? transferMatch[1].replace(
            /(?:[没沒]有?|别|不要|不能|不许|不准|唔好|不|先|再)$/u,
            ''
          )
        : implicitAgent,
      knownNames
    );
    const rawObj = beforeRecipient
      ? transferMatch[2]
      : recipientPrefix &&
        recipientText
          .slice(recipientPrefix.length)
          .replace(/[吧吗呀啊呢啦哦嘛了]+$/u, '');
    return {
      agent: resolveParticipantRef(rawAgent, 'agent', matchedLocalPeople),
      recipient: resolveParticipantRef(
        rawRecipient,
        'recipient',
        matchedLocalPeople
      ),
      transferredObject: AMBIGUOUS_REFERENCE.test(rawObj)
        ? null
        : cleanText(rawObj),
      transferAction: '递给'
    };
  }

  for (const person of matchedLocalPeople || []) {
    if (person && person.name && segment.includes(person.name)) {
      return {
        agent: resolveParticipantRef(person.name, 'agent', matchedLocalPeople),
        recipient: null,
        transferredObject: null,
        transferAction: null
      };
    }
  }

  return {
    agent: /^(?:但是|但|然后|再)?我(?!们|的)/u.test(segment)
      ? { role: 'patient', localRef: 'SELF', label: '我' }
      : null,
    recipient: null,
    transferredObject: null,
    transferAction: null
  };
}

function stripPrefixesForCoreAction(segment) {
  let core = segment
    .replace(LEADING_CONJ_RE, '')
    .replace(/^请/, '')
    .replace(NEGATION_RE, (token, negative) => (negative ? '' : token));
  for (const temp of TEMPORAL_TERMS) {
    if (core.includes(temp) && !CRITICAL_MODIFIERS.includes(temp)) {
      core = core.replace(temp, '');
    }
  }
  for (const mod of [
    '现在',
    '先',
    '再',
    '然后',
    '之后',
    '明天早上',
    '明天',
    '早上'
  ]) {
    core = mod === '再' ? core.replace(/再(?!见)/u, '') : core.replace(mod, '');
  }
  return cleanText(core).replace(PUNCT_STRIP_RE, '');
}

// Consume source occurrences once. A later 吃 must not be pulled into 吃药.
export function locateClauseItems(text, items) {
  let cursor = 0;
  const spans = [];
  for (const [index, item] of (items || []).entries()) {
    const token = cleanText(
      item && (item.originalToken || item.token || item.label)
    );
    const start = token ? text.indexOf(token, cursor) : -1;
    if (start < 0) continue;
    cursor = start + token.length;
    spans.push({ item, token, index, start, end: cursor });
  }
  return spans;
}

// Receiver spans count Unicode code points, while JS slicing and the clause
// parser use UTF-16 offsets. Convert only at this boundary, without a re-match.
function confirmedLocations(text, items, sequence) {
  const points = Array.from(text);
  const spans = receiverSourceSpans(points, sequence, items);
  if (!spans) return null;
  const offsets = [0];
  for (const point of points) offsets.push(offsets[offsets.length - 1] + point.length);
  return spans.map(({ start, end }, index) => ({
    index,
    item: items[index],
    token: sequence[index].originalToken,
    start: offsets[start],
    end: offsets[end]
  }));
}

export function parseLocalClauseIr(sourceText, items = [], options = {}) {
  const text = String(sourceText || '');
  if (!text.trim()) {
    return {
      version: CLAUSE_IR_VERSION,
      sourceText: '',
      clauses: []
    };
  }

  const matchedLocalPeople = Array.isArray(options.matchedLocalPeople)
    ? options.matchedLocalPeople
    : [];
  const spans = splitClauseSpans(text);
  // Text-only analysis callers do not have a confirmed output. A receiver
  // which supplies an invalid sequence must never fall back to text search.
  const confirmed = options.sequence !== undefined;
  const locations = confirmed
    ? confirmedLocations(text, items, options.sequence)
    : locateClauseItems(text, items);
  const directContext = !hasIndirectContext(text) && !hasClauseCondition(text);
  const boundIndices = new Set();
  const clauses = [];

  for (let i = 0; i < spans.length; i += 1) {
    const [spanStart, spanEnd] = spans[i];
    const segment = text.slice(spanStart, spanEnd);
    const local = (locations || []).filter(
      l => l.start >= spanStart && l.end <= spanEnd
    );
    for (const row of local) boundIndices.add(row.index);
    const negMatches = negations(segment).map(m => m[0]);
    const isNegated = negMatches.length > 0;

    let temporal = null;
    for (const temp of TEMPORAL_TERMS) {
      const idx = segment.indexOf(temp);
      if (idx !== -1) {
        temporal = {
          text: temp,
          span: [spanStart + idx, spanStart + idx + temp.length]
        };
        break;
      }
    }

    const modifiers = CRITICAL_MODIFIERS.filter(mod => segment.includes(mod));
    const precededByQuoteClause =
      i > 0 &&
      clauses.some(prevClause => isQuotativeLeadClause(prevClause.text));
    const {
      agent,
      recipient,
      transferredObject,
      transferAction
    } = extractParticipants(segment, confirmed ? local.map(l => l.item) : items, matchedLocalPeople, {
      precededByQuoteClause
    });

    let actionLemma = transferAction || stripPrefixesForCoreAction(segment);
    let objectLemma = transferredObject || null;
    let inheritedFrom = null;

    if (temporal && actionLemma && actionLemma.startsWith(temporal.text)) {
      const stripped = actionLemma
        .slice(temporal.text.length)
        .replace(/^(?:的|再|就|才)/, '');
      if (stripped) actionLemma = stripped;
    }
    const bareEllipsis = actionLemma
      ? actionLemma.replace(/^(?:可以|能|能够|要|应该|就|再)/u, '')
      : '';
    if (
      bareEllipsis.length === 1 &&
      clauses.length > 0 &&
      /(?:再|可以|才能|才)/u.test(segment)
    ) {
      const prev = clauses[clauses.length - 1];
      if (
        prev &&
        prev.action &&
        prev.action.lemma &&
        prev.action.lemma
          .replace(/^(?:我|你|妈妈|爸爸)/u, '')
          .startsWith(bareEllipsis) &&
        !/[。！？!?；;\n]/u.test(text.slice(prev.sourceSpan[1], spanStart))
      ) {
        actionLemma = prev.action.lemma.replace(/^(?:我|你|妈妈|爸爸)/u, '');
        inheritedFrom = `${prev.id}.action`;
        if (!objectLemma && prev.object) {
          objectLemma = prev.object.lemma;
        }
      }
    }

    if (!objectLemma && actionLemma && actionLemma.length >= 2) {
      for (const objCandidate of [
        '药片',
        '药',
        '水',
        '勺子',
        '眼镜盒',
        '眼镜',
        '窗',
        '门',
        '衣服',
        '血',
        '电视',
        '脸'
      ]) {
        if (
          actionLemma.includes(objCandidate) &&
          actionLemma !== objCandidate
        ) {
          objectLemma = objCandidate;
          break;
        }
      }
    }

    clauses.push({
      id: `c${i + 1}`,
      order: i + 1,
      text: segment,
      polarity: isNegated ? 'negated' : 'affirmed',
      showProhibition:
        directContext && negMatches.length === 1 && DIRECT_PROHIBITION.test(segment),
      negationScope: isNegated ? 'clause' : null,
      negationMarkers: negMatches,
      temporal,
      agent,
      action: actionLemma
        ? {
            lemma: actionLemma,
            visualQuery: cleanText(`${actionLemma} ${objectLemma || ''}`),
            ...(inheritedFrom ? { inheritedFrom } : {}),
            span: [spanStart, spanEnd]
          }
        : null,
      object: objectLemma
        ? { lemma: objectLemma, span: [spanStart, spanEnd] }
        : null,
      recipient,
      modifiers,
      tokens: local.map(l => l.token),
      itemIndices: local.map(l => l.index),
      sourceSpan: [spanStart, spanEnd]
    });
  }

  // A card crossing a grammar boundary cannot be split. Punctuation may
  // fall between clauses, but no pictured occurrence may silently disappear.
  const aligned = confirmed && locations && locations.every(
    l => boundIndices.has(l.index) ||
      (l.item?.textOnly && /^[，。；、,.;！!？?\s]+$/u.test(l.token))
  );
  return {
    version: CLAUSE_IR_VERSION,
    sourceText: text,
    ...(confirmed ? { positionsValid: Boolean(aligned) } : {}),
    clauses
  };
}

export function validateClauseIr(sourceText, ir, options = {}) {
  const text = String(sourceText || '');
  const errors = [];
  if (!text.trim()) {
    return { ok: false, errors: ['EMPTY_SOURCE_TEXT'] };
  }
  if (!ir || !Array.isArray(ir.clauses) || ir.clauses.length === 0) {
    return { ok: false, errors: ['EMPTY_CLAUSES'] };
  }

  for (const m of negations(text)) {
    const pos = m.index;
    const hit = ir.clauses.find(
      c =>
        c &&
        c.polarity === 'negated' &&
        Array.isArray(c.sourceSpan) &&
        pos >= c.sourceSpan[0] &&
        pos < c.sourceSpan[1]
    );
    if (!hit) {
      errors.push(`NEGATION_UNBOUND:${m[0]}@${pos}`);
    }
  }

  if (hasClauseCondition(text)) errors.push('CONDITION_REQUIRES_CONFIRMATION');
  if (
    /(?:再|然后|之后)/u.test(text) &&
    ir.clauses.length < splitClauseSpans(text).length
  ) {
    errors.push('SEQUENCE_COLLAPSED');
  }
  if (
    findContrastSplitIndex(text) !== -1 &&
    negations(text).length > 0 &&
    ir.clauses.length < 2
  ) {
    errors.push('CONTRAST_NEGATION_COLLAPSED');
  }

  const serializedSlots = JSON.stringify(
    ir.clauses.map(c => ({
      temporal: c && c.temporal,
      modifiers: c && c.modifiers,
      action: c && c.action,
      object: c && c.object,
      tokens: c && c.tokens
    }))
  );
  for (const mod of CRITICAL_MODIFIERS) {
    if (text.includes(mod) && !serializedSlots.includes(mod)) {
      errors.push(`CRITICAL_MODIFIER_DROPPED:${mod}`);
    }
  }

  const matchedLocalPeople = Array.isArray(options.matchedLocalPeople)
    ? options.matchedLocalPeople
    : [];
  for (const person of matchedLocalPeople) {
    if (!person || !person.name || !text.includes(person.name)) continue;
    const placeholder =
      person.placeholder || `PERSON_${person.id || person.name}`;
    const bound = ir.clauses.some(
      c =>
        (c &&
          c.agent &&
          (c.agent.localRef === placeholder ||
            c.agent.label === person.name)) ||
        (c &&
          c.recipient &&
          (c.recipient.localRef === placeholder ||
            c.recipient.label === person.name))
    );
    if (!bound) {
      errors.push(`PERSON_UNBOUND:${placeholder}`);
    }
  }

  for (const c of ir.clauses) {
    if (!c) continue;
    if (c.action?.lemma === '递给' && (!c.agent || !c.recipient || !c.object)) {
      errors.push('UNRESOLVED_TRANSFER:' + c.id);
    }
    for (const participant of [c.agent, c.recipient]) {
      if (participant && NON_PARTICIPANT_RE.test(participant.label)) {
        errors.push(`INVALID_PARTICIPANT:${participant.label}`);
      }
    }
    if (
      c.agent &&
      c.recipient &&
      c.agent.localRef &&
      c.agent.localRef === c.recipient.localRef
    ) {
      errors.push(`PARTICIPANT_COLLAPSED:${c.agent.localRef}`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function shouldRenderSpatialGrammar(ir) {
  if (!ir || !Array.isArray(ir.clauses) || ir.clauses.length === 0)
    return false;
  if (ir.positionsValid === false) return false;
  // A transfer stage displays roles alone. Keep a question, a quotation or
  // a denial in the original picture sequence instead of asserting an action.
  // The renderer can also form a stage from the two roles alone. Test the
  // outer utterance before relying on any normalised inner handover.
  if (ir.clauses.some(c => c.action?.lemma === '递给' || (c.agent && c.recipient)) &&
      (hasClauseCondition(ir.sourceText || '') ||
       hasIndirectContext(ir.sourceText || '') ||
       ir.clauses.some(c => c.polarity === 'negated' && !c.showProhibition)))
    return false;
  if (ir.clauses.length >= 2) return true;
  return ir.clauses.some(
    c =>
      c &&
      (c.showProhibition ||
        Boolean(c.agent && c.recipient) ||
        (Array.isArray(c.modifiers) && c.modifiers.length > 0))
  );
}

export function getClauseVisualFingerprint(ir) {
  if (!ir || !Array.isArray(ir.clauses)) return '';
  return ir.clauses
    .map(c =>
      [
        c.polarity,
        (c.agent && c.agent.localRef) || '',
        (c.action && c.action.lemma) || '',
        (c.object && c.object.lemma) || '',
        (c.recipient && c.recipient.localRef) || '',
        (c.temporal && c.temporal.text) || '',
        (c.modifiers || []).join('+')
      ].join('|')
    )
    .join('>>');
}
