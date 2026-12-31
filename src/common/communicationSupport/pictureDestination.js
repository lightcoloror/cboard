import { findChineseCommunicationEntry } from './chineseLexicon';
import {
  findDuplicateTileInBoards,
  isManualMultiEntityTile
} from './tileDeduplication.cjs';
import {
  PASTEL_FITZGERALD_COLORS,
  PASTEL_FITZGERALD_SLOTS,
  mapPredictionRoleToFitzgeraldSlot
} from './pastelColorGate';
import { PREDICTION_ROLES, inferPictogramRole } from './predictionSlots';

export { PASTEL_FITZGERALD_COLORS, PASTEL_FITZGERALD_SLOTS };

export const GENERAL_PICTURE_BOARD_ID = 'tuyujia-reviewed-common-v1';

const categories = {
  drinks: [
    'HJmKTw2vT-',
    '饮品',
    '水 开水 温水 冰水 矿泉水 白开水 茶 绿茶 红茶 茶水 奶 牛奶 豆浆 酸奶 奶茶 珍珠奶茶 果汁 橙汁 苹果汁 咖啡 可乐 汽水 柠檬水 饮料'
  ],
  food: [
    'r1-FTvnvaW',
    '食物',
    '面条 面包 包子 馒头 饺子 粥 米饭 炒饭 鸡蛋 蛋 鸡卵 鸡肉 牛肉 猪肉 鱼肉 土豆 苹果 香蕉 蛋糕'
  ],
  medical: [
    'SkmWY6DhwpW',
    '医疗',
    '发烧 发热 低烧 高烧 咳嗽 咳 痰 头疼 头痛 肚子疼 腹泻 呕吐 恶心 过敏 体温 血压 打针 量体温 药 口罩 体温计'
  ],
  body: [
    'rJ3FTw2D6b',
    '身体',
    '头 耳朵 眼睛 鼻子 嘴巴 肚子 胳膊 手 手指 肩膀 膝盖 脚踝'
  ],
  people: [
    'SkUlYTw3wT-',
    '人物',
    '奶奶 爷爷 外婆 外公 姥姥 姥爷 阿姨 叔叔 姑姑 舅舅 伯伯 妈妈 爸爸 姐姐 哥哥 妹妹 弟弟 家人 医生 护士 老师 保姆'
  ],
  places: [
    'S1uxKpvhPpb',
    '地点',
    '家 医院 学校 超市 公园 厕所 卫生间 商场 车站 药店 餐厅 卧室'
  ],
  position: [
    'SkNbtaP3vaZ',
    '方位',
    '左边 右边 前面 后面 上面 下面 里面 外面 旁边 中间 对面 楼上 楼下'
  ],
  actions: [
    'SywlK6Phv6Z',
    '动作',
    '跑步 跳舞 转身 坐下 站起来 挥手 张嘴 拿 签字 读书 睡觉 刷牙 洗手'
  ],
  time: [
    'BJRtpPnP6b',
    '时间',
    '今天 昨天 明天 后天 早上 上午 中午 下午 晚上 周末 星期一 下周 一会儿'
  ],
  emotions: [
    'HkYF6DnP6-',
    '情绪',
    '开心 高兴 生气 害怕 难过 伤心 紧张 着急 孤单 放心 烦躁'
  ],
  hygiene: [
    'H1iZY6DnvT-',
    '清洁用品',
    '牙刷 牙膏 毛巾 洗手液 肥皂 肥皂块 洗发水 沐浴露 纸巾 卫生纸 尿布 尿片'
  ],
  kitchen: [
    'BJ2lK6v3DaZ',
    '厨房用品',
    '水杯 杯子 勺子 筷子 盘子 碗 饭盒 水壶 围裙 冰箱'
  ],
  technology: [
    'rypgFTD3wT-',
    '科技用品',
    '手机 电话 电视 电脑 平板电脑 充电器 遥控器 开关 空调'
  ],
  transport: [
    'HJfWFav3vp-',
    '交通工具',
    '车 汽车 公交车 地铁 出租车 自行车 轮椅'
  ],
  plants: ['Bye-FTD2vpZ', '植物', '花 树 盆栽'],
  clothes: [
    'BJ5KawhwTZ',
    '衣服',
    '衣服 上衣 外套 裤子 裙子 袜子 鞋 拖鞋 帽子 围巾 手套 眼镜 老花镜 被子 枕头'
  ],
  describe: [
    'HkclK6DnDTb',
    '描述',
    '大 小 多 少 快 慢 慢速 高 矮 长 短 新 旧 软 硬 烫 凉 干净 脏 安静'
  ],
  questions: [
    'B1SWKaDhPpZ',
    '提问',
    '什么 哪里 为什么 怎么 谁 多少 哪个 什么时候'
  ],
  repair: [
    'pi-repair-v1',
    '修正澄清',
    '不对 不是这个 再说一次 说慢一点 写下来 指给我看 给我选项 等一下 我说不出话'
  ]
};

const CATEGORY_ALIASES = Object.freeze({
  drink: 'drinks',
  drinks: 'drinks',
  饮品: 'drinks',
  饮料: 'drinks',
  food: 'food',
  饮食: 'food',
  食物: 'food',
  medical: 'medical',
  医疗: 'medical',
  就医: 'medical',
  body: 'body',
  身体: 'body',
  people: 'people',
  person: 'people',
  人物: 'people',
  家人: 'people',
  places: 'places',
  place: 'places',
  地点: 'places',
  position: 'position',
  方位: 'position',
  actions: 'actions',
  action: 'actions',
  动作: 'actions',
  time: 'time',
  时间: 'time',
  emotions: 'emotions',
  emotion: 'emotions',
  情绪: 'emotions',
  感受: 'emotions',
  hygiene: 'hygiene',
  个人卫生: 'hygiene',
  清洁用品: 'hygiene',
  护理: 'hygiene',
  kitchen: 'kitchen',
  厨房: 'kitchen',
  厨房用品: 'kitchen',
  technology: 'technology',
  科技: 'technology',
  科技用品: 'technology',
  电器: 'technology',
  transport: 'transport',
  交通: 'transport',
  交通工具: 'transport',
  plants: 'plants',
  植物: 'plants',
  clothes: 'clothes',
  衣服: 'clothes',
  穿戴: 'clothes',
  describe: 'describe',
  description: 'describe',
  描述: 'describe',
  形容: 'describe',
  questions: 'questions',
  question: 'questions',
  提问: 'questions',
  疑问: 'questions',
  repair: 'repair',
  clarify: 'repair',
  修正澄清: 'repair',
  澄清: 'repair'
});

const CATEGORY_DEFAULT_SLOT = Object.freeze({
  drinks: PASTEL_FITZGERALD_SLOTS.noun_object,
  food: PASTEL_FITZGERALD_SLOTS.noun_object,
  medical: PASTEL_FITZGERALD_SLOTS.noun_object,
  body: PASTEL_FITZGERALD_SLOTS.noun_object,
  people: PASTEL_FITZGERALD_SLOTS.pronoun_person,
  places: PASTEL_FITZGERALD_SLOTS.noun_object,
  position: PASTEL_FITZGERALD_SLOTS.descriptor_state,
  actions: PASTEL_FITZGERALD_SLOTS.verb_action,
  time: PASTEL_FITZGERALD_SLOTS.descriptor_state,
  emotions: PASTEL_FITZGERALD_SLOTS.descriptor_state,
  hygiene: PASTEL_FITZGERALD_SLOTS.noun_object,
  kitchen: PASTEL_FITZGERALD_SLOTS.noun_object,
  technology: PASTEL_FITZGERALD_SLOTS.noun_object,
  transport: PASTEL_FITZGERALD_SLOTS.noun_object,
  plants: PASTEL_FITZGERALD_SLOTS.noun_object,
  clothes: PASTEL_FITZGERALD_SLOTS.noun_object,
  describe: PASTEL_FITZGERALD_SLOTS.descriptor_state,
  questions: PASTEL_FITZGERALD_SLOTS.question,
  repair: PASTEL_FITZGERALD_SLOTS.social_pragmatic
});

const byWord = new Map(
  Object.entries(categories).flatMap(([key, [, , words]]) =>
    words.split(' ').map(word => [word, key])
  )
);

const namesById = new Map([
  ...Object.values(categories).map(([id, name]) => [id, name]),
  ['pi-core-words-v1', '核心词'],
  ['BJgYav2vp-', '快速交流'],
  [GENERAL_PICTURE_BOARD_ID, '通用补图']
]);

// Step 2.1 Ambiguity & low-confidence guardrails
const NUMBER_OR_BED_RE = /^(?:\d+|\d+\s*[号床房层楼室]|.*[0-9]+\s*床)$/u;
const VAGUE_REFERENCE_RE = /^(?:这个|那个|这一个|那一个|那个东西|这个东西|某物|别的|其他|这里|那里)$/u;
const MEDICAL_WATER_RE = /(?:眼药水|药水|生理盐水|消毒水|双氧水|紫药水|红药水|口水|汗水)$/u;
const HYGIENE_WATER_RE = /(?:漱口水|洗发水|护发水|沐浴露|洗手液|花露水|爽肤水|须后水|卸妆水)$/u;
const UTILITY_WATER_RE = /(?:胶水|墨水)$/u;
const BOILED_WATER_NOUN_RE = /(?:开水|白开水|温开水|凉开水|冰水|温水|热水|冷水|蜂蜜水|柠檬水|糖水|淡盐水|矿泉水|纯净水|苏打水)$/u;
const UTENSIL_CONTAINER_RE = /(?:保温杯|吸管杯|水杯|杯子|茶杯|玻璃杯|水壶|暖水壶|电水壶|吸管|饭碗|汤碗|碗|汤勺|勺子|调羹|筷子|叉子|盘子|饭盒|餐盒)$/u;

// Step 2.2 Medical orthogonal rules
const MILD_OR_NO_PAIN_RE = /^(?:不疼|不痛|没有疼|有一点疼|有点疼|轻微疼|稍微有点痛)$/u;
const MEDICAL_ITEM_RE = /(?:药|药物|药片|药丸|药盒|药箱|胶囊|药膏|膏药|喷雾|体温计|血压计|血压|体温|血氧仪|血糖仪|雾化器|吸入器|助听器|注射器|胃管|尿管|氧气.*|创可贴|纱布|棉签|绷带|口罩|冰袋|热水袋)$/u;
const MEDICAL_ACTION_RE = /(?:吸痰|做?雾化$|测血压|量血压|测血糖|量血糖|量体温|测体温|打针|输液|挂水|换药|吃药|服药|喂药|涂药|贴膏药|吸氧)/u;
const ACUTE_SYMPTOM_RE = /^(?!挠)(?:.*(?:痛|疼|痒)|发烧|低烧|高烧|发热|咳嗽|咳|有痰|痰|头晕|眩晕|恶心|想吐|呕吐|干呕|腹泻|拉肚子|便秘|过敏|胸闷|心慌|气短|气促|呼吸困难|喘不上气|喘不过气|麻木|发麻|抽筋|出血|流血|水肿|浮肿|发炎|红肿|皮疹|伤口|难受|不舒服)$/u;

// Step 2.3 Daily care VO prefixes (2~6 chars)
const CARE_VO_PREFIX_RE = /^(?:翻身|翻个身|拍拍|挠挠|扶我|扶一下|抱我|摇高|放平|调高|调低|调大|调小|垫高|盖上?|掀开|擦一?擦?|洗一?洗?|刷一?刷?|漱口|剪一?剪?|梳一?梳?|换一?换?|穿一?穿?|脱一?脱?|泡脚|打开|关上|关掉|开|关|拉上|拉开|拉窗帘|递给|帮我|陪我|推我)/u;

// Step 2.4 Head-noun suffixes
const PEOPLE_SUFFIX_RE = /(?:医生|大夫|护士|护士长|护工|护工阿姨|保姆|康复师|治疗师|照护者|看护人|家人|家属|老伴|爱人|妈妈|母亲|爸爸|父亲|儿子|女儿|姐姐|哥哥|妹妹|弟弟|阿姨|叔叔|姑姑|舅舅|伯伯|奶奶|爷爷|外婆|外公|姥姥|姥爷|老师|朋友|同学)$/u;
const HYGIENE_SUFFIX_RE = /(?:纸巾|卫生纸|湿巾|湿纸巾|尿布|尿片|纸尿裤|护理垫|隔尿垫|牙刷|牙膏|假牙.*|毛巾|浴巾|方巾|肥皂|肥皂块|香皂|洗发水|护发素|沐浴露|洗手液|润唇膏|护手霜|雪花膏|漱口水|指甲剪|指甲刀|剃须刀|刮胡刀|梳子|卫生巾|棉柔巾|脸盆|脚盆|便盆|尿壶)$/u;
const CLOTHES_SUFFIX_RE = /(?:眼镜|老花镜|眼镜盒|手表|上衣|毛衣|睡衣|内衣|外套|羽绒服|背心|衬衫|汗衫|裤子|秋裤|短裤|长裤|裙子|袜子|鞋子|拖鞋|布鞋|运动鞋|帽子|围巾|手套|被子|棉被|毯子|毛毯|枕头|床单|衣服)$/u;
const BODY_SUFFIX_RE = /(?:额头|后脑勺|太阳穴|面部|眼睛|眼皮|耳朵|鼻子|嘴巴|嘴唇|口腔|舌头|牙齿|牙龈|喉咙|嗓子|脖子|颈椎|肩膀|胳膊|手臂|右手|左手|手腕|手心|手背|手指|拇指|指甲|胸口|胸部|后背|腰椎|肚子|小腹|屁股|臀部|髋部|大腿|小腿|膝盖|脚腕|脚踝|脚后跟|脚心|脚背|脚趾|皮肤|骨头|肌肉|头|脸|眼|耳|鼻|嘴|舌|牙|肩|手|胸|背|腰|腹|胃|臀|髋|腿|脚)$/u;
const FOOD_SUFFIX_RE = /(?:米饭|炒饭|小米粥|白粥|南瓜粥|八宝粥|稀饭|面条|挂面|米粉|馄饨|混沌|饺子|水饺|包子|馒头|花卷|烧饼|煎饼|面包|吐司|蛋糕|饼干|点心|鸡蛋|煮鸡蛋|煎蛋|蒸蛋|蛋羹|蒸蛋羹|豆腐|豆花|猪肉|牛肉|鸡肉|鸭肉|排骨|肉丸|鱼肉|虾仁|青菜|白菜|菠菜|生菜|萝卜|胡萝卜|土豆|土豆泥|红薯|紫薯|山药|南瓜|冬瓜|黄瓜|西红柿|番茄|玉米|水果|苹果|苹果泥|香蕉|香蕉泥|果泥|火龙果|猕猴桃|橙子|橘子|柑橘|西瓜|哈密瓜|草莓|蓝莓|桃子|葡萄|坚果|开心果|核桃|鸡汤|肉汤|鱼汤|排骨汤|蔬菜汤|紫菜汤|番茄汤|糖果|蜂蜜|冰淇淋|雪糕|燕麦|麦片|饭|粥|面|饼|蛋|肉|鱼|虾|汤)$/u;
const DRINK_SUFFIX_RE = /(?:绿茶|红茶|花茶|牛奶|热牛奶|温牛奶|羊奶|酸奶|豆浆|米汤|果汁|橙汁|苹果汁|梨汁|西瓜汁|葡萄汁|咖啡|可乐|汽水|奶茶|珍珠奶茶|饮料|水|茶|奶)$/u;
const TECH_SUFFIX_RE = /(?:手机|电话|电视|电视机|电脑|平板|平板电脑|充电器|充电线|数据线|插座|遥控器|呼叫铃|按铃|电铃|空调|电扇|风扇|暖气|取暖器|耳机|收音机|台灯|开关)$/u;
const TRANSPORT_SUFFIX_RE = /(?:电动轮椅|轮椅|助行器|拐杖|手杖|担架|护理床|病床|推车|公共汽车|公交车|出租车|救护车|自行车|三轮车|汽车|地铁|电梯|车)$/u;
const PLACE_SUFFIX_RE = /(?:医院|诊所|门诊|急诊|病房|护士站|手术室|康复室|卫生间|洗手间|厕所|卧室|房间|客厅|厨房|阳台|走廊|大厅|学校|超市|商场|商店|药店|药房|公园|花园|广场|车站|餐厅|食堂|银行|家里|家)$/u;
const POSITION_SUFFIX_RE = /(?:左边|右边|前面|后面|上面|下面|里面|外面|旁边|中间|对面|楼上|楼下|床头|床尾|床边)$/u;
const TIME_SUFFIX_RE = /(?:今天|明天|昨天|后天|前天|现在|刚才|马上|一会儿|晚点|早上|上午|中午|下午|傍晚|晚上|今晚|明晚|夜晚|半夜|(?:早饭|午饭|晚饭|饭)[前后]|睡前|周末|星期[一二三四五六日天]|周[一二三四五六日天]|下周|上周|这个月|下个月|每天|点钟|分钟|小时)$/u;
const EMOTION_SUFFIX_RE = /(?:开心|高兴|快乐|生气|发火|害怕|恐惧|难过|伤心|委屈|紧张|着急|焦虑|孤单|寂寞|放心|安心|烦躁|郁闷|闷得慌|无聊|疲惫|太冷|太热|口渴|累|困|冷|热|饿|渴|饱)$/u;
const QUESTION_WORD_RE = /^(?:什么|啥|哪里|哪儿|哪个|哪些|谁|谁的|为什么|怎么|怎样|多少|几个|几点|什么时候|是不是|要不要|好不好|可不可以)[？?]?$/u;
const PRAGMATIC_WORD_RE = /^(?:是|好|好的|对|谢谢|谢谢你|请|你好|再见|等一下|稍等|再说一次|说慢一点|说不清)$/u;
const NEGATION_WORD_RE = /^(?:不|不要|不是|不对|不是这个|没有|没|别|停止|不想|不用|不需要|我不喜欢|我说不出话)$/u;
const PRONOUN_WORD_RE = /^(?:我|你|您|他|她|我们|你们|他们|自己|本人|我的|你的|您的)$/u;

function normalizeToken(value) {
  return String(value || '')
    .normalize('NFKC')
    .trim()
    .toLowerCase();
}

function inferSecondaryObjectBoard(text) {
  if (CLOTHES_SUFFIX_RE.test(text)) return categories.clothes[0];
  if (TECH_SUFFIX_RE.test(text) || /灯|空调|电视|风扇|手机/.test(text)) {
    return categories.technology[0];
  }
  if (HYGIENE_SUFFIX_RE.test(text) || /指甲|牙|脸|手|脚|头/.test(text)) {
    return categories.hygiene[0];
  }
  if (BOILED_WATER_NOUN_RE.test(text) || DRINK_SUFFIX_RE.test(text)) {
    return categories.drinks[0];
  }
  if (FOOD_SUFFIX_RE.test(text)) return categories.food[0];
  if (BODY_SUFFIX_RE.test(text) || /床头|背|腿|身/.test(text)) {
    return categories.body[0];
  }
  if (PLACE_SUFFIX_RE.test(text) || /门|窗/.test(text)) {
    return categories.places[0];
  }
  return '';
}

function buildClassificationResult(
  rawCandidateBoardIds,
  fitzgeraldSlot,
  confidence,
  options
) {
  const slot =
    PASTEL_FITZGERALD_SLOTS[fitzgeraldSlot] ||
    PASTEL_FITZGERALD_SLOTS.misc_neutral;
  const pastelHex =
    PASTEL_FITZGERALD_COLORS[slot] || PASTEL_FITZGERALD_COLORS.misc_neutral;

  const dedupedRaw = [];
  for (const id of [...rawCandidateBoardIds, GENERAL_PICTURE_BOARD_ID]) {
    if (id && !dedupedRaw.includes(id)) {
      dedupedRaw.push(id);
    }
  }

  const resolvedOptions = Array.isArray(options)
    ? options
    : Array.isArray(options?.destinationOptions)
    ? options.destinationOptions
    : null;

  if (!Array.isArray(resolvedOptions)) {
    const top = dedupedRaw.slice(0, 3);
    const primary = top[0] || GENERAL_PICTURE_BOARD_ID;
    return {
      destinationBoardId: primary,
      primaryBoardId: primary,
      secondaryBoardIds: top.slice(1),
      candidateBoardIds: top,
      fitzgeraldSlot: slot,
      pastelHex,
      confidence
    };
  }

  const availableIds = new Set(
    resolvedOptions.map(option => option && option.id).filter(Boolean)
  );
  const availableCandidates = dedupedRaw
    .filter(id => availableIds.has(id))
    .slice(0, 3);
  const primary = availableCandidates[0] || GENERAL_PICTURE_BOARD_ID;

  return {
    destinationBoardId: primary,
    primaryBoardId: primary,
    secondaryBoardIds: availableCandidates.slice(1),
    candidateBoardIds: availableCandidates,
    fitzgeraldSlot: slot,
    pastelHex,
    confidence
  };
}

export function getPictureDestinationOptions(boards, resolveName = () => '') {
  return (Array.isArray(boards) ? boards : [])
    .filter(board => board?.id)
    .map(board => ({
      id: board.id,
      label:
        board.name ||
        namesById.get(board.id) ||
        resolveName(board) ||
        board.id
    }));
}

export function suggestPictureClassification(input, options) {
  const meta =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input
      : { label: input };

  const text = normalizeToken(meta.label);
  const rawCategory = normalizeToken(meta.category);
  const keyPath = normalizeToken(meta.keyPath || meta.labelKey);
  const synonyms = Array.isArray(meta.synonyms)
    ? meta.synonyms.map(normalizeToken).filter(Boolean)
    : typeof meta.synonyms === 'string'
    ? meta.synonyms
        .split(/[,，、\s]+/)
        .map(normalizeToken)
        .filter(Boolean)
    : [];

  if (!text && !rawCategory && !keyPath) {
    return buildClassificationResult(
      [GENERAL_PICTURE_BOARD_ID],
      PASTEL_FITZGERALD_SLOTS.misc_neutral,
      'low',
      options
    );
  }

  // Step 2.1: Ambiguity, bed-number & vague reference guardrails
  if (text && (NUMBER_OR_BED_RE.test(text) || VAGUE_REFERENCE_RE.test(text))) {
    return buildClassificationResult(
      [GENERAL_PICTURE_BOARD_ID],
      PASTEL_FITZGERALD_SLOTS.misc_neutral,
      'low',
      options
    );
  }

  if (text && HYGIENE_WATER_RE.test(text)) {
    return buildClassificationResult(
      [categories.hygiene[0], GENERAL_PICTURE_BOARD_ID],
      PASTEL_FITZGERALD_SLOTS.noun_object,
      'high',
      options
    );
  }

  if (text && MEDICAL_WATER_RE.test(text)) {
    return buildClassificationResult(
      [categories.medical[0], GENERAL_PICTURE_BOARD_ID],
      PASTEL_FITZGERALD_SLOTS.noun_object,
      'high',
      options
    );
  }

  if (text && UTILITY_WATER_RE.test(text)) {
    return buildClassificationResult(
      [GENERAL_PICTURE_BOARD_ID],
      PASTEL_FITZGERALD_SLOTS.noun_object,
      'medium',
      options
    );
  }

  if (text && BOILED_WATER_NOUN_RE.test(text)) {
    return buildClassificationResult(
      [categories.drinks[0], GENERAL_PICTURE_BOARD_ID],
      PASTEL_FITZGERALD_SLOTS.noun_object,
      'high',
      options
    );
  }

  if (text && UTENSIL_CONTAINER_RE.test(text)) {
    const secondary = /杯|壶|吸管/u.test(text)
      ? categories.drinks[0]
      : categories.food[0];
    return buildClassificationResult(
      [categories.kitchen[0], secondary, GENERAL_PICTURE_BOARD_ID],
      PASTEL_FITZGERALD_SLOTS.noun_object,
      'high',
      options
    );
  }

  // Mild / no pain scale descriptors
  if (text && MILD_OR_NO_PAIN_RE.test(text)) {
    return buildClassificationResult(
      [categories.body[0], categories.medical[0]],
      PASTEL_FITZGERALD_SLOTS.descriptor_state,
      'high',
      options
    );
  }

  // Step 2.2: Medical orthogonal rules (medical folder + word-class color)
  if (text && MEDICAL_ITEM_RE.test(text) && !MEDICAL_ACTION_RE.test(text)) {
    return buildClassificationResult(
      [categories.medical[0], GENERAL_PICTURE_BOARD_ID],
      PASTEL_FITZGERALD_SLOTS.noun_object,
      'high',
      options
    );
  }

  if (text && MEDICAL_ACTION_RE.test(text)) {
    return buildClassificationResult(
      [categories.medical[0], categories.actions[0]],
      PASTEL_FITZGERALD_SLOTS.verb_action,
      'high',
      options
    );
  }

  if (text && ACUTE_SYMPTOM_RE.test(text)) {
    return buildClassificationResult(
      [categories.medical[0], categories.body[0]],
      PASTEL_FITZGERALD_SLOTS.urgent_negation,
      'high',
      options
    );
  }

  // Exact pronouns / questions / negations / pragmatic tokens
  if (text && PRONOUN_WORD_RE.test(text)) {
    return buildClassificationResult(
      ['pi-core-words-v1', categories.people[0]],
      PASTEL_FITZGERALD_SLOTS.pronoun_person,
      'high',
      options
    );
  }

  if (text && QUESTION_WORD_RE.test(text)) {
    return buildClassificationResult(
      [categories.questions[0], 'pi-core-words-v1'],
      PASTEL_FITZGERALD_SLOTS.question,
      'high',
      options
    );
  }

  if (text && NEGATION_WORD_RE.test(text)) {
    const repairFirst = /不对|不是这个|我说不出话/u.test(text);
    return buildClassificationResult(
      repairFirst
        ? [categories.repair[0], 'pi-core-words-v1']
        : ['pi-core-words-v1', categories.repair[0]],
      PASTEL_FITZGERALD_SLOTS.urgent_negation,
      'high',
      options
    );
  }

  if (text && PRAGMATIC_WORD_RE.test(text)) {
    return buildClassificationResult(
      [categories.repair[0], 'BJgYav2vp-'],
      PASTEL_FITZGERALD_SLOTS.social_pragmatic,
      'high',
      options
    );
  }

  // Tier 1a: Exact match in curated 19-category dictionary
  const exactByWordCat = text ? byWord.get(text) : null;
  if (exactByWordCat && categories[exactByWordCat]) {
    const inferredRole = inferPictogramRole({
      label: text,
      synonyms,
      keyPath
    });
    const slot =
      inferredRole !== PREDICTION_ROLES.unknown &&
      exactByWordCat !== 'people' &&
      exactByWordCat !== 'emotions'
        ? mapPredictionRoleToFitzgeraldSlot(inferredRole)
        : CATEGORY_DEFAULT_SLOT[exactByWordCat];
    return buildClassificationResult(
      [categories[exactByWordCat][0], GENERAL_PICTURE_BOARD_ID],
      slot,
      'high',
      options
    );
  }

  // Step 2.3: Daily care VO verb prefixes (2~6 chars, e.g. 盖被子 / 开空调 / 翻个身)
  const charLen = Array.from(text).length;
  if (charLen >= 2 && charLen <= 6 && CARE_VO_PREFIX_RE.test(text)) {
    const secondary = inferSecondaryObjectBoard(text);
    return buildClassificationResult(
      [categories.actions[0], secondary, GENERAL_PICTURE_BOARD_ID],
      PASTEL_FITZGERALD_SLOTS.verb_action,
      'high',
      options
    );
  }

  // Tier 1b: chineseLexicon lookup
  const entry = text ? findChineseCommunicationEntry(text) : null;
  const directCatKey =
    (entry?.zh && byWord.get(entry.zh)) ||
    (entry?.category && CATEGORY_ALIASES[entry.category]);

  if (directCatKey && categories[directCatKey]) {
    const inferredRole = inferPictogramRole({
      label: text,
      synonyms,
      keyPath
    });
    const slot =
      inferredRole !== PREDICTION_ROLES.unknown &&
      directCatKey !== 'people' &&
      directCatKey !== 'emotions'
        ? mapPredictionRoleToFitzgeraldSlot(inferredRole)
        : CATEGORY_DEFAULT_SLOT[directCatKey];
    return buildClassificationResult(
      [categories[directCatKey][0], GENERAL_PICTURE_BOARD_ID],
      slot,
      'high',
      options
    );
  }

  // Step 2.4: Head-noun suffixes
  if (text) {
    if (PEOPLE_SUFFIX_RE.test(text)) {
      return buildClassificationResult(
        [categories.people[0], GENERAL_PICTURE_BOARD_ID],
        PASTEL_FITZGERALD_SLOTS.pronoun_person,
        'high',
        options
      );
    }
    if (HYGIENE_SUFFIX_RE.test(text)) {
      return buildClassificationResult(
        [categories.hygiene[0], GENERAL_PICTURE_BOARD_ID],
        PASTEL_FITZGERALD_SLOTS.noun_object,
        'high',
        options
      );
    }
    if (CLOTHES_SUFFIX_RE.test(text)) {
      return buildClassificationResult(
        [categories.clothes[0], GENERAL_PICTURE_BOARD_ID],
        PASTEL_FITZGERALD_SLOTS.noun_object,
        'high',
        options
      );
    }
    if (BODY_SUFFIX_RE.test(text)) {
      return buildClassificationResult(
        [categories.body[0], categories.medical[0]],
        PASTEL_FITZGERALD_SLOTS.noun_object,
        'high',
        options
      );
    }
    if (TRANSPORT_SUFFIX_RE.test(text)) {
      return buildClassificationResult(
        [categories.transport[0], GENERAL_PICTURE_BOARD_ID],
        PASTEL_FITZGERALD_SLOTS.noun_object,
        'high',
        options
      );
    }
    if (TECH_SUFFIX_RE.test(text)) {
      return buildClassificationResult(
        [categories.technology[0], GENERAL_PICTURE_BOARD_ID],
        PASTEL_FITZGERALD_SLOTS.noun_object,
        'high',
        options
      );
    }
    if (FOOD_SUFFIX_RE.test(text)) {
      return buildClassificationResult(
        [categories.food[0], GENERAL_PICTURE_BOARD_ID],
        PASTEL_FITZGERALD_SLOTS.noun_object,
        'high',
        options
      );
    }
    if (DRINK_SUFFIX_RE.test(text)) {
      return buildClassificationResult(
        [categories.drinks[0], GENERAL_PICTURE_BOARD_ID],
        PASTEL_FITZGERALD_SLOTS.noun_object,
        'high',
        options
      );
    }
    if (PLACE_SUFFIX_RE.test(text)) {
      return buildClassificationResult(
        [categories.places[0], GENERAL_PICTURE_BOARD_ID],
        PASTEL_FITZGERALD_SLOTS.noun_object,
        'high',
        options
      );
    }
    if (POSITION_SUFFIX_RE.test(text)) {
      return buildClassificationResult(
        [categories.position[0], GENERAL_PICTURE_BOARD_ID],
        PASTEL_FITZGERALD_SLOTS.descriptor_state,
        'high',
        options
      );
    }
    if (TIME_SUFFIX_RE.test(text)) {
      return buildClassificationResult(
        [categories.time[0], GENERAL_PICTURE_BOARD_ID],
        PASTEL_FITZGERALD_SLOTS.descriptor_state,
        'high',
        options
      );
    }
    if (EMOTION_SUFFIX_RE.test(text)) {
      return buildClassificationResult(
        [categories.emotions[0], categories.describe[0]],
        PASTEL_FITZGERALD_SLOTS.descriptor_state,
        'high',
        options
      );
    }
  }

  // Tier 3: predictionSlots role / explicit category / synonyms fallback
  const mappedCategory = rawCategory && CATEGORY_ALIASES[rawCategory];
  if (mappedCategory && categories[mappedCategory]) {
    return buildClassificationResult(
      [categories[mappedCategory][0], GENERAL_PICTURE_BOARD_ID],
      CATEGORY_DEFAULT_SLOT[mappedCategory],
      'medium',
      options
    );
  }

  const role = inferPictogramRole({
    label: text,
    communication: { synonyms, category: rawCategory },
    keyPath
  });
  if (role !== PREDICTION_ROLES.unknown) {
    const slot = mapPredictionRoleToFitzgeraldSlot(role);
    const roleBoardMap = {
      [PREDICTION_ROLES.object_drink]: categories.drinks[0],
      [PREDICTION_ROLES.verb_drink]: categories.actions[0],
      [PREDICTION_ROLES.object_food]: categories.food[0],
      [PREDICTION_ROLES.verb_eat]: categories.actions[0],
      [PREDICTION_ROLES.object_med]: categories.medical[0],
      [PREDICTION_ROLES.symptom]: categories.medical[0],
      [PREDICTION_ROLES.body_part]: categories.body[0],
      [PREDICTION_ROLES.verb_care]: categories.actions[0],
      [PREDICTION_ROLES.modal]: 'pi-core-words-v1',
      [PREDICTION_ROLES.subject]: 'pi-core-words-v1',
      [PREDICTION_ROLES.negation]: 'pi-core-words-v1',
      [PREDICTION_ROLES.question]: categories.questions[0],
      [PREDICTION_ROLES.modifier]: categories.describe[0],
      [PREDICTION_ROLES.pragmatic]: categories.repair[0]
    };
    return buildClassificationResult(
      [roleBoardMap[role] || GENERAL_PICTURE_BOARD_ID, GENERAL_PICTURE_BOARD_ID],
      slot,
      'medium',
      options
    );
  }

  for (const syn of synonyms) {
    const synCat = byWord.get(syn);
    if (synCat && categories[synCat]) {
      return buildClassificationResult(
        [categories[synCat][0], GENERAL_PICTURE_BOARD_ID],
        CATEGORY_DEFAULT_SLOT[synCat],
        'medium',
        options
      );
    }
  }

  // Tier 4: Low-confidence safe fallback to 通用补图 + warm neutral #F4F5F2
  return buildClassificationResult(
    [GENERAL_PICTURE_BOARD_ID],
    PASTEL_FITZGERALD_SLOTS.misc_neutral,
    'low',
    options
  );
}

export function resolvePictureDestination(word, options, selection) {
  // Keep the caller's explicit choice, including an explicit general folder.
  if (selection && options.some(option => option.id === selection)) {
    return selection;
  }
  return suggestPictureClassification(word, options).primaryBoardId;
}

export function resolveStoredPictureDestination(record, options) {
  const saved = record.destinationBoardId;
  if (!saved) return resolvePictureDestination(record.normalizedToken, options);
  return options.some(option => option.id === saved)
    ? saved
    : GENERAL_PICTURE_BOARD_ID;
}

export function resolvePictureInsertionTarget(
  candidateTile,
  boards,
  { destinationBoardId = '', syncMeta = {} } = {}
) {
  const liveBoards = Array.isArray(boards) ? boards : [];
  const options = getPictureDestinationOptions(
    liveBoards.filter(board => board && !syncMeta[board.id]?.isDeleted)
  );
  const label = candidateTile?.label || candidateTile?.vocalization || '';
  const classification = suggestPictureClassification(label, options);
  const resolvedBoardId = resolvePictureDestination(
    label,
    options,
    destinationBoardId
  );

  if (isManualMultiEntityTile(candidateTile)) {
    return {
      reused: false,
      boardId: resolvedBoardId,
      existingTile: null
    };
  }

  const targetBoard =
    liveBoards.find(board => board && board.id === resolvedBoardId) || {
      id: resolvedBoardId,
      tiles: []
    };
  const semanticBoardIds = classification.candidateBoardIds.filter(
    id => id && id !== GENERAL_PICTURE_BOARD_ID
  );
  const duplicate = findDuplicateTileInBoards(
    candidateTile,
    targetBoard,
    liveBoards,
    {
      syncMeta,
      semanticBoardIds,
      checkSemanticBoards: true
    }
  );
  if (duplicate) {
    return {
      reused: true,
      boardId: duplicate.boardId,
      existingTile: duplicate.tile,
      reason: duplicate.reason
    };
  }

  return {
    reused: false,
    boardId: resolvedBoardId,
    existingTile: null
  };
}
