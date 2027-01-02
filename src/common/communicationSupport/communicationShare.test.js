import {
  DEFAULT_WECHAT_EXPORT_PREFERENCES,
  MAX_RECEIVER_SHARE_ITEMS,
  RECEIVER_WECHAT_EXPORT_MODES,
  WECHAT_EXPORT_MAX_CARDS_PER_PAGE,
  buildExpressionSharePayload,
  buildReceiverShareDocument,
  buildReceiverShareLayout,
  buildReceiverWechatExportLayout,
  formatCardIndexBadge,
  formatClarificationCandidatesWechatText,
  formatSingleCandidateWechatText,
  getReceiverGridColumns,
  isAnimatedShareItem,
  isNegatedShareItem,
  normalizeWechatExportPreferences,
  paginateReceiverShareItems,
  renderReceiverShareLayout,
  renderReceiverWechatExportLayout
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

  test('N35 preserves long data-URI image sources above 2048 chars and drops oversized sources to placeholder', () => {
    const longDataUri = `data:image/png;base64,${'A'.repeat(2490)}`;
    const oversizedDataUri = `data:image/png;base64,${'B'.repeat(7 * 1024 * 1024 + 16)}`;
    const document = buildReceiverShareDocument([
      { id: 'long-grid', label: '导入图卡', image: longDataUri },
      { id: 'too-big', label: '超大图片', image: oversizedDataUri }
    ]);
    const layout = buildReceiverShareLayout(document);

    expect(document.items[0].image).toBe(longDataUri);
    expect(document.items[0].image.length).toBeGreaterThan(2048);
    expect(layout.imageBlocks[0].source).toBe(longDataUri);
    expect(document.items[1].image).toBe('');
    expect(layout.imageBlocks[1].source).toBe('');
  });

  test('computes adaptive WeChat grid columns, circled badges, and animated detection', () => {
    expect(getReceiverGridColumns(1)).toBe(1);
    expect(getReceiverGridColumns(2)).toBe(2);
    expect(getReceiverGridColumns(3)).toBe(3);
    expect(getReceiverGridColumns(4)).toBe(2);
    expect(getReceiverGridColumns(5)).toBe(3);
    expect(getReceiverGridColumns(6)).toBe(3);
    expect(getReceiverGridColumns(9)).toBe(3);
    expect(getReceiverGridColumns(12)).toBe(3);

    expect(formatCardIndexBadge(0)).toBe('①');
    expect(formatCardIndexBadge(1)).toBe('②');
    expect(formatCardIndexBadge(5)).toBe('⑥');
    expect(formatCardIndexBadge(20)).toBe('21');

    expect(isAnimatedShareItem({ mediaType: 'video', image: '/a.svg' })).toBe(true);
    expect(isAnimatedShareItem({ video: '/a.webm', image: '' })).toBe(true);
    expect(isAnimatedShareItem({ image: '/a.gif' })).toBe(true);
    expect(isAnimatedShareItem({ image: '/a.svg' })).toBe(false);
  });

  test('builds adaptive 6-card grid and single-column vertical WeChat export layouts with badges and text fallback', async () => {
    const items = [
      { id: '1', label: '现在', image: '/symbols/now.svg' },
      { id: '2', label: '喝', image: '/symbols/drink.svg', mediaType: 'video', video: '/symbols/drink.webm' },
      { id: '3', label: '水', image: '/symbols/water.svg' },
      { id: '4', label: '吃药', image: '/symbols/medicine.svg' },
      { id: '5', label: '不舒服', image: '', textOnly: true },
      { id: '6', label: '回家', image: '/symbols/home.svg' }
    ];
    const doc = buildReceiverShareDocument(items, { speechText: '而家饮水食药，唔舒服返屋企' });

    const gridLayout = buildReceiverWechatExportLayout(doc, {
      mode: RECEIVER_WECHAT_EXPORT_MODES.grid
    });
    expect(gridLayout.mode).toBe('grid');
    expect(gridLayout.columns).toBe(3);
    expect(gridLayout.imageBlocks).toHaveLength(6);
    expect(gridLayout.badgeBlocks.filter(b => b.kind === 'index').map(b => b.text)).toEqual([
      '①', '②', '③', '④', '⑤', '⑥'
    ]);
    expect(gridLayout.badgeBlocks.filter(b => b.kind === 'motion')).toHaveLength(1);
    // Row 0 shares y; Row 1 sits below Row 0
    expect(gridLayout.imageBlocks[0].y).toBe(gridLayout.imageBlocks[1].y);
    expect(gridLayout.imageBlocks[3].y).toBeGreaterThan(gridLayout.imageBlocks[0].y);

    const verticalLayout = buildReceiverWechatExportLayout(doc, {
      mode: RECEIVER_WECHAT_EXPORT_MODES.vertical
    });
    expect(verticalLayout.mode).toBe('vertical');
    expect(verticalLayout.columns).toBe(1);
    expect(verticalLayout.height).toBeGreaterThan(gridLayout.height);
    for (let i = 1; i < 6; i += 1) {
      expect(verticalLayout.imageBlocks[i].y).toBeGreaterThan(
        verticalLayout.imageBlocks[i - 1].y
      );
    }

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
    const renderResult = await renderReceiverWechatExportLayout(
      context,
      gridLayout,
      block =>
        block.source === '/symbols/home.svg'
          ? Promise.reject(new Error('network fail'))
          : Promise.resolve({ width: 200, height: 200 })
    );
    expect(renderResult).toEqual({
      loadedImageCount: 4,
      fallbackTextCount: 2
    });
    expect(context.fillText).toHaveBeenCalledWith(
      '不舒服',
      expect.any(Number),
      expect.any(Number),
      expect.any(Number)
    );
    expect(context.fillText).toHaveBeenCalledWith(
      '回家',
      expect.any(Number),
      expect.any(Number),
      expect.any(Number)
    );
  });

  test('supports all 4 WeChat export modes and independent header/label/badge toggles', () => {
    expect(normalizeWechatExportPreferences({ mode: 'invalid' })).toEqual(
      DEFAULT_WECHAT_EXPORT_PREFERENCES
    );
    expect(
      normalizeWechatExportPreferences({
        mode: RECEIVER_WECHAT_EXPORT_MODES.singleRow,
        showHeaderText: false,
        showCardLabels: false,
        showIndexBadges: false
      })
    ).toEqual({
      mode: 'single-row',
      showHeaderText: false,
      showCardLabels: false,
      showIndexBadges: false
    });

    const items = [
      { id: '1', label: '现在', image: '/symbols/now.svg' },
      { id: '2', label: '喝', image: '/symbols/drink.svg', mediaType: 'video', video: '/symbols/drink.webm' },
      { id: '3', label: '水', image: '/symbols/water.svg' },
      { id: '4', label: '吃药', image: '/symbols/medicine.svg' },
      { id: '5', label: '回家', image: '/symbols/home.svg' }
    ];
    const doc = buildReceiverShareDocument(items, { speechText: '而家饮水食药返屋企' });

    const twoCol = buildReceiverWechatExportLayout(doc, {
      mode: RECEIVER_WECHAT_EXPORT_MODES.twoCol
    });
    expect(twoCol.columns).toBe(2);
    expect(twoCol.width).toBe(1080);

    const singleRow = buildReceiverWechatExportLayout(doc, {
      mode: RECEIVER_WECHAT_EXPORT_MODES.singleRow
    });
    expect(singleRow.columns).toBe(5);
    expect(singleRow.width).toBeGreaterThan(1080);
    singleRow.imageBlocks.forEach(block => {
      expect(block.y).toBe(singleRow.imageBlocks[0].y);
    });

    const standardGrid = buildReceiverWechatExportLayout(doc, {
      mode: RECEIVER_WECHAT_EXPORT_MODES.grid,
      showHeaderText: true,
      showCardLabels: true,
      showIndexBadges: true
    });
    const pureGrid = buildReceiverWechatExportLayout(doc, {
      mode: RECEIVER_WECHAT_EXPORT_MODES.grid,
      showHeaderText: false,
      showCardLabels: false,
      showIndexBadges: false
    });
    expect(pureGrid.textBlocks.some(b => b.text === '而家饮水食药返屋企')).toBe(false);
    expect(pureGrid.textBlocks.some(b => b.text === '现在')).toBe(false);
    expect(pureGrid.badgeBlocks.filter(b => b.kind === 'index')).toHaveLength(0);
    expect(pureGrid.badgeBlocks.filter(b => b.kind === 'motion')).toHaveLength(1);
    expect(pureGrid.imageBlocks[0].height).toBeGreaterThan(standardGrid.imageBlocks[0].height);

    const stdVertical = buildReceiverWechatExportLayout(doc, {
      mode: RECEIVER_WECHAT_EXPORT_MODES.vertical,
      showCardLabels: true
    });
    const pureVertical = buildReceiverWechatExportLayout(doc, {
      mode: RECEIVER_WECHAT_EXPORT_MODES.vertical,
      showCardLabels: false
    });
    expect(pureVertical.imageBlocks[0].width).toBeGreaterThan(stdVertical.imageBlocks[0].width);
    expect(pureVertical.imageBlocks[0].height).toBeGreaterThan(stdVertical.imageBlocks[0].height);
    expect(pureVertical.textBlocks.some(b => b.text === '吃药')).toBe(false);
  });

  test('uses flush zero-gap square-corner grid with 2px dividers, maximized pure-image area, and <=24px single-line 12px footnote', () => {
    const mulberryAttribution = {
      provider: 'mulberry',
      originalId: 'drink',
      name: 'Mulberry Symbols',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      author: 'Mulberry Symbols',
      authorUrl: 'https://mulberrysymbols.org/',
      sourceUrl: 'https://mulberrysymbols.org/',
      repoKey: 'mulberry'
    };
    const items = [
      { id: '1', label: '而家', image: '/symbols/now.svg', attribution: mulberryAttribution },
      { id: '2', label: '饮', image: '/symbols/drink.svg', attribution: mulberryAttribution },
      { id: '3', label: '水', image: '/symbols/water.svg', attribution: arasaacAttribution },
      { id: '4', label: '食药', image: '/symbols/medicine.svg', attribution: mulberryAttribution },
      { id: '5', label: '肚痛', image: '/symbols/pain.svg', attribution: mulberryAttribution },
      { id: '6', label: '返屋企', image: '/symbols/home.svg', attribution: mulberryAttribution }
    ];
    const doc = buildReceiverShareDocument(items, {
      speechText: '而家饮水食药肚痛返屋企'
    });

    const pureLayout = buildReceiverWechatExportLayout(doc, {
      mode: RECEIVER_WECHAT_EXPORT_MODES.grid,
      showHeaderText: false,
      showCardLabels: false,
      showIndexBadges: false
    });
    // Zero outer margin, zero card gap, square corners, 2px divider, 2px inner image padding
    expect(pureLayout.rectangles).toHaveLength(6); // no footer capsule box
    expect(pureLayout.rectangles[0].x).toBe(0);
    expect(pureLayout.rectangles[0].y).toBe(0);
    expect(pureLayout.rectangles[0].radius).toBe(0);
    expect(pureLayout.rectangles[0].lineWidth).toBe(2);
    expect(
      pureLayout.rectangles[1].x -
        (pureLayout.rectangles[0].x + pureLayout.rectangles[0].width)
    ).toBe(0);
    expect(
      pureLayout.rectangles[3].y -
        (pureLayout.rectangles[0].y + pureLayout.rectangles[0].height)
    ).toBe(0);
    expect(pureLayout.imageBlocks[0].x - pureLayout.rectangles[0].x).toBe(2);
    expect(pureLayout.imageBlocks[0].y - pureLayout.rectangles[0].y).toBe(2);

    const lastCardBottom = Math.max(
      ...pureLayout.rectangles.map(rect => rect.y + rect.height)
    );
    expect(pureLayout.height - lastCardBottom).toBeLessThanOrEqual(24);
    expect(pureLayout.textBlocks).toHaveLength(1);
    expect(pureLayout.textBlocks[0].font).toContain('12px');
    const footnoteJoined = pureLayout.textBlocks.map(b => b.text).join(' ');
    expect(footnoteJoined).toContain('图语家');
    expect(footnoteJoined).toContain('Mulberry Symbols');
    expect(footnoteJoined).toContain('CC BY-SA 4.0');
    expect(footnoteJoined).toContain('ARASAAC');
    expect(footnoteJoined).toContain('Sergio Palao');
    expect(footnoteJoined).toContain('CC BY-NC-SA 4.0');
    // Graphic area dominates the pure-image export (> 92% of entire PNG)
    const imageArea = pureLayout.imageBlocks.reduce(
      (sum, b) => sum + b.width * b.height,
      0
    );
    expect(imageArea / (pureLayout.width * pureLayout.height)).toBeGreaterThan(
      0.92
    );

    const gridLayout = buildReceiverWechatExportLayout(doc, {
      mode: RECEIVER_WECHAT_EXPORT_MODES.grid,
      showHeaderText: true,
      showCardLabels: true,
      showIndexBadges: true
    });
    // 1 header banner + 6 cards, flush with zero gap and no footer capsule box
    expect(gridLayout.rectangles).toHaveLength(7);
    expect(gridLayout.rectangles[0].radius).toBe(0);
    expect(
      gridLayout.rectangles[1].y -
        (gridLayout.rectangles[0].y + gridLayout.rectangles[0].height)
    ).toBe(0);
    const gridLastCardBottom = Math.max(
      ...gridLayout.rectangles.map(rect => rect.y + rect.height)
    );
    expect(gridLayout.height - gridLastCardBottom).toBeLessThanOrEqual(24);
  });

  test('formats single-sentence and multi-candidate clarification plain text for WeChat', () => {
    expect(formatSingleCandidateWechatText('  我想喝温水。  ')).toBe('我想喝温水。');
    expect(formatSingleCandidateWechatText('   ')).toBe('');

    const clarify = formatClarificationCandidatesWechatText(
      [{ label: '我' }, { label: '水' }, { label: '痛' }],
      ['我想喝水，喉咙痛。', '我喝水时肚子痛。', '请拿水给我，我疼。']
    );
    expect(clarify).toBe(
      [
        '【图语家 · 请帮忙核对意思】',
        '原始点图词：我 · 水 · 痛',
        '可能的意思：',
        '① 我想喝水，喉咙痛。',
        '② 我喝水时肚子痛。',
        '③ 请拿水给我，我疼。'
      ].join('\n')
    );
    expect(formatClarificationCandidatesWechatText([], [])).toBe('');
  });

  test('N02 detects negation keywords and applies 6px red border + ✕ slash double coding', async () => {
    expect(isNegatedShareItem({ label: '不要' })).toBe(true);
    expect(isNegatedShareItem({ label: '没吃饭' })).toBe(true);
    expect(isNegatedShareItem({ label: '别动' })).toBe(true);
    expect(isNegatedShareItem({ label: '唔好' })).toBe(true);
    expect(isNegatedShareItem({ label: '唔想' })).toBe(true);
    expect(isNegatedShareItem({ label: '冇问题' })).toBe(true);
    expect(isNegatedShareItem({ label: '喝水' })).toBe(false);

    const items = [
      { id: '1', label: '不要', image: '/symbols/no.svg' },
      { id: '2', label: '喝水', image: '/symbols/water.svg' }
    ];
    const doc = buildReceiverShareDocument(items, { speechText: '不要喝水' });
    const layout = buildReceiverWechatExportLayout(doc, {
      mode: RECEIVER_WECHAT_EXPORT_MODES.grid,
      showIndexBadges: true
    });
    expect(layout.negatedCount).toBe(1);
    const negatedRect = layout.rectangles.find(r => r.isNegated);
    expect(negatedRect).toMatchObject({ stroke: '#dc2626', lineWidth: 6 });
    const negBadge = layout.badgeBlocks.find(b => b.kind === 'negation');
    expect(negBadge).toMatchObject({ text: '✕', fill: '#dc2626' });
    const firstIndexBadge = layout.badgeBlocks.find(b => b.kind === 'index');
    expect(firstIndexBadge.x).toBeGreaterThan(negBadge.x + negBadge.width);

    const context = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      font: '',
      textAlign: '',
      beginPath: jest.fn(),
      moveTo: jest.fn(),
      lineTo: jest.fn(),
      quadraticCurveTo: jest.fn(),
      closePath: jest.fn(),
      fill: jest.fn(),
      stroke: jest.fn(),
      fillRect: jest.fn(),
      strokeRect: jest.fn(),
      fillText: jest.fn(),
      drawImage: jest.fn()
    };
    await renderReceiverWechatExportLayout(context, layout, () =>
      Promise.resolve({ width: 100, height: 100 })
    );
    expect(context.moveTo).toHaveBeenCalledWith(negBadge.slashX1, negBadge.slashY1);
    expect(context.lineTo).toHaveBeenCalledWith(negBadge.slashX2, negBadge.slashY2);
    expect(context.fillText).toHaveBeenCalledWith(
      '✕',
      expect.any(Number),
      expect.any(Number),
      expect.any(Number)
    );
  });

  test('N02 paginates >9 cards, keeps standalone negation with next action, and stamps page numbers', () => {
    expect(WECHAT_EXPORT_MAX_CARDS_PER_PAGE).toBe(9);
    const items = Array.from({ length: 12 }, (_, idx) => ({
      id: `item-${idx}`,
      label: idx === 8 ? '不要' : `词${idx + 1}`,
      image: `/symbols/item-${idx}.svg`
    }));
    const pages = paginateReceiverShareItems(items);
    expect(pages).toHaveLength(2);
    // Standalone negation at index 8 moves to page 2 alongside its following action
    expect(pages[0]).toHaveLength(8);
    expect(pages[1]).toHaveLength(4);
    expect(pages[1][0].label).toBe('不要');

    const page2Doc = buildReceiverShareDocument(pages[1], { speechText: '测试分页' });
    const page2Layout = buildReceiverWechatExportLayout(page2Doc, {
      mode: RECEIVER_WECHAT_EXPORT_MODES.grid,
      pageIndex: 1,
      pageCount: 2,
      globalIndexOffset: pages[0].length
    });
    expect(page2Layout.textBlocks.some(b => b.text.includes('2/2 页'))).toBe(true);
    expect(
      page2Layout.badgeBlocks.filter(b => b.kind === 'index').map(b => b.text)
    ).toEqual(['⑨', '⑩', '⑪', '⑫']);
  });
});
