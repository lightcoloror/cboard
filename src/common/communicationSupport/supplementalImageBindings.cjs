'use strict';

const supplementalVectorSymbols = require('./supplementalVectorSymbols.cjs');

// Matching-only vocabulary. These are never inserted into a board grid.
const images = new Map();
function register(words, file, library = 'mulberry') {
  words.split(' ').forEach(word => {
    images.set(word, '/symbols/' + library + '/' + file + '.svg');
  });
}

register('吗 是不是 要不要 可不可以 好不好 能不能 行不行 对不对', 'question', 'tuyujia');
register('还是 或者 或', 'choice', 'tuyujia');
register('别 勿 不能 禁止', 'forbid', 'tuyujia');
register('温水 温开水', 'warm-water', 'tuyujia');
register('危险', 'warning', 'tuyujia');
register('冰 冰块', 'ice-cube', 'tuyujia');
register('瓶子', 'bottle', 'tuyujia');
register('医院', 'hospital', 'tuyujia');
register('书 书本', 'book', 'tuyujia');
register('空调', 'air-conditioner', 'tuyujia');
register('开窗', 'window-open', 'tuyujia');
register('关窗', 'window-close', 'tuyujia');
register('很 太', 'degree', 'tuyujia');
register('只 仅', 'only', 'tuyujia');
register('了', 'change-state', 'tuyujia');
images.set('加水', '/symbols/tuyujia/fill-up.png');
register('凍', 'cold', 'tuyujia');
register('不是 没 没有 不用 唔', 'no');
register('打针 注射', 'syringe');
register('再', 'repeat-action', 'tuyujia');
register('先', 'first');
register('厕所 卫生间', 'toilet');
register('纸巾', 'tissues');
register('茶杯 杯', 'mug_2');
register('水杯', 'glass_,_drinking');
register('钥匙', 'key_1');
register('两', 'two');
register('今晚 今夜', 'night');
register('果汁', 'orange_juice');
register('这里 这个 这 那个', 'point_,_to');
register('玩', 'play_,_to');
register('洗头', 'shampoo_hair_,_to');
register('吃肉 肉', 'meat');
register('同意 可以', 'correct');
register('听音乐', 'music');
register('熱水', 'hot_drink');
register('坐起来', 'sit-up', 'tuyujia');
register('加', 'more');
register('视频通话', 'video_camera');
register('坐车', 'car');
register('走走', 'walk_,_to');
register('躺下', 'lie_on_back_,_to');
register('半', 'half');
register('被子 盖上', 'blanket');
register('换', 'change_,_to');
register('动', 'move_,_to');
register('明晚 明夜', 'tomorrow-night', 'tuyujia');
register('见', 'meet_,_to');
register('放下', 'put_,_to');
register('一个人', 'one');
register('现在', 'now');
register('稍等 请稍等 等一下 请等一下 稍等一下 请稍等一下 晚点', 'later-clock', 'tuyujia');
register('出去', 'exit-out', 'tuyujia');
register('发烧 发烧了', 'fever', 'tuyujia');
register('咳嗽', 'cough', 'tuyujia');
register('头晕', 'dizzy', 'tuyujia');
register('检查 复查', 'medical-check', 'tuyujia');
register('枕头', 'pillow', 'tuyujia');
register('保温杯', 'thermos', 'tuyujia');
register('发消息', 'send-message', 'tuyujia');
register('包子', 'baozi', 'tuyujia');
register('馒头', 'mantou', 'tuyujia');
register('豆浆', 'soy-milk', 'tuyujia');
register('眼镜盒', 'glasses-case', 'tuyujia');
register('也', 'also-plus', 'tuyujia');
register('选项 请给我选项', 'options-menu', 'tuyujia');
register('不对 不同意 没同意 未同意 不行 不好', 'not-right', 'tuyujia');
register('我说不出话 说不出话', 'cant-speak', 'tuyujia');
for (const { image, terms } of Object.values(supplementalVectorSymbols)) {
  if (image) terms.forEach(term => images.set(term, image));
}
images.set('吃饭', '/symbols/arasaac/reviewed-common/38057.png');
register('找不到', 'search-missing', 'tuyujia');
register('带', 'bring_,_to');
register('助行器', 'walking_frame');
register('指甲油', 'nail_polish');
register('油', 'cooking_oil');
register('开灯', 'turn_on_light_switch_,_to');
register('关灯', 'turn_off_light_switch_,_to');
register('冷', 'cold', 'tuyujia');
register('热', 'hot', 'tuyujia');
register('困 累 犯困 很累 好累', 'tired', 'tuyujia');
register('恶心 反胃', 'nausea', 'tuyujia');
images.set('拍背', '/symbols/tuyujia/pat-back.webp');
images.set('帮我拍背', '/symbols/tuyujia/pat-back.webp');
register('渴', 'thirsty');
register('饿', 'hungry');

module.exports = images;
