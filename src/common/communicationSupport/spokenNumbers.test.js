import { extractSpokenNumbers } from './spokenNumbers';

describe('extractSpokenNumbers wet-market Cantonese and Mandarin parsing', () => {
  test('parses Mandarin kuai quotes followed by verbs or modal particles without false filtering', () => {
    expect(extractSpokenNumbers('十二块拿走')).toEqual([
      { value: '12', unit: '元' }
    ]);
    expect(extractSpokenNumbers('十块了')).toEqual([
      { value: '10', unit: '元' }
    ]);
    expect(extractSpokenNumbers('十五块给你')).toEqual([
      { value: '15', unit: '元' }
    ]);
    expect(extractSpokenNumbers('八块卖给你')).toEqual([
      { value: '8', unit: '元' }
    ]);
  });

  test('keeps non-price physical kuai classifiers and noise expressions excluded', () => {
    expect(extractSpokenNumbers('两块豆腐')).toEqual([]);
    expect(extractSpokenNumbers('三块肉')).toEqual([]);
    expect(extractSpokenNumbers('一块手表')).toEqual([]);
    expect(extractSpokenNumbers('两条毛巾')).toEqual([
      { value: '2', unit: '条' }
    ]);
    expect(extractSpokenNumbers('五条毛巾')).toEqual([
      { value: '5', unit: '条' }
    ]);
    expect(extractSpokenNumbers('三个角落')).toEqual([
      { value: '3', unit: '个' }
    ]);
    expect(extractSpokenNumbers('三角形')).toEqual([]);
    expect(extractSpokenNumbers('两只蚊咬')).toEqual([]);
    expect(extractSpokenNumbers('12:30')).toEqual([]);
    expect(extractSpokenNumbers('第3个')).toEqual([]);
    expect(extractSpokenNumbers('8折')).toEqual([]);
    expect(extractSpokenNumbers('-15元')).toEqual([]);
  });

  test('separates half-jin weights from currency when followed by jin or weight units', () => {
    expect(extractSpokenNumbers('一蚊半斤')).toEqual([
      { value: '1', unit: '元' },
      { value: '0.5', unit: '斤' }
    ]);
    expect(extractSpokenNumbers('买两个半斤')).toEqual([
      { value: '2', unit: '个' },
      { value: '0.5', unit: '斤' }
    ]);
    expect(extractSpokenNumbers('两蚊半')).toEqual([
      { value: '2.5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('两个半')).toEqual([
      { value: '2.5', unit: '元' }
    ]);
  });

  test('does not drop trailing 1 jin after colloquial decimal dimes', () => {
    expect(extractSpokenNumbers('八块五一斤')).toEqual([
      { value: '8.5', unit: '元' },
      { value: '1', unit: '斤' }
    ]);
    expect(extractSpokenNumbers('九蚊九一斤')).toEqual([
      { value: '9.9', unit: '元' },
      { value: '1', unit: '斤' }
    ]);
  });

  test('parses standalone dime/cent prices as yuan', () => {
    expect(extractSpokenNumbers('五毫子')).toEqual([
      { value: '0.5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('五毛钱')).toEqual([
      { value: '0.5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('两毛五')).toEqual([
      { value: '0.25', unit: '元' }
    ]);
  });

  test('handles standard Cantonese and Mandarin market quotes and mixed quantities', () => {
    expect(extractSpokenNumbers('十二蚊五')).toEqual([
      { value: '12.5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('廿八蚊')).toEqual([
      { value: '28', unit: '元' }
    ]);
    expect(extractSpokenNumbers('卅五蚊')).toEqual([
      { value: '35', unit: '元' }
    ]);
    expect(extractSpokenNumbers('十蚊三斤')).toEqual([
      { value: '10', unit: '元' },
      { value: '3', unit: '斤' }
    ]);
    expect(extractSpokenNumbers('三斤十蚊')).toEqual([
      { value: '3', unit: '斤' },
      { value: '10', unit: '元' }
    ]);
    expect(extractSpokenNumbers('八蚊鸡')).toEqual([
      { value: '8', unit: '元' }
    ]);
    expect(extractSpokenNumbers('一蚊五毫')).toEqual([
      { value: '1.5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('两蚊零五分')).toEqual([
      { value: '2.05', unit: '元' }
    ]);
    expect(extractSpokenNumbers('总共三十六蚊五')).toEqual([
      { value: '36.5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('¥31.80')).toEqual([
      { value: '31.8', unit: '¥' }
    ]);
    expect(extractSpokenNumbers('一百零五')).toEqual([
      { value: '105', unit: '' }
    ]);
    expect(extractSpokenNumbers('两百八')).toEqual([
      { value: '280', unit: '' }
    ]);
  });

  test('handles Arabic ASR quotes, tael weights, Cantonese counters, omitted cents, half-yuan, and excludes approximate quotes', () => {
    expect(extractSpokenNumbers('10块3斤')).toEqual([
      { value: '10', unit: '元' },
      { value: '3', unit: '斤' }
    ]);
    expect(extractSpokenNumbers('15块05')).toEqual([
      { value: '15.05', unit: '元' }
    ]);
    expect(extractSpokenNumbers('2斤半15蚊')).toEqual([
      { value: '2.5', unit: '斤' },
      { value: '15', unit: '元' }
    ]);
    expect(extractSpokenNumbers('五蚊一两')).toEqual([
      { value: '5', unit: '元' },
      { value: '1', unit: '两' }
    ]);
    expect(extractSpokenNumbers('十蚊三两')).toEqual([
      { value: '10', unit: '元' },
      { value: '3', unit: '两' }
    ]);
    expect(extractSpokenNumbers('十块四两')).toEqual([
      { value: '10', unit: '元' },
      { value: '4', unit: '两' }
    ]);
    expect(extractSpokenNumbers('十蚊一斤二两')).toEqual([
      { value: '10', unit: '元' },
      { value: '1', unit: '斤' },
      { value: '2', unit: '两' }
    ]);
    expect(extractSpokenNumbers('八蚊一扎')).toEqual([
      { value: '8', unit: '元' },
      { value: '1', unit: '扎' }
    ]);
    expect(extractSpokenNumbers('二十蚊三兜')).toEqual([
      { value: '20', unit: '元' },
      { value: '3', unit: '兜' }
    ]);
    expect(extractSpokenNumbers('五块一只')).toEqual([
      { value: '5', unit: '元' },
      { value: '1', unit: '只' }
    ]);
    expect(extractSpokenNumbers('十几蚊')).toEqual([]);
    expect(extractSpokenNumbers('廿几蚊')).toEqual([]);
    expect(extractSpokenNumbers('一块二毛五')).toEqual([
      { value: '1.25', unit: '元' }
    ]);
    expect(extractSpokenNumbers('两块八毛五')).toEqual([
      { value: '2.85', unit: '元' }
    ]);
    expect(extractSpokenNumbers('九块九毛九')).toEqual([
      { value: '9.99', unit: '元' }
    ]);
    expect(extractSpokenNumbers('两蚊零五')).toEqual([
      { value: '2.05', unit: '元' }
    ]);
    expect(extractSpokenNumbers('十块零五')).toEqual([
      { value: '10.05', unit: '元' }
    ]);
    expect(extractSpokenNumbers('半蚊')).toEqual([
      { value: '0.5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('半块钱')).toEqual([
      { value: '0.5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('八文鸡')).toEqual([
      { value: '8', unit: '元' }
    ]);
    expect(extractSpokenNumbers('五豪子')).toEqual([
      { value: '0.5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('一蚊五毫一斤')).toEqual([
      { value: '1.5', unit: '元' },
      { value: '1', unit: '斤' }
    ]);
    expect(extractSpokenNumbers('十八蚊零两毫')).toEqual([
      { value: '18.2', unit: '元' }
    ]);
    expect(extractSpokenNumbers('请问几钱')).toEqual([]);
  });

  test('blocks fuzzy consecutive-number classifiers, supports Cantonese wan/wen homophones, and parses two-digit omitted cents', () => {
    expect(extractSpokenNumbers('十个半。')).toEqual([
      { value: '10.5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('啲滴啲走走走呢两三个年嗰度。')).toEqual([]);
    expect(extractSpokenNumbers('买一两个')).toEqual([]);
    expect(extractSpokenNumbers('三四个苹果')).toEqual([]);
    expect(extractSpokenNumbers('七八斤')).toEqual([]);

    expect(extractSpokenNumbers('七弯半。')).toEqual([
      { value: '7.5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('十二弯八')).toEqual([
      { value: '12.8', unit: '元' }
    ]);
    expect(extractSpokenNumbers('转七弯半')).toEqual([]);
    expect(extractSpokenNumbers('拐个大弯')).toEqual([]);

    expect(extractSpokenNumbers('十五文')).toEqual([
      { value: '15', unit: '元' }
    ]);
    expect(extractSpokenNumbers('五文钱')).toEqual([
      { value: '5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('廿文')).toEqual([{ value: '20', unit: '元' }]);
    expect(extractSpokenNumbers('十二文八')).toEqual([
      { value: '12.8', unit: '元' }
    ]);
    expect(extractSpokenNumbers('中文英文语文作文文件文章文明文化')).toEqual(
      []
    );
    expect(extractSpokenNumbers('三文鱼')).toEqual([]);

    expect(extractSpokenNumbers('1块50')).toEqual([
      { value: '1.5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('10块50')).toEqual([
      { value: '10.5', unit: '元' }
    ]);
    expect(extractSpokenNumbers('12块80')).toEqual([
      { value: '12.8', unit: '元' }
    ]);
    expect(extractSpokenNumbers('10块5个')).toEqual([
      { value: '10', unit: '元' },
      { value: '5', unit: '个' }
    ]);
    expect(extractSpokenNumbers('10块50个')).toEqual([
      { value: '10', unit: '元' },
      { value: '50', unit: '个' }
    ]);
  });
});
