import React, { useEffect, useState } from 'react';
import { createFirstFrameCache } from './animatedTilePlaybackController';

const readTag = (bytes, offset) =>
  String.fromCharCode(...bytes.subarray(offset, offset + 4));

export function mayAnimate(source, mediaType) {
  if (!source || mediaType === 'video') return false;
  return mediaType === 'gif' ||
    /^(?:blob:|data:image\/(?:gif|webp|svg\+xml)[;,])/i.test(source) ||
    /\.(?:gif|webp|svg)(?:[?#]|$)/i.test(source);
}

function skipGifBlocks(bytes, offset) {
  while (offset < bytes.length) {
    const length = bytes[offset++];
    if (!length) return offset;
    offset += length;
  }
  throw new Error('Incomplete GIF');
}

function firstGifFrame(bytes) {
  const paletteSize = flags => flags & 128 ? 3 * (2 << (flags & 7)) : 0;
  let offset = 13 + paletteSize(bytes[10]);
  while (offset < bytes.length) {
    if (bytes[offset] === 0x21) {
      offset = skipGifBlocks(bytes, offset + 2);
    } else if (bytes[offset] === 0x2c) {
      const end = skipGifBlocks(bytes, offset + 11 + paletteSize(bytes[offset + 9]));
      return new Blob([bytes.subarray(0, end), new Uint8Array([0x3b])], { type: 'image/gif' });
    } else {
      break;
    }
  }
  throw new Error('GIF has no readable frame');
}

function webpAnimation(bytes) {
  const view = new DataView(bytes.buffer);
  let canvas;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const tag = readTag(bytes, offset);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    const end = start + size;
    if (end > bytes.length) throw new Error('Incomplete WebP');
    const uint24 = index => bytes[index] | (bytes[index + 1] << 8) | (bytes[index + 2] << 16);
    if (tag === 'VP8X' && size >= 10) {
      canvas = { width: uint24(start + 4) + 1, height: uint24(start + 7) + 1 };
    }
    if (tag === 'ANMF' && size >= 16 && canvas) {
      const payload = bytes.subarray(start + 16, end);
      const header = new Uint8Array(30);
      header.set([82, 73, 70, 70], 0); // RIFF
      new DataView(header.buffer).setUint32(4, 22 + payload.length, true);
      header.set([87, 69, 66, 80, 86, 80, 56, 88, 10], 8); // WEBP VP8X
      header[20] = 16; // Alpha may be present in the frame payload.
      header.set(bytes.subarray(start + 6, start + 12), 24);
      return {
        ...canvas,
        x: uint24(start) * 2,
        y: uint24(start + 3) * 2,
        blob: new Blob([header, payload], { type: 'image/webp' })
      };
    }
    offset = end + (size & 1);
  }
  return null;
}

async function renderFirstFrame(blob, frame) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // Canvas uses the default or first frame when drawing an animated image.
    const width = frame?.width || image.naturalWidth;
    const height = frame?.height || image.naturalHeight;
    const scale = Math.min(1, 800 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d').drawImage(
      image, (frame?.x || 0) * scale, (frame?.y || 0) * scale,
      image.naturalWidth * scale, image.naturalHeight * scale
    );
    return await new Promise((resolve, reject) =>
      canvas.toBlob(still => still ? resolve(still) : reject(new Error('Missing first frame')))
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function inspectImage(source) {
  const response = await fetch(source);
  if (!response.ok) throw new Error('Image unavailable');
  const blob = await response.blob();
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (readTag(bytes, 0) === 'GIF8') {
    return { still: firstGifFrame(bytes) };
  }
  if (readTag(bytes, 0) === 'RIFF' && readTag(bytes, 8) === 'WEBP') {
    const frame = webpAnimation(bytes);
    return frame ? { still: await renderFirstFrame(frame.blob, frame) } : {};
  }
  if (/^image\/(?:png|jpeg|avif|bmp)$/i.test(blob.type)) return {};
  const svg = await blob.text();
  if (/<svg[\s>]/i.test(svg)) {
    // The decoder is an image element, so scripts and external SVG resources stay disabled.
    if (/<(?:[\w-]+:)?(?:animate(?:Motion|Transform|Color)?|set|discard)[\s/>]|(?:^|[\s;{"'])(?:-webkit-)?animation(?:-[\w-]+)?\s*:/i.test(svg)) {
      return { still: await renderFirstFrame(new Blob([blob], { type: 'image/svg+xml' })) };
    }
  }
  return {};
}

const frames = createFirstFrameCache(inspectImage, 128);

export default function useAnimatedTileMedia(source, mediaType) {
  const pending = mayAnimate(source, mediaType);
  const [media, setMedia] = useState(null);
  useEffect(() => {
    if (!pending) return undefined;
    let current = true;
    let url;
    frames.get(source, source).then(({ still }) => {
      if (!current) return;
      url = still && URL.createObjectURL(still);
      setMedia({ source, still: url, animated: Boolean(still) });
    }).catch(() => {
      if (current) setMedia({ source, unavailable: true });
    });
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [source, pending]);
  if (!pending) return { source };
  if (media?.source !== source) return {};
  if (media.unavailable) return { unavailable: true };
  return media.animated ? { source, fixed: media.still, animated: true } : { source };
}

export function StaticFirstImage({ src, alt = '', onError, ...props }) {
  const animatedCandidate = /\.(?:webp|gif)(?:[?#]|$)/i.test(src || '');
  const media = useAnimatedTileMedia(animatedCandidate ? src : null);
  useEffect(() => {
    if (animatedCandidate && media.unavailable && onError) {
      onError({ currentTarget: null });
    }
  }, [animatedCandidate, media.unavailable, onError]);
  if (!animatedCandidate) {
    return <img src={src} alt={alt} onError={onError} {...props} />;
  }
  const displayed = media.animated ? media.fixed : media.source;
  if (!displayed) return null;
  return <img src={displayed} alt={alt} onError={onError} {...props} />;
}
