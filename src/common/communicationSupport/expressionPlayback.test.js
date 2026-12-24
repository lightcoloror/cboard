import { DEFAULT_BOARDS, resolveTileLabel } from '../../helpers';
import zh from '../../translations/zh-CN.json';
import reviewedZh from '../../translations/zh-CN.aac-review.json';
import { planStaticMandarin } from '../../providers/SpeechProvider/staticMandarinSpeech';
import { buildSelectedTileAutoReadPlan } from './selectedTileAutoRead';
import {
  EXPRESSION_PLAYBACK_FRAME_TYPES,
  canUseTileAudioForSentence,
  createExpressionPlaybackFrames,
  getTileSpeechText
} from './expressionPlayback';

const messages = { ...zh, ...reviewedZh };
const intl = { messages, formatMessage: ({ id }) => messages[id] };
const stockTile = id => {
  const tile = DEFAULT_BOARDS.advanced.flatMap(board => board.tiles).find(tile => tile.id === id);
  return { ...tile, label: resolveTileLabel(tile, intl) };
};

describe('CBoard expression playback core', () => {
  test.each([
    ['SkBQMRqpX5t-', '不', '不要'],
    ['tyj-here-hurts', '疼', '我这里疼'],
    ['S182XA56XcYW', '等待', '请等一下'],
    ['tyj-feel-cold', '冷', '我觉得冷'],
    ['SyS0fA96XqtW', '热', '我觉得热'],
    ['rkn2EAqpQ5tW', '头痛', '我头痛']
  ])('uses a single exact offline clip for the stock tile %s', (id, label, speech) => {
    const tile = stockTile(id);
    expect(tile.label).toBe(label);
    expect(getTileSpeechText(tile)).toBe(speech);
    expect(createExpressionPlaybackFrames([tile])).toEqual([{ type: 'speech', text: speech }]);
    expect(planStaticMandarin(speech)).toHaveLength(1);
  });

  test('keeps predicates and negation literal within the selected sentence', () => {
    const cold = stockTile('tyj-feel-cold');
    const no = stockTile('SkBQMRqpX5t-');
    const pain = stockTile('pi-home-pain');
    const sequence = [{ label: '我' }, no, { label: '觉得' }, cold];
    expect(createExpressionPlaybackFrames(sequence)).toEqual([
      { type: 'speech', text: '我 不 觉得 冷' }
    ]);
    expect(buildSelectedTileAutoReadPlan(sequence, { enabled: true }).text).toBe('我 不 觉得 冷');
    expect(createExpressionPlaybackFrames([{ label: '我' }, pain])).toEqual([
      { type: 'speech', text: '我 疼' }
    ]);
    expect(getTileSpeechText({ ...no, label: 'No' })).toBe('No');
  });

  test('keeps CBoard speech and personalized recordings in selection order', () => {
    expect(
      createExpressionPlaybackFrames([
        { label: '我' },
        { label: '想', vocalization: '想要' },
        {
          label: '喝水',
          sound: 'https://cdn.example.test/my-water.mp3'
        },
        { label: '谢谢' }
      ])
    ).toEqual([
      {
        type: EXPRESSION_PLAYBACK_FRAME_TYPES.speech,
        text: '我 想要'
      },
      {
        type: EXPRESSION_PLAYBACK_FRAME_TYPES.audio,
        clips: [
          {
            source: 'https://cdn.example.test/my-water.mp3',
            fallbackText: '喝水'
          }
        ]
      },
      {
        type: EXPRESSION_PLAYBACK_FRAME_TYPES.speech,
        text: '谢谢'
      }
    ]);
  });

  test('uses tile recordings only when the sentence still represents the tiles', () => {
    const output = [
      { label: '我' },
      { label: '喝水', sound: 'wxfile://personal/water.mp3' }
    ];

    expect(canUseTileAudioForSentence(output, '我喝水。')).toBe(true);
    expect(canUseTileAudioForSentence(output, '请帮我倒一杯温水。')).toBe(
      false
    );
    expect(canUseTileAudioForSentence([{ label: '我喝水' }], '我喝水。')).toBe(
      false
    );
  });
});
