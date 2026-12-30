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
        image: '/symbols/tuyujia/cold-water.svg'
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

  test.each([
    '不好意思',
    '没关系',
    '不客气',
    '不用谢',
    '不用客气',
    '没问题',
    '没有问题',
    '没错',
    '没事',
    '不错',
    '不得不',
    '对不起',
    '唔好意思',
    '唔该',
    '唔該晒',
    '冇问题',
    '冇事',
    '无花果',
    '无核小葡萄干',
    '无障碍厕所',
    '无菌室',
    '无糖',
    '无糖茶',
    '无聊',
    '无籽西瓜',
    '别针',
    '曲别针',
    '别人',
    '别的',
    '未来',
    '不丹',
    '尿不湿',
    '猫咪',
    '沉没',
    '是不是',
    '要不要',
    '好不好',
    '可不可以'
  ])(
    'P1-1: does not misclassify polite, affirmative, interrogative or noun card %s as a negation label',
    label => {
      expect(isNegationExpressionLabel(label)).toBe(false);
    }
  );

  test.each([
    [['我', '无花果', '不要'], '我不要无花果。'],
    [['我', '别针', '不要'], '我不要别针。'],
    [['我', '曲别针', '不要'], '我不要曲别针。'],
    [['我', '无核小葡萄干', '不要'], '我不要无核小葡萄干。'],
    [['我', '无障碍厕所', '不要'], '我不要无障碍厕所。'],
    [['我', '无菌室', '不要'], '我不要无菌室。'],
    [['我', '无糖茶', '不要'], '我不要无糖茶。'],
    [['我', '猫咪', '不要'], '我不要猫咪。'],
    [['我', '未来', '不要'], '我不要未来。'],
    [['我', '尿不湿', '不要'], '我不要尿不湿。']
  ])(
    'P1-1: preserves supplemented refusal reordering for %j -> %s',
    (labels, expectedSentence) => {
      expect(resolveSupplementedExpressionChoices(toTiles(labels))).toEqual({
        localSentence: expectedSentence,
        candidates: [expectedSentence],
        needsPartnerChoice: false
      });
      const state = buildPartnerExpressionLoopState(toTiles(labels));
      expect(state.originalSentence).toBe(expectedSentence);
      expect(state.candidateSentences).toEqual([expectedSentence]);
    }
  );

  test('P1-1: does not misfire enforceNegationPolarityGuard on polite/affirmative cards', () => {
    expect(
      enforceNegationPolarityGuard(['没问题'], {
        localSentence: '好的。',
        candidates: ['好的。'],
        needsPartnerChoice: false
      })
    ).toEqual({
      localSentence: '好的。',
      candidates: ['好的。'],
      needsPartnerChoice: false
    });
    expect(
      enforceNegationPolarityGuard(['不客气'], {
        localSentence: '好的。',
        candidates: ['好的。'],
        needsPartnerChoice: false
      })
    ).toEqual({
      localSentence: '好的。',
      candidates: ['好的。'],
      needsPartnerChoice: false
    });
    expect(
      enforceNegationPolarityGuard(['没错'], {
        localSentence: '是的。',
        candidates: ['是的。'],
        needsPartnerChoice: false
      })
    ).toEqual({
      localSentence: '是的。',
      candidates: ['是的。'],
      needsPartnerChoice: false
    });
  });

  test.each([
    [['我', '不要', '无花果'], '我要无花果。', '我不要无花果。'],
    [['我', '不要', '别针'], '我要别针。', '我不要别针。'],
    [['我', '不要', '曲别针'], '请把曲别针递给我。', '我不要曲别针。'],
    [['我', '不要', '猫咪'], '我要猫咪。', '我不要猫咪。'],
    [['我', '不要', '无糖茶'], '我要无糖茶。', '我不要无糖茶。'],
    [['我', '不要', '未来'], '我要未来。', '我不要未来。'],
    [['我', '不要', '无障碍厕所'], '我要去无障碍厕所。', '我不要无障碍厕所。'],
    [['我', '不要', '尿不湿'], '我要尿不湿。', '我不要尿不湿。'],
    [['我', '不要', '不丹'], '我要去不丹。', '我不要不丹。'],
    [['我', '不要', '沉没'], '我要沉没。', '我不要沉没。'],
    [['我', '不要', '无籽西瓜'], '无籽西瓜我要吃。', '我不要无籽西瓜。'],
    [['我', '不要', '别院'], '我要去别院。', '我不要别院。'],
    [['我', '不要', '未名湖'], '我要去未名湖。', '我不要未名湖。'],
    [['我', '不要', '小咪'], '我要找小咪。', '我不要小咪。'],
    [['我', '不要', '冷水'], '没问题，我要冷水。', '我不要冷水。'],
    [['我', '不要', '冷水'], '不客气，我要冷水。', '我不要冷水。'],
    [['我', '无', '无花果'], '我要无花果。', '我无无花果。'],
    [['我', '别', '别针'], '我要别针。', '我别别针。'],
    [['我', '未', '未来'], '我要未来。', '我未未来。'],
    [['我', '咪', '猫咪'], '我要猫咪。', '我咪猫咪。']
  ])(
    'P1-2: blocks homograph polarity-bypass candidate %j (%s -> %s)',
    (labels, flippedAffirmative, expectedFallback) => {
      expect(hasNegationPolarityText(flippedAffirmative)).toBe(false);
      expect(
        enforceNegationPolarityGuard(labels, {
          localSentence: flippedAffirmative,
          candidates: [flippedAffirmative],
          needsPartnerChoice: false
        })
      ).toEqual({
        localSentence: expectedFallback,
        candidates: [expectedFallback],
        needsPartnerChoice: false
      });

      const validNegative = `我不要${labels[labels.length - 1]}。`;
      expect(
        enforceNegationPolarityGuard(labels, {
          localSentence: flippedAffirmative,
          candidates: [flippedAffirmative, validNegative],
          needsPartnerChoice: true
        })
      ).toEqual({
        localSentence: expectedFallback,
        candidates: [validNegative],
        needsPartnerChoice: true
      });
    }
  );

  test('P1-2: strips arbitrary custom non-negation object spans even when fronted at sentence start', () => {
    expect(
      enforceNegationPolarityGuard(['我', '不要', '无名果'], {
        localSentence: '无名果很好吃。',
        candidates: ['无名果很好吃。', '无名果已经洗好了。'],
        needsPartnerChoice: true
      })
    ).toEqual({
      localSentence: '我不要无名果。',
      candidates: ['我不要无名果。'],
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

  test('Wave 16A-R2 Microfix #3 (C08): distinguishes 凉白开/冷水 from 冰水 in expression synthesis without conflating temperature intent', () => {
    expect(
      resolveSupplementedExpressionChoices([
        { id: '1', label: '我' },
        { id: '2', label: '要' },
        { id: '3', label: '冷水' }
      ])
    ).toEqual({
      localSentence: '我要冷水。',
      candidates: ['我要冷水。'],
      needsPartnerChoice: false
    });

    expect(
      resolveSupplementedExpressionChoices([
        { id: '1', label: '我' },
        { id: '2', label: '要' },
        { id: '3', label: '凉白开' }
      ])
    ).toEqual({
      localSentence: '我要凉白开。',
      candidates: ['我要凉白开。'],
      needsPartnerChoice: false
    });

    expect(
      resolveSupplementedExpressionChoices([
        { id: '1', label: '我' },
        { id: '2', label: '要' },
        { id: '3', label: '冰水' }
      ])
    ).toEqual({
      localSentence: '我要冰水。',
      candidates: ['我要冰水。'],
      needsPartnerChoice: false
    });

    expect(
      resolveSupplementedExpressionChoices([
        { id: '1', label: '我' },
        { id: '2', label: '不要' },
        { id: '3', label: '冰水' }
      ])
    ).toEqual({
      localSentence: '我不要冰水。',
      candidates: ['我不要冰水。'],
      needsPartnerChoice: false
    });
  });
});
