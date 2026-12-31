import React from 'react';
import { mount, shallow } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { Scanner } from 'react-scannable';
import Board from '../Board.component';
import BoardMenuDrawer from '../BoardMenuDrawer';
import SimpleExpressionBoard from '../SimpleExpressionBoard';
import {
  readRuntimeTier,
  OFFLINE,
  ECONOMY,
  FULL
} from '../../../common/communicationSupport/runtimeTier';

jest.mock('react-intl', () => ({
  ...jest.requireActual('react-intl'),
  defineMessages: messages => messages
}));
jest.mock('../CommunicationSupport', () => 'CommunicationSupportFeature');

const tabKey = 'tuyujia-last-tab';
const prefsKey = 'tuyujia-board-accessibility';
const intl = { messages: {}, formatMessage: message => message.id };
const board = { id: 'daily', tiles: [{ id: 'mine', label: '我' }] };
const output = Object.freeze([Object.freeze({ id: 'draft', label: '原有草稿' })]);
const phrases = ['我要去厕所', '我想换个姿势', '我想休息'];

let root;
let props;
let original;
const cards = () => root.find('button.SimpleExpression__card');
const choice = i => cards().at(i).simulate('click');
const press = name => {
  if (name === 'instant' && root.find('#simple-help').prop('hidden')) {
    root.find('button.SimpleExpression__guide').simulate('click');
  }
  root.find('button.SimpleExpression__' + name).simulate('click');
};
const undo = () => root.find('.SimpleExpression__bottom button').at(1).simulate('click');
const status = () => root.find('.SimpleExpression__status').text();
const spoken = () => props.speak.mock.calls.map(([text]) => text);
const start = () => {
  localStorage.setItem(tabKey, 'simple');
  root = mount(<Board {...props} />);
};
const signal = (name, value) => {
  if (!original.has(name)) original.set(name, Object.getOwnPropertyDescriptor(navigator, name));
  Object.defineProperty(navigator, name, { configurable: true, value });
};

beforeEach(() => {
  localStorage.clear();
  original = new Map();
  props = {
    intl, board, output,
    changeOutput: jest.fn(), onTileClick: jest.fn(), onRequestPreviousBoard: jest.fn(),
    onOpenEmergency: jest.fn(), cancelSpeech: jest.fn(), speak: jest.fn()
  };
});

afterEach(() => {
  root?.unmount();
  root = null;
  for (const [name, descriptor] of original) {
    if (descriptor) Object.defineProperty(navigator, name, descriptor);
    else delete navigator[name];
  }
  localStorage.clear();
  jest.restoreAllMocks();
});

test('retains the default home, switches from the drawer and preserves the board and draft', () => {
  root = shallow(<Board {...props} />);
  expect(root.state('coreMode')).toBe('express');
  expect(root.find(SimpleExpressionBoard)).toHaveLength(0);
  const scroller = root.find('#BoardTilesContainer').getElement().ref;
  root.find(BoardMenuDrawer).prop('onSimpleExpression')();
  expect(root.find('.Board').prop('hidden')).toBe(true);
  expect(localStorage.getItem(tabKey)).toBe('simple');
  expect(root.find(SimpleExpressionBoard)).toHaveLength(1);
  root.find(SimpleExpressionBoard).prop('onFullBoard')();
  expect(root.find(SimpleExpressionBoard)).toHaveLength(0);
  expect(root.find('.Board').prop('hidden')).toBeUndefined();
  expect(root.find('#BoardTilesContainer').getElement().ref).toBe(scroller);
  expect(root.find(BoardMenuDrawer).prop('output')).toBe(output);
  expect(root.instance().props.board).toBe(board);
  expect(props.changeOutput).not.toHaveBeenCalled();
  expect(props.speak).not.toHaveBeenCalled();
  expect(localStorage.getItem(tabKey)).toBe('express');
});

test.each([{ isSaving: true }, { isSelecting: true }, { initialCoreMode: 'receive' }])(
  'respects explicit routing and editing when reopening %j', overrides => {
    localStorage.setItem(tabKey, 'simple');
    root = shallow(<Board {...props} {...overrides} />);
    expect(root.find(SimpleExpressionBoard)).toHaveLength(0);
    if (!overrides.initialCoreMode) {
      expect(root.find(BoardMenuDrawer).prop('onSimpleExpression')).toBeNull();
    }
  }
);

test.each([
  ['offline', OFFLINE, { onLine: false }],
  ['radio lost', OFFLINE, { connection: { type: 'none' } }],
  ['3G', ECONOMY, { connection: { effectiveType: '3g' } }],
  ['slow 4G', ECONOMY, { connection: { effectiveType: '4g', rtt: 800 } }],
  ['data saver', ECONOMY, { connection: { saveData: true } }],
  ['one core', ECONOMY, { hardwareConcurrency: 1 }],
  ['2 GB', ECONOMY, { deviceMemory: 2 }],
  ['control', FULL, {}]
])('%s starts without the full grid, speaks only a reviewed sentence and tolerates missing images', (_, tier, profile) => {
  const renderGrid = jest.spyOn(Board.prototype, 'renderTiles');
  const network = jest.spyOn(XMLHttpRequest.prototype, 'open');
  for (const [k, v] of Object.entries({
    onLine: true, connection: {}, deviceMemory: 8, hardwareConcurrency: 8, ...profile
  })) signal(k, v);
  expect(readRuntimeTier()).toBe(tier);
  start();
  expect(cards()).toHaveLength(3);
  expect(root.find('.SimpleExpression__note').text()).toContain('直接拨打 120');
  expect(root.find('button.SimpleExpression__say').prop('disabled')).toBe(true);
  cards().first().find('img').simulate('error');
  expect(cards().first().find('img').getDOMNode().hidden).toBe(true);
  for (let i = 0; i < 3; i++) {
    choice(i);
    expect(status()).toBe(phrases[i]);
    expect(cards().at(i).prop('aria-pressed')).toBe(true);
    expect(cards().at(i).text()).toContain(phrases[i]);
    expect(spoken()).toEqual(phrases.slice(0, i));
    press('say');
  }
  expect(spoken()).toEqual(phrases);
  expect(renderGrid).not.toHaveBeenCalled();
  expect(network).not.toHaveBeenCalled();
  expect(props.changeOutput).not.toHaveBeenCalled();
  expect(props.onTileClick).not.toHaveBeenCalled();
});

test('keeps the status, speech and undo targets in place before the first simple card', () => {
  start();
  const statusNode = root.find('.SimpleExpression__status').getDOMNode();
  const say = root.find('button.SimpleExpression__say').getDOMNode();
  const undoButton = root.find('.SimpleExpression__bottom button').at(1).getDOMNode();
  expect(statusNode.textContent).toBe('选卡，再按「说」');
  [statusNode, say, undoButton].forEach(node => {
    expect(node.closest('[hidden]')).toBeNull();
    expect(getComputedStyle(node).visibility).toBe('visible');
  });
  expect(say.disabled).toBe(true);
  expect(undoButton.disabled).toBe(true);
  say.click();
  undoButton.click();
  expect(props.speak).not.toHaveBeenCalled();
  expect(props.cancelSpeech).not.toHaveBeenCalled();

  choice(0);
  expect(root.find('.SimpleExpression__status').getDOMNode()).toBe(statusNode);
  expect(root.find('button.SimpleExpression__say').getDOMNode()).toBe(say);
  expect(root.find('.SimpleExpression__bottom button').at(1).getDOMNode()).toBe(undoButton);
  expect(say.disabled).toBe(false);
  expect(undoButton.disabled).toBe(false);
  press('say');
  expect(spoken()).toEqual([phrases[0]]);
  undo();
  expect(say.disabled).toBe(true);
  expect(undoButton.disabled).toBe(true);
});

test('350 ms same-card guard cannot swallow help, rejection, another card or deliberate replay', () => {
  start();
  const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
  press('instant');
  expect(spoken()).toEqual([]);
  for (const elapsed of [0, 30, 60, 94, 349]) {
    now.mockReturnValue(1000 + elapsed);
    choice(0);
  }
  expect(spoken()).toEqual([phrases[0]]);
  choice(1);
  now.mockReturnValue(1350);
  choice(0);
  press('say');
  expect(spoken()).toEqual([phrases[0], phrases[1], phrases[0], phrases[0]]);
  props.cancelSpeech.mockClear();
  press('help');
  press('help');
  expect(props.onOpenEmergency).toHaveBeenCalledTimes(2);
  press('stop');
  press('stop');
  expect(props.cancelSpeech).toHaveBeenCalledTimes(4);
  expect(status()).toContain('不对');
  expect(root.find('button.SimpleExpression__say').prop('disabled')).toBe(true);
  expect(root.find('.SimpleExpression__previous').text()).toContain(phrases[0]);
  choice(0);
  expect(spoken()).toHaveLength(4);
  press('say');
  expect(spoken()).toHaveLength(5);
});

test.each([0, 250, 450])('reuses the %i ms board preference without persisting instant speech', ms => {
  localStorage.setItem(prefsKey, JSON.stringify({ tapDedupMs: ms, leftHanded: true }));
  start();
  expect(root.find('.SimpleExpression').prop('data-left-handed')).toBe(true);
  const now = jest.spyOn(Date, 'now').mockReturnValue(2000);
  press('instant');
  choice(2);
  now.mockReturnValue(2000 + Math.max(0, ms - 1));
  choice(2);
  expect(spoken()).toHaveLength(ms ? 1 : 2);
  now.mockReturnValue(2000 + ms);
  choice(2);
  expect(spoken()).toHaveLength(ms ? 2 : 3);
  root.unmount();
  props.speak.mockClear();
  start();
  expect(root.find('[role="switch"]').prop('aria-checked')).toBe(false);
  choice(0);
  expect(spoken()).toEqual([]);
});

test('undo returns to the previous edit, invalidates late speech and never auto-plays', () => {
  start();
  press('instant');
  choice(0);
  choice(1);
  const stale = props.speak.mock.calls[1][1];
  undo();
  act(() => stale({ error: true, reason: 'synthesis' }));
  root.update();
  expect(status()).toBe(phrases[0]);
  undo();
  expect(root.find('button.SimpleExpression__say').prop('disabled')).toBe(true);
  expect(spoken()).toEqual(phrases.slice(0, 2));
  expect(props.changeOutput).not.toHaveBeenCalled();
});

test('a blocked voice stays readable, a rejected promise settles and an old failure cannot replace a new selection', async () => {
  props.speak.mockImplementationOnce(() => { throw Error('no voice'); })
    .mockImplementationOnce(() => Promise.reject(Error('offline')))
    .mockImplementationOnce(() => new Promise(() => {}));
  start();
  choice(0);
  press('say');
  expect(status()).toContain('没能出声');
  expect(cards().first().text()).toContain(phrases[0]);
  await act(async () => { press('say'); await Promise.resolve(); });
  root.update();
  expect(status()).toContain('没能出声');
  press('say');
  const stale = props.speak.mock.calls[2][1];
  choice(1);
  act(() => stale({ error: true }));
  root.update();
  expect(status()).toBe(phrases[1]);
  expect(props.cancelSpeech).toHaveBeenCalledTimes(1);
});

test('help abandons a pending voice even when the provider settles late', () => {
  start();
  choice(2);
  press('say');
  expect(props.speak).toHaveBeenCalledWith(
    phrases[2], expect.any(Function), { preferStatic: true }
  );
  const finish = props.speak.mock.calls[0][1];
  press('help');
  expect(props.cancelSpeech).toHaveBeenCalledTimes(1);
  act(() => finish({ error: true, reason: 'synthesis' }));
  root.update();
  expect(status()).toBe(phrases[2]);
  expect(props.onOpenEmergency).toHaveBeenCalledTimes(1);
});

test.each(['profile', 'account', 'communicator'])(
  '%s changes discard the selection, one-touch permission and duplicate guard', identity => {
    const localData = require('../../../common/communicationSupport/localData');
    const scope = jest.spyOn(localData, 'getCommunicationStorageScopeKey').mockReturnValue('one');
    start();
    press('instant');
    choice(1);
    expect(spoken()).toEqual([phrases[1]]);
    if (identity === 'profile') scope.mockReturnValue('two');
    root.setProps({
      userData: identity === 'account' ? { id: 'two' } : {},
      communicator: identity === 'communicator' ? { id: 'two' } : null
    });
    expect(root.find('[role="switch"]').prop('aria-checked')).toBe(false);
    expect(root.find('button.SimpleExpression__say').prop('disabled')).toBe(true);
    expect(root.find('.SimpleExpression__previous').text()).toBe('');
    expect(props.cancelSpeech).toHaveBeenCalledTimes(1);
    choice(1);
    expect(status()).toBe(phrases[1]);
    expect(spoken()).toHaveLength(1);
  }
);

test('stop clears the pending request and never revives a rejected phrase by undo', () => {
  start();
  press('instant');
  choice(1);
  choice(2);
  const finish = props.speak.mock.calls[1][1];
  press('stop');
  act(() => finish({ error: true }));
  root.update();
  expect(status()).toContain('不对');
  expect(root.find('.SimpleExpression__bottom button').at(1).prop('disabled')).toBe(true);
  choice(0);
  expect(root.find('.SimpleExpression__previous').text()).toContain(phrases[2]);
  expect(status()).toBe(phrases[0]);
  undo();
  expect(status()).toContain('不对');
  expect(spoken()).toEqual([phrases[1], phrases[2]]);
});

test('network churn preserves focusable nodes, draft and selection without replay or loading the grid', () => {
  const renderGrid = jest.spyOn(Board.prototype, 'renderTiles');
  start();
  const originalCard = cards().first().getDOMNode();
  choice(0);
  for (let i = 0; i < 96; i++) {
    const tier = i % 3;
    signal('onLine', tier !== OFFLINE);
    signal('connection', { effectiveType: tier === ECONOMY ? '2g' : '4g' });
    signal('hardwareConcurrency', tier === ECONOMY ? 2 : 8);
    signal('deviceMemory', 8);
    act(() => { window.dispatchEvent(new Event(tier === OFFLINE ? 'offline' : 'online')); });
    root.update();
    expect(readRuntimeTier()).toBe(tier);
    expect(cards().first().getDOMNode()).toBe(originalCard);
    expect(status()).toBe(phrases[0]);
  }
  expect(renderGrid).not.toHaveBeenCalled();
  expect(spoken()).toEqual([]);
  expect(root.instance().props.output).toBe(output);
  press('say');
  expect(spoken()).toEqual([phrases[0]]);
});

test.each(['F8', 'Pause', 'MediaStop', 'Escape', 'Delete'])(
  '%s rejects the active utterance without navigating or replaying', key => {
    start();
    choice(0);
    press('say');
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    act(() => { document.body.dispatchEvent(event); });
    root.update();
    expect(event.defaultPrevented).toBe(true);
    expect(status()).toContain('不对');
    expect(props.cancelSpeech).toHaveBeenCalledTimes(1);
    expect(props.onRequestPreviousBoard).not.toHaveBeenCalled();
    expect(spoken()).toHaveLength(1);
  }
);

test('the old scanner is suspended and the active one retains the same key bindings', () => {
  root = shallow(<Board {...props} initialCoreMode="express"
    scannerSettings={{ active: true, strategy: 'manual', delay: 1200 }} />);
  const bindings = root.find(Scanner).prop('selectKeyCodes');
  root.find(BoardMenuDrawer).prop('onSimpleExpression')();
  const scanners = root.find(Scanner);
  expect(scanners.map(s => s.prop('active'))).toEqual([false, true]);
  expect(scanners.last().prop('selectKeyCodes')).toBe(bindings);
  expect(scanners.first().prop('target')).not.toBe(scanners.last().prop('target'));
  root.find(SimpleExpressionBoard).prop('onFullBoard')();
  expect(root.find(Scanner).prop('active')).toBe(true);
});
