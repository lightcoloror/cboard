import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import FullScreenSentenceDialog from '../FullScreenSentenceDialog';

const symbols = Array.from({ length: 12 }, (_, index) => ({
  id: String(index),
  label: `图卡 ${index + 1}`,
  image: `/symbols/picture-${index + 1}.svg`
}));

const viewport = (width, height, event = 'resize') => {
  window.innerWidth = width;
  window.innerHeight = height;
  act(() => {
    window.dispatchEvent(new Event(event));
  });
};

const pointer = (x, y = 20) => ({
  pointerId: 1,
  pointerType: 'touch',
  button: 0,
  isPrimary: true,
  clientX: x,
  clientY: y
});
const touch = (x, y = 20) => ({ identifier: 1, clientX: x, clientY: y });

describe('fullscreen sentence pictures', () => {
  const originalWidth = window.innerWidth;
  const originalHeight = window.innerHeight;
  let wrapper;

  const render = () => {
    const onClose = jest.fn();
    wrapper = mount(
      <FullScreenSentenceDialog open symbols={symbols} onClose={onClose}
        onEmergency={jest.fn()} onOpenClarification={jest.fn()} />
    );
    return onClose;
  };
  const button = label => wrapper.find('button').filterWhere(node => node.text() === label);
  const image = () => wrapper.find('.ExpressImeShowCard--big img');
  const currentCard = () => wrapper.find('.ExpressImeShowCard--big').text();
  const cards = () => wrapper.find('.ExpressImeShowCard span').map(card => card.text());
  const single = () => button('逐张看').simulate('click');
  const swipe = (from, to, endY = 20) => {
    image().simulate('pointerDown', pointer(from));
    image().simulate('pointerUp', pointer(to, endY));
  };

  afterEach(() => {
    wrapper.unmount();
    viewport(originalWidth, originalHeight);
  });

  test('arrow keys page from the sequence and Space reads the sentence', () => {
    render();
    const onSpeak = jest.fn();
    wrapper.setProps({ onSpeak, sentence: '我想喝水' });
    const key = value => wrapper.find('.ExpressImeFullscreen').simulate('keydown', { key: value });
    key('ArrowRight');
    expect(currentCard()).toBe('图卡 2');
    key('ArrowLeft');
    expect(currentCard()).toBe('图卡 1');
    key(' ');
    expect(onSpeak).toHaveBeenCalledWith('我想喝水');
  });

  test('uses pointer swipes in both directions and rejects short and mostly vertical motion', () => {
    render();
    single();
    swipe(100, 140);
    swipe(100, 61);
    swipe(100, 45, 70);
    expect(currentCard()).toBe('图卡 1');
    swipe(100, 60);
    expect(currentCard()).toBe('图卡 2');
    swipe(60, 100);
    expect(currentCard()).toBe('图卡 1');
    expect(button('上一张').prop('disabled')).toBe(true);
  });

  test('uses touch swipes, preserves button taps and stops at the end', () => {
    const onClose = render();
    single();
    button('下一张').simulate('click');
    const swipeLeft = () => {
      image().simulate('touchStart', { touches: [touch(100)] });
      image().simulate('touchEnd', { touches: [], changedTouches: [touch(50)] });
    };
    swipeLeft();
    expect(currentCard()).toBe('图卡 3');
    for (let i = 0; i < symbols.length; i += 1) swipeLeft();
    expect(currentCard()).toBe('图卡 12');
    expect(button('下一张').prop('disabled')).toBe(true);
    button('上一张').simulate('click');
    expect(currentCard()).toBe('图卡 11');
    button('返回').simulate('click');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('handles combined pointer and touch delivery once and ignores cancellations', () => {
    render();
    single();
    image().simulate('pointerDown', pointer(100));
    image().simulate('touchStart', { touches: [touch(100)] });
    image().simulate('pointerUp', pointer(50));
    image().simulate('touchEnd', { touches: [], changedTouches: [touch(50)] });
    expect(currentCard()).toBe('图卡 2');
    image().simulate('pointerDown', pointer(100));
    image().simulate('pointerCancel', pointer(80));
    image().simulate('pointerUp', pointer(50));
    expect(currentCard()).toBe('图卡 2');
  });

  test('puts the complete portrait sequence in a vertical scroll area between the controls', () => {
    viewport(390, 844);
    render();
    const body = wrapper.find('.ExpressImeFullscreen__body--portrait');
    expect(body.prop('tabIndex')).toBe(0);
    expect(body.find('.ExpressImeShowCards--sequence')).toHaveLength(1);
    expect(body.find('.ExpressImeShowCard')).toHaveLength(symbols.length);
    expect(body.find('button')).toHaveLength(0);
    expect(button('逐张看').closest('header')).toHaveLength(1);
    expect(button('求助').closest('header')).toHaveLength(1);
    expect(button('一起澄清').closest('footer')).toHaveLength(1);
  });

  test('sets up a horizontal scroll track and switches axes on resize and orientationchange', () => {
    viewport(844, 390);
    render();
    const track = () => wrapper.find('.ExpressImeFullscreen__body--landscape .ExpressImeShowCards--sequence');
    expect(track().prop('tabIndex')).toBe(0);
    expect(cards()).toEqual(symbols.map(item => item.label));
    viewport(400, 400);
    wrapper.update();
    expect(track()).toHaveLength(0);
    expect(wrapper.find('.ExpressImeFullscreen__body--portrait')).toHaveLength(1);
    viewport(844, 390, 'orientationchange');
    wrapper.update();
    expect(track()).toHaveLength(1);
    expect(cards()).toEqual(symbols.map(item => item.label));
  });

  test('keeps the natural sentence with the source pictures and falls back to the joined card labels', () => {
    render();
    const sentence = () => wrapper.find('.ExpressImeShowSentence').text();
    wrapper.setProps({ sentence: '我想请你递水。' });
    expect(sentence()).toBe('我想请你递水。');
    expect(cards()).toEqual(symbols.map(item => item.label));
    single();
    expect(sentence()).toBe('我想请你递水。');
    button('一起看').simulate('click');
    wrapper.setProps({ sentence: '   ' });
    expect(sentence()).toBe(symbols.map(item => item.label).join(' · '));
  });

  test('shows a candidate sentence and all its cards on the same responsive sequence track', () => {
    viewport(844, 390);
    render();
    wrapper.setProps({ mode: 'candidate', candidates: [{ id: 'chosen', text: '我要喝水。', tokens: symbols }] });
    expect(wrapper.find('.ExpressImeShowSentence').text()).toBe('我要喝水。');
    expect(wrapper.find('.ExpressImeFullscreen__body--landscape .ExpressImeShowCards--sequence').prop('tabIndex')).toBe(0);
    expect(cards()).toEqual(['我要喝水']);
    wrapper.setProps({
      mode: 'candidate',
      candidates: [{ id: 'chosen-many', text: '我要喝水。', tokens: symbols, pictureChoice: symbols }]
    });
    expect(wrapper.find('.ExpressImeFullscreen__body--landscape .ExpressImeShowCards--sequence').prop('tabIndex')).toBe(0);
    expect(cards()).toEqual(symbols.map(item => item.label));
  });
});
