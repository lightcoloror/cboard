import React from 'react';
import { shallow } from 'enzyme';
import { LanguageProvider } from '../LanguageProvider.container';
import { importTranslation } from '../../../i18n';
import { DEFAULT_LANG } from '../../../components/App/App.constants';
import { setLangs } from '../LanguageProvider.actions';
import languageProviderReducer from '../LanguageProvider.reducer';
import { seeds } from '../../../testProperty';

jest.mock('../../../i18n', () => ({
  ...jest.requireActual('../../../i18n'),
  importTranslation: jest.fn()
}));

beforeEach(() => {
  importTranslation.mockReset().mockResolvedValue({});
});

it('W21 renders the board while translations hang, fail or finish out of order', () =>
  seeds(212100, 256, pick => Array.from({ length: 1 + pick(6) }, () => pick(4)), async trace => {
    if (!trace.length) return;
    const calls = [];
    importTranslation.mockImplementation(lang => new Promise((resolve, reject) => {
      calls.push({ lang, resolve, reject });
    }));
    const props = { setLangs: jest.fn(), changeLang: jest.fn(), showNotification: jest.fn() };
    const wrapper = shallow(<LanguageProvider {...props} lang="zh-CN"><button>是</button></LanguageProvider>);
    try {
      const usable = () => expect(wrapper.find('button')).toHaveLength(1);
      usable();
      wrapper.setProps({ lang: 'fr-FR' });
      usable();
      wrapper.setProps({ lang: 'zh-CN' });
      for (const step of trace) {
        if (step === 0) calls[0].resolve({ word: 'old' });
        if (step === 1) calls[1].reject(new Error('dropped chunk'));
        if (step === 2) calls[2].resolve({ word: 'current' });
        if (step === 3) calls[2].reject(new Error('dropped current chunk'));
        await Promise.resolve();
        await Promise.resolve();
        wrapper.update();
        usable();
        expect(wrapper.prop('messages').word).not.toBe('old');
      }
      if (trace.includes(2) && (!trace.includes(3) || trace.indexOf(2) < trace.indexOf(3))) {
        expect(wrapper.prop('messages').word).toBe('current');
      }
      if (!trace.includes(3)) expect(props.changeLang).not.toHaveBeenCalled();
    } finally { wrapper.unmount(); }
  }));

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
  importTranslation.mockRejectedValue(new Error('Translation chunk unavailable'));
  const platformLangs = ['zh-CN'];
  const props = {
    lang: 'zh-CN',
    platformLangs,
    setLangs: jest.fn(),
    changeLang: jest.fn(),
    showNotification: jest.fn()
  };
  const wrapper = shallow(
    <LanguageProvider {...props}><div /></LanguageProvider>,
    { disableLifecycleMethods: true }
  );

  wrapper.instance().fetchMessages('zh-CN');
  await Promise.resolve();
  await Promise.resolve();

  expect(props.setLangs).toHaveBeenCalledWith(['zh-CN', DEFAULT_LANG]);
  expect(platformLangs).toEqual(['zh-CN']);
  const fallbackLangs = props.setLangs.mock.calls[0][0];
  expect(languageProviderReducer(undefined, setLangs(fallbackLangs)).langs)
    .toEqual([DEFAULT_LANG, 'zh-CN']);
  expect(props.changeLang).toHaveBeenCalledWith(DEFAULT_LANG);
  expect(props.showNotification).toHaveBeenCalled();
  wrapper.unmount();
});
