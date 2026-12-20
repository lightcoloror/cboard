import { findChineseCommunicationEntry } from './chineseLexicon';

export const GENERAL_PICTURE_BOARD_ID = 'tuyujia-reviewed-common-v1';

const categories = {
  drinks: ['HJmKTw2vT-', '饮品', '水 开水 温水 冰水 矿泉水 白开水 茶 绿茶 红茶 茶水 奶 牛奶 豆浆 酸奶 奶茶 珍珠奶茶 果汁 橙汁 苹果汁 咖啡 可乐 汽水 柠檬水 饮料'],
  food: ['r1-FTvnvaW', '食物', '面条 面包 包子 馒头 饺子 粥 米饭 炒饭 鸡蛋 蛋 鸡卵 鸡肉 牛肉 猪肉 鱼肉 土豆 苹果 香蕉 蛋糕'],
  medical: ['SkmWY6DhwpW', '医疗', '发烧 发热 低烧 高烧 咳嗽 咳 痰 头疼 头痛 肚子疼 腹泻 呕吐 恶心 过敏 体温 血压 打针 量体温 药 口罩 体温计'],
  body: ['rJ3FTw2D6b', '身体', '头 耳朵 眼睛 鼻子 嘴巴 肚子 胳膊 手 手指 肩膀 膝盖 脚踝'],
  people: ['SkUlYTw3wT-', '人物', '奶奶 爷爷 外婆 外公 姥姥 姥爷 阿姨 叔叔 姑姑 舅舅 伯伯 妈妈 爸爸 姐姐 哥哥 妹妹 弟弟 家人 医生 护士 老师 保姆'],
  places: ['S1uxKpvhPpb', '地点', '家 医院 学校 超市 公园 厕所 卫生间 商场 车站 药店 餐厅 卧室'],
  position: ['SkNbtaP3vaZ', '方位', '左边 右边 前面 后面 上面 下面 里面 外面 旁边 中间 对面 楼上 楼下'],
  actions: ['SywlK6Phv6Z', '动作', '跑步 跳舞 转身 坐下 站起来 挥手 张嘴 拿 签字 读书 睡觉 刷牙 洗手'],
  time: ['BJRtpPnP6b', '时间', '今天 昨天 明天 后天 早上 上午 中午 下午 晚上 周末 星期一 下周 一会儿'],
  emotions: ['HkYF6DnP6-', '情绪', '开心 高兴 生气 害怕 难过 伤心 紧张 着急 孤单 放心 烦躁'],
  hygiene: ['H1iZY6DnvT-', '清洁用品', '牙刷 牙膏 毛巾 洗手液 肥皂 肥皂块 洗发水 沐浴露 纸巾 卫生纸 尿布 尿片'],
  kitchen: ['BJ2lK6v3DaZ', '厨房用品', '水杯 杯子 勺子 筷子 盘子 碗 饭盒 水壶 围裙 冰箱'],
  technology: ['rypgFTD3wT-', '科技用品', '手机 电话 电视 电脑 平板电脑 充电器 遥控器'],
  transport: ['HJfWFav3vp-', '交通工具', '车 汽车 公交车 地铁 出租车 自行车 轮椅'],
  plants: ['Bye-FTD2vpZ', '植物', '花 树 盆栽']
};

const byWord = new Map(Object.entries(categories).flatMap(([key, [, , words]]) =>
  words.split(' ').map(word => [word, key])
));
const namesById = new Map([
  ...Object.values(categories).map(([id, name]) => [id, name]),
  [GENERAL_PICTURE_BOARD_ID, '通用补图']
]);

export function getPictureDestinationOptions(boards, resolveName = () => '') {
  return boards
    .filter(board => board?.id)
    .map(board => ({
      id: board.id,
      label: board.name || namesById.get(board.id) || resolveName(board) || board.id
    }));
}

export function resolvePictureDestination(word, options, selection) {
  // Keep the caller's explicit choice, including an explicit general folder.
  if (selection && options.some(option => option.id === selection)) return selection;
  const normalized = String(word || '').normalize('NFKC').trim().toLowerCase();
  const entry = findChineseCommunicationEntry(normalized);
  const category = byWord.get(normalized) || byWord.get(entry?.zh) || entry?.category;
  const recommended = categories[category]?.[0];
  return options.some(option => option.id === recommended)
    ? recommended
    : GENERAL_PICTURE_BOARD_ID;
}

export function resolveStoredPictureDestination(record, options) {
  const saved = record.destinationBoardId;
  if (!saved) return resolvePictureDestination(record.normalizedToken, options);
  return options.some(option => option.id === saved) ? saved : GENERAL_PICTURE_BOARD_ID;
}
