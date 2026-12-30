import {
  IMAGE_TEXT_RECOGNITION_MAX_BYTES,
  IMAGE_TEXT_RECOGNITION_MAX_CHARS,
  IMAGE_TEXT_RECOGNITION_SINGLE_SENTENCE_MAX_CHARS,
  buildImageTextRecognitionNotice,
  inspectImageTextRecognitionDraft,
  normalizeImageTextRecognitionResponse,
  validateImageTextRecognitionFile
} from './imageTextRecognition';

describe('imageTextRecognition', () => {
  test('accepts only bounded OCR image types', () => {
    expect(
      validateImageTextRecognitionFile({
        type: 'image/png',
        size: IMAGE_TEXT_RECOGNITION_MAX_BYTES
      })
    ).toEqual({ valid: true, code: 'valid', message: '' });
    expect(
      validateImageTextRecognitionFile({
        type: 'image/gif',
        size: 10
      }).code
    ).toBe('unsupported_type');
    expect(
      validateImageTextRecognitionFile({
        type: 'image/jpeg',
        size: IMAGE_TEXT_RECOGNITION_MAX_BYTES + 1
      }).code
    ).toBe('file_too_large');
  });

  test('normalizes provider output without claiming that the source was stored', () => {
    expect(
      normalizeImageTextRecognitionResponse({
        text: '  我想\n喝水  ',
        provider: 'cboard-api-ai',
        sourceStored: false
      })
    ).toEqual({
      text: '我想 喝水',
      provider: 'cboard-api-ai',
      sourceStored: false
    });
  });

  test('counts Unicode code points for 79/80/81/120/121 OCR draft boundaries and extracts single-sentence candidates', () => {
    expect(IMAGE_TEXT_RECOGNITION_MAX_CHARS).toBe(120);
    expect(IMAGE_TEXT_RECOGNITION_SINGLE_SENTENCE_MAX_CHARS).toBe(80);

    const emoji121 = '🙂'.repeat(121);
    const normalizedEmoji = normalizeImageTextRecognitionResponse({
      text: emoji121,
      provider: 'synthetic'
    });
    expect(Array.from(normalizedEmoji.text)).toHaveLength(120);

    for (const [len, expectedExceedsMatch, expectedExceededOcr] of [
      [79, false, false],
      [80, false, false],
      [81, true, false],
      [120, true, false],
      [121, true, true]
    ]) {
      const draft = inspectImageTextRecognitionDraft({
        text: '水'.repeat(len)
      });
      expect(draft.charCount).toBe(Math.min(len, 120));
      expect(draft.exceedsMatchLimit).toBe(expectedExceedsMatch);
      expect(draft.exceededOcrLimit).toBe(expectedExceededOcr);
      const notice = buildImageTextRecognitionNotice(draft);
      if (expectedExceedsMatch) {
        expect(notice).toContain('一次说一句（最多 80 字）');
        expect(notice).toContain('120 字');
      } else {
        expect(notice).toBe('识别文字已填入，可继续人工修改后再生成图片序列。');
      }
    }

    const paragraph =
      '请先喝半杯温水。吃完药后安静休息二十分钟，如果还有头晕、胸闷或者任何不舒服，请马上按铃告诉护士和身边的家里人，千万不要自己一个人急着起身下床走动以免不小心摔倒受伤。';
    const paragraphDraft = inspectImageTextRecognitionDraft({
      text: paragraph
    });
    expect(paragraphDraft.exceedsMatchLimit).toBe(true);
    expect(paragraphDraft.sentenceCandidates[0]).toBe('请先喝半杯温水。');
  });
});
