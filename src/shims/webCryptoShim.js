function getWebCrypto() {
  if (typeof window !== 'undefined' && window.crypto) {
    return window.crypto;
  }
  // eslint-disable-next-line no-restricted-globals
  if (typeof self !== 'undefined' && self.crypto) {
    // eslint-disable-next-line no-restricted-globals
    return self.crypto;
  }
  return null;
}

export function randomFillSync(buffer, offset = 0, size = buffer.length - offset) {
  const webCrypto = getWebCrypto();
  const view = new Uint8Array(
    buffer.buffer,
    buffer.byteOffset + offset,
    size
  );
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    webCrypto.getRandomValues(view);
  } else {
    for (let i = 0; i < view.length; i += 1) {
      view[i] = Math.floor(Math.random() * 256);
    }
  }
  return buffer;
}

export function randomBytes(size) {
  const bytes = new Uint8Array(size);
  return randomFillSync(bytes);
}

export function randomUUID() {
  const webCrypto = getWebCrypto();
  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }
  const bytes = randomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export default {
  randomFillSync,
  randomBytes,
  randomUUID
};
