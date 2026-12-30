import React from 'react';
import { mount } from 'enzyme';
import { DEFAULT_BOARDS } from '../../../helpers';
import ExpressionPictureSearch from './ExpressionPictureSearch.component';

jest.mock('../../../api', () => ({ __esModule: true, default: {} }));

test('retains the confirmed local image even when its card ID also exists in defaults', () => {
  const canonical = DEFAULT_BOARDS.advanced[0].tiles.find(tile => tile.id === 'pi-home-uncomfortable');
  const chosen = { ...canonical, image: 'data:image/png;base64,c3ludGhldGlj',
    pictogramAttribution: { provider: 'device-private', originalId: 'synthetic-selection' } };
  const onAdd = jest.fn();
  const onOnlineSearch = jest.fn();
  const wrapper = mount(<ExpressionPictureSearch boards={DEFAULT_BOARDS.advanced} output={[]}
    onAdd={onAdd} onOnlineSearch={onOnlineSearch} confirmedPicture={() => chosen} />);
  wrapper.find('input').simulate('change', { target: { value: '不舒服' } });
  wrapper.find('form').simulate('submit');
  expect(wrapper.find('img').first().prop('src')).toBe(chosen.image);
  wrapper.find('button').findWhere(node => node.prop('aria-label') === '加入图卡：不舒服').first().simulate('click');
  expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({
    id: chosen.id, image: chosen.image, pictogramAttribution: chosen.pictogramAttribution,
    label: '不舒服', vocalization: '不舒服'
  }));
  expect(onOnlineSearch).not.toHaveBeenCalled();
  wrapper.unmount();
});
