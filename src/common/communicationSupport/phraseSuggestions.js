// The conservative AI candidate guard is shared by Web/Taro and the standalone API.
// These introduce the selected expression, not a new fact or speech act.
const EXPRESSION_FRAMES = ['我的意思是：', '我想表达的是：'];

function normalizeExpressionText(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/[。.]$/, '');
}

export function preservesExpressionMeaning(labels, candidate) {
  if (!Array.isArray(labels) || !labels.length || typeof candidate !== 'string')
    return false;
  const source = normalizeExpressionText(labels.join(''));
  const text = normalizeExpressionText(candidate);
  if (!source || !text) return false;
  // Deliberately conservative: unordered keywords/negation counts cannot
  // prove who did what, or the scope of a negation. Unknown paraphrases stay
  // out of automatic playback; do not ask a second paid model to judge them.
  return (
    text === source || EXPRESSION_FRAMES.some(frame => text === frame + source)
  );
}

export function filterFaithfulExpressionCandidates(labels, candidates) {
  const seen = new Set();
  return (Array.isArray(candidates) ? candidates : []).filter(candidate => {
    if (!preservesExpressionMeaning(labels, candidate)) return false;
    const key = normalizeExpressionText(candidate);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function generateCommunicationCandidateSentences(
  labels,
  candidateCount = 3
) {
  if (!labels || !labels.length) {
    return ['（请先选择图片）'];
  }

  if (labels.length === 2 && labels[0] === '我' && drinkable.test(labels[1])) {
    return [`我想喝${labels[1]}。`, `我要喝${labels[1]}。`].slice(
      0,
      candidateCount
    );
  }
  const base = labels.join('').trim();
  const sentence = /[。.!！?？]$/.test(base) ? base : base + '。';
  // Never invent a subject, desire, degree, time or question to fill slots.
  return filterFaithfulExpressionCandidates(labels, [
    sentence,
    ...EXPRESSION_FRAMES.map(frame => frame + sentence)
  ]).slice(0, candidateCount);
}

const drinkable = /^(水|冷水|热水|温水|开水|温开水|凉水|茶|咖啡|牛奶|豆浆|果汁|橙汁|苹果汁|汤)$/;
const edible = /^(鸡蛋|苹果|香蕉|面包|米饭|面条|饼干|馒头|包子|橙子|葡萄|鱼|肉|蔬菜|水果)$/;
const medicine = /^(药|药物|药片|药丸|口服药)$/;
const person = /^(我|你|他|她|爸爸|妈妈|爷爷|奶奶|外公|外婆|哥哥|姐姐|弟弟|妹妹|医生|护士)$/;
const standalonePossessive = /^(?:我|你|您|他|她|它|咱|我们|你们|您们|他们|她们|它们|咱们)的$/u;
function isExpressionPersonLabel(label) {
  return person.test(label) || /^⟦P\d+⟧$/.test(label);
}
const transferable = /^(杯子|水杯|茶杯|杯|勺子|碗|盘子|书|眼镜|钥匙|手机|耳机|毛巾|瓶子|牙刷|纸巾|纸|笔)$/;
const desire = /^(想|要|想要|需要)$/;
const duration = /^(?:一会儿?|片刻|[一二两三四五六七八九十几\d]+(?:秒|分钟|小时))$/u;
const actionBeforeDuration = new Map([['聊天', '聊']]);

function renderHelpRequest(labels, isPerson, findEntry) {
  const helpIndex = labels[0] === '请' ? 1 : 0;
  const help = labels[helpIndex];
  if (help !== '帮忙' && !(helpIndex === 0 && help === '请帮忙')) return null;
  const recipient = helpIndex + 1;
  const action = findEntry?.(labels[recipient + 1]);
  if (!isPerson(recipient) || action?.category !== 'actions') return null;
  // The existing help entry lists 帮 as the form that can take a recipient.
  // Change only the spoken rendering. The selected labels retain 帮忙.
  const prefix = helpIndex || help === '请帮忙' ? '请' : '';
  return `${prefix}帮${labels.slice(recipient).join('')}`;
}

// Keep the selected people and objects. Any added action is a possible
// reading for the partners to check, so it must not be played automatically.
export function buildExpressionClarificationChoices(labels) {
  const [subject, second] = labels;
  const object = labels[labels.length - 1];
  let suggestions = [];
  if (
    subject === '我' &&
    (labels.length === 2 || (labels.length === 3 && desire.test(second)))
  ) {
    if (drinkable.test(object))
      suggestions = [`我想喝${object}`, `请把${object}递给我`];
    if (edible.test(object))
      suggestions = [`我想吃${object}`, `我想要${object}`];
    if (labels.length === 2 && transferable.test(object))
      suggestions = [`请把${object}递给我`, `这是我的${object}`];
  }
  return suggestions.map(text => `${text}。`);
}

export function filterExpressionClarificationCandidates(allowed, candidates) {
  const canonical = new Map(
    allowed.map(sentence => [normalizeExpressionText(sentence), sentence])
  );
  const accepted = new Set();
  for (const candidate of Array.isArray(candidates) ? candidates : []) {
    if (typeof candidate !== 'string' || candidate.length > 120) continue;
    const sentence = canonical.get(normalizeExpressionText(candidate));
    if (sentence) accepted.add(sentence);
  }
  return Array.from(accepted).slice(0, 2);
}

export function buildPartnerExpressionChoices(output, findEntry) {
  const labels = output.map(item => item.label.trim());
  const isPerson = index =>
    isExpressionPersonLabel(labels[index]) || Boolean(output[index]?.personId);
  const [subject, second, object] = labels;
  const oppositeDirections =
    labels.length === 3 &&
    isPerson(0) &&
    isPerson(1) &&
    subject !== second &&
    transferable.test(object);
  const suggestions = oppositeDirections
    ? [
        `${subject}把${object}递给${second}。`,
        `${second}把${object}递给${subject}。`
      ]
    : labels.length === 3 &&
      subject === '我' &&
      second === '不' &&
      medicine.test(object)
    ? [`我不想吃${object}。`, `那不是我的${object}。`]
    : buildExpressionClarificationChoices(labels);
  const text =
    renderHelpRequest(labels, isPerson, findEntry) ||
    labels
      .map((label, index) =>
        duration.test(labels[index + 1] || '')
          ? actionBeforeDuration.get(label) || label
          : label
      )
      .join('');
  const last = labels[labels.length - 1];
  const localSentence = !text || /[。.!！?？]$/.test(text) ? text : `${text}。`;
  const unresolvedPossession =
    (labels.length === 1 && standalonePossessive.test(last)) ||
    (labels.length === 2 && isPerson(0) && last === '的');
  const incomplete =
    (labels.length === 1 && isPerson(0)) ||
    (labels.length === 2 &&
      last === '我' &&
      (drinkable.test(subject) ||
        edible.test(subject) ||
        transferable.test(subject))) ||
    (labels.length === 3 &&
      labels.includes('妈妈') &&
      labels.includes('爸爸') &&
      labels.includes('杯子')) ||
    unresolvedPossession ||
    desire.test(last) ||
    last === '不';
  return {
    localSentence,
    candidates: suggestions.length
      ? suggestions
      : localSentence
      ? [localSentence]
      : [],
    needsPartnerChoice: suggestions.length > 0 || incomplete
  };
}
