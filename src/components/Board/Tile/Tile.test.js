import React from 'react';
import { shallow, mount } from 'enzyme';
import { Scannable } from 'react-scannable';

import Symbol from '../Symbol';
import Tile from './Tile.component';

it('renders without crashing', () => {
  const wrapper = shallow(<Tile />);
  expect(wrapper).toMatchSnapshot();
});

it('renders with button child', () => {
  const wrapper = mount(<Tile />);
  expect(wrapper.find('button')).toHaveLength(1);
});

it('renders with <Scannable /> child', () => {
  const props = {
    label: 'dummy label',
    img: 'path/to/img.svg'
  };
  const wrapper = mount(<Tile {...props} />);
  const scannable = wrapper.find(Scannable);
  expect(scannable.length).toEqual(1);
});

it('renders with a folder className', () => {
  const folderClassName = 'Tile--folder';
  const props = {
    variant: 'folder'
  };
  const wrapper = mount(<Tile {...props} />);
  expect(wrapper.find('button').hasClass(folderClassName)).toEqual(true);
});

it('Tile is a stateless functional component', () => {
  const wrapper = shallow(<Tile />);
  const instance = wrapper.instance();
  expect(instance).toEqual(null);
});

it('on tile focus', () => {
  const props = {
    id: '42',
    onFocus: jest.fn()
  };
  const wrapper = shallow(<Tile {...props} />);
  wrapper.find('button').simulate('focus');
  expect(props.onFocus.mock.calls.length).toEqual(1);
});

it('on tile click', () => {
  const props = {
    id: '42',
    variant: 'button',
    onClick: jest.fn()
  };
  const wrapper = shallow(<Tile {...props} />);
  wrapper.find('button').simulate('click');
  expect(props.onClick.mock.calls.length).toEqual(1);
});

it('on tile select', () => {
  const props = {
    id: '42',
    variant: 'button',
    onSelect: jest.fn()
  };
  const wrapper = shallow(<Tile {...props} />);
  wrapper.find('#scannable').prop('onSelect')();
});

it('on tile folder select', () => {
  const props = {
    id: '42',
    variant: 'folder',
    onSelect: jest.fn()
  };
  const scanner = {
    reset: jest.fn()
  };
  const wrapper = shallow(<Tile {...props} />);
  wrapper.find('#scannable').prop('onSelect')({}, {}, scanner);
});

it('on tile click and props', () => {
  const props = {
    id: '42',
    variant: 'button',
    borderColor: '#fffff',
    backgroundColor: '#fffff',
    variant: 'folder',
    onClick: jest.fn(),
    onSelect: jest.fn()
  };
  const wrapper = shallow(<Tile {...props} />);
});

it('highlights a touch before click and clears it on release or cancellation', () => {
  const onClick = jest.fn();
  const wrapper = mount(<Tile onClick={onClick} />);
  const button = wrapper.find('button');
  const element = button.getDOMNode();
  const pointer = { pointerType: 'touch', pointerId: 1, isPrimary: true };

  for (const end of ['pointercancel', 'pointerup']) {
    button.simulate('pointerdown', pointer);
    expect(element.hasAttribute('data-touch-pressed')).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
    button.simulate(end, pointer);
    expect(element.hasAttribute('data-touch-pressed')).toBe(false);
  }

  button.simulate('click');
  expect(onClick).toHaveBeenCalledTimes(1);
  wrapper.unmount();
});

it('suppresses the context menu only in release mode', () => {
  const wrapper = mount(<Tile />);
  const openContextMenu = () => {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    wrapper.find('button').getDOMNode().dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect(openContextMenu()).toBe(false);
  wrapper.setProps({ touchRelease: true });
  expect(openContextMenu()).toBe(true);
  wrapper.unmount();
});

it('keeps continuous border-box folder flap geometry and preserves d765e3e2 palette', () => {
  const css = require('fs').readFileSync(
    require('path').join(__dirname, 'Tile.css'),
    'utf8'
  );
  const boardCss = require('fs').readFileSync(
    require('path').join(__dirname, '..', 'Board.css'),
    'utf8'
  );
  expect(css).toContain('--folder-border-width: 1.5px;');
  expect(css).toMatch(/\.TileShape::before,\s*\.TileShape--folder::after\s*\{[^}]*box-sizing:\s*border-box;/);
  expect(css).toMatch(/\.TileShape--folder::before\s*\{[^}]*top:\s*var\(--folder-flap-height\);[^}]*#6e8b83/);
  expect(css).toMatch(/\.Tile--folder\s+\.TileShape--folder::before\s*\{[^}]*border-top-left-radius:\s*0\s*;/);
  expect(css).toMatch(/\.TileShape--folder::after\s*\{[^}]*height:\s*calc\(var\(--folder-flap-height\)\s*\+\s*var\(--folder-border-width\)\);[^}]*border-bottom:\s*0;/);
  expect(boardCss).toMatch(/\.Board--simpleBar\s+\.Tile--folder\s+\.TileShape--folder::before\s*\{[^}]*border-top-left-radius:\s*0\s*;/);

  const hoverCss = css.split('@media (hover: hover) {')[1]
    .split(/\n\}/)[0];
  const hover = ':not(:focus-visible):not(:active):not([data-touch-pressed]):hover';
  expect(hoverCss).toContain(`.Tile.Tile--folder${hover} {\n    --folder-border-width: 3px;`);
  expect(hoverCss).toContain(`.Tile${hover} .TileShape:not(.TileShape--folder)::before {\n    border-width: 3px;`);
  expect(hoverCss).toContain(
    `.Tile${hover} .TileShape::before,\n  .Tile${hover} .TileShape--folder::after {\n    border-color: #101c2d;`
  );
});
