/**
 * src/common/communicationSupport/spokenNumbers.js
 * 图语家 (Tuyujia) - 成年失语症 AAC 口语数字与金额解析器 (修订版 R2)
 */

const DIGIT_MAP = {
  '0': 0,
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  零: 0,
  〇: 0,
  一: 1,
  壹: 1,
  二: 2,
  两: 2,
  兩: 2,
  貳: 2,
  贰: 2,
  三: 3,
  叁: 3,
  參: 3,
  参: 3,
  四: 4,
  肆: 4,
  五: 5,
  伍: 5,
  六: 6,
  陸: 6,
  陆: 6,
  七: 7,
  柒: 7,
  八: 8,
  捌: 8,
  九: 9,
  玖: 9,
  廿: 20,
  卅: 30,
  卌: 40
};

const UNIT_MAP = {
  元: '元',
  块: '元',
  塊: '元',
  蚊: '元',
  个: '个',
  個: '个',
  张: '张',
  張: '张',
  条: '条',
  條: '条',
  双: '双',
  雙: '双',
  盘: '盘',
  盤: '盘',
  对: '对',
  對: '对',
  位: '位',
  件: '件',
  碗: '碗',
  杯: '杯',
  包: '包',
  盒: '盒',
  斤: '斤',
  瓶: '瓶',
  份: '份',
  碟: '碟',
  粒: '粒',
  支: '支',
  本: '本',
  把: '把',
  人: '人',
  扎: '扎',
  紮: '扎',
  兜: '兜',
  捆: '捆',
  棵: '棵',
  颗: '颗',
  顆: '颗',
  只: '只',
  隻: '只',
  袋: '袋',
  筐: '筐',
  串: '串',
  两: '两',
  兩: '两'
};

const CONFLICT_PRICE_PATTERN = /(?:[0-9]+(?:\.[0-9]+)?|[零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖廿卅卌十拾百佰千仟万萬亿億]+(?:[点點.][0-9零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖]+)?)\s*(?:元|块|塊|蚊)\s*(?:(?:第\s*)?[0-9零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖廿卅卌十拾百佰千仟万萬亿億]+\s*(?:个|個|只|隻|本|张|張|份|位|间|間|条|條|桌|台)?\s*(?:号|號|台|樓|楼|度|岁|歲|码|碼|号码|號碼|座|房|室|床|桌|柜|櫃|批|组|組|排)+|(?:号|號|台|樓|楼|度|岁|歲|码|碼|号码|號碼|座|房|室|床|桌|柜|櫃|批|组|組|排)+|(?:\s*(?:号|號|台|蚊))+)/g;

const NEGATIVE_PATTERNS = [
  CONFLICT_PRICE_PATTERN,
  /(?:[-−－﹣负負]|零下)\s*[¥￥$€£]?\s*[0-9零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖廿卅卌十拾百佰千仟万萬亿億.,]+/g,
  /\d+(?:\.\d+)?%\s*(?:折?扣)?/g,
  /[0-9零一二两三四五六七八九点\.]+折/g,
  /第\s*[0-9零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖十拾百佰千仟万萬亿億]+/g,
  /(?:星期|礼拜|周)\s*[一二三四五六日天1-7](?![十百千万萬0-9])/g,
  /(?:[0-9]+|[零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖十拾廿卅卌]+)\s*(?:年|月|日|号|號|秒|岁|歲|楼|樓|度|时|小時|小时|分[钟鐘])/g,
  /[0-9零〇一壹二两兩三四五六七八九十]+\s*分[钟鐘]/g,
  /(?:考|得|拿|扣|赢|輸|输)了?\s*[0-9零一二两三四五六七八九十]+\s*分/g,
  /三角(?:形|板|尺|裤|褲)/g,
  /(?:[0-9零〇一壹二两兩三四五六七八九十]+|几|幾)\s*(?:[只隻]\s*)?蚊\s*(?:咬|叮|飞|飛|打|死|虫|蟲|子|香|怕)/g,
  /[0-9零〇一壹二两兩三四五六七八九十]+\s*[块塊]\s*(?:豆腐|肉|肥肉|瘦肉|五花肉|腊肉|臘肉|烧肉|燒肉|叉烧|叉燒|排骨|骨头|骨頭|鸡|雞|鸭|鴨|鹅|鵝|鱼|魚|牛肉|羊肉|猪肉|豬肉|姜|薑|糖|饼|餅|糕|蛋糕|面包|麵包|瓜|西瓜|布|砖|磚|瓷砖|瓷磚|石|石头|石頭|木|木头|木頭|板|纸|紙|铁|鐵|钢|鋼|玉|金|银|銀|表|錶|手表|手錶|肥皂|香皂|电池|電池|地|田|牌|玻璃|冰|炭|煤|毛巾|抹布|橡皮)/g,
  /(?:[0-9零〇一壹二两兩三四五六七八九十拾廿卅卌百佰千仟]+)\s*[几幾]\s*(?:元|块|塊|蚊|个|個|斤|两|兩|扎|紮|兜|只|隻|把|份|捆|棵|袋|串)?/g,
  /(?:一\s*[两兩]|[两兩]\s*三|三\s*四|三\s*五|四\s*五|五\s*六|六\s*七|七\s*八|八\s*九)\s*[个個只隻斤份件条條袋次天年岁歲张張碗杯瓶盒包扎紮兜捆棵颗顆筐串元块塊蚊]/g,
  /(?:中|英|语|語|作|天|水|公|报|報|正|译|譯|原|论|論|推|网|網)文|文(?:具|件|字|章|明|化|艺|藝|献|獻|物|盲|凭|憑|书|書|档|檔|库|庫|本|稿)|三文[鱼魚]/g,
  /\d{1,2}:\d{2}(?::\d{2})?/g,
  /(?:一共|一起|一齐|一齊|一会|一会儿|一會|一會兒|两旁|兩旁|两边|兩邊|万一|萬一|统一|統一|一般|一直|一心)/g,
  /(?:慢|快|多|少|有|差|好)一[点點]/g
];

function isValidChineseNumber(str) {
  if (!str) return false;
  if (/^\d{1,3}(,\d{3})+$/.test(str) || /^\d+$/.test(str)) return true;
  const validChars =
    '0123456789零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖廿卅卌十拾百佰千仟万萬亿億';
  for (const ch of str) if (!validChars.includes(ch)) return false;
  if (/\d/.test(str) || /[亿億]/.test(str)) return false;
  if (/[一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖]{2}/.test(str))
    return false;
  if (/([十拾百佰千仟万萬亿億])\1/.test(str)) return false;
  if (/([一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖廿卅卌])\1/.test(str))
    return false;
  if (/[廿卅卌][十拾百佰千仟万萬亿億]/.test(str)) return false;
  if (
    /[百佰千仟万萬亿億][0-9一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖]{2,}/.test(
      str
    )
  )
    return false;
  if (/[十拾][百佰千仟]/.test(str) || /[百佰][千仟]/.test(str)) return false;
  return true;
}

function parseChineseInteger(str) {
  if (!str) return 0;
  str = String(str)
    .trim()
    .replace(/,/g, '');
  if (/^\d+$/.test(str)) return parseInt(str, 10);

  let total = 0,
    section = 0,
    current = 0,
    lastMultiplier = 0,
    hasZeroAfterMul = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch in DIGIT_MAP) {
      const val = DIGIT_MAP[ch];
      if (val === 0) hasZeroAfterMul = true;
      else if (val === 20 || val === 30 || val === 40) current = val;
      else if (current >= 20 && current < 50 && val >= 1 && val <= 9)
        current += val;
      else current = val;
    } else if (ch === '十' || ch === '拾') {
      if (current === 0) current = 1;
      section += current * 10;
      current = 0;
      lastMultiplier = 10;
      hasZeroAfterMul = false;
    } else if (ch === '百' || ch === '佰') {
      if (current === 0) current = 1;
      section += current * 100;
      current = 0;
      lastMultiplier = 100;
      hasZeroAfterMul = false;
    } else if (ch === '千' || ch === '仟') {
      if (current === 0) current = 1;
      section += current * 1000;
      current = 0;
      lastMultiplier = 1000;
      hasZeroAfterMul = false;
    } else if (ch === '万' || ch === '萬') {
      section = (section + current) * 10000;
      total += section;
      section = 0;
      current = 0;
      lastMultiplier = 10000;
      hasZeroAfterMul = false;
    } else if (ch === '亿' || ch === '億') {
      section = (section + current) * 100000000;
      total += section;
      section = 0;
      current = 0;
      lastMultiplier = 100000000;
      hasZeroAfterMul = false;
    }
  }
  if (current > 0 && lastMultiplier >= 100 && !hasZeroAfterMul) {
    section += current * (lastMultiplier / 10);
    current = 0;
  }
  return total + section + current;
}

function parseChineseNumber(str) {
  if (!str) return 0;
  str = String(str).trim();
  const clean = str.replace(/,/g, '');
  if (/^\d+(\.\d+)?$/.test(clean)) return parseFloat(clean);
  if (/[点點.]/.test(str)) {
    const parts = str.split(/[点點.]/);
    const intVal = parseChineseInteger(parts[0]);
    let decStr = '';
    for (const ch of parts[1] || '') {
      if (ch in DIGIT_MAP) decStr += DIGIT_MAP[ch];
      else if (/\d/.test(ch)) decStr += ch;
    }
    return parseFloat(`${intVal}.${decStr || '0'}`);
  }
  return parseChineseInteger(str);
}

function formatCents(cents) {
  cents = Math.round(cents);
  if (cents % 100 === 0) return String(cents / 100);
  if (cents % 10 === 0) return (cents / 100).toFixed(1);
  return (cents / 100).toFixed(2);
}

function formatNumber(num) {
  if (Number.isInteger(num)) return String(num);
  const str = String(num);
  return str.includes('.')
    ? str.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '')
    : str;
}

function isValidThousandsFormat(str) {
  if (!str) return false;
  if (str.includes(',')) return /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(str);
  return true;
}

export function extractSpokenNumbers(rawText) {
  if (!rawText || typeof rawText !== 'string' || rawText.length > 1000)
    return [];
  // Keep spoken phrase boundaries distinct from the comma inside a price.
  const text = rawText
    .replace(
      /(^|[^0-9０-９])([0-9０-９]{1,3}(?:[，,][0-9０-９]{3})+)(?![0-9０-９])/g,
      (_, boundary, number) => boundary + number.replace(/，/g, ',')
    )
    .replace(/，/g, '、')
    .normalize('NFKC');

  let hasConflict = false;
  const isBlocked = new Array(text.length).fill(false);
  for (const pattern of NEGATIVE_PATTERNS) {
    pattern.lastIndex = 0;
    let m;
    while ((m = pattern.exec(text)) !== null) {
      if (pattern === CONFLICT_PRICE_PATTERN) hasConflict = true;
      for (let i = m.index; i < m.index + m[0].length; i++) isBlocked[i] = true;
    }
  }

  const candidates = [];
  function add(startIndex, endIndex, value, unit, priority) {
    for (let i = startIndex; i < endIndex; i++) if (isBlocked[i]) return;
    if (!Number.isFinite(Number(value)) || Math.abs(Number(value)) > 1e12)
      return;
    if (
      startIndex > 0 &&
      /\d/.test(text[startIndex]) &&
      /\d/.test(text[startIndex - 1])
    )
      return;
    if (
      endIndex < text.length &&
      /\d/.test(text[endIndex - 1]) &&
      /\d/.test(text[endIndex])
    )
      return;
    if (text[startIndex - 1] === '.' && /\d/.test(text[startIndex - 2] || ''))
      return;
    if (text[endIndex] === '.' && /\d/.test(text[endIndex + 1] || '')) return;
    if (text[startIndex - 1] === ',' && /\d/.test(text[startIndex - 2] || ''))
      return;
    if (
      text[endIndex] === ',' &&
      /\d/.test(text[endIndex + 1] || '') &&
      /\d$/.test(text.slice(startIndex, endIndex))
    )
      return;
    candidates.push({
      startIndex,
      endIndex,
      value: String(value),
      unit,
      priority
    });
  }

  const D = '[0-9零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖]';
  const D_CHN = '[零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖]';
  const D19 = '[1-9一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖]';
  const N =
    '(?:[0-9]+(?:,[0-9]+)*|[零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖廿卅卌十拾百佰千仟万萬亿億]+)';
  const N_ASCII = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)';
  const N_CHN =
    '[零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖廿卅卌十拾百佰千仟万萬亿億]+';
  const U_CUR = '(?:元|块|塊|蚊)';
  const U_WEN_SAFE =
    '文(?!(?:具|件|字|章|明|化|艺|藝|献|獻|物|学|學|库|庫|档|檔|本|盲|案|法|体|體|风|風|凭|憑|书|書|言|词|詞|句|段|集|选|選|摘|稿|表|告|娱|娛|教|雅|静|靜|弱|青|科|史|不值|鱼|魚))';
  const U_CUR_WITH_WEN = `(?:${U_CUR}|${U_WEN_SAFE})`;
  const U_QTY =
    '(?:个|個|位|件|碗|杯|张|張|包|盒|斤|支|瓶|份|盘|盤|本|条|條|双|雙|对|對|把|粒|碟|人|扎|紮|兜|捆|棵|颗|顆|只|隻|袋|筐|串)';
  const STOP_DIME =
    '(?![元块塊蚊角毛毫人位件个個只隻碗杯张張包盒斤支瓶份盘盤本体条條双雙对對把粒碟头部辆輛台群扎紮兜捆棵颗顆袋筐串两兩点點号號岁歲月日年\\d])';
  const NUM_UNIT_PAT = `(?:${N_ASCII}\\s*\\.\\s*\\d+|(?:${N_CHN}|\\d+)\\s*[点點]\\s*(?:${D_CHN}+|\\d+)|${N})`;

  // 1. 货币前缀符号保留 (¥31.80, $15.5)
  const rPrefixCur = /([¥￥$€£])\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?/g;
  let m;
  while ((m = rPrefixCur.exec(text)) !== null) {
    if (!isValidThousandsFormat(m[2])) continue;
    const sym = m[1] === '￥' ? '¥' : m[1];
    const val = m[3]
      ? formatNumber(parseFloat(`${m[2].replace(/,/g, '')}.${m[3]}`))
      : m[2].replace(/,/g, '');
    add(m.index, m.index + m[0].length, val, sym, 12);
  }

  // 2. 货币单位 + 半 (三塊半, 两块半, 十五个半, 七文半; 若后接斤/两/克等物量词则留给半斤等规则)
  const rCurHalf = new RegExp(
    `(${N})\\s*(?:${U_CUR_WITH_WEN}|[个個](?![人位件只隻碗杯张張包盒斤支瓶份盘盤本体条條双雙对對把粒碟头部辆輛台群点點号號岁歲月日年钟鐘]))\\s*半(?!\\s*(?:${U_QTY}|两|兩|克|公斤|千克|只|隻|片))`,
    'g'
  );
  while ((m = rCurHalf.exec(text)) !== null) {
    if (!isValidChineseNumber(m[1]) || !isValidThousandsFormat(m[1])) continue;
    add(
      m.index,
      m.index + m[0].length,
      formatNumber(parseChineseNumber(m[1]) + 0.5),
      '元',
      10
    );
  }

  // 2b. 半 + 货币单位 (半蚊, 半块钱)
  const rCurHalfOnly = /(?<![0-9零〇一壹二两兩三四五六七八九十拾廿卅卌百佰千仟万萬])半\s*(?:元|块|塊|蚊)(?:钱|錢)?/g;
  while ((m = rCurHalfOnly.exec(text)) !== null) {
    add(m.index, m.index + m[0].length, '0.5', '元', 10);
  }

  // 3. 货币单位 + 角/毛/毫 (+ 分/仙/鲜/先，含口语省略“分”字如 一块二毛五 / 九块九毛九)
  const rCurDimeCent = new RegExp(
    `(${N})\\s*${U_CUR_WITH_WEN}\\s*(?:零\\s*)?(${D})\\s*(?:角|毛|毫|豪(?=子))(?:(?:\\s*(${D})\\s*[分仙鲜先](?![钟鐘]))|(?:\\s*(${D19})(?!\\s*(?:${U_QTY}|两|兩|片|号|號|钟|鐘|点|點|分|秒|\\d))))?`,
    'g'
  );
  while ((m = rCurDimeCent.exec(text)) !== null) {
    if (!isValidChineseNumber(m[1]) || !isValidThousandsFormat(m[1])) continue;
    const centDigit = m[3] || m[4];
    const cents =
      parseChineseNumber(m[1]) * 100 +
      (DIGIT_MAP[m[2]] || 0) * 10 +
      (centDigit ? DIGIT_MAP[centDigit] || 0 : 0);
    add(m.index, m.index + m[0].length, formatCents(cents), '元', 9);
  }

  // 3b. 独立角/毛/毫报价 (五毫子, 五毛钱, 八毫, 两毛五)
  const rDimeOnly = new RegExp(
    `(${D19})\\s*(?:角(?!度|落|色|逐|楼|樓|标|標|钢|鋼|铁|鐵|膜|质|質|弓|斗|鬥)|毛(?!巾|衣|病|笔|筆|豆|驴|驢|竹|发|髮|线|線|毯|孔|刺|虫|蟲|球|刷)|毫|豪(?=子))(?:子|钱|錢)?(?:\\s*(${D19})(?:\\s*[分仙鲜先](?![钟鐘]))?)?`,
    'g'
  );
  while ((m = rDimeOnly.exec(text)) !== null) {
    const cents =
      (DIGIT_MAP[m[1]] || 0) * 10 + (m[2] ? DIGIT_MAP[m[2]] || 0 : 0);
    add(m.index, m.index + m[0].length, formatCents(cents), '元', 8);
  }

  // 4. 货币单位 + 零几分 / 零几 (三元零五分, 1元5分, 两蚊零五, 15块05)
  const rCurZeroCent = new RegExp(
    `(${N})\\s*${U_CUR_WITH_WEN}\\s*(?:(?:零\\s*)?(${D})\\s*[分仙鲜先](?![钟鐘])|(?:零|0)\\s*(${D19})(?!\\s*(?:角|毛|毫|豪|${U_QTY}|两|兩|片|号|號|十|拾|百|佰|千|仟|万|萬|\\d)))`,
    'g'
  );
  while ((m = rCurZeroCent.exec(text)) !== null) {
    if (!isValidChineseNumber(m[1]) || !isValidThousandsFormat(m[1])) continue;
    const centDigit = m[2] || m[3];
    const cents = parseChineseNumber(m[1]) * 100 + (DIGIT_MAP[centDigit] || 0);
    add(m.index, m.index + m[0].length, formatCents(cents), '元', 9);
  }

  // 4b. 货币单位 + 两位数角分省略 (1块50 -> 1.5, 10块50 -> 10.5, 12块80 -> 12.8; 排除后接量词如 10块50个)
  const rCurTwoDigitCent = new RegExp(
    `(${N})\\s*${U_CUR_WITH_WEN}\\s*(0[5-9]|[1-9]\\d)(?![\\d.]|\\s*(?:${U_QTY}|两|兩|克|公斤|千克|片|号|號|角|毛|毫|豪|分|仙|鲜|先|元|块|塊|蚊|文|岁|歲|年|月|日|点|點|时|小時|小时|分钟|分鐘|秒|%|折|倍|名|位|届|屆|级|級|层|層|楼|樓|座|排|码|碼|台|架|辆|輛|条|條))`,
    'g'
  );
  while ((m = rCurTwoDigitCent.exec(text)) !== null) {
    if (!isValidChineseNumber(m[1]) || !isValidThousandsFormat(m[1])) continue;
    const cents = parseChineseNumber(m[1]) * 100 + parseInt(m[2], 10);
    add(m.index, m.index + m[0].length, formatCents(cents), '元', 9);
  }

  // 5. 货币口语省略 (十二块五, 三蚊五, 两个五, 三个八, 十二文八)
  // A counter after the digit can start a separate quantity, as in a price per slice.
  const rCurShort = new RegExp(
    `(${N})\\s*(?:${U_CUR_WITH_WEN}|[个個](?![人位件只隻碗杯张張包盒斤支瓶份盘盤本体条條双雙对對把粒碟头部辆輛台群扎紮兜捆棵颗顆袋筐串点點号號岁歲月日年钟鐘]))\\s*(${D19})${STOP_DIME}(?!\\s*(?:${U_QTY}|两|兩|片|号|號))`,
    'g'
  );
  while ((m = rCurShort.exec(text)) !== null) {
    if (!isValidChineseNumber(m[1]) || !isValidThousandsFormat(m[1])) continue;
    const cents = parseChineseNumber(m[1]) * 100 + (DIGIT_MAP[m[2]] || 0) * 10;
    add(m.index, m.index + m[0].length, formatCents(cents), '元', 8);
  }

  // 5b. 粤语「蚊」高噪同音误识为「弯」(七弯半 -> 7.5元, 十二弯八 -> 12.8元; 严格排除道路拐弯语境)
  const rCurWan = new RegExp(
    `(${N})\\s*[弯彎]\\s*(?:(半)(?!\\s*(?:${U_QTY}|两|兩|克|公斤|千克|只|隻|片|道|路|口))|(${D19})${STOP_DIME}(?!\\s*(?:${U_QTY}|两|兩|片|号|號|道|路|头|頭|腰|弓|曲|角|度|处|處|口)))`,
    'g'
  );
  while ((m = rCurWan.exec(text)) !== null) {
    if (!isValidChineseNumber(m[1]) || !isValidThousandsFormat(m[1])) continue;
    const prefix = text.slice(Math.max(0, m.index - 4), m.index);
    if (
      /(?:转|轉|拐|绕|繞|过|過|大|小|急|左|右|弯|彎)[了过過个個道]?\s*$/.test(
        prefix
      )
    )
      continue;
    const baseCents = parseChineseNumber(m[1]) * 100;
    const extraCents = m[2] ? 50 : (DIGIT_MAP[m[3]] || 0) * 10;
    add(
      m.index,
      m.index + m[0].length,
      formatCents(baseCents + extraCents),
      '元',
      9
    );
  }

  // 6. 标准货币 (港幣20.5元, 3,500元, 一百二元, 廿三蚊, 十五文, 五文钱, 八文鸡)
  const rCurStd = new RegExp(
    `(${NUM_UNIT_PAT})\\s*(?:${U_CUR}|${U_WEN_SAFE}(?:\\s*(?:钱|錢|鸡|雞))?)(?!\\s*(?:(?:第\\s*)?[0-9零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖廿卅卌十拾百佰千仟万萬亿億]+\\s*(?:个|個|只|隻|本|张|張|份|位|间|間|条|條|桌|台)?\\s*(?:号|號|台|樓|楼|度|岁|歲|码|碼)|(?:号|號|台|樓|楼|度|岁|歲|码|碼)|(?:号|號|台|蚊)))`,
    'g'
  );
  while ((m = rCurStd.exec(text)) !== null) {
    const integer = m[1].split(/[点點.]/)[0].trim();
    if (!isValidChineseNumber(integer) || !isValidThousandsFormat(m[1]))
      continue;
    add(
      m.index,
      m.index + m[0].length,
      formatNumber(parseChineseNumber(m[1])),
      '元',
      7
    );
  }

  // 7. 物量词 + 半 (兩個半, 两件半)
  const rQtyHalf = new RegExp(`(${N})\\s*${U_QTY}\\s*半`, 'g');
  while ((m = rQtyHalf.exec(text)) !== null) {
    if (!isValidChineseNumber(m[1]) || !isValidThousandsFormat(m[1])) {
      if (m[1].length > 1) rQtyHalf.lastIndex = m.index + 1;
      continue;
    }
    const matchedUnit = m[0]
      .slice(m[1].length)
      .replace(/\s/g, '')
      .replace('半', '');
    const u = UNIT_MAP[matchedUnit] || matchedUnit;
    if (
      u === '个' &&
      /^\s*(?:斤|两|兩|克|公斤|千克)/.test(text.slice(m.index + m[0].length))
    ) {
      continue;
    }
    add(
      m.index,
      m.index + m[0].length,
      formatNumber(parseChineseNumber(m[1]) + 0.5),
      u,
      5
    );
  }

  // 8. 半 + 物量词 (半碗, 半个)
  const rQtyHalfOnly = new RegExp(`半\\s*${U_QTY}`, 'g');
  while ((m = rQtyHalfOnly.exec(text)) !== null) {
    const rawU = m[0].replace(/半|\s/g, '');
    const u = UNIT_MAP[rawU] || rawU;
    add(m.index, m.index + m[0].length, '0.5', u, 5);
  }

  // 9. 标准物量词 (两位, 兩件, 五人, 2件)
  const rQtyStd = new RegExp(`(${NUM_UNIT_PAT})\\s*${U_QTY}`, 'g');
  while ((m = rQtyStd.exec(text)) !== null) {
    const intPart = m[1].split(/[点點.]/)[0].trim();
    if (!isValidChineseNumber(intPart) || !isValidThousandsFormat(m[1])) {
      // Avoid swallowing cross-boundary sequences like "八块[五一]斤" -> step forward cleanly.
      if (m[1].length > 1) rQtyStd.lastIndex = m.index + 1;
      continue;
    }
    const rawU = text
      .slice(m.index + m[1].length, m.index + m[0].length)
      .trim();
    const u = UNIT_MAP[rawU] || rawU;
    add(
      m.index,
      m.index + m[0].length,
      formatNumber(parseChineseNumber(m[1])),
      u,
      4
    );
  }

  // 9b. 重量单位 "两/兩" (一两, 三两, 四两; 避免误切 "两斤"/"两三蚊")
  const rQtyLiang = new RegExp(
    `(${NUM_UNIT_PAT})\\s*([两兩])(?!\\s*(?:${U_QTY}|${U_CUR}|下|边|邊|旁|次|遍|天|年|月|日|点|點|分|秒|万|萬|千|仟|百|佰|十|拾|三|四|五|六|七|八|九|块|塊))`,
    'g'
  );
  while ((m = rQtyLiang.exec(text)) !== null) {
    const intPart = m[1].split(/[点點.]/)[0].trim();
    if (!isValidChineseNumber(intPart) || !isValidThousandsFormat(m[1])) {
      if (m[1].length > 1) rQtyLiang.lastIndex = m.index + 1;
      continue;
    }
    add(
      m.index,
      m.index + m[0].length,
      formatNumber(parseChineseNumber(m[1])),
      '两',
      4
    );
  }

  // 10. 无量词纯小数 (九點五, 12.5)
  // 10a. ASCII 标准小数 (如 12.5): 小数位必须为同构纯数字 \d+，避免吞噬后续中文数词（如 12.5一片 误并为 12.51）
  const rAsciiDec = new RegExp(
    `(${N_ASCII})\\s*\\.\\s*(\\d+)${STOP_DIME}`,
    'g'
  );
  while ((m = rAsciiDec.exec(text)) !== null) {
    if (!isValidThousandsFormat(m[1])) continue;
    add(
      m.index,
      m.index + m[0].length,
      formatNumber(parseFloat(`${m[1].replace(/,/g, '')}.${m[2]}`)),
      '',
      3
    );
  }
  // 10b. 中文逐字小数 (如 九點五, 三点五)
  const rChnDec = new RegExp(
    `(${N_CHN}|\\d+)\\s*[点點]\\s*(${D_CHN}+|\\d+)${STOP_DIME}`,
    'g'
  );
  while ((m = rChnDec.exec(text)) !== null) {
    const intPart = m[1].trim();
    if (!isValidChineseNumber(intPart) || !isValidThousandsFormat(intPart))
      continue;
    add(
      m.index,
      m.index + m[0].length,
      formatNumber(parseChineseNumber(`${m[1]}.${m[2]}`)),
      '',
      3
    );
  }

  // 11. 纯数字无单位 (总共23, 二十三, 23, 一亿两千万)
  const rPureNum = new RegExp(
    `(${N})${STOP_DIME}(?![年月日号號岁歲分折:零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖廿卅卌十拾百佰千仟万萬亿億])`,
    'g'
  );
  while ((m = rPureNum.exec(text)) !== null) {
    const rawStr = m[1].trim();
    if (!isValidChineseNumber(rawStr) || !isValidThousandsFormat(rawStr))
      continue;
    if (/^[十百千万萬亿億]+$/.test(rawStr) && rawStr !== '十') continue;
    const val = parseChineseNumber(rawStr);
    const standalone = text.replace(/[。！？.!?\s]/g, '') === rawStr;
    const priceCue = /(?:一共|总共|總共|合计|合計|价格|價格|要价|要價|埋单|埋單)\s*$/.test(
      text.slice(0, m.index)
    );
    if (
      /^\d+$/.test(rawStr) ||
      rawStr.length >= 2 ||
      val >= 10 ||
      standalone ||
      priceCue
    ) {
      add(m.index, m.index + m[0].length, formatNumber(val), '', 2);
    }
  }

  candidates.sort(
    (a, b) =>
      a.startIndex - b.startIndex ||
      b.priority - a.priority ||
      b.endIndex - b.startIndex - (a.endIndex - a.startIndex)
  );
  const resolved = [];
  for (const cand of candidates) {
    if (
      !resolved.some(
        ex =>
          Math.max(cand.startIndex, ex.startIndex) <
          Math.min(cand.endIndex, ex.endIndex)
      )
    ) {
      resolved.push(cand);
    }
  }
  resolved.sort((a, b) => a.startIndex - b.startIndex);
  const output = resolved.map(item => ({ value: item.value, unit: item.unit }));
  if (hasConflict) output.hasConflict = true;
  return output;
}

export default extractSpokenNumbers;
