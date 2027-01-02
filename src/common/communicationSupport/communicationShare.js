import {
  formatPictogramAttribution,
  getPictogramAttribution
} from './pictogramAttribution';

export const COMMUNICATION_SHARE_CONTRACT_VERSION = 1;
export const RECEIVER_SHARE_CANVAS_WIDTH = 1080;
export const MAX_RECEIVER_SHARE_ITEMS = 40;
export const WECHAT_EXPORT_MAX_CARDS_PER_PAGE = 9;
const NEGATION_SHARE_ITEM_RE = /(?:不要|不想|不能|不会|不用|没有|唔好|唔想|唔要|唔系|唔得|唔|冇|没|别|勿|不)/;
const PURE_NEGATION_LABEL_RE = /^(?:不要|不想|不能|不会|不用|没有|唔好|唔想|唔要|唔系|唔得|唔|冇|没|别|勿|不)$/;

export function isNegatedShareItem(item) {
  if (!item || typeof item !== 'object') return false;
  const label = typeof item.label === 'string' ? item.label.trim() : '';
  return Boolean(label && NEGATION_SHARE_ITEM_RE.test(label));
}

export function paginateReceiverShareItems(
  items,
  maxPerPage = WECHAT_EXPORT_MAX_CARDS_PER_PAGE
) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return [];
  const safeMax = Math.max(
    1,
    Number.isInteger(maxPerPage)
      ? maxPerPage
      : WECHAT_EXPORT_MAX_CARDS_PER_PAGE
  );
  if (list.length <= safeMax) return [list];
  const pages = [];
  let start = 0;
  while (start < list.length) {
    let end = Math.min(list.length, start + safeMax);
    if (
      end < list.length &&
      end - start > 1 &&
      PURE_NEGATION_LABEL_RE.test(String(list[end - 1]?.label || '').trim())
    ) {
      end -= 1;
    }
    pages.push(list.slice(start, end));
    start = end;
  }
  return pages;
}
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
    radius: 0,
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
  const safePageCount = Math.max(1, Number.isInteger(options.pageCount) ? options.pageCount : 1);
  const safePageIndex = Math.min(
    safePageCount - 1,
    Math.max(0, Number.isInteger(options.pageIndex) ? options.pageIndex : 0)
  );
  const safeGlobalOffset = Math.max(
    0,
    Number.isInteger(options.globalIndexOffset) ? options.globalIndexOffset : 0
  );
  const padding = 0;
  const bottomPadding = 2;
  const cardGap = 0;
  const cardRadius = 0;
  const cardLineWidth = 2;
  const cardBorderColor = '#94a3b8';
  const negationBorderColor = '#dc2626';
  const negationBorderWidth = 6;
  const count = document.items.length;
  let negatedCount = 0;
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

  // Optional top large-text original sentence banner (tight & flush with cards)
  if (showHeaderText) {
    const modeTagMap = {
      [RECEIVER_WECHAT_EXPORT_MODES.grid]: '原句 · 自适应宫格版',
      [RECEIVER_WECHAT_EXPORT_MODES.twoCol]: '原句 · 2 列大图版',
      [RECEIVER_WECHAT_EXPORT_MODES.vertical]: '原句 · 单列大图竖图版',
      [RECEIVER_WECHAT_EXPORT_MODES.singleRow]: '原句 · 单行横图版'
    };
    const bannerText = document.speechText || document.title || '图卡沟通';
    const bannerFontSize =
      bannerText.length <= 16 ? 38 : bannerText.length <= 32 ? 34 : 30;
    const bannerMaxChars = isSingleRow
      ? Math.max(18, Math.floor((innerWidth - 32) / bannerFontSize))
      : bannerFontSize >= 38
      ? 25
      : bannerFontSize >= 34
      ? 28
      : 32;
    const bannerLines = measureWrappedLines(bannerText, bannerMaxChars);
    const bannerLineHeight = Math.round(bannerFontSize * 1.18);
    const bannerTopPad = 8;
    const bannerBottomPad = 8;
    const bannerTagHeight = 20;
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
      stroke: cardBorderColor,
      lineWidth: cardLineWidth
    });

    textBlocks.push({
      text: `${modeTagMap[exportMode] || '原句 · 图卡宫格版'}${
        safePageCount > 1 ? ` · 第 ${safePageIndex + 1}/${safePageCount} 页` : ''
      }`,
      x: padding + 14,
      y: cursorY + bannerTopPad + 14,
      font: '700 16px "PingFang SC","Microsoft YaHei",sans-serif',
      color: '#1e5b8a',
      maxWidth: innerWidth - 28,
      align: 'left'
    });

    appendTextLines(textBlocks, bannerLines, {
      x: padding + 14,
      y: cursorY + bannerTopPad + bannerTagHeight + bannerFontSize - 4,
      lineHeight: bannerLineHeight,
      font: `800 ${bannerFontSize}px "PingFang SC","Microsoft YaHei",sans-serif`,
      color: '#0f172a',
      maxWidth: innerWidth - 28,
      align: 'left'
    });

    cursorY += bannerHeight + cardGap;
  }

  const cardsTop = cursorY;

  if (isVertical) {
    if (!showCardLabels) {
      // Pure-image vertical layout: graphic expands flush inside card border.
      const cardHeight = 460;
      const imgPadX = 2;
      const imgPadY = 2;
      document.items.forEach((item, index) => {
        const y = cardsTop + index * (cardHeight + cardGap);
        const isTextOnly =
          item.textOnly === true || (!item.image && !item.video);
        const isAnimated = isAnimatedShareItem(item);
        const isNegated = isNegatedShareItem(item);
        if (isNegated) negatedCount += 1;

        rectangles.push({
          x: padding,
          y,
          width: cardWidth,
          height: cardHeight,
          radius: cardRadius,
          fill: '#ffffff',
          stroke: isNegated ? negationBorderColor : cardBorderColor,
          lineWidth: isNegated ? negationBorderWidth : cardLineWidth,
          isNegated
        });

        if (isNegated) {
          badgeBlocks.push({
            kind: 'negation',
            text: '✕',
            x: padding + 8,
            y: y + 8,
            width: 52,
            height: 52,
            radius: 12,
            fill: '#dc2626',
            stroke: '#ffffff',
            color: '#ffffff',
            slashX1: padding + 6,
            slashY1: y + 66,
            slashX2: padding + 66,
            slashY2: y + 6,
            font: '900 32px "PingFang SC","Microsoft YaHei",sans-serif'
          });
        }

        if (showIndexBadges) {
          badgeBlocks.push({
            kind: 'index',
            text: formatCardIndexBadge(safeGlobalOffset + index),
            x: isNegated ? padding + 66 : padding + 8,
            y: y + 8,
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
            x: padding + cardWidth - 80,
            y: y + 10,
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
      const cardHeight = 236;
      const imageSize = 232;
      document.items.forEach((item, index) => {
        const y = cardsTop + index * (cardHeight + cardGap);
        const imageX = showIndexBadges ? padding + 64 : padding + 2;
        const imageY = y + Math.round((cardHeight - imageSize) / 2);
        const labelX = imageX + imageSize + 20;
        const labelWidth = cardWidth - (imageX - padding) - imageSize - 32;
        const isTextOnly =
          item.textOnly === true || (!item.image && !item.video);
        const isAnimated = isAnimatedShareItem(item);
        const isNegated = isNegatedShareItem(item);
        if (isNegated) negatedCount += 1;
        const labelLines = measureWrappedLines(item.label, 13).slice(0, 2);

        rectangles.push({
          x: padding,
          y,
          width: cardWidth,
          height: cardHeight,
          radius: cardRadius,
          fill: '#ffffff',
          stroke: isNegated ? negationBorderColor : cardBorderColor,
          lineWidth: isNegated ? negationBorderWidth : cardLineWidth,
          isNegated
        });

        if (isNegated) {
          badgeBlocks.push({
            kind: 'negation',
            text: '✕',
            x: padding + 10,
            y: y + 10,
            width: 48,
            height: 48,
            radius: 10,
            fill: '#dc2626',
            stroke: '#ffffff',
            color: '#ffffff',
            slashX1: padding + 6,
            slashY1: y + 64,
            slashX2: padding + 64,
            slashY2: y + 6,
            font: '900 30px "PingFang SC","Microsoft YaHei",sans-serif'
          });
        }

        if (showIndexBadges) {
          badgeBlocks.push({
            kind: 'index',
            text: formatCardIndexBadge(safeGlobalOffset + index),
            x: padding + 10,
            y: isNegated ? y + 66 : y + 10,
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
    const imgPadTop = 2;
    const imgPadBottom = showCardLabels ? 0 : 2;
    const imgPadX = 2;
    const imageHeight = !showCardLabels
      ? isSingle
        ? 580
        : isDouble
        ? 480
        : isWideStrip
        ? Math.min(350, Math.max(220, cardWidth - 4))
        : 340
      : isSingle
      ? 470
      : isDouble
      ? 344
      : isWideStrip
      ? Math.min(286, Math.max(196, cardWidth - 4))
      : 258;
    const labelAreaHeight = !showCardLabels
      ? 0
      : isSingle
      ? 72
      : isDouble
      ? 66
      : 60;
    const cardHeight = imgPadTop + imageHeight + labelAreaHeight + imgPadBottom;
    const labelFontSize = isSingle ? 48 : isDouble ? 42 : isWideStrip ? 30 : 34;
    const labelMaxChars = isSingle ? 15 : isDouble ? 10 : 9;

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
      const isNegated = isNegatedShareItem(item);
      if (isNegated) negatedCount += 1;

      rectangles.push({
        x,
        y,
        width: cardWidth,
        height: cardHeight,
        radius: cardRadius,
        fill: '#ffffff',
        stroke: isNegated ? negationBorderColor : cardBorderColor,
        lineWidth: isNegated ? negationBorderWidth : cardLineWidth,
        isNegated
      });

      const badgeSize = isSingle ? 52 : showCardLabels ? 44 : 42;
      if (isNegated) {
        badgeBlocks.push({
          kind: 'negation',
          text: '✕',
          x: x + 8,
          y: y + 8,
          width: badgeSize,
          height: badgeSize,
          radius: 10,
          fill: '#dc2626',
          stroke: '#ffffff',
          color: '#ffffff',
          slashX1: x + 4,
          slashY1: y + badgeSize + 14,
          slashX2: x + badgeSize + 14,
          slashY2: y + 4,
          font: `900 ${isSingle ? 30 : 26}px "PingFang SC","Microsoft YaHei",sans-serif`
        });
      }

      if (showIndexBadges) {
        badgeBlocks.push({
          kind: 'index',
          text: formatCardIndexBadge(safeGlobalOffset + index),
          x: isNegated ? x + badgeSize + 14 : x + 8,
          y: y + 8,
          width: badgeSize,
          height: badgeSize,
          radius: Math.round(badgeSize / 2),
          fill: '#12497a',
          color: '#ffffff',
          font: `800 ${isSingle ? 30 : 26}px "PingFang SC","Microsoft YaHei",sans-serif`
        });
      }

      if (isAnimated) {
        const badgeW = isSingle ? 74 : 62;
        const badgeH = isSingle ? 34 : 28;
        badgeBlocks.push({
          kind: 'motion',
          text: '动图',
          x: x + cardWidth - badgeW - 8,
          y: y + 8,
          width: badgeW,
          height: badgeH,
          radius: Math.round(badgeH / 2),
          fill: '#e0f2fe',
          stroke: '#0284c7',
          color: '#0369a1',
          font: `700 ${isSingle ? 20 : 17}px "PingFang SC","Microsoft YaHei",sans-serif`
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
        const effectiveFontSize =
          labelLines.length >= 2
            ? Math.min(labelFontSize, isSingle ? 32 : isDouble ? 28 : 24)
            : labelFontSize;
        const lineHeight = Math.round(effectiveFontSize * 1.12);
        const labelCenterY =
          imgY +
          imageHeight +
          (labelAreaHeight - (labelLines.length - 1) * lineHeight) / 2 +
          Math.round(effectiveFontSize * 0.34);

        appendTextLines(textBlocks, labelLines, {
          x: x + cardWidth / 2,
          y: labelCenterY,
          lineHeight,
          font: `800 ${effectiveFontSize}px "PingFang SC","Microsoft YaHei",sans-serif`,
          color: '#0f172a',
          maxWidth: cardWidth - 12,
          align: 'center'
        });
      }
    });

    const rowCount = Math.ceil(count / columns);
    cursorY =
      cardsTop + rowCount * cardHeight + Math.max(0, rowCount - 1) * cardGap;
  }

  // Ultra-thin single-line 12px attribution footnote flush to bottom (total height <= 24px)
  const footnoteFontSize = 12;
  const footnoteBarHeight = 22;
  const footnoteParts = [
    safePageCount > 1
      ? `图语家 · ${safePageIndex + 1}/${safePageCount} 页 · 本页${count}张`
      : `图语家 · 共${count}张`
  ];
  if (document.attributionLines && document.attributionLines.length) {
    footnoteParts.push(`图源：${document.attributionLines.join(' · ')}`);
  }
  const footnoteText = footnoteParts.join(' · ');
  const footnoteBaselineY = cursorY + footnoteBarHeight - bottomPadding - 4;

  textBlocks.push({
    text: footnoteText,
    x: width / 2,
    y: footnoteBaselineY,
    font: `400 ${footnoteFontSize}px "PingFang SC","Microsoft YaHei",sans-serif`,
    color: '#64748b',
    maxWidth: Math.max(120, innerWidth - 12),
    align: 'center'
  });

  return {
    contractVersion: COMMUNICATION_SHARE_CONTRACT_VERSION,
    mode: exportMode,
    showHeaderText,
    showCardLabels,
    showIndexBadges,
    columns,
    itemCount: count,
    negatedCount,
    pageIndex: safePageIndex,
    pageCount: safePageCount,
    width,
    height: Math.ceil(cursorY + footnoteBarHeight),
    background: '#f8fafc',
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

  // Pass 1: fill card & header backgrounds
  layout.rectangles.forEach(rectangle => {
    fillAndStrokeRoundedRect(context, {
      ...rectangle,
      stroke: '',
      lineWidth: 0
    });
  });

  // Pass 2: draw images (or text fallback cards) maximized inside each cell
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

  // Pass 3: stroke crisp grid borders on top (negated cards drawn last so 6px red frame never gets buried)
  const orderedRects = [
    ...layout.rectangles.filter(rect => !rect.isNegated),
    ...layout.rectangles.filter(rect => rect.isNegated)
  ];
  orderedRects.forEach(rectangle => {
    if (!rectangle.stroke || !(rectangle.lineWidth > 0)) return;
    const half = rectangle.lineWidth / 2;
    const left = rectangle.x < half ? half : rectangle.x;
    const top = rectangle.y < half ? half : rectangle.y;
    const right =
      rectangle.x + rectangle.width > layout.width - half
        ? layout.width - half
        : rectangle.x + rectangle.width;
    const bottom =
      rectangle.y + rectangle.height > layout.height - half
        ? layout.height - half
        : rectangle.y + rectangle.height;
    fillAndStrokeRoundedRect(context, {
      x: left,
      y: top,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
      radius: rectangle.radius || 0,
      fill: '',
      stroke: rectangle.stroke,
      lineWidth: rectangle.lineWidth
    });
  });

  // Pass 4: draw text labels, header banner text, and attribution footnote
  layout.textBlocks.forEach(block => {
    context.fillStyle = block.color;
    context.font = block.font;
    context.textAlign = block.align;
    context.fillText(block.text, block.x, block.y, block.maxWidth);
  });

  // Pass 5: draw negation double-coding badges (red ✕ + diagonal slash), circled index badges, and motion pills
  (layout.badgeBlocks || []).forEach(badge => {
    if (
      badge.kind === 'negation' &&
      typeof context.beginPath === 'function' &&
      typeof context.moveTo === 'function' &&
      typeof context.lineTo === 'function' &&
      typeof context.stroke === 'function'
    ) {
      context.beginPath();
      context.moveTo(badge.slashX1, badge.slashY1);
      context.lineTo(badge.slashX2, badge.slashY2);
      context.strokeStyle = badge.fill;
      context.lineWidth = 4;
      context.stroke();
    }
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
      badge.kind === 'index'
        ? Math.round(badge.height * 0.22)
        : badge.kind === 'negation'
        ? Math.round(badge.height * 0.22)
        : 7;
    context.fillText(
      badge.text,
      badge.x + badge.width / 2,
      badge.y + badge.height / 2 + textOffsetY,
      badge.width
    );
  });

  return { loadedImageCount, fallbackTextCount };
}
