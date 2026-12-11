import MiniSearch from 'minisearch';

const TOKEN_SPLIT_RE = /[\s，。；、,.;！!？?()（）【】[\]/'"“”‘’：:]+/u;
const CJK_HAN_RE = /\p{Script=Han}/u;
const CJK_HAN_GLOBAL_RE = /\p{Script=Han}/gu;
const CJK_RUN_RE = /[\p{Script=Han}]{2,}/gu;
const NEGATION_TOKEN_RE = /(?:不要再|不要|不能|不想|不可|不得|严禁|禁止|禁用|忌用|切忌|暂停|停止|停用|停服|拒绝|拒服|避免|免服|勿用|勿服|别|不|没|勿|无|忌|禁|拒|停)/u;
const MEDICATION_SUFFIX_RE = /(?:药|剂|胶囊|丸|散|膏)$/u;
const MEDICATION_ALLOWED_CHAR_PAIRS = new Set(['疼:痛', '痛:疼']);

const QUANTITY_RE = /(\d+(?:\.\d+)?|[半一二两三四五六七八九十百千几])(?:\s*(片|粒|颗|滴|勺|杯|次|毫克|毫升|克|ml\b|mg\b|g\b))?/gu;
const CHINESE_NUMERAL_VALUES = {
  半: '0.5',
  一: '1',
  二: '2',
  两: '2',
  三: '3',
  四: '4',
  五: '5',
  六: '6',
  七: '7',
  八: '8',
  九: '9',
  十: '10',
  百: '100',
  千: '1000'
};
const DOSAGE_UNIT_ALIASES = { ml: '毫升', mg: '毫克', g: '克' };
const GENERIC_CLASS_SUFFIX_RE = /[药片水液剂]$/u;

const ANTONYM_PAIRS = Object.freeze([
  ['冷', '热'],
  ['冷', '烫'],
  ['冷', '暖'],
  ['冷', '温'],
  ['冰', '热'],
  ['冰', '烫'],
  ['凉', '热'],
  ['凉', '烫'],
  ['冰', '温'],
  ['冰', '暖'],
  ['凉', '温'],
  ['凉', '暖'],
  ['热', '温'],
  ['烫', '温'],
  ['烫', '暖'],
  ['降', '升'],
  ['增', '减'],
  ['吸', '呼'],
  ['收', '放'],
  ['轻', '重'],
  ['急', '缓'],
  ['内', '外'],
  ['正', '反'],
  ['醒', '睡'],
  ['补', '排'],
  ['开', '关'],
  ['上', '下'],
  ['左', '右'],
  ['前', '后'],
  ['大', '小'],
  ['多', '少'],
  ['高', '低'],
  ['快', '慢'],
  ['好', '坏'],
  ['有', '无'],
  ['有', '没'],
  ['要', '别'],
  ['是', '非'],
  ['男', '女'],
  ['爸', '妈'],
  ['早', '晚'],
  ['进', '出'],
  ['来', '去'],
  ['饱', '饿']
]);

const CATALOG_INDEX_CACHE = new WeakMap();

export function normalizeOfflineSearchTerm(value) {
  return String(value || '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}

function uniqueNormalizedTerms(values) {
  const seen = new Set();
  return (Array.isArray(values) ? values : []).flatMap(value => {
    const normalized = normalizeOfflineSearchTerm(value);
    if (!normalized || seen.has(normalized)) return [];
    seen.add(normalized);
    return [{ raw: String(value).trim(), normalized }];
  });
}

function collectItemTerms(item) {
  if (!item) {
    return { labelTerms: [], synonymTerms: [], excludedSet: new Set() };
  }
  const labelTerms = uniqueNormalizedTerms([
    ...(item.labels || []),
    item.displayLabel,
    item.tile && item.tile.label,
    item.tile && item.tile.vocalization
  ]);
  const synonymTerms = uniqueNormalizedTerms(item.synonyms);
  const excludedSet = new Set(
    uniqueNormalizedTerms(item.excludeTokens).map(entry => entry.normalized)
  );
  return { labelTerms, synonymTerms, excludedSet };
}

function emitCjkNgrams(segment, out) {
  const runs = segment.match(CJK_RUN_RE) || [];
  for (const run of runs) {
    if (run.length >= 3) {
      for (let i = 0; i <= run.length - 2; i += 1) {
        out.add(run.slice(i, i + 2));
      }
    }
    if (run.length >= 4) {
      for (let i = 0; i <= run.length - 3; i += 1) {
        out.add(run.slice(i, i + 3));
      }
    }
  }
}

export function tokenizeIndexText(text) {
  const norm = normalizeOfflineSearchTerm(text);
  if (!norm) return [];
  const out = new Set();
  for (const seg of norm.split(TOKEN_SPLIT_RE)) {
    if (!seg) continue;
    out.add(seg);
    if (CJK_HAN_RE.test(seg)) {
      emitCjkNgrams(seg, out);
    }
  }
  return Array.from(out);
}

export function tokenizeQueryText(text) {
  const norm = normalizeOfflineSearchTerm(text);
  if (!norm) return [];
  const out = [];
  for (const seg of norm.split(TOKEN_SPLIT_RE)) {
    if (seg) out.push(seg);
  }
  return out;
}

function levenshtein(a, b) {
  const n = a.length;
  const m = b.length;
  if (a === b) return 0;
  if (n === 0) return m;
  if (m === 0) return n;
  const prev = new Array(m + 1);
  const curr = new Array(m + 1);
  for (let j = 0; j <= m; j += 1) prev[j] = j;
  for (let i = 1; i <= n; i += 1) {
    curr[0] = i;
    const chA = a[i - 1];
    for (let j = 1; j <= m; j += 1) {
      const cost = chA === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= m; j += 1) prev[j] = curr[j];
  }
  return prev[m];
}

function computeWindowedEditDistance(query, term) {
  if (!query || !term) return Infinity;
  let best = levenshtein(query, term);
  if (term.length > query.length) {
    const minLen = Math.max(2, query.length - 1);
    const maxLen = Math.min(term.length, query.length + 1);
    for (let winLen = minLen; winLen <= maxLen; winLen += 1) {
      for (let start = 0; start <= term.length - winLen; start += 1) {
        const sub = term.slice(start, start + winLen);
        const dist = levenshtein(query, sub);
        if (dist < best) best = dist;
        if (best === 0) return 0;
      }
    }
  }
  return best;
}

export function hasNegationPolarityMismatch(query, candidateTerm) {
  return (
    NEGATION_TOKEN_RE.test(normalizeOfflineSearchTerm(query)) !==
    NEGATION_TOKEN_RE.test(normalizeOfflineSearchTerm(candidateTerm))
  );
}

function quantitySignature(value) {
  return Array.from(
    normalizeOfflineSearchTerm(value).matchAll(QUANTITY_RE),
    match => {
      const [, numeral, unit = ''] = match;
      return [
        CHINESE_NUMERAL_VALUES[numeral] || numeral,
        DOSAGE_UNIT_ALIASES[unit] || unit
      ];
    }
  );
}

export function hasDosageOrQuantityMismatch(query, candidateTerm) {
  const querySignature = quantitySignature(query);
  const candidateSignature = quantitySignature(candidateTerm);
  return (
    querySignature.length !== candidateSignature.length ||
    querySignature.some(([numeral, unit], index) => {
      const [candidateNumeral, candidateUnit] = candidateSignature[index];
      return numeral !== candidateNumeral || unit !== candidateUnit;
    })
  );
}

export function hasUnsafeContrastDiff(query, candidateTerm) {
  const q = normalizeOfflineSearchTerm(query);
  const c = normalizeOfflineSearchTerm(candidateTerm);
  if (!q || !c) return true;
  if (hasNegationPolarityMismatch(q, c) || hasDosageOrQuantityMismatch(q, c)) {
    return true;
  }
  for (const [left, right] of ANTONYM_PAIRS) {
    const qLeft = q.includes(left) && !q.includes(right);
    const qRight = q.includes(right) && !q.includes(left);
    const cLeft = c.includes(left) && !c.includes(right);
    const cRight = c.includes(right) && !c.includes(left);
    if ((qLeft && cRight) || (qRight && cLeft)) {
      return true;
    }
  }
  return false;
}

function evaluateTermCandidate(term, query, source) {
  if (!term || !term.normalized || term.normalized.length < 2) return null;
  if (hasUnsafeContrastDiff(query, term.normalized)) return null;

  const hasHan = CJK_HAN_RE.test(query);
  if (term.normalized.startsWith(query)) {
    return {
      source,
      matchedText: term.raw,
      editDistance: 0,
      isPrefix: true
    };
  }

  if (query.length === 2 && !hasHan) {
    return null;
  }

  const isMedication =
    MEDICATION_SUFFIX_RE.test(query) ||
    MEDICATION_SUFFIX_RE.test(term.normalized);
  if (hasHan && !isMedication) {
    const stripClassSuffix =
      GENERIC_CLASS_SUFFIX_RE.test(query) &&
      GENERIC_CLASS_SUFFIX_RE.test(term.normalized);
    const queryStem = stripClassSuffix ? query.slice(0, -1) : query;
    const candidateStem = stripClassSuffix
      ? term.normalized.slice(0, -1)
      : term.normalized;
    const queryHans = queryStem.match(CJK_HAN_GLOBAL_RE) || [];
    if (!queryHans.some(ch => candidateStem.includes(ch))) return null;
  }

  const maxDistance =
    query.length <= 3 ? 1 : hasHan ? 2 : query.length >= 5 ? 2 : 1;
  const editDistance =
    hasHan && query.length === 2
      ? levenshtein(query, term.normalized)
      : computeWindowedEditDistance(query, term.normalized);
  if (editDistance > maxDistance) return null;

  if (isMedication) {
    if (query.length !== term.normalized.length || editDistance !== 1)
      return null;
    for (let index = 0; index < query.length; index += 1) {
      const queryChar = query[index];
      const termChar = term.normalized[index];
      if (
        queryChar !== termChar &&
        !MEDICATION_ALLOWED_CHAR_PAIRS.has(`${queryChar}:${termChar}`)
      ) {
        return null;
      }
    }
  }

  return {
    source,
    matchedText: term.raw,
    editDistance,
    isPrefix: false
  };
}

function pickBestSafeCandidate(item, query) {
  const { labelTerms, synonymTerms, excludedSet } = collectItemTerms(item);
  if (excludedSet.has(query)) return null;

  let best = null;
  const consider = (terms, source) => {
    for (const term of terms) {
      const candidate = evaluateTermCandidate(term, query, source);
      if (!candidate) continue;
      if (
        !best ||
        (candidate.source === 'label' && best.source !== 'label') ||
        (candidate.source === best.source &&
          (candidate.editDistance < best.editDistance ||
            (candidate.editDistance === best.editDistance &&
              candidate.matchedText.length < best.matchedText.length)))
      ) {
        best = candidate;
      }
    }
  };

  consider(labelTerms, 'label');
  consider(synonymTerms, 'synonym');
  return best;
}

function buildMiniSearchForCatalog(catalog) {
  const index = new MiniSearch({
    idField: 'id',
    fields: ['labelText', 'synonymText'],
    storeFields: ['catalogIndex'],
    tokenize: tokenizeIndexText,
    processTerm: term => normalizeOfflineSearchTerm(term)
  });

  const docs = catalog.map((item, catalogIndex) => {
    const { labelTerms, synonymTerms } = collectItemTerms(item);
    return {
      id: catalogIndex,
      catalogIndex,
      labelText: labelTerms.map(t => t.normalized).join(' '),
      synonymText: synonymTerms.map(t => t.normalized).join(' ')
    };
  });

  if (docs.length > 0) {
    index.addAll(docs);
  }
  return index;
}

function getOrBuildIndex(catalog) {
  if (!Array.isArray(catalog)) return null;
  let cached = CATALOG_INDEX_CACHE.get(catalog);
  if (!cached) {
    cached = buildMiniSearchForCatalog(catalog);
    CATALOG_INDEX_CACHE.set(catalog, cached);
  }
  return cached;
}

export function searchCatalogWithMiniSearch(catalog, query, options = {}) {
  const normalizedQuery = normalizeOfflineSearchTerm(query);
  const limit = Number.isFinite(Number(options.limit))
    ? Math.max(0, Math.floor(Number(options.limit)))
    : 24;

  // Fail closed on single-character queries and empty catalogs.
  if (
    !Array.isArray(catalog) ||
    catalog.length === 0 ||
    normalizedQuery.length < 2 ||
    limit <= 0
  ) {
    return [];
  }

  const index = getOrBuildIndex(catalog);
  const rawResults = index.search(normalizedQuery, {
    tokenize: tokenizeQueryText,
    processTerm: term => normalizeOfflineSearchTerm(term),
    prefix: true,
    fuzzy: term => (term.length >= 4 ? 2 : term.length >= 2 ? 1 : false),
    combineWith: 'OR',
    boost: { labelText: 2, synonymText: 1.5 }
  });

  const hits = [];
  for (const res of rawResults) {
    const item = catalog[res.catalogIndex];
    if (!item) continue;
    const candidate = pickBestSafeCandidate(item, normalizedQuery);
    if (!candidate) continue;
    hits.push({
      item,
      index: res.catalogIndex,
      source: candidate.source,
      matchedText: candidate.matchedText,
      editDistance: candidate.editDistance,
      fuzzyScore: res.score
    });
  }

  hits.sort(
    (left, right) =>
      (left.source === 'label' ? 0 : 1) - (right.source === 'label' ? 0 : 1) ||
      left.editDistance - right.editDistance ||
      right.fuzzyScore - left.fuzzyScore ||
      left.matchedText.length - right.matchedText.length ||
      left.index - right.index
  );

  return hits.slice(0, limit);
}
