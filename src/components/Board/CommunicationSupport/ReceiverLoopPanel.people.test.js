import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import Button from '@material-ui/core/Button';
import TextField from '@material-ui/core/TextField';
import ReceiverLoopPanel from './ReceiverLoopPanel.component';
import { buildPersonalPictogramTileDTO } from '../../../common/communicationSupport/pictogramMetadataSuggestion';
import { createBoardDTO } from '../../../common/communicationSupport/dto';
import { createCommunicationRepository } from '../../../common/communicationSupport/repository';
import { cboardImportAdapter } from '../../Settings/Import/Import.helpers';
import { filterPublicPictureTokens } from '../../../common/communicationSupport/personalPeople';
import { buildCommunicationTileCatalog } from '../../../common/communicationSupport/symbolMatching';

jest.mock('../Symbol', () => props => (
  <img alt={props.label} src={props.image} />
));
jest.mock('./ReceiverDisplay.component', () => () => null);

test.each([['paste', '家人和亲友'], ['voice', '家人和亲友'], ['paste', '旧图板'], ['voice', '旧图板']])(
  'CBoard JSON family photo keeps its full name through Cantonese %s (%s)',
  async (source, name) => {
    const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB9kAAAAASUVORK5CYII=';
    const file = new File([JSON.stringify([{
      id: 'synthetic-family-board',
      name,
      tiles: [{ id: 'synthetic-family-person', label: '陳思靜', image }]
    }])], 'legacy-boards.json', { type: 'application/json' });
    const boards = await cboardImportAdapter(file, null, []);
    expect(filterPublicPictureTokens(['陳思靜', '洗澡'], buildCommunicationTileCatalog(boards))).toEqual(['洗澡']);
    const findButton = (wrapper, label) => wrapper.find(Button)
      .filterWhere(node => node.text() === label).first();
    let finalVoice;
    const wrapper = mount(
      <ReceiverLoopPanel boards={boards} onJumpBoard={jest.fn()} onApplyOutput={jest.fn()}
        speech={{ isAvailable: true, startListening: callback => { finalVoice = callback; } }}
      />
    );
    jest.useFakeTimers();
    try {
      if (source === 'voice') {
        act(() => { findButton(wrapper, '语音输入').simulate('click'); });
        act(() => finalVoice('搵陳思靜沖涼'));
      } else {
        act(() => wrapper.find(TextField).first().prop('onChange')({ target: { value: '搵陳思靜沖涼' } }));
        wrapper.update();
        act(() => { findButton(wrapper, '生成图片序列').simulate('click'); });
      }
      await act(async () => jest.runOnlyPendingTimers());
      wrapper.update();
      expect(wrapper.find('.CommunicationSupportPanel__token').map(node => node.text())).toEqual(['找', '陳思靜', '洗澡']);
      expect(wrapper.find('img').someWhere(node => node.prop('src') === image)).toBe(true);
    } finally {
      wrapper.unmount();
      jest.useRealTimers();
    }
  }
);

test('real matcher presents same-name photos, confirms one and restores without a request', async () => {
  jest.useFakeTimers();
  const board = createBoardDTO({
    id: 'device_private_people',
    name: '合成人物',
    tiles: ['a', 'b'].map(id =>
      buildPersonalPictogramTileDTO({
        id,
        boardId: 'device_private_people',
        label: '林知岚',
        category: 'people',
        image: `synthetic-private://${id}`
      })
    )
  });
  const values = new Map();
  const repo = createCommunicationRepository({
    storage: {
      getItem: key => values.get(key),
      setItem: (key, value) => values.set(key, value)
    }
  });
  const onRecordMissingTokens = jest.fn();
  const onAiResegment = jest.fn();
  const props = {
    boards: [board],
    onJumpBoard: jest.fn(),
    onApplyOutput: jest.fn(),
    onCreateDraft: repo.createReceiverDraft,
    onUpdateDraft: repo.updateReceiverDraft,
    onRecordMissingTokens,
    onAiResegment
  };
  let wrapper = mount(<ReceiverLoopPanel {...props} />);
  act(() =>
    wrapper
      .find(TextField)
      .first()
      .prop('onChange')({ target: { value: '林知岚' } })
  );
  wrapper.update();
  act(() => {
    wrapper
      .find(Button)
      .filterWhere(node => node.text() === '生成图片序列')
      .simulate('click');
  });
  await act(async () => jest.runOnlyPendingTimers());
  wrapper.update();
  expect(wrapper.find('[aria-label="确认林知岚指谁"]').length).toBe(1);
  const choices = wrapper.find('[aria-label="确认林知岚指谁"]').find(Button);
  expect(choices).toHaveLength(2);
  act(() => {
    choices.at(1).simulate('click');
  });
  wrapper.update();
  expect(
    repo.loadResumableReceiverRecord().pictogramSequence[0].pictogramId
  ).toBe('b');
  wrapper.unmount();
  wrapper = mount(
    <ReceiverLoopPanel
      {...props}
      initialRecord={JSON.parse(
        JSON.stringify(repo.loadResumableReceiverRecord())
      )}
    />
  );
  expect(
    wrapper.find('img[src="synthetic-private://b"]').length
  ).toBeGreaterThan(0);
  expect(wrapper.find('[aria-label="确认林知岚指谁"]').length).toBe(0);
  expect(onRecordMissingTokens).not.toHaveBeenCalled();
  expect(onAiResegment).not.toHaveBeenCalled();
  wrapper.unmount();
  jest.useRealTimers();
});
