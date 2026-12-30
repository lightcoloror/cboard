export const IMAGE_TEXT_RECOGNITION_MAX_BYTES = 2 * 1024 * 1024;
export const IMAGE_TEXT_RECOGNITION_MAX_CHARS = 120;
export const IMAGE_TEXT_RECOGNITION_SINGLE_SENTENCE_MAX_CHARS = 80;
export const IMAGE_TEXT_RECOGNITION_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp'
]);

function cleanRecognizedText(rawText) {
  return String(rawText || '')
    .trim()
    .replace(/\s+/g, ' ');
}

function extractShortSentences(text, maxChars = IMAGE_TEXT_RECOGNITION_SINGLE_SENTENCE_MAX_CHARS) {
  const parts = String(text || '')
    .split(/(?<=[。！？!?；;])/u)
    .map(part => part.trim())
    .filter(Boolean);
  const seen = new Set();
  const candidates = [];
  for (const part of parts) {
    const length = Array.from(part).length;
    if (length > 0 && length <= maxChars && part !== text && !seen.has(part)) {
      seen.add(part);
      candidates.push(part);
    }
    if (candidates.length >= 4) break;
  }
  return candidates;
}

export function validateImageTextRecognitionFile(file = {}) {
  const type = String(file.type || '')
    .trim()
    .toLowerCase();
  const size = Number(file.size);

  if (!IMAGE_TEXT_RECOGNITION_TYPES.includes(type)) {
    return {
      valid: false,
      code: 'unsupported_type',
      message: '请选择 JPEG、PNG 或 WebP 图片。'
    };
  }
  if (!Number.isFinite(size) || size <= 0) {
    return {
      valid: false,
      code: 'empty_file',
      message: '没有读取到有效图片。'
    };
  }
  if (size > IMAGE_TEXT_RECOGNITION_MAX_BYTES) {
    return {
      valid: false,
      code: 'file_too_large',
      message: '图片需小于 2 MiB，请压缩或裁剪后重试。'
    };
  }

  return { valid: true, code: 'valid', message: '' };
}

export function normalizeImageTextRecognitionResponse(value = {}) {
  const cleaned = cleanRecognizedText(value.text);
  return {
    text: Array.from(cleaned)
      .slice(0, IMAGE_TEXT_RECOGNITION_MAX_CHARS)
      .join(''),
    provider: String(value.provider || ''),
    sourceStored: Boolean(value.sourceStored)
  };
}

export function inspectImageTextRecognitionDraft(value = {}) {
  const cleaned = cleanRecognizedText(value.text);
  const rawCodePoints = Array.from(cleaned);
  const rawCharCount = rawCodePoints.length;
  const boundedCodePoints = rawCodePoints.slice(
    0,
    IMAGE_TEXT_RECOGNITION_MAX_CHARS
  );
  const text = boundedCodePoints.join('');
  const charCount = boundedCodePoints.length;
  const exceededOcrLimit = rawCharCount > IMAGE_TEXT_RECOGNITION_MAX_CHARS;
  const atOcrLimit = charCount === IMAGE_TEXT_RECOGNITION_MAX_CHARS;
  const exceedsMatchLimit =
    charCount > IMAGE_TEXT_RECOGNITION_SINGLE_SENTENCE_MAX_CHARS;

  return {
    text,
    provider: String(value.provider || ''),
    sourceStored: Boolean(value.sourceStored),
    rawCharCount,
    charCount,
    exceededOcrLimit,
    atOcrLimit,
    exceedsMatchLimit,
    sentenceCandidates: exceedsMatchLimit ? extractShortSentences(text) : []
  };
}

export function buildImageTextRecognitionNotice(draft = {}, copy = {}) {
  const defaultApplied =
    copy.imageOcrApplied ||
    '识别文字已填入，可继续人工修改后再生成图片序列。';
  if (!draft || !draft.text) {
    return copy.imageOcrNoText || '没有识别到文字，请换一张更清晰的图片。';
  }
  if (draft.exceededOcrLimit) {
    return `图片识字最多填入 ${IMAGE_TEXT_RECOGNITION_MAX_CHARS} 字草稿；一次说一句（最多 ${IMAGE_TEXT_RECOGNITION_SINGLE_SENTENCE_MAX_CHARS} 字），请挑出一句或删减后再生成图片序列。`;
  }
  if (draft.atOcrLimit) {
    return `已填入识别文字（${IMAGE_TEXT_RECOGNITION_MAX_CHARS} 字，已达识字上限）；一次说一句（最多 ${IMAGE_TEXT_RECOGNITION_SINGLE_SENTENCE_MAX_CHARS} 字），请挑出一句或删减后再生成图片序列。`;
  }
  if (draft.exceedsMatchLimit) {
    return `已填入识别文字（共 ${draft.charCount} 字，识字上限 ${IMAGE_TEXT_RECOGNITION_MAX_CHARS} 字）；一次说一句（最多 ${IMAGE_TEXT_RECOGNITION_SINGLE_SENTENCE_MAX_CHARS} 字），请挑出一句或删减后再生成图片序列。`;
  }
  return defaultApplied;
}
