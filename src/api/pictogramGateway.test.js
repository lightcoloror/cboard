import API, { resolveTrustedApiMediaUrl } from './api';
import { assessPictogramCandidate, isPictogramSemanticMatchAllowed } from '../common/communicationSupport/pictogramSemantics';
jest.mock('../store');
jest.mock('../constants', () => ({
  ...jest.requireActual('../constants'),
  API_URL: '/api/'
}));

test('revalidates known previous gateway results without trusting their old meaning or adoption flags', async () => {
  const source = { provider: 'arasaac', originalId: '4570' };
  const previous = {
    schemaVersion: 1, mappingVersion: '2026-10-18.1', queryText: '帮忙', lookupText: 'help',
    sourceLabels: ['help'], relation: 'reviewed', requiresReview: false
  };
  const candidate = { id: 'help', imageUrl: '/pictograms/arasaac/4570/image', source, semantics: previous };
  const post = jest.spyOn(API.axiosInstance, 'post').mockResolvedValue({ data: { results: [
    { token: '帮忙', pictogram: candidate },
    { token: '帮忙', pictogram: { ...candidate, id: 'wrong-image', imageUrl: '/pictograms/arasaac/25620/image' } },
    { token: '帮忙', pictogram: { ...candidate, id: 'benefits', semantics: { ...previous, sourceLabels: ['help', 'grants'] } } },
    { token: '帮忙', pictogram: { ...candidate, id: 'future', semantics: { ...previous, mappingVersion: 'future' } } }
  ] } });
  try {
    const items = (await API.searchCommunicationPictograms(['帮忙'])).map(item => item.pictogram);
    expect(items.map(item => item.id)).toEqual(['help', 'benefits', 'future']);
    expect(assessPictogramCandidate('帮忙', items[0]).eligible).toBe(true);
    expect(isPictogramSemanticMatchAllowed('帮忙', items[0].semantics)).toBe(false);
    expect(assessPictogramCandidate('帮忙', items[1]).reason).toBe('conflicting-meaning');
    expect(assessPictogramCandidate('帮忙', items[2]).reason).toBe('stale-evidence');
  } finally {
    post.mockRestore();
  }
});

test('requires a currently reviewed source ID when the previous gateway omits labels', async () => {
  const previous = { schemaVersion: 1, mappingVersion: '2026-10-18.1', queryText: '出门', lookupText: '出门' };
  const item = id => ({ token: '出门', pictogram: { id, imageUrl: `/pictograms/arasaac/${id}/image`,
    source: { provider: 'arasaac', originalId: id }, semantics: previous } });
  const post = jest.spyOn(API.axiosInstance, 'post').mockResolvedValue({ data: { results: [item('2806'), item('999')] } });
  try {
    const [{ pictogram }, ...rest] = await API.searchCommunicationPictograms(['出门']);
    expect(rest).toEqual([]);
    expect(pictogram.id).toBe('2806');
    expect(assessPictogramCandidate('出门', pictogram).eligible).toBe(true);
    expect(pictogram.semantics.requiresReview).toBe(true);
  } finally {
    post.mockRestore();
  }
});

test.each([
  '/pictograms/arasaac/35949/image',
  '/pictograms/curated/walking-aid-01/image',
  '/pictograms/opensymbols/c3ludGhldGlj.0123456789abcdef0123456789abcdef/image',
  '/pictograms/globalsymbols/c3ludGhldGlj.0123456789abcdef0123456789abcdef/image'
])(
  'search and confirmation preserve the deployed API mount: %s',
  async path => {
    expect(resolveTrustedApiMediaUrl(window.location.origin + path)).toBe(
      window.location.origin + '/api' + path
    );
    expect(
      resolveTrustedApiMediaUrl(window.location.origin + '/api' + path)
    ).toBe(window.location.origin + '/api' + path);
    expect(resolveTrustedApiMediaUrl('https://foreign.invalid' + path)).toBe(
      ''
    );
    const post = jest.spyOn(API.axiosInstance, 'post').mockResolvedValue({
      data: {
        results: [{ token: '可以', pictogram: { id: 'test', imageUrl: path } }]
      }
    });
    const blob = new Blob(['png'], { type: 'image/png' });
    const get = jest
      .spyOn(API.axiosInstance, 'get')
      .mockResolvedValue({ data: blob });
    const [candidate] = await API.searchCommunicationPictograms(['可以']);
    expect(candidate.pictogram.image).toBe(
      window.location.origin + '/api' + path
    );
    await expect(
      API.downloadCommunicationPictogram(candidate.pictogram)
    ).resolves.toBe(blob);
    expect(get.mock.calls[0][0]).toBe(window.location.origin + '/api' + path);
    await expect(
      API.downloadCommunicationPictogram({
        image: window.location.origin + path
      })
    ).resolves.toBe(blob);
    expect(get.mock.calls[1][0]).toBe(window.location.origin + '/api' + path);
    await expect(
      API.downloadCommunicationPictogram({
        image: 'https://foreign.invalid' + path
      })
    ).rejects.toThrow('Invalid public');
    post.mockRestore();
    get.mockRestore();
  }
);

test.each([
  '/pictograms/globalsymbols/unsigned/image',
  '/pictograms/globalsymbols/c3ludGhldGlj.1234/image',
  '/pictograms/curated/UPPERCASE/image',
  '/pictograms/curated/../secret/image',
  '/pictograms/unknown/c3ludGhldGlj.0123456789abcdef0123456789abcdef/image',
  '/communication/private-library/image',
  'https://globalsymbols.com/uploads/image.png'
])('rejects unsupported download paths before requesting: %s', async image => {
  const get = jest.spyOn(API.axiosInstance, 'get');
  try {
    await expect(API.downloadCommunicationPictogram({ image })).rejects.toThrow(
      'Invalid public'
    );
    expect(get).not.toHaveBeenCalled();
  } finally {
    get.mockRestore();
  }
});

test('R-012 filters missing-image and private-library paths at search time while accepting trusted curated media', async () => {
  expect(resolveTrustedApiMediaUrl('')).toBe('');
  expect(resolveTrustedApiMediaUrl('   ')).toBe('');
  const post = jest.spyOn(API.axiosInstance, 'post').mockResolvedValue({
    data: {
      results: [
        { token: '助行架', pictogram: { id: 'no-img', imageUrl: '' } },
        {
          token: '助行架',
          pictogram: {
            id: 'private-leak',
            imageUrl: '/communication/private-library/image'
          }
        },
        {
          token: '助行架',
          pictogram: {
            id: 'curated-ok',
            imageUrl: '/pictograms/curated/walking-aid-01/image'
          }
        }
      ],
      completedTokens: ['助行架']
    }
  });
  try {
    const response = await API.searchCommunicationPictograms(['助行架'], {
      compareLibraries: true
    });
    expect(response.results.map(item => item.pictogram.id)).toEqual([
      'curated-ok'
    ]);
    expect(response.completedTokens).toEqual([]);
  } finally {
    post.mockRestore();
  }
});
