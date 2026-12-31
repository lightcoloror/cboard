import { statSync } from 'fs';
import path from 'path';
import {
  EMERGENCY_COMMUNICATION_PHRASES,
  buildEmergencyCommunicationFallback,
  getEmergencyCommunicationPhrase
} from './emergencyCommunication';

describe('emergency communication contract', () => {
  test('preserves the eight validated phrases and appends family and breathing requests', () => {
    expect(EMERGENCY_COMMUNICATION_PHRASES).toHaveLength(10);
    expect(EMERGENCY_COMMUNICATION_PHRASES.map(item => item.text)).toEqual([
      '帮帮我',
      '我很痛',
      '请叫医生',
      '我害怕',
      '我不舒服',
      '请安静',
      '我要喝水',
      '我要上厕所',
      '请叫家人',
      '我呼吸困难'
    ]);
    expect(
      new Set(EMERGENCY_COMMUNICATION_PHRASES.map(item => item.id)).size
    ).toBe(10);
  });

  test('binds nine distinct, nonempty local files and an inline breathing picture', () => {
    const images = EMERGENCY_COMMUNICATION_PHRASES.map(item => item.image).filter(Boolean);
    expect(new Set(images).size).toBe(9);
    expect(getEmergencyCommunicationPhrase('breath').image).toBeUndefined();
    for (const image of images) {
      expect(image).toMatch(/^\/symbols\/[\w/-]+\.(?:png|svg)$/);
      const file = statSync(path.resolve(__dirname, '../../../public', `.${image}`));
      expect(file.isFile() && file.size > 0).toBe(true);
    }
    expect(getEmergencyCommunicationPhrase('quiet').image).toBe(
      '/symbols/arasaac/picinterpreter-care/6071.png'
    );
  });

  test('returns a five-second large-text fallback without storage dependencies', () => {
    expect(getEmergencyCommunicationPhrase('doctor')).toEqual(
      expect.objectContaining({ text: '请叫医生' })
    );
    expect(buildEmergencyCommunicationFallback('doctor')).toEqual({
      text: '请叫医生',
      ariaLabel: '紧急求助：请叫医生',
      visibleDurationMs: 5000
    });
    expect(buildEmergencyCommunicationFallback('missing')).toBeNull();
  });
});

test.each([['help', 'help-me', '帮帮我'], ['scared', 'afraid', '我害怕']])(
  'uses the approved picture and unchanged spoken phrase for %s', (id, name, text) => {
    expect(getEmergencyCommunicationPhrase(id)).toMatchObject({
      image: '/symbols/tuyujia/' + name + '.png', text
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
