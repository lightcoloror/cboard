import {
  MAX_RECEIVER_SHARE_ITEMS,
  buildExpressionSharePayload,
  buildReceiverShareDocument,
  buildReceiverShareLayout,
  renderReceiverShareLayout
} from './communicationShare';

const arasaacAttribution = {
  provider: 'arasaac',
  originalId: 'water',
  name: 'ARASAAC',
  license: 'CC BY-NC-SA 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
  author: 'Sergio Palao',
  authorUrl: 'https://arasaac.org/',
  sourceUrl: 'https://arasaac.org/',
  repoKey: 'arasaac'
};

describe('communication sharing core', () => {
  test('draws cup artwork and a withdrawal marker without loading withdrawn media', async () => {
    const layout = buildReceiverShareLayout(buildReceiverShareDocument([
      { label: '杯', textOnly: true },
      { label: '热水', retracted: true, image: '/hot.svg', attribution: arasaacAttribution },
      { label: '杯', textOnly: true },
      { label: '冷水', image: '/cold.svg' }
    ], { speechText: '我要一杯〔已撤回〕，不是，要一杯冷水。' }));
    const context = {
      fillRect: jest.fn(), strokeRect: jest.fn(), drawImage: jest.fn(), fillText: jest.fn()
    };
    const loadImage = jest.fn(async source => ({ source, width: 10, height: 10 }));
    const result = await renderReceiverShareLayout(context, layout, loadImage);
    expect(result).toEqual({ loadedImageCount: 3, failedImageCount: 0 });
    expect(loadImage.mock.calls.map(([source]) => source)).toEqual([
      '/symbols/mulberry/mug_2.svg', '/symbols/mulberry/mug_2.svg', '/cold.svg'
    ]);
    const text = context.fillText.mock.calls.map(([value]) => value).join('');
    expect(text).toContain('不是');
    expect(text).toMatch(/Mulberry Symbols/);
    expect(text).not.toMatch(/热水|\?|ARASAAC/);
  });
  test('normalizes a selected expression into a bounded text payload', () => {
    expect(buildExpressionSharePayload('  我想喝水。  ')).toEqual({
      contractVersion: 1,
      title: '图语家表达',
      text: '我想喝水。'
    });
    expect(buildExpressionSharePayload('')).toBeNull();
  });

  test('builds a sequence-preserving mobile layout with attribution', () => {
    const document = buildReceiverShareDocument(
      [
        {
          id: 'want',
          label: '想',
          image: '/want.png'
        },
        {
          id: 'water',
          label: '水',
          image: '/water.png',
          attribution: arasaacAttribution
        }
      ],
      { speechText: '我想喝水' }
    );
    const layout = buildReceiverShareLayout(document);

    expect(document.items.map(item => item.id)).toEqual(['want', 'water']);
    expect(document.attributionLines).toContain(
      'ARASAAC · 作者：Sergio Palao · CC BY-NC-SA 4.0'
    );
    expect(layout.width).toBe(1080);
    expect(layout.height).toBeGreaterThan(900);
    expect(layout.imageBlocks.map(block => block.source)).toEqual([
      '/want.png',
      '/water.png'
    ]);
    expect(layout.textBlocks.map(block => block.text)).toEqual(
      expect.arrayContaining(['01', '02', '图片来源与许可'])
    );
  });

  test('keeps a single continuous vertical column for longer sequences without changing order', () => {
    const items = Array.from({ length: 6 }, (_, index) => ({
      id: `tile-${index}`,
      label: `图片${index + 1}`,
      image: `/tile-${index}.png`
    }));
    const layout = buildReceiverShareLayout(buildReceiverShareDocument(items));

    expect(layout.imageBlocks.map(block => block.source)).toEqual(
      items.map(item => item.image)
    );
    layout.imageBlocks.forEach((block, index) => {
      expect(block.x).toBe(layout.imageBlocks[0].x);
      if (index > 0) {
        expect(block.y).toBeGreaterThan(layout.imageBlocks[index - 1].y);
      }
    });
  });

  test('skips pure punctuation items without images so shared strips have no question-mark cards', () => {
    const doc = buildReceiverShareDocument(
      [
        { id: 'hot', label: '热水', image: '/hot.svg' },
        { id: 'comma', label: '，', image: '' },
        { id: 'cold', label: '冷水', image: '/cold.svg' },
        { id: 'period', label: '。', image: '' }
      ],
      { speechText: '热水，冷水。' }
    );
    const layout = buildReceiverShareLayout(doc);

    expect(doc.items.map(item => item.label)).toEqual(['热水', '冷水']);
    expect(layout.imageBlocks.map(block => block.source)).toEqual([
      '/hot.svg',
      '/cold.svg'
    ]);
    expect(layout.textBlocks.map(block => block.text)).toEqual(
      expect.arrayContaining(['01', '02'])
    );
    expect(layout.textBlocks.map(block => block.text)).not.toContain('03');
  });

  test('rejects oversized sequences instead of silently dropping pictures', () => {
    const items = Array.from(
      { length: MAX_RECEIVER_SHARE_ITEMS + 1 },
      (_, index) => ({
        id: `tile-${index}`,
        label: `图片${index}`,
        image: `/tile-${index}.png`
      })
    );

    expect(() => buildReceiverShareDocument(items)).toThrow(RangeError);
  });

  test('draws every available image and keeps a placeholder on load failure', async () => {
    const layout = buildReceiverShareLayout(
      buildReceiverShareDocument([
        { id: 'ok', label: '正常', image: '/ok.png' },
        { id: 'missing', label: '缺图', image: '/missing.png' }
      ])
    );
    const context = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      font: '',
      textAlign: '',
      fillRect: jest.fn(),
      strokeRect: jest.fn(),
      fillText: jest.fn(),
      drawImage: jest.fn()
    };
    const result = await renderReceiverShareLayout(context, layout, source =>
      source === '/ok.png'
        ? Promise.resolve({ source })
        : Promise.reject(new Error('missing'))
    );

    expect(result).toEqual({
      loadedImageCount: 1,
      failedImageCount: 1
    });
    expect(context.drawImage).toHaveBeenCalledTimes(1);
    expect(context.fillText).toHaveBeenCalledWith(
      '?',
      expect.any(Number),
      expect.any(Number),
      expect.any(Number)
    );
  });

  test('keeps non-square pictures inside their image blocks without stretching', async () => {
    const layout = buildReceiverShareLayout(
      buildReceiverShareDocument([
        { id: 'photo', label: '个人照片', image: '/photo.png' }
      ])
    );
    const block = layout.imageBlocks[0];
    const context = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      font: '',
      textAlign: '',
      fillRect: jest.fn(),
      strokeRect: jest.fn(),
      fillText: jest.fn(),
      drawImage: jest.fn()
    };
    const image = { width: 400, height: 200 };

    await renderReceiverShareLayout(context, layout, () =>
      Promise.resolve(image)
    );

    expect(context.drawImage).toHaveBeenCalledWith(
      image,
      block.x,
      block.y + block.height / 4,
      block.width,
      block.height / 2
    );
  });
});
