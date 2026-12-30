import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import ProgressiveActionIcon, { clearProgressiveIconCache } from './ProgressiveActionIcon';

let instances, originalImage, originalMatch, originalConnection;
beforeEach(() => {
  clearProgressiveIconCache(); jest.useFakeTimers(); instances = [];
  originalImage = window.Image; originalMatch = window.matchMedia;
  originalConnection = Object.getOwnPropertyDescriptor(navigator, 'connection');
  window.Image = class { constructor() { instances.push(this); } decode() { return Promise.resolve(); } };
  window.matchMedia = () => ({ matches: false });
  Object.defineProperty(navigator, 'connection', { configurable: true, value: { effectiveType: '4g' } });
});
afterEach(() => {
  window.Image = originalImage; window.matchMedia = originalMatch;
  if (originalConnection) Object.defineProperty(navigator, 'connection', originalConnection); else delete navigator.connection;
  jest.useRealTimers();
});
test('renders static immediately, loads in idle time and reuses decoded cache', async () => {
  const w = mount(<ProgressiveActionIcon kind="voice" animatedSrc="/motion.svg" />);
  expect(w.find('svg')).toHaveLength(1); expect(w.find('img')).toHaveLength(0);
  act(() => jest.advanceTimersByTime(1));
  await act(async () => { instances[0].onload(); await Promise.resolve(); }); w.update();
  expect(w.find('img')).toHaveLength(1); w.unmount();
  const next = mount(<ProgressiveActionIcon kind="voice" animatedSrc="/motion.svg" />);
  next.update(); expect(next.find('img')).toHaveLength(1); next.unmount();
});
test.each([{ effectiveType: '2g' }, { saveData: true }])('keeps static on constrained connection %j', connection => {
  Object.defineProperty(navigator, 'connection', { configurable: true, value: connection });
  const w = mount(<ProgressiveActionIcon kind="voice" animatedSrc="/motion.svg" />);
  act(() => jest.runOnlyPendingTimers()); expect(w.find('img')).toHaveLength(0); expect(instances).toHaveLength(0); w.unmount();
});

test('W21 cancels delayed enhancement on downgrade and restores it without remounting', async () => {
  const connection = Object.assign(new EventTarget(), { effectiveType: '4g' });
  Object.defineProperty(navigator, 'connection', { configurable: true, value: connection });
  const wrapper = mount(<ProgressiveActionIcon kind="voice" animatedSrc="/idle.svg" />);
  const change = type => {
    connection.effectiveType = type;
    act(() => { connection.dispatchEvent(new Event('change')); });
    wrapper.update();
  };
  try {
    act(() => { jest.advanceTimersByTime(2); });
    const late = instances[0].onload;
    change('3g');
    await act(async () => { await late(); });
    expect(wrapper.find('img')).toHaveLength(0);
    change('4g');
    act(() => { jest.advanceTimersByTime(2); });
    await act(async () => { await instances[1].onload(); });
    wrapper.update();
    expect(wrapper.find('img')).toHaveLength(1);
    change('2g');
    expect(wrapper.find('img')).toHaveLength(0);
    expect(wrapper.find('svg')).toHaveLength(1);
  } finally { wrapper.unmount(); }
});
test('keeps static for reduced motion and on loading error', () => {
  window.matchMedia = () => ({ matches: true });
  const w = mount(<ProgressiveActionIcon kind="voice" animatedSrc="/motion.svg" />);
  expect(instances).toHaveLength(0); w.unmount();
  window.matchMedia = () => ({ matches: false });
  const next = mount(<ProgressiveActionIcon kind="voice" animatedSrc="/bad.svg" />);
  act(() => jest.advanceTimersByTime(1)); act(() => instances[0].onerror()); next.update();
  expect(next.find('img')).toHaveLength(0); next.unmount();
});
