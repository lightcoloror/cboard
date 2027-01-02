import React from 'react';
import ReactDOM from 'react-dom';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import { MemoryRouter } from 'react-router-dom';

import StorageProtection from '../../Settings/StorageProtection';
import MissingTokenQueue from './MissingTokenQueue.component';
import ReceiverDisplay from './ReceiverDisplay.component';
import { savePersonalImagePreference } from '../../../common/communicationSupport/localData';
import {
  DEVICE_BACKUP_META_KEY,
  recordDeviceDataMutation,
  recordVerifiedDeviceBackup
} from '../../../common/communicationSupport/storagePersistence';

jest.mock('../../UI/BackButton', () => () => null);
jest.mock('../Symbol', () => {
  const React = require('react');
  return function MockSymbol(props) {
    return (
      <div className="MockSymbol" data-image={props.image || ''}>
        {props.label}
      </div>
    );
  };
});

const DAY_MS = 24 * 60 * 60 * 1000;

let container;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  localStorage.clear();
});

afterEach(() => {
  act(() => {
    ReactDOM.unmountComponentAtNode(container);
  });
  container.remove();
  container = null;
  localStorage.clear();
});

describe('N06 StorageProtection UI', () => {
  test('renders 3-state backup status and conditional Safari reminder', async () => {
    const origUserAgent = Object.getOwnPropertyDescriptor(
      window.navigator,
      'userAgent'
    );
    const origStorage = Object.getOwnPropertyDescriptor(
      window.navigator,
      'storage'
    );

    Object.defineProperty(window.navigator, 'userAgent', {
      configurable: true,
      value:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
    });
    Object.defineProperty(window.navigator, 'storage', {
      configurable: true,
      value: {
        persisted: async () => false,
        persist: async () => true,
        estimate: async () => ({
          usage: 20 * 1024 * 1024,
          quota: 100 * 1024 * 1024
        })
      }
    });

    try {
      savePersonalImagePreference({
        boardId: 'root',
        tileId: 't1',
        image: 'data:image/png;base64,iVBORw0KGgo='
      });
      // 1. Unbacked state + Safari hint visible
      await act(async () => {
        ReactDOM.render(
          <MemoryRouter>
            <StorageProtection onBackup={jest.fn()} />
          </MemoryRouter>,
          container
        );
        await Promise.resolve();
      });
      const badge1 = container.querySelector(
        '[data-testid="backup-health-state"]'
      );
      expect(badge1.getAttribute('data-backup-state')).toBe('unbacked');
      expect(badge1.textContent).toContain('未备份');
      expect(
        container.querySelector('[data-testid="safari-backup-hint"]')
      ).not.toBeNull();

      // 2. Verified backup -> healthy state
      await act(async () => {
        recordVerifiedDeviceBackup({ at: Date.now(), verified: true });
        await Promise.resolve();
      });
      const badge2 = container.querySelector(
        '[data-testid="backup-health-state"]'
      );
      expect(badge2.getAttribute('data-backup-state')).toBe('healthy');
      expect(badge2.textContent).toContain('正常');

      // 3. Stale backup (older than 7 days with newer mutation) -> stale state
      const now = Date.now();
      localStorage.setItem(
        DEVICE_BACKUP_META_KEY,
        JSON.stringify({
          lastBackupAt: now - 10 * DAY_MS,
          lastVerifiedBackupAt: now - 10 * DAY_MS,
          lastDataMutationAt: now - 1 * DAY_MS,
          lastVerifiedStats: null
        })
      );
      await act(async () => {
        recordDeviceDataMutation(now);
        await Promise.resolve();
      });
      const badge3 = container.querySelector(
        '[data-testid="backup-health-state"]'
      );
      expect(badge3.getAttribute('data-backup-state')).toBe('stale');
      expect(badge3.textContent).toContain('过期提醒');
    } finally {
      if (origUserAgent) {
        Object.defineProperty(window.navigator, 'userAgent', origUserAgent);
      }
      if (origStorage) {
        Object.defineProperty(window.navigator, 'storage', origStorage);
      }
    }
  });
});

describe('N07 MissingTokenQueue existing-image reuse and ReceiverDisplay spotlight', () => {
  test('recommends existing images in MissingTokenQueue and resolves in 1 click without AI', () => {
    const onReview = jest.fn(() => true);
    const onGenerate = jest.fn();
    const records = [
      {
        id: 'missing-1',
        normalizedToken: '指俾我睇',
        status: 'new',
        occurrenceCount: 2,
        rawTextSamples: ['指俾我睇'],
        updatedAt: Date.now()
      }
    ];
    const catalog = [
      {
        id: 'pi-repair-point',
        displayLabel: '指给我看',
        labels: ['指给我看'],
        synonyms: ['指俾我睇'],
        excludeTokens: [],
        tile: {
          id: 'pi-repair-point',
          label: '指给我看',
          image: '/symbols/arasaac/picinterpreter-care/6612.png'
        }
      }
    ];

    act(() => {
      ReactDOM.render(
        <MissingTokenQueue
          records={records}
          catalog={catalog}
          destinationOptions={[{ id: 'root', label: '常用' }]}
          onReview={onReview}
          onGeneratePictogram={onGenerate}
        />,
        container
      );
    });

    const section = container.querySelector(
      '[data-testid="missing-queue-existing-suggestions"]'
    );
    expect(section).not.toBeNull();
    const chip = section.querySelector(
      '[data-testid="queue-existing-reuse-chip"]'
    );
    expect(chip).not.toBeNull();

    act(() => {
      chip.click();
    });

    expect(onReview).toHaveBeenCalledWith(
      'missing-1',
      expect.objectContaining({
        status: 'resolved',
        resolvedPictogramId: 'pi-repair-point'
      })
    );
    expect(onGenerate).not.toHaveBeenCalled();
  });

  test('ReceiverDisplay fullscreen spotlight binds negation+action, ignores >=8px drag, and adds 0 permanent buttons', () => {
    const items = [
      { id: 't1', label: '我', image: '/symbols/mulberry/I.svg' },
      { id: 't2', label: '不要', image: '/symbols/tuyujia/decline.svg' },
      { id: 't3', label: '喝水', image: '/symbols/tuyujia/drink-water.webp' }
    ];
    const sequence = [
      { originalToken: '我', preparedOutputIndex: 0 },
      { originalToken: '不要', preparedOutputIndex: 1 },
      { originalToken: '喝水', preparedOutputIndex: 2 }
    ];

    const wrapper = mount(
      <ReceiverDisplay
        open
        title="对方说的话"
        items={items}
        sequence={sequence}
        speechText="我不要喝水"
        feedbackQuestion="听懂了吗"
        understoodLabel="明白了"
        notUnderstoodLabel="没明白"
        repeatRequestedLabel="再听一次"
        sequenceLabel="词语图卡"
        attributionLabel="来源"
        shareLabel="分享"
        onClose={jest.fn()}
        onFeedback={jest.fn()}
        onReplay={jest.fn()}
      />
    );

    try {
      // Zero permanent spotlight buttons before tapping a card
      expect(
        wrapper.find('[data-testid="receiver-spotlight-controls"]').exists()
      ).toBe(false);

      const getCards = () =>
        wrapper.find('.CommunicationSupportPanel__displayItem');
      expect(getCards()).toHaveLength(3);

      // Drag >= 8px must NOT trigger spotlight
      act(() => {
        getCards().at(0).simulate('pointerDown', {
          pointerId: 1,
          clientX: 10,
          clientY: 10
        });
        getCards().at(0).simulate('pointerMove', {
          pointerId: 1,
          clientX: 26,
          clientY: 10
        });
        getCards().at(0).simulate('click');
      });
      wrapper.update();
      expect(
        wrapper.find('[data-testid="receiver-spotlight-controls"]').exists()
      ).toBe(false);

      // Tap negation card "不要" -> highlights both "不要" and "喝水", dims "我"
      act(() => {
        getCards().at(1).simulate('click');
      });
      wrapper.update();

      expect(getCards().at(0).prop('data-spotlight')).toBe('dimmed');
      expect(getCards().at(1).prop('data-spotlight')).toBe('active');
      expect(getCards().at(2).prop('data-spotlight')).toBe('active');
      const controls = wrapper.find(
        '[data-testid="receiver-spotlight-controls"]'
      );
      expect(controls.exists()).toBe(true);
      expect(controls.text()).toContain('不要喝水');

      // Step to previous group ("我")
      act(() => {
        controls
          .find('button')
          .filterWhere(btn => btn.text().includes('上一组'))
          .simulate('click');
      });
      wrapper.update();
      expect(getCards().at(0).prop('data-spotlight')).toBe('active');
      expect(getCards().at(1).prop('data-spotlight')).toBe('dimmed');

      // Clear spotlight
      act(() => {
        wrapper
          .find('[data-testid="receiver-spotlight-controls"] button')
          .filterWhere(btn => btn.text().includes('恢复全句'))
          .simulate('click');
      });
      wrapper.update();
      expect(
        wrapper.find('[data-testid="receiver-spotlight-controls"]').exists()
      ).toBe(false);
      expect(getCards().at(0).prop('data-spotlight')).toBeUndefined();
    } finally {
      wrapper.unmount();
    }
  });
});
