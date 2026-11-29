import { extractSpokenNumbers } from '../../common/communicationSupport/spokenNumbers';

const totalCue = /(?:一共|总共|總共|合计|合計|总价|總價|埋[单單])/;
const moneyUnits = ['元', '¥', '$', '€', '£', '港元', '美元'];
const priceNumber = item => !item.unit || moneyUnits.includes(item.unit);
const oneAmount = text => {
  const items = extractSpokenNumbers(text.trim());
  return items.length === 1 && priceNumber(items[0]) ? items[0] : null;
};

// Each final transcript may continue or correct the preceding one. Preserve the
// original transcript separately and never derive a total by adding quote cards.
export function appendPriceReply(previous, text) {
  let cards = previous.slice();
  let hasConflict = false;
  const normalized = text
    .replace(/，/g, ',')
    .replace(/[^,、。；;！？!?]*[？?]/g, '。');
  const clauses = normalized.split(
    /(?:[,，](?!\d{3}(?:\D|$))|[、。；;！!？?])+/
  );
  for (let clause of clauses) {
    clause = clause.trim();
    if (!clause) continue;
    if (/(?:不对|不對|说错了|說錯了|講錯咗)/.test(clause)) {
      const [before, after] = clause.split(
        /(?:不对|不對|说错了|說錯了|講錯咗)/
      );
      if (!before.trim()) cards.pop();
      clause = after.trim();
    }
    const total = totalCue.exec(clause);
    if (total) clause = clause.slice(total.index + total[0].length).trim();
    if (/^(?:不是|唔係|原价|原價|原来|原來)/.test(clause)) {
      const remaining = clause.replace(
        /^(?:不是|唔係|原价|原價|原来|原來)/,
        ''
      );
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
      )
        cards.pop();
      if (!current) continue;
      clause = current[1];
    }
    clause = clause.replace(/^(?:而是|而係|是|係)/, '').trim();
    if (
      !clause ||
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
        cards.push({
          value: low.value + '–' + high.value,
          unit: high.unit || low.unit,
          label: '报价范围'
        });
        continue;
      }
    }
    // In a price question a bare number is useful, but a counter plus 半 refers
    // to its following noun. Keep that wording in the visible transcript.
    clause = clause.replace(
      /[零一二两兩三四五六七八九十\d]+[个個]半(?=[\u3400-\u9fff])|[零一二两兩三四五六七八九十\d]+(?:小时|小時|钟头|鐘頭|分钟|分鐘)/g,
      ' '
    );
    const items = extractSpokenNumbers(clause);
    hasConflict ||= Boolean(items.hasConflict);
    const standalone = /^[零〇一壹二两兩貳贰三四五六七八九十百千万萬亿億廿卅点點\d.,\s]+$/.test(
      clause.trim()
    );
    const relevant = items.filter(
      item => item.unit || total || (standalone && item.value.length < 10)
    );
    const [amount, measure] = relevant;
    const per = clause.match(/每(?:一)?(公斤|千克|斤|件|个|個|只|份)/);
    if (per && relevant.length === 1 && moneyUnits.includes(amount.unit)) {
      cards.push({ ...amount, label: '按单位报价', per: per[1] });
    } else if (
      relevant.length === 2 &&
      priceNumber(amount) &&
      measure.value === '1' &&
      ['斤', '公斤', '千克', '两', '个', '只', '件', '份'].includes(
        measure.unit
      )
    ) {
      cards.push({ ...amount, label: '按单位报价', per: measure.unit });
    } else if (total && relevant.length === 1 && priceNumber(amount)) {
      cards = [{ ...amount, unit: amount.unit || '元', label: '听到总价' }];
    } else {
      cards.push(...relevant);
    }
  }
  return { cards, hasConflict };
}
