import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';

jest.mock('../../UI/FullScreenDialog', () => ({
  __esModule: true,
  default: ({ open, subHeader, children }) =>
    open ? <div className="mock-fullscreen-dialog">{subHeader}{children}</div> : null,
  FullScreenDialogContent: ({ className, children }) => (
    <div className={className}>{children}</div>
  )
}));

import ClauseBoardRenderer from './ClauseBoardRenderer.component';
import ReceiverDisplay from './ReceiverDisplay.component';
import { parseLocalClauseIr } from '../../../common/communicationSupport/clauseIr';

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

describe('ClauseBoardRenderer', () => {
  test('renders numbered sequence cards and scoped negation border for 「现在别吃药，饭后再吃」', () => {
    const items = [
      { id: 't1', label: '吃药', image: '/symbols/mulberry/tablets.svg' },
      { id: 't2', label: '饭后', image: '/symbols/mulberry/bowl.svg' }
    ];
    const ir = parseLocalClauseIr('现在别吃药，饭后再吃', items);
    act(() => {
      ReactDOM.render(
        <ClauseBoardRenderer clauseIr={ir} items={items} />,
        container
      );
    });

    const sections = container.querySelectorAll(
      'section.ClauseBoardRenderer__clause'
    );
    expect(sections).toHaveLength(2);
    expect(sections[0].className).toContain(
      'ClauseBoardRenderer__clause--negated'
    );
    expect(sections[1].className).not.toContain(
      'ClauseBoardRenderer__clause--negated'
    );
    expect(container.textContent).toContain('✕ 否定：别');
    expect(container.textContent).toContain('➔');
  });

  test('renders 3-slot directional handover stage with anonymized local person avatars', () => {
    const people = [{ id: 'p1', name: '小林', placeholder: 'PERSON_1' }];
    const items = [
      {
        id: 'self',
        label: '我',
        isSelf: true,
        image: '/symbols/mulberry/i_,_me.svg'
      },
      {
        id: 'lin',
        label: '小林',
        personId: 'PERSON_1',
        image: 'data:image/png;base64,AAAA'
      },
      { id: 'water', label: '水', image: '/symbols/mulberry/water.svg' }
    ];
    const ir = parseLocalClauseIr('小林把水递给我', items, {
      matchedLocalPeople: people
    });
    act(() => {
      ReactDOM.render(
        <ClauseBoardRenderer clauseIr={ir} items={items} />,
        container
      );
    });

    const transferStage = container.querySelector('[data-transfer="true"]');
    expect(transferStage).not.toBeNull();
    expect(
      container.querySelector('.ClauseBoardRenderer__tileImg--photo')
    ).not.toBeNull();
  });

  test('assigns repeated text to the image selected at each original source position', () => {
    const speechText = '现在喝水，饭后喝水';
    const items = [
      { label: '喝水', image: '/symbols/mulberry/water.svg', clauseSourceSpan: [2, 4] },
      { label: '喝水', image: '/symbols/mulberry/bowl.svg', clauseSourceSpan: [7, 9] }
    ];
    act(() => {
      ReactDOM.render(
        <ClauseBoardRenderer clauseIr={parseLocalClauseIr(speechText, items)} items={items} />,
        container
      );
    });
    const sections = container.querySelectorAll('.ClauseBoardRenderer__clause');
    expect([...sections].map(section => [...section.querySelectorAll('img')].map(img => img.getAttribute('src'))))
      .toEqual([['/symbols/mulberry/water.svg'], ['/symbols/mulberry/bowl.svg']]);
  });

  test('ReceiverDisplay defaults to flat picture sequence and treats stepped ClauseBoardRenderer as opt-in', () => {
    const items = [
      { id: 't0', label: '现在', image: '/symbols/mulberry/now.svg' },
      { id: 't1', label: '别', image: '/symbols/mulberry/no.svg' },
      { id: 't2', label: '吃药', image: '/symbols/mulberry/tablets.svg' },
      { id: 't3', label: '饭后', image: '/symbols/mulberry/bowl.svg' }
    ];
    act(() => {
      ReactDOM.render(
        <ReceiverDisplay
          open
          title="全屏展示"
          speechText="现在别吃药，饭后再吃"
          items={items}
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

    const flatOverlay = document.body.querySelector(
      '.CommunicationSupportPanel__displayOverlay'
    );
    expect(flatOverlay).not.toBeNull();
    expect(flatOverlay.hidden).toBe(false);
    expect(document.body.querySelector('.ClauseBoardRenderer')).toBeNull();

    const spatialToggle = [...container.querySelectorAll('button')].find(button => button.textContent === '结构分步');
    expect(spatialToggle).not.toBeNull();
    expect(spatialToggle.textContent).toBe('结构分步');

    act(() => {
      spatialToggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(container.querySelector('.CommunicationSupportPanel__displayOverlay')).toBeNull();
    const sections = document.body.querySelectorAll(
      'section.ClauseBoardRenderer__clause'
    );
    expect(sections).toHaveLength(2);
    expect(sections[0].className).toContain(
      'ClauseBoardRenderer__clause--negated'
    );
    expect(sections[1].className).not.toContain(
      'ClauseBoardRenderer__clause--negated'
    );
    const flatToggle = [...container.querySelectorAll('button')].find(button => button.textContent === '完整图序');
    act(() => flatToggle.click());
    expect(container.querySelector('.ClauseBoardRenderer')).toBeNull();
    expect(container.querySelector('.CommunicationSupportPanel__displayOverlay')).not.toBeNull();
  });
});
