// Layer 1 & Layer 2 of the offline 4-layer pictogram prediction engine:
// 1) Modified Fitzgerald Key semantic role inference (100% offline coverage across
//    uncategorized built-in tiles + fallback to caregiver custom categories),
//    slot transition scoring, and polarity / clause-convergence guardrails.
// 2) Chinese daily-care 2-gram & 3-gram collocation priors (~65 core anchors)
//    with synonym-group fallback that only resolves real tiles from the catalog.

export const PREDICTION_ROLES = Object.freeze({
  subject: 'subject',
  modal: 'modal',
  negation: 'negation',
  verb_drink: 'verb_drink',
  verb_eat: 'verb_eat',
  verb_care: 'verb_care',
  object_drink: 'object_drink',
  object_food: 'object_food',
  object_med: 'object_med',
  body_part: 'body_part',
  symptom: 'symptom',
  complete_need: 'complete_need',
  pragmatic: 'pragmatic',
  object_care: 'object_care',
  modifier: 'modifier',
  question: 'question',
  unknown: 'unknown'
});

function normalizeText(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

function normalizeKey(value) {
  return normalizeText(value).toLowerCase();
}

// Drink temperature modifiers & drinking utensils allowed after "喝 + 水"
const DRINK_MODIFIER_LABELS = new Set([
  '热水',
  '冷水',
  '温水',
  '冷饮',
  '吸管',
  '杯子',
  '玻璃杯'
]);

const AFFIRMATIVE_PRAGMATIC_LABELS = new Set(['是', '好', '好的', '对']);

const HUNGER_SYMPTOM_LABELS = new Set(['我饿了', '饿', '肚子饿']);
const THIRST_SYMPTOM_LABELS = new Set(['我渴了', '渴', '口渴']);

const ASSISTANCE_AND_CLOSING_LABELS = new Set([
  '递给我',
  '给我',
  '给',
  '帮帮我',
  '帮忙',
  '谢谢',
  '请',
  '等一下',
  '一会儿',
  '停止',
  '再说一次',
  '说慢一点'
]);

// Step 1: High-frequency Chinese AAC care exact lexical role map (~140 entries)
const EXACT_LABEL_ROLE_MAP = Object.freeze({
  // subject
  我: PREDICTION_ROLES.subject,
  你: PREDICTION_ROLES.subject,
  他: PREDICTION_ROLES.subject,
  她: PREDICTION_ROLES.subject,
  我们: PREDICTION_ROLES.subject,
  你们: PREDICTION_ROLES.subject,
  他们: PREDICTION_ROLES.subject,
  我是: PREDICTION_ROLES.subject,
  你是: PREDICTION_ROLES.subject,
  我有: PREDICTION_ROLES.subject,
  我的: PREDICTION_ROLES.subject,
  您的: PREDICTION_ROLES.subject,
  这是: PREDICTION_ROLES.subject,

  // modal
  要: PREDICTION_ROLES.modal,
  我想: PREDICTION_ROLES.modal,
  我需要: PREDICTION_ROLES.modal,
  想: PREDICTION_ROLES.modal,
  需要: PREDICTION_ROLES.modal,
  想要: PREDICTION_ROLES.modal,
  我喜欢: PREDICTION_ROLES.modal,

  // negation
  不要: PREDICTION_ROLES.negation,
  不: PREDICTION_ROLES.negation,
  不疼: PREDICTION_ROLES.negation,
  不对: PREDICTION_ROLES.negation,
  不是这个: PREDICTION_ROLES.negation,
  我不喜欢: PREDICTION_ROLES.negation,
  没有: PREDICTION_ROLES.negation,
  不是: PREDICTION_ROLES.negation,
  停一下: PREDICTION_ROLES.negation,
  听不懂: PREDICTION_ROLES.negation,

  // verb_drink
  喝: PREDICTION_ROLES.verb_drink,
  倒水: PREDICTION_ROLES.verb_drink,

  // verb_eat
  吃: PREDICTION_ROLES.verb_eat,
  吃饭: PREDICTION_ROLES.verb_eat,

  // verb_care
  吃药: PREDICTION_ROLES.verb_care,
  帮帮我: PREDICTION_ROLES.verb_care,
  帮忙: PREDICTION_ROLES.verb_care,
  递给我: PREDICTION_ROLES.verb_care,
  给我: PREDICTION_ROLES.verb_care,
  给: PREDICTION_ROLES.verb_care,
  去: PREDICTION_ROLES.verb_care,
  来: PREDICTION_ROLES.verb_care,
  开门: PREDICTION_ROLES.verb_care,
  关门: PREDICTION_ROLES.verb_care,
  开灯: PREDICTION_ROLES.verb_care,
  关灯: PREDICTION_ROLES.verb_care,
  关掉: PREDICTION_ROLES.verb_care,
  洗澡: PREDICTION_ROLES.verb_care,
  去洗澡: PREDICTION_ROLES.verb_care,
  睡觉: PREDICTION_ROLES.verb_care,
  '（男士）睡觉': PREDICTION_ROLES.verb_care,
  休息: PREDICTION_ROLES.verb_care,
  翻身: PREDICTION_ROLES.verb_care,
  吸痰: PREDICTION_ROLES.verb_care,
  挂号: PREDICTION_ROLES.verb_care,
  抽血: PREDICTION_ROLES.verb_care,
  输液: PREDICTION_ROLES.verb_care,
  坐: PREDICTION_ROLES.verb_care,
  站起来: PREDICTION_ROLES.verb_care,
  走路: PREDICTION_ROLES.verb_care,
  回家: PREDICTION_ROLES.verb_care,
  出门: PREDICTION_ROLES.verb_care,
  下楼: PREDICTION_ROLES.verb_care,
  刷牙: PREDICTION_ROLES.verb_care,
  洗脸: PREDICTION_ROLES.verb_care,
  洗手: PREDICTION_ROLES.verb_care,
  换衣服: PREDICTION_ROLES.verb_care,
  拧开盖子: PREDICTION_ROLES.verb_care,
  开罐头: PREDICTION_ROLES.verb_care,
  打开盒子: PREDICTION_ROLES.verb_care,
  去看电视: PREDICTION_ROLES.verb_care,
  看电视: PREDICTION_ROLES.verb_care,
  聊天: PREDICTION_ROLES.verb_care,
  画画: PREDICTION_ROLES.verb_care,
  锅内加热: PREDICTION_ROLES.verb_care,
  炒菜: PREDICTION_ROLES.verb_care,
  去做饭: PREDICTION_ROLES.verb_care,
  看: PREDICTION_ROLES.verb_care,
  听: PREDICTION_ROLES.verb_care,
  说: PREDICTION_ROLES.verb_care,
  拿: PREDICTION_ROLES.verb_care,
  找: PREDICTION_ROLES.verb_care,
  等待: PREDICTION_ROLES.verb_care,
  有: PREDICTION_ROLES.verb_care,
  写下来: PREDICTION_ROLES.verb_care,
  指给我看: PREDICTION_ROLES.verb_care,
  给我选项: PREDICTION_ROLES.verb_care,
  我看到了: PREDICTION_ROLES.verb_care,
  '我们坐……去': PREDICTION_ROLES.verb_care,
  '我坐……去': PREDICTION_ROLES.verb_care,

  // object_drink
  水: PREDICTION_ROLES.object_drink,
  热水: PREDICTION_ROLES.object_drink,
  冷水: PREDICTION_ROLES.object_drink,
  温水: PREDICTION_ROLES.object_drink,
  冷饮: PREDICTION_ROLES.object_drink,
  茶: PREDICTION_ROLES.object_drink,
  牛奶: PREDICTION_ROLES.object_drink,
  奶: PREDICTION_ROLES.object_drink,
  奶昔: PREDICTION_ROLES.object_drink,
  咖啡: PREDICTION_ROLES.object_drink,
  巧克力热饮: PREDICTION_ROLES.object_drink,
  柠檬水: PREDICTION_ROLES.object_drink,
  果汁: PREDICTION_ROLES.object_drink,
  橙汁: PREDICTION_ROLES.object_drink,
  苹果汁: PREDICTION_ROLES.object_drink,
  葡萄汁: PREDICTION_ROLES.object_drink,
  菠萝汁: PREDICTION_ROLES.object_drink,
  蔓越莓汁: PREDICTION_ROLES.object_drink,
  吸管: PREDICTION_ROLES.object_drink,
  杯子: PREDICTION_ROLES.object_drink,
  玻璃杯: PREDICTION_ROLES.object_drink,

  // object_food
  米饭: PREDICTION_ROLES.object_food,
  面条: PREDICTION_ROLES.object_food,
  粥: PREDICTION_ROLES.object_food,
  面包: PREDICTION_ROLES.object_food,
  鸡蛋: PREDICTION_ROLES.object_food,
  煮鸡蛋: PREDICTION_ROLES.object_food,
  煎蛋: PREDICTION_ROLES.object_food,
  苹果: PREDICTION_ROLES.object_food,
  香蕉: PREDICTION_ROLES.object_food,
  水果: PREDICTION_ROLES.object_food,
  橙子: PREDICTION_ROLES.object_food,
  西瓜: PREDICTION_ROLES.object_food,
  草莓: PREDICTION_ROLES.object_food,
  梨: PREDICTION_ROLES.object_food,
  桃子: PREDICTION_ROLES.object_food,
  饼干: PREDICTION_ROLES.object_food,
  蛋糕: PREDICTION_ROLES.object_food,
  酸奶: PREDICTION_ROLES.object_food,
  汤: PREDICTION_ROLES.object_food,
  鸡汤: PREDICTION_ROLES.object_food,
  蔬菜汤: PREDICTION_ROLES.object_food,
  番茄汤: PREDICTION_ROLES.object_food,
  开心果: PREDICTION_ROLES.object_food,

  // object_med
  药: PREDICTION_ROLES.object_med,
  药片: PREDICTION_ROLES.object_med,
  体温计: PREDICTION_ROLES.object_med,
  助听器: PREDICTION_ROLES.object_med,
  吸入器: PREDICTION_ROLES.object_med,
  '（吸药用）吸入器': PREDICTION_ROLES.object_med,
  创可贴: PREDICTION_ROLES.object_med,
  氧气面罩: PREDICTION_ROLES.object_med,
  注射器: PREDICTION_ROLES.object_med,
  血压: PREDICTION_ROLES.object_med,
  尿布: PREDICTION_ROLES.object_med,

  // body_part
  肚子: PREDICTION_ROLES.body_part,
  头: PREDICTION_ROLES.body_part,
  喉咙: PREDICTION_ROLES.body_part,
  后背: PREDICTION_ROLES.body_part,
  脖子: PREDICTION_ROLES.body_part,
  肩膀: PREDICTION_ROLES.body_part,
  双臂: PREDICTION_ROLES.body_part,
  右手: PREDICTION_ROLES.body_part,
  左手: PREDICTION_ROLES.body_part,
  胳膊肘: PREDICTION_ROLES.body_part,
  手指: PREDICTION_ROLES.body_part,
  腿: PREDICTION_ROLES.body_part,
  脚: PREDICTION_ROLES.body_part,
  膝盖: PREDICTION_ROLES.body_part,
  髋部: PREDICTION_ROLES.body_part,
  臀部: PREDICTION_ROLES.body_part,
  牙齿: PREDICTION_ROLES.body_part,
  牙龈: PREDICTION_ROLES.body_part,
  眼睛: PREDICTION_ROLES.body_part,
  双眼: PREDICTION_ROLES.body_part,
  耳朵: PREDICTION_ROLES.body_part,
  面部: PREDICTION_ROLES.body_part,

  // symptom
  我痛: PREDICTION_ROLES.symptom,
  痛: PREDICTION_ROLES.symptom,
  疼: PREDICTION_ROLES.symptom,
  我这里疼: PREDICTION_ROLES.symptom,
  有一点疼: PREDICTION_ROLES.symptom,
  有些疼: PREDICTION_ROLES.symptom,
  很疼: PREDICTION_ROLES.symptom,
  非常疼: PREDICTION_ROLES.symptom,
  我不舒服: PREDICTION_ROLES.symptom,
  不舒服: PREDICTION_ROLES.symptom,
  肚子疼: PREDICTION_ROLES.symptom,
  头痛: PREDICTION_ROLES.symptom,
  背痛: PREDICTION_ROLES.symptom,
  腰背痛: PREDICTION_ROLES.symptom,
  牙痛: PREDICTION_ROLES.symptom,
  痒: PREDICTION_ROLES.symptom,
  想吐: PREDICTION_ROLES.symptom,
  皮疹: PREDICTION_ROLES.symptom,
  伤口: PREDICTION_ROLES.symptom,
  我饿了: PREDICTION_ROLES.symptom,
  饿: PREDICTION_ROLES.symptom,
  我渴了: PREDICTION_ROLES.symptom,
  渴: PREDICTION_ROLES.symptom,
  热: PREDICTION_ROLES.symptom,
  冷: PREDICTION_ROLES.symptom,
  开心: PREDICTION_ROLES.symptom,
  伤心: PREDICTION_ROLES.symptom,
  生气: PREDICTION_ROLES.symptom,
  害怕: PREDICTION_ROLES.symptom,
  困惑: PREDICTION_ROLES.symptom,
  兴奋: PREDICTION_ROLES.symptom,
  放松: PREDICTION_ROLES.symptom,
  洒了: PREDICTION_ROLES.symptom,
  掉了: PREDICTION_ROLES.symptom,
  找不到: PREDICTION_ROLES.symptom,

  // complete_need
  我要喝水: PREDICTION_ROLES.complete_need,
  我想上厕所: PREDICTION_ROLES.complete_need,
  上厕所: PREDICTION_ROLES.complete_need,
  请叫医生: PREDICTION_ROLES.complete_need,
  请叫家人: PREDICTION_ROLES.complete_need,
  再说一次: PREDICTION_ROLES.complete_need,
  说慢一点: PREDICTION_ROLES.complete_need,
  我说不出话: PREDICTION_ROLES.complete_need,
  等一下: PREDICTION_ROLES.pragmatic,

  // pragmatic
  是: PREDICTION_ROLES.pragmatic,
  好: PREDICTION_ROLES.pragmatic,
  坏: PREDICTION_ROLES.pragmatic,
  你好: PREDICTION_ROLES.pragmatic,
  再见: PREDICTION_ROLES.pragmatic,
  谢谢: PREDICTION_ROLES.pragmatic,
  请: PREDICTION_ROLES.pragmatic,
  停止: PREDICTION_ROLES.pragmatic,
  请解释: PREDICTION_ROLES.pragmatic,
  一点: PREDICTION_ROLES.pragmatic,
  一会儿: PREDICTION_ROLES.pragmatic,
  和: PREDICTION_ROLES.pragmatic,
  说不清: PREDICTION_ROLES.pragmatic,

  // question
  什么: PREDICTION_ROLES.question,
  为什么: PREDICTION_ROLES.question,
  怎么: PREDICTION_ROLES.question,
  多少: PREDICTION_ROLES.question,
  什么时候: PREDICTION_ROLES.question,
  哪个: PREDICTION_ROLES.question,
  哪里: PREDICTION_ROLES.question,
  在哪里: PREDICTION_ROLES.question,
  你是不是: PREDICTION_ROLES.question,

  // common care objects / modifiers without labelKey
  手机: PREDICTION_ROLES.object_care,
  罐头: PREDICTION_ROLES.object_care,
  照片: PREDICTION_ROLES.object_care,
  房间: PREDICTION_ROLES.object_care,
  医生: PREDICTION_ROLES.object_care,
  护士: PREDICTION_ROLES.object_care,
  家人: PREDICTION_ROLES.object_care,
  夜晚: PREDICTION_ROLES.modifier,
  时间: PREDICTION_ROLES.modifier,
  物体热: PREDICTION_ROLES.modifier,
  高: PREDICTION_ROLES.modifier,
  旧: PREDICTION_ROLES.modifier
});

// Step 2A: labelKey / keyPath prefix mapping
const KEY_PREFIX_ROLE_RULES = Object.freeze([
  ['symbol.healthcarebodyparts.', PREDICTION_ROLES.body_part],
  ['symbol.healthcaremedicalconditions.', PREDICTION_ROLES.symptom],
  ['symbol.healthcaremedicalitems.', PREDICTION_ROLES.object_med],
  ['symbol.drinktype.', PREDICTION_ROLES.object_drink],
  ['symbol.drinkcontainersandmeasures.', PREDICTION_ROLES.object_drink],
  ['symbol.foodfeedingandeating.toeat', PREDICTION_ROLES.verb_eat],
  ['symbol.foodkitchenactions.', PREDICTION_ROLES.verb_care],
  ['symbol.foodkitchenitems.', PREDICTION_ROLES.object_care],
  ['symbol.food', PREDICTION_ROLES.object_food],
  ['symbol.peopleactions.', PREDICTION_ROLES.verb_care],
  ['symbol.healthcaregroomingactivities.', PREDICTION_ROLES.verb_care],
  ['symbol.toolsactions.', PREDICTION_ROLES.verb_care],
  ['symbol.artmaking.', PREDICTION_ROLES.verb_care],
  ['cboard.symbol.toplay', PREDICTION_ROLES.verb_care],
  ['cboard.symbol.togo', PREDICTION_ROLES.verb_care],
  ['cboard.symbol.towatch', PREDICTION_ROLES.verb_care],
  ['cboard.symbol.tosolve', PREDICTION_ROLES.verb_care],
  ['symbol.communicationconversation.', PREDICTION_ROLES.pragmatic],
  ['symbol.question.', PREDICTION_ROLES.question],
  ['symbol.descriptive', PREDICTION_ROLES.modifier],
  ['symbol.number.', PREDICTION_ROLES.modifier],
  ['symbol.artcolour.', PREDICTION_ROLES.modifier],
  ['symbol.environmentweather.', PREDICTION_ROLES.modifier],
  ['symbol.healthcaregroomingitems.', PREDICTION_ROLES.object_care],
  ['symbol.clothes', PREDICTION_ROLES.object_care],
  ['symbol.building', PREDICTION_ROLES.object_care],
  ['symbol.electrical', PREDICTION_ROLES.object_care],
  ['symbol.transport', PREDICTION_ROLES.object_care],
  ['symbol.peoplerelationship.', PREDICTION_ROLES.object_care],
  ['symbol.peopleprofession.', PREDICTION_ROLES.object_care],
  ['symbol.peopledescriptive.', PREDICTION_ROLES.modifier],
  ['symbol.leisure', PREDICTION_ROLES.object_care],
  ['symbol.sport', PREDICTION_ROLES.object_care],
  ['symbol.workandschool', PREDICTION_ROLES.object_care],
  ['symbol.animal', PREDICTION_ROLES.object_care],
  ['symbol.plantsandtrees.', PREDICTION_ROLES.object_care],
  ['symbol.countryflags.', PREDICTION_ROLES.object_care],
  ['symbol.celebration', PREDICTION_ROLES.object_care],
  ['symbol.holidayandtravel.', PREDICTION_ROLES.object_care],
  ['symbol.money.', PREDICTION_ROLES.object_care],
  ['symbol.computericon.', PREDICTION_ROLES.object_care],
  ['symbol.religiongeneral.', PREDICTION_ROLES.object_care],
  ['symbol.science.', PREDICTION_ROLES.object_care],
  ['symbol.toolsworkshop.', PREDICTION_ROLES.object_care],
  ['symbol.military.', PREDICTION_ROLES.object_care],
  ['cboard.symbol.transport', PREDICTION_ROLES.object_care]
]);

// Step 2B: Built-in Cboard boardId semantic fallback
const BOARD_ID_ROLE_MAP = Object.freeze({
  root: PREDICTION_ROLES.pragmatic,
  'BJgYav2vp-': PREDICTION_ROLES.pragmatic,
  'pi-repair-v1': PREDICTION_ROLES.pragmatic,
  'pi-core-words-v1': PREDICTION_ROLES.verb_care,
  rJ3FTw2D6b: PREDICTION_ROLES.body_part,
  Bk6tTD2vaZ: PREDICTION_ROLES.body_part,
  'HJmKTw2vT-': PREDICTION_ROLES.object_drink,
  'r1-FTvnvaW': PREDICTION_ROLES.object_food,
  'r1ftpPhPa-': PREDICTION_ROLES.object_food,
  SkEF6D2DaW: PREDICTION_ROLES.object_food,
  HkBY6DhwTW: PREDICTION_ROLES.object_food,
  'S1It6P2Pp-': PREDICTION_ROLES.object_food,
  'HkYF6DnP6-': PREDICTION_ROLES.symptom,
  SkmWY6DhwpW: PREDICTION_ROLES.object_med,
  SywlK6Phv6Z: PREDICTION_ROLES.verb_care,
  BkmeFaw3DpZ: PREDICTION_ROLES.verb_care,
  B1SWKaDhPpZ: PREDICTION_ROLES.question,
  BJRtpPnP6b: PREDICTION_ROLES.modifier,
  HJgeKTv3vpW: PREDICTION_ROLES.modifier,
  H1bgYTD2DaW: PREDICTION_ROLES.modifier,
  HkfgYpv2vaW: PREDICTION_ROLES.modifier,
  HkclK6DnDTb: PREDICTION_ROLES.modifier,
  SkNbtaP3vaZ: PREDICTION_ROLES.modifier
});

const EXTRA_BOARD_ID_ROLES = Object.freeze({
  'H1y-FaPnvaW': PREDICTION_ROLES.modifier,
  BJ5KawhwTZ: PREDICTION_ROLES.object_care,
  HJiKTPnv6Z: PREDICTION_ROLES.object_care,
  'ry1eFpwhDp-': PREDICTION_ROLES.object_care,
  S1VlYTPnwTZ: PREDICTION_ROLES.object_care,
  Hyrgt6D2D6W: PREDICTION_ROLES.object_care,
  'SkUlYTw3wT-': PREDICTION_ROLES.object_care,
  S1uxKpvhPpb: PREDICTION_ROLES.object_care,
  BkFxtpD3wpW: PREDICTION_ROLES.object_care,
  HkslFaD3PTZ: PREDICTION_ROLES.object_care,
  BJ2lK6v3DaZ: PREDICTION_ROLES.object_care,
  'rypgFTD3wT-': PREDICTION_ROLES.object_care,
  'Bye-FTD2vpZ': PREDICTION_ROLES.object_care,
  'Hy-bFTw3vT-': PREDICTION_ROLES.object_care,
  'HJfWFav3vp-': PREDICTION_ROLES.object_care,
  ryLbKpv3PpZ: PREDICTION_ROLES.object_care,
  ryvbt6w2D6W: PREDICTION_ROLES.object_care,
  'SJO-YpP3w6b': PREDICTION_ROLES.object_care,
  HkKbYpwnw6b: PREDICTION_ROLES.object_care,
  'Syc-KawhDa-': PREDICTION_ROLES.object_care,
  'H1iZY6DnvT-': PREDICTION_ROLES.object_care,
  BJ3Wt6whwaW: PREDICTION_ROLES.object_care,
  'Bk6-t6vnva-': PREDICTION_ROLES.object_care,
  'tuyujia-reviewed-common-v1': PREDICTION_ROLES.object_care
});

// Step 3: Existing communication.category fallback (caregiver custom cards)
const CATEGORY_ROLE_MAP = Object.freeze({
  drink: PREDICTION_ROLES.object_drink,
  drinks: PREDICTION_ROLES.object_drink,
  food: PREDICTION_ROLES.object_food,
  medical: PREDICTION_ROLES.symptom,
  actions: PREDICTION_ROLES.verb_care,
  action: PREDICTION_ROLES.verb_care,
  emotions: PREDICTION_ROLES.symptom,
  emotion: PREDICTION_ROLES.symptom,
  description: PREDICTION_ROLES.modifier,
  objects: PREDICTION_ROLES.object_care,
  object: PREDICTION_ROLES.object_care,
  core: PREDICTION_ROLES.pragmatic
});

export function inferPictogramRole(tile, fallbackBoardId = '') {
  if (!tile || typeof tile !== 'object') return PREDICTION_ROLES.unknown;

  const label = normalizeText(tile.label);
  if (label && EXACT_LABEL_ROLE_MAP[label]) {
    return EXACT_LABEL_ROLE_MAP[label];
  }

  const synonyms =
    tile.communication && Array.isArray(tile.communication.synonyms)
      ? tile.communication.synonyms
      : [];
  for (let i = 0; i < synonyms.length; i += 1) {
    const syn = normalizeText(synonyms[i]);
    if (syn && EXACT_LABEL_ROLE_MAP[syn]) {
      return EXACT_LABEL_ROLE_MAP[syn];
    }
  }

  const keyPath = normalizeKey(tile.keyPath || tile.labelKey);
  if (keyPath) {
    for (let i = 0; i < KEY_PREFIX_ROLE_RULES.length; i += 1) {
      const [prefix, role] = KEY_PREFIX_ROLE_RULES[i];
      if (keyPath.startsWith(prefix)) {
        return role;
      }
    }
  }

  const boardId = normalizeText(tile.boardId || fallbackBoardId);
  if (boardId) {
    if (BOARD_ID_ROLE_MAP[boardId]) return BOARD_ID_ROLE_MAP[boardId];
    if (EXTRA_BOARD_ID_ROLES[boardId]) return EXTRA_BOARD_ID_ROLES[boardId];
  }

  const category = normalizeKey(
    (tile.communication && tile.communication.category) ||
      tile.tuyujiaCategory ||
      tile.category
  );
  if (category && CATEGORY_ROLE_MAP[category]) {
    return CATEGORY_ROLE_MAP[category];
  }

  return PREDICTION_ROLES.unknown;
}

export function isNegationTile(tile, fallbackBoardId = '') {
  return inferPictogramRole(tile, fallbackBoardId) === PREDICTION_ROLES.negation;
}

export function isAffirmativeConflictTile(tile, fallbackBoardId = '') {
  const role = inferPictogramRole(tile, fallbackBoardId);
  if (role === PREDICTION_ROLES.modal || role === PREDICTION_ROLES.negation) {
    return true;
  }
  const label = normalizeText(tile && tile.label);
  return AFFIRMATIVE_PRAGMATIC_LABELS.has(label);
}

export function isDrinkModifierOrUtensil(label) {
  return DRINK_MODIFIER_LABELS.has(normalizeText(label));
}

// ============================================================================
// Layer 2: Chinese Daily-Care 3-gram & 2-gram Prior Collocations (~65 anchors)
// ============================================================================

export const CARE_TRIGRAM_PRIORS = Object.freeze({
  '我|要': Object.freeze([
    ['喝'],
    ['水'],
    ['吃'],
    ['我想上厕所', '上厕所'],
    ['吃药'],
    ['帮帮我', '帮忙'],
    ['睡觉', '休息', '（男士）睡觉'],
    ['递给我', '给我'],
    ['吃饭'],
    ['开灯']
  ]),
  '我|我想': Object.freeze([
    ['喝'],
    ['水'],
    ['吃'],
    ['我想上厕所', '上厕所'],
    ['休息', '睡觉', '（男士）睡觉'],
    ['吃药'],
    ['帮帮我', '帮忙'],
    ['回家']
  ]),
  '我|我需要': Object.freeze([
    ['帮帮我', '帮忙'],
    ['水'],
    ['药'],
    ['吃药'],
    ['我想上厕所', '上厕所'],
    ['请叫医生'],
    ['休息'],
    ['递给我', '给我']
  ]),
  '我|不要': Object.freeze([
    ['喝'],
    ['吃'],
    ['药'],
    ['吃药'],
    ['水'],
    ['茶'],
    ['牛奶', '奶'],
    ['停止']
  ]),
  '我|不': Object.freeze([
    ['喝'],
    ['吃'],
    ['药'],
    ['吃药'],
    ['水'],
    ['我不舒服'],
    ['停止']
  ]),
  '要|喝': Object.freeze([
    ['水'],
    ['热水'],
    ['冷水'],
    ['茶'],
    ['牛奶', '奶'],
    ['吸管'],
    ['橙汁', '果汁'],
    ['苹果汁']
  ]),
  '我想|喝': Object.freeze([
    ['水'],
    ['热水'],
    ['冷水'],
    ['茶'],
    ['牛奶', '奶'],
    ['吸管'],
    ['橙汁', '果汁'],
    ['苹果汁']
  ]),
  '我|喝': Object.freeze([
    ['水'],
    ['热水'],
    ['冷水'],
    ['茶'],
    ['牛奶', '奶'],
    ['吸管'],
    ['橙汁', '果汁'],
    ['苹果汁']
  ]),
  '不要|喝': Object.freeze([
    ['冷水'],
    ['茶'],
    ['咖啡'],
    ['牛奶', '奶'],
    ['水'],
    ['果汁', '橙汁'],
    ['苹果汁'],
    ['药']
  ]),
  '不|喝': Object.freeze([
    ['冷水'],
    ['茶'],
    ['咖啡'],
    ['牛奶', '奶'],
    ['水'],
    ['果汁', '橙汁']
  ]),
  '要|吃': Object.freeze([
    ['米饭'],
    ['面条'],
    ['粥'],
    ['面包'],
    ['鸡蛋', '煮鸡蛋'],
    ['苹果'],
    ['香蕉'],
    ['水果']
  ]),
  '我想|吃': Object.freeze([
    ['粥'],
    ['面条'],
    ['米饭'],
    ['面包'],
    ['鸡蛋', '煮鸡蛋'],
    ['苹果'],
    ['香蕉'],
    ['水果']
  ]),
  '不要|吃': Object.freeze([
    ['药'],
    ['米饭'],
    ['面条'],
    ['粥'],
    ['面包'],
    ['鸡蛋', '煮鸡蛋']
  ]),
  '喝|水': Object.freeze([
    ['热水'],
    ['冷水'],
    ['吸管'],
    ['递给我', '给我'],
    ['谢谢'],
    ['帮帮我', '帮忙'],
    ['等一下'],
    ['一会儿']
  ]),
  '喝|热水': Object.freeze([
    ['吸管'],
    ['递给我', '给我'],
    ['谢谢'],
    ['等一下'],
    ['帮帮我', '帮忙']
  ]),
  '喝|冷水': Object.freeze([
    ['吸管'],
    ['递给我', '给我'],
    ['谢谢'],
    ['等一下']
  ]),
  '吃|药': Object.freeze([
    ['水'],
    ['热水'],
    ['递给我', '给我'],
    ['等一下'],
    ['帮帮我', '帮忙'],
    ['谢谢']
  ]),
  '肚子|我这里疼': Object.freeze([
    ['药'],
    ['吃药'],
    ['请叫医生'],
    ['我想上厕所', '上厕所'],
    ['热水'],
    ['帮帮我', '帮忙']
  ]),
  '头|我这里疼': Object.freeze([
    ['药'],
    ['吃药'],
    ['请叫医生'],
    ['休息', '睡觉'],
    ['帮帮我', '帮忙']
  ])
});

export const CARE_BIGRAM_PRIORS = Object.freeze({
  // Subject & modal starters
  我: Object.freeze([
    ['要'],
    ['不要'],
    ['喝'],
    ['吃'],
    ['我痛', '我这里疼'],
    ['我不舒服'],
    ['我想上厕所', '上厕所'],
    ['帮帮我', '帮忙']
  ]),
  要: Object.freeze([
    ['喝'],
    ['水'],
    ['吃'],
    ['我想上厕所', '上厕所'],
    ['吃药'],
    ['帮帮我', '帮忙'],
    ['睡觉', '休息', '（男士）睡觉'],
    ['递给我', '给我'],
    ['吃饭']
  ]),
  我想: Object.freeze([
    ['喝'],
    ['水'],
    ['吃'],
    ['我想上厕所', '上厕所'],
    ['休息', '睡觉', '（男士）睡觉'],
    ['吃药'],
    ['帮帮我', '帮忙'],
    ['吃饭']
  ]),
  想: Object.freeze([
    ['喝'],
    ['水'],
    ['吃'],
    ['我想上厕所', '上厕所'],
    ['休息', '睡觉'],
    ['回家']
  ]),
  我需要: Object.freeze([
    ['帮帮我', '帮忙'],
    ['水'],
    ['药'],
    ['吃药'],
    ['我想上厕所', '上厕所'],
    ['请叫医生'],
    ['递给我', '给我'],
    ['休息']
  ]),

  // Negations (strictly zero affirmative modals/yes!)
  不要: Object.freeze([
    ['水'],
    ['药'],
    ['吃药'],
    ['喝'],
    ['吃'],
    ['茶'],
    ['牛奶', '奶'],
    ['停止']
  ]),
  不: Object.freeze([
    ['喝'],
    ['吃'],
    ['药'],
    ['吃药'],
    ['水'],
    ['我不舒服'],
    ['停止'],
    ['等一下']
  ]),
  不对: Object.freeze([
    ['不是这个'],
    ['再说一次'],
    ['等一下'],
    ['指给我看'],
    ['给我选项'],
    ['写下来']
  ]),
  不是这个: Object.freeze([
    ['等一下'],
    ['指给我看'],
    ['给我选项'],
    ['再说一次'],
    ['停止']
  ]),
  我不喜欢: Object.freeze([['水'], ['茶'], ['牛奶'], ['药'], ['停止']]),

  // Drinking & beverages
  喝: Object.freeze([
    ['水'],
    ['热水'],
    ['冷水'],
    ['茶'],
    ['牛奶', '奶'],
    ['吸管'],
    ['橙汁', '果汁'],
    ['苹果汁']
  ]),
  倒水: Object.freeze([
    ['热水'],
    ['冷水'],
    ['水'],
    ['杯子', '玻璃杯'],
    ['递给我', '给我'],
    ['谢谢']
  ]),
  水: Object.freeze([
    ['喝'],
    ['递给我', '给我', '给'],
    ['不要'],
    ['热水'],
    ['冷水'],
    ['吸管'],
    ['谢谢']
  ]),
  热水: Object.freeze([
    ['喝'],
    ['递给我', '给我', '给'],
    ['吸管'],
    ['不要'],
    ['谢谢']
  ]),
  冷水: Object.freeze([
    ['喝'],
    ['递给我', '给我', '给'],
    ['吸管'],
    ['不要'],
    ['谢谢']
  ]),
  温水: Object.freeze([
    ['喝'],
    ['递给我', '给我', '给'],
    ['吸管'],
    ['不要'],
    ['谢谢']
  ]),
  茶: Object.freeze([['喝'], ['递给我', '给我', '给'], ['不要'], ['热水']]),
  牛奶: Object.freeze([['喝'], ['递给我', '给我', '给'], ['不要'], ['吸管']]),
  咖啡: Object.freeze([['喝'], ['递给我', '给我', '给'], ['不要'], ['热水']]),
  果汁: Object.freeze([['喝'], ['递给我', '给我', '给'], ['不要'], ['吸管']]),
  橙汁: Object.freeze([['喝'], ['递给我', '给我', '给'], ['不要'], ['吸管']]),
  苹果汁: Object.freeze([['喝'], ['递给我', '给我', '给'], ['不要'], ['吸管']]),
  吸管: Object.freeze([['喝'], ['水'], ['热水'], ['递给我', '给我'], ['谢谢']]),
  我要喝水: Object.freeze([
    ['热水'],
    ['冷水'],
    ['吸管'],
    ['递给我', '给我'],
    ['谢谢'],
    ['等一下']
  ]),

  // Eating & food
  吃: Object.freeze([
    ['粥'],
    ['面条'],
    ['米饭'],
    ['面包'],
    ['鸡蛋', '煮鸡蛋'],
    ['苹果'],
    ['香蕉'],
    ['水果']
  ]),
  吃饭: Object.freeze([
    ['米饭'],
    ['面条'],
    ['粥'],
    ['汤'],
    ['喝'],
    ['水'],
    ['勺子'],
    ['谢谢']
  ]),
  我饿了: Object.freeze([
    ['吃'],
    ['吃饭'],
    ['粥'],
    ['面条'],
    ['米饭'],
    ['面包'],
    ['鸡蛋', '煮鸡蛋'],
    ['水果']
  ]),
  饿: Object.freeze([
    ['吃'],
    ['吃饭'],
    ['粥'],
    ['面条'],
    ['米饭'],
    ['面包'],
    ['鸡蛋'],
    ['水果']
  ]),
  我渴了: Object.freeze([
    ['喝'],
    ['水'],
    ['热水'],
    ['冷水'],
    ['茶'],
    ['牛奶', '奶'],
    ['吸管'],
    ['递给我', '给我']
  ]),
  渴: Object.freeze([
    ['喝'],
    ['水'],
    ['热水'],
    ['冷水'],
    ['茶'],
    ['牛奶', '奶'],
    ['递给我', '给我']
  ]),

  // Body parts -> Symptoms & medical actions (zero body-part-to-body-part!)
  肚子: Object.freeze([
    ['肚子疼'],
    ['我这里疼', '我痛'],
    ['我不舒服'],
    ['想吐'],
    ['痒'],
    ['我饿了'],
    ['我想上厕所', '上厕所'],
    ['请叫医生'],
    ['药']
  ]),
  头: Object.freeze([
    ['头痛'],
    ['我这里疼', '我痛'],
    ['我不舒服'],
    ['药'],
    ['吃药'],
    ['休息', '睡觉'],
    ['请叫医生'],
    ['帮帮我', '帮忙']
  ]),
  喉咙: Object.freeze([
    ['我这里疼', '我痛'],
    ['痒'],
    ['我不舒服'],
    ['喝'],
    ['热水'],
    ['水'],
    ['药'],
    ['请叫医生']
  ]),
  后背: Object.freeze([
    ['背痛'],
    ['我这里疼', '我痛'],
    ['我不舒服'],
    ['痒'],
    ['翻身'],
    ['休息'],
    ['药'],
    ['请叫医生']
  ]),
  脖子: Object.freeze([
    ['我这里疼', '我痛'],
    ['我不舒服'],
    ['痒'],
    ['休息'],
    ['翻身'],
    ['请叫医生']
  ]),
  牙齿: Object.freeze([
    ['牙痛'],
    ['我这里疼', '我痛'],
    ['我不舒服'],
    ['药'],
    ['吃药'],
    ['请叫医生']
  ]),
  牙龈: Object.freeze([
    ['牙痛'],
    ['我这里疼', '我痛'],
    ['我不舒服'],
    ['药'],
    ['请叫医生']
  ]),
  腿: Object.freeze([
    ['我这里疼', '我痛'],
    ['我不舒服'],
    ['痒'],
    ['翻身'],
    ['站起来'],
    ['坐'],
    ['帮帮我', '帮忙'],
    ['请叫医生']
  ]),
  脚: Object.freeze([
    ['我这里疼', '我痛'],
    ['我不舒服'],
    ['痒'],
    ['走路'],
    ['帮帮我', '帮忙'],
    ['请叫医生']
  ]),
  膝盖: Object.freeze([
    ['我这里疼', '我痛'],
    ['我不舒服'],
    ['药'],
    ['坐'],
    ['帮帮我', '帮忙'],
    ['请叫医生']
  ]),
  眼睛: Object.freeze([
    ['我这里疼', '我痛'],
    ['痒'],
    ['我不舒服'],
    ['眼镜'],
    ['关灯'],
    ['请叫医生']
  ]),
  耳朵: Object.freeze([
    ['我这里疼', '我痛'],
    ['痒'],
    ['我不舒服'],
    ['助听器'],
    ['说慢一点'],
    ['请叫医生']
  ]),

  // Symptoms & medical
  吃药: Object.freeze([
    ['水'],
    ['热水'],
    ['递给我', '给我'],
    ['等一下'],
    ['帮帮我', '帮忙'],
    ['谢谢']
  ]),
  药: Object.freeze([
    ['吃药'],
    ['递给我', '给我'],
    ['水'],
    ['热水'],
    ['不要'],
    ['请叫医生']
  ]),
  药片: Object.freeze([
    ['吃药'],
    ['水'],
    ['热水'],
    ['递给我', '给我'],
    ['请叫医生']
  ]),
  我痛: Object.freeze([
    ['药'],
    ['吃药'],
    ['请叫医生'],
    ['帮帮我', '帮忙'],
    ['我不舒服'],
    ['肚子'],
    ['头'],
    ['后背']
  ]),
  我这里疼: Object.freeze([
    ['药'],
    ['吃药'],
    ['请叫医生'],
    ['帮帮我', '帮忙'],
    ['我不舒服'],
    ['热水'],
    ['休息']
  ]),
  疼: Object.freeze([
    ['药'],
    ['吃药'],
    ['请叫医生'],
    ['帮帮我', '帮忙'],
    ['我不舒服'],
    ['休息']
  ]),
  痛: Object.freeze([
    ['药'],
    ['吃药'],
    ['请叫医生'],
    ['帮帮我', '帮忙'],
    ['我不舒服'],
    ['休息']
  ]),
  肚子疼: Object.freeze([
    ['药'],
    ['吃药'],
    ['我想上厕所', '上厕所'],
    ['请叫医生'],
    ['热水'],
    ['帮帮我', '帮忙'],
    ['想吐'],
    ['休息']
  ]),
  头痛: Object.freeze([
    ['药'],
    ['吃药'],
    ['休息', '睡觉'],
    ['请叫医生'],
    ['帮帮我', '帮忙'],
    ['关灯'],
    ['热水']
  ]),
  背痛: Object.freeze([
    ['翻身'],
    ['药'],
    ['吃药'],
    ['休息'],
    ['帮帮我', '帮忙'],
    ['请叫医生']
  ]),
  牙痛: Object.freeze([
    ['药'],
    ['吃药'],
    ['请叫医生'],
    ['冷水'],
    ['帮帮我', '帮忙']
  ]),
  我不舒服: Object.freeze([
    ['请叫医生'],
    ['请叫家人'],
    ['帮帮我', '帮忙'],
    ['药'],
    ['吃药'],
    ['休息'],
    ['想吐'],
    ['热水']
  ]),
  想吐: Object.freeze([
    ['帮帮我', '帮忙'],
    ['我想上厕所', '上厕所'],
    ['请叫医生'],
    ['水'],
    ['热水'],
    ['抽纸']
  ]),
  痒: Object.freeze([
    ['帮帮我', '帮忙'],
    ['药'],
    ['后背'],
    ['腿'],
    ['请叫医生']
  ]),

  // Care actions & daily assistance
  给: Object.freeze([
    ['水'],
    ['茶'],
    ['手机'],
    ['药'],
    ['热水'],
    ['抽纸'],
    ['眼镜'],
    ['谢谢']
  ]),
  给我: Object.freeze([
    ['水'],
    ['茶'],
    ['手机'],
    ['药'],
    ['热水'],
    ['抽纸'],
    ['谢谢']
  ]),
  递给我: Object.freeze([
    ['水'],
    ['茶'],
    ['手机'],
    ['药'],
    ['热水'],
    ['吸管'],
    ['眼镜'],
    ['抽纸']
  ]),
  帮帮我: Object.freeze([
    ['我想上厕所', '上厕所'],
    ['翻身'],
    ['坐'],
    ['站起来'],
    ['喝'],
    ['吃药'],
    ['请叫医生'],
    ['请叫家人']
  ]),
  帮忙: Object.freeze([
    ['我想上厕所', '上厕所'],
    ['翻身'],
    ['坐'],
    ['站起来'],
    ['递给我', '给我'],
    ['开灯'],
    ['开门'],
    ['请叫家人']
  ]),
  我想上厕所: Object.freeze([
    ['帮帮我', '帮忙'],
    ['现在'],
    ['尿布'],
    ['抽纸'],
    ['洗手'],
    ['等一下'],
    ['谢谢']
  ]),
  请叫医生: Object.freeze([
    ['我痛', '我这里疼'],
    ['我不舒服'],
    ['药'],
    ['帮帮我', '帮忙'],
    ['现在']
  ]),
  请叫家人: Object.freeze([
    ['帮帮我', '帮忙'],
    ['我不舒服'],
    ['回家'],
    ['聊天'],
    ['谢谢']
  ]),
  翻身: Object.freeze([
    ['帮帮我', '帮忙'],
    ['后背'],
    ['我这里疼'],
    ['休息'],
    ['谢谢']
  ]),
  休息: Object.freeze([
    ['关灯'],
    ['关门'],
    ['等一下'],
    ['一会儿'],
    ['谢谢']
  ]),
  '（男士）睡觉': Object.freeze([['关灯'], ['关门'], ['夜晚'], ['谢谢']]),
  睡觉: Object.freeze([['关灯'], ['关门'], ['夜晚'], ['谢谢']]),
  去: Object.freeze([
    ['我想上厕所', '上厕所'],
    ['洗澡', '去洗澡'],
    ['休息'],
    ['回家'],
    ['出门'],
    ['诊所']
  ])
});

// Generic fallback anchor list for ANY body_part not explicitly in CARE_BIGRAM_PRIORS
// (e.g., 肩膀, 双臂, 胳膊肘, 手指, 皮肤, 肌肉, 骨头, 嘴唇, 舌头, etc.)
const GENERIC_BODY_PART_ANCHORS = Object.freeze([
  ['我这里疼', '我痛'],
  ['我不舒服'],
  ['痒'],
  ['药'],
  ['有一点疼'],
  ['很疼'],
  ['不疼'],
  ['说不清'],
  ['吃药'],
  ['请叫医生'],
  ['帮帮我', '帮忙'],
  ['休息']
]);

export function analyzeSequenceContext(selectedItems) {
  const items = Array.isArray(selectedItems) ? selectedItems : [];
  let hasSubject = false;
  let hasNegation = false;
  let hasModal = false;
  let hasDrinkVerb = false;
  let hasDrinkObject = false;
  let hasEatVerb = false;
  let hasFoodObject = false;
  let hasMedVerb = false;
  let hasMedObject = false;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const role = item.role;
    const label = item.label;
    if (role === PREDICTION_ROLES.subject) hasSubject = true;
    if (role === PREDICTION_ROLES.negation) hasNegation = true;
    if (role === PREDICTION_ROLES.modal) hasModal = true;
    if (role === PREDICTION_ROLES.verb_drink) hasDrinkVerb = true;
    if (
      role === PREDICTION_ROLES.object_drink &&
      label !== '吸管' &&
      label !== '杯子' &&
      label !== '玻璃杯'
    ) {
      hasDrinkObject = true;
    }
    if (role === PREDICTION_ROLES.verb_eat) hasEatVerb = true;
    if (role === PREDICTION_ROLES.object_food) hasFoodObject = true;
    if (label === '吃药') {
      hasMedVerb = true;
    }
    if (role === PREDICTION_ROLES.object_med) hasMedObject = true;
  }

  const last = items.length ? items[items.length - 1] : null;
  const prev = items.length >= 2 ? items[items.length - 2] : null;
  const lastRole = last ? last.role : PREDICTION_ROLES.unknown;

  const drinkClauseCompleted =
    (hasDrinkVerb && hasDrinkObject) ||
    (last && last.label === '我要喝水');
  const eatClauseCompleted = hasEatVerb && hasFoodObject;
  const medClauseCompleted =
    (hasEatVerb && hasMedObject) || (hasMedVerb && hasDrinkObject);
  const completeNeedSelected = lastRole === PREDICTION_ROLES.complete_need;

  return {
    length: items.length,
    items,
    last,
    prev,
    lastRole,
    lastLabel: last ? last.label : '',
    lastCategory: last ? last.category : '',
    prevLabel: prev ? prev.label : '',
    hasSubject,
    hasNegation,
    hasModal,
    polarity: hasNegation ? 'neg' : 'pos',
    drinkClauseCompleted,
    eatClauseCompleted,
    medClauseCompleted,
    clauseCompleted:
      drinkClauseCompleted ||
      eatClauseCompleted ||
      medClauseCompleted ||
      completeNeedSelected
  };
}

export function computeSlotPenalty(seqCtx, candidate) {
  if (!seqCtx || seqCtx.length === 0) return 0;

  const candRole = candidate.role;
  const candLabel = candidate.label;

  // 1. Subject guardrail: never push bare pronouns ("你/他/我") mid-sentence
  if (candRole === PREDICTION_ROLES.subject) {
    return 100;
  }

  // 2. Negation polarity hard guardrail
  if (seqCtx.hasNegation) {
    if (
      candRole === PREDICTION_ROLES.modal ||
      candRole === PREDICTION_ROLES.negation ||
      AFFIRMATIVE_PRAGMATIC_LABELS.has(candLabel)
    ) {
      return 100;
    }
  } else {
    // Affirmative / neutral flow:
    // Once modal ("要/我想") or action verb ("喝/吃") or body_part or completed clause is entered,
    // block conflicting negation ("不要/不") and redundant modals ("我想/要")
    if (
      seqCtx.hasModal ||
      seqCtx.lastRole === PREDICTION_ROLES.verb_drink ||
      seqCtx.lastRole === PREDICTION_ROLES.verb_eat ||
      seqCtx.lastRole === PREDICTION_ROLES.body_part ||
      seqCtx.clauseCompleted
    ) {
      const allowBodyNoPain =
        seqCtx.lastRole === PREDICTION_ROLES.body_part &&
        !seqCtx.hasModal &&
        !seqCtx.clauseCompleted &&
        candLabel === '不疼';
      if (
        !allowBodyNoPain &&
        (candRole === PREDICTION_ROLES.negation ||
          candRole === PREDICTION_ROLES.modal)
      ) {
        return 100;
      }
    }
  }

  // 3. Body-part guardrail: selecting one body part must NOT suggest sibling body parts
  if (
    seqCtx.lastRole === PREDICTION_ROLES.body_part &&
    candRole === PREDICTION_ROLES.body_part
  ) {
    return 100;
  }

  // 4. Complete-clause convergence guardrail (e.g. "我 -> 喝 -> 水")
  if (seqCtx.drinkClauseCompleted) {
    if (
      candRole === PREDICTION_ROLES.object_food ||
      candRole === PREDICTION_ROLES.verb_drink ||
      candRole === PREDICTION_ROLES.verb_eat
    ) {
      return 100;
    }
    if (
      candRole === PREDICTION_ROLES.object_drink &&
      !isDrinkModifierOrUtensil(candLabel)
    ) {
      return 100;
    }
  } else if (seqCtx.eatClauseCompleted) {
    if (
      candRole === PREDICTION_ROLES.object_food ||
      candRole === PREDICTION_ROLES.verb_eat
    ) {
      return 100;
    }
  }

  return 0;
}

export function computeSlotTransitionScore(seqCtx, candidate) {
  if (!seqCtx || seqCtx.length === 0) return 0;

  const candRole = candidate.role;
  const candLabel = candidate.label;

  // Converge completed clauses onto modifiers, utensils, assistance, and polite closing
  if (seqCtx.drinkClauseCompleted) {
    if (isDrinkModifierOrUtensil(candLabel)) return 1.0;
    if (ASSISTANCE_AND_CLOSING_LABELS.has(candLabel)) return 0.95;
    return 0;
  }

  if (seqCtx.eatClauseCompleted || seqCtx.medClauseCompleted) {
    if (
      candLabel === '水' ||
      candLabel === '热水' ||
      candLabel === '汤' ||
      candLabel === '勺子' ||
      candLabel === '餐巾'
    ) {
      return 0.95;
    }
    if (ASSISTANCE_AND_CLOSING_LABELS.has(candLabel)) return 0.95;
    return 0;
  }

  switch (seqCtx.lastRole) {
    case PREDICTION_ROLES.subject:
      if (candRole === PREDICTION_ROLES.modal) return 1.0;
      if (candRole === PREDICTION_ROLES.negation) return 0.95;
      if (
        candRole === PREDICTION_ROLES.verb_drink ||
        candRole === PREDICTION_ROLES.verb_eat
      ) {
        return 0.95;
      }
      if (
        candRole === PREDICTION_ROLES.verb_care ||
        candRole === PREDICTION_ROLES.symptom
      ) {
        return 0.9;
      }
      if (candRole === PREDICTION_ROLES.complete_need) return 0.85;
      return 0;

    case PREDICTION_ROLES.modal:
      if (
        candRole === PREDICTION_ROLES.verb_drink ||
        candRole === PREDICTION_ROLES.verb_eat ||
        candRole === PREDICTION_ROLES.verb_care ||
        candRole === PREDICTION_ROLES.complete_need
      ) {
        return 1.0;
      }
      if (
        candRole === PREDICTION_ROLES.object_drink ||
        candRole === PREDICTION_ROLES.object_food ||
        candRole === PREDICTION_ROLES.object_med
      ) {
        return 0.95;
      }
      if (candRole === PREDICTION_ROLES.object_care) return 0.65;
      return 0;

    case PREDICTION_ROLES.negation:
      if (
        candRole === PREDICTION_ROLES.object_drink ||
        candRole === PREDICTION_ROLES.object_med ||
        candRole === PREDICTION_ROLES.verb_drink ||
        candRole === PREDICTION_ROLES.verb_eat
      ) {
        return 1.0;
      }
      if (
        candRole === PREDICTION_ROLES.verb_care ||
        candRole === PREDICTION_ROLES.object_food
      ) {
        return 0.95;
      }
      if (candLabel === '停止' || candLabel === '等一下') return 0.9;
      if (candRole === PREDICTION_ROLES.symptom) return 0.75;
      return 0;

    case PREDICTION_ROLES.verb_drink:
      if (candRole === PREDICTION_ROLES.object_drink) return 1.0;
      return 0;

    case PREDICTION_ROLES.verb_eat:
      if (candRole === PREDICTION_ROLES.object_food) return 1.0;
      if (candLabel === '水' || candLabel === '热水') return 0.55;
      return 0;

    case PREDICTION_ROLES.verb_care:
      if (seqCtx.lastLabel === '吃药') {
        if (candLabel === '水' || candLabel === '热水') return 1.0;
        if (ASSISTANCE_AND_CLOSING_LABELS.has(candLabel)) return 0.95;
        return 0;
      }
      if (
        candRole === PREDICTION_ROLES.object_drink ||
        candRole === PREDICTION_ROLES.object_med ||
        candRole === PREDICTION_ROLES.object_care ||
        candRole === PREDICTION_ROLES.complete_need
      ) {
        return 0.85;
      }
      if (ASSISTANCE_AND_CLOSING_LABELS.has(candLabel)) return 0.8;
      return 0;

    case PREDICTION_ROLES.body_part:
      if (
        candRole === PREDICTION_ROLES.symptom ||
        candLabel === '不疼' ||
        candLabel === '说不清'
      ) {
        return 1.0;
      }
      if (
        candLabel === '请叫医生' ||
        candLabel === '我想上厕所' ||
        candLabel === '吃药' ||
        candLabel === '帮帮我' ||
        candLabel === '帮忙'
      ) {
        return 0.95;
      }
      if (candRole === PREDICTION_ROLES.object_med) return 0.85;
      return 0;

    case PREDICTION_ROLES.symptom:
      if (HUNGER_SYMPTOM_LABELS.has(seqCtx.lastLabel)) {
        if (
          candRole === PREDICTION_ROLES.verb_eat ||
          candRole === PREDICTION_ROLES.object_food
        ) {
          return 1.0;
        }
        return 0;
      }
      if (THIRST_SYMPTOM_LABELS.has(seqCtx.lastLabel)) {
        if (
          candRole === PREDICTION_ROLES.verb_drink ||
          candRole === PREDICTION_ROLES.object_drink
        ) {
          return 1.0;
        }
        return 0;
      }
      if (candRole === PREDICTION_ROLES.object_med) return 1.0;
      if (
        candLabel === '吃药' ||
        candLabel === '请叫医生' ||
        candLabel === '请叫家人' ||
        candLabel === '帮帮我' ||
        candLabel === '帮忙' ||
        candLabel === '休息'
      ) {
        return 0.95;
      }
      if (candRole === PREDICTION_ROLES.body_part) return 0.75;
      return 0;

    case PREDICTION_ROLES.object_drink:
      if (candRole === PREDICTION_ROLES.verb_drink) return 1.0;
      if (ASSISTANCE_AND_CLOSING_LABELS.has(candLabel)) return 0.95;
      if (isDrinkModifierOrUtensil(candLabel)) return 0.9;
      if (candRole === PREDICTION_ROLES.negation) return 0.85;
      if (
        candRole === PREDICTION_ROLES.object_drink ||
        (seqCtx.lastCategory && candidate.category === seqCtx.lastCategory)
      ) {
        return 0.35;
      }
      return 0;

    case PREDICTION_ROLES.object_food:
      if (candRole === PREDICTION_ROLES.verb_eat) return 1.0;
      if (ASSISTANCE_AND_CLOSING_LABELS.has(candLabel)) return 0.95;
      if (candRole === PREDICTION_ROLES.negation) return 0.85;
      if (
        candRole === PREDICTION_ROLES.object_food ||
        (seqCtx.lastCategory && candidate.category === seqCtx.lastCategory)
      ) {
        return 0.35;
      }
      return 0;

    case PREDICTION_ROLES.object_med:
      if (candLabel === '吃药' || ASSISTANCE_AND_CLOSING_LABELS.has(candLabel)) {
        return 1.0;
      }
      if (candLabel === '水' || candLabel === '热水') return 0.95;
      if (candLabel === '请叫医生') return 0.9;
      if (candRole === PREDICTION_ROLES.negation) return 0.85;
      if (
        candRole === PREDICTION_ROLES.object_med ||
        (seqCtx.lastCategory && candidate.category === seqCtx.lastCategory)
      ) {
        return 0.35;
      }
      return 0;

    case PREDICTION_ROLES.complete_need:
      if (ASSISTANCE_AND_CLOSING_LABELS.has(candLabel)) return 0.95;
      return 0;

    case PREDICTION_ROLES.object_care:
    case PREDICTION_ROLES.modifier:
    case PREDICTION_ROLES.pragmatic:
    case PREDICTION_ROLES.question:
      if (ASSISTANCE_AND_CLOSING_LABELS.has(candLabel)) return 0.85;
      if (seqCtx.lastCategory && candidate.category === seqCtx.lastCategory) {
        return 0.35;
      }
      return 0;

    case PREDICTION_ROLES.unknown:
    default:
      if (seqCtx.lastCategory && candidate.category === seqCtx.lastCategory) {
        return 0.35;
      }
      return 0;
  }
}

function buildLabelLookups(eligibleCatalog) {
  const byLabel = new Map();
  const bySynonym = new Map();
  for (let i = 0; i < eligibleCatalog.length; i += 1) {
    const item = eligibleCatalog[i];
    if (item.labelKeyNorm) {
      let bucket = byLabel.get(item.labelKeyNorm);
      if (!bucket) {
        bucket = [];
        byLabel.set(item.labelKeyNorm, bucket);
      }
      bucket.push(item);
    }
    const syns = item.synonymKeys;
    for (let s = 0; s < syns.length; s += 1) {
      const syn = syns[s];
      if (!item.excludeKeys.includes(syn)) {
        let synBucket = bySynonym.get(syn);
        if (!synBucket) {
          synBucket = [];
          bySynonym.set(syn, synBucket);
        }
        synBucket.push(item);
      }
    }
  }
  return { byLabel, bySynonym };
}

function pickFromBucket(bucket, usedEntities, preferredBoardId) {
  if (!bucket || !bucket.length) return null;
  let firstValid = null;
  for (let i = 0; i < bucket.length; i += 1) {
    const item = bucket[i];
    if (usedEntities.has(item.entityKey)) continue;
    if (preferredBoardId && item.boardId === preferredBoardId) return item;
    if (!firstValid) firstValid = item;
  }
  return firstValid;
}

function matchSlotGroupsToEntities(
  slotGroups,
  eligibleCatalog,
  selectedEntityKeys,
  preferredBoardId,
  baseScore,
  stepDecay
) {
  const scoresByEntity = new Map();
  const suppressedLabelKeys = new Set();
  if (!slotGroups || !slotGroups.length) {
    return { scoresByEntity, suppressedLabelKeys };
  }

  const { byLabel, bySynonym } = buildLabelLookups(eligibleCatalog);
  const usedEntities = new Set(selectedEntityKeys);

  for (let slotIdx = 0; slotIdx < slotGroups.length; slotIdx += 1) {
    const group = slotGroups[slotIdx];
    let matched = null;

    // Pass 1: exact label match in priority order (O(1) bucket lookup)
    for (let g = 0; g < group.length; g += 1) {
      const targetLabel = normalizeKey(group[g]);
      matched = pickFromBucket(
        byLabel.get(targetLabel),
        usedEntities,
        preferredBoardId
      );
      if (matched) break;
    }

    // Pass 2: communication.synonyms fallback if no exact label exists on current boards
    if (!matched) {
      for (let g = 0; g < group.length; g += 1) {
        const targetLabel = normalizeKey(group[g]);
        matched = pickFromBucket(
          bySynonym.get(targetLabel),
          usedEntities,
          preferredBoardId
        );
        if (matched) break;
      }
    }

    if (matched) {
      usedEntities.add(matched.entityKey);
      const score = Math.max(0.25, baseScore - slotIdx * stepDecay);
      scoresByEntity.set(matched.entityKey, {
        score,
        preferredItemKey: matched.key
      });
      if (group.length > 1) {
        const chosenNorm = matched.labelKeyNorm;
        for (let g = 0; g < group.length; g += 1) {
          const altNorm = normalizeKey(group[g]);
          if (altNorm && altNorm !== chosenNorm) {
            suppressedLabelKeys.add(altNorm);
          }
        }
      }
    }
  }

  return { scoresByEntity, suppressedLabelKeys };
}

export function buildPriorScoreMap(
  seqCtx,
  eligibleCatalog,
  selectedEntityKeys,
  activeBoardId = ''
) {
  const empty = {
    scoresByEntity: new Map(),
    suppressedLabelKeys: new Set()
  };
  const preferredBoardId = normalizeText(activeBoardId);
  if (!seqCtx || seqCtx.length === 0) return empty;

  // 1. Check 3-gram priors first (base = 1.0)
  if (seqCtx.length >= 2 && seqCtx.prevLabel && seqCtx.lastLabel) {
    const trigramKey = `${seqCtx.prevLabel}|${seqCtx.lastLabel}`;
    let trigramSlots = CARE_TRIGRAM_PRIORS[trigramKey];

    // If prefix has negation (e.g. "我 -> 不要 -> 喝"), prefer negated trigram
    if (!trigramSlots && seqCtx.hasNegation && seqCtx.lastLabel) {
      trigramSlots = CARE_TRIGRAM_PRIORS[`不要|${seqCtx.lastLabel}`];
    }

    if (trigramSlots && trigramSlots.length) {
      return matchSlotGroupsToEntities(
        trigramSlots,
        eligibleCatalog,
        selectedEntityKeys,
        preferredBoardId,
        1.0,
        0.03
      );
    }
  }

  // 2. Check 2-gram priors (base = 0.75)
  let bigramSlots = CARE_BIGRAM_PRIORS[seqCtx.lastLabel];
  if (
    !bigramSlots &&
    seqCtx.lastRole === PREDICTION_ROLES.body_part
  ) {
    bigramSlots = GENERIC_BODY_PART_ANCHORS;
  }

  if (bigramSlots && bigramSlots.length) {
    return matchSlotGroupsToEntities(
      bigramSlots,
      eligibleCatalog,
      selectedEntityKeys,
      preferredBoardId,
      0.75,
      0.025
    );
  }

  return empty;
}
