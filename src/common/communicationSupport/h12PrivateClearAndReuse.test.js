import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import {
  clearPrivatePictograms,
  loadCommunicationHistory,
  loadCommunicationSavedPhrases,
  loadExpressionCandidateFeedbackDrafts,
  loadMissingTokens,
  loadPersonalImagePreferences,
  loadReceiverCorrections,
  loadReceiverRecords,
  overwriteCommunicationHistory,
  overwriteCommunicationSavedPhrases,
  overwriteExpressionCandidateFeedbackDrafts,
  overwriteMissingTokens,
  overwriteReceiverCorrections,
  overwriteReceiverRecords,
  savePersonalImagePreference,
  createLocalSavedPhraseUndo,
  createLocalSavedPhrasePreparation
} from './localData';
import { currentImageOperationEpoch } from './imageOperationEpoch';
import { createBrowserCommunicationSharePort } from './browserCommunicationShare';
import { buildReceiverHistoryPlayback, restoreReceiverLoopState } from './receiverPipeline';
import { buildExpressionLoopStateFromSavedPhrase } from './expressionPipeline';
import CommunicationPlaybackDialog from '../../components/Board/CommunicationSupport/CommunicationPlaybackDialog.component';
import { COMMUNICATION_STORAGE_KEYS } from './repository';

const SYNTHETIC_PRIVATE_DATA_URL = 'data:image/png;base64,U1lOVEhFVElDX1NFTEZJRV9CQVNFNjQ=';
const SYNTHETIC_PUBLIC_IMAGE = '/symbols/mulberry/tea.svg';

const privateAttribution = (originalId = 'synthetic-selfie') => ({
  provider: 'device-private',
  originalId,
  name: '个人熟悉图片',
  license: '设备私有图片（未声明公开许可）',
  licenseUrl: null,
  author: null,
  authorUrl: null,
  sourceUrl: `device-private://personal-image/home/${originalId}`,
  repoKey: null
});

describe('H12 private pictogram purge across history, favorites, reuse, and sharing', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test('normal source-card removal preserves legal snapshots and never guesses a same-named card', () => {
    const removedCupSnapshot = {
      id: 'cup-original-1',
      label: '杯子',
      image: '/symbols/mulberry/cup.svg'
    };
    const otherSameNamedBoard = [
      {
        id: 'home',
        name: '首页',
        tiles: [
          {
            id: 'cup-other-99',
            label: '杯子',
            image: '/symbols/mulberry/different-cup.svg'
          }
        ]
      }
    ];

    const savedState = buildExpressionLoopStateFromSavedPhrase(
      {
        id: 'phrase-cup',
        sentence: '拿杯子',
        output: [removedCupSnapshot]
      },
      1,
      { localOnly: true }
    );
    expect(savedState.outputSnapshot[0].id).toBe('cup-original-1');
    expect(savedState.outputSnapshot[0].image).toBe('/symbols/mulberry/cup.svg');

    // When original card is missing from boards and snapshot output has no matching ID,
    // restoreReceiverLoopState must NOT guess the other same-named card.
    const restored = restoreReceiverLoopState(
      {
        id: 'hist-missing-source',
        direction: 'receive',
        recordStatus: 'confirmed',
        inputText: '拿杯子',
        pictogramSequence: [
          {
            pictogramId: 'cup-original-1',
            label: '杯子',
            originalToken: '杯子',
            matchType: 'exact',
            source: 'local_dict'
          }
        ],
        output: [{ id: 'cup-different-id', label: '杯子', image: '/symbols/mulberry/wrong.svg' }]
      },
      otherSameNamedBoard
    );
    expect(restored.reviewItems[0].tile).toBeNull();
  });

  test('explicit clearPrivatePictograms removes private image references from favorites, history, drafts, and undo without touching public records', () => {
    const epochBefore = currentImageOperationEpoch();

    savePersonalImagePreference({
      tileId: 'water',
      boardId: 'home',
      labelSnapshot: '水',
      image: SYNTHETIC_PRIVATE_DATA_URL,
      pictogramAttribution: privateAttribution('water')
    });

    overwriteMissingTokens([
      {
        id: 'missing-private',
        normalizedToken: '水壶',
        status: 'resolved',
        occurrenceCount: 1,
        scenes: ['expression'],
        rawTextSamples: ['水壶'],
        resolvedPictogramId: 'device_private_missing_1',
        resolvedPictogram: {
          id: 'device_private_missing_1',
          label: '水壶',
          image: SYNTHETIC_PRIVATE_DATA_URL,
          source: privateAttribution('missing-1')
        },
        reviewedByCaregiver: true,
        createdAt: 10,
        updatedAt: 10
      }
    ]);

    overwriteCommunicationSavedPhrases([
      {
        id: 'phrase-private',
        sentence: '小明喝水',
        output: [
          {
            id: 'device_private_person_ming',
            label: '小明',
            personId: 'synthetic-ming',
            image: SYNTHETIC_PRIVATE_DATA_URL,
            attribution: privateAttribution('ming')
          },
          {
            id: 'tea',
            label: '茶',
            image: SYNTHETIC_PUBLIC_IMAGE,
            attribution: {
              provider: 'mulberry',
              originalId: 'tea',
              name: 'Mulberry Symbols',
              license: 'CC BY-SA 4.0',
              sourceUrl: 'https://mulberrysymbols.org/'
            }
          }
        ],
        createdAt: 10,
        updatedAt: 10
      },
      {
        id: 'phrase-to-delete-then-undo',
        sentence: '看照片',
        output: [
          {
            id: 'photo-1',
            label: '照片',
            image: 'blob:synthetic-private-photo',
            source: 'device-private'
          }
        ],
        createdAt: 11,
        updatedAt: 11
      }
    ]);

    // Delete one private phrase before clearing so an undo snapshot exists in memory.
    const undoService = createLocalSavedPhraseUndo();
    const deleted = undoService.delete('phrase-to-delete-then-undo');
    expect(deleted.changed).toBe(true);

    overwriteCommunicationHistory([
      {
        id: 'hist-express-private',
        direction: 'express',
        recordStatus: 'confirmed',
        sentence: '小明喝水',
        labels: ['小明', '茶'],
        output: [
          {
            id: 'device_private_person_ming',
            label: '小明',
            personId: 'synthetic-ming',
            image: SYNTHETIC_PRIVATE_DATA_URL,
            attribution: privateAttribution('ming')
          },
          {
            id: 'tea',
            label: '茶',
            image: SYNTHETIC_PUBLIC_IMAGE
          }
        ],
        sessionId: 'session-1',
        createdAt: 20,
        updatedAt: 20
      },
      {
        id: 'hist-receive-private',
        direction: 'receive',
        recordStatus: 'confirmed',
        inputText: '小明喝茶',
        labels: ['小明', '喝', '茶'],
        output: [
          {
            id: 'device_private_person_ming',
            label: '小明',
            personId: 'synthetic-ming',
            image: SYNTHETIC_PRIVATE_DATA_URL,
            attribution: privateAttribution('ming')
          },
          {
            id: 'tea',
            label: '茶',
            image: SYNTHETIC_PUBLIC_IMAGE
          }
        ],
        pictogramSequence: [
          {
            pictogramId: 'device_private_person_ming',
            label: '小明',
            originalToken: '小明',
            source: 'user',
            boardId: 'device-private-pictograms',
            matchType: 'manual',
            attribution: privateAttribution('ming')
          },
          {
            pictogramId: 'tea',
            label: '茶',
            originalToken: '茶',
            source: 'local_dict',
            boardId: 'drinks',
            matchType: 'exact'
          }
        ],
        sessionId: 'session-1',
        createdAt: 21,
        updatedAt: 21
      }
    ]);

    overwriteReceiverRecords(loadCommunicationHistory().filter(item => item.direction === 'receive'));

    const prep = createLocalSavedPhrasePreparation();
    prep.startFromSavedPhrase('phrase-private', 'copy');

    overwriteExpressionCandidateFeedbackDrafts([
      {
        id: 'draft-fb-1',
        sessionId: 'session-1',
        outputSignature: 'sig-1',
        output: [
          {
            id: 'water',
            label: '水',
            image: SYNTHETIC_PRIVATE_DATA_URL,
            attribution: privateAttribution('water')
          }
        ],
        candidates: [{ sentence: '喝水', feedback: null }],
        createdAt: 30,
        updatedAt: 30
      }
    ]);

    overwriteReceiverCorrections([
      {
        id: 'corr-1',
        expressionId: 'hist-receive-private',
        sessionId: 'session-1',
        action: 'replace_pictogram',
        originalToken: '小明',
        normalizedToken: '小明',
        pictogramIdBefore: 'device_private_person_ming',
        revisionBefore: {
          labels: ['小明'],
          output: [
            {
              id: 'device_private_person_ming',
              label: '小明',
              image: SYNTHETIC_PRIVATE_DATA_URL,
              attribution: privateAttribution('ming')
            }
          ],
          pictogramSequence: []
        },
        createdAt: 31
      }
    ]);

    const plan = clearPrivatePictograms(1000);
    expect(currentImageOperationEpoch()).toBeGreaterThan(epochBefore);
    expect(plan.removedPreferenceCount).toBe(1);
    expect(plan.removedRuntimePictogramCount).toBe(1);
    expect(plan.removedSavedPhraseImageCount).toBeGreaterThanOrEqual(1);
    expect(plan.removedHistoryImageCount).toBeGreaterThanOrEqual(2);

    // Zero private image residue in storage
    expect(loadPersonalImagePreferences()).toEqual([]);
    expect(loadMissingTokens()[0].status).toBe('new');
    expect(loadMissingTokens()[0].resolvedPictogram).toBeNull();

    const savedPhrases = loadCommunicationSavedPhrases();
    expect(savedPhrases).toHaveLength(1);
    expect(savedPhrases[0].sentence).toBe('小明喝水');
    expect(savedPhrases[0].output[0]).toEqual({
      id: 'missing-0',
      label: '小明',
      textOnly: true
    });
    expect(savedPhrases[0].output[1].image).toBe(SYNTHETIC_PUBLIC_IMAGE);

    // Undo session cleared: cannot resurrect deleted private phrase
    expect(() => undoService.undo(deleted.operationId)).toThrow();
    expect(loadCommunicationSavedPhrases().some(p => p.id === 'phrase-to-delete-then-undo')).toBe(false);

    // Raw favoriteState storage also scrubbed
    const rawFavoriteState = window.localStorage.getItem(COMMUNICATION_STORAGE_KEYS.favoriteState);
    expect(rawFavoriteState).not.toContain(SYNTHETIC_PRIVATE_DATA_URL);
    expect(rawFavoriteState).not.toContain('synthetic-ming');

    // History & receiver records scrubbed while keeping text and public cards
    const history = loadCommunicationHistory();
    expect(history).toHaveLength(2);
    expect(JSON.stringify(history)).not.toContain(SYNTHETIC_PRIVATE_DATA_URL);
    expect(JSON.stringify(history)).not.toContain('synthetic-ming');
    expect(JSON.stringify(history)).not.toContain('device-private');
    expect(history[0].pictogramSequence[0]).toEqual(
      expect.objectContaining({
        pictogramId: null,
        label: '小明',
        textOnly: true,
        source: 'text'
      })
    );
    expect(history[0].pictogramSequence[1].pictogramId).toBe('tea');
    expect(JSON.stringify(loadReceiverRecords())).not.toContain(SYNTHETIC_PRIVATE_DATA_URL);
    expect(JSON.stringify(loadExpressionCandidateFeedbackDrafts())).not.toContain(SYNTHETIC_PRIVATE_DATA_URL);
    expect(JSON.stringify(loadReceiverCorrections())).not.toContain(SYNTHETIC_PRIVATE_DATA_URL);
    expect(JSON.stringify(prep.load())).not.toContain(SYNTHETIC_PRIVATE_DATA_URL);

    // Playback / UI check: scrubbed phrase renders missing-image text placeholder, zero broken <img>
    const wrapper = mount(
      <CommunicationPlaybackDialog
        open
        item={savedPhrases[0]}
        statusLabel="仅查看"
        replayLabel="播报整句"
        doneLabel="返回"
        onReplay={jest.fn()}
        onClose={jest.fn()}
      />
    );
    const imgs = wrapper.find('img');
    expect(imgs).toHaveLength(1);
    expect(imgs.at(0).prop('src')).toBe(SYNTHETIC_PUBLIC_IMAGE);
    expect(wrapper.text()).toContain('图片不可用，保留文字');
    expect(wrapper.text()).toContain('小明');
    wrapper.unmount();

    // Receiver history restore & playback remain text-only for cleared slot without guessing a same-named card
    const restoredHistory = restoreReceiverLoopState(history[0], [
      {
        id: 'other-board',
        name: '其他',
        tiles: [
          {
            id: 'other-ming',
            label: '小明',
            image: '/symbols/mulberry/other-person.svg'
          }
        ]
      }
    ]);
    expect(restoredHistory.reviewItems[0].tile.textOnly).toBe(true);
    expect(restoredHistory.reviewItems[0].tile.tile.image).toBe('');
    expect(JSON.stringify(restoredHistory)).not.toContain('other-ming');

    const playback = buildReceiverHistoryPlayback(history[0]);
    expect(playback.items[0].textOnly).toBe(true);
    expect(playback.items[0].image).toBe('');
    expect(JSON.stringify(playback)).not.toContain(SYNTHETIC_PRIVATE_DATA_URL);
  });

  test('N34/P03 receiver share hides private images by default and never leaks scrubbed items', async () => {
    const loadImage = jest.fn(source =>
      Promise.resolve({ source, width: 100, height: 100 })
    );
    const context = {
      fillRect: jest.fn(),
      strokeRect: jest.fn(),
      fillText: jest.fn(),
      drawImage: jest.fn()
    };
    const port = createBrowserCommunicationSharePort({
      navigatorRef: {
        canShare: jest.fn(() => true),
        share: jest.fn().mockResolvedValue(undefined)
      },
      createCanvas: jest.fn(() => ({ getContext: () => context })),
      loadImage,
      canvasToBlob: jest.fn().mockResolvedValue(new Blob(['png'])),
      createFile: jest.fn(blob => ({ name: 'share.png', blob })),
      downloadBlob: jest.fn()
    });

    await port.shareReceiverImage([
      { id: 'missing-0', label: '小明', textOnly: true, image: SYNTHETIC_PRIVATE_DATA_URL },
      { id: 'priv-1', label: '家人', image: 'blob:synthetic-private', source: 'device-private' },
      { id: 'tea', label: '茶', image: SYNTHETIC_PUBLIC_IMAGE }
    ]);

    expect(loadImage.mock.calls.map(call => call[0])).toEqual([SYNTHETIC_PUBLIC_IMAGE]);
  });
});
