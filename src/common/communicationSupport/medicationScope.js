// Compare each medication mention separately. A refusal elsewhere in the
// sentence cannot supply polarity for a positive medication action.
export const CLOCK_RE = /(?:[零〇一二两三四五六七八九十\d]+(?:点|时)(?:半|一刻|三刻|[零〇一二两三四五六七八九十\d]+分?)?|\d{1,2}[:：]\d{2})/u;
export const DOSE_RE = /[零一二两三四五六七八九十百千半\d]+(?:[.点][零一二三四五六七八九\d]+)?\s*(?:毫克|微克|克|毫升|mg|mcg|μg|ml|g)/iu;

function medicationActions(text) {
  const actions = [];
  const mentions = /停(?:服|用)(?:降压药|止痛药|药|胰岛素|胶囊)?|停药|降压药|止痛药|药|胰岛素|胶囊|打针|注射/gu;
  let start = 0;
  let match;
  while ((match = mentions.exec(text))) {
    const prefix = text.slice(start, match.index)
      .split(/[，。！？,;；、]|然后|但是|喝水|吃饭|打针|回家|去医院/u).pop();
    const stopped = match[0].startsWith('停') || /停止|暂停/u.test(prefix);
    // Keep ambiguous modifiers distinct rather than treating them as affirmative.
    const modifier = prefix.replace(/(?:吃|服用?|用|打|注射|停止|暂停)[^吃服用打停]*$/u, '');
    const refusal = modifier.match(/(?:不要|不想|不能|不可以|不用|没有|禁止|不|没|别|勿|唔要|唔|冇|未).*$/u);
    const polarity = refusal ? refusal[0] : '';
    const object = /^(打针|注射)$/u.test(match[0])
      ? '打针'
      : match[0].replace(/^停[服用]?/u, '') || '药';
    actions.push([stopped, polarity, object]);
    start = mentions.lastIndex;
  }
  return actions;
}

export function preservesMedicationScope(original, candidate) {
  const source = String(original || '').replace(/\s/g, '');
  const target = String(candidate || '').replace(/\s/g, '');
  if (!source || source === target) return true;
  const actions = medicationActions(source);
  if (actions.length && JSON.stringify(actions) !== JSON.stringify(medicationActions(target))) return false;
  // A general time word or a count of cups cannot replace a clock or dose.
  return [CLOCK_RE, DOSE_RE].every(pattern => {
    const values = text => text.match(new RegExp(pattern.source, 'giu')) || [];
    return values(source).every((value, index) => value.toLowerCase() === values(target)[index]?.toLowerCase());
  });
}
