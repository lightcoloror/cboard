export const SEMANTIC_DIFF_CATEGORIES = Object.freeze({
  negation: 'negation',
  medication: 'medication',
  dosage: 'dosage',
  time: 'time',
  personRole: 'personRole',
  directionPolarity: 'directionPolarity'
});

export const SEMANTIC_DIFF_LABELS = Object.freeze({
  negation: '否定',
  medication: '用药',
  dosage: '剂量',
  time: '时间',
  personRole: '人称角色',
  directionPolarity: '方向/冷热'
});

// eslint-disable-next-line no-control-regex
const INVISIBLE_CONTROL_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD\u0000-\u001F\u007F]/g;

const NON_NEGATION_POLITE_SPANS_RE = /不好意思|唔好意思|不用客气|不用客氣|没有问题|沒有問題|唔使客气|唔使客氣|唔驶客气|唔駛客氣|不客气|不客氣|不用谢|不用謝|不要紧|不要緊|不碍事|不礙事|没关系|沒關係|没问题|沒問題|没事儿|沒事兒|没事|沒事|对不起|對不起|对唔住|對唔住|唔该晒|唔該晒|唔该你|唔該你|唔紧要|唔緊要|冇问题|冇問題|冇相干|唔该|唔該|冇事|冇嘢|猫咪|貓咪|咪咪|妈咪|媽咪|咪表|咪高峰/gi;
const NEGATION_PATTERN = /唔好|不要|不用|不必|无须|無須|无需|無需|毋須|毋须|沒有|没有|停\s*止|停(?=[药藥服食用])|禁\s*止|避\s*免|拒\s*[绝絕]|[冇沒没別别唔不未無无勿莫忌免非否咪毋]|\b(?:not|no|don['’]t|never)\b/gi;
const MEDICATION_PATTERN = /停药|停藥|停服|停用|拜新同|氯吡格雷|替格瑞洛|阿司匹林|布洛芬|对乙酰氨基酚|對乙醯氨基酚|二甲双胍|二甲雙胍|阿莫西林|青霉素|抗生素|维生素|維生素|胰[岛島]素|氨氯地平|硝苯地平|非洛地平|缬沙坦|纈沙坦|氯沙坦|厄贝沙坦|厄貝沙坦|替米沙坦|奥美沙坦|奧美沙坦|培哚普利|依那普利|贝那普利|貝那普利|卡托普利|美托洛尔|美托洛爾|比索洛尔|比索洛爾|普萘洛尔|普萘洛爾|华法林|華法林|利伐沙班|达比加群|達比加群|阿哌沙班|阿托伐他汀|瑞舒伐他汀|辛伐他汀|普伐他汀|匹伐他汀|依折麦布|他汀|氢氯噻嗪|氫氯噻嗪|呋塞米|螺内酯|螺內酯|吲达帕胺|吲達帕胺|硝酸甘油|单硝酸异山梨酯|地高辛|胺碘酮|格列美脲|格列齐特|格列齊特|格列吡嗪|阿卡波糖|西格列汀|利格列汀|达格列净|達格列淨|恩格列净|恩格列淨|瑞格列奈|吡格列酮|司美格鲁肽|利拉鲁肽|左旋多巴|多巴丝肼|美多芭|普拉克索|丙戊酸钠|丙戊酸鈉|卡马西平|卡馬西平|左乙拉西坦|加巴喷丁|普瑞巴林|氯硝西泮|艾司唑仑|佐匹克隆|唑吡坦|多奈哌齐|美金刚|奥氮平|喹硫平|舍曲林|奥美拉唑|奧美拉唑|雷贝拉唑|雷貝拉唑|泮托拉唑|艾司奥美拉唑|法莫替丁|蒙脱石散|乳果糖|左甲状腺素|优甲乐|優甲樂|甲巯咪唑|别嘌醇|別嘌醇|非布司他|秋水仙碱|秋水仙鹼|头孢|頭孢|左氧氟沙星|阿奇霉素|甲硝唑|地塞米松|泼尼松|潑尼松|甲泼尼龙|沙丁胺醇|布地奈德|氯雷他定|西替利嗪|氯化钾|氯化鉀|叶酸|葉酸|速效救心丸|救心丸|降压药|降壓藥|降糖药|降糖藥|降脂药|降脂藥|抗凝药|抗凝藥|止痛药|止痛藥|退烧药|退燒藥|感冒药|感冒藥|消炎药|消炎藥|安眠药|安眠藥|口服药|口服藥|眼药水|眼藥水|中药|中藥|西药|西藥|钙片|鈣片|药片|藥片|药丸|藥丸|药物|藥物|胶囊|膠囊|處方|处方|剂量|劑量|服用|注射|加量|减量|減量|[药藥]/gi;
const DOSE_UNIT = '(?:毫克|毫[升昇]|微克|克|[μµ]g|mcg|mg|ml|片|粒|顆|颗|滴|錠|锭|單位|单位|杯|碗|口|瓶|次|度|℃|°c)';
const NUMBER_PART = '[+-]?(?:\\d+(?:\\.\\d+)?|[零〇一二兩两俩倆三四五六七八九十廿百千万萬亿億壹贰貳叁參半]+(?:[點点][零〇一二兩两三四五六七八九]+)?)';
const DOSAGE_PATTERN = new RegExp(`(?:加倍|翻倍|双倍|雙倍|减半|減半|照常|加量|减量|減量|${NUMBER_PART}\\s*${DOSE_UNIT})`, 'gi');
const TIME_PATTERN = /今晚|明晚|昨晚|今早|明早|昨早|今夜|明夜|今朝|朝早|晏昼|晏晝|听日|聽日|寻日|尋日|琴日|听晚|聽晚|寻晚|尋晚|琴晚|头先|頭先|一阵间|一陣間|阵间|陣間|一会儿|一會兒|一会|一會|今日|今天|明天|后天|後天|昨天|前天|现在|現在|此刻|马上|馬上|立刻|立即|等一下|等阵|等陣|依家|而家|等会|等會|刚才|剛才|上午|下午|晚上|夜晚|早上|中午|傍晚|半夜|凌晨|夜里|夜裏|饭前|飯前|饭后|飯後|餐前|餐后|餐後|睡前|下周|下週|本周|本週|每周|每週|周[一二三四五六日天]|星期[一二三四五六日天]|\d{1,2}[:：]\d{2}|(?:[0-9一二两兩三四五六七八九十]+(?:点半|點半|[点點](?:\d{1,2}分?)?|小时|小時|分钟|分鐘|秒|天|日))/gi;
const PERSON_ROLE_PATTERN = /⟦p\d+⟧|我们|我們|你们|你們|您们|您們|他们|他們|她们|她們|医生|醫生|护士|護士|家人|家属|家屬|屋企人|护工|護工|阿姨|阿爸|阿妈|阿媽|阿爷|阿爺|阿嫲|阿公|阿婆|爷爷|爺爺|奶奶|外公|外婆|爸爸|妈妈|媽媽|儿子|兒子|女儿|女兒|老公|老婆|老伴|大夫|[我你您他她佢]/gi;

const DIRECTION_POLARITY_MAP = {
  左边: 'side:left',
  左侧: 'side:left',
  左手: 'side:left',
  左脚: 'side:left',
  左腿: 'side:left',
  左臂: 'side:left',
  左肩: 'side:left',
  左脸: 'side:left',
  左眼: 'side:left',
  左耳: 'side:left',
  左半边: 'side:left',
  左半身: 'side:left',
  向左: 'side:left',
  往左: 'side:left',
  右边: 'side:right',
  右侧: 'side:right',
  右手: 'side:right',
  右脚: 'side:right',
  右腿: 'side:right',
  右臂: 'side:right',
  右肩: 'side:right',
  右脸: 'side:right',
  右眼: 'side:right',
  右耳: 'side:right',
  右半边: 'side:right',
  右半身: 'side:right',
  向右: 'side:right',
  往右: 'side:right',
  摇高: 'pos:raise',
  升起: 'pos:raise',
  升高: 'pos:raise',
  抬高: 'pos:raise',
  垫高: 'pos:raise',
  放平: 'pos:lower',
  摇低: 'pos:lower',
  降下: 'pos:lower',
  降低: 'pos:lower',
  放低: 'pos:lower',
  撤掉: 'pos:remove',
  拿掉: 'pos:remove',
  抽掉: 'pos:remove',
  调高: 'adj:up',
  调大: 'adj:up',
  调低: 'adj:down',
  调小: 'adj:down',
  拉起来: 'rail:up',
  拉起: 'rail:up',
  拉好: 'rail:up',
  放下去: 'rail:down',
  放下: 'rail:down',
  盖被子: 'blanket:cover',
  盖好被子: 'blanket:cover',
  掀被子: 'blanket:uncover',
  掀开被子: 'blanket:uncover',
  踢被子: 'blanket:uncover',
  温水: 'temp:warm',
  温开水: 'temp:warm',
  热水: 'temp:hot',
  热开水: 'temp:hot',
  烫水: 'temp:hot',
  好热: 'temp:hot',
  太热: 'temp:hot',
  很热: 'temp:hot',
  有点热: 'temp:hot',
  怕热: 'temp:hot',
  热了: 'temp:hot',
  冷水: 'temp:cold',
  冰水: 'temp:cold',
  凉水: 'temp:cold',
  好冷: 'temp:cold',
  太冷: 'temp:cold',
  很冷: 'temp:cold',
  有点冷: 'temp:cold',
  怕冷: 'temp:cold',
  发冷: 'temp:cold',
  冷了: 'temp:cold',
  关掉: 'switch:off',
  关闭: 'switch:off',
  关上: 'switch:off',
  关空调: 'switch:off',
  关灯: 'switch:off',
  关窗: 'switch:off',
  拉上窗帘: 'switch:off',
  拉上: 'switch:off',
  开大: 'switch:on',
  打开: 'switch:on',
  开启: 'switch:on',
  开空调: 'switch:on',
  开冷: 'switch:on',
  开灯: 'switch:on',
  开窗: 'switch:on',
  拉开窗帘: 'switch:on',
  拉开: 'switch:on'
};

const DIRECTION_POLARITY_PATTERN = new RegExp(
  Object.keys(DIRECTION_POLARITY_MAP)
    .sort((a, b) => b.length - a.length)
    .join('|'),
  'g'
);

const NEGATION_SCOPE_ANCHOR_RE = /(?:两只手|双手|两边|全身|左手|右手|左边|右边|左侧|右侧|左脚|右脚|左腿|右腿|左臂|右臂|左肩|右肩|左脸|右脸|左眼|右眼|胸口|心口|肚子|喉咙|背脊|后背|肩膀|胳膊|膝盖|头|背|脚|手|全都|都)/g;
const NEGATION_AFTER_SPLIT_RE = /(?:左手|右手|左边|右边|左侧|右侧|但是|可是|不过|而是|胸口|心口)/;
const TRAILING_PARTICLE_RE = /[啦呀啊吧呢吗嘛哦喔咯了]+$/g;

const SURFACE_MAP = {
  唔好: '不要',
  唔使: '不用',
  唔驶: '不用',
  唔駛: '不用',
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
  佢话: '他说',
  佢話: '他说',
  医生话: '医生说',
  醫生話: '医生说',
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
  雙倍: '双倍',
  減半: '减半',
  減量: '减量',
  毫克: 'mg',
  毫升: 'ml',
  毫昇: 'ml',
  微克: 'mcg',
  μg: 'mcg',
  µg: 'mcg',
  '℃': '度',
  '°c': '度',
  醫生: '医生',
  護士: '护士',
  家屬: '家人',
  家属: '家人',
  屋企人: '家人',
  護工: '护工',
  阿爸: '爸爸',
  阿妈: '妈妈',
  阿媽: '妈妈',
  媽媽: '妈妈',
  阿爷: '爷爷',
  阿爺: '爷爷',
  爺爺: '爷爷',
  阿嫲: '奶奶',
  兒子: '儿子',
  女兒: '女儿',
  冻水: '冷水',
  凍水: '冷水',
  暖水: '温水',
  溫水: '温水',
  熱水: '热水',
  好冻: '好冷',
  好凍: '好冷',
  太冻: '太冷',
  太凍: '太冷',
  有啲冻: '有点冷',
  有啲凍: '有点冷',
  有啲冷: '有点冷',
  冷气: '空调',
  冷氣: '空调',
  熄咗: '关掉',
  今日: '今天',
  後天: '后天',
  現在: '现在',
  依家: '现在',
  馬上: '马上',
  等陣: '等一下',
  等阵: '等一下',
  一陣間: '等一下',
  一阵间: '等一下',
  陣間: '等一下',
  阵间: '等一下',
  一會兒: '等一下',
  一会儿: '等一下',
  一會: '等一下',
  一会: '等一下',
  而家: '现在',
  等會: '等一下',
  等会: '等一下',
  剛才: '刚才',
  頭先: '刚才',
  头先: '刚才',
  朝早: '早上',
  晏晝: '下午',
  晏昼: '下午',
  夜晚: '晚上',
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
  餐前: '饭前',
  餐后: '饭后',
  餐後: '饭后',
  飯前: '饭前',
  飯後: '饭后',
  週: '周',
  給: '给',
  說: '说',
  壓: '压',
  飯: '饭',
  後: '后',
  醫: '医',
  爺: '爷',
  請: '请',
  頭: '头',
  邊: '边',
  側: '侧',
  腳: '脚',
  臉: '脸',
  溫: '温',
  熱: '热',
  凍: '冻',
  涼: '凉',
  開: '开',
  關: '关',
  氣: '气',
  搖: '摇',
  調: '调',
  墊: '垫',
  蓋: '盖',
  記: '记',
  發: '发',
  舉: '举',
  聽: '听',
  悶: '闷',
  暈: '晕',
  難: '难',
  體: '体',
  來: '来',
  這: '这',
  們: '们',
  對: '对',
  為: '为',
  會: '会',
  過: '过',
  進: '进',
  動: '动',
  經: '经',
  幫: '帮',
  讓: '让',
  從: '从',
  現: '现',
  間: '间',
  還: '还',
  無: '无',
  嗎: '吗',
  媽: '妈',
  燒: '烧'
};

const SURFACE_REGEX = new RegExp(
  Object.keys(SURFACE_MAP)
    .sort((a, b) => b.length - a.length)
    .map(key => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|'),
  'g'
);

const COMPOUND_TIME_MAP = {
  今天早上: '今早',
  明天早上: '明早',
  昨天早上: '昨早',
  今天晚上: '今晚',
  明天晚上: '明晚',
  昨天晚上: '昨晚'
};

const COMPOUND_TIME_REGEX = /今天早上|明天早上|昨天早上|今天晚上|明天晚上|昨天晚上/g;

const CN_DIGIT_VALUES = {
  零: 0,
  〇: 0,
  一: 1,
  壹: 1,
  二: 2,
  两: 2,
  兩: 2,
  俩: 2,
  倆: 2,
  贰: 2,
  貳: 2,
  三: 3,
  叁: 3,
  參: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9
};

const CN_UNIT_VALUES = {
  十: 10,
  廿: 20,
  百: 100,
  千: 1000,
  万: 10000,
  萬: 10000,
  亿: 100000000,
  億: 100000000
};

function stripInvisibleAndControlChars(text) {
  return String(text || '').replace(INVISIBLE_CONTROL_RE, '');
}

function collapseIntraTokenWhitespace(text) {
  return String(text || '')
    .replace(/(\d)\s*\.\s*(\d)/g, '$1.$2')
    .replace(/(\d)\s*[:：]\s*(\d)/g, '$1:$2')
    .replace(
      /(?<=[\u3400-\u9fff\d])\s+(?=[\u3400-\u9fff])|(?<=[\u3400-\u9fff])\s+(?=\d)|(?<=\d)\s+(?=(?:mg|ml|mcg|[μµ]g|°c|℃)\b)/gi,
      ''
    );
}

function normalizeSurfacePreservingClauses(text) {
  return collapseIntraTokenWhitespace(
    stripInvisibleAndControlChars(text)
      .normalize('NFKC')
      .toLowerCase()
      .replace(/^\s*(?:我的意思是|我想表达的是|我想表達的是)\s*[:：]/, '')
  )
    .replace(SURFACE_REGEX, match => SURFACE_MAP[match] || match)
    .replace(COMPOUND_TIME_REGEX, match => COMPOUND_TIME_MAP[match] || match);
}

function normalizeSemanticText(text) {
  return normalizeSurfacePreservingClauses(text)
    .replace(/[，。！？、,!?;；\s]+/g, '')
    .replace(/(?<!\d)\.|\.(?!\d)/g, '')
    .replace(/(?<!\d):|:(?!\d)/g, '');
}

function parseChineseInteger(raw) {
  const str = String(raw || '');
  if (!str) return null;
  let total = 0;
  let section = 0;
  let currentDigit = 0;
  let hasDigit = false;
  for (const ch of str) {
    if (Object.prototype.hasOwnProperty.call(CN_DIGIT_VALUES, ch)) {
      currentDigit = CN_DIGIT_VALUES[ch];
      hasDigit = true;
    } else if (ch === '廿') {
      section += 20;
      currentDigit = 0;
      hasDigit = false;
    } else if (Object.prototype.hasOwnProperty.call(CN_UNIT_VALUES, ch)) {
      const unit = CN_UNIT_VALUES[ch];
      if (unit >= 10000) {
        section = (section + (hasDigit ? currentDigit : 0)) || 1;
        total += section * unit;
        section = 0;
      } else {
        const multiplier = hasDigit ? currentDigit : 1;
        section += multiplier * unit;
      }
      currentDigit = 0;
      hasDigit = false;
    } else {
      return null;
    }
  }
  return total + section + (hasDigit ? currentDigit : 0);
}

function canonicalizeNumberString(num) {
  const str = String(num || '').trim();
  if (!str) return str;
  if (str === '半') return '0.5';
  if (/^[+-]?\d+(?:\.\d+)?$/.test(str)) {
    const parsed = Number(str);
    return Number.isFinite(parsed) ? String(parsed) : str;
  }
  const decimalParts = str.split(/[点點]/);
  if (decimalParts.length === 2) {
    const intVal = decimalParts[0] ? parseChineseInteger(decimalParts[0]) : 0;
    if (intVal === null) return str;
    let frac = '';
    for (const ch of decimalParts[1]) {
      if (!Object.prototype.hasOwnProperty.call(CN_DIGIT_VALUES, ch)) {
        return str;
      }
      frac += String(CN_DIGIT_VALUES[ch]);
    }
    const parsed = Number(`${intVal}.${frac}`);
    return Number.isFinite(parsed) ? String(parsed) : str;
  }
  const intVal = parseChineseInteger(str);
  return intVal !== null ? String(intVal) : str;
}

function canonicalizeAmount(raw) {
  const cleaned = String(raw || '').replace(/\s+/g, '');
  if (/^(?:加倍|翻倍|双倍|减半|照常|加量|减量)$/.test(cleaned)) {
    return cleaned;
  }
  return cleaned.replace(
    new RegExp(`^(${NUMBER_PART})`),
    num => canonicalizeNumberString(num)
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
  return collapseIntraTokenWhitespace(
    stripInvisibleAndControlChars(text)
      .normalize('NFKC')
      .toLowerCase()
      .replace(/^\s*(?:我的意思是|我想表达的是|我想表達的是)\s*[:：]/, '')
  ).replace(NON_NEGATION_POLITE_SPANS_RE, ',');
}

function extractNegationScopes(text) {
  const clauseSurface = stripNonNegationPoliteSpans(text)
    .replace(SURFACE_REGEX, match => SURFACE_MAP[match] || match)
    .replace(COMPOUND_TIME_REGEX, match => COMPOUND_TIME_MAP[match] || match);
  const clauses = clauseSurface
    .split(/[，。！？、,!?;；]+/)
    .map(clause =>
      clause
        .replace(/(?<!\d)\.|\.(?!\d)/g, '')
        .replace(/(?<!\d):|:(?!\d)/g, '')
        .trim()
    )
    .filter(Boolean);

  const scopes = [];
  for (const clause of clauses) {
    const regex = new RegExp(NEGATION_PATTERN.source, NEGATION_PATTERN.flags);
    let prevEnd = 0;
    let match;
    while ((match = regex.exec(clause)) !== null) {
      const token = match[0].replace(/\s+/g, '');
      const before = clause.slice(prevEnd, match.index);
      const anchorMatches = before.match(NEGATION_SCOPE_ANCHOR_RE);
      let subjectAnchor = '';
      if (anchorMatches && anchorMatches.length) {
        const last = anchorMatches[anchorMatches.length - 1];
        const prev =
          anchorMatches.length >= 2
            ? anchorMatches[anchorMatches.length - 2]
            : '';
        subjectAnchor =
          last === '都' && prev && prev !== '都' ? `${prev}${last}` : last;
      }

      const afterStart = match.index + match[0].length;
      let after = clause.slice(afterStart).trim();
      if (after.length > 1) {
        const splitMatch = NEGATION_AFTER_SPLIT_RE.exec(after.slice(1));
        if (splitMatch) {
          after = after.slice(0, splitMatch.index + 1);
        }
      }
      after = after.replace(TRAILING_PARTICLE_RE, '').trim();
      let targetHead = '';
      if (after) {
        const asciiWord = /^[a-z0-9]+/i.exec(after);
        targetHead = asciiWord
          ? asciiWord[0]
          : Array.from(after)
              .slice(0, 2)
              .join('');
      }

      scopes.push(`${subjectAnchor}|${token}|${targetHead}`);
      prevEnd = afterStart;
      if (match[0].length === 0) regex.lastIndex += 1;
    }
  }
  return scopes;
}

export function extractSemanticCategories(text) {
  const normalized = normalizeSemanticText(text);
  return {
    negation: extractNegationScopes(text),
    medication: matchAllTokens(normalized, MEDICATION_PATTERN),
    dosage: matchAllTokens(normalized, DOSAGE_PATTERN, canonicalizeAmount),
    time: matchAllTokens(normalized, TIME_PATTERN, canonicalizeAmount),
    personRole: matchAllTokens(normalized, PERSON_ROLE_PATTERN),
    directionPolarity: matchAllTokens(
      normalized,
      DIRECTION_POLARITY_PATTERN,
      token => DIRECTION_POLARITY_MAP[token] || token
    )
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
