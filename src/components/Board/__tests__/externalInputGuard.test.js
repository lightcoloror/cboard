import React, { useState } from 'react';
import { act } from 'react-dom/test-utils';
import { mount, shallow } from 'enzyme';
import { IntlProvider } from 'react-intl';
import { MemoryRouter } from 'react-router-dom';
import { Scannable } from 'react-scannable';
import ReactDOM from 'react-dom';
import { DndProvider } from 'react-dnd';
import { TouchBackend } from 'react-dnd-touch-backend';
import Board from '../Board.component';
import BoardMenuDrawer from '../BoardMenuDrawer';
import DraftRecoveryModal from '../DraftRecoveryModal';
import SymbolOutput from '../Output/SymbolOutput/SymbolOutput';
import AsymmetricModeSwitch from '../AsymmetricModeSwitch';
import { Navbar } from '../Navbar/Navbar';
import Grid from '../../FixedGrid/Grid';
import * as localData from '../../../common/communicationSupport/localData';
import {
  EXTERNAL_INPUT_ACTIONS,
  SAFE_SCANNER_ADVANCE_KEYCODES,
  SAFE_SCANNER_MOVE_BACK_KEYCODES,
  SAFE_SCANNER_SELECT_KEYCODES,
  attachExternalInputLifecycle,
  handleDialogInput,
  isEditableTarget,
  resolveExternalInputAction
} from '../externalInputGuard';
import { OutputContainer } from '../Output/Output.container';

jest.mock('../../../common/communicationSupport/localData', () => {
  const actual = jest.requireActual(
    '../../../common/communicationSupport/localData'
  );
  return {
    ...actual,
    loadCommunicationSavedPhrases: jest.fn(() => []),
    loadCommunicationPreferences: jest.fn(() => ({
      selectedTileAutoReadEnabled: false,
      pictogramSortMode: 'default'
    })),
    loadPictogramOrdering: jest.fn(() => ({})),
    loadRemotePreparedBoardsState: jest.fn(() => ({ boards: [] })),
    appendCommunicationHistory: jest.fn(),
    saveCommunicationPreferences: jest.fn()
  };
});

jest.mock('../Output', () => () => null);
jest.mock('../CommunicationSupport', () => () => null);

jest.mock('react-intl', () => {
  const React = require('react');
  return {
    ...jest.requireActual('react-intl'),
    defineMessages: messages => messages,
    FormattedMessage: ({ defaultMessage, id }) =>
      React.createElement('span', null, defaultMessage || id || ''),
    injectIntl: Component => props =>
      React.createElement(Component, {
        ...props,
        intl: { formatMessage: message => message?.defaultMessage || message?.id || '' }
      })
  };
});

const testBoard = {
  id: 'root',
  name: '首页',
  isFixed: true,
  grid: { rows: 1, columns: 2, order: [['t1', 't2']] },
  tiles: [
    { id: 't1', label: '我', image: '/pic/me.png' },
    { id: 't2', label: '喝水', image: '/pic/water.png' }
  ]
};

const baseIntl = {
  locale: 'zh-CN',
  messages: {},
  formatMessage: ({ defaultMessage, id }) => defaultMessage || id
};

describe('TASK05 external input guard (simulated keys only; real BT/USB hardware pending field test)', () => {
  beforeEach(() => {
    localData.loadCommunicationSavedPhrases.mockReturnValue([]);
    localData.loadCommunicationPreferences.mockReturnValue({
      selectedTileAutoReadEnabled: false,
      pictogramSortMode: 'default'
    });
    localData.loadPictogramOrdering.mockReturnValue({});
    localData.loadRemotePreparedBoardsState.mockReturnValue({ boards: [] });
  });
  describe('safe scanner keycode tables', () => {
    it('excludes Backspace/8 from select, excludes wildcard * from advance,', () => {
      expect(SAFE_SCANNER_SELECT_KEYCODES).not.toContain('backspace');
      expect(SAFE_SCANNER_SELECT_KEYCODES).not.toContain(8);
      expect(SAFE_SCANNER_SELECT_KEYCODES).toContain('enter');

      expect(SAFE_SCANNER_ADVANCE_KEYCODES).not.toContain('*');
      expect(SAFE_SCANNER_ADVANCE_KEYCODES).toContain('spacebar');
      expect(SAFE_SCANNER_ADVANCE_KEYCODES).toContain('rightArrow');

      expect(SAFE_SCANNER_MOVE_BACK_KEYCODES).toEqual([
        'leftArrow',
        'upArrow',
        37,
        38
      ]);

    });
  });

  describe('unified bidirectional action resolution', () => {
    it('maps next, prev, select, back, reject, and stopSpeech accurately', () => {
      expect(
        resolveExternalInputAction({ key: 'ArrowRight', code: 'ArrowRight' })
      ).toBe(EXTERNAL_INPUT_ACTIONS.NEXT);
      expect(
        resolveExternalInputAction({ key: 'ArrowDown', code: 'ArrowDown' })
      ).toBe(EXTERNAL_INPUT_ACTIONS.NEXT);
      expect(resolveExternalInputAction({ key: 'Tab', code: 'Tab' })).toBe(
        EXTERNAL_INPUT_ACTIONS.NEXT
      );
      expect(
        resolveExternalInputAction(
          { key: ' ', code: 'Space', keyCode: 32 },
          { allowSpaceNext: true }
        )
      ).toBe(EXTERNAL_INPUT_ACTIONS.NEXT);

      expect(
        resolveExternalInputAction({ key: 'ArrowLeft', code: 'ArrowLeft' })
      ).toBe(EXTERNAL_INPUT_ACTIONS.PREV);
      expect(
        resolveExternalInputAction({ key: 'ArrowUp', code: 'ArrowUp' })
      ).toBe(EXTERNAL_INPUT_ACTIONS.PREV);
      expect(
        resolveExternalInputAction({
          key: 'Tab',
          code: 'Tab',
          shiftKey: true
        })
      ).toBe(EXTERNAL_INPUT_ACTIONS.PREV);

      expect(resolveExternalInputAction({ key: 'Enter', code: 'Enter' })).toBe(
        EXTERNAL_INPUT_ACTIONS.SELECT
      );
      expect(
        resolveExternalInputAction({
          key: 'Backspace',
          code: 'Backspace',
          keyCode: 8
        })
      ).toBe(EXTERNAL_INPUT_ACTIONS.BACK);
      expect(
        resolveExternalInputAction({ key: 'Delete', code: 'Delete' })
      ).toBe(EXTERNAL_INPUT_ACTIONS.REJECT);
      expect(resolveExternalInputAction({ key: 'x', code: 'KeyX' })).toBe(
        EXTERNAL_INPUT_ACTIONS.REJECT
      );
      expect(
        resolveExternalInputAction({ key: 'MediaStop', code: 'MediaStop' })
      ).toBe(EXTERNAL_INPUT_ACTIONS.STOP_SPEECH);
      expect(resolveExternalInputAction({ key: 'Pause', code: 'Pause' })).toBe(
        EXTERNAL_INPUT_ACTIONS.STOP_SPEECH
      );
      expect(resolveExternalInputAction({ key: 'F8', code: 'F8' })).toBe(
        EXTERNAL_INPUT_ACTIONS.STOP_SPEECH
      );
    });

    it('gives stopSpeech priority on Escape while speaking and reserves Escape for stop-scan when scanning outside dialogs', () => {
      const esc = { key: 'Escape', code: 'Escape', keyCode: 27 };
      expect(
        resolveExternalInputAction(esc, {
          isSpeaking: true,
          isScannerActive: true,
          inDialog: false
        })
      ).toBe(EXTERNAL_INPUT_ACTIONS.STOP_SPEECH);

      expect(
        resolveExternalInputAction(esc, {
          isSpeaking: false,
          isScannerActive: true,
          inDialog: false
        })
      ).toBeNull();

      expect(
        resolveExternalInputAction(esc, {
          isSpeaking: false,
          isScannerActive: true,
          inDialog: true
        })
      ).toBe(EXTERNAL_INPUT_ACTIONS.BACK);

      expect(
        resolveExternalInputAction(esc, {
          isSpeaking: false,
          isScannerActive: false,
          inDialog: false
        })
      ).toBe(EXTERNAL_INPUT_ACTIONS.BACK);
    });

    it('ignores repeat, IME composition, editable targets, and unmapped wildcard keys', () => {
      expect(
        resolveExternalInputAction({
          key: 'Enter',
          code: 'Enter',
          repeat: true
        })
      ).toBeNull();
      expect(
        resolveExternalInputAction({
          key: 'Enter',
          code: 'Enter',
          isComposing: true
        })
      ).toBeNull();
      expect(
        resolveExternalInputAction({ key: 'Enter', keyCode: 229 })
      ).toBeNull();
      expect(
        resolveExternalInputAction({ key: 'a', code: 'KeyA' })
      ).toBeNull();
      expect(
        resolveExternalInputAction({ key: '*', code: 'NumpadMultiply' })
      ).toBeNull();

      const input = document.createElement('input');
      expect(isEditableTarget(input)).toBe(true);
      expect(
        resolveExternalInputAction({
          key: 'Backspace',
          code: 'Backspace',
          target: input
        })
      ).toBeNull();
    });

    it('supports custom switch actionBindings overrides', () => {
      const custom = {
        next: ['Digit1'],
        select: ['Digit2'],
        back: ['Digit3'],
        reject: ['Digit4'],
        stopSpeech: ['Digit5']
      };
      expect(
        resolveExternalInputAction(
          { key: '1', code: 'Digit1' },
          { actionBindings: custom }
        )
      ).toBe(EXTERNAL_INPUT_ACTIONS.NEXT);
      expect(
        resolveExternalInputAction(
          { key: '4', code: 'Digit4' },
          { actionBindings: custom }
        )
      ).toBe(EXTERNAL_INPUT_ACTIONS.REJECT);
      expect(
        resolveExternalInputAction(
          { key: '5', code: 'Digit5' },
          { actionBindings: custom }
        )
      ).toBe(EXTERNAL_INPUT_ACTIONS.STOP_SPEECH);
    });
  });

  describe('component-level audit fixes', () => {
    it('SymbolOutput stops speech FIRST and deactivates scanner together when both are active', () => {
      const callOrder = [];
      const onStop = jest.fn(() => callOrder.push('stopSpeech'));
      const onDeactivateScanner = jest.fn(() =>
        callOrder.push('deactivateScanner')
      );
      const onPlay = jest.fn();

      const wrapper = shallow(
        <SymbolOutput
          imeLayout
          symbols={[{ id: '1', label: '喝水' }]}
          isSpeaking
          isScannerActive
          onStop={onStop}
          onDeactivateScanner={onDeactivateScanner}
          onPlay={onPlay}
        />
      );

      const stopBtn = wrapper.dive().find('.SymbolOutput__b2Btn--speaking');
      expect(stopBtn.prop('aria-label')).toBe('停止播报和扫描');
      stopBtn.simulate('click');

      expect(onStop).toHaveBeenCalledTimes(1);
      expect(onDeactivateScanner).toHaveBeenCalledTimes(1);
      expect(onPlay).not.toHaveBeenCalled();
      expect(callOrder).toEqual(['stopSpeech', 'deactivateScanner']);
    });

    it('Navbar wraps the deactivateScanner button in Scannable when scanning is active', () => {
      const wrapper = shallow(
        <Navbar
          intl={baseIntl}
          board={testBoard}
          userData={{}}
          isScannerActive
          onDeactivateScannerClick={jest.fn()}
        />
      );
      expect(wrapper.find(Scannable).filterWhere(
        item => item.find('.Navbar__deactivateScanner').exists()
      )).toHaveLength(1);
    });

    it('AsymmetricModeSwitch ignores repeat keydown events', () => {
      const onChange = jest.fn();
      const wrapper = shallow(
        <AsymmetricModeSwitch
          ariaLabel="mode"
          value="express"
          leftOption={{
            key: 'express',
            label: '表达',
            activeIcon: 'expressFlow',
            inactiveIcon: 'expressCompact'
          }}
          rightOption={{
            key: 'receive',
            label: '接收',
            activeIcon: 'receiveFlow',
            inactiveIcon: 'receiveCompact'
          }}
          onChange={onChange}
        />
      );

      const sw = wrapper.find('[role="switch"]');
      sw.simulate('keyDown', {
        key: 'Enter',
        repeat: true,
        preventDefault: jest.fn()
      });
      sw.simulate('keyDown', {
        key: 'ArrowRight',
        repeat: true,
        preventDefault: jest.fn()
      });
      expect(onChange).not.toHaveBeenCalled();

      sw.simulate('keyDown', {
        key: 'ArrowRight',
        repeat: false,
        preventDefault: jest.fn()
      });
      expect(onChange).toHaveBeenCalledWith('receive');
    });

    it('FixedGrid global window keydown ignores inputs, open dialogs, and repeated arrows', () => {
      const div = document.createElement('div');
      document.body.appendChild(div);
      const input = document.createElement('input');
      document.body.appendChild(input);
      const tile = document.createElement('button');
      tile.className = 'Tile';
      tile.focus = jest.fn();
      document.body.appendChild(tile);

      const wrapper = mount(
        <DndProvider backend={TouchBackend}>
          <Grid
            columns={2}
            rows={1}
            items={[{ id: '1' }, { id: '2' }]}
            renderItem={item => <span>{item.id}</span>}
          />
        </DndProvider>,
        { attachTo: div }
      );

      // 1. Inside input -> must NOT steal focus or preventDefault
      const inputEvent = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        code: 'ArrowRight',
        bubbles: true,
        cancelable: true
      });
      input.dispatchEvent(inputEvent);
      expect(inputEvent.defaultPrevented).toBe(false);
      expect(tile.focus).not.toHaveBeenCalled();

      // 2. Repeated arrow -> must NOT steal focus
      const repeatEvent = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        code: 'ArrowRight',
        repeat: true,
        bubbles: true,
        cancelable: true
      });
      document.body.dispatchEvent(repeatEvent);
      expect(tile.focus).not.toHaveBeenCalled();

      // 3. Open dialog -> must NOT steal focus
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      document.body.appendChild(dialog);
      const dialogArrow = new KeyboardEvent('keydown', {
        key: 'ArrowDown',
        code: 'ArrowDown',
        bubbles: true,
        cancelable: true
      });
      dialog.dispatchEvent(dialogArrow);
      expect(dialogArrow.defaultPrevented).toBe(false);
      expect(tile.focus).not.toHaveBeenCalled();

      wrapper.unmount();
      dialog.remove();
      tile.remove();
      input.remove();
      div.remove();
    });

    it('OutputContainer repeat shortcut ignores repeat, editable inputs, and open dialogs', () => {
      const instance = new OutputContainer({
        intl: baseIntl,
        output: [{ id: '1', label: '喝水' }],
        speak: jest.fn(),
        cancelSpeech: jest.fn(),
        changeOutput: jest.fn(),
        showNotification: jest.fn()
      });
      instance.speakOutput = jest.fn();

      instance.handleRepeatLastSpokenSentence({
        ctrlKey: true,
        key: 'y',
        keyCode: 89,
        repeat: true,
        target: document.body
      });
      expect(instance.speakOutput).not.toHaveBeenCalled();

      const input = document.createElement('input');
      instance.handleRepeatLastSpokenSentence({
        ctrlKey: true,
        key: 'y',
        keyCode: 89,
        repeat: false,
        target: input
      });
      expect(instance.speakOutput).not.toHaveBeenCalled();

      instance.handleRepeatLastSpokenSentence({
        ctrlKey: true,
        key: 'y',
        keyCode: 89,
        repeat: false,
        target: document.body
      });
      expect(instance.speakOutput).toHaveBeenCalledWith('喝水');
    });
  });

  describe('lifecycle blur, hide, and peripheral disconnect safety', () => {
    it('suspends safely on blur, visibilitychange(hidden), pagehide, gamepad/HID disconnect, and does NOT auto-resume on refocus', () => {
      const onSafeSuspend = jest.fn();
      const onVisibilityRestored = jest.fn();
      const hidListeners = {};
      const fakeWin = new EventTarget();
      fakeWin.navigator = {
        hid: {
          addEventListener: jest.fn((name, fn) => {
            hidListeners[name] = fn;
          }),
          removeEventListener: jest.fn((name, fn) => {
            if (hidListeners[name] === fn) delete hidListeners[name];
          })
        }
      };
      const fakeDoc = new EventTarget();
      fakeDoc.hidden = false;

      const detach = attachExternalInputLifecycle({
        win: fakeWin,
        doc: fakeDoc,
        onSafeSuspend,
        onVisibilityRestored
      });

      fakeWin.dispatchEvent(new Event('blur'));
      expect(onSafeSuspend).toHaveBeenLastCalledWith('blur');

      fakeDoc.hidden = true;
      fakeDoc.dispatchEvent(new Event('visibilitychange'));
      expect(onSafeSuspend).toHaveBeenLastCalledWith('hidden');

      fakeDoc.hidden = false;
      fakeDoc.dispatchEvent(new Event('visibilitychange'));
      expect(onVisibilityRestored).toHaveBeenCalledTimes(1);
      // Refocus/visible must NOT trigger resume or extra suspend
      expect(onSafeSuspend).toHaveBeenCalledTimes(2);

      fakeWin.dispatchEvent(new Event('pagehide'));
      expect(onSafeSuspend).toHaveBeenLastCalledWith('pagehide');

      fakeWin.dispatchEvent(new Event('gamepaddisconnected'));
      expect(onSafeSuspend).toHaveBeenLastCalledWith('gamepad-disconnected');

      hidListeners.disconnect();
      expect(onSafeSuspend).toHaveBeenLastCalledWith('hid-disconnected');

      detach();
      expect(fakeWin.navigator.hid.removeEventListener).toHaveBeenCalledWith(
        'disconnect',
        expect.any(Function)
      );
      fakeWin.dispatchEvent(new Event('blur'));
      expect(onSafeSuspend).toHaveBeenCalledTimes(5);
    });
  });

  it('drives the actual Board, scanner and candidate portal with synthetic keys', () => {
    const speak = jest.fn();
    const cancelSpeech = jest.fn();
    const previousBoard = jest.fn();
    const deactivateScanner = jest.fn();
    const selectedTile = jest.fn();
    const host = document.createElement('div');
    document.body.appendChild(host);
    jest.useFakeTimers();
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = jest.fn();
    const matchMedia = window.matchMedia;
    window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });

    const boardRef = React.createRef();
    let enableAutomaticScan;
    function TestBoard() {
      const [output, setOutput] = useState([]);
      const [active, setActive] = useState(true);
      const [strategy, setStrategy] = useState('manual');
      enableAutomaticScan = () => {
        setStrategy('automatic');
        setActive(true);
      };
      return (
        <Board
          ref={boardRef}
          initialCoreMode="express"
          board={testBoard}
          intl={baseIntl}
          output={output}
          onTileClick={tile => {
            selectedTile(tile);
            setOutput(items => [...items, tile]);
          }}
          scannerSettings={{ active, delay: 2000, strategy }}
          deactivateScanner={() => {
            deactivateScanner();
            setActive(false);
          }}
          disableBackButton={false}
          onRequestPreviousBoard={previousBoard}
          speak={speak}
          cancelSpeech={cancelSpeech}
          changeOutput={setOutput}
          onAddRemoveColumn={jest.fn()}
          onAddRemoveRow={jest.fn()}
        />
      );
    }

    act(() => {
      ReactDOM.render(
        <MemoryRouter>
          <DndProvider backend={TouchBackend}>
            <TestBoard />
          </DndProvider>
        </MemoryRouter>,
        host
      );
    });
    const scannerActive = () => Boolean(host.querySelector('.Scanner__Container--active'));
    const scanNode = () => host.querySelector('.scanner__focused');
    const press = (key, target = document.activeElement, repeat = false) => {
      act(() => {
        target.dispatchEvent(new KeyboardEvent('keydown', {
          key, bubbles: true, cancelable: true, repeat
        }));
        jest.advanceTimersByTime(1);
      });
    };
    const advanceScanTo = selector => {
      const trace = [];
      for (let i = 0; i < 30 && !scanNode()?.matches(selector); i += 1) {
        trace.push([scanNode()?.tagName, scanNode()?.id, scanNode()?.className]);
        press(' ', document.body);
      }
      if (!scanNode()?.matches(selector)) throw new Error(selector + JSON.stringify(trace));
    };
    const moveTo = (dialog, selector) => {
      for (let i = 0; i < 40 && !document.activeElement.matches(selector); i += 1) {
        press('ArrowRight', dialog.contains(document.activeElement) ? document.activeElement : dialog);
      }
      expect(document.activeElement.matches(selector)).toBe(true);
    };

    try {
      expect(scannerActive()).toBe(true);
      const startNode = scanNode();
      press('*', document.body);
      press('q', document.body);
      expect(scanNode()).toBe(startNode);
      press('Backspace', document.body);
      expect(previousBoard).toHaveBeenCalledTimes(1);
      expect(selectedTile).not.toHaveBeenCalled();

      press('Escape', document.body);
      for (let i = 0; i < 5; i += 1) press('Escape', document.body, true);
      expect(deactivateScanner).not.toHaveBeenCalled();
      expect(previousBoard).toHaveBeenCalledTimes(1);

      advanceScanTo('#BoardTilesContainer');
      press('Enter', document.body);
      advanceScanTo('button.Tile');
      press('Backspace', document.body);
      expect(previousBoard).toHaveBeenCalledTimes(1);
      advanceScanTo('#BoardTilesContainer');
      press('Enter', document.body);
      advanceScanTo('button.Tile');
      const tile = scanNode();
      press(' ', document.body, true);
      expect(scanNode()).toBe(tile);
      press('Enter', document.body);
      press('Enter', document.body, true);
      expect(selectedTile).toHaveBeenCalledTimes(1);

      advanceScanTo('#btnOrganizeSentence');
      press('Enter', document.body);
      expect(scannerActive()).toBe(false);
      const dialog = document.querySelector('[aria-labelledby="expression-candidates-title"]');
      expect(dialog).toBeTruthy();
      expect(dialog.closest(".MuiDialog-root").contains(document.activeElement)).toBe(true);
      press('ArrowRight');
      expect(dialog.contains(document.activeElement)).toBe(true);
      press('Delete', dialog, true);
      expect(boardRef.current.state.candidatesRejected).toBe(false);
      press('Delete', dialog);
      expect(boardRef.current.state.candidatesRejected).toBe(true);
      expect(boardRef.current.state.confirmedCandidateId).toBeNull();

      const undo = Array.from(dialog.querySelectorAll('button')).find(button =>
        button.textContent.includes('撤销拒绝')
      );
      expect(undo).toBeTruthy();
      undo.focus();
      press('Enter');
      expect(boardRef.current.state.candidatesRejected).toBe(false);

      const second = '.ExpressImeCandCard:nth-of-type(2) .ExpressImeCandAct--yes';
      moveTo(dialog, second);
      press('Enter');
      const chosen = boardRef.current.state.candidateItems[1];
      expect(boardRef.current.state.confirmedCandidateId).toBe(chosen.id);
      expect(speak).not.toHaveBeenCalled();
      const playback = Array.from(dialog.querySelectorAll('button')).find(button =>
        button.textContent.includes('播报这句')
      );
      expect(playback).toBeTruthy();
      playback.focus();
      press('Enter');
      expect(speak).toHaveBeenCalledTimes(1);
      expect(speak.mock.calls[0][0]).toBe(chosen.text);
      cancelSpeech.mockClear();
      press('F8', dialog);
      expect(cancelSpeech).toHaveBeenCalledTimes(1);
      expect(boardRef.current.state.localSpeaking).toBe(false);

      press('Backspace', dialog);
      expect(scannerActive()).toBe(true);
      expect(document.activeElement.id).toBe('btnOrganizeSentence');
      act(() => window.dispatchEvent(new Event('blur')));
      expect(cancelSpeech).toHaveBeenCalledTimes(2);
      expect(deactivateScanner).toHaveBeenCalledTimes(1);
      act(() => window.dispatchEvent(new Event('focus')));
      press('Enter', document.body, true);
      expect(scannerActive()).toBe(false);
      expect(selectedTile).toHaveBeenCalledTimes(1);
      expect(speak).toHaveBeenCalledTimes(1);

      act(() => enableAutomaticScan());
      expect(scannerActive()).toBe(true);
      const automaticStart = scanNode();
      press('q', document.body);
      press('*', document.body);
      expect(scanNode()).toBe(automaticStart);
      expect(selectedTile).toHaveBeenCalledTimes(1);
      for (let i = 0; i < 4; i += 1) press('Escape', document.body);
      expect(scannerActive()).toBe(false);
      expect(deactivateScanner).toHaveBeenCalledTimes(2);
      expect(previousBoard).toHaveBeenCalledTimes(1);
    } finally {
      act(() => ReactDOM.unmountComponentAtNode(host));
      host.remove();
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
      window.matchMedia = matchMedia;
      jest.useRealTimers();
    }
  });

  describe('Wave 16B-Fix P1 regressions', () => {
    it('P1-1: preserves native Space and arrow keys outside scanning and on native controls in dialogs and receive mode', () => {
      const container = document.createElement('div');
      container.setAttribute('role', 'dialog');
      const btn = document.createElement('button');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      const radio = document.createElement('input');
      radio.type = 'radio';
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      details.appendChild(summary);
      const sw = document.createElement('div');
      sw.setAttribute('role', 'switch');
      sw.tabIndex = 0;
      const nextBtn = document.createElement('button');
      container.append(btn, checkbox, radio, details, sw, nextBtn);
      document.body.appendChild(container);

      const fireDialogKey = (target, init, options) => {
        const event = {
          key: init.key,
          code: init.code || init.key,
          keyCode: init.keyCode || 0,
          repeat: Boolean(init.repeat),
          isComposing: Boolean(init.isComposing),
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          shiftKey: false,
          target,
          currentTarget: container,
          preventDefault: jest.fn(),
          stopPropagation: jest.fn()
        };
        handleDialogInput(event, options);
        return event;
      };

      try {
        // Non-scanning dialog: Space & Arrow keys must NOT be hijacked.
        btn.focus();
        expect(fireDialogKey(btn, { key: ' ', code: 'Space', keyCode: 32 }).preventDefault).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(btn);
        expect(fireDialogKey(btn, { key: 'ArrowRight' }).preventDefault).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(btn);
        expect(fireDialogKey(checkbox, { key: ' ', code: 'Space', keyCode: 32 }).preventDefault).not.toHaveBeenCalled();
        expect(fireDialogKey(radio, { key: ' ', code: 'Space', keyCode: 32 }).preventDefault).not.toHaveBeenCalled();
        expect(fireDialogKey(summary, { key: ' ', code: 'Space', keyCode: 32 }).preventDefault).not.toHaveBeenCalled();
        expect(fireDialogKey(sw, { key: 'ArrowLeft' }).preventDefault).not.toHaveBeenCalled();

        // Scanning dialog: normal button advances on Space, native controls stay untouched.
        btn.focus();
        expect(fireDialogKey(btn, { key: ' ', code: 'Space', keyCode: 32 }, { isScannerActive: true }).preventDefault).toHaveBeenCalledTimes(1);
        expect(document.activeElement).toBe(checkbox);
        expect(fireDialogKey(checkbox, { key: ' ', code: 'Space', keyCode: 32 }, { isScannerActive: true }).preventDefault).not.toHaveBeenCalled();
        expect(fireDialogKey(radio, { key: ' ', code: 'Space', keyCode: 32 }, { isScannerActive: true }).preventDefault).not.toHaveBeenCalled();
        expect(fireDialogKey(summary, { key: ' ', code: 'Space', keyCode: 32 }, { isScannerActive: true }).preventDefault).not.toHaveBeenCalled();
        expect(fireDialogKey(sw, { key: ' ', code: 'Space', keyCode: 32 }, { isScannerActive: true }).preventDefault).not.toHaveBeenCalled();
        expect(fireDialogKey(sw, { key: 'ArrowRight' }, { isScannerActive: true }).preventDefault).not.toHaveBeenCalled();
      } finally {
        container.remove();
      }

      // Board in receive mode with scanner OFF must not hijack Space or ArrowRight on AsymmetricModeSwitch.
      const host = document.createElement('div');
      document.body.appendChild(host);
      const matchMedia = window.matchMedia;
      window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
      try {
        act(() => {
          ReactDOM.render(
            <MemoryRouter>
              <DndProvider backend={TouchBackend}>
                <Board
                  initialCoreMode="receive"
                  board={testBoard}
                  intl={baseIntl}
                  output={[]}
                  scannerSettings={{ active: false, delay: 2000, strategy: 'manual' }}
                  onAddRemoveColumn={jest.fn()}
                  onAddRemoveRow={jest.fn()}
                />
              </DndProvider>
            </MemoryRouter>,
            host
          );
        });
        const modeSwitch = host.querySelector('[role="switch"]');
        expect(modeSwitch).toBeTruthy();
        modeSwitch.focus();
        const plainBtn = document.createElement('button');
        host.querySelector('.Board__expressImeRoot, [class*="Board"]').appendChild(plainBtn);
        plainBtn.focus();

        const btnArrow = new KeyboardEvent('keydown', {
          key: 'ArrowRight',
          code: 'ArrowRight',
          bubbles: true,
          cancelable: true
        });
        plainBtn.dispatchEvent(btnArrow);
        expect(btnArrow.defaultPrevented).toBe(false);

        const btnSpace = new KeyboardEvent('keydown', {
          key: ' ',
          code: 'Space',
          keyCode: 32,
          bubbles: true,
          cancelable: true
        });
        plainBtn.dispatchEvent(btnSpace);
        expect(btnSpace.defaultPrevented).toBe(false);

        // AsymmetricModeSwitch itself must receive ArrowLeft and Space (not stopped in capture phase).
        modeSwitch.focus();
        let switchArrowReached = false;
        modeSwitch.addEventListener('keydown', () => {
          switchArrowReached = true;
        }, { once: true });
        act(() => {
          modeSwitch.dispatchEvent(new KeyboardEvent('keydown', {
            key: 'ArrowLeft',
            code: 'ArrowLeft',
            bubbles: true,
            cancelable: true
          }));
        });
        expect(switchArrowReached).toBe(true);
        expect(modeSwitch.getAttribute('aria-checked')).toBe('false');
      } finally {
        act(() => ReactDOM.unmountComponentAtNode(host));
        host.remove();
        window.matchMedia = matchMedia;
      }
    });

    it('P1-2: triggers STOP_SPEECH before overlay/dialog early return and wires DraftRecoveryModal & BoardMenuDrawer secondary dialog', () => {
      const cancelSpeech = jest.fn();
      const host = document.createElement('div');
      document.body.appendChild(host);
      const unguardedDialog = document.createElement('div');
      unguardedDialog.setAttribute('role', 'dialog');
      const innerBtn = document.createElement('button');
      unguardedDialog.appendChild(innerBtn);
      document.body.appendChild(unguardedDialog);
      const matchMedia = window.matchMedia;
      window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
      try {
        act(() => {
          ReactDOM.render(
            <MemoryRouter>
              <DndProvider backend={TouchBackend}>
                <Board
                  initialCoreMode="express"
                  board={testBoard}
                  intl={baseIntl}
                  output={[]}
                  isSpeaking
                  cancelSpeech={cancelSpeech}
                  scannerSettings={{ active: false, delay: 2000, strategy: 'manual' }}
                  onAddRemoveColumn={jest.fn()}
                  onAddRemoveRow={jest.fn()}
                />
              </DndProvider>
            </MemoryRouter>,
            host
          );
        });

        // Repeat and IME F8 inside unguarded dialog must NOT trigger stopSpeech.
        innerBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8', code: 'F8', repeat: true, bubbles: true, cancelable: true }));
        innerBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8', code: 'F8', isComposing: true, bubbles: true, cancelable: true }));
        innerBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8', code: 'F8', keyCode: 229, bubbles: true, cancelable: true }));
        expect(cancelSpeech).not.toHaveBeenCalled();

        // F8, Pause, and MediaStop inside unguarded portaled dialog must trigger stopSpeech.
        innerBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8', code: 'F8', bubbles: true, cancelable: true }));
        innerBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Pause', code: 'Pause', bubbles: true, cancelable: true }));
        innerBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'MediaStop', code: 'MediaStop', bubbles: true, cancelable: true }));
        expect(cancelSpeech).toHaveBeenCalledTimes(3);
      } finally {
        act(() => ReactDOM.unmountComponentAtNode(host));
        unguardedDialog.remove();
        host.remove();
        window.matchMedia = matchMedia;
      }

      // Verify DraftRecoveryModal & BoardMenuDrawer secondary tool dialog forward F8 to stop handler.
      const onDraftStop = jest.fn();
      const draftHost = document.createElement('div');
      document.body.appendChild(draftHost);
      try {
        act(() => {
          ReactDOM.render(
            <DraftRecoveryModal
              open
              draftCards={[]}
              draftSentence="喝水"
              isSpeaking
              onStop={onDraftStop}
              onContinue={jest.fn()}
              onDiscard={jest.fn()}
            />,
            draftHost
          );
        });
        const draftBtn = document.getElementById('express-ime-draft-continue');
        expect(draftBtn).toBeTruthy();
        draftBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'F8', code: 'F8', bubbles: true, cancelable: true }));
        expect(onDraftStop).toHaveBeenCalledTimes(1);
      } finally {
        act(() => ReactDOM.unmountComponentAtNode(draftHost));
        draftHost.remove();
      }

      const onDrawerStop = jest.fn();
      const drawerWrapper = shallow(
        <BoardMenuDrawer
          open
          isSpeaking
          onClose={jest.fn()}
          onStopSpeech={onDrawerStop}
          onSelectGallery={jest.fn()}
        />
      );
      const dialogs = drawerWrapper.findWhere(node => typeof node.prop('onKeyDown') === 'function');
      expect(dialogs).toHaveLength(2);
      const fakeScope = document.createElement('div');
      const fakeTarget = document.createElement('button');
      fakeScope.appendChild(fakeTarget);
      dialogs.at(1).prop('onKeyDown')({
        key: 'F8',
        code: 'F8',
        target: fakeTarget,
        currentTarget: fakeScope,
        preventDefault: jest.fn(),
        stopPropagation: jest.fn()
      });
      expect(onDrawerStop).toHaveBeenCalledTimes(1);
    });

    it('P1-3: passes direct clicks through on SOS, stop, deactivateScanner, and data-scanner-passthrough controls while scanning', () => {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
      HTMLElement.prototype.scrollIntoView = jest.fn();
      const matchMedia = window.matchMedia;
      window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
      const boardRef = React.createRef();
      try {
        act(() => {
          ReactDOM.render(
            <MemoryRouter>
              <DndProvider backend={TouchBackend}>
                <Board
                  ref={boardRef}
                  initialCoreMode="express"
                  board={testBoard}
                  intl={baseIntl}
                  output={[]}
                  scannerSettings={{ active: true, delay: 2000, strategy: 'manual' }}
                  onAddRemoveColumn={jest.fn()}
                  onAddRemoveRow={jest.fn()}
                />
              </DndProvider>
            </MemoryRouter>,
            host
          );
        });

        const root = boardRef.current.boardRootRef.current;
        const dispatchClick = el => {
          const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
          el.dispatchEvent(ev);
          return ev;
        };

        const sosClick = jest.fn();
        const stopClick = jest.fn();
        const deactClick = jest.fn();
        const passClick = jest.fn();
        const normalClick = jest.fn();

        const sosBtn = document.createElement('button');
        sosBtn.className = 'SymbolOutput__b2Btn SymbolOutput__b2Btn--sos';
        sosBtn.addEventListener('click', sosClick);
        const sosSpan = document.createElement('span');
        sosBtn.appendChild(sosSpan);
        const stopBtn = document.createElement('button');
        stopBtn.className = 'SymbolOutput__b2Btn SymbolOutput__b2Btn--speaking';
        stopBtn.addEventListener('click', stopClick);
        const deactBtn = document.createElement('button');
        deactBtn.className = 'Navbar__deactivateScanner';
        deactBtn.addEventListener('click', deactClick);
        const passBtn = document.createElement('button');
        passBtn.setAttribute('data-scanner-passthrough', 'true');
        passBtn.addEventListener('click', passClick);
        const normalBtn = document.createElement('button');
        normalBtn.addEventListener('click', normalClick);
        root.append(sosBtn, stopBtn, deactBtn, passBtn, normalBtn);

        expect(dispatchClick(sosSpan).defaultPrevented).toBe(false);
        expect(sosClick).toHaveBeenCalledTimes(1);
        expect(dispatchClick(stopBtn).defaultPrevented).toBe(false);
        expect(stopClick).toHaveBeenCalledTimes(1);
        expect(dispatchClick(deactBtn).defaultPrevented).toBe(false);
        expect(deactClick).toHaveBeenCalledTimes(1);
        expect(dispatchClick(passBtn).defaultPrevented).toBe(false);
        expect(passClick).toHaveBeenCalledTimes(1);
        expect(dispatchClick(normalBtn).defaultPrevented).toBe(true);
        expect(normalClick).not.toHaveBeenCalled();
      } finally {
        act(() => ReactDOM.unmountComponentAtNode(host));
        host.remove();
        HTMLElement.prototype.scrollIntoView = originalScrollIntoView;
        window.matchMedia = matchMedia;
      }
    });
  });
});
