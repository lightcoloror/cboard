// Compare each medication mention separately. A refusal elsewhere in the
// sentence cannot supply polarity for a positive medication action.
export const CLOCK_RE = /(?:[零〇一二两三四五六七八九十\d]+(?:点|时)(?:半|一刻|三刻|[零〇一二两三四五六七八九十\d]+分?)?|\d{1,2}[:：]\d{2})/u;
export const DOSE_RE = /[零一二两三四五六七八九十百千半\d]+(?:[.点][零一二三四五六七八九\d]+)?\s*(?:毫克|微克|克|毫升|mg|mcg|μg|ml|g)/iu;

const REFUSAL_RE = /不要|不想|不能|不可以|不用|不许|不必|没有|禁止|不|没|别|勿|唔要|唔|冇|未/u;
const POST_MODIFIERS = /^(?:给|全部|全都?|彻底|医生让|我|你|他|她|先|暂时|已经|还|再|都|继续|马上|今天|明天|昨天|明晚|明早|今早|今晚|后天|早上|上午|中午|下午|晚上|现在|一会儿|等一下|饭前|饭后){0,8}/u;

function postAction(tail) {
  // Only skip known modifiers, never a clause boundary or a different action.
  const rest = tail.replace(POST_MODIFIERS, '');
  const refusal = rest.match(REFUSAL_RE);
  const polarity = refusal?.index === 0 ? refusal[0] : '';
  const verb = rest.slice(polarity.length).replace(POST_MODIFIERS, '');
  return /^(?:停|暂停|吃(?!饭)|服|用|打|注射|喝(?!水)|吞|贴|涂|吸)/u.test(verb)
    ? { stopped: /^(?:停|暂停)/u.test(verb), polarity }
    : { stopped: false, polarity: '' };
}

function medicationActions(text) {
  const actions = [];
  const mentions = /停(?:服|用)(?:降压药|止痛药|药|胰岛素|胶囊)?|停药|药水|降压药|止痛药|药|胰岛素|胶囊|打针|注射/gu;
  let start = 0;
  let match;
  while ((match = mentions.exec(text))) {
    const prefix = text.slice(start, match.index)
      .split(/[，。！？,;；、]|然后|但是|喝水|吃饭|打针|回家|去医院/u).pop();
    const post = postAction(text.slice(mentions.lastIndex));
    const stopped = post.stopped || match[0].startsWith('停') || /停止|暂停/u.test(prefix);
    // Keep ambiguous modifiers distinct rather than treating them as affirmative.
    const modifier = prefix.replace(/(?:吃|服用?|用|打|注射|喝|吞|贴|涂|吸|停止|暂停)[^吃服用打喝吞贴涂吸停]*$/u, '');
    const refusal = modifier.match(REFUSAL_RE);
    const polarity = refusal ? modifier.slice(refusal.index) : '';
    const object = /^(打针|注射)$/u.test(match[0])
      ? '打针'
      : match[0].replace(/^停[服用]?/u, '') || '药';
    actions.push([stopped, polarity, post.polarity, object]);
    start = mentions.lastIndex;
  }
  return actions;
}

export function preservesMedicationScope(original, candidate) {
  const source = String(original || '').replace(/[\r\n]+/g, '，').replace(/\s/g, '');
  const target = String(candidate || '').replace(/[\r\n]+/g, '，').replace(/\s/g, '');
  if (!source || source === target) return true;
  const actions = medicationActions(source);
  if (actions.length && JSON.stringify(actions) !== JSON.stringify(medicationActions(target))) return false;
  if (actions.length) {
    // Preserve the ordered regimen, including additions and relative times.
    const regimen = /(?:[零〇一二两三四五六七八九十百千半\d]+(?:[.点][零一二三四五六七八九\d]+)?(?:个?小时|分钟|星期|周|天|日|月|次|片|粒|颗|支|包|袋|滴|喷|针|单位|毫克|微克|克|毫升|mg|mcg|μg|ml|g)(?:半|之后|以前|以后|之前|前|后)?|每隔?|隔|早上|上午|中午|下午|晚上|凌晨|傍晚|早晨|睡前|饭前|饭后|餐前|餐后|今天|明天|昨天|今晚|明早|明晚|明夜|今早|昨晚|后天|一会儿|等一下|马上|立刻|刚才|一刻钟|现在|稍后|待会|立即|少吃|多吃|减量|加量)/giu;
    const schedule = text => JSON.stringify(text.toLowerCase().match(regimen) || []);
    if (schedule(source) !== schedule(target)) return false;
  }
  // A general time word or a count of cups cannot replace a clock or dose.
  return [CLOCK_RE, DOSE_RE].every(pattern => {
    const values = text => text.match(new RegExp(pattern.source, 'giu')) || [];
    return values(source).every((value, index) => value.toLowerCase() === values(target)[index]?.toLowerCase());
  });
}
