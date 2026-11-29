import {
  MULBERRY_COMPOSED_LICENSE,
  buildComposedRuntimePictogram,
  buildDataUriFromBase64,
  createComposedPictogramClient
} from './composedPictogramClient';
import {
  buildRuntimeCommunicationCatalogItem,
  getRuntimePictogramStorageState
} from './runtimePictogram';

describe('composedPictogramClient & CBoard runtime adapter (Step 4)', () => {
  test('validates base64 data URIs strictly', () => {
    expect(buildDataUriFromBase64('image/gif', 'R0lGODlh')).toBe(
      'data:image/gif;base64,R0lGODlh'
    );
    expect(buildDataUriFromBase64('image/svg+xml', 'PHN2Zz4=')).toBe('');
    expect(buildDataUriFromBase64('image/png', 'bad!base64')).toBe('');
  });

  test('adapts Tier-1 Mulberry composed micro-GIF into licensed embedded RuntimePictogram DTO', () => {
    const dto = buildComposedRuntimePictogram({
      recordId: 'missing-umb',
      generationId: 'gen-t1',
      response: {
        status: 'ready',
        tier: 'tier1_composed',
        label: '打伞',
        mimeType: 'image/gif',
        imageBase64: 'R0lGODdhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=',
        license: MULBERRY_COMPOSED_LICENSE,
        recipe: {
          sourceParts: [{ partId: 'umbrella' }, { partId: 'rain' }]
        }
      }
    });

    expect(dto).toEqual(
      expect.objectContaining({
        label: '打伞',
        vocalization: '打伞',
        source: expect.objectContaining({
          provider: 'mulberry',
          originalId: 'composed_umbrella+rain',
          license: 'CC BY-SA 2.0'
        })
      })
    );
    expect(getRuntimePictogramStorageState(dto)).toBe('embedded');
    expect(buildRuntimeCommunicationCatalogItem(dto).boardId).toBe(
      'runtime-pictograms'
    );
  });

  test('adapts Tier-2 regenerated card as device-private AI pictogram and returns null on circuit_broken', () => {
    const tier2Dto = buildComposedRuntimePictogram({
      recordId: 'missing-strip',
      generationId: 'gen-t2',
      response: {
        status: 'ready_for_caregiver_confirm',
        tier: 'tier2_regenerated',
        label: '血糖试纸',
        mimeType: 'image/png',
        imageBase64: 'iVBORw0KGgo='
      }
    });

    expect(tier2Dto.source.provider).toBe('device-private');
    expect(getRuntimePictogramStorageState(tier2Dto)).toBe('embedded');
    expect(buildRuntimeCommunicationCatalogItem(tier2Dto).boardId).toBe(
      'device-private-pictograms'
    );

    const brokenDto = buildComposedRuntimePictogram({
      recordId: 'missing-neg',
      response: {
        status: 'circuit_broken',
        circuitBroken: true,
        blockedImageNotReturned: true,
        label: '不想吃药',
        imageBase64: null
      }
    });
    expect(brokenDto).toBeNull();
  });

  test('dispatches authenticated JSON requests and surfaces structured HTTP errors', async () => {
    const calls = [];
    const mockFetch = jest.fn(async (url, init) => {
      calls.push({ url, init });
      if (url.includes('/resolve')) {
        return {
          ok: true,
          status: 200,
          async json() {
            return { status: 'ready', tier: 'tier1_composed', label: '眼镜盒' };
          }
        };
      }
      if (url.endsWith('/confirm')) {
        return {
          ok: false,
          status: 422,
          async json() {
            return {
              error: {
                code: 'ICONICITY_GATE_REJECTED',
                message: 'Iconicity check failed'
              }
            };
          }
        };
      }
      return {
        ok: true,
        status: 200,
        async json() {
          return { items: [], deleted: true };
        }
      };
    });

    const client = createComposedPictogramClient({
      baseUrl: '/api/pictograms/v2',
      fetchImpl: mockFetch,
      getAuthToken: () => 'jwt-abc'
    });

    const resolved = await client.resolve({ label: '眼镜盒' });
    expect(resolved.tier).toBe('tier1_composed');
    expect(calls[0].url).toBe('/api/pictograms/v2/resolve');
    expect(calls[0].init.headers.Authorization).toBe('Bearer jwt-abc');

    await client.compose({ label: '打伞' });
    await client.listConfirmed();
    await client.deleteConfirmed('眼镜盒');
    await client.searchParts('眼镜盒', 6);
    expect(calls[3].url).toBe(
      '/api/pictograms/v2/confirmed/%E7%9C%BC%E9%95%9C%E7%9B%92'
    );
    expect(calls[3].init.method).toBe('DELETE');
    expect(calls[4].url).toContain(
      '/parts/search?q=%E7%9C%BC%E9%95%9C%E7%9B%92&limit=6'
    );

    await expect(client.confirm({ label: '不想吃药' })).rejects.toMatchObject({
      status: 422,
      code: 'ICONICITY_GATE_REJECTED'
    });
  });
});
