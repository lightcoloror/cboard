'use strict';

const { withOfflinePage, readIcon } = require('./check-symbol-transparency.cjs');
const { measureAacThumbnail } = require('./aac-thumbnail.cjs');
const { hasRedCrossOnLightGround } = require('./red-cross-on-light-ground.cjs');

async function rasterBatch(batch) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const results = [];
  for (const { url, svg } of batch) {
    try {
      const issues = [];
      if (svg !== undefined) {
        const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
        if (doc.documentElement.localName !== 'svg' || doc.querySelector('parsererror') ||
            doc.documentElement.namespaceURI !== 'http://www.w3.org/2000/svg') throw new Error('invalid_svg');
        if (doc.getElementsByTagNameNS('*', 'text').length) issues.push('svg_text');
      }
      const image = new Image();
      image.src = url;
      await image.decode();
      const w = image.naturalWidth, h = image.naturalHeight;
      if (!w || !h || Math.max(w, h) > 8192 || w * h > 16777216) throw new Error('invalid_dimensions');
      function pixels(size, white) {
        const scale = size / Math.max(w, h);
        canvas.width = canvas.height = size;
        if (white) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, size, size);
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(image, (size - w * scale) / 2, (size - h * scale) / 2, w * scale, h * scale);
        return ctx.getImageData(0, 0, size, size).data;
      }
      const thumbnail = window.measureAacThumbnail(pixels(60, false));
      if (window.hasRedCrossOnLightGround(pixels(300, true), 300, 300)) issues.push('red_cross');
      results.push({ ...thumbnail, issues: issues.concat(thumbnail.issues) });
    } catch (error) {
      results.push({ issues: ['decode_failed'], detail: error.message });
    }
  }
  return results;
}

async function inspectAssets(files) {
  if (files.size === 0) throw new Error('empty_image_inventory');
  return withOfflinePage(async page => {
    await page.addScriptTag({ content: [measureAacThumbnail, hasRedCrossOnLightGround].map(fn => fn.toString()).join('\n') });
    const entries = [...files.entries()];
    const results = new Map();
    for (let start = 0; start < entries.length; start += 64) {
      const batch = entries.slice(start, start + 64);
      const icons = batch.map(([, file]) => readIcon({ file }));
      const measured = await page.evaluate(rasterBatch, icons);
      if (measured.length !== batch.length) throw new Error('incomplete_raster_batch');
      batch.forEach(([name], index) => results.set(name, measured[index]));
    }
    return results;
  });
}

module.exports = { inspectAssets };
