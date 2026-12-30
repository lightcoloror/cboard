import API from './api';

// Exercise Axios interceptors with a transport adapter that never opens a socket.
jest.unmock('axios');

jest.mock('../store', () => ({
  getStore: () => ({ getState: () => ({ app: { userData: {} } }) })
}));

let online, prior;
const link = { effectiveType: '4g' };
beforeEach(() => {
  online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  prior = Object.getOwnPropertyDescriptor(navigator, 'connection');
  Object.defineProperty(navigator, 'connection', { value: link, configurable: true });
  link.effectiveType = '4g';
});
afterEach(() => {
  jest.restoreAllMocks();
  if (prior) Object.defineProperty(navigator, 'connection', prior);
  else delete navigator.connection;
});

test('W21 offline refuses before Axios transport, then online permits the next request only', async () => {
  const adapter = jest.fn(async config => ({ config, status: 200, data: {} }));
  online.mockReturnValue(false);
  await expect(API.axiosInstance.get('/board/synthetic', { adapter }))
    .rejects.toMatchObject({ code: 'OFFLINE' });
  expect(adapter).not.toHaveBeenCalled();
  online.mockReturnValue(true);
  await API.axiosInstance.get('/board/synthetic', { adapter });
  expect(adapter).toHaveBeenCalledTimes(1);
});

test.each([['3g', 1], ['4g', 5], ['offline', 0]])(
  'W21 %s limits concurrent board media transfers to %i without changing the source',
  async (profile, expected) => {
    let peak = 0, active = 0;
    online.mockReturnValue(profile !== 'offline');
    link.effectiveType = profile;
    const board = { id: 'synthetic', tiles: Array.from({ length: 11 }, (_, id) => ({
      id: String(id), image: 'data:image/png;base64,c3ludGhldGlj'
    })) };
    const original = JSON.stringify(board);
    const upload = jest.spyOn(API, 'uploadTileImageMedia').mockImplementation(async () => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return { attempted: true, url: '/local/synthetic.png' };
    });
    jest.spyOn(API, 'uploadTileSoundMedia').mockResolvedValue({ attempted: false });
    const result = await API.uploadBoardLocalMedia(board);
    expect(JSON.stringify(board)).toBe(original);
    expect(peak).toBe(expected);
    expect(upload).toHaveBeenCalledTimes(expected ? 11 : 0);
    expect(result.hadFailure).toBe(!expected);
  }
);

test('W21 economy serializes the caption, images and sound files, including a mid-upload disconnect', async () => {
  link.effectiveType = '3g';
  const data = 'data:image/png;base64,c3ludGhldGlj';
  const board = { id: 'synthetic', caption: data, tiles: [
    { id: '1', image: data, sound: data }, { id: '2', image: data, sound: data }
  ] };
  let peak = 0, active = 0, calls = 0, breakAt = Infinity;
  const upload = async () => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    if (++calls === breakAt) online.mockReturnValue(false);
    active--;
    return { attempted: true, url: '/local/synthetic' };
  };
  for (const name of ['uploadBoardCaptionMedia', 'uploadTileImageMedia', 'uploadTileSoundMedia'])
    jest.spyOn(API, name).mockImplementation(upload);
  expect((await API.uploadBoardLocalMedia(board)).hadFailure).toBe(false);
  expect(calls).toBe(5);
  expect(peak).toBe(1);
  calls = 0;
  breakAt = 2;
  expect((await API.uploadBoardLocalMedia(board)).hadFailure).toBe(true);
  expect(calls).toBe(2);
  expect(board.caption).toBe(data);
});
