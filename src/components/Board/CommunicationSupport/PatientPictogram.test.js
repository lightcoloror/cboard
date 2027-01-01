import fs from 'fs';
import path from 'path';
import React from 'react';
import { mount } from 'enzyme';
import PatientPictogram from './PatientPictogram';
import QuickSuggestionTrack from './QuickSuggestionTrack';
import pictureGroups from '../../../common/communicationSupport/patientSemanticPictures.json';

test('quick chips keep the complete intrinsic picture box and use a family scene if it fails', () => {
  const onSelect = jest.fn();
  const family = { id: 'family', label: '请叫家人', image: '/family-broken.png' };
  const wrapper = mount(<QuickSuggestionTrack onSelect={onSelect}
    items={[family, { id: 'water', label: '水' }, { id: 'call', label: '呼叫家人' }]} />);
  try {
    const chips = () => wrapper.find('button.Board__zoneCItem');
    expect(chips().at(0).find('img').props()).toMatchObject({
      src: family.image, width: 40, height: 40, style: { objectFit: 'contain' }
    });
    chips().at(0).find('img').simulate('error');
    expect(chips().at(0).find('img[data-patient-icon="callFamily"]').prop('src')).toBe('/symbols/tuyujia/call-family.svg');
    expect(chips().at(1).find('img').prop('src')).toBe('/symbols/mulberry/water.svg');
    expect(chips().at(2).find('img[data-patient-icon="callFamily"]').exists()).toBe(true);
    chips().at(0).simulate('click');
    expect(onSelect).toHaveBeenCalledWith(family);
  } finally {
    wrapper.unmount();
  }
});

test('unknown or unavailable words keep a partner-assistance visual', () => {
  const wrapper = mount(<PatientPictogram image="/bad.png" label="陌生专名" />);
  try {
    wrapper.find('img').simulate('error');
    expect(wrapper.find('img[data-patient-icon="explain"]').exists()).toBe(true);
    wrapper.setProps({ label: '水', image: undefined });
    wrapper.find('img').simulate('error');
    expect(wrapper.find('img[data-patient-icon="explain"]').exists()).toBe(true);
    wrapper.setProps({ label: '呼吸困难' });
    expect(wrapper.find('img[data-patient-icon="breath"]').exists()).toBe(true);
  } finally {
    wrapper.unmount();
  }
});

test('every packaged semantic fallback points to a real local image with exact filename case', () => {
  for (const [image] of pictureGroups.filter(([visual]) => visual.startsWith('/'))) {
    const file = path.resolve(__dirname, '../../../../public', '.' + image);
    expect(fs.readdirSync(path.dirname(file))).toContain(path.basename(file));
    expect(fs.statSync(file).size).toBeGreaterThan(0);
  }
});
