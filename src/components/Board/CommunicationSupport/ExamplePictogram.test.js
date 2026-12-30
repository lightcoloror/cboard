import React from 'react';
import { mount } from 'enzyme';
import fs from 'fs';
import path from 'path';
import { ExamplePictogram } from './ExamplePictogram';
import { CBOARD_COMMUNICATION_EXAMPLE_PHRASES } from '../../../common/communicationSupport/cboardConceptProfiles';

test('each example uses an available local image and keeps the sentence as its accessible label', () => {
  for (const phrase of CBOARD_COMMUNICATION_EXAMPLE_PHRASES) {
    const wrapper = mount(<button><ExamplePictogram phrase={phrase} />{phrase}</button>);
    const image = wrapper.find('img');
    expect(image).toHaveLength(1);
    expect(image.prop('alt')).toBe('');
    expect(fs.existsSync(path.join(process.cwd(), 'public', image.prop('src')))).toBe(true);
    expect(wrapper.text()).toBe(phrase);
    image.simulate('error');
    expect(wrapper.find('img')).toHaveLength(0);
    expect(wrapper.find('svg[aria-hidden="true"]').exists()).toBe(true);
    wrapper.unmount();
  }
});
