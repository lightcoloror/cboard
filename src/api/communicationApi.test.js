import API from './api';
import { API_URL } from '../constants';
import { buildCommunicationAiSentenceRequest } from '../common/communicationSupport/communicationAi';
import { buildPersonalPictogramTileDTO } from '../common/communicationSupport/pictogramMetadataSuggestion';

jest.mock('../store');

describe('communication API calls', () => {
  test('sends anonymous ordered identities and restores their names only after HTTP returns', async () => {
    const output = ['a', 'b', 'a'].map(id =>
      buildPersonalPictogramTileDTO({
        id,
        boardId: 'synthetic',
        category: 'people',
        label: '林知岚',
        image: `synthetic-private://${id}`
      })
    );
    const post = jest
      .spyOn(API.axiosInstance, 'post')
      .mockResolvedValue({ data: { candidates: ['⟦P1⟧叫⟦P2⟧找⟦P1⟧。'] } });
    const request = buildCommunicationAiSentenceRequest({ output });
    const result = await API.generateCommunicationSentences(request);
    expect(result.candidates).toEqual(['林知岚叫林知岚找林知岚。']);
    expect(post.mock.calls[0][1].pictogramLabels).toEqual([
      '⟦P1⟧',
      '⟦P2⟧',
      '⟦P1⟧'
    ]);
    expect(JSON.stringify(post.mock.calls[0])).not.toMatch(
      /林知岚|synthetic-private|personId|entries/
    );
    post.mockClear();
    await expect(
      API.generateCommunicationSentences(JSON.parse(JSON.stringify(request)))
    ).rejects.toMatchObject({ code: 'AI_PERSON_REFERENCE_MISMATCH' });
    expect(post).not.toHaveBeenCalled();
  });
  const originalCollaboration = process.env.REACT_APP_CARE_COLLABORATION;
  beforeEach(() => {
    // These legacy API-shape fixtures mock post() before its interceptor.
    // Explicit funding/journal behavior is tested by the real transport suite.
    process.env.REACT_APP_CARE_COLLABORATION = 'false';
  });
  test('downloads bounded public pictograms and rejects other media routes', async () => {
    const get = jest
      .spyOn(API.axiosInstance, 'get')
      .mockResolvedValue({ data: new Blob(['png'], { type: 'image/png' }) });
    await expect(
      API.downloadCommunicationPictogram({
        image: '/pictograms/arasaac/2392/image'
      })
    ).resolves.toBeInstanceOf(Blob);
    for (const image of [
      'https://untrusted.invalid/pictograms/arasaac/2392/image',
      '/communication/private-library/download'
    ]) {
      await expect(
        API.downloadCommunicationPictogram({ image })
      ).rejects.toThrow('Invalid public');
    }
    expect(get).toHaveBeenCalledTimes(1);
    await expect(
      API.downloadCommunicationPictogram({
        image: `/pictograms/opensymbols/aGVsbG8.${'a'.repeat(32)}/image`
      })
    ).resolves.toBeInstanceOf(Blob);
    get.mockResolvedValue({
      data: new Blob(['<svg/>'], { type: 'image/svg+xml' })
    });
    await expect(
      API.downloadCommunicationPictogram({
        image: '/pictograms/arasaac/2392/image'
      })
    ).rejects.toThrow('Invalid pictogram');
    get.mockResolvedValue({
      data: { size: 1024 * 1024 + 1, type: 'image/png' }
    });
    await expect(
      API.downloadCommunicationPictogram({
        image: '/pictograms/arasaac/2392/image'
      })
    ).rejects.toThrow('exceeds');
  });
  test('sends current expression without stored history at the API boundary', async () => {
    const post = jest.spyOn(API.axiosInstance, 'post').mockResolvedValue({
      data: { candidates: ['我要喝水。'] }
    });
    const request = buildCommunicationAiSentenceRequest({
      output: [{ id: 'water', label: '水' }],
      context: {
        scene: 'rehab_clinic',
        turns: [
          {
            direction: 'express',
            text: 'PRIVATE_HISTORY_SENTINEL：合成姓名柯样本，虚构样本路 900 号',
            candidateFeedback: [
              { sentence: 'PRIVATE_FEEDBACK_SENTINEL', feedback: 'up' }
            ]
          }
        ],
        recentSentences: ['PRIVATE_HISTORY_SENTINEL']
      }
    });
    await API.generateCommunicationSentences(request);
    const sent = post.mock.calls[0][1];
    expect(sent.pictogramLabels).toEqual(['水']);
    expect(sent.context.scene).toBe('rehab_clinic');
    expect(sent.context.recentSentences).toEqual([]);
    expect(sent.context.candidateFeedback).toEqual([]);
    expect(JSON.stringify(sent)).not.toContain('PRIVATE_');
    expect(JSON.stringify(sent)).not.toContain('柯样本');
    expect(JSON.stringify(sent)).not.toContain('样本路 900 号');
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalCollaboration === undefined)
      delete process.env.REACT_APP_CARE_COLLABORATION;
    else process.env.REACT_APP_CARE_COLLABORATION = originalCollaboration;
  });

  test('posts sentence requests with the CBoard bearer token', async () => {
    const post = jest
      .spyOn(API.axiosInstance, 'post')
      .mockResolvedValue({ data: { candidates: ['我要喝水。'] } });

    await expect(
      API.generateCommunicationSentences({ pictogramLabels: ['水'] })
    ).resolves.toEqual({ candidates: ['我要喝水。'] });
    expect(post).toHaveBeenCalledWith(
      '/gpt/communication/sentences',
      { pictogramLabels: ['水'] },
      {
        headers: {
          Authorization: expect.stringMatching(/^Bearer /)
        }
      }
    );
  });

  test('applies a bounded timeout when a sentence caller requests one', async () => {
    const post = jest
      .spyOn(API.axiosInstance, 'post')
      .mockResolvedValue({ data: { candidates: ['我要喝水。'] } });

    await API.generateCommunicationSentences(
      { pictogramLabels: ['我', '喝水'] },
      { timeout: 120000 }
    );

    expect(post).toHaveBeenCalledWith(
      '/gpt/communication/sentences',
      { pictogramLabels: ['我', '喝水'] },
      {
        headers: {
          Authorization: expect.stringMatching(/^Bearer /)
        },
        signal: expect.any(AbortSignal),
        timeout: 60000
      }
    );
  });

  test('posts bounded resegmentation requests through the existing route', async () => {
    const request = {
      text: '我要喝水',
      pictogramVocabulary: ['我', '要', '喝', '水']
    };
    const post = jest
      .spyOn(API.axiosInstance, 'post')
      .mockResolvedValue({ data: { tokens: ['我', '要', '喝', '水'] } });

    await expect(API.resegmentCommunicationText(request)).resolves.toEqual({
      tokens: ['我', '要', '喝', '水']
    });
    expect(post).toHaveBeenCalledWith('/gpt/communication/resegment', request, {
      headers: {
        Authorization: expect.stringMatching(/^Bearer /)
      }
    });
  });

  test('sends only bounded missing tokens and trusts only API-hosted images', async () => {
    const post = jest.spyOn(API.axiosInstance, 'post').mockResolvedValue({
      data: {
        results: [
          {
            token: '苹果',
            pictogram: {
              id: 'runtime-apple',
              imageUrl: '/pictograms/arasaac/123/image'
            }
          },
          {
            token: '药瓶',
            pictogram: {
              id: 'runtime-mulberry-medicine',
              imageUrl:
                '/pictograms/opensymbols/signed-candidate.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/image',
              source: {
                provider: 'opensymbols',
                name: 'OpenSymbols / mulberry',
                license: 'CC BY-SA 2.0 UK'
              }
            }
          },
          {
            token: '危险',
            pictogram: {
              id: 'runtime-evil',
              imageUrl: 'https://evil.example/image.png'
            }
          }
        ]
      }
    });

    const result = await API.searchCommunicationPictograms([
      '苹果',
      '苹果',
      '药瓶',
      '',
      ...Array.from({ length: 20 }, (_, index) => `词${index}`)
    ]);

    expect(post).toHaveBeenCalledWith('/pictograms/search', {
      tokens: expect.any(Array)
    });
    expect(post.mock.calls[0][1].tokens).toHaveLength(12);
    expect(result).toHaveLength(2);
    const apiBase = new URL(API_URL, window.location.href);
    expect(result[0].pictogram.image).toBe(
      new URL('pictograms/arasaac/123/image', apiBase).href
    );
    expect(result[1].pictogram.image).toBe(
      new URL(
        `pictograms/opensymbols/signed-candidate.${'a'.repeat(32)}/image`,
        apiBase
      ).href
    );
    expect(result[1].pictogram.source).toEqual(
      expect.objectContaining({
        provider: 'opensymbols',
        license: 'CC BY-SA 2.0 UK'
      })
    );
  });

  test('comparison keeps only requested tokens and does not claim success on an invalid image', async () => {
    const post = jest.spyOn(API.axiosInstance, 'post').mockResolvedValue({
      data: { completedTokens: ['水', '药瓶', '无关'], results: [
        { token: '药瓶', pictogram: { id: 'bad', imageUrl: 'https://evil.example/image.png' } },
        { token: '无关', pictogram: { id: 'extra', imageUrl: '/pictograms/arasaac/42/image' } }
      ] }
    });
    expect(await API.searchCommunicationPictograms(['水', '药瓶'], { compareLibraries: true }))
      .toEqual({ results: [], completedTokens: ['水'] });
    expect(post).toHaveBeenCalledWith('/pictograms/search', { tokens: ['水', '药瓶'], compareLibraries: true });
  });

  test('keeps confirmed and draft receiver history local', async () => {
    const confirmed = {
      id: 'receiver-1',
      sessionId: 'session-1',
      patientId: 'patient-1',
      workspaceId: 'workspace-1',
      direction: 'receive',
      recordStatus: 'confirmed',
      inputText: '我想喝水',
      labels: ['想', '水'],
      pictogramSequence: [
        {
          pictogramId: 'water',
          label: '水',
          source: 'local_dict',
          boardId: 'home',
          matchType: 'exact',
          confidence: 1,
          originalToken: '水'
        }
      ],
      createdAt: 10,
      updatedAt: 20,
      confirmedAt: 20
    };
    const post = jest.spyOn(API.axiosInstance, 'post').mockResolvedValue({
      data: {
        acceptedCount: 1,
        conflictCount: 1,
        conflictedRecordIds: ['receiver-1'],
        records: [
          {
            ...confirmed,
            serverVersion: 2,
            conflicted: true
          }
        ],
        deletedRecordIds: [],
        deletedRecords: [
          {
            id: 'receiver-deleted',
            deletedAt: 30,
            deletedBy: 'user-1',
            serverVersion: 2
          }
        ]
      }
    });

    await expect(
      API.syncConfirmedReceiverRecords([
        confirmed,
        { ...confirmed, id: 'draft-1', recordStatus: 'draft' }
      ])
    ).resolves.toEqual({
      acceptedCount: 0,
      conflictCount: 0,
      conflictedRecordIds: [],
      records: [],
      deletedRecordIds: [],
      deletedRecords: [],
      localOnly: true
    });
    expect(post).not.toHaveBeenCalled();
  });

  test('deletes receiver history locally without calling the legacy cloud route', async () => {
    const remove = jest.spyOn(API.axiosInstance, 'delete').mockResolvedValue({
      data: {
        deletedCount: 1,
        deletedRecordIds: ['receiver-1']
      }
    });

    await expect(
      API.deleteConfirmedReceiverRecords(['receiver-1'])
    ).resolves.toEqual({
      deletedCount: 1,
      deletedRecordIds: ['receiver-1'],
      deletedRecords: []
    });
    await API.deleteConfirmedReceiverRecords([], { deleteAll: true });
    expect(remove).not.toHaveBeenCalled();
  });

  test('syncs versioned saved phrases without device-private image data', async () => {
    const phrase = {
      id: 'phrase-water',
      sentence: '我要喝水',
      output: [
        {
          id: 'device_private_family-cup',
          label: '家庭杯子',
          image: 'wxfile://private/cup.png',
          source: 'user'
        },
        { id: 'water', label: '水' }
      ],
      usageCount: 1,
      createdAt: 10,
      lastUsedAt: 15,
      updatedAt: 20,
      serverVersion: 2
    };
    const post = jest.spyOn(API.axiosInstance, 'post').mockResolvedValue({
      data: {
        acceptedCount: 1,
        conflictCount: 0,
        conflictedPhraseIds: [],
        phrases: [{ ...phrase, serverVersion: 3 }],
        deletedPhraseIds: [],
        deletedPhrases: [
          {
            id: 'phrase-old',
            deletedAt: 30,
            deletedBy: 'user-1',
            serverVersion: 2
          }
        ]
      }
    });

    await expect(API.syncCommunicationSavedPhrases([phrase])).resolves.toEqual(
      expect.objectContaining({
        acceptedCount: 1,
        conflictCount: 0,
        deletedPhraseIds: ['phrase-old']
      })
    );
    expect(post).toHaveBeenCalledWith(
      '/communication/saved-phrases/sync',
      {
        phrases: [
          expect.objectContaining({
            id: 'phrase-water',
            baseVersion: 2,
            output: [
              { label: '家庭杯子' },
              expect.objectContaining({ id: 'water', label: '水' })
            ]
          })
        ]
      },
      {
        headers: {
          Authorization: expect.stringMatching(/^Bearer /)
        }
      }
    );
    expect(post.mock.calls[0][1].phrases[0]).not.toHaveProperty(
      'serverVersion'
    );
    expect(JSON.stringify(post.mock.calls[0][1])).not.toContain('wxfile:');
  });

  test('marks saved phrases as deleted through the bearer route', async () => {
    const remove = jest.spyOn(API.axiosInstance, 'delete').mockResolvedValue({
      data: {
        deletedCount: 1,
        deletedPhraseIds: ['phrase-water'],
        deletedPhrases: [
          {
            id: 'phrase-water',
            deletedAt: 30,
            deletedBy: 'user-1',
            serverVersion: 3
          }
        ]
      }
    });

    await expect(
      API.deleteCommunicationSavedPhrases(['phrase-water'])
    ).resolves.toEqual({
      deletedCount: 1,
      deletedPhraseIds: ['phrase-water'],
      deletedPhrases: [
        {
          id: 'phrase-water',
          deletedAt: 30,
          deletedBy: 'user-1',
          serverVersion: 3
        }
      ]
    });
    expect(remove).toHaveBeenCalledWith('/communication/saved-phrases', {
      data: { phraseIds: ['phrase-water'] },
      headers: {
        Authorization: expect.stringMatching(/^Bearer /)
      }
    });
  });
});
