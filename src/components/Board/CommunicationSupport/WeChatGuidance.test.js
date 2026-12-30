import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { WeChatBanner, WeChatSpeechHint, isWeChatBrowser } from './WeChatGuidance';

const userAgent = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
const setUA = value => Object.defineProperty(navigator, 'userAgent', { configurable: true, value });
afterEach(() => {
  if (userAgent) Object.defineProperty(navigator, 'userAgent', userAgent);
  else delete navigator.userAgent;
  if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
  else delete navigator.clipboard;
  sessionStorage.clear();
  jest.restoreAllMocks();
});

test('banner appears only in WeChat and dismissal lasts for the session', () => {
  setUA('Android MicroMessenger');
  expect(isWeChatBrowser()).toBe(true);
  const wrapper = mount(<WeChatBanner />);
  expect(wrapper.text()).toContain('微信内语音功能可能受限');
  wrapper.find('button[aria-label="关闭微信提示"]').simulate('click');
  expect(wrapper.isEmptyRender()).toBe(true);
  wrapper.unmount();
  const next = mount(<WeChatBanner />);
  expect(next.isEmptyRender()).toBe(true);
  next.unmount();
  setUA('Chrome');
  expect(mount(<WeChatBanner />).isEmptyRender()).toBe(true);
  expect(mount(<WeChatSpeechHint />).isEmptyRender()).toBe(true);
});

test('copies a link and shows feedback, including execCommand fallback', async () => {
  setUA('iPhone MicroMessenger');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: jest.fn().mockRejectedValue(new Error('unavailable')) } });
  const copy = jest.fn(() => true);
  const old = document.execCommand;
  document.execCommand = copy;
  const wrapper = mount(<WeChatBanner />);
  expect(wrapper.text()).toContain('Safari / Chrome / Edge');
  await act(async () => { wrapper.find('button').first().simulate('click'); await Promise.resolve(); });
  wrapper.update();
  expect(copy).toHaveBeenCalledWith('copy');
  expect(wrapper.text()).toContain('已复制');
  wrapper.unmount();
  document.execCommand = old;
});

test('voice failure guidance is restricted to WeChat', () => {
  setUA('Android MicroMessenger');
  const wrapper = mount(<WeChatSpeechHint />);
  expect(wrapper.text()).toContain('Chrome / Edge');
  expect(wrapper.text()).toContain('复制链接');
  wrapper.unmount();
});

test('compact board guidance mentions offline use and can be dismissed', () => {
  setUA('iPhone MicroMessenger');
  const wrapper = mount(<WeChatBanner compact />);
  expect(wrapper.text()).toContain('添加到桌面，缓存后离线使用');
  wrapper.find('button[aria-label="关闭微信提示"]').simulate('click');
  expect(wrapper.isEmptyRender()).toBe(true);
  wrapper.unmount();
});
