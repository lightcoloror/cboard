export const SEMANTIC_DIFF_CATEGORIES = Object.freeze({
  negation: 'negation',
  medication: 'medication',
  dosage: 'dosage',
  time: 'time',
  personRole: 'personRole'
});

export const SEMANTIC_DIFF_LABELS = Object.freeze({
  negation: '否定',
  medication: '用药',
  dosage: '剂量',
  time: '时间',
  personRole: '人称角色'
});

const NON_NEGATION_POLITE_SPANS_RE = /不好意思|唔好意思|不用客气|不用客氣|没有问题|沒有問題|唔使客气|唔使客氣|唔驶客气|唔駛客氣|不客气|不客氣|不用谢|不用謝|不要紧|不要緊|不碍事|不礙事|没关系|沒關係|没问题|沒問題|没事儿|沒事兒|对不起|對不起|对唔住|對唔住|唔该晒|唔該晒|唔该你|唔該你|唔紧要|唔緊要|冇问题|冇問題|冇相干|唔该|唔該|冇事|冇嘢|猫咪|貓咪|咪咪|妈咪|媽咪|咪表|咪高峰/gi;
const NEGATION_PATTERN = /唔好|不要|毋須|毋须|沒有|没有|停\s*止|禁\s*止|避\s*免|拒\s*[绝絕]|[冇沒没別别唔不未無无勿莫忌免非否咪毋]|\b(?:not|no|don['’]t|never)\b/gi;
const MEDICATION_PATTERN = /[药藥]|胰[岛島]素|阿司匹林|布洛芬|对乙酰氨基酚|對乙醯氨基酚|二甲双胍|二甲雙胍|阿莫西林|青霉素|抗生素|维生素|維生素|處方|处方|剂量|劑量|服用|注射|停服|加量|减量|減量/gi;
const DOSE_UNIT = '(?:毫克|毫[升昇]|微克|克|[μµ]g|mcg|mg|ml|片|粒|顆|颗|滴|錠|锭|單位|单位|杯|碗|口|瓶|次)';
const NUMBER_PART = '[+-]?(?:\\d+(?:[.,]\\d+)?|[零〇一二兩两俩倆三四五六七八九十廿百千万萬亿億壹贰貳叁參半]+(?:[點点][零〇一二兩两三四五六七八九]+)?)';
const DOSAGE_PATTERN = new RegExp(`${NUMBER_PART}\\s*${DOSE_UNIT}`, 'gi');
const TIME_PATTERN = /今晚|明晚|昨晚|今早|明早|昨早|今夜|明夜|今朝|朝早|晏昼|晏晝|听日|聽日|寻日|尋日|琴日|听晚|聽晚|寻晚|尋晚|琴晚|头先|頭先|一阵间|一陣間|今天|明天|后天|後天|昨天|前天|现在|現在|此刻|马上|馬上|立刻|立即|等一下|等阵|等陣|而家|等会|等會|刚才|剛才|上午|下午|晚上|早上|中午|傍晚|半夜|凌晨|夜里|夜裏|饭前|飯前|饭后|飯後|睡前|下周|下週|本周|本週|每周|每週|周[一二三四五六日天]|星期[一二三四五六日天]|\d{1,2}[:：]\d{2}|(?:[0-9一二两兩三四五六七八九十]+(?:点半|點半|[点點](?:\d{1,2}分?)?|小时|小時|分钟|分鐘|秒|天|日))/gi;
const PERSON_ROLE_PATTERN = /我们|我們|你们|你們|他们|他們|她们|她們|医生|醫生|护士|護士|家人|家属|家屬|护工|護工|阿姨|爸爸|妈妈|媽媽|儿子|兒子|女儿|女兒|老公|老婆|老伴|大夫|[我你他她佢]/gi;

const SURFACE_MAP = {
  唔好: '不要',
  別: '不要',
  别: '不要',
  咪: '不要',
  冇: '没',
  沒: '没',
  沒有: '没',
  没有: '没',
  唔: '不',
  飲: '喝',
  饮: '喝',
  食: '吃',
  佢: '他',
  嘅: '的',
  藥: '药',
  兩: '两',
  顆: '颗',
  時: '时',
  點: '点',
  昇: '升',
  個: '个',
  錠: '锭',
  毫克: 'mg',
  毫升: 'ml',
  毫昇: 'ml',
  微克: 'mcg',
  μg: 'mcg',
  µg: 'mcg',
  醫生: '医生',
  護士: '护士',
  家屬: '家人',
  家属: '家人',
  護工: '护工',
  媽媽: '妈妈',
  兒子: '儿子',
  女兒: '女儿',
  後天: '后天',
  現在: '现在',
  馬上: '马上',
  等陣: '等一下',
  等阵: '等一下',
  一陣間: '等一下',
  一阵间: '等一下',
  而家: '现在',
  等會: '等一下',
  等会: '等一下',
  剛才: '刚才',
  頭先: '刚才',
  头先: '刚才',
  朝早: '早上',
  晏晝: '下午',
  晏昼: '下午',
  今朝: '今早',
  聽日: '明天',
  听日: '明天',
  尋日: '昨天',
  寻日: '昨天',
  琴日: '昨天',
  聽晚: '明晚',
  听晚: '明晚',
  尋晚: '昨晚',
  寻晚: '昨晚',
  琴晚: '昨晚',
  飯前: '饭前',
  飯後: '饭后',
  週: '周'
};

const SURFACE_REGEX = /唔好|沒有|没有|毫克|毫[升昇]|微克|[μµ]g|醫生|護士|家屬|家属|護工|媽媽|兒子|女兒|後天|現在|馬上|等陣|等阵|一陣間|一阵间|而家|等會|等会|剛才|頭先|头先|朝早|晏晝|晏昼|今朝|聽日|听日|尋日|寻日|琴日|聽晚|听晚|尋晚|寻晚|琴晚|飯前|飯後|[別别咪冇沒唔飲饮食佢嘅藥兩顆時點昇個錠週]/g;
const SINGLE_NUMERALS = '零一二三四五六七八九';

function normalizeSemanticText(text) {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/^\s*(?:我的意思是|我想表达的是|我想表達的是)\s*[:：]/, '')
    .replace(SURFACE_REGEX, match => SURFACE_MAP[match] || match)
    .replace(/[，。！？、,.!?;；:：\s]+/g, '');
}

function canonicalizeAmount(raw) {
  const cleaned = String(raw || '').replace(/\s+/g, '');
  return cleaned.replace(
    new RegExp(`^(${NUMBER_PART})`),
    num => {
      const idx = SINGLE_NUMERALS.indexOf(num);
      if (idx >= 0) return String(idx);
      if (num === '两' || num === '兩' || num === '俩' || num === '倆') return '2';
      if (num === '半') return '0.5';
      return num;
    }
  );
}

function matchAllTokens(text, pattern, normalizer) {
  const regex = new RegExp(pattern.source, pattern.flags);
  const items = [];
  let match;
  while ((match = regex.exec(text)) !== null) {
    items.push(normalizer ? normalizer(match[0]) : match[0]);
    if (match[0].length === 0) regex.lastIndex += 1;
  }
  return items;
}

function stripNonNegationPoliteSpans(text) {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/^\s*(?:我的意思是|我想表达的是|我想表達的是)\s*[:：]/, '')
    .replace(NON_NEGATION_POLITE_SPANS_RE, ' ');
}

export function extractSemanticCategories(text) {
  const normalized = normalizeSemanticText(text);
  const negationSurface = normalizeSemanticText(
    stripNonNegationPoliteSpans(text)
  );
  return {
    negation: matchAllTokens(negationSurface, NEGATION_PATTERN),
    medication: matchAllTokens(normalized, MEDICATION_PATTERN),
    dosage: matchAllTokens(normalized, DOSAGE_PATTERN, canonicalizeAmount),
    time: matchAllTokens(normalized, TIME_PATTERN, canonicalizeAmount),
    personRole: matchAllTokens(normalized, PERSON_ROLE_PATTERN)
  };
}

function listsEqual(a, b) {
  if (a.length !== b.length) return false;
  return a.every((item, index) => item === b[index]);
}

function buildDiffSegments(sourceText, candidateText) {
  const srcChars = Array.from(String(sourceText || ''));
  const candChars = Array.from(String(candidateText || ''));
  const n = srcChars.length;
  const m = candChars.length;

  // Bounded LCS diff for short AAC sentences.
  if (n * m > 16000) {
    return srcChars.join('') === candChars.join('')
      ? [{ type: 'same', text: candChars.join('') }]
      : [
          ...(n ? [{ type: 'removed', text: srcChars.join('') }] : []),
          ...(m ? [{ type: 'added', text: candChars.join('') }] : [])
        ];
  }

  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (srcChars[i] === candChars[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const raw = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (srcChars[i] === candChars[j]) {
      raw.push({ type: 'same', text: srcChars[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: 'removed', text: srcChars[i] });
      i += 1;
    } else {
      raw.push({ type: 'added', text: candChars[j] });
      j += 1;
    }
  }
  while (i < n) {
    raw.push({ type: 'removed', text: srcChars[i] });
    i += 1;
  }
  while (j < m) {
    raw.push({ type: 'added', text: candChars[j] });
    j += 1;
  }

  const merged = [];
  raw.forEach(seg => {
    const prev = merged[merged.length - 1];
    if (prev && prev.type === seg.type) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  });
  return merged;
}

export function analyzeSemanticDiff(sourceText, candidateText) {
  const srcRaw = String(sourceText || '').trim();
  const candRaw = String(candidateText || '').trim();
  if (!srcRaw || !candRaw) {
    return {
      hasMeaningChange: false,
      changedCategories: [],
      categoryLabels: [],
      diffSegments: []
    };
  }
  const source = extractSemanticCategories(srcRaw);
  const candidate = extractSemanticCategories(candRaw);
  const changedCategories = Object.keys(SEMANTIC_DIFF_CATEGORIES).filter(
    key => !listsEqual(source[key], candidate[key])
  );
  return {
    hasMeaningChange: changedCategories.length > 0,
    changedCategories,
    categoryLabels: changedCategories.map(key => SEMANTIC_DIFF_LABELS[key]),
    diffSegments: changedCategories.length
      ? buildDiffSegments(srcRaw, candRaw)
      : []
  };
}

export function shouldApplySuggestionPacket({
  frozen = false,
  requestEpoch,
  currentEpoch
} = {}) {
  return !frozen && requestEpoch === currentEpoch;
}
