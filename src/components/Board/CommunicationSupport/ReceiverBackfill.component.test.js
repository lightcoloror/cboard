import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import ReceiverLoopPanel from './ReceiverLoopPanel.component';
import { createCommunicationRepository } from '../../../common/communicationSupport/repository';
import * as visualReview from '../../../common/communicationSupport/pictogramVisualReview';
import * as imageVerification from '../../../common/communicationSupport/browserImageVerification';
import { getReceiverOnlineSuggestions } from '../../../common/communicationSupport/missingTokens';

jest.mock('../Symbol', () => props => (
  <img src={props.image} alt={props.label} />
));
const boards = [
  { id: 'b', tiles: [{ id: 'grape', label: '葡萄', image: '/grape.png' }] }
];
const candidate = {
  id: 'grapefruit',
  label: '葡萄柚',
  image: 'data:image/png;base64,aGVsbG8=',
  source: {
    provider: 'opensymbols',
    originalId: 'grapefruit',
    name: 'OpenSymbols',
    license: 'CC BY-SA',
    sourceUrl: 'https://example.test/grapefruit'
  }
};

test.each(['match', 'uncertain', 'changed-image', 'stale'])(
  'shows online alternatives beside the missing term and only prefills a verified match (%s)',
  async mode => {
    jest.useFakeTimers();
    const picture = {
      id: 'test-glasses-case',
      label: '眼镜盒',
      image: 'https://api.example.test/pictograms/curated/glasses_case/image',
      source: {
        provider: 'tuyujia-curated',
        originalId: 'glasses_case',
        name: '图语家',
        license: 'curated',
        sourceUrl: 'https://example.test/glasses_case'
      }
    };
    const record = {
      id: 'missing-glasses-case',
      normalizedToken: '眼镜盒',
      status: 'suggested',
      suggestedPictograms: [picture],
      contextualVisualReview: {
        intent: '眼镜盒',
        preferredId: picture.id,
        reviews: [{ id: picture.id, image: picture.image, sha256: 'a'.repeat(64),
          verdict: mode === 'uncertain' ? 'uncertain' : 'match' }]
      }
    };
    let finish;
    const prepared = new Promise(resolve => { finish = resolve; });
    const read = jest.spyOn(visualReview, 'readReviewedPictogramImage')
      .mockImplementation(() => mode === 'changed-image'
        ? Promise.reject(new Error('sha256 mismatch'))
        : prepared);
    const decode = jest.spyOn(imageVerification, 'verifyBrowserLocalImage')
      .mockResolvedValue({ status: 'available' });
    const onRecordCorrection = jest.fn();
    const onApplyOutput = jest.fn();
    const wrapper = mount(
      <ReceiverLoopPanel boards={[]} onApplyOutput={onApplyOutput} onJumpBoard={jest.fn()}
        onRecordCorrection={onRecordCorrection} missingTokenRecords={[]} />
    );
    const type = value => wrapper.find('ForwardRef(TextField)').first()
      .prop('onChange')({ target: { value } });
    try {
      act(() => { type('眼镜盒'); });
      wrapper.update();
      await act(async () => {
        wrapper.find('ForwardRef(Button)').filterWhere(n => n.text() === '生成图片序列').first().simulate('click');
        jest.runAllTimers();
      });
      await act(async () => { wrapper.setProps({ missingTokenRecords: [record] }); });
      wrapper.update();
      expect(getReceiverOnlineSuggestions([record], '眼镜盒', '眼镜盒')).toHaveLength(1);
      expect(wrapper.find('.CommunicationSupportPanel__token').map(row => row.text())).toContain('眼镜盒');
      expect(wrapper.find('[aria-label="眼镜盒的在线补图候选"]')).toHaveLength(1);
      if (mode === 'stale') act(() => { type('热水'); });
      await act(async () => { finish(candidate.image); });
      wrapper.update();
      expect(wrapper.text().includes('已暂配，可更换')).toBe(mode === 'match');
      expect(read).toHaveBeenCalledTimes(mode === 'uncertain' ? 0 : 1);
      expect(onRecordCorrection).not.toHaveBeenCalled();
      if (mode === 'match') {
        const send = wrapper.find('ForwardRef(Button)')
          .filterWhere(node => node.text() === '发送到输出栏').first();
        expect(send.prop('disabled')).toBe(false);
        act(() => { send.simulate('click'); });
        expect(onApplyOutput).toHaveBeenCalledWith([
          expect.objectContaining({ id: picture.id, image: candidate.image })
        ]);
      }
    } finally {
      wrapper.unmount();
      read.mockRestore();
      decode.mockRestore();
      jest.useRealTimers();
    }
  }
);

test('real matching queues grapefruit and a confirmed image updates the current review without regeneration', async () => {
  jest.useFakeTimers();
  localStorage.clear();
  const repo = createCommunicationRepository({ storage: localStorage });
  const record = jest.fn(entry => repo.recordMissingTokens(entry));
  const wrapper = mount(
    <ReceiverLoopPanel
      boards={boards}
      onRecordMissingTokens={record}
      missingTokenRecords={[]}
      onApplyOutput={jest.fn()}
      onJumpBoard={jest.fn()}
      onAppendHistory={jest.fn()}
    />
  );
  try {
    await act(async () => {
      wrapper
        .find('ForwardRef(TextField)')
        .first()
        .prop('onChange')({ target: { value: '葡萄柚' } });
    });
    wrapper.update();
    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(n => n.text() === '生成图片序列')
        .first()
        .simulate('click');
      jest.runAllTimers();
    });
    wrapper.update();
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ tokens: ['葡萄柚'] }),
      expect.any(Function)
    );
    expect(wrapper.text()).toContain('图片匹配：0/1');
    const gap = repo.loadMissingTokens()[0];
    repo.reviewMissingToken(gap.id, {
      status: 'suggested',
      suggestedPictogram: candidate,
      source: 'online'
    });
    await act(async () => {
      wrapper.setProps({ missingTokenRecords: repo.loadMissingTokens() });
    });
    wrapper.update();
    expect(wrapper.text()).toContain('图片匹配：0/1');
    repo.reviewMissingToken(gap.id, {
      status: 'resolved',
      resolvedPictogram: candidate,
      resolvedPictogramId: candidate.id,
      source: 'online',
      reviewedByCaregiver: true
    });
    await act(async () => {
      wrapper.setProps({ missingTokenRecords: repo.loadMissingTokens() });
    });
    wrapper.update();
    expect(wrapper.text()).toContain('图片匹配：1/1');
    expect(
      wrapper.find('img').someWhere(n => n.prop('src') === candidate.image)
    ).toBe(true);
    expect(record).toHaveBeenCalledTimes(1);
  } finally {
    wrapper.unmount();
    jest.useRealTimers();
    localStorage.clear();
  }
});

test('token-level confirmation cannot reintroduce the person-heat picture in water context', async () => {
  jest.useFakeTimers();
  localStorage.clear();
  const temperatureBoards = [
    {
      id: 'b',
      tiles: [
        { id: 'water', label: '水', image: '/water.png' },
        {
          id: 'SyS0fA96XqtW',
          label: '热',
          image: '/symbols/mulberry/hot_person.svg'
        }
      ]
    }
  ];
  const repo = createCommunicationRepository({ storage: localStorage });
  const wrapper = mount(
    <ReceiverLoopPanel
      boards={temperatureBoards}
      missingTokenRecords={[]}
      onRecordMissingTokens={entry => repo.recordMissingTokens(entry)}
      onApplyOutput={jest.fn()}
      onJumpBoard={jest.fn()}
      onAppendHistory={jest.fn()}
    />
  );
  try {
    await act(async () => {
      wrapper
        .find('ForwardRef(TextField)')
        .first()
        .prop('onChange')({ target: { value: '水太热' } });
    });
    wrapper.update();
    await act(async () => {
      wrapper
        .find('ForwardRef(Button)')
        .filterWhere(n => n.text() === '生成图片序列')
        .first()
        .simulate('click');
      jest.runAllTimers();
    });
    wrapper.update();
    const hot = repo
      .loadMissingTokens()
      .find(item => item.normalizedToken === '热');
    expect(hot).toBeDefined();
    repo.reviewMissingToken(hot.id, {
      status: 'resolved',
      resolvedPictogramId: 'SyS0fA96XqtW',
      reviewedByCaregiver: true
    });
    await act(async () => {
      wrapper.setProps({ missingTokenRecords: repo.loadMissingTokens() });
    });
    wrapper.update();
    expect(
      wrapper
        .find('img')
        .someWhere(n => n.prop('src') === '/symbols/mulberry/hot_person.svg')
    ).toBe(false);
    expect(
      wrapper
        .find('ForwardRef(TextField)')
        .first()
        .prop('value')
    ).toBe('水太热');
  } finally {
    wrapper.unmount();
    jest.useRealTimers();
    localStorage.clear();
  }
});
