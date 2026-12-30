import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import CommunicationSupportPanel from './CommunicationSupportPanel.component';
import {
  loadCommunicationPreferences,
  saveCommunicationPreferences,
  syncHighContrastBodyClass
} from '../../../common/communicationSupport/localData';

jest.mock('../../../common/communicationSupport/communicationSpeech', () => ({
  useCommunicationSpeechRecognition: () => ({
    supported: false,
    isListening: false,
    transcript: '',
    error: null,
    start: jest.fn(),
    stop: jest.fn(),
    clear: jest.fn()
  })
}));

jest.mock('../Symbol', () => {
  return function MockSymbol(props) {
    return <div className="MockSymbol">{props.label}</div>;
  };
});

jest.mock('./ReceiverDisplay.component', () => {
  return function MockReceiverDisplay() {
    return null;
  };
});

describe('CommunicationSupportPanel high-contrast sync (P1-2)', () => {
  const baseProps = {
    boards: [],
    activeBoardId: 'root',
    output: [],
    isLogged: false,
    displaySettings: { fontSize: 'medium', uiSize: 'medium' },
    speechSettings: { rate: 1, volume: 1 },
    pictogramOrdering: { counts: {}, lastUsed: {} },
    onPictogramUsed: jest.fn(),
    onJumpBoard: jest.fn(),
    onApplyOutput: jest.fn(),
    onChangeDisplaySettings: jest.fn(),
    onChangeSpeechRate: jest.fn(),
    onSpeak: jest.fn(),
    onCancelSpeech: jest.fn()
  };

  beforeEach(() => {
    window.localStorage.clear();
    document.body.className = '';
  });

  afterEach(() => {
    document.body.className = '';
  });

  test('subscribes to preference changes without overwriting highContrast and keeps Board body class on grid change or unmount', () => {
    const boardOwner = {};
    const wrapper = mount(<CommunicationSupportPanel {...baseProps} />);
    try {
      const enabledPrefs = {
        ...loadCommunicationPreferences(),
        highContrast: true,
        gridColumns: 4
      };
      syncHighContrastBodyClass(boardOwner, true);
      act(() => {
        saveCommunicationPreferences(enabledPrefs);
      });
      wrapper.update();

      expect(
        document.body.classList.contains('CommunicationSupportHighContrast')
      ).toBe(true);

      const dialog = wrapper.find('CommunicationAccessibilityDialog');
      expect(dialog.prop('value').highContrast).toBe(true);
      act(() => {
        dialog.prop('onChange')({
          ...dialog.prop('value'),
          gridColumns: 2
        });
      });
      wrapper.update();

      expect(loadCommunicationPreferences()).toEqual(
        expect.objectContaining({
          highContrast: true,
          gridColumns: 2
        })
      );
      expect(
        document.body.classList.contains('CommunicationSupportHighContrast')
      ).toBe(true);

      // Unmounting panel while Board owns highContrast must preserve body class
      wrapper.unmount();
      expect(
        document.body.classList.contains('CommunicationSupportHighContrast')
      ).toBe(true);
    } finally {
      syncHighContrastBodyClass(boardOwner, false);
    }

    expect(
      document.body.classList.contains('CommunicationSupportHighContrast')
    ).toBe(false);
  });

  test('removes body class when standalone panel disables highContrast or unmounts', () => {
    const wrapper = mount(<CommunicationSupportPanel {...baseProps} />);
    const dialog = wrapper.find('CommunicationAccessibilityDialog');
    act(() => {
      dialog.prop('onChange')({
        ...dialog.prop('value'),
        highContrast: true
      });
    });
    wrapper.update();
    expect(
      document.body.classList.contains('CommunicationSupportHighContrast')
    ).toBe(true);

    wrapper.unmount();
    expect(
      document.body.classList.contains('CommunicationSupportHighContrast')
    ).toBe(false);
  });
});
