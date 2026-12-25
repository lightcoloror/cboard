import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { resolveSupplementedExpressionChoices } from './clarificationFollowups';
import {
  enforceNegationPolarityGuard,
  hasNegationPolarityText,
  isNegationExpressionLabel,
  isVerblessSubjectObjectPair
} from './phraseSuggestions';
import {
  buildPartnerExpressionLoopState,
  getSelectedExpressionSentence,
  resolveNeutralExpressionDisplaySentence,
  selectExpressionCandidate
} from './expressionPipeline';
import { PATIENT_ACTION_IDS } from './patientActionLanguage';
import ExpressionLoopPanel from '../../components/Board/CommunicationSupport/ExpressionLoopPanel.component';
import PatientActionButton from '../../components/Board/CommunicationSupport/PatientActionButton.component';

const NEGATION_POLARITY_RE = /不(?!好意思)|没(?!关系)|别|勿|未|无|唔|冇|咪/u;

function toTiles(labels) {
  return labels.map((label, index) => ({
    id: `tile-${index}`,
    label,
    vocalization: label,
    image: `/symbols/test-${index}.svg`
  }));
}

describe('Wave 9 E04 P0 negation polarity preservation', () => {
  test('reproduces and prevents E04: [我, 不要, 冷水] must never flip to affirmative 我要冷水。', () => {
    const e04Tiles = [
      {
        id: 'pi-core-i',
        label: '我',
        image: '/symbols/arasaac/picinterpreter-care/6632.png'
      },
      {
        id: 'pi-home-dont-want',
        label: '不要',
        image: '/symbols/arasaac/picinterpreter-care/11595.png'
      },
      {
        id: 'tuyujia-builtin-cold-water',
        label: '冷水',
        image: '/symbols/mulberry/cold_drink_2.svg'
      }
    ];

    expect(resolveSupplementedExpressionChoices(e04Tiles)).toEqual({
      localSentence: '我不要冷水。',
      candidates: ['我不要冷水。'],
      needsPartnerChoice: false
    });

    for (const localOnly of [false, true]) {
      const state = buildPartnerExpressionLoopState(e04Tiles, { localOnly });
      expect(state.originalSentence).toBe('我不要冷水。');
      expect(state.candidateSentences).toEqual(['我不要冷水。']);
      expect(state.candidateSentences).not.toContain('我要冷水。');
    }
  });

  test.each([
    [['我', '不要', '冷水'], ['我不要冷水。']],
    [['我', '不要', '热水'], ['我不要热水。']],
    [['我', '不要', '凉水'], ['我不要凉水。']],
    [['我', '不要', '冰水'], ['我不要冰水。']],
    [['我', '不要', '开水'], ['我不要开水。']],
    [['我', '冷水', '不要'], ['我不要冷水。']],
    [['我', '热水', '不要'], ['我不要热水。']],
    [['我', '水', '不要'], ['我不要水。']],
    [['不要', '冷水'], ['不要冷水。']],
    [['不要', '热水'], ['不要热水。']],
    [['我', '不要', '喝', '冷水'], ['我不要喝冷水。']],
    [['我', '不', '喝', '热水'], ['我不喝热水。']],
    [['我', '冷水', '不', '喝'], ['我不想喝冷水。']],
    [['我', '热水', '不', '喝'], ['我不想喝热水。']],
    [['我', '不要', '吃药'], ['我不要吃药。']]
  ])(
    'preserves explicit refusal for temperature/drink sequence %j -> %j',
    (labels, expectedCandidates) => {
      const state = buildPartnerExpressionLoopState(toTiles(labels));
      expect(state.candidateSentences).toEqual(expectedCandidates);
      state.candidateSentences.forEach(sentence => {
        expect(NEGATION_POLARITY_RE.test(sentence)).toBe(true);
      });
    }
  );

  test.each([
    [
      ['我', '不', '冷水'],
      '我不冷水。',
      ['我不想喝冷水。', '那不是我的冷水。']
    ],
    [
      ['我', '不', '热水'],
      '我不热水。',
      ['我不想喝热水。', '那不是我的热水。']
    ],
    [['我', '不', '冰水'], '我不冰水。', ['我不想喝冰水。', '那不是我的冰水。']]
  ])(
    'keeps bare 不 + temperature drink %j strictly negative pending clarification',
    (labels, expectedLocal, expectedChoices) => {
      const state = buildPartnerExpressionLoopState(toTiles(labels));
      expect(state.originalSentence).toBe(expectedLocal);
      expect(state.candidateSentences).toEqual(expectedChoices);
      expect(state.needsPartnerChoice).toBe(true);
      expect(state.partnerSelected).toBe(false);
      state.candidateSentences.forEach(sentence => {
        expect(NEGATION_POLARITY_RE.test(sentence)).toBe(true);
      });
    }
  );

  test.each([
    ['不想'],
    ['别'],
    ['没'],
    ['没有'],
    ['不是'],
    ['不对'],
    ['不是这个'],
    ['我不喜欢'],
    ['不用'],
    ['不能'],
    ['不可以'],
    ['唔'],
    ['唔要'],
    ['冇']
  ])(
    'never polishes [我, %s, 冷水/热水] into an affirmative sentence',
    negCard => {
      for (const tempDrink of ['冷水', '热水']) {
        for (const order of [
          ['我', negCard, tempDrink],
          ['我', tempDrink, negCard],
          [negCard, tempDrink]
        ]) {
          const state = buildPartnerExpressionLoopState(toTiles(order));
          expect(state.candidateSentences.length).toBeGreaterThan(0);
          expect(NEGATION_POLARITY_RE.test(state.originalSentence)).toBe(true);
          for (const sentence of state.candidateSentences) {
            expect(NEGATION_POLARITY_RE.test(sentence)).toBe(true);
            expect(sentence).not.toBe('我要冷水。');
            expect(sentence).not.toBe('我要热水。');
          }
        }
      }
    }
  );

  test('does not hijack [我, 冷水/热水, 洒了] into 我要冷水/热水。', () => {
    expect(
      buildPartnerExpressionLoopState(toTiles(['我', '冷水', '洒了']))
        .candidateSentences
    ).toEqual(['冷水洒了。']);
    expect(
      buildPartnerExpressionLoopState(toTiles(['我', '热水', '洒了']))
        .candidateSentences
    ).toEqual(['热水洒了。']);
  });

  test.each([
    [['我', '要', '冷水'], '我要冷水。'],
    [['我', '水', '冷水'], '我要冷水。'],
    [['水', '冷水'], '我要冷水。'],
    [['我', '冷水'], '我要冷水。'],
    [['我', '要', '热水'], '我要热水。'],
    [['我', '水', '热水'], '我要热水。'],
    [['水', '热水'], '我要热水。'],
    [['我', '热水'], '我要热水。']
  ])(
    'preserves affirmative temperature request %j -> %s',
    (labels, expected) => {
      const state = buildPartnerExpressionLoopState(toTiles(labels));
      expect(state.candidateSentences).toEqual([expected]);
    }
  );

  test.each([
    [['我', '米饭'], '我米饭。', ['我想吃米饭。', '我想要米饭。']],
    [['我', '眼镜'], '我眼镜。', ['请把眼镜递给我。', '这是我的眼镜。']],
    [['我', '水'], '我水。', ['我想喝水。', '请把水递给我。']]
  ])(
    'keeps Wave 9 C02/C04/C07 verbless %j unselected and pending partner clarification',
    (labels, neutralOriginal, choices) => {
      const localState = buildPartnerExpressionLoopState(toTiles(labels), {
        localOnly: true
      });
      expect(localState.originalSentence).toBe(neutralOriginal);
      expect(localState.candidateSentences).toEqual([neutralOriginal]);
      expect(localState.needsPartnerChoice).toBe(true);
      expect(localState.partnerSelected).toBe(false);
      expect(getSelectedExpressionSentence(localState)).toBe('');

      const choiceState = buildPartnerExpressionLoopState(toTiles(labels));
      expect(choiceState.originalSentence).toBe(neutralOriginal);
      expect(choiceState.candidateSentences).toEqual(choices);
      expect(choiceState.needsPartnerChoice).toBe(true);
      expect(choiceState.partnerSelected).toBe(false);
      expect(choiceState.selectedIndex).toBeNull();
      expect(getSelectedExpressionSentence(choiceState)).toBe('');
      expect(resolveNeutralExpressionDisplaySentence(choiceState)).toBe(
        neutralOriginal
      );
      expect(isVerblessSubjectObjectPair(labels)).toBe(true);
      const confirmed = selectExpressionCandidate(choiceState, 0);
      expect(getSelectedExpressionSentence(confirmed)).toBe(choices[0]);
      expect(resolveNeutralExpressionDisplaySentence(confirmed)).toBe(
        choices[0]
      );
    }
  );

  test('circuit-breaks any polarity-flipped affirmative candidate via enforceNegationPolarityGuard', () => {
    expect(isNegationExpressionLabel('不要')).toBe(true);
    expect(isNegationExpressionLabel('不')).toBe(true);
    expect(isNegationExpressionLabel('找不到')).toBe(true);
    expect(isNegationExpressionLabel('不好意思')).toBe(false);
    expect(isNegationExpressionLabel('没关系')).toBe(false);
    expect(hasNegationPolarityText('我不要冷水。')).toBe(true);
    expect(hasNegationPolarityText('我要冷水。')).toBe(false);

    expect(
      enforceNegationPolarityGuard(['我', '不要', '冷水'], {
        localSentence: '我要冷水。',
        candidates: ['我要冷水。'],
        needsPartnerChoice: false
      })
    ).toEqual({
      localSentence: '我不要冷水。',
      candidates: ['我不要冷水。'],
      needsPartnerChoice: false
    });

    expect(
      enforceNegationPolarityGuard(['我', '不', '水'], {
        localSentence: '我不水。',
        candidates: ['我想喝水。', '我不想喝水。'],
        needsPartnerChoice: true
      })
    ).toEqual({
      localSentence: '我不水。',
      candidates: ['我不想喝水。'],
      needsPartnerChoice: true
    });
  });

  test('ExpressionLoopPanel renders E04 refusal faithfully and marks C02 verbless candidates as pending clarification', async () => {
    const baseProps = {
      boards: [],
      activeBoardId: 'home',
      pictogramOrdering: {},
      savedPhrases: [],
      onApplyOutput: jest.fn(),
      onPictogramUsed: jest.fn(),
      onSpeak: jest.fn(),
      onCancelSpeech: jest.fn(),
      onSavePhrase: jest.fn(),
      onAppendHistory: jest.fn(),
      conversationSessionId: 'session-wave9-e04-c02'
    };

    const e04Wrapper = mount(
      <ExpressionLoopPanel
        {...baseProps}
        output={toTiles(['我', '不要', '冷水'])}
      />
    );
    expect(
      e04Wrapper
        .find('button.CommunicationSupportPanel__candidate')
        .map(node => node.text())
    ).toEqual(['我不要冷水。']);
    expect(e04Wrapper.text()).not.toContain('我要冷水。');
    e04Wrapper.unmount();

    const onOpenDualClarify = jest.fn();
    const c02Wrapper = mount(
      <ExpressionLoopPanel
        {...baseProps}
        output={toTiles(['我', '米饭'])}
        onOpenDualClarify={onOpenDualClarify}
      />
    );
    expect(c02Wrapper.text()).toContain('原图词 · 待澄清');
    await act(async () => {
      c02Wrapper
        .find(PatientActionButton)
        .filterWhere(node => node.prop('action') === PATIENT_ACTION_IDS.improve)
        .first()
        .prop('onClick')();
    });
    c02Wrapper.update();

    expect(
      c02Wrapper
        .find('.CommunicationSupportPanel__candidateRow > small')
        .map(node => node.text())
    ).toEqual(['可能意思 · 待澄清', '可能意思 · 待澄清']);

    c02Wrapper
      .find('button')
      .filterWhere(node => node.text() === '全屏查看')
      .first()
      .simulate('click');
    c02Wrapper.update();
    const dialog = c02Wrapper.find('CommunicationPlaybackDialog').first();
    expect(dialog.prop('referenceText')).toBe('我米饭。');

    c02Wrapper
      .find('button.CommunicationSupportPanel__clarifyLaunchBtn')
      .first()
      .simulate('click');
    expect(onOpenDualClarify).toHaveBeenCalledWith(
      expect.objectContaining({
        sentence: '我米饭。'
      })
    );
    c02Wrapper.unmount();
  });
});
