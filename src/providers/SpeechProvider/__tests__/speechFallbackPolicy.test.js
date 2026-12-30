import {
  LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS,
  LOCAL_SPEECH_START_WATCHDOG_MS,
  CLOUD_TTS_TIMEOUT_MS,
  CLOUD_TTS_MAX_TEXT_LENGTH,
  CLOUD_TTS_CACHE_MAX_ENTRIES,
  CLOUD_TTS_COOLDOWN_MINUTE_MS,
  CLOUD_TTS_COOLDOWN_QUOTA_MS,
  CLOUD_TTS_COOLDOWN_TRANSIENT_MS,
  CLOUD_TTS_FALLBACK_STORAGE_KEY,
  SPEECH_FAILURE_CODES,
  hasChineseContent,
  getUsableLocalVoices,
  resolveCloudTtsFallbackEnabled,
  persistCloudTtsFallbackEnabled,
  buildSpeechFailureDetail,
  classifyNativeSpeechError,
  isAutoplayBlockedError,
  evaluateCloudFallbackEligibility,
  classifyCloudSpeechError,
  normalizeCloudSpeechPayload,
  createCloudSpeechCache,
  createCloudSpeechCircuitBreaker,
  createSpeechStatusChannel
} from '../speechFallbackPolicy';

const JARGON_PATTERN = /[①②③④]|no_voice_pack|autoplay_blocked|offline_no_cloud|cloud_busy|tts|api|http|429|5\d\d|token|bearer|notallowederror|speechsynthesis|timeout|blob|abort/i;

describe('speechFallbackPolicy', () => {
  test('exports expected fast-check, watchdog, timeout and cache guard constants', () => {
    expect(LOCAL_VOICE_FAST_CHECK_TIMEOUT_MS).toBe(1500);
    expect(LOCAL_SPEECH_START_WATCHDOG_MS).toBe(2500);
    expect(CLOUD_TTS_TIMEOUT_MS).toBe(6000);
    expect(CLOUD_TTS_MAX_TEXT_LENGTH).toBe(300);
    expect(CLOUD_TTS_CACHE_MAX_ENTRIES).toBe(24);
  });

  test('detects usable local voices and rejects English-only voices for Chinese text', () => {
    const enVoice = { voiceURI: 'en', lang: 'en-US', localService: true };
    const zhVoice = { voiceURI: 'zh', lang: 'zh-CN', localService: true };
    const remoteZh = { voiceURI: 'rzh', lang: 'zh-CN', localService: false };

    expect(hasChineseContent('我想喝水', 'en-US')).toBe(true);
    expect(hasChineseContent('hello', 'zh-CN')).toBe(true);
    expect(hasChineseContent('hello', 'en-US')).toBe(false);

    expect(getUsableLocalVoices([], { lang: 'zh-CN', text: '测试' })).toEqual([]);
    expect(getUsableLocalVoices([enVoice, remoteZh], { lang: 'zh-CN', text: '测试' })).toEqual([]);
    expect(getUsableLocalVoices([enVoice, zhVoice], { lang: 'en-US', text: '测试' })).toEqual([zhVoice]);
    expect(getUsableLocalVoices([enVoice, remoteZh], { lang: 'fr-FR', text: 'bonjour' })).toEqual([enVoice]);
  });

  test('builds plain-Chinese zero-jargon messages for all 4 failure categories', () => {
    const guestNoVoice = buildSpeechFailureDetail(
      SPEECH_FAILURE_CODES.NO_VOICE_PACK,
      { isAuthenticated: false, cloudTtsFallbackEnabled: false }
    );
    const authedNoVoice = buildSpeechFailureDetail(
      SPEECH_FAILURE_CODES.NO_VOICE_PACK,
      { isAuthenticated: true, cloudTtsFallbackEnabled: false }
    );
    const autoplay = buildSpeechFailureDetail(
      SPEECH_FAILURE_CODES.AUTOPLAY_BLOCKED
    );
    const offline = buildSpeechFailureDetail(
      SPEECH_FAILURE_CODES.OFFLINE_NO_CLOUD
    );
    const busy = buildSpeechFailureDetail(SPEECH_FAILURE_CODES.CLOUD_BUSY, {
      retryAfterMs: 30000
    });

    expect(guestNoVoice).toMatchObject({
      code: 'no_voice_pack',
      suggestLargeText: true,
      suggestEnableCloud: false,
      suggestLogin: true
    });
    expect(authedNoVoice).toMatchObject({
      code: 'no_voice_pack',
      suggestLargeText: true,
      suggestEnableCloud: true,
      suggestLogin: false
    });
    const expiredAuthNoVoice = buildSpeechFailureDetail(
      SPEECH_FAILURE_CODES.NO_VOICE_PACK,
      {
        isAuthenticated: true,
        cloudTtsFallbackEnabled: true,
        reason: 'auth'
      }
    );
    expect(expiredAuthNoVoice).toMatchObject({
      code: 'no_voice_pack',
      suggestLargeText: true,
      suggestEnableCloud: false,
      suggestLogin: true
    });
    expect(autoplay).toMatchObject({
      code: 'autoplay_blocked',
      canRetry: true,
      suggestLargeText: false
    });
    expect(offline).toMatchObject({
      code: 'offline_no_cloud',
      suggestLargeText: true
    });
    expect(busy).toMatchObject({
      code: 'cloud_busy',
      suggestLargeText: true,
      retryAfterMs: 30000
    });

    [guestNoVoice, authedNoVoice, autoplay, offline, busy].forEach(detail => {
      expect(detail.message).toBeTruthy();
      expect(detail.hint).toBeTruthy();
      expect(JARGON_PATTERN.test(detail.message)).toBe(false);
      expect(JARGON_PATTERN.test(detail.hint)).toBe(false);
    });
  });

  test('enforces all 5 cloud fallback eligibility gates strictly', () => {
    expect(
      evaluateCloudFallbackEligibility({
        authToken: null,
        cloudTtsFallbackEnabled: true,
        isOnline: true,
        isConnected: true
      })
    ).toMatchObject({
      allowed: false,
      gate: 'auth',
      code: SPEECH_FAILURE_CODES.NO_VOICE_PACK
    });

    expect(
      evaluateCloudFallbackEligibility({
        authToken: 'synthetic-jwt-token',
        cloudTtsFallbackEnabled: false,
        isOnline: true,
        isConnected: true
      })
    ).toMatchObject({
      allowed: false,
      gate: 'consent',
      code: SPEECH_FAILURE_CODES.NO_VOICE_PACK
    });

    expect(
      evaluateCloudFallbackEligibility({
        authToken: 'synthetic-jwt-token',
        cloudTtsFallbackEnabled: true,
        isOnline: false,
        isConnected: true
      })
    ).toMatchObject({
      allowed: false,
      gate: 'offline',
      code: SPEECH_FAILURE_CODES.OFFLINE_NO_CLOUD
    });

    expect(
      evaluateCloudFallbackEligibility({
        authToken: 'synthetic-jwt-token',
        cloudTtsFallbackEnabled: true,
        isOnline: true,
        isConnected: true,
        speechConfigured: false
      })
    ).toMatchObject({
      allowed: false,
      gate: 'unconfigured',
      code: SPEECH_FAILURE_CODES.CLOUD_BUSY
    });

    expect(
      evaluateCloudFallbackEligibility({
        authToken: 'synthetic-jwt-token',
        cloudTtsFallbackEnabled: true,
        isOnline: true,
        isConnected: true,
        speechConfigured: true,
        cooldownUntil: 15000,
        now: 10000
      })
    ).toMatchObject({
      allowed: false,
      gate: 'cooldown',
      code: SPEECH_FAILURE_CODES.CLOUD_BUSY,
      retryAfterMs: 5000
    });

    expect(
      evaluateCloudFallbackEligibility({
        authToken: 'synthetic-jwt-token',
        cloudTtsFallbackEnabled: true,
        isOnline: true,
        isConnected: true,
        speechConfigured: true,
        cooldownUntil: 0,
        now: 10000
      })
    ).toMatchObject({ allowed: true, gate: 'passed' });
  });

  test('classifies native speech errors and protects R-004 cancellation', () => {
    expect(classifyNativeSpeechError({ error: 'canceled' })).toEqual({
      action: 'stopped',
      reason: 'stopped'
    });
    expect(classifyNativeSpeechError({ error: 'interrupted' })).toEqual({
      action: 'stopped',
      reason: 'stopped'
    });
    expect(classifyNativeSpeechError({ error: 'not-allowed' })).toEqual({
      action: 'fail_immediately',
      code: SPEECH_FAILURE_CODES.AUTOPLAY_BLOCKED,
      reason: 'autoplay_blocked'
    });
    expect(classifyNativeSpeechError({ error: 'voice-unavailable' })).toEqual({
      action: 'fallback',
      reason: 'voice-unavailable'
    });
    expect(
      isAutoplayBlockedError(
        Object.assign(new Error('blocked'), { name: 'NotAllowedError' })
      )
    ).toBe(true);
  });

  test('classifies cloud speech errors accurately across abort, 401/403, 429, 5xx, timeout and offline', () => {
    expect(
      classifyCloudSpeechError(
        Object.assign(new Error('aborted'), { name: 'AbortError' })
      )
    ).toMatchObject({ action: 'stopped', tripCooldown: false });

    expect(
      classifyCloudSpeechError({ response: { status: 401 } })
    ).toMatchObject({
      action: 'fail',
      code: SPEECH_FAILURE_CODES.NO_VOICE_PACK,
      tripCooldown: false
    });

    expect(
      classifyCloudSpeechError({
        response: {
          status: 429,
          headers: { 'retry-after': '45', 'x-ratelimit-scope': 'minute' }
        }
      })
    ).toMatchObject({
      action: 'fail',
      code: SPEECH_FAILURE_CODES.CLOUD_BUSY,
      tripCooldown: true,
      immediateCooldownMs: 45000
    });

    expect(
      classifyCloudSpeechError({
        response: {
          status: 429,
          headers: { 'x-ratelimit-scope': 'global-day' }
        }
      })
    ).toMatchObject({
      action: 'fail',
      code: SPEECH_FAILURE_CODES.CLOUD_BUSY,
      immediateCooldownMs: CLOUD_TTS_COOLDOWN_QUOTA_MS
    });

    expect(
      classifyCloudSpeechError({
        code: 'AI_REQUEST_TIMEOUT',
        isTimeout: true
      })
    ).toMatchObject({
      action: 'fail',
      code: SPEECH_FAILURE_CODES.CLOUD_BUSY,
      reason: 'timeout',
      tripCooldown: true,
      transient: true
    });

    expect(
      classifyCloudSpeechError({ code: 'ERR_NETWORK' }, { isOnline: false })
    ).toMatchObject({
      action: 'fail',
      code: SPEECH_FAILURE_CODES.OFFLINE_NO_CLOUD,
      tripCooldown: false
    });
  });

  test('normalizes payload and enforces 24-entry LRU memory cache and circuit breaker', () => {
    expect(normalizeCloudSpeechPayload({ text: '   ' })).toBeNull();
    const longText = '水'.repeat(350);
    expect(
      normalizeCloudSpeechPayload({
        text: ` ${longText} `,
        rate: 5,
        voice: ' zh_female_vv '
      })
    ).toEqual({
      text: '水'.repeat(300),
      rate: 2,
      voice: 'zh_female_vv'
    });

    const cache = createCloudSpeechCache({ maxEntries: 24, maxBytes: 1024 });
    for (let i = 0; i < 26; i++) {
      const key = cache.buildKey({ text: `短句${i}`, rate: 1 });
      cache.set(key, new Blob(['abcd'], { type: 'audio/mpeg' }));
    }
    expect(cache.size()).toBe(24);
    expect(cache.has(cache.buildKey({ text: '短句0', rate: 1 }))).toBe(false);
    expect(cache.has(cache.buildKey({ text: '短句1', rate: 1 }))).toBe(false);
    expect(cache.has(cache.buildKey({ text: '短句25', rate: 1 }))).toBe(true);

    // Promote oldest surviving entry ('短句2') then insert one more: '短句3' should be evicted instead
    expect(cache.get(cache.buildKey({ text: '短句2', rate: 1 }))).toBeTruthy();
    cache.set(
      cache.buildKey({ text: '短句26', rate: 1 }),
      new Blob(['abcd'], { type: 'audio/mpeg' })
    );
    expect(cache.has(cache.buildKey({ text: '短句2', rate: 1 }))).toBe(true);
    expect(cache.has(cache.buildKey({ text: '短句3', rate: 1 }))).toBe(false);

    cache.clear();
    expect(cache.size()).toBe(0);
    expect(cache.bytes()).toBe(0);

    let clock = 1000;
    const breaker = createCloudSpeechCircuitBreaker({ now: () => clock });
    breaker.recordFailure({ transient: true, immediateCooldownMs: 0 });
    expect(breaker.getState().isCoolingDown).toBe(false);
    breaker.recordFailure({ transient: true, immediateCooldownMs: 0 });
    expect(breaker.getState()).toMatchObject({
      isCoolingDown: true,
      retryAfterMs: CLOUD_TTS_COOLDOWN_TRANSIENT_MS
    });
    clock += CLOUD_TTS_COOLDOWN_TRANSIENT_MS + 1;
    expect(breaker.getState().isCoolingDown).toBe(false);

    breaker.recordFailure({
      transient: false,
      immediateCooldownMs: CLOUD_TTS_COOLDOWN_MINUTE_MS
    });
    expect(breaker.getState().isCoolingDown).toBe(true);
    breaker.recordSuccess();
    expect(breaker.getState()).toMatchObject({
      isCoolingDown: false,
      consecutiveTransientFailures: 0,
      speechConfigured: true
    });
  });

  test('resolves and persists explicit opt-in consent defaulting to false', () => {
    const storeMap = new Map();
    const memoryStorage = {
      getItem: key => (storeMap.has(key) ? storeMap.get(key) : null),
      setItem: (key, val) => storeMap.set(key, String(val))
    };

    const accountA = { storage: memoryStorage, accountId: 'a' };
    const accountB = { storage: memoryStorage, accountId: 'b' };

    memoryStorage.setItem(CLOUD_TTS_FALLBACK_STORAGE_KEY, 'true');
    memoryStorage.setItem('cboard_communication_preferences', '{"cloudTtsFallbackEnabled":true}');
    expect(resolveCloudTtsFallbackEnabled({ ...accountA, override: true })).toBe(false);
    expect(persistCloudTtsFallbackEnabled(true, { storage: memoryStorage })).toBe(false);
    expect(persistCloudTtsFallbackEnabled(true, accountA)).toBe(true);
    expect(resolveCloudTtsFallbackEnabled(accountA)).toBe(true);
    expect(resolveCloudTtsFallbackEnabled(accountB)).toBe(false);
    expect(persistCloudTtsFallbackEnabled(false, accountA)).toBe(false);
    expect(resolveCloudTtsFallbackEnabled(accountA)).toBe(false);
  });

  test('speech status channel isolates subscriber errors and tracks status transitions', () => {
    const channel = createSpeechStatusChannel();
    const seen = [];
    const unsubscribe = channel.subscribe(status => seen.push(status));
    channel.subscribe(() => {
      throw new Error('subscriber crash');
    });

    const detail = buildSpeechFailureDetail(
      SPEECH_FAILURE_CODES.OFFLINE_NO_CLOUD
    );
    channel.reportFailure(detail);
    channel.reportSuccess({ source: 'cloud', cached: true, now: 999 });
    unsubscribe();
    channel.clear();

    expect(seen).toHaveLength(2);
    expect(seen[0]).toMatchObject({ status: 'failed', detail });
    expect(seen[1]).toMatchObject({
      status: 'succeeded',
      source: 'cloud',
      cached: true,
      timestamp: 999
    });
    expect(channel.getLastStatus()).toMatchObject({ status: 'idle' });
  });
});
