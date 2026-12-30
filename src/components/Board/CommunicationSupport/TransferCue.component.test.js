import React from 'react';
import { mount } from 'enzyme';
import TransferCue from './TransferCue.component';

test('keeps the people in place, reverses the transfer and preserves a refusal', () => {
  const cue = mount(<TransferCue text="你给我水" />);
  expect(cue.text()).toBe('←');
  const icons = () => cue.find('img').map(img => img.prop('src'));
  const original = icons();
  expect(original).toEqual(['/symbols/arasaac/me.png', '/symbols/arasaac/water.png', '/symbols/arasaac/you.png']);
  cue.setProps({ text: '我给你水' });
  expect(cue.text()).toBe('→');
  expect(icons()).toEqual(original);
  cue.setProps({ text: '不要你给我水' });
  expect(icons()[0]).toBe('/symbols/arasaac/no.png');
  expect(cue.text()).toBe('←');
  for (const text of ['我要喝水', '给我水', '不要给我水', '请把水递给我。']) {
    cue.setProps({ text });
    expect(icons()).toEqual([]);
    expect(cue.text()).toBe('');
  }
  cue.unmount();
});
