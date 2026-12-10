import React from 'react';
import { mount } from 'enzyme';
import fs from 'fs';
import path from 'path';
import boardsFixture from '../../../api/boards.json';
import EmergencyCommunicationDialog from './EmergencyCommunicationDialog.component';
import PatientActionButton from './PatientActionButton.component';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';

describe('EmergencyCommunicationDialog', () => {
  test('speaks and records an emergency phrase from an independent screen', () => {
    const onSpeak = jest.fn();
    const onConfirm = jest.fn();
    const onClose = jest.fn();
    const wrapper = mount(
      <EmergencyCommunicationDialog
        open
        onClose={onClose}
        onSpeak={onSpeak}
        onConfirm={onConfirm}
      />
    );

    wrapper
      .find('[data-emergency-phrase="help"]')
      .first()
      .simulate('click');
    wrapper.update();

    expect(onSpeak).toHaveBeenCalledWith('帮帮我');
    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        direction: 'express',
        sentence: '帮帮我'
      })
    );
    expect(wrapper.text()).toContain('帮帮我');
    expect(
      wrapper.find('.CommunicationSupportPanel__displayOverlay')
    ).toHaveLength(0);
    expect(wrapper.find('[data-emergency-phrase="help"] img').prop('src')).toBe(
      '/symbols/arasaac/picinterpreter-care/32648.png'
    );
    expect(
      wrapper
        .find(PatientActionButton)
        .filterWhere(
          button => button.prop('action') === PATIENT_ACTION_IDS.back
        )
    ).toHaveLength(1);
    wrapper.unmount();
  });

  test.each([['default boards', boardsFixture.advanced], ['no boards', []]])(
    'renders the audited offline assets with %s',
    (_, boards) => {
      const expected = {
        help: '/symbols/arasaac/picinterpreter-care/32648.png',
        pain: '/symbols/arasaac/picinterpreter-care/2367.png',
        doctor: '/symbols/arasaac/picinterpreter-care/32085.png',
        scared: '/symbols/mulberry/afraid_man.svg',
        uncomfortable: '/symbols/arasaac/picinterpreter-care/32528.png',
        quiet: '/symbols/mulberry/quiet.svg',
        water: '/symbols/arasaac/picinterpreter-care/37207.png',
        toilet: '/symbols/arasaac/picinterpreter-care/37331.png'
      };
      const wrapper = mount(
        <EmergencyCommunicationDialog
          open
          boards={boards}
          onClose={jest.fn()}
          onSpeak={jest.fn()}
          onConfirm={jest.fn()}
        />
      );
      const buttons = wrapper.find('button[data-emergency-phrase]');
      const urls = buttons.map(button => {
        const url = button.find('img').prop('src');
        expect(url).toBe(expected[button.prop('data-emergency-phrase')]);
        expect(url).not.toContain('pi-core-i');
        expect(button.text()).not.toContain('!');
        expect(
          fs.statSync(path.join(process.cwd(), 'public', url)).isFile()
        ).toBe(true);
        return url;
      });
      expect(new Set(urls).size).toBe(8);
      wrapper.unmount();
    }
  );
});
