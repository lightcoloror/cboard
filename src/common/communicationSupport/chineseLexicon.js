import {
  getLocalPictogramCandidates,
  isPictogramSemanticMatchAllowed,
  getPictogramSegmentationTerms
} from './pictogramSemantics';

export const CHINESE_COMMUNICATION_LEXICON = [
  // Keep the action intact for retrieval; temperature/sensation pictures are
  // not substitutes, even when an upstream tokenizer splits 热 / 一下.
  {
    zh: '加热',
    synonyms: ['热一下', '热一热'],
    exactOnly: true,
    automaticLabels: ['加热', '热一下', '热一热'],
    category: 'actions'
  },
  { zh: '刹车', synonyms: [], exactOnly: true, category: 'actions' },
  { zh: '分叉', synonyms: [], exactOnly: true, category: 'daily' },
  {
    zh: '洗手液',
    synonyms: ['液体皂', '液体肥皂'],
    exactOnly: true,
    automaticLabels: ['洗手液', '液体皂', '液体肥皂'],
    category: 'objects'
  },
  {
    zh: '肥皂块',
    synonyms: ['固体皂'],
    exactOnly: true,
    automaticLabels: ['肥皂块', '固体皂', '肥皂'],
    category: 'objects'
  },
  { zh: '我', synonyms: [], category: 'daily' },
  // Reflexives resolve to the sentence's subject, not always to the speaker.
  // Keep them whole for lookup without inserting a first-person picture.
  { zh: '自己', synonyms: [], exactOnly: true, category: 'daily' },
  { zh: '本人', synonyms: [], exactOnly: true, category: 'daily' },
  { zh: '你', synonyms: ['您'], category: 'daily' },
  { zh: '他', synonyms: [], category: 'daily' },
  { zh: '在', synonyms: [], category: 'daily' },
  { zh: '她', synonyms: [], category: 'daily' },
  // Reviewed object-specific actions reuse existing CBoard drawings. Keep the
  // whole phrase, but never borrow the jar-opening picture for generic 打开.
  {
    zh: '开门',
    synonyms: ['打开门'],
    exactOnly: true,
    automaticLabels: ['开门', '打开门'],
    category: 'actions'
  },
  {
    zh: '开罐头',
    synonyms: ['打开罐头'],
    exactOnly: true,
    automaticLabels: ['开罐头', '打开罐头'],
    category: 'actions'
  },
  {
    zh: '拧开盖子',
    synonyms: ['拧开瓶盖'],
    exactOnly: true,
    automaticLabels: ['拧开盖子', '拧开瓶盖'],
    category: 'actions'
  },
  { zh: '打开', synonyms: [], exactOnly: true, category: 'actions' },
  { zh: '好', synonyms: ['行', '嗯', '好的'], category: 'daily' },
  {
    zh: '是',
    synonyms: [],
    relatedTerms: ['有'],
    exactOnly: true,
    category: 'daily'
  },
  {
    zh: '对',
    synonyms: [],
    relatedTerms: ['好', '有'],
    exactOnly: true,
    category: 'daily'
  },
  {
    zh: '可以',
    synonyms: [],
    relatedTerms: ['好'],
    exactOnly: true,
    category: 'daily'
  },
  // Related negation forms are not interchangeable utterances. Keep them as
  // independent segmentation terms; relatedTerms never enters the match index.
  { zh: '不', synonyms: [], category: 'daily' },
  {
    zh: '没',
    synonyms: [],
    relatedTerms: ['不'],
    exactOnly: true,
    category: 'daily'
  },
  {
    zh: '没有',
    synonyms: [],
    relatedTerms: ['没'],
    exactOnly: true,
    category: 'daily'
  },
  {
    zh: '不是',
    synonyms: [],
    relatedTerms: ['不'],
    exactOnly: true,
    category: 'daily'
  },
  {
    zh: '否',
    synonyms: [],
    relatedTerms: ['不'],
    exactOnly: true,
    category: 'daily'
  },
  { zh: '有', synonyms: ['有的'], category: 'daily' },
  { zh: '谢谢', synonyms: ['感谢', '多谢'], category: 'emotions' },
  {
    zh: '尿布',
    synonyms: ['尿片'],
    exactOnly: true,
    automaticLabels: ['尿布', '尿片'],
    category: 'objects'
  },
  ...['助听器', '照片', '水果', '房间'].map(zh => ({
    zh,
    synonyms: [],
    exactOnly: true,
    category: 'objects'
  })),
  { zh: '高血压', synonyms: [], exactOnly: true, category: 'medical' },
  {
    zh: '谢谢你',
    synonyms: ['谢谢您'],
    exactOnly: true,
    automaticLabels: ['谢谢', '谢谢你', '谢谢您'],
    category: 'emotions'
  },
  ...['你好', '再见', '早上好', '晚上好'].map(zh => ({
    zh,
    synonyms: [],
    exactOnly: true,
    category: 'daily'
  })),
  // Preserve complete objects: 水 and 刀 are not pictures for 须后水 or 剃须刀.
  ...[
    '创可贴',
    '指甲剪',
    '电动剃须刀',
    '须后水',
    '护发素',
    '止汗剂',
    '睡衣',
    '睡袋',
    '睡莲'
  ].map(zh => ({
    zh,
    synonyms: [],
    exactOnly: true,
    category: 'daily'
  })),
  {
    zh: '要',
    synonyms: ['想', '想要', '需要', '需', '希望'],
    category: 'actions',
    reviewBareComplement: { token: '想', category: 'food' }
  },
  { zh: '去', synonyms: ['出去'], category: 'actions' },
  { zh: '来', synonyms: ['过来'], category: 'actions' },
  {
    zh: '递给',
    synonyms: [],
    exactOnly: true,
    automaticLabels: ['递给', '给'],
    category: 'actions'
  },
  { zh: '吃', synonyms: ['进食', '用餐'], category: 'actions' },
  {
    zh: '吃饭',
    synonyms: [],
    relatedTerms: ['吃', '饭'],
    exactOnly: true,
    category: 'actions'
  },
  { zh: '喝', synonyms: ['饮'], category: 'actions' },
  // Keep these actions whole on the character fallback. A direction or an
  // object picture alone does not express setting down or adding water.
  { zh: '放下', synonyms: [], exactOnly: true, category: 'actions' },
  { zh: '加水', synonyms: [], exactOnly: true, category: 'actions' },
  {
    zh: '洒了',
    synonyms: ['洒', '洒出来'],
    exactOnly: true,
    automaticLabels: ['洒了', '洒', '洒出来'],
    category: 'actions'
  },
  {
    zh: '掉了',
    synonyms: ['掉', '掉下来', '掉落'],
    exactOnly: true,
    automaticLabels: ['掉了', '掉', '掉下来', '掉落'],
    category: 'actions'
  },
  { zh: '看', synonyms: ['看看', '瞧'], category: 'actions' },
  { zh: '听', synonyms: ['听听'], category: 'actions' },
  { zh: '说', synonyms: ['讲', '告诉'], category: 'actions' },
  { zh: '玩', synonyms: ['游戏'], category: 'actions' },
  { zh: '休息', synonyms: ['歇', '歇歇'], category: 'actions' },
  { zh: '睡觉', synonyms: ['睡'], category: 'actions' },
  {
    zh: '躺',
    synonyms: [],
    relatedTerms: ['睡觉'],
    exactOnly: true,
    category: 'actions'
  },
  {
    zh: '困',
    synonyms: [],
    relatedTerms: ['睡觉'],
    exactOnly: true,
    category: 'emotions'
  },
  { zh: '起床', synonyms: [], category: 'actions' },
  {
    zh: '起来',
    synonyms: [],
    relatedTerms: ['起床', '站'],
    exactOnly: true,
    category: 'actions'
  },
  { zh: '坐', synonyms: ['坐下'], category: 'actions' },
  { zh: '站', synonyms: ['站起来'], category: 'actions' },
  {
    zh: '走',
    synonyms: ['走路'],
    relatedTerms: ['去'],
    exactOnly: true,
    automaticLabels: ['走', '走路'],
    category: 'actions'
  },
  {
    zh: '散步',
    synonyms: [],
    relatedTerms: ['走'],
    exactOnly: true,
    category: 'actions'
  },
  { zh: '跑', synonyms: ['跑步'], category: 'actions' },
  {
    zh: '帮忙',
    synonyms: ['帮', '帮你', '帮助', '请帮', '求助', '协助'],
    category: 'actions'
  },
  // A conventional request can be one AAC unit; do not force 请 / 帮忙.
  // The receiver retains the original polite wording when using a help image.
  {
    zh: '请帮忙',
    synonyms: [],
    relatedTerms: ['帮忙'],
    exactOnly: true,
    automaticLabels: ['请帮忙', '帮忙'],
    category: 'actions'
  },
  // Reuse complete requests already present on CBoard's repair/quick-chat
  // boards. These are curated AAC units, not a generic "please + anything" rule.
  ...[
    ['再说一次', '再说一遍', '请再说一次', '请再说一遍', '讲多一次', '再讲一次'],
    [
      '等一下',
      '请等一下',
      '稍等一下',
      '稍等',
      '等一等',
      '请稍等',
      '请稍等一下',
      '请等一等',
      '等阵',
      '一阵间',
      '稍后'
    ],
    ['帮帮我', '请帮帮我', '请帮我', '帮吓我'],
    [
      '说慢一点',
      '请说慢一点',
      '请慢一点',
      '慢点说',
      '请慢点说',
      '说慢点',
      '请说慢点',
      '慢一点说',
      '请慢一点说',
      '慢啲讲',
      '讲慢啲'
    ],
    ['叫医生', '请叫医生'],
    ['停止', '停下', '停下来', '停低', '唔好郁'],
    ['写下来', '请写下来', '可以写下来', '写低', '写俾我睇'],
    ['指给我看', '请指给我看', '指俾我睇', '指出来'],
    ['给我选项', '请给我选项'],
    ['不是这个'],
    ['我说不出话'],
    ['装满', '加满', '倒满', '斟满'],
    ['体检', '检查身体', '睇医生'],
    ['卧床休息', '瞓低休息', '抖吓', '歇一歇'],
    ['听晚', '明天晚上'],
    ['少一点', '啲咁多', '少少'],
    ['唔啱', '讲错了'],
    ['听唔明'],
    ['摇头', '摇摇头', '拧头']
  ].map(labels => ({
    zh: labels[0],
    synonyms: labels.slice(1),
    exactOnly: true,
    automaticLabels: labels,
    category: 'actions'
  })),
  // A complete expression stays available as text when no equivalent picture
  // exists. In particular, generic repetition is not necessarily spoken speech.
  ...[
    '说不出来',
    '表达不了',
    '听不懂',
    '看不懂',
    '听不清',
    '看不清',
    '不知道',
    '对不起',
    '不客气',
    '不用谢',
    '没问题',
    '重复一遍',
    '再做一遍'
  ].map(zh => ({ zh, synonyms: [], exactOnly: true, category: 'daily' })),
  {
    zh: '叫',
    synonyms: ['喊', '叫人'],
    relatedTerms: ['找'],
    exactOnly: true,
    automaticLabels: ['叫', '喊', '叫人'],
    category: 'actions'
  },
  {
    zh: '找',
    synonyms: ['寻找'],
    relatedTerms: ['叫'],
    exactOnly: true,
    automaticLabels: ['找', '寻找'],
    category: 'actions'
  },
  {
    zh: '找不到',
    synonyms: ['找不到了', '不见了', '丢了'],
    exactOnly: true,
    automaticLabels: ['找不到', '找不到了', '不见了', '丢了'],
    category: 'actions'
  },
  { zh: '买', synonyms: ['购买', '购物'], category: 'actions' },
  { zh: '洗手', synonyms: [], exactOnly: true, category: 'actions' },
  { zh: '洗脸', synonyms: [], exactOnly: true, category: 'actions' },
  {
    zh: '开灯',
    synonyms: ['打开灯'],
    exactOnly: true,
    automaticLabels: ['开灯', '打开灯'],
    category: 'actions'
  },
  {
    zh: '关灯',
    synonyms: ['关闭灯'],
    exactOnly: true,
    automaticLabels: ['关灯', '关闭灯'],
    category: 'actions'
  },
  { zh: '翻身', synonyms: [], exactOnly: true, category: 'actions' },
  { zh: '躺下', synonyms: [], exactOnly: true, category: 'actions' },
  {
    zh: '洗',
    synonyms: [],
    relatedTerms: ['洗手'],
    exactOnly: true,
    category: 'actions'
  },
  { zh: '刷牙', synonyms: [], exactOnly: true, category: 'actions' },
  {
    zh: '刷',
    synonyms: [],
    relatedTerms: ['刷牙'],
    exactOnly: true,
    category: 'actions'
  },
  { zh: '不要', synonyms: ['唔要'], category: 'actions' },
  {
    zh: '唔想',
    synonyms: [],
    relatedTerms: ['不要'],
    exactOnly: true,
    category: 'actions'
  },
  // These are whole lexical meanings, not a generic negative prefix + action.
  { zh: '没关系', synonyms: [], exactOnly: true, category: 'daily' },
  { zh: '不一定', synonyms: [], exactOnly: true, category: 'daily' },
  { zh: '不得不', synonyms: [], exactOnly: true, category: 'actions' },
  {
    zh: '不想',
    synonyms: [],
    relatedTerms: ['不要'],
    exactOnly: true,
    category: 'actions'
  },
  {
    zh: '不需要',
    synonyms: [],
    relatedTerms: ['不要'],
    exactOnly: true,
    category: 'actions'
  },
  {
    zh: '不用',
    synonyms: [],
    relatedTerms: ['不要'],
    exactOnly: true,
    category: 'actions'
  },
  { zh: '回家', synonyms: ['归家'], category: 'actions' },
  {
    zh: '回去',
    synonyms: [],
    relatedTerms: ['回家'],
    exactOnly: true,
    category: 'actions'
  },
  { zh: '开心', synonyms: ['高兴', '快乐', '愉快'], category: 'emotions' },
  { zh: '伤心', synonyms: ['难过', '悲伤'], category: 'emotions' },
  // Unhappy may mean angry, disappointed, etc.; do not infer sadness.
  { zh: '不开心', synonyms: [], exactOnly: true, category: 'emotions' },
  { zh: '害怕', synonyms: ['怕', '恐惧', '吓', '惊', '好惊'], category: 'emotions' },
  { zh: '喜欢', synonyms: ['爱', '喜爱'], category: 'emotions' },
  {
    zh: '痛',
    synonyms: ['疼', '疼痛'],
    category: 'medical'
  },
  // A generic pain tile cannot carry the body location. Explicit label pairs
  // allow genuine spelling variants without accepting legacy broad synonyms.
  { zh: '腰背痛', synonyms: [], exactOnly: true, category: 'medical' },
  { zh: '后腰痛', synonyms: [], exactOnly: true, category: 'medical' },
  { zh: '后背痛', synonyms: [], exactOnly: true, category: 'medical' },
  { zh: '指甲', synonyms: [], exactOnly: true, category: 'medical' },
  {
    zh: '腰痛',
    synonyms: ['腰疼'],
    exactOnly: true,
    automaticLabels: ['腰痛', '腰疼'],
    category: 'medical'
  },
  {
    zh: '牙痛',
    synonyms: ['牙疼'],
    exactOnly: true,
    automaticLabels: ['牙痛', '牙疼'],
    category: 'medical'
  },
  {
    zh: '背痛',
    synonyms: ['背疼'],
    exactOnly: true,
    automaticLabels: ['背痛', '背疼'],
    category: 'medical'
  },
  {
    zh: '腿痛',
    synonyms: ['腿疼'],
    exactOnly: true,
    automaticLabels: ['腿痛', '腿疼'],
    category: 'medical'
  },
  { zh: '头痛', synonyms: ['头疼'], category: 'medical' },
  {
    zh: '肚子疼',
    synonyms: ['肚子痛', '胃痛'],
    category: 'medical'
  },
  {
    zh: '胸口疼',
    synonyms: ['胸疼', '胸痛'],
    category: 'medical'
  },
  { zh: '难受', synonyms: [], category: 'medical' },
  { zh: '不舒服', synonyms: [], category: 'medical' },
  { zh: '饿', synonyms: ['肚子饿', '饥饿'], category: 'emotions' },
  { zh: '渴', synonyms: ['口渴'], category: 'emotions' },
  { zh: '冷', synonyms: ['寒冷', '好冷', '好冻'], category: 'emotions' },
  { zh: '热', synonyms: ['好热', '很热'], category: 'emotions' },
  {
    zh: '生病',
    synonyms: ['病了', '感冒', '感冒了', '流感', '着凉'],
    category: 'medical'
  },
  {
    zh: '累',
    synonyms: ['疲惫', '疲劳', '很累', '好累', '精力不足', '没力气'],
    category: 'medical'
  },
  {
    zh: '发烧',
    synonyms: ['发热', '高烧', '发高烧', '烧', '体温高'],
    category: 'medical'
  },
  {
    zh: '咳嗽',
    synonyms: ['咳', '一直咳', '干咳', '老是咳嗽'],
    category: 'medical'
  },
  {
    zh: '头晕',
    synonyms: ['晕', '眩晕', '头昏', '头昏脑涨', '感觉晕'],
    category: 'medical'
  },
  {
    zh: '恶心',
    synonyms: ['想吐', '反胃', '想呕吐'],
    relatedTerms: ['呕吐', '吐', '干呕'],
    exactOnly: true,
    automaticLabels: ['恶心', '想吐', '反胃', '想呕吐'],
    category: 'medical'
  },
  // Feeling nauseated, vomiting, and retching need distinct candidates even
  // when an older saved board lists all three in one synonym field.
  {
    zh: '呕吐',
    synonyms: ['吐'],
    relatedTerms: ['恶心', '干呕'],
    exactOnly: true,
    automaticLabels: ['呕吐', '吐'],
    category: 'medical'
  },
  {
    zh: '干呕',
    synonyms: [],
    relatedTerms: ['恶心', '呕吐'],
    exactOnly: true,
    category: 'medical'
  },
  {
    zh: '呼吸困难',
    synonyms: ['喘不过气', '气促', '透不过气', '呼吸不顺', '唞唔到气'],
    exactOnly: true,
    automaticLabels: ['呼吸困难', '喘不过气', '气促', '透不过气', '呼吸不顺', '唞唔到气'],
    category: 'medical'
  },
  {
    zh: '出血',
    synonyms: ['流血', '在出血', '伤口流血'],
    category: 'medical'
  },
  {
    zh: '换衣服',
    synonyms: ['换衣', '换件衣服', '换身衣服'],
    relatedTerms: ['穿衣服'],
    exactOnly: true,
    automaticLabels: ['换衣服', '换衣', '换件衣服', '换身衣服'],
    category: 'daily'
  },
  { zh: '穿衣服', synonyms: [], exactOnly: true, category: 'daily' },
  {
    zh: '运动',
    synonyms: ['锻炼', '健身', '做运动', '活动一下'],
    category: 'actions'
  },
  {
    zh: '看电视',
    synonyms: ['看个电视'],
    exactOnly: true,
    automaticLabels: ['看电视', '去看电视', '看个电视'],
    category: 'daily'
  },
  {
    zh: '电视',
    synonyms: ['电视机'],
    exactOnly: true,
    automaticLabels: ['电视', '电视机'],
    category: 'objects'
  },
  { zh: '调小', synonyms: [], exactOnly: true, category: 'actions' },
  { zh: '调大', synonyms: [], exactOnly: true, category: 'actions' },
  {
    zh: '理发',
    synonyms: ['剪头发', '剪发', '理头发', '剪一下头'],
    category: 'daily'
  },
  {
    zh: '看书',
    synonyms: ['读书', '看一本书', '阅读'],
    category: 'daily'
  },
  { zh: '妈妈', synonyms: ['妈', '母亲'], category: 'people' },
  { zh: '爸爸', synonyms: ['爸', '父亲'], category: 'people' },
  { zh: '哥哥', synonyms: ['兄弟'], category: 'people' },
  { zh: '姐姐', synonyms: ['大姐', '姐'], category: 'people' },
  { zh: '妹妹', synonyms: ['小妹', '妹'], category: 'people' },
  { zh: '医生', synonyms: ['大夫'], category: 'people' },
  { zh: '护士', synonyms: [], category: 'people' },
  {
    zh: '治疗师',
    synonyms: [],
    relatedTerms: ['康复师', '语言治疗师'],
    exactOnly: true,
    category: 'people'
  },
  {
    zh: '康复师',
    synonyms: [],
    relatedTerms: ['治疗师'],
    exactOnly: true,
    category: 'people'
  },
  {
    zh: '语言治疗师',
    synonyms: ['言语治疗师'],
    relatedTerms: ['治疗师'],
    exactOnly: true,
    automaticLabels: ['语言治疗师', '言语治疗师'],
    category: 'people'
  },
  {
    zh: '照护者',
    synonyms: ['看护人', '家属'],
    category: 'people'
  },
  { zh: '家人', synonyms: ['家里人'], category: 'people' },
  { zh: '老师', synonyms: [], category: 'people' },
  { zh: '朋友', synonyms: [], category: 'people' },
  { zh: '家', synonyms: ['房子'], category: 'places' },
  { zh: '医院', synonyms: ['看病'], category: 'places' },
  { zh: '学校', synonyms: [], category: 'places' },
  { zh: '公园', synonyms: ['花园'], category: 'places' },
  { zh: '超市', synonyms: ['商店', '商场', '购物'], category: 'places' },
  // A place name cannot select a card that adds a speaker, desire or action.
  {
    zh: '厕所',
    synonyms: ['洗手间', '卫生间'],
    exactOnly: true,
    automaticLabels: ['厕所', '洗手间', '卫生间'],
    category: 'daily'
  },
  { zh: '上厕所', synonyms: [], category: 'actions' },
  { zh: '水', synonyms: ['杯水'], category: 'food' },
  {
    zh: '下楼',
    synonyms: ['下楼梯', '走下楼梯'],
    exactOnly: true,
    automaticLabels: ['下楼', '下楼梯', '走下楼梯'],
    category: 'actions'
  },
  {
    zh: '冷饮',
    synonyms: ['冷饮料', '冰饮', '冰饮料'],
    exactOnly: true,
    automaticLabels: ['冷饮', '冷饮料', '冰饮', '冰饮料'],
    category: 'food'
  },
  {
    zh: '冷水',
    synonyms: ['凉水', '凉白开', '凉开水', '常温水'],
    exactOnly: true,
    automaticLabels: ['冷水', '凉水', '凉白开', '凉开水', '常温水'],
    category: 'food'
  },
  {
    zh: '冰水',
    synonyms: ['冰开水', '加冰水', '冰镇水'],
    exactOnly: true,
    automaticLabels: ['冰水', '冰开水', '加冰水', '冰镇水'],
    category: 'food'
  },
  {
    zh: '热水',
    synonyms: ['开水'],
    exactOnly: true,
    automaticLabels: ['热水', '开水'],
    category: 'food'
  },
  {
    zh: '喝水',
    synonyms: ['饮水'],
    exactOnly: true,
    automaticLabels: ['喝水', '饮水'],
    category: 'actions'
  },
  { zh: '饭', synonyms: ['米饭', '餐'], category: 'food' },
  { zh: '牛奶', synonyms: ['奶'], category: 'food' },
  { zh: '茶', synonyms: [], category: 'food' },
  { zh: '喝茶', synonyms: [], exactOnly: true, category: 'actions' },
  { zh: '咖啡', synonyms: [], category: 'food' },
  { zh: '面包', synonyms: [], category: 'food' },
  { zh: '苹果', synonyms: [], category: 'food' },
  { zh: '香蕉', synonyms: [], category: 'food' },
  // Whole lexical equivalents reviewed against the bundled pictures on
  // 2026-11-13. The original token stays in the receiver output.
  { zh: '西红柿', synonyms: ['番茄'], category: 'food' },
  { zh: '鸡蛋', synonyms: ['蛋', '鸡卵'], category: 'food' },
  { zh: '公交车', synonyms: ['公共汽车'], category: 'places' },
  { zh: '冰箱', synonyms: ['电冰箱'], category: 'objects' },
  { zh: '肚子', synonyms: ['肚腹'], category: 'medical' },
  { zh: '鱼', synonyms: [], category: 'food' },
  { zh: '饼干', synonyms: [], category: 'food' },
  { zh: '糖', synonyms: ['糖果'], category: 'food' },
  { zh: '冰淇淋', synonyms: ['雪糕'], category: 'food' },
  { zh: '药', synonyms: ['药物'], category: 'objects' },
  {
    zh: '吃药',
    synonyms: ['服药', '服用药物'],
    exactOnly: true,
    automaticLabels: ['吃药', '服药', '服用药物'],
    category: 'actions'
  },
  {
    zh: '倒水',
    synonyms: [],
    exactOnly: true,
    automaticLabels: ['倒水'],
    category: 'actions'
  },
  {
    zh: '聊天',
    synonyms: ['聊', '交谈', '谈话'],
    exactOnly: true,
    automaticLabels: ['聊天', '交谈', '谈话'],
    category: 'actions'
  },
  {
    zh: '一会儿',
    synonyms: ['片刻'],
    exactOnly: true,
    automaticLabels: ['一会儿', '片刻'],
    category: 'time'
  },
  // The reviewed CBoard snail/arrow tile (board tile aP9FKgU3F,
  // labelKey symbol.descriptiveQuantity.slow, displayLabel 慢速) is a general
  // speed symbol. It can be a reviewed alias for bare 慢, but it never claims
  // the speech-repair request 说慢一点, and the degree 一点 is split off and
  // kept in the original text by the existing grammar pair. exactOnly and the
  // automatic label list keep unrelated labels from reusing this drawing.
  {
    zh: '慢',
    synonyms: ['慢速'],
    exactOnly: true,
    automaticLabels: ['慢', '慢速'],
    category: 'description'
  },
  // Unspecified slower movement/eating must not imply slower speech.
  { zh: '慢一点', synonyms: [], exactOnly: true, category: 'actions' },
  { zh: '慢点', synonyms: [], exactOnly: true, category: 'actions' },
  { zh: '手机', synonyms: ['电话'], category: 'objects' },
  {
    zh: '打电话',
    synonyms: ['通电话', '电话联系'],
    category: 'actions'
  },
  { zh: '钱', synonyms: ['付钱'], category: 'objects' },
  { zh: '车', synonyms: ['汽车', '开车', '坐车'], category: 'objects' },
  { zh: '花', synonyms: [], category: 'objects' },
  { zh: '今天', synonyms: [], category: 'time' },
  { zh: '明天', synonyms: [], category: 'time' },
  { zh: '昨天', synonyms: [], category: 'time' },
  { zh: '现在', synonyms: [], category: 'time' },
  { zh: '晚点', synonyms: [], exactOnly: true, category: 'time' },
  { zh: '早上', synonyms: ['上午'], category: 'time' },
  { zh: '下午', synonyms: [], category: 'time' },
  {
    zh: '今晚',
    synonyms: ['今夜', '今天晚上'],
    relatedTerms: ['晚上', '夜晚'],
    exactOnly: true,
    category: 'time'
  },
  { zh: '晚上', synonyms: ['夜晚', '夜间'], category: 'time' },
  { zh: '早饭', synonyms: ['早餐'], category: 'food' },
  { zh: '午饭', synonyms: ['午餐', '中饭'], category: 'food' },
  { zh: '晚饭', synonyms: ['晚餐'], category: 'food' },
  { zh: '和', synonyms: ['跟', '与'], category: 'daily' },
  { zh: '口水', synonyms: [], exactOnly: true, category: 'medical' },
  // Whole objects and question operators must not borrow a picture for an
  // embedded word (e.g. 助行器 -> 行/好, 眼镜盒 -> 眼镜).
  ...['助行器', '助听器', '洗发水', '指甲油', '眼镜盒', '保温杯'].map(zh => ({
    zh,
    synonyms: [],
    exactOnly: true,
    category: 'objects'
  })),
  ...['是不是', '要不要', '可不可以', '好不好'].map(zh => ({
    zh,
    synonyms: [],
    exactOnly: true,
    category: 'daily'
  }))
];

// These terms come from PicInterpreter's receiver fixtures and high-risk
// vocabulary review. They must survive tokenization even when no picture is
// available, otherwise partial matching can reverse or dilute the meaning.
const SEGMENTATION_GUARD_TERMS = [
  // Do not create the physical handoff alias from the tail of another verb.
  '传递',
  '转递',
  '邮递',
  '快递',
  '投递',
  '呈递',
  '蓝色',
  '洗头',
  '这里',
  '这个',
  '那个',
  '复查',
  '理解',
  '危险',
  '打针',
  // Whole-word control for the narrow 帮/慢 grammar pairs added in
  // segmentation.js. These words share a character but are different meanings,
  // so they must not be split into 帮/慢 plus a suffix (including on the
  // character fallback engine). 把手 is intentionally absent here: 我把手...
  // is the pronoun 我 + object marker 把 + body-part 手, not the noun 把手, so
  // an unconditional guard would mis-tokenize a common caregiver sentence.
  '帮派',
  '慢性病',
  // 慢性 is the non-speed adjective in a chronic condition. Guard it as one
  // word so 慢性 + disease name never reaches the character fallback and lets
  // 慢 borrow the reviewed snail speed drawing. This covers the lexical
  // category instead of enumerating disease sentences; the registered 慢性病
  // still sorts first as the longer whole word.
  '慢性',
  '慢慢',
  // Existing CBoard emergency actions remain whole after guarding 叫/找.
  '叫医生',
  '请叫家人',
  '叫家人',
  '翻身',
  '调整',
  '靠背',
  '温开水',
  '凉白开',
  '凉开水',
  '常温水',
  '冰开水',
  '冰水',
  '冷水',
  '热水',
  '温水',
  '水温',
  '不能',
  '代表',
  '当成',
  '如果',
  '一下',
  '房间',
  '后天',
  '右腿',
  '右肩',
  '左肩',
  '苹果手机',
  // These are distinct objects, not an ingredient/action plus a loose suffix.
  // Keep their full query on Intl and fallback paths so backfill can find them.
  '葡萄柚',
  '葡萄柚汁',
  '西柚汁',
  '葡萄干',
  '葡萄汁',
  '葡萄酒',
  '苹果汁',
  '苹果醋',
  '菠萝蜜',
  '胡萝卜汁',
  '西红柿酱',
  '西红柿汁',
  '西红柿泥',
  '番茄汁',
  '番茄酱',
  '番茄泥',
  '番茄沙司',
  '番茄粉',
  '番茄罐头',
  '花生油',
  '花生酱',
  '牛肉面',
  '牛肉丸',
  '鸡蛋糕',
  '鸡蛋壳',
  '鸡卵壳',
  '鹌鹑蛋',
  '鸭蛋',
  '咸鸭蛋',
  '鹅蛋',
  '鸽子蛋',
  '鸵鸟蛋',
  '冰箱贴',
  '电冰箱贴',
  '冰箱磁贴',
  '电冰箱磁贴',
  '蛋糕卷',
  '洗手液',
  '自行车道',
  '牙刷架',
  '牙膏盒',
  '手机壳',
  '游泳池',
  '开心果',
  // Preserve the object identity; fragments may describe a different object
  // or action and would prevent an exact whole-object backfill request.
  '鸡肉卷',
  '豆腐脑',
  '洗衣液',
  '洗衣机',
  '电动车',
  '电话卡',
  '热水袋',
  '饮用水',
  '要不要',
  '好不好',
  '等一下',
  '一点点',
  '吃完饭',
  '视频通话',
  '发消息',
  '量血压',
  '坐起来',
  '停下来',
  '动物园',
  '一个人',
  '听音乐',
  '肚子',
  '胸口',
  '很痛',
  '不冷',
  '不热',
  '尿片',
  '衣服',
  '枕头',
  '被子',
  '盖上',
  '关掉',
  '看你',
  '画画',
  '吃饱',
  '还要',
  '一点',
  '还是',
  '洗澡',
  '洗脸',
  '关灯',
  '躺下',
  '出门',
  '生气',
  '家人',
  '走走',
  // Common semantic units that the character fallback would otherwise split
  // into characters which can collide with unrelated pictures. They are
  // protected as whole words for segmentation only: no synonym picture is
  // added, and words such as 不用 / 吗 / 着 keep their existing handling.
  '一起',
  '声音',
  '办法'
];

// CBoard has useful standalone action and object tiles for these expressions.
// Keeping the compound would hide those concepts from the receiver sequence.
const SEGMENTATION_COMPOSITION_TERMS = new Set(['喝水', '饮水', '喝茶']);

const zhIndex = new Map();
const synonymIndex = new Map();

CHINESE_COMMUNICATION_LEXICON.forEach(entry => {
  zhIndex.set(entry.zh, entry);
  entry.synonyms.forEach(synonym => {
    synonymIndex.set(synonym, entry);
  });
});

export function findChineseCommunicationEntry(word) {
  return zhIndex.get(word) || synonymIndex.get(word);
}

export const GENERIC_PAIN_WORDS = new Set([
  '痛',
  '疼',
  '疼痛',
  '我痛',
  '这里疼',
  '我这里疼'
]);
export const LEGACY_REFUSAL_GUARD_WORDS = new Set([
  '不要',
  '不想',
  '不需要',
  '不用',
  '不',
  '别',
  '没',
  '没有',
  '不是'
]);
export const LEGACY_WANT_GUARD_WORDS = new Set([
  '要',
  '想',
  '想要',
  '需要',
  '需',
  '我需要'
]);

function isDevicePrivateTile(tile = {}) {
  const attribution = tile.pictogramAttribution || tile.attribution || {};
  return (
    String(tile.pictogramProvider || '').toLocaleLowerCase() ===
      'device-private' ||
    String(attribution.provider || '').toLocaleLowerCase() === 'device-private'
  );
}

export function isChestPainDrawing(tile = {}) {
  if (!tile || isDevicePrivateTile(tile)) return false;
  const attribution = tile.pictogramAttribution || tile.attribution || {};
  const image = String(tile.image || '');
  const provider = String(
    tile.pictogramProvider || attribution.provider || ''
  ).toLocaleLowerCase();
  const originalId = String(
    tile.pictogramOriginalId || attribution.originalId || ''
  ).toLocaleLowerCase();
  return (
    /(?:^|\/)i_am_pain\.png(?:[?#]|$)/i.test(image) ||
    (provider === 'arasaac' &&
      (originalId === 'i_am_pain.png' || originalId === 'i_am_pain'))
  );
}

export function isHeadLightningPainDrawing(tile = {}) {
  if (!tile || isDevicePrivateTile(tile)) return false;
  const attribution = tile.pictogramAttribution || tile.attribution || {};
  const image = String(tile.image || '');
  const provider = String(
    tile.pictogramProvider || attribution.provider || ''
  ).toLocaleLowerCase();
  const originalId = String(
    tile.pictogramOriginalId || attribution.originalId || ''
  );
  return (
    /(?:^|\/)2367\.png(?:[?#]|$)/i.test(image) ||
    (provider === 'arasaac' && originalId === '2367')
  );
}

export function isDoNotTouchDrawing(tile = {}) {
  if (!tile || isDevicePrivateTile(tile)) return false;
  const attribution = tile.pictogramAttribution || tile.attribution || {};
  const image = String(tile.image || '');
  const provider = String(
    tile.pictogramProvider || attribution.provider || ''
  ).toLocaleLowerCase();
  const originalId = String(
    tile.pictogramOriginalId || attribution.originalId || ''
  );
  return (
    /(?:^|\/)11595\.png(?:[?#]|$)/i.test(image) ||
    (provider === 'arasaac' && originalId === '11595')
  );
}

export function isRedDotWantDrawing(tile = {}) {
  if (!tile || isDevicePrivateTile(tile)) return false;
  const attribution = tile.pictogramAttribution || tile.attribution || {};
  const image = String(tile.image || '');
  const provider = String(
    tile.pictogramProvider || attribution.provider || ''
  ).toLocaleLowerCase();
  const originalId = String(
    tile.pictogramOriginalId || attribution.originalId || ''
  );
  return (
    /(?:^|\/)37160\.png(?:[?#]|$)/i.test(image) ||
    (provider === 'arasaac' && originalId === '37160')
  );
}

export function isReviewedBackAcheTile(tile) {
  return (
    tile.id === 'SJi2N0cT7ctb' &&
    (tile.labelKey || tile.keyPath) ===
      'symbol.healthcareMedicalConditions.backAche' &&
    [
      '/symbols/tuyujia/back-ache.svg',
      '/symbols/mulberry/back_ache.svg'
    ].includes(tile.image)
  );
}

export function isAutomaticCommunicationCandidateAllowed(
  word,
  displayLabel,
  spokenLabel = displayLabel,
  tile = {}
) {
  if (
    word === '递给' &&
    displayLabel === '给' &&
    !getLocalPictogramCandidates(word, [{ tile }]).some(
      candidate => candidate.relation === 'equivalent'
    )
  )
    return false;
  if (
    (tile.pictogramSemantics ||
      tile.boardId === 'runtime-pictograms' ||
      String(tile.id || '').startsWith('runtime_')) &&
    !isPictogramSemanticMatchAllowed(word, tile.pictogramSemantics)
  )
    return false;
  // Correct the English "can" noun/permission collision in saved boards and
  // cached suggestions too. Explicit caregiver choices remain manual choices.
  const attribution = tile.pictogramAttribution || {};
  const isTinCan =
    String(tile.pictogramOriginalId || '') === '6544' ||
    (attribution.provider === 'arasaac' &&
      String(attribution.originalId) === '6544') ||
    /(?:^|\/)6544\.png(?:[?#]|$)/.test(String(tile.image || ''));
  if (isTinCan && ['可以', '能', '能够'].includes(word)) return false;
  // Old boards may retain the translated alias even after the profile is fixed.
  const isCutleryFork =
    tile.labelKey === 'symbol.foodKitchenItems.fork' ||
    /(?:^|\/)fork\.svg(?:[?#]|$)/.test(String(tile.image || ''));
  if (isCutleryFork && word === '分叉') return false;
  // Pixel review 2026-10-16: old iNeed cards use the helping-hands drawing.
  // The fingerprint is the existing generated WeChat copy of that same SVG;
  // retain the guard for saved boards after the default image is replaced.
  const isHelpingHands =
    /(?:^|\/)(?:help_,_to\.svg|5083f4d4500e0f76\.png)(?:[?#]|$)/.test(
      String(tile.image || '')
    ) ||
    (attribution.provider === 'mulberry' &&
      attribution.originalId === 'help_,_to.svg');
  if (
    isHelpingHands &&
    ['要', '想', '想要', '需要', '需', '我需要'].includes(word)
  )
    return false;
  if (
    (isChestPainDrawing(tile) || isHeadLightningPainDrawing(tile)) &&
    GENERIC_PAIN_WORDS.has(word)
  )
    return false;
  if (isDoNotTouchDrawing(tile) && LEGACY_REFUSAL_GUARD_WORDS.has(word))
    return false;
  if (isRedDotWantDrawing(tile) && LEGACY_WANT_GUARD_WORDS.has(word))
    return false;
  const isFirstPerson =
    (tile.pictogramProvider === 'arasaac' &&
      String(tile.pictogramOriginalId) === '6632') ||
    (attribution.provider === 'arasaac' &&
      String(attribution.originalId) === '6632') ||
    /(?:^|\/)6632\.png(?:[?#]|$)/.test(String(tile.image || ''));
  if (isFirstPerson && ['自己', '本人'].includes(word)) return false;
  const image = String(tile.image || '');
  const isMalePronoun =
    (tile.pictogramProvider === 'arasaac' &&
      String(tile.pictogramOriginalId) === '6480') ||
    (attribution.provider === 'arasaac' &&
      String(attribution.originalId) === '6480') ||
    /(?:^|\/)(?:6480|27542f3f4b2084cc)\.png(?:[?#]|$)/.test(image);
  if (isMalePronoun && word === '她') return false;
  const isFemalePronoun =
    (tile.pictogramProvider === 'arasaac' &&
      tile.pictogramOriginalId === 'she.png') ||
    (attribution.provider === 'arasaac' &&
      attribution.originalId === 'she.png') ||
    /\/symbols\/arasaac\/she\.png(?:[?#]|$)/.test(image);
  if (isFemalePronoun && word === '他') return false;
  const isJarOpening =
    /(?:^|\/)(?:open_,_to\.svg|157a1fa5acb46be1\.png)(?:[?#]|$)/.test(image) ||
    (attribution.provider === 'mulberry' &&
      attribution.originalId === 'open_,_to.svg');
  if (isJarOpening && !['拧开盖子', '拧开瓶盖'].includes(word)) return false;
  const isOpenState =
    /(?:^|\/)(?:open_2\.svg|8a84c933d83a7e2b\.png)(?:[?#]|$)/.test(image) ||
    (attribution.provider === 'mulberry' &&
      attribution.originalId === 'open_2.svg');
  if (isOpenState && word === '打开') return false;
  // Preserve the built-in card's established input and the text fallback for
  // 背疼 when the reviewed caption is in use.
  if (
    isReviewedBackAcheTile(tile) &&
    displayLabel === '背痛' &&
    spokenLabel === '背痛'
  ) {
    if (word === '背疼') return false;
    if (['腰背痛', '后腰痛', '腰痛', '后背痛'].includes(word)) return true;
  }
  const entry = findChineseCommunicationEntry(word);
  return (
    !(entry && entry.exactOnly) ||
    [displayLabel, spokenLabel].every(
      label => label === word || (entry.automaticLabels || []).includes(label)
    )
  );
}

export function getChineseCommunicationSegmentationTerms() {
  const terms = new Set(
    SEGMENTATION_GUARD_TERMS.concat(getPictogramSegmentationTerms())
  );

  CHINESE_COMMUNICATION_LEXICON.forEach(entry => {
    [entry.zh].concat(entry.synonyms || []).forEach(term => {
      if (
        term &&
        term.length > 1 &&
        !SEGMENTATION_COMPOSITION_TERMS.has(term)
      ) {
        terms.add(term);
      }
    });
  });

  return Array.from(terms).sort((left, right) => {
    if (left.length !== right.length) {
      return right.length - left.length;
    }
    return left.localeCompare(right, 'zh-CN');
  });
}
