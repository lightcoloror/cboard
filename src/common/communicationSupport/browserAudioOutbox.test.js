import { createOmniAudioRecognizer } from './browserAudioOutbox';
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
