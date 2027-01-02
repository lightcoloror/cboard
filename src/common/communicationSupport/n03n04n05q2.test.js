import fs from 'fs';
import path from 'path';
import {
  analyzeSemanticDiff,
  shouldApplySuggestionPacket
} from './semanticDiffGuard';
import {
  canUseTileAudioForSentence,
  createExpressionPlaybackFrames,
  getTileSoundBindingText,
  isTileSoundValid
} from './expressionPlayback';
import {
  CANTONESE_VOICE_MISSING_MESSAGE,
  getUsableLocalVoices,
  isCantoneseLanguage,
  isCantoneseLocalVoice
} from '../../providers/SpeechProvider/speechFallbackPolicy';
import {
  loadReceiverPreferences,
  RECEIVER_PREFERENCES_STORAGE_KEY,
  saveReceiverPreferences
} from './receiverPreferences';

jest.mock('../../constants', () => ({
  AZURE_SPEECH_SERVICE_REGION: 'synthetic-region',
  AZURE_SPEECH_SUBSCR_KEY: '',
  IS_BROWSING_FROM_APPLE: false,
  IS_BROWSING_FROM_APPLE_TOUCH: false,
  IS_BROWSING_FROM_SAFARI: false
}));
jest.mock('../../store', () => ({ getStore: jest.fn(() => ({ getState: () => ({}) })) }));
jest.mock('../../api', () => ({
  getAzureVoices: jest.fn(async () => []),
  getCommunicationAiHealth: jest.fn(),
  synthesizeCommunicationSpeech: jest.fn()
}));
jest.mock('../../cordova-util', () => ({ isAndroid: () => false }));
jest.mock('../../providers/SpeechProvider/engine/elevenlabs', () => ({
  validateApiKeyFormat: () => false,
  ElevenLabsEngine: jest.fn()
}));
jest.mock('microsoft-cognitiveservices-speech-sdk', () => ({
  SpeechConfig: { fromSubscription: jest.fn(() => ({})) },
  SpeechSynthesizer: jest.fn(),
  ResultReason: { SynthesizingAudioCompleted: 1, Canceled: 2 }
}));

describe('N03 / N04 / N05 pure helpers and guards', () => {
  beforeEach(() => {
    window.localStorage.removeItem(RECEIVER_PREFERENCES_STORAGE_KEY);
  });

  test('N03: epoch check drops stale or frozen suggestion packets', () => {
    expect(
      shouldApplySuggestionPacket({ frozen: false, requestEpoch: 2, currentEpoch: 2 })
    ).toBe(true);
    expect(
      shouldApplySuggestionPacket({ frozen: true, requestEpoch: 2, currentEpoch: 2 })
    ).toBe(false);
    expect(
      shouldApplySuggestionPacket({ frozen: false, requestEpoch: 2, currentEpoch: 3 })
    ).toBe(false);
  });

  test('N03: detects all 5 critical semantic diff categories and avoids benign false positives', () => {
    const negation = analyzeSemanticDiff('我要吃药', '我不要吃药');
    expect(negation.hasMeaningChange).toBe(true);
    expect(negation.changedCategories).toContain('negation');
    expect(negation.diffSegments.some(s => s.type === 'added')).toBe(true);

    const medication = analyzeSemanticDiff('我要吃布洛芬', '我要吃阿司匹林');
    expect(medication.hasMeaningChange).toBe(true);
    expect(medication.changedCategories).toContain('medication');

    const dosage = analyzeSemanticDiff('吃1片药', '吃2片药');
    expect(dosage.hasMeaningChange).toBe(true);
    expect(dosage.changedCategories).toContain('dosage');

    const time = analyzeSemanticDiff('今天去医院', '明天去医院');
    expect(time.hasMeaningChange).toBe(true);
    expect(time.changedCategories).toContain('time');

    const personRole = analyzeSemanticDiff('我给你拿水', '你给我拿水');
    expect(personRole.hasMeaningChange).toBe(true);
    expect(personRole.changedCategories).toContain('personRole');

    const benign = analyzeSemanticDiff('我想喝水', '我想喝水。');
    expect(benign.hasMeaningChange).toBe(false);
    expect(benign.changedCategories).toEqual([]);
  });

  test('N04: invalidates tile audio when bound text diverges or soundInvalidated is set', () => {
    const validTile = {
      label: '喝水',
      sound: 'data:audio/mp3;base64,AAA=',
      soundBoundText: '喝水',
      soundInvalidated: false
    };
    const renamedTile = {
      ...validTile,
      label: '不喝水'
    };
    const flaggedTile = {
      ...validTile,
      soundInvalidated: true
    };
    const legacyTile = {
      label: '喝水',
      sound: 'data:audio/mp3;base64,BBB='
    };

    expect(getTileSoundBindingText({ label: '喝水', vocalization: '我要喝水' })).toBe('我要喝水');
    expect(isTileSoundValid(validTile)).toBe(true);
    expect(isTileSoundValid(legacyTile)).toBe(true);
    expect(isTileSoundValid(renamedTile)).toBe(false);
    expect(isTileSoundValid(flaggedTile)).toBe(false);

    const frames = createExpressionPlaybackFrames([renamedTile]);
    expect(frames).toEqual([{ type: 'speech', text: '不喝水' }]);
    expect(canUseTileAudioForSentence([renamedTile], '不喝水')).toBe(false);
  });

  test('N04: refuses to spoof Cantonese with Mandarin TTS voice', async () => {
    const mandarinVoice = {
      voiceURI: 'zh-cn-huihui',
      name: 'Microsoft Huihui',
      lang: 'zh-CN',
      localService: true
    };
    const cantoneseVoice = {
      voiceURI: 'yue-hk-sinji',
      name: 'Sin-ji',
      lang: 'yue-HK',
      localService: true
    };

    expect(isCantoneseLanguage('yue-HK')).toBe(true);
    expect(isCantoneseLanguage('zh-HK')).toBe(true);
    expect(isCantoneseLanguage('zh-CN')).toBe(false);
    expect(isCantoneseLocalVoice(mandarinVoice)).toBe(false);
    expect(isCantoneseLocalVoice(cantoneseVoice)).toBe(true);
    expect(
      getUsableLocalVoices([mandarinVoice], { lang: 'yue-HK', text: '帮帮我' })
    ).toEqual([]);
    expect(
      getUsableLocalVoices([mandarinVoice, cantoneseVoice], { lang: 'yue-HK', text: '帮帮我' })
    ).toEqual([cantoneseVoice]);

    const ttsModule = require('../../providers/SpeechProvider/tts');
    const tts = ttsModule.default;
    expect(ttsModule.selectLocalVoiceFallback([mandarinVoice], 'yue-HK')).toBeNull();
    expect(
      ttsModule.selectLocalVoiceFallback([mandarinVoice, cantoneseVoice], 'yue-HK')
    ).toBe(cantoneseVoice);

    const originalSpeech = window.speechSynthesis;
    const originalUtterance = window.SpeechSynthesisUtterance;
    const speakSpy = jest.fn();
    window.speechSynthesis = {
      getVoices: () => [mandarinVoice],
      speak: speakSpy,
      cancel: jest.fn()
    };
    window.SpeechSynthesisUtterance = function MockUtterance(text) {
      this.text = text;
    };
    try {
      const onend = jest.fn();
      await tts.speakLocal(
        '帮帮我',
        { lang: 'yue-HK', pitch: 1, rate: 1, volume: 1, onend },
        { isCurrent: () => true, onCleanup: jest.fn() }
      );
      expect(speakSpy).not.toHaveBeenCalled();
      expect(onend).toHaveBeenCalledWith(
        expect.objectContaining({
          error: true,
          reason: 'cantonese_voice_missing',
          message: CANTONESE_VOICE_MISSING_MESSAGE,
          suggestLargeText: true
        })
      );
    } finally {
      window.speechSynthesis = originalSpeech;
      window.SpeechSynthesisUtterance = originalUtterance;
    }
  });

  test('N05: slowSpeechPause defaults false, persists true, and sensevoice-adapter supports 2.2s endpoint', () => {
    expect(loadReceiverPreferences().slowSpeechPause).toBe(false);
    const saved = saveReceiverPreferences({ slowSpeechPause: true });
    expect(saved.ok).toBe(true);
    expect(loadReceiverPreferences().slowSpeechPause).toBe(true);

    const adapterSource = fs.readFileSync(
      path.resolve(process.cwd(), 'public/sensevoice-adapter.js'),
      'utf8'
    );
    expect(adapterSource).toContain('this._slowSpeechPause = options.slowSpeechPause === true;');
    expect(adapterSource).toContain('this._slowSpeechPause');
    expect(adapterSource).toContain('2.2');
    expect(adapterSource).toContain('this._silenceEndpointSeconds');
  });
});
