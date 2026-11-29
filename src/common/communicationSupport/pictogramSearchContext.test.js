import { isPictogramAllowedInContext } from './pictogramSearchContext';

const clock = { label: '一点整' };
const quantity = { label: '少许' };
const degree = { label: 'slightly' };

test.each([
  ['请说慢一点', [false, false, true]],
  ['下午一点见', [true, false, false]],
  ['加一点盐', [false, true, false]],
  ['一点', [true, true, true]]
])(
  'uses the word position in %s to filter the three different meanings',
  (sourceText, expected) => {
    expect(
      [clock, quantity, degree].map(card =>
        isPictogramAllowedInContext('一点', card, { sourceText })
      )
    ).toEqual(expected);
  }
);

test('uses the preceding descriptive card and rejects a mixed time and degree label', () => {
  const context = {
    prefix: '把台灯调柔和',
    previousTile: { labelKey: 'symbol.descriptive.soft' }
  };
  expect(isPictogramAllowedInContext('一点', degree, context)).toBe(true);
  expect(
    isPictogramAllowedInContext(
      '一点',
      { ...degree, semantics: { sourceLabels: ['一点整'] } },
      context
    )
  ).toBe(false);
});

test('rejects financial assistance for help but preserves the matching meaning for the reverse query', () => {
  const aid = {
    label: 'grants',
    semantics: { sourceLabels: ['aid', 'subsidy'] }
  };
  expect(
    isPictogramAllowedInContext('帮忙', aid, { sourceText: '请帮忙开窗' })
  ).toBe(false);
  expect(
    isPictogramAllowedInContext('补助', aid, { sourceText: '我申请补助' })
  ).toBe(true);
  expect(
    isPictogramAllowedInContext(
      '帮忙',
      { label: 'help' },
      { sourceText: '请帮忙开窗' }
    )
  ).toBe(true);
});
