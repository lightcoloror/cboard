function loadTts() {
  let tts;
  jest.isolateModules(() => {
    tts = require('../tts').default;
  });
  return tts;
}

describe('native speech voice discovery', () => {
  let original;

  beforeEach(() => {
    original = window.speechSynthesis;
    jest.useFakeTimers();
  });

  afterEach(() => {
    window.speechSynthesis = original;
    jest.useRealTimers();
  });

  test.each([undefined, null])(
    'returns no native voices for %p',
    async value => {
      window.speechSynthesis = value;
      await expect(loadTts().getPlatformVoicesAsync()).resolves.toEqual([]);
      expect(jest.getTimerCount()).toBe(0);
    }
  );

  test('does not wait for events when the native API has no listeners', async () => {
    window.speechSynthesis = { onvoiceschanged: null, getVoices: () => [] };
    await expect(loadTts().getPlatformVoicesAsync()).resolves.toEqual([]);
    expect(jest.getTimerCount()).toBe(0);
  });

  test('reads late voices and removes the listener from its original engine', async () => {
    const voices = [];
    const native = {
      onvoiceschanged: null,
      getVoices: () => voices,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    };
    window.speechSynthesis = native;
    const pending = loadTts().getPlatformVoicesAsync();
    const handler = native.addEventListener.mock.calls[0][1];
    const replacementVoices = [{ name: 'Local test', lang: 'zh-CN' }];
    window.speechSynthesis = {
      getVoices: () => ({ _list: replacementVoices })
    };
    handler();
    await expect(pending).resolves.toEqual(replacementVoices);
    expect(native.removeEventListener).toHaveBeenCalledWith(
      'voiceschanged',
      handler
    );
    expect(jest.getTimerCount()).toBe(0);
  });

  test('keeps existing cloud voice discovery when there is no native API', async () => {
    window.speechSynthesis = undefined;
    const tts = loadTts();
    const azure = { name: 'Stub Azure' };
    const eleven = { name: 'Stub ElevenLabs' };
    jest.spyOn(tts, 'fetchAzureVoices').mockResolvedValue([azure]);
    jest.spyOn(tts, 'fetchElevenLabsVoices').mockResolvedValue([eleven]);
    await expect(tts.getVoices()).resolves.toEqual([eleven, azure]);
    expect(jest.getTimerCount()).toBe(0);
  });
});
