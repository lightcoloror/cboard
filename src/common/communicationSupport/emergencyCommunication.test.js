import { statSync } from 'fs';
import path from 'path';
import { setDemoModeOverride } from '../../demoMode';
import {
  EMERGENCY_COMMUNICATION_PHRASES,
  EMERGENCY_CUSTOM_SLOT_STORAGE_KEY,
  FIXED_EMERGENCY_COMMUNICATION_PHRASES,
  buildEmergencyCommunicationFallback,
  getEmergencyCommunicationPhrase,
  getEmergencyCommunicationPhrases,
  loadEmergencyCustomSlot,
  saveEmergencyCustomSlot
} from './emergencyCommunication';

describe('emergency communication contract (9-grid 3x3)', () => {
  beforeEach(() => {
    setDemoModeOverride(null);
    window.localStorage.removeItem(EMERGENCY_CUSTOM_SLOT_STORAGE_KEY);
  });

  afterEach(() => {
    setDemoModeOverride(null);
    window.localStorage.removeItem(EMERGENCY_CUSTOM_SLOT_STORAGE_KEY);
  });

  test('locks the 9-grid clinical order, removes home-resident/quiet items, and includes the 9th slot', () => {
    expect(FIXED_EMERGENCY_COMMUNICATION_PHRASES).toHaveLength(8);
    expect(EMERGENCY_COMMUNICATION_PHRASES).toHaveLength(9);
    const texts = EMERGENCY_COMMUNICATION_PHRASES.map(item => item.text);
    expect(texts).toEqual([
      '我呼吸困难',
      '帮帮我',
      '我很痛',
      '请叫医生',
      '停下来',
      '请叫家人',
      '我不舒服',
      '我害怕',
      '快打 120，请帮我叫救护车'
    ]);
    expect(texts).not.toContain('我要喝水');
    expect(texts).not.toContain('我要上厕所');
    expect(texts).not.toContain('请安静');
    expect(
      new Set(EMERGENCY_COMMUNICATION_PHRASES.map(item => item.id)).size
    ).toBe(9);
  });

  test('binds distinct, nonempty local files for all nine default phrases', () => {
    const images = EMERGENCY_COMMUNICATION_PHRASES.map(item => item.image).filter(
      Boolean
    );
    expect(new Set(images).size).toBe(9);
    expect(getEmergencyCommunicationPhrase('breath').image).toBe('/symbols/tuyujia/breathing-hard.webp');
    expect(getEmergencyCommunicationPhrase('custom').image).toBe('/symbols/tuyujia/call-ambulance.svg');
    for (const image of images) {
      expect(image).toMatch(/^\/symbols\/[\w/-]+\.(?:png|svg|webp)$/);
      const file = statSync(
        path.resolve(__dirname, '../../../public', `.${image}`)
      );
      expect(file.isFile() && file.size > 0).toBe(true);
    }
    expect(getEmergencyCommunicationPhrase('stop').image).toBe(
      '/symbols/tuyujia/clinic/clinic-pause.svg'
    );
    const hospitalCustom = getEmergencyCommunicationPhrase('custom', {
      mode: 'hospital',
      customText: ''
    });
    expect(hospitalCustom.image).toBe(
      '/symbols/tuyujia/clinic/clinic-suction.svg'
    );
    expect(
      statSync(
        path.resolve(__dirname, '../../../public', `.${hospitalCustom.image}`)
      ).size
    ).toBeGreaterThan(0);
  });

  test('supports home preset, hospital preset, and persisted custom phrase for the 9th slot', () => {
    expect(loadEmergencyCustomSlot()).toEqual({ mode: 'home', customText: '' });
    expect(getEmergencyCommunicationPhrase('custom')).toMatchObject({
      label: '快打 120',
      text: '快打 120，请帮我叫救护车'
    });

    const hospitalResult = saveEmergencyCustomSlot({
      mode: 'hospital',
      customText: ''
    });
    expect(hospitalResult.ok).toBe(true);
    expect(loadEmergencyCustomSlot()).toEqual({
      mode: 'hospital',
      customText: ''
    });
    expect(getEmergencyCommunicationPhrase('custom')).toMatchObject({
      label: '叫护士吸痰',
      text: '请叫护士，帮我吸痰'
    });
    expect(buildEmergencyCommunicationFallback('custom')).toEqual({
      text: '请叫护士，帮我吸痰',
      ariaLabel: '紧急求助：请叫护士，帮我吸痰',
      visibleDurationMs: 5000
    });

    saveEmergencyCustomSlot({
      mode: 'custom',
      customText: '我有低血糖，请给我糖'
    });
    expect(getEmergencyCommunicationPhrases()).toHaveLength(9);
    expect(getEmergencyCommunicationPhrase('custom')).toMatchObject({
      label: '我有低血糖',
      text: '我有低血糖，请给我糖'
    });

    saveEmergencyCustomSlot({ mode: 'custom', customText: '   ' });
    expect(getEmergencyCommunicationPhrase('custom')).toMatchObject({
      label: '快打 120',
      text: '快打 120，请帮我叫救护车'
    });
  });

  test('isolates demo-mode custom slot edits from formal localStorage', () => {
    saveEmergencyCustomSlot({ mode: 'home', customText: '' });
    const formalBefore = window.localStorage.getItem(
      EMERGENCY_CUSTOM_SLOT_STORAGE_KEY
    );
    setDemoModeOverride(true);
    saveEmergencyCustomSlot({ mode: 'hospital', customText: '' });
    expect(loadEmergencyCustomSlot().mode).toBe('hospital');
    setDemoModeOverride(false);
    expect(
      window.localStorage.getItem(EMERGENCY_CUSTOM_SLOT_STORAGE_KEY)
    ).toBe(formalBefore);
    expect(loadEmergencyCustomSlot().mode).toBe('home');
  });

  test('returns a five-second large-text fallback for valid phrases and null for removed/missing ones', () => {
    expect(getEmergencyCommunicationPhrase('doctor')).toEqual(
      expect.objectContaining({ text: '请叫医生' })
    );
    expect(buildEmergencyCommunicationFallback('doctor')).toEqual({
      text: '请叫医生',
      ariaLabel: '紧急求助：请叫医生',
      visibleDurationMs: 5000
    });
    expect(buildEmergencyCommunicationFallback('quiet')).toBeNull();
    expect(buildEmergencyCommunicationFallback('water')).toBeNull();
    expect(buildEmergencyCommunicationFallback('toilet')).toBeNull();
    expect(buildEmergencyCommunicationFallback('missing')).toBeNull();
  });
});

test.each([
  ['help', '/symbols/tuyujia/help-me.webp', '帮帮我'],
  ['scared', '/symbols/tuyujia/scared.svg', '我害怕']
])(
  'uses the approved picture and unchanged spoken phrase for %s',
  (id, image, text) => {
    expect(getEmergencyCommunicationPhrase(id)).toMatchObject({
      image,
      text
    });
  }
);

test.each([
  ['pain', 'pain-general', '我很痛'],
  ['doctor', 'call-doctor', '请叫医生']
])(
  'uses the Wave 10 vector emergency picture and unchanged spoken phrase for %s',
  (id, name, text) => {
    expect(getEmergencyCommunicationPhrase(id)).toMatchObject({
      image: '/symbols/tuyujia/' + name + '.svg',
      text
    });
  }
);
