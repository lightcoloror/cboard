import { isClausePause, isChoiceLink } from './receiverSource';
import images from './supplementalImageBindings.cjs';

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
