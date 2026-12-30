/* global globalThis */
import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import Symbol from './Symbol';
import { getArasaacDB } from '../../../idb/arasaac/arasaacdb';

jest.mock('../../../idb/arasaac/arasaacdb', () => ({
  getArasaacDB: jest.fn()
}));

describe('Symbol H14 broken-image degradation and slow-cache non-blocking', () => {
  let originalCaches;

  beforeEach(() => {
    originalCaches = globalThis.caches;
    getArasaacDB.mockReturnValue({
      getImageById: jest.fn(async () => null)
    });
  });

  afterEach(() => {
    if (originalCaches === undefined) delete globalThis.caches;
    else globalThis.caches = originalCaches;
    jest.clearAllMocks();
  });

  test('renders readable fallback on broken image without blocking parent tile clicks, and recovers on valid source', () => {
    const onTileClick = jest.fn();
    const wrapper = mount(
      <button type="button" className="Tile" onClick={onTileClick}>
        <Symbol
          image="/symbols/mulberry/broken_water.svg"
          label="喝水"
          labelpos="Below"
        />
      </button>
    );

    expect(wrapper.find('img.Symbol__image')).toHaveLength(1);
    expect(wrapper.find('.Symbol__fallback')).toHaveLength(0);

    wrapper.find('img.Symbol__image').simulate('error');
    wrapper.update();

    expect(wrapper.find('img.Symbol__image').prop('style')).toEqual(
      expect.objectContaining({ display: 'none' })
    );
    expect(wrapper.find('.Symbol__fallback').text()).toContain(
      '喝水 · 图片暂不可用'
    );

    wrapper.find('button.Tile').simulate('click');
    expect(onTileClick).toHaveBeenCalledTimes(1);

    wrapper.setProps({
      children: (
        <Symbol
          image="/symbols/mulberry/water.svg"
          label="喝水"
          labelpos="Below"
        />
      )
    });
    wrapper.update();
    wrapper.find('img.Symbol__image').simulate('load');
    wrapper.update();
    expect(wrapper.find('.Symbol__fallback')).toHaveLength(0);
    wrapper.unmount();
  });

  test('stalled IndexedDB lookup never delays immediate packaged image rendering or expression clicks', async () => {
    getArasaacDB.mockReturnValue({
      getImageById: jest.fn(() => new Promise(() => {}))
    });
    const onTileClick = jest.fn();
    const wrapper = mount(
      <button type="button" className="Tile" onClick={onTileClick}>
        <Symbol
          image="/symbols/mulberry/water.svg"
          keyPath="stalled-arasaac-id"
          label="我要喝水"
          labelpos="Below"
          idbTimeoutMs={20}
        />
      </button>
    );

    expect(wrapper.find('img.Symbol__image').prop('src')).toBe(
      '/symbols/mulberry/water.svg'
    );
    wrapper.find('button.Tile').simulate('click');
    expect(onTileClick).toHaveBeenCalledTimes(1);

    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 35));
    });
    wrapper.update();
    expect(wrapper.find('img.Symbol__image').prop('src')).toBe(
      '/symbols/mulberry/water.svg'
    );
    wrapper.unmount();
  });

  test('localOnly missing or stalled cache image renders a single labeled status fallback without duplication', async () => {
    globalThis.caches = {
      match: jest.fn(() => new Promise(() => {})),
      keys: jest.fn(() => new Promise(() => {}))
    };

    const missing = mount(<Symbol localOnly image="" label="水" />);
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 10));
    });
    missing.update();
    expect(missing.find('[role="status"]')).toHaveLength(1);
    expect(missing.find('[role="status"]').text()).toContain(
      '水 · 本机图片暂不可用'
    );
    missing.unmount();
  });
});
