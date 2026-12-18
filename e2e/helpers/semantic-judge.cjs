const fs = require('node:fs/promises');
const path = require('node:path');

const provenances = ['literature_seed', 'real_user_deidentified'];
const thresholds = { receiverMs: 5000, percentAacHops: 1, brokenImages: 0 };
const normalize = text => text.normalize('NFKC').replace(/[\p{P}\s]/gu, '');
const negation = /不(?:要|想|能|用|舒服|喜欢|需要|是|喝|吃|去|来|叫|会|可以)|没有|别|拒绝|^不$/u;
const question = /[？?吗]|哪里|什么时候|什么|怎么|多少|谁|哪个|几点/u;

function evaluateIntent(items, slots, variants, layer) {
  const text = items.join('');
  const normalized = normalize(text);
  const markers = items.some(word => negation.test(word)) || negation.test(text);
  let polarity = slots.polarity === 'negative' ? markers : !markers;
  if (slots.polarity === 'mixed') {
    const negativeIndex = text.indexOf(slots.negative_target);
    const positiveIndex = text.indexOf(slots.positive_target);
    const negativeClause = text.slice(0, negativeIndex);
    const positiveClause = text.slice(negativeIndex + slots.negative_target.length, positiveIndex);
    polarity = negativeIndex >= 0 && positiveIndex > negativeIndex &&
      negation.test(negativeClause) && !negation.test(positiveClause) &&
      /要|想|喝|给/u.test(positiveClause);
  }
  const content = slots.content_keywords ?? ['actor', 'action', 'target'].flatMap(slot =>
    slots[slot] ? slots[slot].split('+') : []);
  const sentence = layer === 'tiles' ? [] : (slots.sentence_keywords ?? []);
  const keywords = [
    ...content.map(term => ({ kind: 'content', term })),
    ...sentence.map(term => ({ kind: 'sentence', term }))
  ].map(keyword => ({
    ...keyword,
    hit: keyword.term.split('|').some(word => normalized.includes(normalize(word)))
  }));
  const forbidden = slots.forbidden_meanings.filter(meaning => normalized.includes(normalize(meaning)));
  return {
    polarity: Boolean(text && polarity),
    question: !slots.question || question.test(text),
    keywords,
    requiredSentence: layer === 'tiles' || !slots.required_sentences ||
      (items.length === 1 && slots.required_sentences.includes(items[0].trim())),
    forbidden,
    naturalVariant: variants.some(variant => normalize(variant) === normalized)
  };
}

function validChineseCandidate(sentence) {
  return /\p{Script=Han}/u.test(sentence) && !/[A-Za-z]|[{}\[\]]/u.test(sentence);
}

function stats(rows) {
  const ratio = values => ({ hits: values.filter(Boolean).length, total: values.length });
  const latencies = rows.map(row => row.durationMs ?? row.composeDurationMs)
    .filter(Number.isFinite).sort((a, b) => a - b);
  const observed = rows.flatMap(row => row.tiles || []);
  return {
    cases: rows.length,
    polarity: ratio(rows.map(row => row.intent?.polarity ?? false)),
    question: ratio(rows.filter(row => row.intentSlots?.question).map(row => row.intent?.question ?? false)),
    keywords: ratio(rows.flatMap(row => (row.intent || evaluateIntent([], row.intentSlots, [], row.intentLayer)).keywords)
      .map(word => word.hit)),
    brokenImages: observed.filter(tile => !tile.naturalWidth).length,
    renderedTiles: observed.length,
    hopBudget: ratio(rows.flatMap(row => (row.navigation?.length ? row.navigation :
      (row.expectedTapLabels || []).map(() => ({ reached: false })))
      .map(item => item.reached && item.hops <= row.maxHops))),
    p95Ms: latencies.length ? latencies[Math.ceil(latencies.length * 0.95) - 1] : null
  };
}

function summarize(rows) {
  return Object.fromEntries(provenances.map(provenance => {
    const group = rows.filter(row => row.provenance === provenance);
    return [provenance, {
      uniqueCases: new Set(group.map(row => row.id)).size,
      bySpec: Object.fromEntries(['01', '02', '03'].map(spec =>
        [spec, stats(group.filter(row => row.spec === spec))]))
    }];
  }));
}

const blindPrompt = '你在做 AAC 图序盲测。每条只看按顺序排列的图卡 label 和画面描述，自行反推最可能的原意。' +
  'profile_missing 表示画面未知。不要补造细节。报告不确定点，可填 null 或 unclear。' +
  '逐条只输出符合 schema 的 JSON，保留对应 sample_id。';
const nullableText = { type: ['string', 'null'] };
const verdictSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['sample_id', 'inferred_sentence', 'polarity', 'actor', 'action', 'target', 'ambiguities'],
  properties: {
    sample_id: { type: 'string' },
    inferred_sentence: nullableText,
    polarity: { enum: ['positive', 'negative', 'mixed', 'unclear'] },
    actor: nullableText,
    action: nullableText,
    target: nullableText,
    ambiguities: { type: 'array', items: { type: 'string' } }
  }
};
const responseSchema = { type: 'array', items: verdictSchema };

async function writeBlindPacket(out, rows, profiles, { allowExternal = false } = {}) {
  // Packets include only blinded label/visual pairs, with no source text, gold answers,
  // provenance metadata or internal build paths. The detailed local report holds the join key.
  const samples = rows.filter(row => row.spec === '01' && row.tiles?.length).map(row => {
    const sample_id = 'sample-' + String(rows.filter(item => item.spec === '01').indexOf(row) + 1).padStart(3, '0');
    row.blindSampleId = sample_id;
    return { sample_id, cards: row.tiles.map(profiles.describe) };
  });
  const packet = { version: 1, prompt: blindPrompt, response_schema: responseSchema, samples };
  await fs.writeFile(path.join(out, 'blind-eval-packet.json'), JSON.stringify(packet, null, 2) + '\n');
  const coverage = samples.flatMap(sample => sample.cards);
  const result = { status: 'offline', samples: samples.length,
    profileMissing: coverage.filter(card => card.profile_status === 'profile_missing').length,
    profiledCards: coverage.length };
  if (!allowExternal || !process.env.E2E_JUDGE_URL) return result;

  // The opt-in webhook receives the same schema but only synthetic literature samples.
  const seedIds = new Set(rows.filter(row => row.provenance === 'literature_seed').map(row => row.blindSampleId));
  const seedSamples = samples.filter(sample => seedIds.has(sample.sample_id));
  if (!seedSamples.length) return { ...result, status: 'no_synthetic_samples' };
  const endpoint = new URL(process.env.E2E_JUDGE_URL);
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password) {
    throw new Error('E2E_JUDGE_URL 需使用无内嵌凭据的 HTTPS 地址');
  }
  const headers = { 'content-type': 'application/json' };
  if (process.env.E2E_JUDGE_TOKEN) headers.authorization = 'Bearer ' + process.env.E2E_JUDGE_TOKEN;
  const response = await fetch(endpoint, {
    method: 'POST', headers, redirect: 'error', signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ ...packet, samples: seedSamples })
  });
  if (!response.ok) throw new Error('盲测裁判 HTTP ' + response.status);
  const judgments = await response.json();
  const remaining = new Set(seedSamples.map(sample => sample.sample_id));
  const fields = verdictSchema.required;
  if (!Array.isArray(judgments) || judgments.length !== remaining.size ||
    !judgments.every(item => item && Object.keys(item).length === fields.length &&
      fields.every(field => Object.hasOwn(item, field)) && remaining.delete(item.sample_id) &&
      verdictSchema.properties.polarity.enum.includes(item.polarity) &&
      ['inferred_sentence', 'actor', 'action', 'target'].every(field =>
        item[field] === null || typeof item[field] === 'string') &&
      Array.isArray(item.ambiguities) && item.ambiguities.every(value => typeof value === 'string'))) {
    throw new Error('盲测裁判结果不符合 schema 或条目 ID 不完整');
  }
  await fs.writeFile(path.join(out, 'blind-eval-results.json'), JSON.stringify(judgments, null, 2) + '\n');
  return { ...result, status: 'external', judged: judgments.length };
}

module.exports = { evaluateIntent, summarize, thresholds, validChineseCandidate, writeBlindPacket };
