import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import CandidateSentencesDialog, {
  buildCandidateSentenceBatch
} from '../CandidateSentencesDialog';
import FullScreenSentenceDialog from '../FullScreenSentenceDialog';

const cards = labels => labels.map((label, i) => ({
  id: 'picked-' + i, image: '/local/' + i + '.png', label
}));

it('shows candidate-specific time, polarity, question, action and object pictures in both views', () => {
  const symbols = cards(['我', '水']);
  const candidates = ['我今天喝水。', '我明天不喝水吗？', '我递茶。', '我不要水。', '我没有水。', '我想喝水。'].map((text, index) => ({
    id: String(index), text, tokens: symbols, tag: '待核对'
  }));
  const signature = node => Array.from(
    node.getDOMNode().querySelectorAll('img, svg[data-patient-icon]'),
    visual => visual.getAttribute('src') || visual.dataset.patientIcon
  );
  const expected = [
    expect.arrayContaining(['/symbols/mulberry/today.svg', '/symbols/mulberry/drink_,_to.svg']),
    expect.arrayContaining(['/symbols/mulberry/tomorrow.svg', '/symbols/tuyujia/forbid.svg',
      '/symbols/mulberry/drink_,_to.svg', '/symbols/tuyujia/question.svg']),
    expect.arrayContaining(['/symbols/mulberry/give_,_to.svg', '/symbols/mulberry/tea.svg']),
    expect.arrayContaining(['/symbols/tuyujia/dont-want.svg', '/local/1.png']),
    expect.arrayContaining(['/symbols/tuyujia/search-missing.svg', '/local/1.png']),
    expect.arrayContaining(['/symbols/arasaac/picinterpreter-care/37207.png'])
  ];
  const dialog = mount(<CandidateSentencesDialog open symbols={symbols} candidates={candidates} />);
  try {
    expect(dialog.find('.ExpressImeCandCard .ExpressImeCandOrigChips').map(signature)).toEqual(expected);
    expect(candidates[0].tokens).toBe(symbols);
  } finally {
    dialog.unmount();
  }
  const full = mount(<FullScreenSentenceDialog open mode="candidate" symbols={symbols} candidates={candidates} />);
  try {
    expected.forEach((visuals, initialIndex) => {
      full.setProps({ initialIndex });
      expect(signature(full.find('.ExpressImeShowCards'))).toEqual(visuals);
    });
  } finally {
    full.unmount();
  }
});

it.each([false, true])('keeps the two phone verbs visually distinct, fewer choices %s', fewerCandidates => {
  const original = cards(['我', '手机']);
  for (const batch of [0, 1]) {
    const choices = buildCandidateSentenceBatch(original, batch, { fewerCandidates });
    const pick = sentence => choices.find(item => item.text === sentence);
    const grab = pick('我拿手机。');
    const call = pick('我打电话。');
    expect(grab.pictureChoice.map(t => t.label)).toEqual(['我', '拿', '手机']);
    expect(call.pictureChoice.map(t => t.label)).toEqual(['我', '打电话', '手机']);
    expect(call.pictureChoice[1].image).not.toBe(grab.pictureChoice[1].image);
    expect(grab.tokens).toEqual(original);
    expect(call.tokens).toEqual(original);
  }
  expect(original).toEqual(cards(['我', '手机']));
});

it('does not insert a reviewed action into different or text-only selections', () => {
  const text = cards(['我', '手机']);
  text[1].textOnly = true;
  for (const seq of [text, cards(['手机', '我']), cards(['我', '不', '手机']), cards(['停止', '骑自行车'])]) {
    expect(buildCandidateSentenceBatch(seq).some(item => item.pictureChoice)).toBe(false);
  }
});

it('offers stopping and finishing as separate proposals without replacing the selected cards', () => {
  const original = cards(['停止', '骑自行车', '去洗澡', '喝牛奶']);
  const choices = buildCandidateSentenceBatch(original);
  expect(choices.map(c => c.text)).toEqual([
    '现在停止骑自行车，再去洗澡，再喝牛奶。',
    '先骑完自行车，再去洗澡，再喝牛奶。'
  ]);
  expect(choices[0].pictureChoice[0].image).not.toBe(choices[1].pictureChoice[0].image);
  choices.forEach(item => {
    expect(item.tokens).toEqual(original);
    expect(item.pictureChoice.slice(1)).toEqual(original.slice(1));
  });
});

it('requires a fresh, silent picture choice before confirming its meaning', () => {
  const symbols = cards(['我', '手机']);
  const candidates = buildCandidateSentenceBatch(symbols);
  const audition = jest.fn();
  const confirm = jest.fn();
  const view = mount(
    <CandidateSentencesDialog open symbols={symbols} candidates={candidates}
      onConfirmCandidate={confirm} onAuditionCandidate={audition} />
  );
  try {
    const pick = i => document.querySelectorAll('button.ExpressImeCandChoice')[i];
    const accept = i => document.querySelectorAll('button.ExpressImeCandAct--yes')[i];
    expect(pick(0).getAttribute('aria-pressed')).toBe('false');
    expect(accept(0).disabled).toBe(true);
    act(() => pick(0).click());
    expect(pick(0).getAttribute('aria-pressed')).toBe('true');
    expect(accept(0).disabled).toBe(false);
    expect(accept(1).disabled).toBe(true);
    expect(audition).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    view.setProps({ open: false });
    expect(pick(0)).toBeUndefined();
    view.setProps({ open: true });
    expect(pick(0).getAttribute('aria-pressed')).toBe('false');
    act(() => pick(1).click());
    act(() => accept(1).click());
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith(candidates[1].id);
    view.setProps({ confirmedId: candidates[1].id });
    const locked = document.querySelector('.ExpressImeCandCard.is-confirmed');
    expect(locked.querySelector('[data-candidate-tag]').textContent).toBe('已确认');
    expect(locked.textContent).not.toContain('待澄清');
    expect(Array.from(document.querySelectorAll('.ExpressImeCandOrigStrip img'), el => el.getAttribute('src')))
      .toEqual(symbols.map(el => el.image));
  } finally {
    view.unmount();
  }
});
