import React, { useContext, useEffect } from 'react';
import { act } from 'react-dom/test-utils';
import { mount } from 'enzyme';
import AnimatedTilePlayback, { AnimatedTileContext } from './AnimatedTilePlayback';
import Tile from './Tile/Tile.component';

function Media({ label }) {
  const { registerMedia, playing } = useContext(AnimatedTileContext);
  useEffect(() => registerMedia({ label, source: `/${label}.gif` }), [label, registerMedia]);
  return <span data-playing={playing}>{label}</span>;
}

function touch(type, x = 0, end = false) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const point = { identifier: 1, clientX: x, clientY: 50 };
  Object.assign(event, { touches: end ? [] : [point], changedTouches: [point] });
  return event;
}

describe('animated tile touch gestures', () => {
  let host;
  let wrapper;
  let previousHitTest;
  let select;

  function setup(touchRelease) {
    host = document.createElement('div');
    document.body.appendChild(host);
    select = jest.fn();
    act(() => {
      wrapper = mount(
        <AnimatedTilePlayback onPreview={jest.fn()}>
          {['one', 'two'].map(label => (
            <Tile key={label} data-tile-id={label} onClick={() => select(label)} touchRelease={touchRelease}>
              <Media label={label} />
            </Tile>
          ))}
        </AnimatedTilePlayback>, { attachTo: host }
      );
    });
    const [first, second] = Array.from(host.querySelectorAll('button'));
    document.elementFromPoint = jest.fn(x => x === 99 ? null : x === 50 ? second : first);
    return { first, second };
  }

  function dispatch(node, event) {
    act(() => { node.dispatchEvent(event); });
    return event;
  }

  beforeEach(() => {
    jest.useFakeTimers();
    previousHitTest = document.elementFromPoint;
  });

  afterEach(() => {
    wrapper?.unmount();
    host?.remove();
    document.elementFromPoint = previousHitTest;
    jest.useRealTimers();
  });

  it('slides through blank space to the next animation and suppresses release activation', () => {
    const { first } = setup(false);
    dispatch(first, touch('touchstart'));
    act(() => jest.advanceTimersByTime(350));
    const preview = () => document.querySelector('.AnimatedTilePreview');
    expect(preview().textContent).toBe('one');
    expect(dispatch(first, touch('touchmove', 99)).defaultPrevented).toBe(true);
    expect(preview()).toBeNull();
    expect(dispatch(first, touch('touchmove', 50)).defaultPrevented).toBe(true);
    expect(preview().textContent).toBe('two');
    expect(preview().querySelector('img').getAttribute('src')).toBe('/two.gif');
    expect(dispatch(first, touch('touchend', 50, true)).defaultPrevented).toBe(true);
    expect(preview()).toBeNull();
    const compatibility = new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
    Object.defineProperty(compatibility, 'sourceCapabilities', { value: { firesTouchEvents: true } });
    dispatch(first, compatibility);
    expect(select).not.toHaveBeenCalled();

    dispatch(first, touch('touchstart'));
    dispatch(first, touch('touchend', 0, true));
    expect(select).toHaveBeenCalledTimes(1);
    expect(first.querySelector('span[data-playing]').dataset.playing).toBe('true');
    act(() => jest.advanceTimersByTime(2500));
    expect(first.querySelector('span[data-playing]').dataset.playing).toBe('false');
  });

  it('plays inline during release selection and leaves activation to the board', () => {
    const { first } = setup(true);
    dispatch(first, touch('touchstart'));
    act(() => jest.advanceTimersByTime(350));
    expect(document.querySelector('.AnimatedTilePreview')).toBeNull();
    expect(first.querySelector('span[data-playing]').dataset.playing).toBe('true');
    expect(dispatch(first, touch('touchend', 0, true)).defaultPrevented).toBe(false);
    expect(select).not.toHaveBeenCalled();
    act(() => first.click()); // Existing board release-selection path.
    expect(select).toHaveBeenCalledWith('one');
    expect(first.querySelector('span[data-playing]').dataset.playing).toBe('false');
  });
});
