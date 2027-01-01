import { boardPreferenceStorage } from '../../demoMode';
const STORAGE_KEY = 'tuyujia-board-accessibility';

export const DEFAULT_BOARD_ACCESSIBILITY = Object.freeze({
  tapDedupMs: 350,
  touchRelease: false,
  leftHanded: false,
  beginnerMask: false,
  keepScreenAwake: true,
  animatedTilesStill: false
});

export function loadBoardAccessibility() {
  try {
    const saved = JSON.parse(boardPreferenceStorage().getItem(STORAGE_KEY));
    return {
      tapDedupMs: [0, 250, 350, 450].includes(saved?.tapDedupMs)
        ? saved.tapDedupMs : DEFAULT_BOARD_ACCESSIBILITY.tapDedupMs,
      touchRelease: saved?.touchRelease === true,
      leftHanded: saved?.leftHanded === true,
      beginnerMask: saved?.beginnerMask === true,
      keepScreenAwake: saved?.keepScreenAwake !== false,
      animatedTilesStill: saved?.animatedTilesStill === true
    };
  } catch (_) {
    return { ...DEFAULT_BOARD_ACCESSIBILITY };
  }
}

export function saveBoardAccessibility(settings) {
  try {
    const storage = boardPreferenceStorage();
    const serialized = JSON.stringify(settings);
    storage.setItem(STORAGE_KEY, serialized);
    return storage.getItem(STORAGE_KEY) === serialized;
  } catch (_) {
    return false;
  }
}

const CORE_LABELS = new Set([
  '我', '要', '不', '不要', '喝', '水', '吃', '疼', '洗手间', '帮助',
  '休息', '冷', '热', '谢谢', '等一下', '身体'
]);

// Existing home cards and folders cover concepts that have no standalone home tile.
const BUILTIN_CORE_IDS = new Set([
  'HJVQMR9pX5F-', 'SkBQMRqpX5t-', 'pi-home-want', 'pi-home-dont-want',
  'pi-home-help', 'pi-home-pain', 'pi-home-drink-water', 'pi-home-toilet',
  'pi-home-core-words', 'pi-home-repair', 'S1LQGA9p7qK-', 'rk_mf0c6Q9FZ',
  'HJt7zAcTXqtb', 'S127zA5TQ5Fb', 'Bk2EzA5amqFb', 'ByomfA5am5tb'
]);

export function isBeginnerCoreTile(tile, label) {
  return BUILTIN_CORE_IDS.has(tile.id) || CORE_LABELS.has(label);
}

export const RELEASE_HOLD_MS = 220;
export const RELEASE_TAP_SLOP = 12;

export function isReleaseTap(start, point) {
  return point?.identifier === start.identifier &&
    Math.hypot(point.clientX - start.clientX, point.clientY - start.clientY) < RELEASE_TAP_SLOP;
}
