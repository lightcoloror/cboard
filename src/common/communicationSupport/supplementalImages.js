// Matching-only vocabulary. These are never inserted into a board grid.
const images = new Map();
function register(words, file, library = 'mulberry') {
  words.split(' ').forEach(word => {
    images.set(word, '/symbols/' + library + '/' + file + '.svg');
  });
}

register('吗 是不是 要不要 可不可以 好不好 能不能 行不行', 'question', 'tuyujia');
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
register('加水', 'fill-up', 'tuyujia');
register('凍', 'feel-cold', 'tuyujia');
register('不是 没 没有 不用 唔', 'no');
register('打针 注射', 'syringe');
register('再', 'repeat-action', 'tuyujia');
register('先', 'first');
register('一点 一点点 有点', 'little');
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
register('坐起来', 'sit_,_to');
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
register('稍等 一下', 'wait_,_to');
register('开灯', 'turn_on_light_switch_,_to');
register('关灯', 'turn_off_light_switch_,_to');
register('冷', 'feel-cold', 'tuyujia');
register('热', 'hot_person');
register('渴', 'thirsty');
register('饿', 'hungry');

export function supplementalImage(item, index, matches) {
  const word = item.token;
  const next = matches[index + 1]?.token || '';
  if (word === '有' && next === '危险' &&
      item.tile?.tile.image === '/symbols/arasaac/picinterpreter-care/9001.png') {
    return images.get('危险');
  }
  if (word === '不' && item.tile?.tile.image === '/symbols/mulberry/no.svg' &&
      /^[，,]$/.test(matches[index - 1]?.token) && /^[，,]$/.test(next) &&
      matches[index + 2]?.token === '要') {
    return '/symbols/tuyujia/correction.svg';
  }
  if (item.tile) return null;
  if (word === '再' && matches.slice(0, index).some(m => /^(先|吃完饭)$/.test(m.token))) {
    return '/symbols/mulberry/next.svg';
  }
  if (word === '对' && next === '吗') return '/symbols/mulberry/correct.svg';
  // Do not flatten two adjacent negatives into two indistinguishable Xs.
  if (word === '不是' && /^不/.test(next)) return null;
  if (word === '把' && matches.slice(index + 1, index + 4).some(m => /^递/.test(m.token))) {
    return '/symbols/mulberry/give_,_to.svg';
  }
  if (next === '空调' && (word === '开' || word === '关')) {
    return '/symbols/mulberry/turn_' + (word === '开' ? 'on' : 'off') + '_,_to.svg';
  }
  return images.get(word);
}
