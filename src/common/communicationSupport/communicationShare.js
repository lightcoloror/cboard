import {
  formatPictogramAttribution,
  getPictogramAttribution
} from './pictogramAttribution';

export const COMMUNICATION_SHARE_CONTRACT_VERSION = 1;
export const RECEIVER_SHARE_CANVAS_WIDTH = 1080;
export const MAX_RECEIVER_SHARE_ITEMS = 40;
export const RECEIVER_WECHAT_EXPORT_MODES = Object.freeze({
  grid: 'grid',
  twoCol: 'two-col',
  vertical: 'vertical',
  singleRow: 'single-row'
});

export const RECEIVER_WECHAT_EXPORT_MODE_OPTIONS = Object.freeze([
  Object.freeze({
    value: RECEIVER_WECHAT_EXPORT_MODES.grid,
    label: '自适应宫格（推荐）'
  }),
  Object.freeze({
    value: RECEIVER_WECHAT_EXPORT_MODES.twoCol,
    label: '2 列大图'
  }),
  Object.freeze({
    value: RECEIVER_WECHAT_EXPORT_MODES.vertical,
    label: '单列大图竖图'
  }),
  Object.freeze({
    value: RECEIVER_WECHAT_EXPORT_MODES.singleRow,
    label: '单行横图'
  })
]);

export const DEFAULT_WECHAT_EXPORT_PREFERENCES = Object.freeze({
  mode: RECEIVER_WECHAT_EXPORT_MODES.grid,
  showHeaderText: true,
  showCardLabels: true,
  showIndexBadges: true
});

const VALID_WECHAT_EXPORT_MODES = new Set(
  Object.values(RECEIVER_WECHAT_EXPORT_MODES)
);

export function normalizeWechatExportPreferences(input) {
  const source = input && typeof input === 'object' ? input : {};
  const mode = VALID_WECHAT_EXPORT_MODES.has(source.mode)
    ? source.mode
    : DEFAULT_WECHAT_EXPORT_PREFERENCES.mode;
  return {
    mode,
    showHeaderText: source.showHeaderText !== false,
    showCardLabels: source.showCardLabels !== false,
    showIndexBadges: source.showIndexBadges !== false
  };
}

const CIRCLED_NUMERALS = [
  '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩',
  '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳'
];

export function formatCardIndexBadge(index) {
  const safeIndex = Number.isInteger(index) && index >= 0 ? index : 0;
  return CIRCLED_NUMERALS[safeIndex] || String(safeIndex + 1);
}

export function getReceiverGridColumns(count) {
  const total = Math.max(0, Number(count) || 0);
  if (total <= 1) return 1;
  if (total <= 3) return total;
  if (total === 4) return 2;
  return 3;
}

export function isAnimatedShareItem(item) {
  if (!item || typeof item !== 'object') return false;
  if (item.mediaType === 'video' || Boolean(item.video)) return true;
  const image = typeof item.image === 'string' ? item.image.trim() : '';
  return /\.(?:gif|apng|webm|mp4)(?:$|[?#])/i.test(image);
}

export const COMMUNICATION_SHARE_TEXT_LIMIT = 240;

export function canShareExpression(text) {
  return typeof text === 'string' &&
    text.replace(/\s+/g, ' ').trim().length <= COMMUNICATION_SHARE_TEXT_LIMIT;
}

// Allow the base64 representation of a 5 MiB imported Gridset image.
const MAX_RECEIVER_SHARE_IMAGE_SOURCE_LENGTH = 7 * 1024 * 1024;
const CANVAS_PADDING = 64;
const CARD_GAP = 24;
const CARD_HEIGHT_SINGLE = 320;
const PURE_PUNCTUATION_PATTERN = /^[\s.,!?;:'"()[\]{}\-_/\\~`@#$%^&*+=<>|，。！？；：、（）【】《》“”‘’—…·～]+$/;

function normalizeText(value, maxLength) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function wrapCommunicationShareText(value, maxCharacters) {
  const text = normalizeText(value, 2000);
  const width = Math.max(1, Number(maxCharacters) || 1);
  const characters = Array.from(text);
  const lines = [];

  for (let index = 0; index < characters.length; index += width) {
    lines.push(characters.slice(index, index + width).join(''));
  }

  return lines;
}

export function buildExpressionSharePayload(sentence) {
  const text = normalizeText(sentence, COMMUNICATION_SHARE_TEXT_LIMIT);
  if (!text) return null;

  return {
    contractVersion: COMMUNICATION_SHARE_CONTRACT_VERSION,
    title: '图语家表达',
    text
  };
}

export function formatSingleCandidateWechatText(sentence) {
  return normalizeText(sentence, COMMUNICATION_SHARE_TEXT_LIMIT);
}

export function formatClarificationCandidatesWechatText(
  originalWords,
  candidates
) {
  const words = (Array.isArray(originalWords) ? originalWords : [originalWords])
    .map(item =>
      typeof item === 'string'
        ? normalizeText(item, 48)
        : normalizeText(item && item.label, 48)
    )
    .filter(Boolean);
  const candidateLines = (Array.isArray(candidates) ? candidates : [])
    .map(item =>
      typeof item === 'string'
        ? normalizeText(item, COMMUNICATION_SHARE_TEXT_LIMIT)
        : normalizeText(item && item.text, COMMUNICATION_SHARE_TEXT_LIMIT)
    )
    .filter(Boolean);
  if (!words.length && !candidateLines.length) return '';

  const lines = ['【图语家 · 请帮忙核对意思】'];
  if (words.length) {
    lines.push(`原始点图词：${words.join(' · ')}`);
  }
  if (candidateLines.length) {
    lines.push('可能的意思：');
    candidateLines.forEach((sentence, index) => {
      lines.push(`${formatCardIndexBadge(index)} ${sentence}`);
    });
  }
  return lines.join('\n');
}

function normalizeReceiverShareItem(item, index) {
  if (!item || typeof item !== 'object') return null;
  const label = normalizeText(item.label, 48);
  const imageSource = typeof item.image === 'string' ? item.image.trim() : '';
  if (!label && !imageSource) return null;
  if (!imageSource && PURE_PUNCTUATION_PATTERN.test(label)) return null;
  // Keep a source intact or render its slot as a placeholder.
  const image =
    imageSource.length <= MAX_RECEIVER_SHARE_IMAGE_SOURCE_LENGTH
      ? imageSource
      : '';
  const attribution = getPictogramAttribution(item);
  const attributionText = formatPictogramAttribution(attribution);
  const videoSource = typeof item.video === 'string' ? item.video.trim() : '';
  const safeVideo =
    videoSource && videoSource.length <= MAX_RECEIVER_SHARE_IMAGE_SOURCE_LENGTH
      ? videoSource
      : '';
  const mediaType =
    typeof item.mediaType === 'string' && item.mediaType.trim()
      ? item.mediaType.trim()
      : '';
  const textOnly = item.textOnly === true || (!image && !safeVideo);

  return {
    id: normalizeText(item.id, 160) || `share-item-${index + 1}`,
    label: label || '未命名图片',
    image,
    ...(safeVideo ? { video: safeVideo } : {}),
    ...(mediaType ? { mediaType } : {}),
    ...(textOnly ? { textOnly: true } : {}),
    attribution,
    attributionText
  };
}

export function buildReceiverShareDocument(
  items,
  { title = '图语家 · 接收理解', speechText = '' } = {}
) {
  const sourceItems = Array.isArray(items) ? items : [];
  if (sourceItems.length > MAX_RECEIVER_SHARE_ITEMS) {
    throw new RangeError(
      `Receiver share supports at most ${MAX_RECEIVER_SHARE_ITEMS} items`
    );
  }

  const normalizedItems = sourceItems
    .map(normalizeReceiverShareItem)
    .filter(Boolean);
  if (!normalizedItems.length) return null;

  const attributionLines = Array.from(
    new Set(normalizedItems.map(item => item.attributionText).filter(Boolean))
  );

  return {
    contractVersion: COMMUNICATION_SHARE_CONTRACT_VERSION,
    title: normalizeText(title, 80) || '图语家 · 接收理解',
    speechText: normalizeText(speechText, COMMUNICATION_SHARE_TEXT_LIMIT),
    items: normalizedItems,
    attributionLines
  };
}

function appendTextLines(
  textBlocks,
  lines,
  { x, y, lineHeight, font, color, maxWidth, align = 'left' }
) {
  lines.forEach((text, index) => {
    textBlocks.push({
      text,
      x,
      y: y + index * lineHeight,
      font,
      color,
      maxWidth,
      align
    });
  });
}

export function buildReceiverShareLayout(document) {
  if (!document || !Array.isArray(document.items) || !document.items.length) {
    return null;
  }

  const width = RECEIVER_SHARE_CANVAS_WIDTH;
  const columns = 1;
  const cardHeight = CARD_HEIGHT_SINGLE;
  const cardWidth =
    (width - CANVAS_PADDING * 2 - CARD_GAP * (columns - 1)) / columns;
  const imageSize = 220;
  const textBlocks = [];
  const imageBlocks = [];
  const rectangles = [];
  let cursorY = CANVAS_PADDING;

  appendTextLines(textBlocks, wrapCommunicationShareText(document.title, 18), {
    x: CANVAS_PADDING,
    y: cursorY + 54,
    lineHeight: 64,
    font: '700 54px sans-serif',
    color: '#153f36',
    maxWidth: width - CANVAS_PADDING * 2
  });
  cursorY +=
    Math.max(1, wrapCommunicationShareText(document.title, 18).length) * 64 +
    20;

  if (document.speechText) {
    const speechLines = wrapCommunicationShareText(
      `照护者原文：${document.speechText}`,
      30
    );
    appendTextLines(textBlocks, speechLines, {
      x: CANVAS_PADDING,
      y: cursorY + 38,
      lineHeight: 46,
      font: '400 36px sans-serif',
      color: '#365b52',
      maxWidth: width - CANVAS_PADDING * 2
    });
    cursorY += speechLines.length * 46 + 24;
  }

  const cardsTop = cursorY;
  document.items.forEach((item, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const x = CANVAS_PADDING + column * (cardWidth + CARD_GAP);
    const y = cardsTop + row * (cardHeight + CARD_GAP);
    const imageX = x + 24;
    const imageY = y + (cardHeight - imageSize) / 2;
    const labelX = imageX + imageSize + 28;
    const labelWidth = cardWidth - imageSize - 80;
    const labelLines = wrapCommunicationShareText(
      item.label,
      columns === 1 ? 14 : 7
    );

    rectangles.push({
      x,
      y,
      width: cardWidth,
      height: cardHeight,
      fill: '#fffdf7',
      stroke: '#cbdad2',
      lineWidth: 3
    });
    imageBlocks.push({
      source: item.image,
      x: imageX,
      y: imageY,
      width: imageSize,
      height: imageSize,
      label: item.label
    });
    textBlocks.push({
      text: String(index + 1).padStart(2, '0'),
      x: labelX,
      y: y + 62,
      font: '700 34px sans-serif',
      color: '#a05b16',
      maxWidth: labelWidth,
      align: 'left'
    });
    appendTextLines(textBlocks, labelLines, {
      x: labelX,
      y: y + 126,
      lineHeight: 58,
      font: '700 48px sans-serif',
      color: '#102f29',
      maxWidth: labelWidth
    });
  });

  const rowCount = Math.ceil(document.items.length / columns);
  cursorY =
    cardsTop + rowCount * cardHeight + Math.max(0, rowCount - 1) * CARD_GAP;
  cursorY += 56;
  textBlocks.push({
    text: '图片来源与许可',
    x: CANVAS_PADDING,
    y: cursorY,
    font: '700 34px sans-serif',
    color: '#153f36',
    maxWidth: width - CANVAS_PADDING * 2,
    align: 'left'
  });
  cursorY += 52;

  const attributionLines = document.attributionLines.length
    ? document.attributionLines
    : ['未提供可验证的图片来源信息，请查看原应用记录。'];
  attributionLines.forEach(line => {
    const wrapped = wrapCommunicationShareText(line, 38);
    appendTextLines(textBlocks, wrapped, {
      x: CANVAS_PADDING,
      y: cursorY,
      lineHeight: 40,
      font: '400 30px sans-serif',
      color: '#526b64',
      maxWidth: width - CANVAS_PADDING * 2
    });
    cursorY += wrapped.length * 40 + 12;
  });

  cursorY += 30;
  textBlocks.push({
    text: '由图语家生成 · 图片顺序与确认时一致',
    x: width / 2,
    y: cursorY,
    font: '400 28px sans-serif',
    color: '#6f817c',
    maxWidth: width - CANVAS_PADDING * 2,
    align: 'center'
  });

  return {
    contractVersion: COMMUNICATION_SHARE_CONTRACT_VERSION,
    width,
    height: Math.ceil(cursorY + CANVAS_PADDING),
    background: '#f4f8f5',
    rectangles,
    imageBlocks,
    textBlocks
  };
}

function drawPlaceholder(context, block) {
  context.fillStyle = '#f3eee5';
  context.fillRect(block.x, block.y, block.width, block.height);
  context.fillStyle = '#9a3412';
  context.font = '700 96px sans-serif';
  context.textAlign = 'center';
  context.fillText(
    '?',
    block.x + block.width / 2,
    block.y + block.height / 2 + 34,
    block.width
  );
}

function getContainedImageRect(image, block) {
  const sourceWidth = Number(image && (image.naturalWidth || image.width));
  const sourceHeight = Number(image && (image.naturalHeight || image.height));
  if (!(sourceWidth > 0) || !(sourceHeight > 0)) {
    return block;
  }

  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = block.width / block.height;
  if (sourceRatio > targetRatio) {
    const height = block.width / sourceRatio;
    return {
      x: block.x,
      y: block.y + (block.height - height) / 2,
      width: block.width,
      height
    };
  }

  const width = block.height * sourceRatio;
  return {
    x: block.x + (block.width - width) / 2,
    y: block.y,
    width,
    height: block.height
  };
}

export async function renderReceiverShareLayout(context, layout, loadImage) {
  if (!context || !layout || typeof loadImage !== 'function') {
    throw new TypeError(
      'A canvas context, layout and image loader are required'
    );
  }

  context.fillStyle = layout.background;
  context.fillRect(0, 0, layout.width, layout.height);

  layout.rectangles.forEach(rectangle => {
    context.fillStyle = rectangle.fill;
    context.fillRect(
      rectangle.x,
      rectangle.y,
      rectangle.width,
      rectangle.height
    );
    context.strokeStyle = rectangle.stroke;
    context.lineWidth = rectangle.lineWidth;
    context.strokeRect(
      rectangle.x,
      rectangle.y,
      rectangle.width,
      rectangle.height
    );
  });

  let loadedImageCount = 0;
  let failedImageCount = 0;
  for (const block of layout.imageBlocks) {
    if (!block.source) {
      failedImageCount += 1;
      drawPlaceholder(context, block);
      continue;
    }

    try {
      const image = await loadImage(block.source);
      const imageRect = getContainedImageRect(image, block);
      context.drawImage(
        image,
        imageRect.x,
        imageRect.y,
        imageRect.width,
        imageRect.height
      );
      loadedImageCount += 1;
    } catch (error) {
      failedImageCount += 1;
      drawPlaceholder(context, block);
    }
  }

  layout.textBlocks.forEach(block => {
    context.fillStyle = block.color;
    context.font = block.font;
    context.textAlign = block.align;
    context.fillText(block.text, block.x, block.y, block.maxWidth);
  });

  return { loadedImageCount, failedImageCount };
}

function measureWrappedLines(text, maxChars) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  return wrapCommunicationShareText(raw, maxChars);
}

function wrapTextByVisualWidth(value, maxUnits) {
  const text = normalizeText(value, 2000);
  if (!text) return [];
  const limit = Math.max(8, Number(maxUnits) || 8);
  const lines = [];
  let current = '';
  let units = 0;

  for (const ch of Array.from(text)) {
    const charUnits = ch.charCodeAt(0) <= 0xff ? 0.56 : 1;
    if (current && units + charUnits > limit) {
      lines.push(current.trimEnd());
      current = ch.trimStart();
      units = current ? charUnits : 0;
    } else {
      current += ch;
      units += charUnits;
    }
  }
  if (current) lines.push(current.trimEnd());
  return lines;
}

function drawRoundedRectPath(context, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  if (
    typeof context.beginPath !== 'function' ||
    typeof context.moveTo !== 'function' ||
    typeof context.quadraticCurveTo !== 'function' ||
    typeof context.lineTo !== 'function' ||
    typeof context.closePath !== 'function'
  ) {
    return false;
  }
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
  return true;
}

function fillAndStrokeRoundedRect(
  context,
  { x, y, width, height, radius = 0, fill, stroke, lineWidth = 0 }
) {
  const usedPath = radius > 0 && drawRoundedRectPath(context, x, y, width, height, radius);
  if (usedPath) {
    if (fill) {
      context.fillStyle = fill;
      if (typeof context.fill === 'function') context.fill();
    }
    if (stroke && lineWidth > 0) {
      context.strokeStyle = stroke;
      context.lineWidth = lineWidth;
      if (typeof context.stroke === 'function') context.stroke();
    }
    return;
  }
  if (fill) {
    context.fillStyle = fill;
    context.fillRect(x, y, width, height);
  }
  if (stroke && lineWidth > 0) {
    context.strokeStyle = stroke;
    context.lineWidth = lineWidth;
    context.strokeRect(x, y, width, height);
  }
}

function drawTextFallbackCard(context, block) {
  fillAndStrokeRoundedRect(context, {
    x: block.x,
    y: block.y,
    width: block.width,
    height: block.height,
    radius: 18,
    fill: '#f1f5f9',
    stroke: '#cbd5e1',
    lineWidth: 2
  });
  const text = String(block.label || '').trim() || '文字卡';
  const maxPerLine = block.width >= 380 ? 6 : block.width >= 260 ? 5 : 4;
  const lines = wrapCommunicationShareText(text, maxPerLine).slice(0, 3);
  const fontSize =
    block.width >= 380 ? 60 : block.width >= 240 ? 48 : 38;
  const lineHeight = Math.round(fontSize * 1.24);
  const totalHeight = lines.length * lineHeight;
  const startY =
    block.y + (block.height - totalHeight) / 2 + fontSize * 0.85;
  context.fillStyle = '#0f172a';
  context.font = `800 ${fontSize}px "PingFang SC","Microsoft YaHei",sans-serif`;
  context.textAlign = 'center';
  lines.forEach((line, idx) => {
    context.fillText(
      line,
      block.x + block.width / 2,
      startY + idx * lineHeight,
      Math.max(40, block.width - 28)
    );
  });
}

export function buildReceiverWechatExportLayout(document, options = {}) {
  if (!document || !Array.isArray(document.items) || !document.items.length) {
    return null;
  }

  const {
    mode: exportMode,
    showHeaderText,
    showCardLabels,
    showIndexBadges
  } = normalizeWechatExportPreferences(options);
  const padding = 14;
  const bottomPadding = 8;
  const cardGap = 10;
  const cardRadius = 18;
  const cardLineWidth = 2;
  const count = document.items.length;
  const isSingleRow = exportMode === RECEIVER_WECHAT_EXPORT_MODES.singleRow;
  const isVertical = exportMode === RECEIVER_WECHAT_EXPORT_MODES.vertical;
  const isTwoCol = exportMode === RECEIVER_WECHAT_EXPORT_MODES.twoCol;
  const columns = isVertical
    ? 1
    : isSingleRow
    ? count
    : isTwoCol
    ? Math.min(2, count)
    : getReceiverGridColumns(count);

  let width = RECEIVER_SHARE_CANVAS_WIDTH;
  if (isSingleRow && count > 4) {
    width = padding * 2 + count * 240 + cardGap * (count - 1);
  }
  const innerWidth = width - padding * 2;
  const cardWidth = Math.floor(
    (innerWidth - cardGap * (columns - 1)) / columns
  );

  const rectangles = [];
  const imageBlocks = [];
  const textBlocks = [];
  const badgeBlocks = [];

  let cursorY = padding;

  // Optional top large-text original sentence banner
  if (showHeaderText) {
    const modeTagMap = {
      [RECEIVER_WECHAT_EXPORT_MODES.grid]: '原句 · 自适应宫格版',
      [RECEIVER_WECHAT_EXPORT_MODES.twoCol]: '原句 · 2 列大图版',
      [RECEIVER_WECHAT_EXPORT_MODES.vertical]: '原句 · 单列大图竖图版',
      [RECEIVER_WECHAT_EXPORT_MODES.singleRow]: '原句 · 单行横图版'
    };
    const bannerText = document.speechText || document.title || '图卡沟通';
    const bannerFontSize =
      bannerText.length <= 16 ? 44 : bannerText.length <= 32 ? 38 : 34;
    const bannerMaxChars = isSingleRow
      ? Math.max(18, Math.floor((innerWidth - 48) / bannerFontSize))
      : bannerFontSize >= 44
      ? 22
      : bannerFontSize >= 38
      ? 25
      : 28;
    const bannerLines = measureWrappedLines(bannerText, bannerMaxChars);
    const bannerLineHeight = Math.round(bannerFontSize * 1.24);
    const bannerTopPad = 14;
    const bannerBottomPad = 14;
    const bannerTagHeight = 26;
    const bannerHeight =
      bannerTopPad +
      bannerTagHeight +
      Math.max(1, bannerLines.length) * bannerLineHeight +
      bannerBottomPad;

    rectangles.push({
      x: padding,
      y: cursorY,
      width: innerWidth,
      height: bannerHeight,
      radius: cardRadius,
      fill: '#ffffff',
      stroke: '#1e5b8a',
      lineWidth: 3
    });

    textBlocks.push({
      text: modeTagMap[exportMode] || '原句 · 图卡宫格版',
      x: padding + 22,
      y: cursorY + bannerTopPad + 18,
      font: '700 20px "PingFang SC","Microsoft YaHei",sans-serif',
      color: '#1e5b8a',
      maxWidth: innerWidth - 44,
      align: 'left'
    });

    appendTextLines(textBlocks, bannerLines, {
      x: padding + 22,
      y: cursorY + bannerTopPad + bannerTagHeight + bannerFontSize - 2,
      lineHeight: bannerLineHeight,
      font: `800 ${bannerFontSize}px "PingFang SC","Microsoft YaHei",sans-serif`,
      color: '#0f172a',
      maxWidth: innerWidth - 44,
      align: 'left'
    });

    cursorY += bannerHeight + cardGap;
  }

  const cardsTop = cursorY;

  if (isVertical) {
    if (!showCardLabels) {
      // Pure-image vertical layout: graphic expands to occupy almost the full card.
      const cardHeight = 460;
      const imgPadX = 8;
      const imgPadY = 8;
      document.items.forEach((item, index) => {
        const y = cardsTop + index * (cardHeight + cardGap);
        const isTextOnly =
          item.textOnly === true || (!item.image && !item.video);
        const isAnimated = isAnimatedShareItem(item);

        rectangles.push({
          x: padding,
          y,
          width: cardWidth,
          height: cardHeight,
          radius: cardRadius,
          fill: '#ffffff',
          stroke: '#94a3b8',
          lineWidth: cardLineWidth
        });

        if (showIndexBadges) {
          badgeBlocks.push({
            kind: 'index',
            text: formatCardIndexBadge(index),
            x: padding + 10,
            y: y + 10,
            width: 52,
            height: 52,
            radius: 26,
            fill: '#12497a',
            color: '#ffffff',
            font: '800 32px "PingFang SC","Microsoft YaHei",sans-serif'
          });
        }

        if (isAnimated) {
          badgeBlocks.push({
            kind: 'motion',
            text: '动图',
            x: padding + cardWidth - 84,
            y: y + 12,
            width: 68,
            height: 34,
            radius: 17,
            fill: '#e0f2fe',
            stroke: '#0284c7',
            color: '#0369a1',
            font: '700 20px "PingFang SC","Microsoft YaHei",sans-serif'
          });
        }

        imageBlocks.push({
          source: item.image,
          videoSource: item.video || '',
          isAnimated,
          isTextOnly,
          x: padding + imgPadX,
          y: y + imgPadY,
          width: cardWidth - imgPadX * 2,
          height: cardHeight - imgPadY * 2,
          label: item.label
        });
      });

      cursorY =
        cardsTop + count * cardHeight + Math.max(0, count - 1) * cardGap;
    } else {
      const cardHeight = 248;
      const imageSize = 220;
      document.items.forEach((item, index) => {
        const y = cardsTop + index * (cardHeight + cardGap);
        const imageX = showIndexBadges ? padding + 76 : padding + 14;
        const imageY = y + Math.round((cardHeight - imageSize) / 2);
        const labelX = imageX + imageSize + 24;
        const labelWidth = cardWidth - (imageX - padding) - imageSize - 40;
        const isTextOnly =
          item.textOnly === true || (!item.image && !item.video);
        const isAnimated = isAnimatedShareItem(item);
        const labelLines = measureWrappedLines(item.label, 13).slice(0, 2);

        rectangles.push({
          x: padding,
          y,
          width: cardWidth,
          height: cardHeight,
          radius: cardRadius,
          fill: '#ffffff',
          stroke: '#94a3b8',
          lineWidth: cardLineWidth
        });

        if (showIndexBadges) {
          badgeBlocks.push({
            kind: 'index',
            text: formatCardIndexBadge(index),
            x: padding + 10,
            y: y + 10,
            width: 50,
            height: 50,
            radius: 25,
            fill: '#12497a',
            color: '#ffffff',
            font: '800 30px "PingFang SC","Microsoft YaHei",sans-serif'
          });
        }

        if (isAnimated) {
          badgeBlocks.push({
            kind: 'motion',
            text: '动图',
            x: padding + cardWidth - 84,
            y: y + 12,
            width: 68,
            height: 34,
            radius: 17,
            fill: '#e0f2fe',
            stroke: '#0284c7',
            color: '#0369a1',
            font: '700 20px "PingFang SC","Microsoft YaHei",sans-serif'
          });
        }

        imageBlocks.push({
          source: item.image,
          videoSource: item.video || '',
          isAnimated,
          isTextOnly,
          x: imageX,
          y: imageY,
          width: imageSize,
          height: imageSize,
          label: item.label
        });

        const textStartY =
          labelLines.length === 1 ? y + Math.round(cardHeight / 2) + 18 : y + 100;
        appendTextLines(textBlocks, labelLines, {
          x: labelX,
          y: textStartY,
          lineHeight: 64,
          font: '800 52px "PingFang SC","Microsoft YaHei",sans-serif',
          color: '#0f172a',
          maxWidth: labelWidth,
          align: 'left'
        });
      });

      cursorY =
        cardsTop + count * cardHeight + Math.max(0, count - 1) * cardGap;
    }
  } else {
    const isSingle = columns === 1;
    const isDouble = columns === 2;
    const isWideStrip = isSingleRow && columns >= 4;
    const imgPadTop = showCardLabels
      ? showIndexBadges
        ? 22
        : 10
      : showIndexBadges
      ? 8
      : 6;
    const imgPadBottom = showCardLabels ? 0 : 6;
    const imgPadX = showCardLabels
      ? isSingle
        ? 20
        : isWideStrip
        ? 10
        : 12
      : isSingle
      ? 8
      : 6;
    const imageHeight = !showCardLabels
      ? isSingle
        ? 560
        : isDouble
        ? 460
        : isWideStrip
        ? Math.min(340, Math.max(220, cardWidth - 12))
        : 324
      : isSingle
      ? 460
      : isDouble
      ? 330
      : isWideStrip
      ? Math.min(280, Math.max(190, cardWidth - 20))
      : 238;
    const labelAreaHeight = !showCardLabels
      ? 0
      : isSingle
      ? 92
      : isDouble
      ? 84
      : 72;
    const cardHeight = imgPadTop + imageHeight + labelAreaHeight + imgPadBottom;
    const labelFontSize = isSingle ? 52 : isDouble ? 44 : isWideStrip ? 32 : 36;
    const labelMaxChars = isSingle ? 15 : isDouble ? 10 : 8;

    document.items.forEach((item, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = padding + column * (cardWidth + cardGap);
      const y = cardsTop + row * (cardHeight + cardGap);
      const imgWidth = cardWidth - imgPadX * 2;
      const imgX = x + imgPadX;
      const imgY = y + imgPadTop;
      const isTextOnly = item.textOnly === true || (!item.image && !item.video);
      const isAnimated = isAnimatedShareItem(item);

      rectangles.push({
        x,
        y,
        width: cardWidth,
        height: cardHeight,
        radius: cardRadius,
        fill: '#ffffff',
        stroke: '#94a3b8',
        lineWidth: cardLineWidth
      });

      if (showIndexBadges) {
        const badgeSize = isSingle ? 54 : showCardLabels ? 46 : 44;
        badgeBlocks.push({
          kind: 'index',
          text: formatCardIndexBadge(index),
          x: x + 8,
          y: y + 8,
          width: badgeSize,
          height: badgeSize,
          radius: Math.round(badgeSize / 2),
          fill: '#12497a',
          color: '#ffffff',
          font: `800 ${isSingle ? 32 : 27}px "PingFang SC","Microsoft YaHei",sans-serif`
        });
      }

      if (isAnimated) {
        const badgeW = isSingle ? 76 : 64;
        const badgeH = isSingle ? 36 : 30;
        badgeBlocks.push({
          kind: 'motion',
          text: '动图',
          x: x + cardWidth - badgeW - 8,
          y: y + 10,
          width: badgeW,
          height: badgeH,
          radius: Math.round(badgeH / 2),
          fill: '#e0f2fe',
          stroke: '#0284c7',
          color: '#0369a1',
          font: `700 ${isSingle ? 22 : 18}px "PingFang SC","Microsoft YaHei",sans-serif`
        });
      }

      imageBlocks.push({
        source: item.image,
        videoSource: item.video || '',
        isAnimated,
        isTextOnly,
        x: imgX,
        y: imgY,
        width: imgWidth,
        height: imageHeight,
        label: item.label
      });

      if (showCardLabels) {
        const labelLines = measureWrappedLines(item.label, labelMaxChars).slice(
          0,
          2
        );
        const lineHeight = Math.round(labelFontSize * 1.15);
        const labelCenterY =
          imgY +
          imageHeight +
          (labelAreaHeight - (labelLines.length - 1) * lineHeight) / 2 +
          Math.round(labelFontSize * 0.34);

        appendTextLines(textBlocks, labelLines, {
          x: x + cardWidth / 2,
          y: labelCenterY,
          lineHeight,
          font: `800 ${labelFontSize}px "PingFang SC","Microsoft YaHei",sans-serif`,
          color: '#0f172a',
          maxWidth: cardWidth - 16,
          align: 'center'
        });
      }
    });

    const rowCount = Math.ceil(count / columns);
    cursorY =
      cardsTop + rowCount * cardHeight + Math.max(0, rowCount - 1) * cardGap;
  }

  // Ultra-compact bottom footnote: no capsule box, minimal height, full legal attribution
  const footnoteFontSize = 13;
  const footnoteLineHeight = 16;
  const footnoteTopGap = 10;
  const footnoteParts = [`图语家 · 共${count}张`];
  if (document.attributionLines && document.attributionLines.length) {
    footnoteParts.push(`图源：${document.attributionLines.join(' · ')}`);
  }
  const footnoteText = footnoteParts.join(' · ');
  const footnoteMaxUnits = Math.max(
    36,
    Math.floor((innerWidth - 8) / (footnoteFontSize + 0.5))
  );
  const footnoteLines = wrapTextByVisualWidth(footnoteText, footnoteMaxUnits);
  const footnoteStartY = cursorY + footnoteTopGap + footnoteFontSize - 1;

  appendTextLines(textBlocks, footnoteLines, {
    x: width / 2,
    y: footnoteStartY,
    lineHeight: footnoteLineHeight,
    font: `400 ${footnoteFontSize}px "PingFang SC","Microsoft YaHei",sans-serif`,
    color: '#94a3b8',
    maxWidth: innerWidth,
    align: 'center'
  });

  const footnoteBottomY =
    footnoteStartY +
    Math.max(0, footnoteLines.length - 1) * footnoteLineHeight +
    4;

  return {
    contractVersion: COMMUNICATION_SHARE_CONTRACT_VERSION,
    mode: exportMode,
    showHeaderText,
    showCardLabels,
    showIndexBadges,
    columns,
    itemCount: count,
    width,
    height: Math.ceil(footnoteBottomY + bottomPadding),
    background: '#f2f6fa',
    rectangles,
    imageBlocks,
    textBlocks,
    badgeBlocks
  };
}

export async function renderReceiverWechatExportLayout(
  context,
  layout,
  loadMedia
) {
  if (!context || !layout || typeof loadMedia !== 'function') {
    throw new TypeError(
      'A canvas context, layout and media loader are required'
    );
  }

  context.fillStyle = layout.background;
  context.fillRect(0, 0, layout.width, layout.height);

  layout.rectangles.forEach(rectangle => {
    fillAndStrokeRoundedRect(context, rectangle);
  });

  let loadedImageCount = 0;
  let fallbackTextCount = 0;
  for (const block of layout.imageBlocks) {
    if (block.isTextOnly || (!block.source && !block.videoSource)) {
      fallbackTextCount += 1;
      drawTextFallbackCard(context, block);
      continue;
    }

    try {
      const drawable = await loadMedia(block);
      if (!drawable) {
        fallbackTextCount += 1;
        drawTextFallbackCard(context, block);
        continue;
      }
      const imageRect = getContainedImageRect(drawable, block);
      context.drawImage(
        drawable,
        imageRect.x,
        imageRect.y,
        imageRect.width,
        imageRect.height
      );
      loadedImageCount += 1;
    } catch (error) {
      fallbackTextCount += 1;
      drawTextFallbackCard(context, block);
    }
  }

  layout.textBlocks.forEach(block => {
    context.fillStyle = block.color;
    context.font = block.font;
    context.textAlign = block.align;
    context.fillText(block.text, block.x, block.y, block.maxWidth);
  });

  (layout.badgeBlocks || []).forEach(badge => {
    fillAndStrokeRoundedRect(context, {
      x: badge.x,
      y: badge.y,
      width: badge.width,
      height: badge.height,
      radius: badge.radius,
      fill: badge.fill,
      stroke: badge.stroke,
      lineWidth: badge.stroke ? 2 : 0
    });
    context.fillStyle = badge.color;
    context.font = badge.font;
    context.textAlign = 'center';
    const textOffsetY =
      badge.kind === 'index' ? Math.round(badge.height * 0.22) : 7;
    context.fillText(
      badge.text,
      badge.x + badge.width / 2,
      badge.y + badge.height / 2 + textOffsetY,
      badge.width
    );
  });

  return { loadedImageCount, fallbackTextCount };
}
