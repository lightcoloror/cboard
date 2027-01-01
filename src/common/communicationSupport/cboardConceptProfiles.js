import { reviewedTerms as reviewedMulberryTerms } from './mulberrySearchRules.cjs';

const CBOARD_COMMUNICATION_CONCEPT_PROFILES = {
  'symbol.descriptivePosition.open': {
    label: '敞开',
    synonyms: [],
    excludeTokens: ['打开'],
    category: 'description'
  },
  // Existing CBoard tile aP9FKgU3F (symbol.descriptiveQuantity.slow): a snail
  // with an arrow, reviewed as an abstract general-speed drawing. It may carry
  // the bare speed word 慢, but not a whole speech-repair request and not the
  // degree 一点. The alternative speech-request tile 4676 belongs to the
  // repair board and is deliberately not linked here.
  'symbol.descriptiveQuantity.slow': {
    label: '慢速',
    synonyms: ['慢'],
    excludeTokens: [
      '慢一点',
      '慢点',
      '说慢一点',
      '请说慢一点',
      '说慢点',
      '请说慢点',
      '慢点说',
      '请慢点说'
    ],
    category: 'description'
  },
  'symbol.peopleActions.toOpenBox': {
    label: '打开盒子',
    synonyms: ['开盒子'],
    excludeTokens: ['打开', '开门', '开灯', '拧开盖子', '打开罐头'],
    category: 'actions'
  },
  'symbol.descriptiveQuantity.full': {
    label: '满',
    synonyms: ['装满', '加满', '倒满'],
    excludeTokens: ['空', '空杯'],
    category: 'description'
  },
  'symbol.peopleActions.toFind': {
    label: '找',
    synonyms: ['寻找', '找东西'],
    excludeTokens: ['找到'],
    category: 'actions'
  },
  'symbol.peopleActions.toOpen': {
    label: '拧开盖子',
    synonyms: ['拧开瓶盖'],
    excludeTokens: ['打开', '开门', '打开门', '开罐头', '打开罐头'],
    category: 'actions'
  },
  'symbol.peopleActions.toOpenDoor': {
    label: '开门',
    synonyms: ['打开门'],
    excludeTokens: [],
    category: 'actions'
  },
  'symbol.peopleActions.toOpenTin': {
    label: '开罐头',
    synonyms: ['打开罐头'],
    excludeTokens: [],
    category: 'actions'
  },
  'symbol.healthcareGroomingItems.liquidSoap': {
    label: '洗手液',
    synonyms: ['液体皂', '液体肥皂'],
    excludeTokens: ['肥皂块', '沐浴露', '洗衣液', '洗碗液'],
    category: 'objects'
  },
  'symbol.healthcareGroomingItems.soap': {
    label: '肥皂',
    synonyms: ['肥皂块', '固体皂'],
    excludeTokens: ['洗手液', '液体皂', '沐浴露', '洗衣液', '洗碗液'],
    category: 'objects'
  },
  'symbol.healthcareGroomingActivities.toBathe': {
    label: '洗澡',
    synonyms: [],
    excludeTokens: ['洗头', '洗脸'],
    category: 'actions'
  },
  'symbol.peopleActions.toSleepMale': {
    label: '睡觉',
    synonyms: ['睡'],
    excludeTokens: ['困', '躺', '睡衣', '睡袋', '睡莲'],
    category: 'actions'
  },
  'cboard.symbol.iWant': {
    label: '想',
    synonyms: ['我想', '希望'],
    excludeTokens: [],
    category: 'actions'
  },
  'cboard.symbol.iNeed': {
    label: '要',
    synonyms: ['需要', '想要', '我需要'],
    excludeTokens: [],
    category: 'actions'
  },
  'cboard.symbol.imHungry': {
    label: '饿',
    synonyms: ['我饿了', '肚子饿', '饥饿'],
    excludeTokens: [],
    category: 'emotions'
  },
  'cboard.symbol.imThirsty': {
    label: '渴',
    synonyms: ['我渴了', '口渴'],
    excludeTokens: [],
    category: 'emotions'
  },
  'cboard.symbol.happy': {
    label: '开心',
    synonyms: ['高兴', '快乐', '愉快'],
    excludeTokens: ['开心果'],
    category: 'emotions'
  },
  'cboard.symbol.sad': {
    label: '伤心',
    synonyms: ['难过', '悲伤'],
    excludeTokens: [],
    category: 'emotions'
  },
  'cboard.symbol.toWatchTv': {
    label: '看电视',
    synonyms: ['看个电视'],
    excludeTokens: [],
    category: 'actions'
  },
  'cboard.symbol.iHavePainIn': {
    label: '痛',
    synonyms: ['疼', '疼痛'],
    excludeTokens: [],
    category: 'medical'
  },
  'symbol.drinkType.drink': {
    label: '喝',
    synonyms: ['饮'],
    excludeTokens: [],
    category: 'actions'
  },
  'symbol.drinkType.water': {
    label: '水',
    synonyms: ['杯水'],
    excludeTokens: [],
    category: 'food'
  },
  'symbol.drinkType.milk': {
    label: '牛奶',
    synonyms: ['奶'],
    excludeTokens: [],
    category: 'food'
  },
  'symbol.drinkType.tea': {
    label: '茶',
    synonyms: [],
    excludeTokens: [],
    category: 'food'
  },
  'symbol.drinkType.coffee': {
    label: '咖啡',
    synonyms: [],
    excludeTokens: [],
    category: 'food'
  },
  'symbol.drinkType.appleJuice': {
    label: '苹果汁',
    synonyms: ['苹果果汁'],
    excludeTokens: [],
    category: 'food'
  },
  'symbol.drinkType.orangeJuice': {
    label: '橙汁',
    synonyms: ['橙子汁'],
    excludeTokens: [],
    category: 'food'
  },
  'symbol.drinkType.grapeJuice': {
    label: '葡萄汁',
    synonyms: [],
    excludeTokens: [],
    category: 'food'
  },
  'symbol.drinkType.pineappleJuice': {
    label: '菠萝汁',
    synonyms: ['凤梨汁'],
    excludeTokens: [],
    category: 'food'
  },
  'symbol.foodKitchenItems.fork': {
    label: '叉子',
    synonyms: ['餐叉', '叉'],
    excludeTokens: ['分叉'],
    category: 'food'
  },
  'symbol.foodKitchenItems.knife': {
    label: '刀',
    synonyms: ['刀具', '餐刀'],
    excludeTokens: [],
    category: 'food'
  },
  'symbol.foodKitchenItems.spoon': {
    label: '勺子',
    synonyms: ['勺', '汤匙'],
    excludeTokens: [],
    category: 'food'
  },
  'symbol.foodKitchenItems.bowl': {
    label: '碗',
    synonyms: ['饭碗'],
    excludeTokens: [],
    category: 'food'
  },
  'symbol.drinkType.cranberryJuice': {
    label: '蔓越莓汁',
    synonyms: ['红莓汁'],
    excludeTokens: [],
    category: 'food'
  },
  'symbol.foodFruit.apple': {
    label: '苹果',
    synonyms: [],
    excludeTokens: ['苹果手机', 'iPhone'],
    category: 'food'
  },
  'symbol.foodFruit.banana': {
    label: '香蕉',
    synonyms: [],
    excludeTokens: [],
    category: 'food'
  },
  'symbol.healthcareMedicalConditions.headache': {
    label: '头痛',
    synonyms: ['头疼'],
    excludeTokens: [],
    category: 'medical'
  },
  'symbol.healthcareMedicalConditions.stomachAche': {
    label: '肚子疼',
    synonyms: ['肚子痛', '胃痛'],
    excludeTokens: [],
    category: 'medical'
  },
  'symbol.healthcareMedicalItems.medicine': {
    label: '药',
    synonyms: ['药物'],
    excludeTokens: [],
    category: 'medical'
  },
  'symbol.healthcareMedicalConditions.bloodPressure': {
    label: '血压',
    synonyms: ['量血压', '测血压'],
    excludeTokens: [],
    category: 'medical'
  },
  'symbol.peopleProfession.doctor': {
    label: '医生',
    synonyms: ['大夫'],
    excludeTokens: [],
    category: 'medical'
  },
  'symbol.peopleProfession.nurse': {
    label: '护士',
    synonyms: [],
    excludeTokens: [],
    category: 'people'
  },
  'symbol.peopleProfession.speechLanguageTherapist': {
    label: '语言治疗师',
    synonyms: ['言语治疗师'],
    excludeTokens: [],
    category: 'people'
  },
  'symbol.electricalPhone.iphone': {
    label: '手机',
    // This existing tile explicitly depicts an iPhone; do not rely on the
    // substring 手机 to reuse it for 苹果手机 (or unrelated 手机壳).
    synonyms: ['电话', 'iPhone', '苹果手机'],
    excludeTokens: [],
    category: 'objects'
  },
  'symbol.healthcareMedicalConditions.toVomit': {
    label: '想吐',
    synonyms: ['恶心', '反胃', '想呕吐'],
    excludeTokens: [],
    category: 'medical'
  }
};

export const CBOARD_COMMUNICATION_EXAMPLE_PHRASES = [
  '想喝水',
  '要喝牛奶',
  '想要苹果',
  '头疼',
  '开心',
  '渴'
];

const FLATSCREEN_TV_PROFILE = {
  label: '电视',
  synonyms: ['电视机'],
  excludeTokens: ['看电视', '去看电视', '看个电视', '开电视'],
  category: 'objects'
};

const GRAPEFRUIT_PROFILE = {
  label: '西柚',
  synonyms: ['葡萄柚'],
  excludeTokens: [],
  category: 'food'
};

export function getCboardCommunicationConceptProfile(labelKey, image) {
  // CBoard uses the same translation key for a TV set and a person watching it.
  if (labelKey === 'cboard.symbol.toWatchTv' && /\/flatscreen_tv\.svg(?:[?#]|$)/.test(image || '')) {
    return FLATSCREEN_TV_PROFILE;
  }
  // The translation is broad, while this specific Mulberry asset is grapefruit.
  if (labelKey === 'symbol.foodFruit.grapefruit' && image === '/symbols/mulberry/grapefruit.svg') {
    return GRAPEFRUIT_PROFILE;
  }
  const profile = CBOARD_COMMUNICATION_CONCEPT_PROFILES[labelKey];
  const file = /^\/symbols\/mulberry\/([^/?#]+\.svg)$/.exec(image || '')?.[1];
  const reviewed = labelKey && reviewedMulberryTerms[file];
  if (!reviewed) return profile || null;
  return {
    ...profile,
    label: reviewed.zh || profile?.label,
    synonyms: [...new Set([...(profile?.synonyms || []), ...(reviewed.synonymsZh || [])])],
    excludeTokens: [...new Set([...(profile?.excludeTokens || []), ...(reviewed.excludeQueries || [])])]
  };
}

export function getCboardCommunicationConceptProfileLabelKeys() {
  return Object.keys(CBOARD_COMMUNICATION_CONCEPT_PROFILES);
}

export { CBOARD_COMMUNICATION_CONCEPT_PROFILES };
