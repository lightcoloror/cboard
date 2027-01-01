import React from 'react';
import { shallow } from 'enzyme';
import { Settings } from './Settings.component';
import messages from './Settings.messages';


jest.mock('./Tuyujia/Tuyujia.messages', () => ({
  releaseTitle: { id: 'releaseTitle' },
  betaChannel: { id: 'betaChannel' },
  stableChannel: { id: 'stableChannel' }
}));

jest.mock('./Settings.messages', () => ({
  __esModule: true,
  default: {
    settings: {
      id: 'cboard.components.Settings.settings',
      defaultMessage: 'Settings'
    },
    people: {
      id: 'cboard.components.Settings.people',
      defaultMessage: 'People'
    },
    guest: {
      id: 'cboard.components.Settings.guest',
      defaultMessage: 'Guest'
    },
    loginSignup: {
      id: 'cboard.components.Settings.loginSignup',
      defaultMessage: 'Login / Sign Up'
    },
    language: {
      id: 'cboard.components.Settings.language',
      defaultMessage: 'Language'
    },
    speech: {
      id: 'cboard.components.Settings.speech',
      defaultMessage: 'Speech'
    },
    system: {
      id: 'cboard.components.Settings.system',
      defaultMessage: 'System'
    },
    export: {
      id: 'cboard.components.Settings.export',
      defaultMessage: 'Export'
    },
    import: {
      id: 'cboard.components.Settings.import',
      defaultMessage: 'Import'
    },
    symbols: {
      id: 'cboard.components.Settings.symbols',
      defaultMessage: 'Symbols'
    },
    display: {
      id: 'cboard.components.Settings.display',
      defaultMessage: 'Display'
    },
    scanning: {
      id: 'cboard.components.Settings.scanning',
      defaultMessage: 'Scanning'
    },
    navigation: {
      id: 'cboard.components.Settings.navigation',
      defaultMessage: 'Navigation'
    },
    communicationSupport: {
      id: 'cboard.components.Settings.communicationSupport',
      defaultMessage: 'Communication Support'
    },
    help: {
      id: 'cboard.components.Settings.help',
      defaultMessage: 'Help'
    },
    userHelp: {
      id: 'cboard.components.Settings.userHelp',
      defaultMessage: 'User Help'
    },
    about: {
      id: 'cboard.components.Settings.about',
      defaultMessage: 'About Cboard'
    },
    donate: {
      id: 'cboard.components.Settings.donate',
      defaultMessage: 'Donate'
    },
    feedback: {
      id: 'cboard.components.Settings.feedback',
      defaultMessage: 'Feedback'
    },
    enableTour: {
      id: 'cboard.components.Settings.enableTour',
      defaultMessage: 'Enable tour'
    }
  }
}));

const COMPONENT_PROPS = {
  isLogged: false,
  logout: jest.fn(),
  user: {},
  intl: {
    formatMessage: jest.fn(message => message.defaultMessage || message.id)
  },
  isDownloadingLang: false,
  isSettingsTourEnabled: false,
  isInFreeCountry: true,
  disableTour: jest.fn(),
  history: {
    replace: jest.fn()
  },
  location: {
    pathname: '/settings/communication-support'
  }
};

describe('Settings component', () => {
  test('Care actions arrive at the native board with state intact', () => {
    const history = { replace: jest.fn() };
    const view = new Settings({ ...COMPONENT_PROPS, history, isLogged: true });
    view.navigateWithBoardAction('passport');
    expect(history.replace).toHaveBeenCalledWith({
      pathname: '/native-board', state: { boardAction: 'passport' }
    });
  });
  test('includes communication support section entry', () => {
    const wrapper = shallow(<Settings {...COMPONENT_PROPS} />);
    const communicationSection = wrapper
      .find('SettingsSection')
      .findWhere(
        section =>
          section.prop('subheader') &&
          section.prop('subheader').defaultMessage === '家庭照护'
      )
      .first();

    expect(communicationSection.exists()).toBe(true);
    expect(communicationSection.prop('settings')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          url: '/settings/communication-support',
          text: messages.communicationSupport
        })
      ])
    );
    expect(
      communicationSection.find('EmergencyCustomSlotSettings').exists()
    ).toBe(true);
  });

  test('groups native settings in four organized sections', () => {
    const wrapper = shallow(<Settings {...COMPONENT_PROPS} />);
    const sectionIds = wrapper
      .find('SettingsSection')
      .map(section => section.prop('subheader').defaultMessage);

    expect(sectionIds).toEqual([
      '图库与图板管理',
      '患者与语音',
      '家庭照护',
      '高级设置'
    ]);
  });

  test('focuses on advanced settings when visiting /settings/advanced or ?section=advanced', () => {
    const advancedByPath = shallow(
      <Settings
        {...COMPONENT_PROPS}
        location={{ pathname: '/settings/advanced', search: '' }}
      />
    );
    expect(
      advancedByPath
        .find('SettingsSection')
        .map(section => section.prop('subheader').defaultMessage)
    ).toEqual(['高级设置']);
    expect(
      advancedByPath.find('[data-testid="settings-advanced-panel"]').exists()
    ).toBe(true);
    expect(
      advancedByPath.find('[data-testid="settings-nav-all"]').prop('to')
    ).toBe('/settings');

    const advancedByQuery = shallow(
      <Settings
        {...COMPONENT_PROPS}
        location={{ pathname: '/settings', search: '?section=advanced' }}
      />
    );
    expect(
      advancedByQuery
        .find('SettingsSection')
        .map(section => section.prop('subheader').defaultMessage)
    ).toEqual(['高级设置']);
  });

  test('shows only the masked account phone in settings', () => {
    const wrapper = shallow(
      <Settings
        {...COMPONENT_PROPS}
        isLogged
        user={{
          name: '照护者',
          phoneMasked: '138****8000',
          phone: '13800138000'
        }}
      />
    );
    const peopleSection = wrapper
      .find('SettingsSection')
      .findWhere(section =>
        (section.prop('settings') || []).some(
          item => item.url === '/settings/people'
        )
      )
      .first();
    const accountEntry = peopleSection
      .prop('settings')
      .find(item => item.url === '/settings/people');

    expect(accountEntry.secondary).toBe('照护者 · 138****8000');
    expect(accountEntry.secondary).not.toContain('13800138000');
  });

  test('omits language and overseas ARASAAC symbols entries from settings sections', () => {
    const wrapper = shallow(<Settings {...COMPONENT_PROPS} />);
    const allUrls = wrapper
      .find('SettingsSection')
      .reduce(
        (acc, section) =>
          acc.concat((section.prop('settings') || []).map(item => item.url)),
        []
      )
      .filter(Boolean);

    expect(allUrls).not.toContain('/settings/language');
    expect(allUrls).not.toContain('/settings/symbols');
    expect(allUrls).toContain('/settings/display');
    expect(allUrls).toContain('/settings/navigation');
    expect(allUrls).toContain('/settings/speech');
  });
});
