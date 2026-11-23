import React from 'react';
import { shallow } from 'enzyme';
import CandidatePictograms, { buildCandidatePictureOptions } from './CandidatePictograms.component';
import LocalSnapshotImage from './LocalSnapshotImage.component';

const drink = { id: 'drink', label: '喝', image: '/symbols/mulberry/drink.svg' };
const water = { id: 'water', label: '水', image: '/symbols/mulberry/water.svg' };

test('a single literal candidate retains the images independently selected on the patient board', () => {
  const option = buildCandidatePictureOptions(['喝水。'], [], [drink, water]).get('喝水。');
  expect(option.needsAssistance).toBe(false);
  expect(option.pictures).toEqual([
    { token: '喝', image: drink.image },
    { token: '水', image: water.image }
  ]);
});

test('a materially different candidate cannot reuse the original images as complete evidence', () => {
  const options = buildCandidatePictureOptions(['别喝水。', '喝水？'], [], [drink, water]);
  expect(options.get('别喝水。').needsAssistance).toBe(true);
  expect(options.get('喝水？').needsAssistance).toBe(true);
});

test('opposite first-person transfers keep the participant images in fixed positions', () => {
  const patient = { token: '我', image: '/symbols/patient.png' };
  const partner = { token: '你', image: '/symbols/partner.png' };
  const middle = [
    { token: '勺子', image: '/symbols/spoon.png' },
    { token: '递给', image: '/symbols/give.png' }
  ];
  const toPartner = shallow(<CandidatePictograms pictures={[
    patient, ...middle, { ...partner, transferRecipient: true }
  ]} />);
  const toPatient = shallow(<CandidatePictograms pictures={[
    partner, ...middle, { ...patient, transferRecipient: true }
  ]} />);
  const images = tree => tree.find(LocalSnapshotImage).map(image => image.prop('src'));
  expect(images(toPartner)).toEqual([patient.image, ...middle.map(card => card.image), partner.image]);
  expect(images(toPatient)).toEqual(images(toPartner));
  expect(toPartner.find('[data-toward="partner"]')).toHaveLength(1);
  expect(toPatient.find('[data-toward="patient"]')).toHaveLength(1);
});
