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
    const suffix = text.slice(mentions.lastIndex).match(
      /^(?:先|暂时|已经|还|再|都)*(?:不要|不用|不能|不许|别|没|未|不|勿)?(?:再|继续|马上|先)?(?:停用|停服|停止|暂停|停|吃|服用?|用|打|注射)/u
    )?.[0] || '';
    const stopped = /停/u.test(suffix) || match[0].startsWith('停') || /停止|暂停/u.test(prefix);
    // Keep ambiguous modifiers distinct rather than treating them as affirmative.
    const modifier = prefix.replace(/(?:吃|服用?|用|打|注射|停止|暂停)[^吃服用打停]*$/u, '');
    const refusal = modifier.match(/(?:不要|不想|不能|不可以|不用|没有|禁止|不|没|别|勿|唔要|唔|冇|未).*$/u);
    const polarity = refusal ? refusal[0] : '';
    const object = /^(打针|注射)$/u.test(match[0])
      ? '打针'
      : match[0].replace(/^停[服用]?/u, '') || '药';
    const postRefusal = suffix.match(/不要|不用|不能|不许|别|没|未|不|勿/u);
    actions.push([stopped, polarity, postRefusal?.[0] || '', object]);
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
  if (actions.length) {
    // Preserve the ordered regimen, including additions and relative times.
    const regimen = /(?:[零〇一二两三四五六七八九十百千半d]+(?:[.点][零一二三四五六七八九d]+)?(?:个?小时|分钟|星期|周|天|日|月|次|片|粒|颗|支|包|袋|滴|喷|针|单位|毫克|微克|克|毫升|mg|mcg|μg|ml|g)(?:半|之后|以前|以后|之前|前|后)?|每隔?|隔|早上|上午|中午|下午|晚上|凌晨|傍晚|早晨|睡前|饭前|饭后|餐前|餐后|今天|明天|昨天|今晚|明早|现在|稍后|待会|立即|少吃|多吃|减量|加量)/giu;
    const schedule = text => JSON.stringify(text.toLowerCase().match(regimen) || []);
    if (schedule(source) !== schedule(target)) return false;
  }
  // A general time word or a count of cups cannot replace a clock or dose.
  return [CLOCK_RE, DOSE_RE].every(pattern => {
    const values = text => text.match(new RegExp(pattern.source, 'giu')) || [];
    return values(source).every((value, index) => value.toLowerCase() === values(target)[index]?.toLowerCase());
  });
}
