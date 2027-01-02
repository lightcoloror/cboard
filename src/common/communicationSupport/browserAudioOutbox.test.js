import { Blob as NodeBlob } from 'buffer';
import { webcrypto } from 'crypto';
import { runInThisContext } from 'vm';
import { indexedDB } from 'fake-indexeddb';
import {
  createOmniAudioRecognizer,
  installBrowserAudioOutbox
} from './browserAudioOutbox';
import { createOutboxHttpRequest } from './audioOutbox';

const row = {
  accountScope: 'fixture-account',
  audioId: 'fixture-audio',
  draftId: 'fixture-turn',
  draftGeneration: 2,
  blob: new Blob(['synthetic'], { type: 'audio/wav' })
};
const base = '/gpt/communication';

test('guest sends neither a capability probe nor a recording to Omni', async () => {
  const request = jest.fn();
  const recognize = createOmniAudioRecognizer({ request, base });
  await expect(recognize({ ...row, accountScope: 'guest' }, new AbortController().signal)).resolves.toBeNull();
  expect(request).not.toHaveBeenCalled();
});

test('logged-in capable API returns the original transcript and independent semantic concepts', async () => {
  const request = jest.fn()
    .mockResolvedValueOnce({ omniAudioConfigured: true })
    .mockResolvedValueOnce({ transcript: ' 想喝水 ', concepts: [' 补水 ', '', 1] });
  const recognize = createOmniAudioRecognizer({ request, base });
  const signal = new AbortController().signal;
  await expect(recognize(row, signal)).resolves.toEqual({ text: '想喝水', concepts: ['补水'] });
  expect(request).toHaveBeenNthCalledWith(1, base + '/health', { signal }, row.accountScope);
  const [, options, scope] = request.mock.calls[1];
  expect(scope).toBe(row.accountScope);
  expect(options.headers).toMatchObject({
    'Idempotency-Key': row.audioId, 'X-Turn-Id': row.draftId, 'X-Turn-Generation': '2'
  });
  expect(options.body.get('audio').size).toBe(row.blob.size);
});

test.each([{}, { omniAudioConfigured: false }])('an older or disabled health response does not upload audio', async health => {
  const request = jest.fn().mockResolvedValue(health);
  await expect(createOmniAudioRecognizer({ request, base })(row, new AbortController().signal)).resolves.toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

test('an Omni timeout aborts fetch and returns control to the ASR queue', async () => {
  const fetch = jest.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ omniAudioConfigured: true }) })
    .mockImplementationOnce((url, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('timeout')));
    }));
  const request = createOutboxHttpRequest({
    getIdentity: () => ({ scope: row.accountScope, token: 'synthetic' }),
    fetch,
    timeoutMs: 10
  });
  const recognize = createOmniAudioRecognizer({ request, base });
  await expect(recognize(row, new AbortController().signal)).resolves.toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[1][1].signal.aborted).toBe(true);
});

test('installBrowserAudioOutbox routes guest direct recognition with ?lang=yue for yue-HK/zh-HK and ?lang=auto otherwise', async () => {
  const fetchCalls = [];
  let configured;
  const FakeRecognition = {
    __isSenseVoice: true,
    resolveEndpoint: (loc, lang) => {
      const l = String(lang || '').toLowerCase();
      return `/api/sensevoice?lang=${l === 'yue-hk' || l === 'zh-hk' || l === 'yue' ? 'yue' : 'auto'}`;
    },
    configureOutbox: deps => {
      configured = deps;
    }
  };
  const prevCrypto = global.crypto;
  const originalClone = global.structuredClone;
  global.structuredClone = runInThisContext('structuredClone');
  if (!global.crypto || !global.crypto.subtle) {
    Object.defineProperty(global, 'crypto', {
      value: webcrypto,
      configurable: true
    });
  }
  const fakeWindow = {
    SpeechRecognition: FakeRecognition,
    location: { port: '' },
    indexedDB,
    crypto: { randomUUID: () => `uuid-${fetchCalls.length + 1}` },
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    fetch: jest.fn(async url => {
      fetchCalls.push(url);
      return { ok: true, json: async () => ({ text: '饮水' }) };
    })
  };
  const fakeDocument = {
    hidden: false,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn()
  };
  const store = {
    getState: () => ({ app: { userData: {} } }),
    subscribe: jest.fn()
  };
  const persistor = {
    getState: () => ({ bootstrapped: true }),
    subscribe: jest.fn()
  };

  try {
    installBrowserAudioOutbox({
      window: fakeWindow,
      document: fakeDocument,
      store,
      persistor,
      apiUrl: 'https://example.test'
    });

    await configured.outbox.enqueue(
      new NodeBlob(['wav-1'], { type: 'audio/wav' }),
      {
        audioId: '01-yue',
        accountScope: 'guest',
        draftId: 'd1',
        draftGeneration: 1,
        directRecognition: true,
        recognitionLanguage: 'yue-HK'
      }
    );
    await configured.outbox.enqueue(
      new NodeBlob(['wav-2'], { type: 'audio/wav' }),
      {
        audioId: '02-zhhk',
        accountScope: 'guest',
        draftId: 'd2',
        draftGeneration: 1,
        directRecognition: true,
        recognitionLanguage: 'zh-HK'
      }
    );
    await configured.outbox.enqueue(
      new NodeBlob(['wav-3'], { type: 'audio/wav' }),
      {
        audioId: '03-auto',
        accountScope: 'guest',
        draftId: 'd3',
        draftGeneration: 1,
        directRecognition: true,
        recognitionLanguage: 'auto'
      }
    );
    await configured.outbox.wake();

    expect(fetchCalls).toEqual([
      '/api/sensevoice?lang=yue',
      '/api/sensevoice?lang=yue',
      '/api/sensevoice?lang=auto'
    ]);
  } finally {
    global.structuredClone = originalClone;
    if (prevCrypto !== global.crypto) {
      Object.defineProperty(global, 'crypto', {
        value: prevCrypto,
        configurable: true
      });
    }
  }
});
