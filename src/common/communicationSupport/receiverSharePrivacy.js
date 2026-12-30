import {
  AI_GENERATED_PICTOGRAM_LICENSE,
  DEVICE_PRIVATE_PICTOGRAM_PROVIDER,
  getPictogramAttribution,
  normalizePublicPictogramAttribution
} from './pictogramAttribution';

const localImage = /^(?:blob:|data:image\/)/i;
const shareableSource = /^(?:https?:\/\/|\/(?!\/)|data:image\/|blob:)/i;
const permissions = new WeakMap();

function hasPrivateMarker(item) {
  return [item, item.tile].some(value =>
    value && (
      value.personId ||
      value.source === 'user' ||
      value.source === 'device-private' ||
      value.source === DEVICE_PRIVATE_PICTOGRAM_PROVIDER ||
      value.scope === DEVICE_PRIVATE_PICTOGRAM_PROVIDER ||
      value.communicationCategory === DEVICE_PRIVATE_PICTOGRAM_PROVIDER ||
      value.boardId === 'device-private-pictograms' ||
      String(value.id || '').startsWith('device_private_') ||
      [value.source, value.attribution, value.pictogramAttribution].some(
        entry => entry?.provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER
      )
    )
  );
}

export function getReceiverShareImageKind(item) {
  if (item?.textOnly === true) return 'empty';
  const image = typeof item?.image === 'string' ? item.image.trim() : '';
  if (!image) return 'empty';
  const attribution = getPictogramAttribution(item);
  if (
    hasPrivateMarker(item) ||
    attribution?.provider === DEVICE_PRIVATE_PICTOGRAM_PROVIDER
  ) {
    const restricted = attribution?.license === AI_GENERATED_PICTOGRAM_LICENSE ||
      attribution?.sourceUrl.startsWith('device-private://ai-generated/');
    return !restricted && localImage.test(image) ? 'private' : 'hidden';
  }
  if (normalizePublicPictogramAttribution(attribution) && shareableSource.test(image)) {
    return 'public';
  }
  if (attribution && shareableSource.test(image) && !localImage.test(image)) {
    return 'public';
  }
  return 'hidden';
}

export function projectReceiverShareItems(items, selectedIndices = []) {
  if (!Array.isArray(items)) return [];
  return items.map((item, index) => {
    if (!item || typeof item !== 'object') return item;
    const kind = getReceiverShareImageKind(item);
    if (
      kind === 'public' ||
      (kind === 'private' && selectedIndices.includes(index))
    ) {
      return { ...item, image: item.image.trim() };
    }
    // Keep meaning and occurrence order; discard private identifiers and attribution.
    return { label: item.label, image: '' };
  });
}

export function createReceiverSharePermission(items, selectedIndices, destination, isCurrent) {
  const permission = {};
  const selected = selectedIndices
    .filter(index => getReceiverShareImageKind(items[index]) === 'private')
    .map(index => ({ index, item: items[index], image: items[index].image }));
  permissions.set(permission, { items, selected, destination, isCurrent });
  return permission;
}

export function claimReceiverSharePermission(permission, items, destination) {
  const request = permissions.get(permission);
  permissions.delete(permission);
  if (
    !request ||
    !['share', 'download'].includes(destination) ||
    request.items !== items ||
    request.destination !== destination
  ) return null;
  const isCurrent = () =>
    request.isCurrent() &&
    request.selected.every(({ index, item, image }) =>
      items[index] === item &&
      item.image === image &&
      getReceiverShareImageKind(item) === 'private'
    );
  return {
    selectedIndices: request.selected.map(({ index }) => index),
    isCurrent
  };
}
