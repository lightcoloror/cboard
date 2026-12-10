import React from 'react';
import { shallow } from 'enzyme';
import { LanguageProvider } from '../LanguageProvider.container';
import { importTranslation } from '../../../i18n';
import { DEFAULT_LANG } from '../../../components/App/App.constants';
import { setLangs } from '../LanguageProvider.actions';
import languageProviderReducer from '../LanguageProvider.reducer';

jest.mock('../../../i18n', () => ({
  ...jest.requireActual('../../../i18n'),
  importTranslation: jest.fn()
}));

beforeEach(() => {
  importTranslation.mockReset().mockResolvedValue({});
});

it('renders without crashing', () => {
  const props = {
    lang: '',
    setLangs: () => {},
    changeLang: () => {}
  };
  shallow(
    <LanguageProvider {...props}>
      <div />
    </LanguageProvider>
  );
});

it('keeps a language array and preserves props when a translation fails', async () => {
  importTranslation.mockRejectedValue(
    new Error('Translation chunk unavailable')
  );
  const platformLangs = ['zh-CN'];
  const props = {
    lang: 'zh-CN',
    platformLangs,
    setLangs: jest.fn(),
    changeLang: jest.fn(),
    showNotification: jest.fn()
  };
  const wrapper = shallow(
    <LanguageProvider {...props}>
      <div />
    </LanguageProvider>,
    { disableLifecycleMethods: true }
  );

  wrapper.instance().fetchMessages('zh-CN');
  await Promise.resolve();
  await Promise.resolve();

  expect(props.setLangs).toHaveBeenCalledWith(['zh-CN', DEFAULT_LANG]);
  expect(platformLangs).toEqual(['zh-CN']);
  const fallbackLangs = props.setLangs.mock.calls[0][0];
  expect(
    languageProviderReducer(undefined, setLangs(fallbackLangs)).langs
  ).toEqual([DEFAULT_LANG, 'zh-CN']);
  expect(props.changeLang).toHaveBeenCalledWith(DEFAULT_LANG);
  expect(props.showNotification).toHaveBeenCalled();
  wrapper.unmount();
});

it('renders with bundled messages if the default translation chunk fails', async () => {
  importTranslation.mockRejectedValue(new Error('Offline chunk miss'));
  const changeLang = jest.fn();
  const wrapper = shallow(
    <LanguageProvider lang={DEFAULT_LANG} platformLangs={[DEFAULT_LANG]}
      changeLang={changeLang} showNotification={jest.fn()}>
      <div id="offline-board" />
    </LanguageProvider>
  );
  await Promise.resolve();
  await Promise.resolve();
  expect(wrapper.find('#offline-board').exists()).toBe(true);
  expect(Object.keys(wrapper.prop('messages')).length).toBeGreaterThan(0);
  expect(changeLang).not.toHaveBeenCalled();
  wrapper.unmount();
});
