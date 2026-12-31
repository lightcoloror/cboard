import shortid from 'shortid';
import { readAndCompressImage } from 'browser-image-resizer';
import {
  getCommunicationGalleryIdentity,
  loadPersonalImagePreferences,
  loadAllPersonalImagePreferences,
  savePersonalImagePreference
} from '../../../common/communicationSupport/localData';
import { currentImageOperationEpoch } from '../../../common/communicationSupport/imageOperationEpoch';
import { getPersonalImagePreferencesForIdentity, DEFAULT_PERSONAL_IMAGE_PREFERENCE_LIMIT } from '../../../common/communicationSupport/personalImagePreferences';
import { verifyBrowserLocalImage } from '../../../common/communicationSupport/browserImageVerification';
import { requireAvailableImage } from '../../../common/communicationSupport/imageAvailability';
import {
  ensureTilePastelBackgroundColor,
  resolveRuntimeTilePastelHex
} from '../../../common/communicationSupport/pastelColorGate';

const prefix = 'device_private_guide_';
const isPhoto = value => /^data:image\/(?:png|jpeg|webp);base64,/i.test(value);
export const isGuidePhoto = item => Boolean(
  item?.tileId?.startsWith(prefix) && item.labelSnapshot && isPhoto(item.image)
);

// Photos live in the existing scoped, device-private store. Never put their
// bytes in a synced board or rewrite the grid/order of somebody's own cards.
export function withGuidePhotos(tiles, preferences, identity, boardId) {
  const photos = getPersonalImagePreferencesForIdentity(preferences, identity)
    .filter(item => item.boardId === boardId && isGuidePhoto(item) &&
      !tiles.some(tile => tile.id === item.tileId))
    .map(item => {
      const tile = {
        id: item.tileId,
        boardId,
        image: item.image,
        label: item.labelSnapshot,
        vocalization: item.labelSnapshot,
        pictogramAttribution: item.pictogramAttribution,
        backgroundColor: item.backgroundColor,
        scope: 'device-private'
      };
      return ensureTilePastelBackgroundColor(tile, {
        boardId,
        resolvedLabel: item.labelSnapshot
      });
    });
  if (!photos.length) return tiles;
  const folder = tiles.findIndex(item => item.loadBoard);
  const at = folder < 0 ? tiles.length : folder;
  return [...tiles.slice(0, at), ...photos, ...tiles.slice(at)];
}

export function photoScope() {
  return JSON.stringify([getCommunicationGalleryIdentity(), currentImageOperationEpoch()]);
}

export async function prepareGuidePhoto(file, boardId) {
  if (!boardId || !file || !/^image\/(?:jpeg|png|webp)$/i.test(file.type) ||
      !file.size || file.size > 12 * 1024 * 1024) throw new Error('Invalid photo');
  const scope = photoScope();
  // Re-encode locally, just as the image editor does. Do not keep the
  // original filename or EXIF in the private store.
  const blob = await readAndCompressImage(file, {
    maxWidth: 600, maxHeight: 600, quality: 0.88,
    autoRotate: true, debug: false, mimeType: 'image/png'
  });
  const image = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reader.onabort = reject;
    reader.readAsDataURL(blob);
  });
  if (!isPhoto(image)) throw new Error('Invalid photo');
  requireAvailableImage(await verifyBrowserLocalImage(image));
  if (photoScope() !== scope) throw new Error('Gallery changed');
  return { scope, entry: { boardId, image, tileId: prefix + shortid.generate() } };
}

export function saveGuidePhoto(draft, boardId, label) {
  if (!draft || draft.scope !== photoScope() || !getCommunicationGalleryIdentity()[3] ||
      draft.entry.boardId !== boardId || !label.trim()) return false;
  const entry = draft.entry;
  const read = () => loadPersonalImagePreferences().find(item =>
    item.tileId === entry.tileId && item.boardId === boardId);
  const matches = item => item?.image === entry.image && item.labelSnapshot === label.trim();
  const existing = read();
  if (existing) return draft.scope === photoScope() && matches(existing);
  // The shared collection evicts its tail at capacity. An onboarding add
  // must never remove another card, even one belonging to another profile.
  if (loadAllPersonalImagePreferences().length >= DEFAULT_PERSONAL_IMAGE_PREFERENCE_LIMIT) {
    throw new RangeError('Photo library full');
  }
  entry.labelSnapshot = label.trim();
  entry.backgroundColor = resolveRuntimeTilePastelHex(
    { label: entry.labelSnapshot, boardId },
    { boardId, resolvedLabel: entry.labelSnapshot }
  );
  if (!isGuidePhoto(entry)) return false;
  const saved = savePersonalImagePreference(entry);
  return draft.scope === photoScope() && matches(saved) && matches(read());
}
