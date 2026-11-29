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
  人: '人'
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
  /(?:[0-9零〇一壹二两兩三四五六七八九十]+|几|幾)\s*蚊\s*(?:咬|叮|飞|飛|打|死|虫|蟲|子|香|怕)/g,
  /[0-9零〇一壹二两兩三四五六七八九十]+\s*[块塊](?!\s*(?:谢谢|謝謝|就行|就好|左右|起步|起售|啊|呀|啦|喎|咯))(?=\s*[^\d\s零〇一二两兩三四五六七八九半钱錢，。！？、,.!?；;:：])/g,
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
    if (startIndex > 0 && /[\d]/.test(text[startIndex - 1])) return;
    if (endIndex < text.length && /[\d]/.test(text[endIndex])) return;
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
  const U_QTY =
    '(?:个|個|位|件|碗|杯|张|張|包|盒|斤|支|瓶|份|盘|盤|本|条|條|双|雙|对|對|把|粒|碟|人)';
  const STOP_DIME =
    '(?![元块塊蚊角毛毫分人位件个個只隻碗杯张張包盒斤支瓶份盘盤本体条條双雙对對把粒碟头部辆輛台群点點号號岁歲月日年\\d])';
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

  // 2. 货币单位 + 半 (三塊半, 两块半, 十五个半)
  const rCurHalf = new RegExp(
    `(${N})\\s*(?:${U_CUR}|[个個](?![人位件只隻碗杯张張包盒斤支瓶份盘盤本体条條双雙对對把粒碟头部辆輛台群点點号號岁歲月日年钟鐘]))\\s*半`,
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

  // 3. 货币单位 + 角/毛/毫 (+ 分/仙/鲜/先) (三蚊五毫, 三蚊五毫六仙)
  const rCurDimeCent = new RegExp(
    `(${N})\\s*${U_CUR}\\s*(?:零\\s*)?(${D})\\s*(?:角|毛|毫)(?:\\s*(${D})\\s*[分仙鲜先](?![钟鐘]))?`,
    'g'
  );
  while ((m = rCurDimeCent.exec(text)) !== null) {
    if (!isValidChineseNumber(m[1]) || !isValidThousandsFormat(m[1])) continue;
    const cents =
      parseChineseNumber(m[1]) * 100 +
      (DIGIT_MAP[m[2]] || 0) * 10 +
      (m[3] ? DIGIT_MAP[m[3]] || 0 : 0);
    add(m.index, m.index + m[0].length, formatCents(cents), '元', 9);
  }

  // 4. 货币单位 + 零几分 / 几分 (三元零五分, 1元5分)
  const rCurZeroCent = new RegExp(
    `(${N})\\s*${U_CUR}\\s*(?:零\\s*)?(${D})\\s*[分仙鲜先](?![钟鐘])`,
    'g'
  );
  while ((m = rCurZeroCent.exec(text)) !== null) {
    if (!isValidChineseNumber(m[1]) || !isValidThousandsFormat(m[1])) continue;
    const cents = parseChineseNumber(m[1]) * 100 + (DIGIT_MAP[m[2]] || 0);
    add(m.index, m.index + m[0].length, formatCents(cents), '元', 9);
  }

  // 5. 货币口语省略 (十二块五, 三蚊五, 两个五, 三个八)
  // A counter after the digit can start a separate quantity, as in a price per slice.
  const rCurShort = new RegExp(
    `(${N})\\s*(?:${U_CUR}|[个個](?![人位件只隻碗杯张張包盒斤支瓶份盘盤本体条條双雙对對把粒碟头部辆輛台群点點号號岁歲月日年钟鐘]))\\s*(${D19})${STOP_DIME}(?!\\s*(?:${U_QTY}|片|号|號))`,
    'g'
  );
  while ((m = rCurShort.exec(text)) !== null) {
    if (!isValidChineseNumber(m[1]) || !isValidThousandsFormat(m[1])) continue;
    const cents = parseChineseNumber(m[1]) * 100 + (DIGIT_MAP[m[2]] || 0) * 10;
    add(m.index, m.index + m[0].length, formatCents(cents), '元', 8);
  }

  // 6. 标准货币 (港幣20.5元, 3,500元, 一百二元, 廿三蚊, 三元五元)
  const rCurStd = new RegExp(
    `(${NUM_UNIT_PAT})\\s*${U_CUR}(?!\\s*(?:(?:第\\s*)?[0-9零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖廿卅卌十拾百佰千仟万萬亿億]+\\s*(?:个|個|只|隻|本|张|張|份|位|间|間|条|條|桌|台)?\\s*(?:号|號|台|樓|楼|度|岁|歲|码|碼)|(?:号|號|台|樓|楼|度|岁|歲|码|碼)|(?:号|號|台|蚊)))`,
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
    if (!isValidChineseNumber(m[1]) || !isValidThousandsFormat(m[1])) continue;
    const matchedUnit = m[0]
      .slice(m[1].length)
      .replace(/\s/g, '')
      .replace('半', '');
    const u = UNIT_MAP[matchedUnit] || matchedUnit;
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
    if (
      !isValidChineseNumber(m[1].split(/[点點.]/)[0].trim()) ||
      !isValidThousandsFormat(m[1])
    )
      continue;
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
