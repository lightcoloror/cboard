import {
  findProtectedDialectSpans,
  recallLayeredDialectCandidates
} from './layeredDialectLexicon';

export const DIALECT_NORMALIZATION_CONTRACT_VERSION = 1;
export const MAX_DIALECT_NORMALIZATION_TEXT_LENGTH = 80;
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
export const CANTONESE_PRE_SIMPLIFY_REPLACEMENTS = Object.freeze([
  ['沖涼同埋瞓覺', '洗澡和睡觉'],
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
  ['唔開心', '不开心'],
  ['唔可以', '不可以'],
  ['唔應該', '不应该'],
  ['唔啱', '不对'],
  ['唔夠', '不够'],
  ['唔會', '不会'],
  ['唔聽', '不听'],
  ['唔睇', '不看'],
  ['唔講', '不说'],
  ['唔開', '不开'],
  ['唔關', '不关'],
  ['唔瞓', '不睡'],
  ['唔嚟', '不来'],
  ['唔驚', '不怕'],
  ['對唔住', '对不起'],
  ['搵唔到', '找不到'],
  ['瞓唔著', '睡不着'],
  ['睇唔到', '看不到'],
  ['聽唔到', '听不到'],
  ['飲唔落', '喝不下'],
  ['企唔穩', '站不稳'],
  ['唞唔到氣', '喘不过气'],
  ['講唔出', '说不出'],
  ['開唔到', '打不开'],
  ['關唔到', '关不上'],
  ['冇辦法', '没有办法'],
  ['冇問題', '没问题'],
  ['冇時間', '没时间'],
  ['冇胃口', '没胃口'],
  ['冇精神', '没精神'],
  ['冇錯', '没错'],
  ['冇飯', '没饭'],
  ['冇藥', '没药'],
  ['冇睇', '没看'],
  ['冇飲', '没喝'],
  ['冇瞓', '没睡'],
  ['咪動', '别动'],
  ['咪停藥', '别停药'],
  ['咪停', '别停'],
  ['未食藥', '未吃药'],
  ['未食飯', '未吃饭'],
  ['未食', '未吃'],
  ['咪驚', '别怕'],
  ['咪話', '别说'],
  ['咪睇', '别看'],
  ['咪飲', '别喝'],
  ['咪攞', '别拿'],
  ['咪開', '别开'],
  ['咪關', '别关'],
  ['咪脫', '别脱'],
  ['咪著', '别穿'],
  ['咪換', '别换'],
  ['咪瞓', '别睡'],
  ['幫幫手', '帮帮我'],
  ['一陣間', '一会儿'],
  ['等一陣', '等一下'],
  ['講多次', '再说一次'],
  ['去洗手間', '上厕所'],
  ['去廁所', '上厕所'],
  ['返屋企', '回家'],
  ['返學', '上学'],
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
  ['睇手機', '看手机'],
  ['唔係', '不是'],
  ['唔該', '请'],
  ['唔知', '不知道'],
  ['唔得', '不行'],
  ['唔使', '不用'],
  ['唔駛', '不用'],
  ['唔好', '不要'],
  ['唔想', '不想'],
  ['唔要', '不要'],
  ['冇事', '没事'],
  ['冇嘢', '没事'],
  ['冇錢', '没钱'],
  ['喺度', '在这里'],
  ['我哋', '我们'],
  ['你哋', '你们'],
  ['佢哋', '他们'],
  ['佢話', '他说'],
  ['我話', '我说'],
  ['你話', '你说'],
  ['呢啲', '这些'],
  ['嗰啲', '那些'],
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
  ['咩嘢', '什么'],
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
  ['口乾', '口干'],
  ['頭暈', '头晕'],
  ['發燒', '发烧'],
  ['發冷', '发冷'],
  ['肚瀉', '拉肚子'],
  ['好攰', '很累'],
  ['好凍', '很冷'],
  ['好腫', '很肿'],
  ['凍水', '冷水'],
  ['好熱', '很热'],
  ['麻痺', '麻痹'],
  ['抖氣', '呼吸'],
  ['氣促', '气促'],
  ['凍傷', '冻伤'],
  ['燙傷', '烫伤'],
  ['跌親', '摔倒'],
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
  ['飲溫水', '喝温水'],
  ['飲暖水', '喝温水'],
  ['飲果汁', '喝果汁'],
  ['飲咖啡', '喝咖啡'],
  ['飲茶', '喝茶'],
  ['飲奶', '喝牛奶'],
  ['飲湯', '喝汤'],
  ['飲嘢', '喝东西'],
  ['飲咩', '喝什么'],
  ['攞嘢', '拿东西'],
  ['買嘢', '买东西'],
  ['搵嘢', '找东西'],
  ['講咩', '说什么'],
  ['幫手', '帮忙'],
  ['著衫', '穿衣服'],
  ['換衫', '换衣服'],
  ['除衫', '脱衣服'],
  ['著鞋', '穿鞋'],
  ['關門', '关门'],
  ['閂門', '关门'],
  ['關窗', '关窗'],
  ['熄燈', '关灯'],
  ['開冷氣', '开空调'],
  ['熄冷氣', '关空调'],
  ['開電視', '开电视'],
  ['熄電視', '关电视'],
  ['轉身', '翻身'],
  ['企穩', '站稳'],
  ['落樓', '下楼'],
  ['上樓', '上楼'],
  ['搭車', '坐车'],
  ['過馬路', '过马路'],
  ['梳頭', '梳头'],
  ['剃鬚', '剃须'],
  ['換片', '换尿布'],
  ['打電話', '打电话'],
  ['覆電話', '回电话'],
  ['細聲', '小声'],
  ['冷氣機', '空调'],
  ['冷氣', '空调'],
  ['雪櫃', '冰箱'],
  ['風扇', '风扇'],
  ['鎖匙', '钥匙'],
  ['廁紙', '卫生纸'],
  ['紙巾', '纸巾'],
  ['眼鏡', '眼镜'],
  ['輪椅', '轮椅'],
  ['助聽器', '助听器'],
  ['銀包', '钱包'],
  ['枕頭', '枕头'],
  ['床單', '床单'],
  ['滾水', '开水'],
  ['喉嚨痛', '喉咙痛'],
  ['腳痛', '脚痛'],
  ['餅乾', '饼干'],
  ['乾淨', '干净'],
  ['乾燥', '干燥'],
  ['同埋', '和'],
  ['係', '是']
].sort((a, b) => b[0].length - a[0].length));

// 2) High-confidence Traditional -> Simplified single-character map covering
// the AAC board & lexicon vocabulary plus daily care speech. All keys are
// strictly Traditional-only forms to avoid altering Simplified Mandarin.
const TRADITIONAL_TO_SIMPLIFIED_PAIRS =
  '萬万與与醜丑丟丢個个為为麼么樂乐喬乔習习書书買买雲云亞亚親亲們们衛卫優优儲储傳传傷伤體体傭佣價价儀仪兒儿兩两蘭兰關关興兴內内寫写凍冻涼凉減减幾几劃划創创劉刘劑剂辦办動动勞劳勸劝區区醫医協协單单卻却壓压廁厕厭厌厲厉參参雙双發发髮发變变敘叙葉叶號号嚇吓嗎吗聽听啟启吳吴啞哑員员喚唤鳴鸣響响嚴严囉啰蘇苏園园圍围國国圖图圓圆團团場场壞坏堅坚墊垫塊块壘垒聲声處处備备複复夠够夢梦夾夹奪夺奮奋獎奖奧奥媽妈婦妇娛娱學学寶宝實实審审寬宽寵宠尋寻對对導导專专層层屬属歲岁島岛嶺岭帳帐帶带幫帮廣广慶庆廳厅庫库應应龐庞廢废張张強强彈弹歸归錄录徑径從从復复憶忆憂忧悶闷惡恶惱恼慘惨慣惯慮虑憊惫憑凭懇恳懷怀懸悬懶懒戲戏戰战戶户撲扑擴扩掃扫揚扬換换損损搖摇搶抢擺摆擾扰攝摄攤摊攬揽攔拦攜携擇择擋挡擠挤擰拧擬拟撥拨擔担據据舉举擁拥擊击敵敌數数斷断時时晉晋晝昼暈晕暫暂曉晓曆历暢畅會会術术機机殺杀雜杂權权條条來来楊杨傑杰極极構构槍枪楓枫櫃柜檸柠標标欄栏樹树樣样橋桥檢检檯台臺台櫻樱歡欢殘残殼壳毀毁氣气氫氢氧氧漢汉湯汤沒没沖冲況况決决淨净準准湊凑溫温測测渾浑滅灭滿满漁渔漲涨漸渐漿浆潑泼潔洁潛潜潤润澀涩濕湿濟济濤涛濫滥濱滨濃浓濁浊燈灯靈灵爐炉點点煉炼爛烂燒烧熱热煙烟煩烦燙烫營营牆墙牽牵獨独獄狱獅狮獸兽獻献環环現现瑪玛瑣琐瑤瑶產产畝亩畢毕畫画異异當当療疗癢痒瘋疯癱瘫瘡疮盡尽監监盤盘盧卢眾众睜睁瞞瞒碼码磚砖確确礙碍礦矿禮礼禱祷離离種种稱称積积穩稳窮穷竊窃競竞筆笔筍笋節节範范築筑篤笃篩筛籠笼籤签簡简類类糧粮糞粪細细織织終终組组經经結结給给統统絲丝綁绑絨绒絕绝絞绞絡络繪绘維维綿绵緊紧綠绿綴缀網网綱纲緒绪線线練练編编緩缓緬缅縮缩縱纵總总績绩繃绷縫缝縷缕繞绕繳缴繼继續续纖纤纜缆羅罗罰罚罵骂罷罢義义翹翘聯联聰聪職职聾聋肅肃脅胁脈脉脫脱脹胀腎肾腫肿腳脚腸肠腦脑膚肤膠胶膩腻膽胆膿脓臉脸臍脐臘腊臟脏臥卧臨临舊旧艙舱艦舰艱艰藝艺藥药蘋苹蘆芦蒼苍蔥葱蓋盖藍蓝蓮莲蘿萝虧亏蟲虫蝦虾蟻蚁螞蚂蠔蚝蠟蜡蠅蝇補补裝装褲裤襪袜襯衬襲袭覆覆見见規规視视覺觉覽览觀观觸触計计訂订認认討讨讓让訓训議议記记講讲許许論论設设訪访證证評评識识訴诉診诊詞词詢询試试詩诗話话該该詳详語语誤误說说誰谁課课調调談谈請请諾诺讀读謝谢護护譽誉譯译豐丰豬猪貓猫貝贝貞贞負负財财貢贡貧贫貨货販贩貪贪貫贯責责貯贮貴贵貸贷費费貼贴貿贸賀贺資资賈贾賊贼賓宾賜赐賞赏賠赔賴赖賺赚賽赛贊赞贈赠贏赢趕赶趙赵趨趋跡迹躍跃軀躯車车軌轨軍军軒轩軟软較较輔辅輕轻輛辆輝辉輩辈輪轮輯辑輸输轉转轟轰辭辞農农邊边達达違违遠远適适遲迟遷迁選选遺遗還还邁迈這这進进連连運运過过遞递鄧邓鄭郑鄰邻郵邮鄉乡醬酱釀酿釋释裡里裏里針针釘钉釣钓鐘钟鋼钢欽钦錢钱鈴铃鉛铅銀银鋪铺銷销鎖锁鍋锅鋒锋錯错錫锡錦锦鍵键鍾钟鎮镇鏡镜鐵铁鑰钥鑲镶鑽钻長长門门閃闪閉闭問问閒闲間间閘闸鬧闹聞闻閣阁閱阅閹阉閻阎闊阔隊队階阶陽阳陰阴陳陈陸陆際际隨随險险隱隐隻只雖虽雞鸡難难電电霧雾靜静頁页頂顶項项順顺須须預预頑顽頓顿領领頭头頻频顆颗題题額额顏颜願愿顧顾顯显風风飄飘飛飞飯饭飲饮飾饰飽饱飼饲餅饼養养餓饿館馆餛馄餡馅餾馏馬马駁驳駐驻駝驼駕驾駛驶驗验騎骑騙骗騷骚驅驱驕骄驚惊驛驿驟骤鬆松鬱郁魚鱼魯鲁鮮鲜鯉鲤鯨鲸鳥鸟鴨鸭鵝鹅鶴鹤鷹鹰鹹咸麵面黃黄黨党齊齐齋斋齒齿齡龄龍龙龜龟愛爱別别剛刚後后無无週周爺爷盃杯灑洒開开東东紅红報报鹽盐錶表髒脏億亿曬晒傘伞樓楼師师孫孙瀉泻嘔呕廠厂賣卖頸颈嚨咙訊讯亂乱紙纸遙遥壺壶';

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
// Covers ~220 high-frequency household, daily-living, and elder/patient care terms.
export const CANTONESE_LOCAL_REPLACEMENTS = Object.freeze([
  ['冲凉同埋瞓觉', '洗澡和睡觉'],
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
  ['唔开心', '不开心'],
  ['唔可以', '不可以'],
  ['唔应该', '不应该'],
  ['唔准', '不准'],
  ['唔肯', '不肯'],
  ['唔理', '不理'],
  ['唔怕', '不怕'],
  ['唔惊', '不怕'],
  ['唔急', '不急'],
  ['唔啱', '不对'],
  ['唔妥', '不对劲'],
  ['唔够', '不够'],
  ['唔会', '不会'],
  ['唔食', '不吃'],
  ['唔饮', '不喝'],
  ['唔喝', '不喝'],
  ['唔去', '不去'],
  ['唔坐', '不坐'],
  ['唔企', '不站'],
  ['唔行', '不走'],
  ['唔讲', '不说'],
  ['唔听', '不听'],
  ['唔睇', '不看'],
  ['唔返', '不回'],
  ['唔来', '不来'],
  ['唔开', '不开'],
  ['唔关', '不关'],
  ['唔瞓', '不睡'],
  ['对唔住', '对不起'],
  ['搵唔到', '找不到'],
  ['瞓唔着', '睡不着'],
  ['睇唔到', '看不到'],
  ['听唔到', '听不到'],
  ['食唔落', '吃不下'],
  ['饮唔落', '喝不下'],
  ['行唔郁', '走不动'],
  ['企唔稳', '站不稳'],
  ['透唔到气', '喘不过气'],
  ['讲唔出', '说不出'],
  ['开唔到', '打不开'],
  ['关唔到', '关不上'],
  ['冇办法', '没有办法'],
  ['冇问题', '没问题'],
  ['冇时间', '没时间'],
  ['冇力', '没力气'],
  ['冇精神', '没精神'],
  ['冇胃口', '没胃口'],
  ['冇水', '没水'],
  ['冇饭', '没饭'],
  ['冇药', '没药'],
  ['冇用', '没用'],
  ['冇错', '没错'],
  ['冇睇', '没看'],
  ['冇食', '没吃'],
  ['冇饮', '没喝'],
  ['冇瞓', '没睡'],
  ['冇去', '没去'],
  ['咪搞', '别弄'],
  ['咪走', '别走'],
  ['咪郁', '别动'],
  ['咪动', '别动'],
  ['咪停药', '别停药'],
  ['咪停', '别停'],
  ['未食药', '未吃药'],
  ['未食饭', '未吃饭'],
  ['未食', '未吃'],
  ['咪急', '别急'],
  ['咪惊', '别怕'],
  ['咪怕', '别怕'],
  ['咪嘈', '别吵'],
  ['咪吵', '别吵'],
  ['咪食', '别吃'],
  ['咪饮', '别喝'],
  ['咪喝', '别喝'],
  ['咪去', '别去'],
  ['咪话', '别说'],
  ['咪睇', '别看'],
  ['咪攞', '别拿'],
  ['咪拎', '别拿'],
  ['咪碰', '别碰'],
  ['咪摸', '别摸'],
  ['咪开', '别开'],
  ['咪关', '别关'],
  ['咪熄', '别关'],
  ['咪除', '别脱'],
  ['咪脱', '别脱'],
  ['咪着', '别穿'],
  ['咪穿', '别穿'],
  ['咪换', '别换'],
  ['咪坐', '别坐'],
  ['咪企', '别站'],
  ['咪瞓', '别睡'],
  ['咪睡', '别睡'],
  ['帮帮手', '帮帮我'],
  ['系唔系', '是不是'],
  ['一阵间', '一会儿'],
  ['等一阵', '等一下'],
  ['讲多次', '再说一次'],
  ['去洗手间', '上厕所'],
  ['去厕所', '上厕所'],
  ['去尿', '小便'],
  ['屙尿', '小便'],
  ['屙屎', '大便'],
  ['返屋企', '回家'],
  ['返工', '上班'],
  ['返学', '上学'],
  ['出街', '出门'],
  ['落楼', '下楼'],
  ['上楼', '上楼'],
  ['搭车', '坐车'],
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
  ['睇手机', '看手机'],
  ['唔系', '不是'],
  ['唔该', '请'],
  ['唔知', '不知道'],
  ['唔得', '不行'],
  ['唔使', '不用'],
  ['唔驶', '不用'],
  ['唔好', '不要'],
  ['唔想', '不想'],
  ['唔要', '不要'],
  ['冇事', '没事'],
  ['冇嘢', '没事'],
  ['冇钱', '没钱'],
  ['喺度', '在这里'],
  ['我哋', '我们'],
  ['你哋', '你们'],
  ['佢哋', '他们'],
  ['我地', '我们'],
  ['你地', '你们'],
  ['佢地', '他们'],
  ['佢话', '他说'],
  ['我话', '我说'],
  ['你话', '你说'],
  ['呢啲', '这些'],
  ['嗰啲', '那些'],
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
  ['咩嘢', '什么'],
  ['咩事', '什么事'],
  ['做咩', '做什么'],
  ['睇咩', '看什么'],
  ['食咩', '吃什么'],
  ['饮咩', '喝什么'],
  ['攞咩', '拿什么'],
  ['搵咩', '找什么'],
  ['讲咩', '说什么'],
  ['有咩', '有什么'],
  ['要咩', '要什么'],
  ['想咩', '想什么'],
  ['阵间', '一会儿'],
  ['等阵', '等一下'],
  ['依家', '现在'],
  ['而家', '现在'],
  ['听日', '明天'],
  ['寻日', '昨天'],
  ['琴日', '昨天'],
  ['朝早', '早上'],
  ['晏昼', '下午'],
  ['夜晚', '晚上'],
  ['今朝', '今天早上'],
  ['屋企', '家'],
  ['冲凉', '洗澡'],
  ['抹身', '擦身'],
  ['抹面', '擦脸'],
  ['抹嘴', '擦嘴'],
  ['换片', '换尿布'],
  ['瞓觉', '睡觉'],
  ['瞓低', '躺下'],
  ['眼瞓', '困'],
  ['好眼瞓', '很困'],
  ['起身', '起床'],
  ['落床', '下床'],
  ['转身', '翻身'],
  ['行路', '走路'],
  ['行开', '走开'],
  ['慢慢行', '慢慢走'],
  ['坐低', '坐下'],
  ['企起身', '站起来'],
  ['企稳', '站稳'],
  ['蹲低', '蹲下'],
  ['肚饿', '饿'],
  ['好饿', '很饿'],
  ['肚痛', '肚子疼'],
  ['头痛', '头疼'],
  ['背脊痛', '背疼'],
  ['心口痛', '胸口痛'],
  ['颈渴', '口渴'],
  ['流鼻水', '流鼻涕'],
  ['肚泻', '拉肚子'],
  ['好攰', '很累'],
  ['好冻', '很冷'],
  ['好热', '很热'],
  ['好痕', '很痒'],
  ['好肿', '很肿'],
  ['抖气', '呼吸'],
  ['跌亲', '摔倒'],
  ['食饭', '吃饭'],
  ['食药', '吃药'],
  ['食早餐', '吃早饭'],
  ['食午餐', '吃午饭'],
  ['食晏', '吃午饭'],
  ['食晚餐', '吃晚饭'],
  ['食嘢', '吃东西'],
  ['食苹果', '吃苹果'],
  ['食香蕉', '吃香蕉'],
  ['食面包', '吃面包'],
  ['食鸡蛋', '吃鸡蛋'],
  ['食面', '吃面'],
  ['食粥', '吃粥'],
  ['饮热水', '喝热水'],
  ['饮冻水', '喝冷水'],
  ['饮冷水', '喝冷水'],
  ['饮温水', '喝温水'],
  ['饮暖水', '喝温水'],
  ['饮果汁', '喝果汁'],
  ['饮咖啡', '喝咖啡'],
  ['饮茶', '喝茶'],
  ['饮奶', '喝牛奶'],
  ['饮汤', '喝汤'],
  ['饮嘢', '喝东西'],
  ['冻水', '冷水'],
  ['滚水', '开水'],
  ['煲水', '烧水'],
  ['斟水', '倒水'],
  ['俾杯水', '给杯水'],
  ['畀杯水', '给杯水'],
  ['匙羹', '勺子'],
  ['攞被', '拿被子'],
  ['冚被', '盖被'],
  ['攞嘢', '拿东西'],
  ['买嘢', '买东西'],
  ['搵嘢', '找东西'],
  ['帮手', '帮忙'],
  ['着衫', '穿衣服'],
  ['换衫', '换衣服'],
  ['除衫', '脱衣服'],
  ['洗衫', '洗衣服'],
  ['着鞋', '穿鞋'],
  ['闩门', '关门'],
  ['熄灯', '关灯'],
  ['开冷气', '开空调'],
  ['熄冷气', '关空调'],
  ['熄电视', '关电视'],
  ['覆电话', '回电话'],
  ['冷气机', '空调'],
  ['冷气', '空调'],
  ['雪柜', '冰箱'],
  ['锁匙', '钥匙'],
  ['厕纸', '卫生纸'],
  ['差电', '充电'],
  ['叉电', '充电'],
  ['银包', '钱包'],
  ['手袋', '包'],
  ['细声', '小声'],
  ['多谢', '谢谢'],
  ['同埋', '和'],
  ['洗澡同睡觉', '洗澡和睡觉'],
  ['吃药同喝水', '吃药和喝水'],
  ['唔', '不'],
  ['冇', '没有'],
  ['喺', '在'],
  ['佢', '他'],
  ['攞', '拿'],
  ['拎', '拿'],
  ['俾', '给'],
  ['畀', '给'],
  ['睇', '看'],
  ['搵', '找'],
  ['攰', '累'],
  ['瞓', '睡'],
  ['樽', '瓶子']
].sort((a, b) => b[0].length - a[0].length));

const CANTONESE_NEGATION_CHARS = new Set(['唔', '冇', '咪', '不', '没', '别']);

// Context-sensitive Cantonese replacements that must not fire inside
// standard Mandarin compound words (e.g. 想呕吐, 遥控器, 饮水机, 洗面奶, 暖水袋).
export const CANTONESE_CONTEXTUAL_REPLACEMENTS = Object.freeze([
  Object.freeze({
    source: '想呕',
    traditionalSources: Object.freeze(['想嘔']),
    target: '恶心',
    blockedPrevChars: '不没沒冇唔别別未勿莫非否',
    blockedNextChars: '吐'
  }),
  Object.freeze({
    source: '遥控',
    traditionalSources: Object.freeze(['遙控']),
    target: '遥控器',
    blockedPrevChars: '',
    blockedNextChars: '器'
  }),
  Object.freeze({
    source: '饮水',
    traditionalSources: Object.freeze(['飲水']),
    target: '喝水',
    blockedPrevChars: '',
    blockedNextChars: '机機瓶杯皿'
  }),
  Object.freeze({
    source: '洗面',
    traditionalSources: Object.freeze([]),
    target: '洗脸',
    blockedPrevChars: '',
    blockedNextChars: '奶乳皂盆巾'
  }),
  Object.freeze({
    source: '暖水',
    traditionalSources: Object.freeze([]),
    target: '温水',
    blockedPrevChars: '',
    blockedNextChars: '袋瓶壶壺'
  })
]);

export function matchContextualCantoneseReplacement(
  tail,
  { includeTraditional = false, skipSources = [], prevChar = '' } = {}
) {
  const text = String(tail || '');
  if (!text) return null;
  for (let i = 0; i < CANTONESE_CONTEXTUAL_REPLACEMENTS.length; i += 1) {
    const rule = CANTONESE_CONTEXTUAL_REPLACEMENTS[i];
    const sources = includeTraditional
      ? [rule.source, ...rule.traditionalSources]
      : [rule.source];
    for (let j = 0; j < sources.length; j += 1) {
      const source = sources[j];
      if (skipSources.indexOf(source) >= 0) continue;
      if (!text.startsWith(source)) continue;
      if (
        prevChar &&
        rule.blockedPrevChars &&
        rule.blockedPrevChars.indexOf(prevChar) >= 0
      ) {
        return null;
      }
      const nextChar = text.charAt(source.length);
      if (nextChar && rule.blockedNextChars.indexOf(nextChar) >= 0) {
        return null;
      }
      return [source, rule.target];
    }
  }
  return null;
}

export function replaceContextualCantoneseTerms(value) {
  const text = String(value || '');
  if (!text) return '';
  let result = text;
  for (let i = 0; i < CANTONESE_CONTEXTUAL_REPLACEMENTS.length; i += 1) {
    const { source, target, blockedPrevChars, blockedNextChars } =
      CANTONESE_CONTEXTUAL_REPLACEMENTS[i];
    if (result.indexOf(source) < 0) continue;
    let out = '';
    let cursor = 0;
    while (cursor < result.length) {
      const index = result.indexOf(source, cursor);
      if (index < 0) {
        out += result.slice(cursor);
        break;
      }
      out += result.slice(cursor, index);
      const prevChar = index > 0 ? result.charAt(index - 1) : '';
      const nextChar = result.charAt(index + source.length);
      if (
        (prevChar &&
          blockedPrevChars &&
          blockedPrevChars.indexOf(prevChar) >= 0) ||
        (nextChar && blockedNextChars.indexOf(nextChar) >= 0)
      ) {
        out += source;
      } else {
        out += target;
      }
      cursor = index + source.length;
    }
    result = out;
  }
  return result;
}

// Replaces standalone Cantonese 咩 -> 什么 without altering 咩咩 (sheep sound).
export function replaceStandaloneCantoneseMie(value) {
  const text = String(value || '');
  if (!text || text.indexOf('咩') < 0) return text;
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '咩' && text[i - 1] !== '咩' && text[i + 1] !== '咩') {
      out += '什么';
    } else {
      out += ch;
    }
  }
  return out;
}

// Strips Cantonese sentence/clause-final modal particles (嘅/啦/咧/喎/呀/啫)
// while strictly preserving negations (唔/冇/咪/不/没/别) and Mandarin 哎呀.
export function stripCantoneseTrailingParticles(value) {
  const text = String(value || '');
  if (!text) return '';
  return text.replace(
    /([^\s，。！？；、,!?;.\u0000])[嘅啦咧喎呀啫]+(?=$|[\s，。！？；、,!?;.])/gu,
    (match, prev) => {
      if (CANTONESE_NEGATION_CHARS.has(prev) && match.length > 1) {
        return prev;
      }
      if (prev === '哎' && match.slice(1) === '呀') {
        return match;
      }
      return prev;
    }
  );
}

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

const CANTONESE_BRIDGE_ENTRIES = CANTONESE_LOCAL_REPLACEMENTS.map(
  ([source, text]) => ({ source, text, reviewed: true })
);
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
    .join(' ');
}

export function isDialectTextOverLimit(value) {
  return (
    Array.from(normalizeDialectText(value)).length >
    MAX_DIALECT_NORMALIZATION_TEXT_LENGTH
  );
}

function normalizeVocabulary(values) {
  const seen = new Set();
  return (Array.isArray(values) ? values : [])
    .map(value =>
      Array.from(
        String(value || '')
          .trim()
          .replace(/\s+/g, ' ')
      )
        .slice(0, 24)
        .join('')
    )
    .filter(value => {
      if (!value || seen.has(value)) return false;
      seen.add(value);
      return true;
    })
    .slice(0, MAX_DIALECT_NORMALIZATION_VOCABULARY);
}

export function buildLocalDialectNormalization(
  text,
  dialect = 'cantonese',
  lexiconOptions = {}
) {
  const sourceText = normalizeDialectText(text);
  const normalizedDialect = normalizeCommunicationDialect(dialect);
  if (!sourceText || !normalizedDialect) return null;

  const candidates = recallLayeredDialectCandidates(sourceText, {
    ...lexiconOptions,
    public_variant_bridge: [
      ...CANTONESE_BRIDGE_ENTRIES,
      ...(Array.isArray(lexiconOptions.public_variant_bridge)
        ? lexiconOptions.public_variant_bridge
        : [])
    ]
  });
  let normalizedText = sourceText;
  if (normalizedDialect === 'cantonese') {
    normalizedText = applyReplacementTable(normalizedText, CANTONESE_PRE_SIMPLIFY_REPLACEMENTS);
    normalizedText = simplifyTraditionalChineseText(normalizedText);
    normalizedText = applyReplacementTable(normalizedText, CANTONESE_LOCAL_REPLACEMENTS);
    normalizedText = replaceContextualCantoneseTerms(normalizedText);
    normalizedText = replaceStandaloneCantoneseMie(normalizedText);
    normalizedText = stripCantoneseTrailingParticles(normalizedText);
  }

  return {
    sourceText,
    normalizedText,
    dialect: normalizedDialect,
    provider: 'local-dialect-lexicon',
    candidates,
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
  const cleanedText = normalizeDialectText(text);
  return {
    contractVersion: DIALECT_NORMALIZATION_CONTRACT_VERSION,
    text: cleanedText,
    dialect: normalizeCommunicationDialect(dialect),
    pictogramVocabulary: normalizeVocabulary(pictogramVocabulary),
    ...(Array.from(cleanedText).length > MAX_DIALECT_NORMALIZATION_TEXT_LENGTH
      ? { overLimit: true }
      : {})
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
    (normalizedText !== sourceText &&
      findProtectedDialectSpans(sourceText).length > 0) ||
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
