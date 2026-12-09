import React from 'react';
import { shallow } from 'enzyme';
import Button from '@material-ui/core/Button';
import CandidatePictograms, { buildCandidatePictureOptions } from './CandidatePictograms.component';
import CommunicationPlaybackDialog from './CommunicationPlaybackDialog.component';
import PatientActionButton from './PatientActionButton.component';

const boards = [{
  id: 'test-board',
  tiles: ['我', '想', '喝', '水', '递给'].map((label, index) => ({
    id: `p${index}`, label, image: `/symbols/test/${index}.png`
  }))
}];

test('keeps the action pictures with their wording after the options are reordered', () => {
  const drinking = '我想喝水。';
  const passing = '请把水递给我。';
  const options = buildCandidatePictureOptions([passing, drinking], boards);

  expect([...options.keys()]).toEqual([passing, drinking]);
  expect(options.get(drinking).pictures.map(picture => picture.token)).toEqual(['我', '想', '喝', '水']);
  expect(options.get(passing).pictures.map(picture => picture.token)).toEqual(['水', '递给', '我']);
});

test('flags an unpictured negation for caregiver assistance', () => {
  const sentence = '我不要喝水。';

  expect(buildCandidatePictureOptions([sentence], boards).get(sentence).needsAssistance)
    .toBe(true);
});

test('flags different wording with identical picture cues', () => {
  const options = buildCandidatePictureOptions(['请把水递给我。', '把水递给我。'], boards);

  expect([...options.values()].every(option => option.needsAssistance)).toBe(true);
});

test('adds matching direction cues only for complete reciprocal transfers', () => {
  const people = [{ id: 'family', tiles: ['妈妈', '爸爸', '杯子', '递给'].map((label, id) => ({
    id: `transfer-${id}`, label, image: `/symbols/test/transfer-${id}.png`
  })) }];
  const pair = ['妈妈把杯子递给爸爸。', '爸爸把杯子递给妈妈。'];
  const recipients = [...buildCandidatePictureOptions(pair, people).values()]
    .map(option => option.pictures.filter(picture => picture.transferRecipient).map(picture => picture.token));
  expect(recipients).toEqual([['爸爸'], ['妈妈']]);
  expect(buildCandidatePictureOptions(pair, boards).get(pair[0]).pictures.some(picture => picture.transferRecipient))
    .toBe(false);
});

test('full-screen candidate preview exposes rejection as a separate action', () => {
  const onNeitherCandidate = jest.fn();
  const onChooseCandidate = jest.fn();
  const wrapper = shallow(<CommunicationPlaybackDialog
    open candidates={[{ text: '我喝水。' }, { text: '我不喝水。' }]}
    onNeitherCandidate={onNeitherCandidate} onChooseCandidate={onChooseCandidate}
    statusLabel="" replayLabel="重播" doneLabel="返回"
    onReplay={jest.fn()} onClose={jest.fn()}
  />);
  wrapper.find(PatientActionButton).simulate('click');
  expect(onNeitherCandidate).toHaveBeenCalledTimes(1);
  expect(onChooseCandidate).not.toHaveBeenCalled();
});

test('leaves an incomplete picture sequence outside the selectable button', () => {
  const onChooseCandidate = jest.fn();
  const wrapper = shallow(<CommunicationPlaybackDialog
    open
    candidates={[{ text: '我不要喝水。', pictureOption: {
      pictures: [{ token: '水', image: '/symbols/test/3.png' }], needsAssistance: true
    } }]}
    onChooseCandidate={onChooseCandidate}
    statusLabel=""
    replayLabel="重播"
    doneLabel="返回"
    onReplay={jest.fn()}
    onClose={jest.fn()}
  />);

  expect(wrapper.find('button.CommunicationSupportPanel__candidatePreviewChoice')).toHaveLength(0);
  expect(wrapper.find(CandidatePictograms)).toHaveLength(1);
  const caregiverButton = wrapper.find(Button).filterWhere(node => node.prop('children') === '家属辅助选择');
  expect(caregiverButton).toHaveLength(1);
  caregiverButton.simulate('click');
  expect(onChooseCandidate).toHaveBeenCalledWith(0);
});
