import reviewedArasaac from './picinterpreterReviewedArasaac.json';
import { getPictogramAttribution, DEVICE_PRIVATE_PICTOGRAM_PROVIDER } from './pictogramAttribution';
import {
  getAacSourcePriority,
  isExternalNonAacPhotoCandidate
} from './aacSourcePolicy';

// Local retrieval links reuse the same catalog and source identities. None of
// these links grants automatic adoption or creates a global learned synonym.
// Visual inspection: tuyujia-meaning-candidates-20261025/existing-assets-audit.png.
const LOCAL_CANDIDATE_LINKS = [
  // Public supplemental images: prior pixel audits 2026-10-15/18 and 11-06.
  { tokens: ['吃饭'], provider: 'arasaac', source: '38057', label: '吃饭', relation: 'equivalent', hint: '围桌用餐，无早午晚标记；否定与时间仍按原话' },
  ...['4570', '12252'].map(source => ({ tokens: ['帮忙', '帮助', '请帮忙'], provider: 'arasaac', source, label: '帮忙', relation: 'equivalent', hint: '日常伸手相助，不指定帮助谁，不表示经济补助' })),
  { tokens: ['出门', '出去'], provider: 'arasaac', source: '2806', label: '出门', relation: 'equivalent', hint: '从门内向外，不是返回家中' },
  ...['36544', '37217'].map(source => ({ tokens: ['聊天', '聊', '交谈', '谈话'], provider: 'arasaac', source, label: '聊天', relation: 'equivalent', hint: '人与人交谈，不是单独说出一个字' })),
  { tokens: ['一会儿', '片刻'], provider: 'arasaac', source: '22633', label: '一会儿', relation: 'equivalent', hint: '短时间，不代表钟点或数量' },
  ...['3372', '8322'].map(source => ({ tokens: ['开心果'], provider: 'arasaac', source, label: '开心果', relation: 'equivalent', hint: '开心果坚果，不是开心情绪' })),
  // Pixel/source audit: outputs/tuyujia-actions-backfill-20261108/.
  // These are action concepts, never aliases for medicine objects or home.
  { tokens: ['吃药', '服药'], provider: 'arasaac', source: '30117', label: '吃药', relation: 'equivalent', hint: '口服药的动作；图用药片示意，不指定药名、剂量或由谁喂药' },
  { tokens: ['回家'], provider: 'arasaac', source: '29714', label: '回家', relation: 'equivalent', hint: '返回房屋的方向；不代表离家或单独的家这个地点' },
  { tokens: ['倒水'], provider: 'arasaac', source: '7298', label: '倒水', relation: 'equivalent', hint: '壶中液体倒入杯子；谁给谁倒、否定和时间仍保留原句' },
  { tokens: ['洒了', '洒', '洒出来'], source: 'spill_,_to.svg', label: '洒了', relation: 'equivalent', hint: '杯中液体倾洒流出；具体哪种液体仍按原句' },
  { tokens: ['下楼', '下楼梯', '走下楼梯'], provider: 'arasaac', source: '6053', label: '下楼', relation: 'equivalent', hint: '人物沿台阶向下，不表示上楼或乘电梯' },
  { tokens: ['冷饮', '冷饮料', '冰饮', '冰饮料'], provider: 'globalsymbols', source: '63000', label: '冷饮', relation: 'equivalent', hint: '加冰饮品示意，不指定茶、果汁或冰水' },
  { tokens: ['冷水', '凉水', '冰水'], source: 'cold_drink_2.svg', label: '冷水', relation: 'equivalent', hint: '带雪花标识的冷饮水杯；温度与饮品仍按原句' },
  { tokens: ['热水', '开水'], source: 'hot_drink_2.svg', label: '热水', relation: 'equivalent', hint: '带热气标识的热饮杯；注意防烫并按原句核对' },
  { tokens: ['掉了', '掉', '掉下来', '掉落'], provider: 'tuyujia', source: 'drop-item', image: '/symbols/tuyujia/drop-item.webp', label: '掉了', relation: 'equivalent', hint: '物体从高处掉落摔下；具体掉落物品仍按原句' },
  { tokens: ['找不到', '找不到了', '不见了', '丢了'], source: 'lost.svg', label: '找不到', relation: 'equivalent', hint: '四处寻找但找不到物品；具体物品仍按原句' },
  { tokens: ['递给'], source: 'give_,_to.svg', label: '给', relation: 'equivalent', hint: '手把物品递给另一只手；谁递给谁仍按原句' },
  { tokens: ['饭', '一餐'], source: 'rice.svg', label: '米饭', relation: 'narrower', hint: '具体是米饭；原句也可能指一餐，请确认' },
  { tokens: ['鸡蛋'], source: 'egg.svg', label: '鸡蛋', relation: 'equivalent', hint: '鸡蛋食材；仍请核对图片' },
  { tokens: ['鸡蛋'], source: 'boiled_egg.svg', label: '煮鸡蛋', relation: 'narrower', hint: '这是煮鸡蛋，不代表所有鸡蛋做法' },
  { tokens: ['葡萄柚'], source: 'grapefruit.svg', label: '葡萄柚', relation: 'equivalent', hint: '这张图的原图源标注为葡萄柚（西柚）' },
  { tokens: ['热一下', '热一热', '加热'], source: 'heat_,_to.svg', label: '锅内加热', relation: 'narrower', hint: '锅内食物加热；具体器具与动作请确认' },
  { tokens: ['炒'], source: 'stir_fry_,_to.svg', label: '炒菜', relation: 'equivalent', hint: '锅中翻炒动作；不代表特定菜品' },
  { tokens: ['西红柿炒鸡蛋', '番茄炒蛋'], source: 'stir_fry_,_to.svg', label: '炒菜', relation: 'related', hint: '只表达炒制，未表达食材或整道菜' },
  { tokens: ['今晚'], source: 'night.svg', label: '夜晚', relation: 'broader', hint: '只表示夜晚，没有表示今天' },
  // Wave 27 zero-draw 23-item alias links (verified on-disk bundled assets).
  { tokens: ['指给我看', '指俾我睇', '指出来'], provider: 'arasaac', source: '6612', image: '/symbols/arasaac/picinterpreter-care/6612.png', label: '指给我看', relation: 'equivalent', hint: '指向目标示意，含粤语别名' },
  { tokens: ['一点', '少一点', '啲咁多', '少少'], source: 'little.svg', image: '/symbols/mulberry/little.svg', label: '一点', relation: 'equivalent', hint: '少量示意，含粤语别名' },
  { tokens: ['不要', '唔要', '唔想', '不用', '不需要'], provider: 'tuyujia', source: 'dont-want', image: '/symbols/tuyujia/dont-want.svg', label: '不要', relation: 'equivalent', hint: '拒绝示意，含粤语与近义词' },
  { tokens: ['装满', '加满', '倒满', '斟满'], provider: 'tuyujia', source: 'fill-up', image: '/symbols/tuyujia/fill-up.webp', label: '装满', relation: 'equivalent', hint: '杯满动图示意，去重合并旧图' },
  { tokens: ['不对', '唔啱', '不是这个', '讲错了'], provider: 'arasaac', source: '22198', image: '/symbols/arasaac/picinterpreter-care/22198.png', label: '不对', relation: 'equivalent', hint: '修正澄清/不对，含粤语别名' },
  { tokens: ['明晚', '听晚', '明天晚上'], source: 'tuyujia-b1-tomorrow-night.png', image: '/symbols/mulberry/tuyujia-b1-tomorrow-night.png', label: '明晚', relation: 'equivalent', hint: '明天晚上时间示意，含粤语别名' },
  { tokens: ['停止', '停', '停低', '唔好郁', '停一下'], provider: 'tuyujia', source: 'clinic-pause', image: '/symbols/tuyujia/clinic/clinic-pause.svg', label: '停一下', relation: 'equivalent', hint: '暂停/停止手势，含粤语别名' },
  { tokens: ['等一下', '等阵', '一阵间', '稍后'], provider: 'arasaac', source: 'toWait', image: '/symbols/arasaac/toWait.png', label: '等一下', relation: 'equivalent', hint: '等待示意，避开纯钟面误读' },
  { tokens: ['可以写下来', '写下来', '写低', '写俾我睇'], source: 'pen_and_paper.svg', image: '/symbols/mulberry/pen_and_paper.svg', label: '写下来', relation: 'equivalent', hint: '纸笔书写示意，含粤语别名' },
  { tokens: ['检查', '体检', '检查身体', '睇医生'], source: 'stethoscope.svg', image: '/symbols/mulberry/stethoscope.svg', label: '检查', relation: 'equivalent', hint: '听诊检查示意，含粤语别名' },
  { tokens: ['卧床休息', '瞓低休息', '抖吓', '歇一歇'], provider: 'arasaac', source: 'toRest', image: '/symbols/arasaac/toRest.png', label: '卧床休息', relation: 'equivalent', hint: '休息示意，含粤语别名' },
  { tokens: ['害怕', '惊', '好惊'], provider: 'tuyujia', source: 'scared', image: '/symbols/tuyujia/scared.svg', label: '害怕', relation: 'equivalent', hint: 'batch-18 新图替代旧害怕图' },
  { tokens: ['呼吸困难', '唞唔到气'], provider: 'tuyujia', source: 'breathing-hard', image: '/symbols/tuyujia/breathing-hard.webp', label: '呼吸困难', relation: 'equivalent', hint: 'batch-18 动图替代旧呼吸困难图' },
  { tokens: ['听不懂', '听唔明'], provider: 'tuyujia', source: 'dont-understand', image: '/symbols/tuyujia/dont-understand.svg', label: '听不懂', relation: 'equivalent', hint: 'batch-18 新图替代旧诊室听不懂图' },
  { tokens: ['翻身', '帮我翻身', '翻个身'], provider: 'tuyujia', source: 'turn-over', image: '/symbols/tuyujia/turn-over.webp', label: '翻身', relation: 'equivalent', hint: 'batch-18 动图替代旧翻身图' },
  { tokens: ['冷', '好冻', '觉得冷'], provider: 'tuyujia', source: 'cold', image: '/symbols/tuyujia/cold.svg', label: '冷', relation: 'equivalent', hint: 'batch-18 新图替代旧冷图' },
  { tokens: ['摇头', '摇摇头', '拧头'], provider: 'tuyujia', source: 'shake-no', image: '/symbols/tuyujia/shake-no.webp', label: '摇头', relation: 'equivalent', hint: 'batch-18 动图替代旧摇头图' },
  { tokens: ['帮帮我', '帮吓我'], provider: 'tuyujia', source: 'help-me', image: '/symbols/tuyujia/help-me.webp', label: '帮帮我', relation: 'equivalent', hint: 'batch-18 动图替代旧帮帮我图' },
  { tokens: ['请慢一点', '说慢一点', '慢啲讲', '讲慢啲'], provider: 'tuyujia', source: 'slow-down', image: '/symbols/tuyujia/slow-down.webp', label: '说慢一点', relation: 'equivalent', hint: 'batch-18 动图替代旧慢一点图' },
  { tokens: ['再说一次', '讲多一次', '再讲一次'], provider: 'tuyujia', source: 'say-again', image: '/symbols/tuyujia/say-again.webp', label: '再说一次', relation: 'equivalent', hint: 'batch-18 动图替代旧再说一次图' }
];

export function getLocalPictogramCandidates(token, catalog = [], fallbackCatalog = []) {
  const links = LOCAL_CANDIDATE_LINKS.filter(row => row.tokens.includes(token));
  const seen = new Set();
  return [...catalog, ...fallbackCatalog].flatMap(item => {
    const tile = item.tile || {};
    if (tile.personId || item.personalReference || item.semanticDomain === 'people') return [];
    const attribution = getPictogramAttribution(item);
    if (attribution && attribution.provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER) return [];
    const row = links.find(link => {
      const provider = link.provider || 'mulberry';
      const expectedImage =
        link.image ||
        (provider === 'arasaac'
          ? `/symbols/arasaac/reviewed-actions/${link.source}.png`
          : provider === 'tuyujia'
          ? `/symbols/tuyujia/${link.source}.svg`
          : `/symbols/mulberry/${link.source}`);
      return (
        String(tile.image || '') === expectedImage ||
        (attribution &&
          attribution.provider === provider &&
          attribution.originalId === link.source)
      );
    });
    if (!row || seen.has(row.source) || !tile.image) return [];
    seen.add(row.source);
    return [{ item: { ...item, displayLabel: row.label }, relation: row.relation, hint: row.hint, sourceId: `${row.provider || 'mulberry'}:${row.source}` }];
  }).sort((a, b) => ({equivalent: 0, narrower: 1, broader: 1, related: 2}[a.relation] - {equivalent: 0, narrower: 1, broader: 1, related: 2}[b.relation]));
}

export function getBundledAliasCandidateLinks(token) {
  const cleanToken = String(token || '').trim();
  if (!cleanToken) return [];
  return LOCAL_CANDIDATE_LINKS.filter(
    row => row.image && row.tokens.includes(cleanToken)
  ).map(row => ({
    item: {
      id: `alias-${row.provider || 'mulberry'}-${row.source}`,
      displayLabel: row.label,
      boardId: '',
      boardName: '公有图库',
      labels: [row.label],
      synonyms: row.tokens,
      excludeTokens: [],
      semanticDomain: null,
      tile: {
        id: `alias-${row.provider || 'mulberry'}-${row.source}`,
        label: row.label,
        vocalization: row.label,
        image: row.image,
        pictogramProvider: row.provider || 'mulberry',
        pictogramOriginalId: row.source
      }
    },
    relation: row.relation,
    hint: row.hint,
    sourceId: `${row.provider || 'mulberry'}:${row.source}`
  }));
}

// One portable contract for API retrieval, Web and the direct WeChat adapter.
// These senses qualify existing reviewed mappings; they do not merge all
// translations of a word into synonyms or claim visual verification.
export const PICTOGRAM_SEMANTICS_VERSION = '2026-10-18.2';
const SENSES = [
  [
    'pistachio',
    ['开心果'],
    ['pistachio', 'pistachios'],
    '开心果坚果，不是开心情绪或泛指水果'
  ],
  [
    'liquid-soap',
    ['洗手液', '液体皂'],
    ['liquid soap', 'liquid hand soap'],
    '液体洗手用品，不是肥皂块或洗手动作'
  ],
  [
    'bar-soap',
    ['肥皂块', '固体皂'],
    ['bar soap', 'bar of soap'],
    '固体肥皂块，不是洗手液'
  ],
  [
    'shower-gel',
    ['沐浴露'],
    ['shower gel', 'body wash'],
    '洗澡用的沐浴用品，不是洗手液'
  ],
  [
    'dishwashing-liquid',
    ['洗碗液', '洗洁精'],
    ['dishwashing liquid', 'dish soap'],
    '清洗餐具的洗涤用品，不是洗手液'
  ],
  ['ability', ['可以', '能', '能够'], ['be able to'], '能力或许可，不是容器'],
  ['tin-can', ['罐头', '罐头盒'], ['tin can', 'canned food'], '罐装食品或容器'],
  ['park-place', ['公园'], ['public park'], '供休闲游览的公园'],
  [
    'park-action',
    ['停车'],
    ['park a car', 'parking a car'],
    '把车辆停下的动作'
  ],
  ['parking-place', ['停车场'], ['parking lot', 'car park'], '停放车辆的场所'],
  ['playground', ['游乐场'], ['playground'], '供游乐活动的场所'],
  ['cold-feeling', ['冷', '寒冷'], ['feeling cold'], '温度低或感觉冷'],
  ['cold-illness', ['感冒', '感冒了'], ['common cold'], '感冒疾病'],
  ['right-direction', ['右边', '右侧'], ['right side'], '空间中的右侧'],
  ['correct', ['正确', '对的'], ['correct'], '判断为正确'],
  ['orange-fruit', ['橙子'], ['orange fruit'], '水果橙子'],
  [
    'orange-colour',
    ['橙色'],
    ['orange colour', 'orange color'],
    '橙色这种颜色'
  ],
  ['older-brother', ['哥哥'], ['older brother', 'elder brother'], '年长的兄弟'],
  ['younger-brother', ['弟弟'], ['younger brother'], '年幼的兄弟'],
  ['paternal-grandmother', ['奶奶'], ['paternal grandmother'], '父亲的母亲'],
  [
    'maternal-grandmother',
    ['外婆', '姥姥'],
    ['maternal grandmother'],
    '母亲的母亲'
  ],
  [
    'breathing-difficulty',
    ['呼吸困难', '呼吸不顺'],
    ['difficulty breathing'],
    '呼吸费力或不顺的症状'
  ],
  ['breathe', ['呼吸'], ['breathe', 'breathing'], '一般呼吸动作'],
  ['go-home', ['回家'], ['go home'], '返回家中的动作'],
  [
    'leave-home',
    ['离家', '离开家'],
    ['leave home', 'leaving home'],
    '离开家中的动作，与回家方向相反'
  ],
  ['home', ['家'], ['home'], '家这个地点'],
  ['have', ['有'], ['have'], '拥有或存在，不是肯定回答'],
  ['yes', ['是'], ['yes'], '肯定回答'],
  ['telephone', ['打电话'], ['telephone call', 'phone call'], '使用电话通话'],
  ['help', ['请帮忙', '帮忙'], ['help'], '请求或提供帮助'],
  // "aid" alone is ambiguous: ordinary helping hands use that label too.
  // Only qualified financial labels imply the conflicting benefits sense.
  [
    'financial-assistance',
    ['福利补助', '补助金', '补助'],
    ['welfare benefits', 'grants', 'subsidy', 'subsidies'],
    '经济补助或福利，不是日常请人帮忙'
  ],
  [
    'heat-action',
    ['加热', '热一下', '热一热'],
    ['heat up', 'reheat'],
    '使食物等升温的动作，不是感觉热或物体已热'
  ],
  [
    'brake',
    ['刹车'],
    ['brake', 'brakes'],
    '制动装置或刹车动作，具体车型需确认'
  ],
  ['eat-meal', ['吃饭'], ['eat a meal'], '进餐这一整体动作'],
  ['pour-water', ['倒水'], ['pour water'], '把水从容器倒入杯子的动作，不是喝水、倒垃圾或跌倒'],
  [
    'tonight',
    ['今晚', '今夜', '今天晚上'],
    ['tonight'],
    '今天的晚上，包含日期与时段'
  ],
  [
    'night',
    ['晚上', '夜晚', '夜间'],
    ['night', 'nighttime', 'evening'],
    '夜晚时段，不指定是哪一天'
  ],
  // Retrieval only: official oral-medication pictures vary by dosage form.
  // Keep caregiver confirmation; do not alias a medicine object to this action.
  [
    'take-medicine',
    ['吃药', '服药'],
    ['take medicines', 'take medicine'],
    '口服药物的动作，不是药品物件或注射'
  ]
];
const clean = value =>
  typeof value === 'string' ? value.trim().slice(0, 240) : '';
const key = value => clean(value).toLocaleLowerCase();
const own = (object, field) =>
  Object.prototype.hasOwnProperty.call(object, field);
const strings = values =>
  Array.from(
    new Set((Array.isArray(values) ? values : []).map(clean).filter(Boolean))
  ).slice(0, 24);

// Visual audit: outputs/tuyujia-semantic-candidates-20261014/图语家回家语义候选核对.md.
// These source-ID-bound retrieval hints are NOT the automatic/reviewed index.
// "return" alone never implies home; first use still needs family confirmation.
const SEMANTIC_CANDIDATES = [
  {
    concept: 'aac:take-medicine', provider: 'arasaac', id: '30117',
    query: 'take medicines', labels: ['take medicines', 'oral medication'],
    match: 'strong', reviewedAt: '2026-11-08'
  },
  {
    concept: 'aac:pour-water', provider: 'arasaac', id: '7298',
    query: 'pour', labels: ['pour'],
    match: 'strong', reviewedAt: '2026-11-08'
  },
  {
    concept: 'aac:go-home',
    provider: 'arasaac',
    id: '29714',
    query: 'come back',
    labels: ['return', 'come back', 'regresar'],
    match: 'strong'
  },
  {
    concept: 'aac:go-home',
    provider: 'arasaac',
    id: '16805',
    query: 'arrive',
    labels: ['arrive'],
    match: 'approximate'
  },
  // Visual audit: outputs/tuyujia-frequent-pictures-20261018/provider-assets.png.
  // Other dine results contain a moon: do not turn dinner into generic eating.
  {
    concept: 'aac:eat-meal',
    provider: 'arasaac',
    id: '38057',
    query: 'dine',
    labels: ['dine', 'dinner', 'lunch'],
    match: 'strong',
    reviewedAt: '2026-10-18'
  },
  // This moon conveys night, not "today". Offer only as a labelled partial
  // candidate; keep the original word and require an explicit confirmation.
  {
    concept: 'aac:tonight',
    provider: 'arasaac',
    id: '7181',
    query: 'night',
    labels: ['night', 'nighttime'],
    match: 'approximate',
    compatibleSourceConcepts: ['aac:night'],
    reviewedAt: '2026-10-18'
  }
];
const candidateEvidence = row =>
  `${row.provider}:${row.id}:${row.reviewedAt || '2026-10-14'}`;

// Visual/source audit: outputs/tuyujia-source-senses-20261015/修复与验收.md.
// Keep the upstream labels verbatim; these identity-bound corrections prevent a
// misleading translation from making a known bar of soap pass as liquid soap.
// A symbol key is an identity, not a generally reliable English translation.
const SOURCE_SENSE_CORRECTIONS = [
  // Original pixels and labels: common-sentences-extended-20261018/visual-audit.png.
  // Preserve upstream labels, correct only these source identities.
  ['arasaac', '5379', 'aac:park-action'],
  ['arasaac', '25620', 'aac:financial-assistance'],
  ['arasaac', '6544', 'aac:tin-can'],
  ['arasaac', '3335', 'aac:shower-gel'],
  ['opensymbols', 'hand-soaps-eeb0ba8b', 'aac:bar-soap'],
  ['opensymbols', 'hand-soap-687a2868', 'aac:bar-soap'],
  ['opensymbols', 'hand-soap-1-9020b7a6', 'aac:bar-soap']
];

export function getSemanticCandidateQueries(token) {
  const concept = getPictogramConcept(token);
  return strings(
    SEMANTIC_CANDIDATES.filter(
      row => concept && row.concept === concept.id
    ).map(row => row.query)
  );
}

export function getPictogramConcept(token) {
  const normalized = key(token);
  const sense = SENSES.find(row =>
    row[1].some(label => key(label) === normalized)
  );
  const aliases = reviewedArasaac.aliases || {};
  const canonical = own(aliases, normalized) ? aliases[normalized] : normalized;
  const ids = own(reviewedArasaac.concepts || {}, canonical)
    ? reviewedArasaac.concepts[canonical].map(String)
    : [];
  if (sense)
    return {
      id: `aac:${sense[0]}`,
      label: sense[1][0],
      definition: sense[3],
      englishQuery: sense[2][0],
      reviewedArasaacIds: ids
    };
  return ids.length
    ? {
        id: `reviewed:${canonical}`,
        label: canonical,
        definition: '',
        englishQuery: null,
        reviewedArasaacIds: ids
      }
    : null;
}

export function getConceptEnglishQuery(token) {
  const concept = getPictogramConcept(token);
  return concept && concept.englishQuery;
}

// Reuse canonical meaning labels as segmentation boundaries. Do not import all
// search aliases here: whether 感冒了 is a whole expression remains a decision
// for the existing communication lexicon, not the image provider's aliases.
// This supplies boundaries only, never permission to auto-adopt an image.
export function getPictogramSegmentationTerms() {
  return Array.from(
    new Set(SENSES.map(row => row[1][0]).filter(term => term.length > 1))
  );
}

function sourceConcepts(labels) {
  return SENSES.filter(row =>
    labels.some(label =>
      row[1].concat(row[2]).some(term => key(term) === key(label))
    )
  ).map(row => `aac:${row[0]}`);
}

export function buildPictogramSemantics({
  token,
  query = token,
  locale = '',
  provider = '',
  originalId = '',
  sourceLabels = [],
  sourceDefinitions = [],
  sourceCategories = []
} = {}) {
  const queryConcept = getPictogramConcept(token);
  const labels = strings(sourceLabels);
  const senses = sourceConcepts(labels);
  // This already reviewed source ID must not regain the ability sense merely
  // because a provider, import or stale cache calls the can "可以".
  const correction = SOURCE_SENSE_CORRECTIONS.find(
    row => row[0] === provider && row[1] === String(originalId)
  );
  if (correction) senses.splice(0, senses.length, correction[2]);
  const candidate =
    queryConcept &&
    SEMANTIC_CANDIDATES.find(
      row =>
        row.concept === queryConcept.id &&
        row.provider === provider &&
        row.id === String(originalId) &&
        labels.some(label =>
          row.labels.some(expected => key(expected) === key(label))
        )
    );
  const conflicts = Boolean(
    queryConcept &&
      senses.some(
        id =>
          id !== queryConcept.id &&
          !(
            candidate && (candidate.compatibleSourceConcepts || []).includes(id)
          )
      )
  );
  const reviewed = Boolean(
    !conflicts &&
      senses.length <= 1 &&
      queryConcept &&
      provider === 'arasaac' &&
      queryConcept.reviewedArasaacIds.includes(String(originalId))
  );
  return {
    schemaVersion: 1,
    mappingVersion: PICTOGRAM_SEMANTICS_VERSION,
    queryText: clean(token),
    lookupText: clean(query),
    sourceLanguage: clean(locale),
    sourceLabels: labels,
    sourceDefinitions: strings(sourceDefinitions),
    sourceCategories: strings(sourceCategories),
    queryConceptId: queryConcept ? queryConcept.id : null,
    conceptId: reviewed
      ? queryConcept.id
      : senses.length === 1
      ? senses[0]
      : null,
    relation: conflicts ? 'conflict' : reviewed ? 'reviewed' : 'unverified',
    ...(!conflicts && candidate
      ? {
          candidateMatch: candidate.match,
          candidateEvidence: candidateEvidence(candidate)
        }
      : {}),
    requiresReview: !reviewed
  };
}

export function normalizePictogramSemantics(value) {
  if (!value || typeof value !== 'object' || value.schemaVersion !== 1)
    return null;
  const relation = ['conflict', 'reviewed', 'unverified'].includes(
    value.relation
  )
    ? value.relation
    : 'unverified';
  return {
    schemaVersion: 1,
    mappingVersion: clean(value.mappingVersion),
    queryText: clean(value.queryText),
    lookupText: clean(value.lookupText),
    sourceLanguage: clean(value.sourceLanguage),
    sourceLabels: strings(value.sourceLabels),
    sourceDefinitions: strings(value.sourceDefinitions),
    sourceCategories: strings(value.sourceCategories),
    queryConceptId: clean(value.queryConceptId) || null,
    conceptId: clean(value.conceptId) || null,
    relation,
    ...(['strong', 'approximate'].includes(value.candidateMatch)
      ? {
          candidateMatch: value.candidateMatch,
          candidateEvidence: clean(value.candidateEvidence)
        }
      : {}),
    requiresReview: relation !== 'reviewed' || value.requiresReview !== false
  };
}

// Only for a fresh search result from the configured public gateway. Rebuild
// the one supported previous format from source evidence, never from its
// derived concept IDs, ranking flags, or review decision.
export function isUnreleasedPictogramSearchResult(result) {
  const blocked = ['drift_pending_review', 'conflict'];
  return blocked.includes(result?.pictogram?.assetIdentity?.reviewStatus) ||
    blocked.includes(result?.assetIdentity?.reviewStatus) ||
    result?.pictogram?.semantics?.relation === 'conflict';
}

export function revalidatePublicPictogramSearchResult(token, pictogram) {
  const semantics = pictogram?.semantics;
  if (semantics?.mappingVersion !== '2026-10-18.1') return pictogram;
  const previous = normalizePictogramSemantics(semantics);
  const source = pictogram.source || {};
  const id = String(source.originalId || '');
  if (!previous || previous.relation === 'conflict' ||
      key(token) !== key(previous.queryText) || source.provider !== 'arasaac' || !/^\d{1,12}$/.test(id) ||
      !new URL(pictogram.image).pathname.endsWith(`/pictograms/arasaac/${id}/image`)) return null;
  // The gateway's older curated results may omit provider labels. This is
  // enough evidence only when the current local reviewed table pins that ID.
  if (!previous.sourceLabels.length && !getPictogramConcept(token)?.reviewedArasaacIds.includes(id)) return null;
  const rebuilt = buildPictogramSemantics({ token, query: previous.lookupText,
    locale: previous.sourceLanguage, provider: source.provider, originalId: id,
    sourceLabels: previous.sourceLabels, sourceDefinitions: previous.sourceDefinitions,
    sourceCategories: previous.sourceCategories });
  return { ...pictogram, semantics: { ...rebuilt, requiresReview: true } };
}

export function buildArasaacSemanticFields(
  token,
  query,
  locale,
  id,
  item = {}
) {
  const keywords = Array.isArray(item.keywords) ? item.keywords : [];
  const semantics = buildPictogramSemantics({
    token,
    query,
    locale,
    provider: 'arasaac',
    originalId: id,
    sourceLabels: keywords.map(entry => entry && entry.keyword),
    sourceDefinitions: keywords.map(entry => entry && entry.meaning),
    sourceCategories: item.categories
  });
  const concept = getPictogramConcept(token);
  const label =
    semantics.sourceLabels[0] ||
    (semantics.relation === 'reviewed' && concept
      ? concept.label
      : `图片 #${id}`);
  return {
    label,
    semantics,
    labels: {
      zh: locale === 'zh' ? semantics.sourceLabels : [],
      en: locale === 'en' ? semantics.sourceLabels : []
    }
  };
}

export function isPictogramSemanticMatchAllowed(token, value) {
  const semantics = normalizePictogramSemantics(value);
  if (
    !semantics ||
    semantics.mappingVersion !== PICTOGRAM_SEMANTICS_VERSION ||
    semantics.requiresReview ||
    semantics.relation !== 'reviewed'
  )
    return false;
  const concept = getPictogramConcept(token);
  return Boolean(
    concept &&
      concept.id === semantics.conceptId &&
      concept.id === semantics.queryConceptId
  );
}

export function getSemanticCandidateHint(value) {
  const semantics = normalizePictogramSemantics(value);
  if (
    !semantics ||
    semantics.mappingVersion !== PICTOGRAM_SEMANTICS_VERSION ||
    semantics.relation === 'conflict'
  )
    return null;
  const helpScene = getHelpCandidateScene(semantics);
  if (helpScene === 'rescue')
    return '这张图偏向危险救援，不一定适合日常帮忙，请核对后选择。';
  if (helpScene === 'medical')
    return '这张图偏向医疗协助，请核对是否符合这次求助。';
  if (
    semantics.queryConceptId === 'aac:tonight' &&
    semantics.candidateMatch === 'approximate'
  )
    return '这张图只表示夜晚，没有表示“今天”；原文仍保留“今晚”，请确认是否适合。';
  if (
    semantics.queryConceptId === 'aac:eat-meal' &&
    semantics.candidateMatch === 'strong'
  )
    return '图中是围桌用餐，没有早午晚时间标记，请确认是否适合表达“吃饭”。';
  if (semantics.candidateMatch === 'strong')
    return '图中动作和目的地与当前表达相符，请确认是否适合。';
  if (semantics.candidateMatch === 'approximate')
    return '近似表达，可能缺少部分含义，请确认后采用。';
  return null;
}

// The providers preserve help/rescue as overlapping labels. Keep these as
// manual alternatives, but use qualified source fields to rank everyday help
// first. A bare "save" is ambiguous and is never enough to infer rescue.
function getHelpCandidateScene(semantics) {
  if (semantics.queryConceptId !== 'aac:help') return null;
  const labels = semantics.sourceLabels.map(key);
  if (
    labels.some(label => ['rescue', '救援', '营救', '救命'].includes(label)) ||
    semantics.sourceDefinitions.some(text =>
      /\b(?:out of danger|rid of a risk|rescue)\b/i.test(text)
    )
  )
    return 'rescue';
  if (
    semantics.sourceCategories.some(text =>
      /^(?:medical procedure|医疗|医疗操作)$/i.test(text)
    )
  )
    return 'medical';
  return 'everyday';
}

// Retrieval eligibility is deliberately separate from automatic adoption.
// Source meaning must support the query; a provider's result rank is not proof.
export function isPictogramSearchCandidateRelevant(value) {
  const semantics = normalizePictogramSemantics(value);
  if (!semantics || semantics.relation === 'conflict') return false;
  if (
    semantics.mappingVersion === PICTOGRAM_SEMANTICS_VERSION &&
    SEMANTIC_CANDIDATES.some(
      row =>
        row.concept === semantics.queryConceptId &&
        semantics.candidateEvidence === candidateEvidence(row) &&
        semantics.candidateMatch === row.match
    )
  )
    return true;
  // A qualified same-action source label stays a reviewable candidate even
  // when that action also has an individually audited source ID. Broad labels
  // such as "pour" still require that identity-bound evidence below.
  if (semantics.queryConceptId && semantics.conceptId === semantics.queryConceptId)
    return true;
  // Broad related queries may only admit the individually audited source IDs.
  if (
    getSemanticCandidateQueries(semantics.queryText).some(
      query => key(query) === key(semantics.lookupText)
    )
  )
    return false;
  if (
    semantics.mappingVersion === PICTOGRAM_SEMANTICS_VERSION &&
    semantics.relation === 'reviewed'
  )
    return true;
  if (
    semantics.queryConceptId &&
    semantics.conceptId === semantics.queryConceptId
  )
    return true;
  const phrase = text =>
    key(text)
      .replace(/^to\s+/, '')
      .replace(/[-_\s]+/g, ' ');
  const queries = [semantics.queryText, semantics.lookupText]
    .map(phrase)
    .filter(Boolean);
  return semantics.sourceLabels.some(label => queries.includes(phrase(label)));
}

// Rank retrieval evidence, not adoption permission. Rebuild from the actual
// source identity so copied candidateMatch/concept fields cannot boost a hit.
// No usage/popularity/cache bonus may outrank meaning. Legacy manual candidates
// remain reviewable, but never receive semantic evidence they did not have.
export function assessPictogramCandidate(
  token,
  pictogram,
  { allowExternalPhotos = false } = {}
) {
  const reject = reason => ({ eligible: false, tier: null, reason });
  if (
    !pictogram ||
    !clean(pictogram.id) ||
    !clean(pictogram.image || pictogram.imageUrl)
  )
    return reject('missing-image');
  if (!allowExternalPhotos && isExternalNonAacPhotoCandidate(pictogram))
    return reject('external-non-aac-photo');
  if (!pictogram.semantics)
    return { eligible: true, tier: 5, reason: 'legacy-needs-review' };
  const value = normalizePictogramSemantics(pictogram.semantics);
  if (!value || value.mappingVersion !== PICTOGRAM_SEMANTICS_VERSION)
    return reject('stale-evidence');
  const concept = getPictogramConcept(token);
  const queryConcept = getPictogramConcept(value.queryText);
  if (
    key(token) !== key(value.queryText) &&
    !(concept && queryConcept && queryConcept.id === concept.id)
  )
    return reject('different-expression');
  const source = pictogram.source || {};
  if (!clean(source.provider) || !clean(String(source.originalId || '')))
    return reject('missing-source');
  const rebuilt = buildPictogramSemantics({
    token,
    query: value.lookupText,
    locale: value.sourceLanguage,
    provider: source.provider,
    originalId: source.originalId,
    sourceLabels: value.sourceLabels,
    sourceDefinitions: value.sourceDefinitions,
    sourceCategories: value.sourceCategories
  });
  // Mixed qualified senses (e.g. go home + leave home) are ambiguous even when
  // the requested phrase also appears among the labels. Ask for another image.
  if (value.relation === 'conflict' || rebuilt.relation === 'conflict')
    return reject('conflicting-meaning');
  if (!isPictogramSearchCandidateRelevant(rebuilt))
    return reject('unsupported-meaning');
  // Refresh display evidence, but never relax a stored review requirement.
  rebuilt.requiresReview = value.requiresReview || rebuilt.requiresReview;
  const accept = (tier, reason) => ({
    eligible: true,
    tier,
    reason,
    semantics: rebuilt
  });
  if (rebuilt.relation === 'reviewed') return accept(0, 'reviewed-source');
  const helpScene = getHelpCandidateScene(rebuilt);
  if (helpScene === 'rescue') return accept(4, 'specialized-rescue-scene');
  if (helpScene === 'medical') return accept(3, 'specialized-medical-scene');
  if (rebuilt.candidateMatch === 'strong')
    return accept(1, 'audited-action-destination');
  if (rebuilt.conceptId && rebuilt.conceptId === rebuilt.queryConceptId)
    return accept(2, 'qualified-source-concept');
  if (rebuilt.candidateMatch === 'approximate')
    return accept(4, 'audited-partial-meaning');
  return accept(3, 'source-label-match');
}

export function rankPictogramCandidates(
  token,
  candidates,
  { limit = 4, allowExternalPhotos = false } = {}
) {
  const seenIds = new Set();
  const seenSources = new Set();
  const count = Number.isInteger(limit) && limit >= 0 ? limit : 4;
  return (Array.isArray(candidates) ? candidates : [])
    .map((pictogram, index) => ({
      pictogram,
      index,
      sourcePriority: getAacSourcePriority(pictogram),
      assessment: assessPictogramCandidate(token, pictogram, {
        allowExternalPhotos
      })
    }))
    .filter(item => item.assessment.eligible)
    .sort(
      (a, b) =>
        a.assessment.tier - b.assessment.tier ||
        a.sourcePriority - b.sourcePriority ||
        a.index - b.index
    )
    .filter(({ pictogram }) => {
      const source = pictogram.source || {};
      const identity =
        source.provider && source.originalId
          ? JSON.stringify([
              source.provider,
              String(source.originalId),
              source.repoKey || ''
            ])
          : null;
      if (seenIds.has(pictogram.id) || (identity && seenSources.has(identity)))
        return false;
      seenIds.add(pictogram.id);
      if (identity) seenSources.add(identity);
      return true;
    })
    .slice(0, count)
    .map(item =>
      item.assessment.semantics
        ? { ...item.pictogram, semantics: item.assessment.semantics }
        : item.pictogram
    );
}
