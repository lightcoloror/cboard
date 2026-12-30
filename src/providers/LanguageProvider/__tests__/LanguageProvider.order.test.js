import React from 'react';
import { shallow } from 'enzyme';
import { LanguageProvider } from '../LanguageProvider.container';
import { importTranslation, startupMessages } from '../../../i18n';

jest.mock('../../../i18n', () => ({
  ...jest.requireActual('../../../i18n'),
  importTranslation: jest.fn()
}));
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
const setup = () => {
  const props = {
    lang: 'en-GB',
    platformLangs: ['zh-CN'],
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
  return { props, wrapper };
};
beforeEach(() => importTranslation.mockReset());

it('keeps the active Chinese dictionary when an older English request completes later', async () => {
  const old = deferred(),
    current = deferred();
  importTranslation
    .mockReturnValueOnce(old.promise)
    .mockReturnValueOnce(current.promise);
  const { wrapper } = setup();
  wrapper.instance().fetchMessages('en-GB');
  wrapper.setProps({ lang: 'zh-CN' });
  wrapper.instance().fetchMessages('zh-CN');
  const zh = {
    'symbol.descriptiveState.no': '不',
    'cboard.symbol.please': '请'
  };
  current.resolve(zh);
  await settle();
  expect(wrapper.state('messages')).toEqual(zh);
  old.resolve({ 'symbol.descriptiveState.no': 'no' });
  await settle();
  expect(wrapper.state('messages')).toEqual(zh);
  wrapper.unmount();
});

it('does not roll back language or notify for a stale failed request', async () => {
  const old = deferred(),
    current = deferred();
  importTranslation
    .mockReturnValueOnce(old.promise)
    .mockReturnValueOnce(current.promise);
  const { props, wrapper } = setup();
  wrapper.instance().fetchMessages('en-GB');
  wrapper.setProps({ lang: 'zh-CN' });
  wrapper.instance().fetchMessages('zh-CN');
  current.resolve({ active: 'zh-CN' });
  await settle();
  old.reject(new Error('old translation unavailable'));
  await settle();
  expect(props.changeLang).not.toHaveBeenCalled();
  expect(props.showNotification).not.toHaveBeenCalled();
  expect(wrapper.state('messages')).toEqual({ active: 'zh-CN' });
  wrapper.unmount();
});

it('does not expose the old dictionary while the active Chinese request is pending', async () => {
  const old = deferred(),
    current = deferred();
  importTranslation
    .mockReturnValueOnce(old.promise)
    .mockReturnValueOnce(current.promise);
  const { wrapper } = setup();
  wrapper.instance().fetchMessages('en-GB');
  wrapper.setProps({ lang: 'zh-CN' });
  wrapper.instance().fetchMessages('zh-CN');
  old.resolve({ 'symbol.descriptiveState.no': 'no' });
  await settle();
  expect(wrapper.state('messages')).toBeNull();
  expect(wrapper.isEmptyRender()).toBe(false);
  expect(wrapper.prop('locale')).toBe('zh');
  expect(wrapper.prop('messages')).toBe(startupMessages('zh-CN'));
  expect(wrapper.prop('messages')).not.toEqual({ active: 'en' });
  current.resolve({ 'symbol.descriptiveState.no': '不' });
  await settle();
  expect(wrapper.state('messagesLang')).toBe('zh-CN');
  expect(wrapper.isEmptyRender()).toBe(false);
  wrapper.unmount();
});

it('keeps only the newest request when switching A to B to A', async () => {
  const first = deferred(),
    second = deferred(),
    last = deferred();
  importTranslation
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise)
    .mockReturnValueOnce(last.promise);
  const { wrapper } = setup();
  wrapper.instance().fetchMessages('en-GB');
  wrapper.setProps({ lang: 'zh-CN' });
  wrapper.instance().fetchMessages('zh-CN');
  wrapper.setProps({ lang: 'en-GB' });
  wrapper.instance().fetchMessages('en-GB');
  last.resolve({ active: 'new-A' });
  await settle();
  first.resolve({ active: 'old-A' });
  second.resolve({ active: 'B' });
  await settle();
  expect(wrapper.state('messages')).toEqual({ active: 'new-A' });
  wrapper.unmount();
});

it('invalidates late success and failure after unmount', async () => {
  const pending = deferred();
  importTranslation.mockReturnValueOnce(pending.promise);
  const { wrapper, props } = setup();
  const instance = wrapper.instance();
  instance.fetchMessages('en-GB');
  const setState = jest.spyOn(instance, 'setState');
  wrapper.unmount();
  pending.resolve({ active: 'old' });
  await settle();
  expect(setState).not.toHaveBeenCalled();
  expect(props.changeLang).not.toHaveBeenCalled();
});

it('does not render a previous dictionary under a newly selected language', async () => {
  importTranslation.mockResolvedValueOnce({ active: 'en' });
  const { wrapper } = setup();
  wrapper.instance().fetchMessages('en-GB');
  await settle();
  expect(wrapper.isEmptyRender()).toBe(false);
  wrapper.setProps({ lang: 'zh-CN' });
  expect(wrapper.isEmptyRender()).toBe(false);
  expect(wrapper.prop('locale')).toBe('zh');
  expect(wrapper.prop('messages')).toBe(startupMessages('zh-CN'));
  expect(wrapper.prop('messages')).not.toEqual({ active: 'en' });
  wrapper.unmount();
});
