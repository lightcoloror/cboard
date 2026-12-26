import { isClausePause, isChoiceLink } from './receiverSource';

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
register('加水', 'fill-up', 'tuyujia');
register('凍', 'feel-cold', 'tuyujia');
register('不是 没 没有 不用 唔', 'no');
register('打针 注射', 'syringe');
register('再', 'repeat-action', 'tuyujia');
register('先', 'first');
register('一点 一点点 有点', 'small-amount', 'tuyujia');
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
register('请指给我看 指给我看', 'point-show', 'tuyujia');
register('吃饭', 'dining-rice', 'tuyujia');
register('找不到', 'search-missing', 'tuyujia');
register('带', 'bring_,_to');
register('助行器', 'walking_frame');
register('指甲油', 'nail_polish');
register('油', 'cooking_oil');
register('开灯', 'turn_on_light_switch_,_to');
register('关灯', 'turn_off_light_switch_,_to');
register('冷', 'feel-cold', 'tuyujia');
register('热', 'hot_person');
register('渴', 'thirsty');
register('饿', 'hungry');

// Retain the source token for speech and scope, without a second picture.
export const STRUCTURAL = Symbol('structural');
export function supplementalImage(item, index, matches) {
  const word = item.token;
  const next = matches[index + 1]?.token || '';
  const prev = matches[index - 1]?.token || '';
  const sentence = () => matches.map(m => m.token).join('');
  if (/^[，,、\r\n]+$/u.test(word) && matches[index + 1] &&
      isClausePause(matches.slice(0, index).map(m => m.token).join(''))) {
    return '/symbols/tuyujia/clause-pause.svg';
  }
  if (/^定[係系]?$/u.test(word) && isChoiceLink(sentence())) return images.get('还是');
  if (/^[係系]$/u.test(word) && next === '唔') return images.get('是不是');
  if (word === '唔' && /^[係系]$/u.test(prev) && /^[係系]$/u.test(next)) return STRUCTURAL;
  if (/^[係系]$/u.test(word) && /^(唔|定)$/u.test(prev)) return STRUCTURAL;
  if ((word === '把' && next && !/^[一两三四五六七八九十0-9]+$/u.test(prev)) || (word === '有' && /^(危险|一点|一点点)$/u.test(next)) ||
      (word === '一下' && prev && !/^(等|稍等)$/u.test(prev)) ||
      (word === '在' && /^(哪里|外面)$/u.test(next))) return STRUCTURAL;
  if (word === '当成' || (word === '代表' && prev === '不能')) return '/symbols/mulberry/same.svg';
  if (word === '对' && next === '吗' && /不是/u.test(sentence())) return STRUCTURAL;
  if (/^(不|没|未)$/u.test(word) && /^(同意|对|行|好)$/u.test(next)) return images.get('不对');
  if (/^(不|没|未)$/u.test(prev) && /^(同意|对|行|好)$/u.test(word)) return STRUCTURAL;
  if (word === '再' && /^(想|要不要)$/u.test(prev) && /^(吃|喝)/u.test(next)) return images.get('加');
  if (/^(出去|坐起来|等一下|请等一下|稍等|吃饭|找不到|不对|不同意|没同意|未同意|不行|不好|我说不出话|说不出话|请给我选项|请指给我看|指给我看|一点|有点|一点点)$/u.test(word)) {
    return images.get(word);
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
  if (next === '空调' && (word === '开' || word === '关')) {
    return '/symbols/mulberry/turn_' + (word === '开' ? 'on' : 'off') + '_,_to.svg';
  }
  return images.get(word);
}
