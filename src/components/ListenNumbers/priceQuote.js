import { extractSpokenNumbers } from '../../common/communicationSupport/spokenNumbers';

const totalCue = /(?:一共|总共|總共|合计|合計|总价|總價|埋[单單])/;
const correctionCue = /(?:不对|不對|说错了|說錯了|講錯咗|不是|唔係)/;
const moneyUnits = ['元', '¥', '$', '€', '£', '港元', '美元'];
const perUnits = ['斤', '公斤', '千克', '两', '个', '只', '件', '份'];
const perUnitMap = {
  個: '个',
  隻: '只',
  兩: '两'
};
const quoteVerbCue = /(?:卖|賣|算你|算|收你|收|给|給|要|只要|就是|这个|這個|这件|這件|那件|那个|那個)/;
const questionSkipPattern = /(?:多少钱|多少錢|几多钱|幾多錢|几钱|幾錢|贵不贵|貴不貴|行不行|好不好|是不是|要不要|可以吗|可以嗎|对不对|對不對|(?:吗|嗎|呢)[？?]?$)/;
const changeReturnPattern = /^(?:找[你回零给給]?|退[你回给給]?|少收|补[你回给給]?)\s*[¥￥$€£]?\s*[零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖廿卅卌十拾百佰千仟万萬\d.,]+/;

const PROMO_PHRASE_PATTERN = /厂家直销|廠家直銷|大王一品|欢迎(?:新老)?(?:朋友|顾客|客户|光临)|歡迎(?:新老)?(?:朋友|顧客|客戶|光臨)|前来选购|前來選購|全场(?:服装|商品|所有)?[^，,。；;]{0,8}(?:元|块|塊|蚊|折)|全場(?:服裝|商品|所有)?[^，,。；;]{0,8}(?:元|块|塊|蚊|折)|(?:多|百|千)种商品|多種商品|(?:一|1)元抢购|(?:一|1)元搶購|抢购|搶購|清仓|清倉|甩卖|甩賣|跳楼价|跳樓價|亏本|虧本|再次降价|再次降價|最后两[天桌]|最後兩[天桌]|(?:五|5|[一二三四五六七八九\d])折起|特价促销|特價促銷|限时特惠|限時特惠/;

const priceNumber = item => !item.unit || moneyUnits.includes(item.unit);

const oneAmount = text => {
  const items = extractSpokenNumbers(text.trim());
  return items.length === 1 && priceNumber(items[0]) ? items[0] : null;
};

function normalizePriceText(text) {
  return String(text || '')
    .normalize('NFKC')
    .replace(/([一二两兩三四五六七八九十廿卅\d])(?:万|萬|弯|彎)半/g, '$1蚊半');
}

function normalizeForSignature(text) {
  return normalizePriceText(text)
    .replace(/[\s,，、。；;！!？?"'“”‘’()（）:：]+/g, '')
    .replace(/^(?:厂家直销|廠家直銷)/, '');
}

function extractPromoSignatures(text) {
  const normalized = normalizePriceText(text);
  const signatures = new Set();
  const fullNorm = normalizeForSignature(normalized);
  if (fullNorm.length >= 6) signatures.add(fullNorm);

  const clauses = normalized
    .split(/[,，、。；;！!？?]+/)
    .map(part => normalizeForSignature(part))
    .filter(part => part.length >= 6);
  for (const clause of clauses) signatures.add(clause);

  const pairRegex = /([\u4e00-\u9fff]{2,8}?)\s*(\d+(?:\.\d+)?)\s*(?:元|块|塊|蚊|文)(?:\s*([1-9]))?/g;
  let match;
  while ((match = pairRegex.exec(normalized)) !== null) {
    const product = match[1].replace(/^(?:厂家直销|廠家直銷)/, '');
    const price = match[3] ? `${match[2]}.${match[3]}` : match[2];
    if (product.length >= 2) signatures.add(`pair:${product}:${price}`);
  }
  return Array.from(signatures);
}

function collectDistinctPrices(text) {
  const prices = new Set();
  const items = extractSpokenNumbers(text);
  for (const item of items) {
    if (moneyUnits.includes(item.unit))
      prices.add(`${item.unit}:${item.value}`);
  }
  const bareUnitPrice = /(?:^|[^\d元块塊蚊文.])(\d+(?:\.\d+)?)\s*(?:一|每)(?:斤|公斤|千克|两|个|只|份)/g;
  let match;
  while ((match = bareUnitPrice.exec(text)) !== null) {
    const val = match[1];
    if (!prices.has(`元:${val}`)) prices.add(`元:${val}`);
  }
  return prices;
}

export function detectPromoBroadcast(text, options = {}) {
  if (!text || typeof text !== 'string') {
    return { isPromo: false, reason: null, signatures: [] };
  }
  const {
    promoSignatures = [],
    now = Date.now(),
    isPriceQuestion = true
  } = options;
  const normalized = normalizePriceText(text);
  const signatures = extractPromoSignatures(normalized);

  if (PROMO_PHRASE_PATTERN.test(normalized)) {
    return { isPromo: true, reason: '命中循环促销广告话术', signatures };
  }

  if (
    isPriceQuestion &&
    !totalCue.test(normalized) &&
    !correctionCue.test(normalized)
  ) {
    const distinctPrices = collectDistinctPrices(normalized);
    if (distinctPrices.size >= 3) {
      return {
        isPromo: true,
        reason: '单句包含多品连报促销价格',
        signatures
      };
    }
  }

  if (Array.isArray(promoSignatures) && promoSignatures.length > 0) {
    const activeEntries = promoSignatures
      .filter(entry => {
        if (typeof entry === 'string') return Boolean(entry);
        return (
          entry &&
          entry.signature &&
          (entry.expiresAt == null || entry.expiresAt > now)
        );
      })
      .map(entry => (typeof entry === 'string' ? entry : entry.signature));

    const fragNorm = normalizeForSignature(normalized);
    const fragClauses = normalized
      .split(/[,，、。；;！!？?]+/)
      .map(part => normalizeForSignature(part))
      .filter(part => part.length >= 6);
    const fragPairs = signatures.filter(sig => sig.startsWith('pair:'));

    const matched = activeEntries.some(sig => {
      if (sig.startsWith('pair:')) return fragPairs.includes(sig);
      const sigNorm = normalizeForSignature(sig);
      if (sigNorm.length < 6) return false;
      if (
        fragNorm.length >= 6 &&
        (sigNorm.includes(fragNorm) || fragNorm.includes(sigNorm))
      ) {
        return true;
      }
      return fragClauses.some(
        clause => sigNorm.includes(clause) || clause.includes(sigNorm)
      );
    });

    if (matched) {
      return {
        isPromo: true,
        reason: '命中同源促销广播残片',
        signatures
      };
    }
  }

  return { isPromo: false, reason: null, signatures: [] };
}

function isSameCard(a, b) {
  return (
    Boolean(a && b) &&
    a.value === b.value &&
    (a.unit || '') === (b.unit || '') &&
    (a.per || '') === (b.per || '')
  );
}

// H06: preserve consecutive identical quotes (e.g. 28, 15.5, 15.5) by default.
function pushCard(cards, card, deduplicate = false) {
  if (!deduplicate || !isSameCard(cards[cards.length - 1], card)) {
    cards.push(card);
  }
}

// Each final transcript may continue or correct the preceding one. Preserve the
// original transcript separately and never derive a total by adding quote cards.
export function appendPriceReply(previous, text, options = {}) {
  const baseCards = Array.isArray(previous) ? previous : [];
  const deduplicate = Boolean(options.deduplicate);
  const preprocessed = normalizePriceText(text);
  const promo = detectPromoBroadcast(preprocessed, options);
  if (promo.isPromo) {
    return {
      cards: baseCards.slice(),
      hasConflict: false,
      ignoredPromo: true,
      promoReason: promo.reason,
      promoSignatures: promo.signatures
    };
  }

  let cards = baseCards.slice();
  let hasConflict = false;
  let justPopped = false;
  const normalized = preprocessed.replace(/，/g, ',');
  const clauses = normalized
    .split(/(?:[,，](?!\d{3}(?:\D|$))|[、。；;！!])+/)
    .flatMap(part => part.split(/(?<=[？?])/));

  for (let rawClause of clauses) {
    rawClause = rawClause.trim();
    if (!rawClause) continue;
    if (questionSkipPattern.test(rawClause)) continue;

    let clause = rawClause.replace(/[？?]+$/g, '').trim();
    if (!clause) continue;

    if (/(?:不对|不對|说错了|說錯了|講錯咗)/.test(clause)) {
      const [before, after] = clause.split(
        /(?:不对|不對|说错了|說錯了|講錯咗)/
      );
      if (!before.trim() && !justPopped && cards.length) {
        cards.pop();
        justPopped = true;
      }
      clause = after.trim();
    }

    const total = totalCue.exec(clause);
    if (total) clause = clause.slice(total.index + total[0].length).trim();

    if (/^(?:不是|唔係|原价|原價|原来|原來)/.test(clause)) {
      const remaining = clause
        .replace(/^(?:不是|唔係|原价|原價|原来|原來)/, '')
        .trim();
      if (!remaining) {
        if (!justPopped && cards.length) {
          cards.pop();
          justPopped = true;
        }
        continue;
      }
      const current = remaining.match(
        /(?:而是|而係|是|係|现在|現在|而家)(.+)$/
      );
      const rejected = oneAmount(
        current ? remaining.slice(0, current.index) : remaining
      );
      if (
        rejected &&
        cards.length &&
        cards[cards.length - 1].value === rejected.value
      ) {
        cards.pop();
        justPopped = true;
      }
      if (!current) continue;
      clause = current[1].trim();
    }

    clause = clause.replace(/^(?:而是|而係|是|係)/, '').trim();
    if (!clause || changeReturnPattern.test(clause)) continue;
    if (
      /就(?:不要|唔要)|(?:电话|電話|手机|手機)(?:号|號)?|不到|唔到|大概|大约|大約|左右|或者|还是|還是|[吗嗎]$/.test(
        clause
      )
    )
      continue;

    const range = clause.match(/^(.+?)(?:到|至|～|~)(.+)$/);
    if (range) {
      const low = oneAmount(range[1]);
      const high = oneAmount(range[2]);
      if (low && high && (!low.unit || !high.unit || low.unit === high.unit)) {
        pushCard(
          cards,
          {
            value: low.value + '–' + high.value,
            unit: high.unit || low.unit,
            label: '报价范围'
          },
          deduplicate
        );
        justPopped = false;
        continue;
      }
    }

    // In a price question a bare number is useful, but a counter plus 半 refers
    // to its following noun. Keep that wording in the visible transcript.
    clause = clause.replace(
      /[零一二两兩三四五六七八九十\d]+[个個]半(?=[\u3400-\u9fff])|[零一二两兩三四五六七八九十\d]+(?:小时|小時|钟头|鐘頭|分钟|分鐘)/g,
      ' '
    );

    const singleVerbMatch = clause.match(
      /^(?:卖|賣|算你|算|收你|收|给|給|要|只要|就是|这个|這個|这件|這件|那件|那个|那個)\s*([零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖])$/
    );
    if (singleVerbMatch) {
      const single = extractSpokenNumbers(singleVerbMatch[1]);
      if (single.length === 1) {
        pushCard(cards, { ...single[0], unit: '元' }, deduplicate);
        justPopped = false;
        continue;
      }
    }

    const singlePerMatch = clause.match(
      /^(?:每(?:一)?|一\s*)(公斤|千克|斤|件|个|個|只|隻|份|两|兩)\s*([零〇一壹二两兩貳贰三叁參参四肆五伍六陸陆七柒八捌九玖])$/
    );
    if (singlePerMatch) {
      const single = extractSpokenNumbers(singlePerMatch[2]);
      if (single.length === 1) {
        const perUnit = perUnitMap[singlePerMatch[1]] || singlePerMatch[1];
        pushCard(
          cards,
          {
            ...single[0],
            unit: '元',
            label: '按单位报价',
            per: perUnit
          },
          deduplicate
        );
        justPopped = false;
        continue;
      }
    }

    const items = extractSpokenNumbers(clause);
    hasConflict ||= Boolean(items.hasConflict);
    const hasQuoteVerb = quoteVerbCue.test(clause);
    const standalone = /^[零〇一壹二两兩貳贰三四五六七八九十百千万萬亿億廿卅点點\d.,\s]+$/.test(
      clause.trim()
    );
    const per = clause.match(/每(?:一)?(公斤|千克|斤|件|个|個|只|隻|份|两|兩)/);
    const perUnit = per ? perUnitMap[per[1]] || per[1] : null;

    if (perUnit && items.length === 1 && priceNumber(items[0])) {
      pushCard(
        cards,
        {
          ...items[0],
          unit: items[0].unit || '元',
          label: '按单位报价',
          per: perUnit
        },
        deduplicate
      );
      justPopped = false;
      continue;
    }

    if (items.length === 2) {
      const [first, second] = items;
      if (
        priceNumber(first) &&
        second.value === '1' &&
        perUnits.includes(second.unit)
      ) {
        pushCard(
          cards,
          {
            ...first,
            unit: first.unit || '元',
            label: '按单位报价',
            per: second.unit
          },
          deduplicate
        );
        justPopped = false;
        continue;
      }
      if (
        first.value === '1' &&
        perUnits.includes(first.unit) &&
        priceNumber(second)
      ) {
        pushCard(
          cards,
          {
            ...second,
            unit: second.unit || '元',
            label: '按单位报价',
            per: first.unit
          },
          deduplicate
        );
        justPopped = false;
        continue;
      }
    }

    let relevant = items.filter(
      item =>
        item.unit ||
        total ||
        hasQuoteVerb ||
        (standalone && item.value.length < 10)
    );
    if (hasQuoteVerb) {
      relevant = relevant.map(item =>
        item.unit ? item : { ...item, unit: '元' }
      );
    }

    if (!relevant.some(priceNumber)) continue;

    const [amount] = relevant;
    if (total && relevant.length === 1 && priceNumber(amount)) {
      cards = [{ ...amount, unit: amount.unit || '元', label: '听到总价' }];
      justPopped = false;
    } else if (
      total &&
      relevant.filter(item => moneyUnits.includes(item.unit)).length === 1
    ) {
      const totalItem = relevant.find(item => moneyUnits.includes(item.unit));
      cards = [{ ...totalItem, label: '听到总价' }];
      justPopped = false;
    } else {
      for (const item of relevant) pushCard(cards, item, deduplicate);
      justPopped = false;
    }
  }

  return {
    cards,
    hasConflict,
    ignoredPromo: false,
    promoReason: null
  };
}
