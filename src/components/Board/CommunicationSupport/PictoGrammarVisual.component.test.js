import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';

import ReceiverDisplay from './ReceiverDisplay.component';
import ClauseBoardRenderer, {
  hasResolvedDistinctTransferStage,
  resolveConfirmedParticipantCard
} from './ClauseBoardRenderer.component';
import {
  getClauseVisualFingerprint,
  parseLocalClauseIr,
  validateClauseIr
} from '../../../common/communicationSupport/clauseIr';

import { receiverDisplayFixture } from './receiverDisplay.fixture';

jest.mock('../../UI/FullScreenDialog', () => ({
  __esModule: true,
  default: ({ open, children }) =>
    open ? <div className="mock-fullscreen-dialog">{children}</div> : null,
  FullScreenDialogContent: ({ className, children }) => (
    <div className={className}>{children}</div>
  )
}));

let container = null;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  ReactDOM.unmountComponentAtNode(container);
  container.remove();
  container = null;
});

const mother = {
  id: 'mum',
  label: '妈妈',
  image: 'data:image/png;base64,MOTHER'
};
const father = {
  id: 'dad',
  label: '爸爸',
  image: 'data:image/png;base64,FATHER'
};
const water = {
  id: 'water',
  label: '水',
  image: '/symbols/mulberry/water.svg'
};
const give = {
  id: 'give',
  label: '递给',
  image: '/symbols/mulberry/give_,_to.svg'
};

describe('PictoGrammar visual direction and cues', () => {
  test.each([
    ['爸爸说我把水递给妈妈', 'SELF', '妈妈'],
    ['爸爸讲你把水递给妈妈', 'CAREGIVER', '妈妈'],
    ['爸爸告诉你我把水递给妈妈', 'SELF', '妈妈'],
    ['爸爸告诉你我递给妈妈水', 'SELF', '妈妈'],
    ['爸爸说把水递给我', null, '我'],
    ['不要把水递给爸爸', null, '爸爸'],
    ['现在把水递给爸爸', null, '爸爸'],
    ['爸爸把水递给不能', '爸爸', null],
    ['请把水递给我。', 'CAREGIVER', '我']
  ])('parses transfer participants for %s', (sentence, agentRef, recipient) => {
    const [clause] = parseLocalClauseIr(sentence).clauses;
    expect(clause.agent && clause.agent.localRef).toBe(agentRef);
    expect(clause.recipient && clause.recipient.label).toBe(recipient);
    if (sentence.startsWith('不要')) expect(clause.polarity).toBe('negated');
  });

  test('preserves a possessive recipient and matches local names exactly', () => {
    const {
      clauses: [clause]
    } = parseLocalClauseIr('爸爸把药递给妈妈的医生', [], {
      matchedLocalPeople: [{ name: '妈妈', placeholder: 'PERSON_MOM' }]
    });
    expect(clause.recipient).toMatchObject({
      label: '妈妈的医生',
      localRef: '妈妈的医生'
    });
  });

  test('validation rejects non-participant labels in both slots', () => {
    const sentence = '爸爸把水递给妈妈';
    const ir = parseLocalClauseIr(sentence);
    ir.clauses[0].agent.label = '现在';
    ir.clauses[0].recipient.label = '不能';
    expect(validateClauseIr(sentence, ir).errors).toEqual([
      'INVALID_PARTICIPANT:现在',
      'INVALID_PARTICIPANT:不能'
    ]);
  });

  test('requires every transfer confirmed and disallows automatic spatial mode for negation', () => {
    const items = [mother, water, give, father, father, water, give, mother];
    const both = parseLocalClauseIr('妈妈把水递给爸爸，爸爸把水递给妈妈', items);
    expect(hasResolvedDistinctTransferStage(both, items)).toBe(true);
    expect(hasResolvedDistinctTransferStage(both, items.slice(0, -1))).toBe(false);
    expect(
      hasResolvedDistinctTransferStage(
        parseLocalClauseIr('妈妈把水递给爸爸，爸爸把水递给我', items),
        items
      )
    ).toBe(false);
    expect(
      hasResolvedDistinctTransferStage(
        parseLocalClauseIr('妈妈把水递给爸爸，别吃药', items),
        items
      )
    ).toBe(false);
  });

  test('requires an actual picture and rejects ambiguous label matches unless a person ID resolves them', () => {
    const participant = { label: '妈妈', localRef: 'PERSON_MOM' };
    const alternate = {
      ...mother,
      personId: 'PERSON_MOM',
      image: 'alternate.svg'
    };
    expect(
      resolveConfirmedParticipantCard(participant, [
        mother,
        { ...mother, image: alternate.image }
      ])
    ).toBeNull();
    expect(
      resolveConfirmedParticipantCard(participant, [
        { ...mother, textOnly: true },
        alternate
      ])
    ).toMatchObject({ image: alternate.image });
    expect(
      resolveConfirmedParticipantCard(participant, [mother, alternate])
    ).toMatchObject({ image: alternate.image });
    expect(
      resolveConfirmedParticipantCard(participant, [
        { ...mother, personId: 'PERSON_MOM', textOnly: true }
      ])
    ).toBeNull();
    expect(
      resolveConfirmedParticipantCard({ label: '我', localRef: 'SELF' }, [])
    ).toBeNull();
  });

  test('leaves the implied agent unresolved after a comma-separated quote prefix', () => {
    const items = [
      father,
      { label: '照护者', image: 'data:image/png;base64,CAREGIVER' },
      { label: '我', image: 'data:image/png;base64,SELF' }
    ];
    const ir = parseLocalClauseIr('爸爸说，把药递给我', items);
    expect(ir.clauses[1].agent).toBeNull();
    expect(ir.clauses[1].recipient.localRef).toBe('SELF');
    expect(hasResolvedDistinctTransferStage(ir, items)).toBe(false);
  });

  test('does not confirm an ordinary object card as a transfer agent', () => {
    const items = [
      father,
      { label: '苹果', image: 'data:image/png;base64,APPLE' }
    ];
    const ir = parseLocalClauseIr('苹果把药递给爸爸', items);
    expect(ir.clauses[0].agent.label).toBe('苹果');
    expect(hasResolvedDistinctTransferStage(ir, items)).toBe(false);
  });

  test('rejects a same-label transfer card with a conflicting person ID', () => {
    const items = [
      father,
      {
        label: '妈妈',
        personId: 'PERSON_OTHER',
        image: 'data:image/png;base64,OTHER'
      }
    ];
    const ir = parseLocalClauseIr('妈妈把药递给爸爸', items, {
      matchedLocalPeople: [{ name: '妈妈', placeholder: 'PERSON_MOM' }]
    });
    expect(ir.clauses[0].agent.localRef).toBe('PERSON_MOM');
    expect(
      resolveConfirmedParticipantCard(ir.clauses[0].agent, items)
    ).toBeNull();
    expect(hasResolvedDistinctTransferStage(ir, items)).toBe(false);
  });

  test('renders only confirmed transfer stages and shows a missing object as text', () => {
    const items = [mother, { ...water, textOnly: true }, give, father];
    const ir = parseLocalClauseIr('妈妈把水递给爸爸，爸爸把水递给我', items);
    act(() => {
      ReactDOM.render(
        <ClauseBoardRenderer clauseIr={ir} items={items} />,
        container
      );
    });
    expect(container.querySelectorAll('[data-transfer="true"]')).toHaveLength(
      1
    );
    const objectBox = container.querySelector(
      '.ClauseBoardRenderer__transferObjectBox'
    );
    expect(objectBox.textContent).toBe('水');
    expect(objectBox.querySelector('img')).toBeNull();
  });

  test('places the 56px prohibition mark over the action image and skips the temporal image', () => {
    const items = [
      { label: '现在', image: '/now.svg' },
      { label: '吃', image: '/eat.svg' }
    ];
    act(() => {
      ReactDOM.render(
        <ClauseBoardRenderer
          clauseIr={parseLocalClauseIr('现在别吃', items)}
          items={items}
        />,
        container
      );
    });
    const wrappers = container.querySelectorAll(
      '.ClauseBoardRenderer__tileImgWrap'
    );
    expect(wrappers).toHaveLength(2);
    const [now, eat] = wrappers;
    expect(
      now.querySelector('.ClauseBoardRenderer__tileNegOverlay')
    ).toBeNull();
    const overlay = eat.querySelector(
      'svg.ClauseBoardRenderer__tileNegOverlay'
    );
    expect(overlay.getAttribute('width')).toBe('56');
    expect(overlay.getAttribute('height')).toBe('56');
    expect(eat.querySelector('img').getAttribute('src')).toBe('/eat.svg');
  });

  test.each([
    ['请妈妈把水递给爸爸。', '妈妈', '爸爸'],
    ['麻烦妈妈把水递给爸爸', '妈妈', '爸爸'],
    ['爸爸请把水递给妈妈', '爸爸', '妈妈'],
    ['妈妈说爸爸把水递给妈妈', '爸爸', '妈妈'],
    ['妈妈让爸爸把水递给妈妈', '爸爸', '妈妈'],
    ['请妈妈把水递给爸爸吧', '妈妈', '爸爸']
  ])(
    'extracts participants cleanly for %s',
    (sentence, expectedAgent, expectedRecipient) => {
      const items = [mother, water, give, father];
      const ir = parseLocalClauseIr(sentence, items);
      expect(validateClauseIr(sentence, ir)).toEqual({
        ok: true,
        errors: []
      });
      expect(ir.clauses).toHaveLength(1);
      expect(ir.clauses[0].agent.label).toBe(expectedAgent);
      expect(ir.clauses[0].recipient.label).toBe(expectedRecipient);
      expect(ir.clauses[0].object.lemma).toBe('水');

      const reversed = parseLocalClauseIr(
        `${expectedRecipient}把水递给${expectedAgent}`,
        items
      );
      expect(getClauseVisualFingerprint(ir)).not.toBe(
        getClauseVisualFingerprint(reversed)
      );
    }
  );

  test('ReceiverDisplay auto-opens directional transfer stage for distinct-photo transfers and allows toggle to flat sequence', () => {
    act(() => {
      ReactDOM.render(
        <ReceiverDisplay
          open
          title="全屏展示"
          speechText="请妈妈把水递给爸爸。"
          {...receiverDisplayFixture(['请', mother, '把', water, give, father, '。'])}
          feedbackQuestion="你明白了吗？"
          understoodLabel="明白了"
          notUnderstoodLabel="没明白"
          repeatRequestedLabel="再说一次"
          onClose={() => {}}
          onFeedback={() => {}}
          onReplay={() => {}}
        />,
        container
      );
    });

    const stage = document.body.querySelector('[data-transfer="true"]');
    expect(stage).not.toBeNull();
    expect(
      stage.querySelector('[data-grammatical-role="agent"]').textContent
    ).toContain('妈妈');
    expect(
      stage.querySelector('[data-grammatical-role="recipient"]').textContent
    ).toContain('爸爸');
    expect(
      stage.querySelector('[data-grammatical-role="object"]').textContent
    ).toContain('水');
    expect(
      stage.querySelector('svg.ClauseBoardRenderer__transferArrowSvg')
    ).not.toBeNull();

    const flatOverlay = document.body.querySelector(
      '.CommunicationSupportPanel__displayOverlay'
    );
    expect(flatOverlay.hidden).toBe(true);

    const toggle = document.body.querySelector(
      '.CommunicationSupportPanel__spatialToggle'
    );
    expect(toggle.textContent).toBe('切换平铺图序');

    act(() => {
      toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(flatOverlay.hidden).toBe(false);
    expect(toggle.textContent).toBe('按分步语法查看');
  });

  test('keeps shared-image transfer flat with confirmation gap and stays flat by default for non-transfer clauses', () => {
    const sameFather = { ...father, image: mother.image };
    act(() => {
      ReactDOM.render(
        <ReceiverDisplay
          open
          title="全屏展示"
          speechText="妈妈把水递给爸爸"
          {...receiverDisplayFixture([mother, '把', water, give, sameFather])}
          feedbackQuestion="你明白了吗？"
          understoodLabel="明白了"
          notUnderstoodLabel="没明白"
          repeatRequestedLabel="再说一次"
          onClose={() => {}}
          onFeedback={() => {}}
          onReplay={() => {}}
        />,
        container
      );
    });

    expect(document.body.querySelector('[data-transfer="true"]')).toBeNull();
    expect(
      document.body.querySelector('.CommunicationSupportPanel__displayOverlay')
        .hidden
    ).toBe(false);

    ReactDOM.unmountComponentAtNode(container);

    const medItems = [
      { id: 'now', label: '现在', image: '/symbols/mulberry/now.svg' },
      { id: 'no', label: '别', image: '/symbols/mulberry/no.svg' },
      { id: 'med', label: '吃药', image: '/symbols/mulberry/tablets.svg' },
      { id: 'after', label: '饭后', image: '/symbols/mulberry/bowl.svg' }
    ];
    act(() => {
      ReactDOM.render(
        <ReceiverDisplay
          open
          title="全屏展示"
          speechText="现在别吃药，饭后再吃"
          {...receiverDisplayFixture([
            ...medItems.slice(0, 3),
            '，',
            medItems[3],
            '再',
            '吃'
          ])}
          feedbackQuestion="你明白了吗？"
          understoodLabel="明白了"
          notUnderstoodLabel="没明白"
          repeatRequestedLabel="再说一次"
          onClose={() => {}}
          onFeedback={() => {}}
          onReplay={() => {}}
        />,
        container
      );
    });

    expect(
      document.body.querySelector('.CommunicationSupportPanel__displayOverlay')
        .hidden
    ).toBe(false);
    const toggle = document.body.querySelector(
      '.CommunicationSupportPanel__spatialToggle'
    );
    expect(toggle.textContent).toBe('按分步语法查看');

    act(() => {
      toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(
      document.body.querySelector('svg.ClauseBoardRenderer__negSvg')
    ).not.toBeNull();
    expect(
      document.body.querySelector('.ClauseBoardRenderer__tileNegOverlay')
    ).not.toBeNull();
  });

  test.each([
    '爸爸告诉妈妈，把药递给我',
    '爸爸问妈妈，把药递给我',
    '爸爸问妈妈的医生，把药递给我',
    '爸爸问妈妈的医生把药递给我',
    '爸爸说，等一下，把药递给我'
  ])(
    'preserves omitted agent in multi-clause or named-listener quotes for %s',
    sentence => {
      const caregiver = {
        id: 'caregiver',
        label: '照护者',
        image: 'data:image/png;base64,CAREGIVER'
      };
      const self = {
        id: 'self',
        label: '我',
        isSelf: true,
        image: 'data:image/png;base64,SELF'
      };
      const med = {
        id: 'med',
        label: '药',
        image: '/symbols/mulberry/tablets.svg'
      };
      const items = [father, mother, caregiver, med, give, self];
      const ir = parseLocalClauseIr(sentence, items);
      const lastClause = ir.clauses[ir.clauses.length - 1];
      expect(lastClause.agent).toBeNull();
      expect(lastClause.recipient.localRef).toBe('SELF');
      expect(hasResolvedDistinctTransferStage(ir, items)).toBe(false);
    }
  );

  test.each(['爸爸告诉妈妈我把水递给妈妈', '爸爸告诉妈妈的医生我把水递给妈妈'])(
    'preserves inner subject SELF for %s',
    sentence => {
      const self = {
        id: 'self',
        label: '我',
        isSelf: true,
        image: 'data:image/png;base64,SELF'
      };
      const items = [father, mother, water, give, self];
      const ir = parseLocalClauseIr(sentence, items);
      expect(ir.clauses).toHaveLength(1);
      expect(ir.clauses[0].agent.localRef).toBe('SELF');
      expect(ir.clauses[0].recipient.label).toBe('妈妈');
      expect(hasResolvedDistinctTransferStage(ir, items)).toBe(true);
    }
  );
});
