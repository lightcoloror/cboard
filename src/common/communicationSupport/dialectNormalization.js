export const DIALECT_NORMALIZATION_CONTRACT_VERSION = 1;
export const MAX_DIALECT_NORMALIZATION_TEXT_LENGTH = 120;
export const MAX_DIALECT_NORMALIZATION_VOCABULARY = 200;
export const COMMUNICATION_DIALECTS = Object.freeze({
  cantonese: Object.freeze({
    id: 'cantonese',
    label: '粤语',
    browserLanguage: 'yue-HK'
  })
});

// 1) Must run BEFORE Traditional->Simplified so unambiguous Cantonese
// traditional characters (e.g. 係 -> 是, 著衫 -> 穿衣服) are not collapsed
// into ambiguous Mandarin characters (系/着).
const CANTONESE_PRE_SIMPLIFY_REPLACEMENTS = Object.freeze([
  ['沖涼同瞓覺', '洗澡和睡觉'],
  ['食藥同飲水', '吃药和喝水'],
  ['係唔係', '是不是'],
  ['唔好意思', '不好意思'],
  ['唔該晒', '谢谢'],
  ['唔該你', '请你'],
  ['唔舒服', '不舒服'],
  ['唔明白', '不明白'],
  ['唔知道', '不知道'],
  ['唔記得', '不记得'],
  ['對唔住', '对不起'],
  ['搵唔到', '找不到'],
  ['瞓唔著', '睡不着'],
  ['冇辦法', '没有办法'],
  ['冇問題', '没问题'],
  ['幫幫手', '帮帮我'],
  ['一陣間', '一会儿'],
  ['等一陣', '等一下'],
  ['講多次', '再说一次'],
  ['去洗手間', '上厕所'],
  ['去廁所', '上厕所'],
  ['返屋企', '回家'],
  ['屋企人', '家人'],
  ['喺邊度', '在哪里'],
  ['喺呢度', '在这里'],
  ['喺嗰度', '在那里'],
  ['喺屋企', '在家'],
  ['細聲啲', '小声点'],
  ['大聲啲', '大声点'],
  ['睇醫生', '看医生'],
  ['睇電視', '看电视'],
  ['睇書', '看书'],
  ['唔係', '不是'],
  ['唔該', '请'],
  ['唔知', '不知道'],
  ['唔得', '不行'],
  ['唔使', '不用'],
  ['唔駛', '不用'],
  ['唔想', '不想'],
  ['唔要', '不要'],
  ['冇事', '没事'],
  ['冇錢', '没钱'],
  ['喺度', '在这里'],
  ['我哋', '我们'],
  ['你哋', '你们'],
  ['佢哋', '他们'],
  ['佢話', '佢说'],
  ['我話', '我说'],
  ['你話', '你说'],
  ['呢個', '这个'],
  ['呢度', '这里'],
  ['嗰個', '那个'],
  ['嗰度', '那里'],
  ['邊度', '哪里'],
  ['邊個', '谁'],
  ['幾時', '什么时候'],
  ['點解', '为什么'],
  ['點樣', '怎么'],
  ['乜嘢', '什么'],
  ['陣間', '一会儿'],
  ['等陣', '等一下'],
  ['聽日', '明天'],
  ['尋日', '昨天'],
  ['琴日', '昨天'],
  ['朝早', '早上'],
  ['晏晝', '下午'],
  ['今朝', '今天早上'],
  ['沖涼', '洗澡'],
  ['瞓覺', '睡觉'],
  ['眼瞓', '困'],
  ['肚餓', '饿'],
  ['頸渴', '口渴'],
  ['想嘔', '恶心'],
  ['好攰', '很累'],
  ['好凍', '很冷'],
  ['凍水', '冷水'],
  ['好熱', '很热'],
  ['食飯', '吃饭'],
  ['食藥', '吃药'],
  ['食嘢', '吃东西'],
  ['食蘋果', '吃苹果'],
  ['食香蕉', '吃香蕉'],
  ['食麵包', '吃面包'],
  ['食雞蛋', '吃鸡蛋'],
  ['食麵', '吃面'],
  ['飲熱水', '喝热水'],
  ['飲凍水', '喝冷水'],
  ['飲冷水', '喝冷水'],
  ['飲果汁', '喝果汁'],
  ['飲咖啡', '喝咖啡'],
  ['飲水', '喝水'],
  ['飲茶', '喝茶'],
  ['飲奶', '喝牛奶'],
  ['飲湯', '喝汤'],
  ['飲嘢', '喝东西'],
  ['攞嘢', '拿东西'],
  ['買嘢', '买东西'],
  ['搵嘢', '找东西'],
  ['幫手', '帮忙'],
  ['著衫', '穿衣服'],
  ['換衫', '换衣服'],
  ['除衫', '脱衣服'],
  ['熄燈', '关灯'],
  ['細聲', '小声'],
  ['餅乾', '饼干'],
  ['乾淨', '干净'],
  ['乾燥', '干燥'],
  ['同埋', '和']
]);

// 2) High-confidence Traditional -> Simplified single-character map covering
// the AAC board & lexicon vocabulary plus daily care speech. All keys are
// strictly Traditional-only forms to avoid altering Simplified Mandarin.
const TRADITIONAL_TO_SIMPLIFIED_PAIRS =
  '萬万與与醜丑丟丢個个為为麼么樂乐喬乔習习書书買买雲云亞亚親亲們们衛卫優优儲储傳传傷伤體体傭佣價价儀仪兒儿兩两蘭兰關关興兴內内寫写凍冻涼凉減减幾几劃划創创劉刘劑剂辦办動动勞劳勸劝區区醫医協协單单卻却壓压廁厕厭厌厲厉參参雙双發发髮发變变敘叙葉叶號号嚇吓嗎吗聽听啟启吳吴啞哑員员喚唤鳴鸣響响嚴严囉啰蘇苏園园圍围國国圖图圓圆團团場场壞坏堅坚墊垫塊块壘垒聲声處处備备複复夠够夢梦夾夹奪夺奮奋獎奖奧奥媽妈婦妇娛娱學学寶宝實实審审寬宽寵宠尋寻對对導导專专層层屬属歲岁島岛嶺岭帳帐帶带幫帮廣广慶庆廳厅庫库應应龐庞廢废張张強强彈弹歸归錄录徑径從从復复憶忆憂忧悶闷惡恶惱恼慘惨慣惯慮虑憊惫憑凭懇恳懷怀懸悬懶懒戲戏戰战戶户撲扑擴扩掃扫揚扬換换損损搖摇搶抢擺摆擾扰攝摄攤摊攬揽攔拦攜携擇择擋挡擠挤擰拧擬拟撥拨擔担據据舉举擁拥擊击敵敌數数斷断時时晉晋晝昼暈晕暫暂曉晓曆历暢畅會会術术機机殺杀雜杂權权條条來来楊杨傑杰極极構构槍枪楓枫櫃柜檸柠標标欄栏樹树樣样橋桥檢检檯台臺台櫻樱歡欢殘残殼壳毀毁氣气氫氢氧氧漢汉湯汤沒没沖冲況况決决淨净準准湊凑溫温測测渾浑滅灭滿满漁渔漲涨漸渐漿浆潑泼潔洁潛潜潤润澀涩濕湿濟济濤涛濫滥濱滨濃浓濁浊燈灯靈灵爐炉點点煉炼爛烂燒烧熱热煙烟煩烦燙烫營营牆墙牽牵獨独獄狱獅狮獸兽獻献環环現现瑪玛瑣琐瑤瑶產产畝亩畢毕畫画異异當当療疗癢痒瘋疯癱瘫瘡疮盡尽監监盤盘盧卢眾众睜睁瞞瞒碼码磚砖確确礙碍礦矿禮礼禱祷離离種种稱称積积穩稳窮穷竊窃競竞筆笔筍笋節节範范築筑篤笃篩筛籠笼籤签簡简類类糧粮糞粪細细織织終终組组經经結结給给統统絲丝綁绑絨绒絕绝絞绞絡络繪绘維维綿绵緊紧綠绿綴缀網网綱纲緒绪線线練练編编緩缓緬缅縮缩縱纵總总績绩繃绷縫缝縷缕繞绕繳缴繼继續续纖纤纜缆羅罗罰罚罵骂罷罢義义翹翘聯联聰聪職职聾聋肅肃脅胁脈脉脫脱脹胀腎肾腫肿腳脚腸肠腦脑膚肤膠胶膩腻膽胆膿脓臉脸臍脐臘腊臟脏臥卧臨临舊旧艙舱艦舰艱艰藝艺藥药蘋苹蘆芦蒼苍蔥葱蓋盖藍蓝蓮莲蘿萝虧亏蟲虫蝦虾蟻蚁螞蚂蠔蚝蠟蜡蠅蝇補补裝装褲裤襪袜襯衬襲袭覆覆見见規规視视覺觉覽览觀观觸触計计訂订認认討讨讓让訓训議议記记講讲許许論论設设訪访證证評评識识訴诉診诊詞词詢询試试詩诗話话該该詳详語语誤误說说誰谁課课調调談谈請请諾诺讀读謝谢護护譽誉譯译豐丰豬猪貓猫貝贝貞贞負负財财貢贡貧贫貨货販贩貪贪貫贯責责貯贮貴贵貸贷費费貼贴貿贸賀贺資资賈贾賊贼賓宾賜赐賞赏賠赔賴赖賺赚賽赛贊赞贈赠贏赢趕赶趙赵趨趋跡迹躍跃軀躯車车軌轨軍军軒轩軟软較较輔辅輕轻輛辆輝辉輩辈輪轮輯辑輸输轉转轟轰辭辞農农邊边達达違违遠远適适遲迟遷迁選选遺遗還还邁迈這这進进連连運运過过遞递鄧邓鄭郑鄰邻郵邮鄉乡醬酱釀酿釋释裡里裏里針针釘钉釣钓鐘钟鋼钢欽钦錢钱鈴铃鉛铅銀银鋪铺銷销鎖锁鍋锅鋒锋錯错錫锡錦锦鍵键鍾钟鎮镇鏡镜鐵铁鑰钥鑲镶鑽钻長长門门閃闪閉闭問问閒闲間间閘闸鬧闹聞闻閣阁閱阅閹阉閻阎闊阔隊队階阶陽阳陰阴陳陈陸陆際际隨随險险隱隐隻只雖虽雞鸡難难電电霧雾靜静頁页頂顶項项順顺須须預预頑顽頓顿領领頭头頻频顆颗題题額额顏颜願愿顧顾顯显風风飄飘飛飞飯饭飲饮飾饰飽饱飼饲餅饼養养餓饿館馆餛馄餡馅餾馏馬马駁驳駐驻駝驼駕驾駛驶驗验騎骑騙骗騷骚驅驱驕骄驚惊驛驿驟骤鬆松鬱郁魚鱼魯鲁鮮鲜鯉鲤鯨鲸鳥鸟鴨鸭鵝鹅鶴鹤鷹鹰鹹咸麵面黃黄黨党齊齐齋斋齒齿齡龄龍龙龜龟愛爱別别剛刚後后無无週周爺爷盃杯灑洒開开東东紅红報报鹽盐錶表髒脏億亿曬晒傘伞樓楼師师孫孙瀉泻嘔呕廠厂賣卖頸颈嚨咙訊讯亂乱紙纸';

const TRADITIONAL_TO_SIMPLIFIED_MAP = Object.freeze(
  (() => {
    const map = Object.create(null);
    for (let i = 0; i + 1 < TRADITIONAL_TO_SIMPLIFIED_PAIRS.length; i += 2) {
      map[TRADITIONAL_TO_SIMPLIFIED_PAIRS[i]] =
        TRADITIONAL_TO_SIMPLIFIED_PAIRS[i + 1];
    }
    return map;
  })()
);

// 3) Simplified Cantonese phrase and unambiguous lexical replacements
// (longest match first; preserves negations and never rewrites Mandarin idioms).
const CANTONESE_LOCAL_REPLACEMENTS = Object.freeze([
  ['关係', '关系'],
  ['联繫', '联系'],
  ['介紹', '介绍'],
  ['冲凉同瞓觉', '洗澡和睡觉'],
  ['冲凉同睡觉', '洗澡和睡觉'],
  ['食药同饮水', '吃药和喝水'],
  ['唔好意思', '不好意思'],
  ['唔该晒', '谢谢'],
  ['唔该你', '请你'],
  ['唔舒服', '不舒服'],
  ['唔明白', '不明白'],
  ['唔知道', '不知道'],
  ['唔记得', '不记得'],
  ['对唔住', '对不起'],
  ['搵唔到', '找不到'],
  ['瞓唔着', '睡不着'],
  ['冇办法', '没有办法'],
  ['冇问题', '没问题'],
  ['帮帮手', '帮帮我'],
  ['系唔系', '是不是'],
  ['一阵间', '一会儿'],
  ['等一阵', '等一下'],
  ['讲多次', '再说一次'],
  ['去洗手间', '上厕所'],
  ['去厕所', '上厕所'],
  ['返屋企', '回家'],
  ['屋企人', '家人'],
  ['喺边度', '在哪里'],
  ['喺呢度', '在这里'],
  ['喺嗰度', '在那里'],
  ['喺屋企', '在家'],
  ['细声啲', '小声点'],
  ['大声啲', '大声点'],
  ['快啲', '快一点'],
  ['慢啲', '慢一点'],
  ['多啲', '多一点'],
  ['少啲', '少一点'],
  ['睇医生', '看医生'],
  ['睇电视', '看电视'],
  ['睇书', '看书'],
  ['唔系', '不是'],
  ['唔该', '请'],
  ['唔知', '不知道'],
  ['唔得', '不行'],
  ['唔使', '不用'],
  ['唔驶', '不用'],
  ['唔想', '不想'],
  ['唔要', '不要'],
  ['冇事', '没事'],
  ['冇钱', '没钱'],
  ['喺度', '在这里'],
  ['我哋', '我们'],
  ['你哋', '你们'],
  ['佢哋', '他们'],
  ['佢话', '佢说'],
  ['我话', '我说'],
  ['你话', '你说'],
  ['呢个', '这个'],
  ['呢度', '这里'],
  ['嗰个', '那个'],
  ['嗰度', '那里'],
  ['边度', '哪里'],
  ['边个', '谁'],
  ['几时', '什么时候'],
  ['点解', '为什么'],
  ['点样', '怎么'],
  ['乜嘢', '什么'],
  ['阵间', '一会儿'],
  ['等阵', '等一下'],
  ['依家', '现在'],
  ['而家', '现在'],
  ['听日', '明天'],
  ['寻日', '昨天'],
  ['琴日', '昨天'],
  ['朝早', '早上'],
  ['晏昼', '下午'],
  ['今朝', '今天早上'],
  ['屋企', '家'],
  ['冲凉', '洗澡'],
  ['洗面', '洗脸'],
  ['瞓觉', '睡觉'],
  ['眼瞓', '困'],
  ['起身', '起床'],
  ['肚饿', '饿'],
  ['肚痛', '肚子疼'],
  ['头痛', '头疼'],
  ['颈渴', '口渴'],
  ['想呕', '恶心'],
  ['好攰', '很累'],
  ['好冻', '很冷'],
  ['冻水', '冷水'],
  ['好热', '很热'],
  ['食饭', '吃饭'],
  ['食药', '吃药'],
  ['食嘢', '吃东西'],
  ['食苹果', '吃苹果'],
  ['食香蕉', '吃香蕉'],
  ['食面包', '吃面包'],
  ['食鸡蛋', '吃鸡蛋'],
  ['食面', '吃面'],
  ['饮热水', '喝热水'],
  ['饮冻水', '喝冷水'],
  ['饮冷水', '喝冷水'],
  ['饮果汁', '喝果汁'],
  ['饮咖啡', '喝咖啡'],
  ['饮水', '喝水'],
  ['饮茶', '喝茶'],
  ['饮奶', '喝牛奶'],
  ['饮汤', '喝汤'],
  ['饮嘢', '喝东西'],
  ['攞嘢', '拿东西'],
  ['买嘢', '买东西'],
  ['搵嘢', '找东西'],
  ['帮手', '帮忙'],
  ['着衫', '穿衣服'],
  ['换衫', '换衣服'],
  ['除衫', '脱衣服'],
  ['熄灯', '关灯'],
  ['细声', '小声'],
  ['多谢', '谢谢'],
  ['同埋', '和'],
  ['洗澡同睡觉', '洗澡和睡觉'],
  ['吃药同喝水', '吃药和喝水'],
  ['冇', '没有'],
  ['喺', '在'],
  ['攞', '拿'],
  ['拎', '拿'],
  ['睇', '看'],
  ['搵', '找'],
  ['攰', '累'],
  ['瞓', '睡']
]);

function applyReplacementTable(text, table) {
  let result = text;
  for (let i = 0; i < table.length; i += 1) {
    const pair = table[i];
    if (result.indexOf(pair[0]) >= 0) {
      result = result.split(pair[0]).join(pair[1]);
    }
  }
  return result;
}

export function simplifyTraditionalChineseText(value) {
  const text = String(value || '');
  if (!text) return '';
  let changed = false;
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    const mapped = TRADITIONAL_TO_SIMPLIFIED_MAP[ch];
    if (mapped) {
      out += mapped;
      changed = true;
    } else {
      out += ch;
    }
  }
  return changed ? out : text;
}

export function normalizeCommunicationDialect(value) {
  const dialect = String(value || '').trim();
  return Object.prototype.hasOwnProperty.call(COMMUNICATION_DIALECTS, dialect)
    ? dialect
    : null;
}

export function normalizeDialectText(value) {
  return String(value || '')
    .split('\u0000')
    .join('')
    .split(/\r?\n/)
    .map(line => line.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join(' ')
    .slice(0, MAX_DIALECT_NORMALIZATION_TEXT_LENGTH);
}

function normalizeVocabulary(values) {
  const seen = new Set();
  return (Array.isArray(values) ? values : [])
    .map(value =>
      String(value || '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 24)
    )
    .filter(value => {
      if (!value || seen.has(value)) return false;
      seen.add(value);
      return true;
    })
    .slice(0, MAX_DIALECT_NORMALIZATION_VOCABULARY);
}

function normalizeCantoneseChunk(text) {
  const colloquial = applyReplacementTable(text, CANTONESE_PRE_SIMPLIFY_REPLACEMENTS);
  const simplified = simplifyTraditionalChineseText(colloquial);
  // Recognize an exact construction before applying the general word table.
  // In particular, homophones are never a context-free character substitution.
  const contextual = simplified
    .replace(/(^|[。！？!?；;])(\s*)唔(?=(?:\.{3,}|…+)\s*(?:其实|不如))/gu, '$1$2')
    .replace(/(关[系係](?:(?:咁|都|真係|真的|很|这么|那么)){0,2})唔好/gu, '$1不好')
    .replace(
      /唔好(?=(?:先|再)?(?:吃药|食药|吃饭|食饭|喝水|饮水|去厕所|上厕所|走(?=$|[\s\p{P}啦喇吖呀啊呢])|咁咧气))/gu,
      '不要'
    )
    .replace(/(手机)(?:係|系|是)行定水(?=$|[\s\p{P}啦喇吖呀啊呢])/gu, '$1行货还是水货')
    .replace(/(行版有水版[，,]\s*)水(?=就平)/gu, '$1水货')
    .replace(/行返(?=原本(?:嗰|果|那)条路)/gu, '步行返回')
    .replace(/原本(?:嗰|果)条路/gu, '原本那条路')
    .replace(/答得咁行(?=嘅|[\s\p{P}]|$)/gu, '答得这么敷衍')
    .replace(/冻唔冻/gu, '冷不冷')
    .replace(/下个礼拜/gu, '下周')
    .replace(/都重有/gu, '都还有')
    .replace(/试下(?=$|[\s\p{P}啦喇吖呀啊呢])/gu, '试一下')
    .replace(/好正常/gu, '很正常')
    .replace(/[俾畀]蚊(?:子)?咬/gu, '被蚊子咬')
    .replace(
      /(?:唔|不)[俾畀]([我你佢他她]?)(食饭|吃饭|食药|吃药|饮水|喝水|去厕所|上厕所|用手机)(?=$|[\s\p{P}啦喇吖呀啊呢咗先])/gu,
      '不让$1$2'
    )
    .replace(/[俾畀比]((?:[一两三半]?杯[冷热冻温]?[水茶][我你佢他她]|[我你佢他她][一两三半]?杯[冷热冻温]?[水茶])(?=$|[\s\p{P}啦喇吖呀啊呢咗先]))/gu, '给$1')
    .replace(/冇嘢食(?=$|[\s\p{P}啦喇吖呀啊呢咩咗])/gu, '没有东西吃')
    .replace(/冇嘢饮(?=$|[\s\p{P}啦喇吖呀啊呢咩咗])/gu, '没有东西喝')
    .replace(/(^|[我你佢他她\s\p{P}])[係系]屋企(?=$|[\s\p{P}啦喇吖呀啊呢])/gu, '$1在家')
    .replace(/(^|[\s\p{P}我你佢他她就都净真先]|原来)係(?=$|[\s\p{P}\p{Script=Han}])/gu, '$1是');

  const withWrittenAliases = contextual
    // A word ending keeps 集训觉得 and 培训觉察 apart.
    .replace(/训觉(?=$|[\s\p{P}同啦喇嘞啊呀呢咯啰吧了先前后中时嘅])/gu, '睡觉')
    .replace(/翻屋企/gu, '回家')
    .replace(/宜家(?=想|要|需要|唔想|可以|冇|饮|食)/gu, '现在')
    .replace(/攞野(?=$|[\s\p{P}啦喇吖呀啊呢先])/gu, '拿东西')
    .replace(/饮野(?=$|[\s\p{P}啦喇吖呀啊呢先])/gu, '喝东西')
    .replace(/(?:唔要|不要)果个(?=$|[\s\p{P}啦喇吖呀啊呢])/gu, '不要那个')
    .replace(/饮([多少])(?:[dD]|啲)水/gu, '喝$1一点水');
  return applyReplacementTable(
    withWrittenAliases,
    CANTONESE_LOCAL_REPLACEMENTS
  ).replace(/唔(?!好|\.{3}|…)/gu, '不');
}

export function buildLocalDialectNormalization(
  text,
  dialect = 'cantonese',
  { protectedTerms = [], preserveSource = false } = {}
) {
  const sourceText = preserveSource
    ? String(text || '').trim()
    : normalizeDialectText(text);
  const normalizedDialect = normalizeCommunicationDialect(dialect);
  if (!sourceText || !normalizedDialect) return null;

  let normalizedText = sourceText;
  if (normalizedDialect === 'cantonese') {
    const terms = protectedTerms.filter(Boolean).sort((a, b) => b.length - a.length);
    let start = 0;
    normalizedText = '';
    for (let index = 0; index < sourceText.length; index += 1) {
      const term = terms.find(name => sourceText.startsWith(name, index));
      if (!term) continue;
      normalizedText += normalizeCantoneseChunk(sourceText.slice(start, index)) + term;
      start = index + term.length;
      index = start - 1;
    }
    normalizedText += normalizeCantoneseChunk(sourceText.slice(start));
  }

  return {
    sourceText,
    normalizedText,
    dialect: normalizedDialect,
    provider: 'local-dialect-lexicon',
    sourceStored: false,
    changed: normalizedText !== sourceText
  };
}

export function hasLocalDialectNormalization(text, dialect = 'cantonese') {
  const result = buildLocalDialectNormalization(text, dialect);
  return Boolean(result && result.changed);
}

export function buildDialectNormalizationRequest({
  text,
  dialect = 'cantonese',
  pictogramVocabulary
} = {}) {
  return {
    contractVersion: DIALECT_NORMALIZATION_CONTRACT_VERSION,
    text: normalizeDialectText(text),
    dialect: normalizeCommunicationDialect(dialect),
    pictogramVocabulary: normalizeVocabulary(pictogramVocabulary)
  };
}

export function normalizeDialectNormalizationResponse(value, expected = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const sourceText = normalizeDialectText(value.sourceText);
  const normalizedText = normalizeDialectText(value.normalizedText);
  const dialect = normalizeCommunicationDialect(value.dialect);
  const expectedSourceText = normalizeDialectText(expected.sourceText);
  const expectedDialect = normalizeCommunicationDialect(expected.dialect);

  if (
    !sourceText ||
    !normalizedText ||
    !dialect ||
    value.sourceStored !== false ||
    (expectedSourceText && sourceText !== expectedSourceText) ||
    (expectedDialect && dialect !== expectedDialect)
  ) {
    return null;
  }

  return {
    sourceText,
    normalizedText,
    dialect,
    provider: String(value.provider || 'cboard-api-ai'),
    sourceStored: false,
    changed: normalizedText !== sourceText
  };
}
