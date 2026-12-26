import boardsFixture from '../../api/boards.json';
import zhMessages from '../../translations/zh-CN.communication';
import { getReviewedArasaacIds } from './reviewedArasaac';
import { matchTextToCommunicationTiles } from './symbolMatching';

const REVIEWED_SOURCE_SHA256 =
  'E37C92F3E198DBBFBD03DDFBCE800883529B3BFC704A2D143FE28C774FAF5D9A';

const REVIEWED_SCENARIOS = [
  ['daily-01', '杯子里的水，温度好，你慢慢喝一点。'],
  ['daily-02', '现在第一步吃药，然后喝水。'],
  ['daily-03', '食物在桌子上面，第一吃大米和蔬菜。'],
  ['daily-04', '冰箱里的鸡汤还有一点，加热，然后喝。'],
  ['daily-05', '你想去厕所吗？我帮助你去。'],
  ['daily-06', '第一洗手，然后吃食物。'],
  ['daily-07', '你哪里疼痛？头部，肚子？'],
  ['daily-08', '你发烧，我协助你测体温。'],
  ['daily-09', '冷，我帮助你穿大衣。'],
  ['daily-10', '太阳出来了，我们去阳台坐一会儿。'],
  ['daily-11', '你累了，躺下休息。'],
  ['daily-12', '晚上九点，我们睡觉。'],
  ['daily-13', '手机电池需要充电，我帮助你充电。'],
  ['daily-14', '眼镜在床头柜上面，我拿给你。'],
  ['daily-15', '电视声音大，我降低音量。'],
  ['daily-16', '有人叫门，我去开门。'],
  ['daily-17', '医生下午三点来看你。'],
  ['daily-18', '明天上午我们去医院检查。'],
  ['daily-19', '你想打电话给妈妈吗？'],
  ['daily-20', '胸口痛，马上按红色按钮。'],
  ['daily-21', '水的温度好，我帮助你洗澡，然后用毛巾擦干。'],
  ['daily-22', '刷牙，然后睡觉。'],
  ['daily-23', '尿布湿了，我帮助你换干净的尿布。'],
  ['daily-24', '午饭以后，吃一点水果，苹果，可以吗？'],
  ['daily-25', '汤烫，用勺子慢慢喝。'],
  ['daily-26', '我开窗通风十分钟。屋里闷无合适图片。'],
  ['daily-27', '我关灯，你平静地睡觉。有事告诉我；按铃动作无合适图片。'],
  ['daily-28', '我们看照片，家人。'],
  ['daily-29', '你想听安静的音乐吗？我帮助。'],
  ['daily-30', '我们用手机打电话给妈妈。'],
  ['daily-31', '现在康复，抬手，然后走一点路。'],
  ['daily-32', '吃药时间到了，先喝水，然后吃药。'],
  ['daily-33', '伤口疼，我帮助你涂药膏，然后包扎伤口。'],
  ['daily-34', '你便秘，可以去厕所吗？'],
  ['daily-35', '咳嗽，用纸巾遮住嘴，或者抬肘咳嗽。捂嘴动作无准确图片。'],
  ['daily-36', '你呼吸困难，马上告诉我，我叫护士。'],
  ['daily-37', '天气晴朗，我们坐轮椅下楼散步。'],
  ['daily-38', '地面有水，小心，走路，不要滑倒。'],
  ['daily-39', '出门前，我拿钥匙上锁；你等候我。'],
  ['daily-40', '下午，医生来病房；你不舒服，告诉医生。'],
  ['daily-41', '选择：明天辞职？还是找到工作以后辞职？']
];

const intl = {
  messages: zhMessages,
  formatMessage: ({ id }) => zhMessages[id] || id
};

function replayReviewedScenarios() {
  const unmatchedTokens = [];
  const reviewedTokens = [];
  const unreviewedCounts = {};

  REVIEWED_SCENARIOS.forEach(([id, finalText]) => {
    const result = matchTextToCommunicationTiles(
      finalText,
      boardsFixture.advanced,
      { intl }
    );
    expect(result.matches.map(match => match.token).join('')).toBe(finalText);
    if (['daily-10', 'daily-11', 'daily-23', 'daily-32'].includes(id)) {
      expect(result.matches.find(match => match.token === '了')?.tile?.id).toBe(
        'pi-core-change-state'
      );
    }

    result.matches.forEach(match => {
      if (match.tile) return;

      unmatchedTokens.push(match.token);
      if (getReviewedArasaacIds(match.token).length) {
        reviewedTokens.push(match.token);
        return;
      }

      unreviewedCounts[match.token] = (unreviewedCounts[match.token] || 0) + 1;
    });
  });

  return {
    unmatchedOccurrences: unmatchedTokens.length,
    unmatchedUnique: new Set(unmatchedTokens).size,
    reviewedOccurrences: reviewedTokens.length,
    reviewedUnique: new Set(reviewedTokens).size,
    unreviewedCounts
  };
}

describe('PicInterpreter reviewed scenario replay', () => {
  test('keeps the 41 reviewed final texts tied to the source snapshot', () => {
    expect(REVIEWED_SOURCE_SHA256).toBe(
      'E37C92F3E198DBBFBD03DDFBCE800883529B3BFC704A2D143FE28C774FAF5D9A'
    );
    expect(REVIEWED_SCENARIOS).toHaveLength(41);
    expect(new Set(REVIEWED_SCENARIOS.map(([id]) => id)).size).toBe(41);
  });

  test('replays the current reviewed coverage through real CBoard matching', () => {
    const result = replayReviewedScenarios();

    expect(result).toMatchObject({
      // 散步 no longer collapses to the generic 走 tile. Its existing reviewed
      // image suggestion remains available for explicit caregiver selection.
      // Three 睡觉 occurrences now reuse the built-in sleep action card;
      // they no longer need an external reviewed-image suggestion.
      // The bathing action also reuses its existing Mulberry card now.
      // The verified bundled cards now cover ten occurrences of seven more
      // concepts: 吃, 水果, 尿布, 刷牙, 照片, 走, 走路.
      // daily-24/34: 可以 no longer uses a tin-can picture (2 occurrences).
      // daily-02/32: three oral-medication actions now use visually audited
      // ARASAAC 30117; the medicine object remains forbidden. Replay 2026-11-08:
      // baseline 154 missing occurrences -> 151. The older 152 snapshot had
      // already drifted by two; keep the current corpus measurements explicit.
      // daily-06: 洗手 now uses the inspected bundled washing-hands action,
      // so it leaves both the missing set and the online reviewed-candidate set.
      // daily-33: 包扎伤口 no longer partially matches the wound object.
      // Preserve the whole action for the existing reviewed-image workflow.
      // daily-16 already uses the inspected built-in 开门 action (2026-10-16).
      // Source-copy replay confirms this reduction predates temperature/name fixes.
      // 一会儿 now reuses the audited short-duration symbol (2026-11-08).
      // daily-08: the reviewed 协助 alias reuses the existing 帮忙 picture.
      // daily-37 now resolves 下楼 independently of 散步.
      // daily-27 now resolves 关灯 locally.
      // daily-09 now resolves 冷 with the bundled cold-feeling picture.
      // Four occurrences of 了 now match the tappable core-word card.
      unmatchedOccurrences: 141,
      unmatchedUnique: 94,
      // 呼吸困难 is now one protected symptom, not separate 呼吸 / 困难
      // suggestions. Keep the coverage decrease visible; do not invent an alias.
      reviewedOccurrences: 96,
      reviewedUnique: 66
    });
    expect(
      result.reviewedOccurrences / result.unmatchedOccurrences
    ).toBeCloseTo(96 / 141, 4);
  });

  test('daily-08 covers 协助 with the reviewed help picture and preserves the original wording', () => {
    const text = REVIEWED_SCENARIOS.find(([id]) => id === 'daily-08')[1];
    const result = matchTextToCommunicationTiles(text, boardsFixture.advanced, { intl });
    expect(result.matches.map(item => item.token).join('')).toBe(text);
    expect(result.matches.find(item => item.token === '协助').tile.id).toBe(
      'reviewed-common-4570'
    );
  });

  test('daily-09 covers 冷 with the bundled picture and keeps the source wording', () => {
    const text = REVIEWED_SCENARIOS.find(([id]) => id === 'daily-09')[1];
    const result = matchTextToCommunicationTiles(text, boardsFixture.advanced, { intl });

    expect(result.matches.find(item => item.token === '冷').tile.id).toBe('tyj-feel-cold');
    expect(result.matches.map(item => item.token).join('')).toBe(text);
  });

  test('daily-33 preserves bandaging as an action rather than a wound picture', () => {
    const text = REVIEWED_SCENARIOS.find(([id]) => id === 'daily-33')[1];
    const result = matchTextToCommunicationTiles(text, boardsFixture.advanced, {
      intl
    });
    const pain = result.matches.find(item => item.token === '疼');
    expect(pain.tile.tile.image).toBe('/symbols/tuyujia/pain-general.svg');
    const action = result.matches.find(item => item.token === '包扎伤口');
    expect(action.tile).toBeNull();
    expect(getReviewedArasaacIds('包扎伤口').length).toBeGreaterThan(0);
    expect(result.matches.map(item => item.token).join('')).toBe(text);
  });

  test('daily-06 washing hands now uses the bundled action without changing its sequence', () => {
    const text = REVIEWED_SCENARIOS.find(([id]) => id === 'daily-06')[1];
    const result = matchTextToCommunicationTiles(text, boardsFixture.advanced, {
      intl
    });
    expect(result.matches.map(item => item.token).join('')).toBe(text);
    expect(result.matches.find(item => item.token === '洗手').tile.id).toBe(
      'tuyujia-builtin-wash-hands'
    );
  });

  test('the three existing sleep scenarios reuse the bundled action picture', () => {
    const sleepScenarios = REVIEWED_SCENARIOS.filter(([, text]) =>
      text.includes('睡觉')
    );
    expect(sleepScenarios).toHaveLength(3);
    sleepScenarios.forEach(([, text]) => {
      const result = matchTextToCommunicationTiles(
        text,
        boardsFixture.advanced,
        { intl }
      );
      expect(result.matches.find(item => item.token === '睡觉').tile.id).toBe(
        'Syn2Q0cp7cYb'
      );
    });
  });

  test('keeps the walking activity explicit instead of hiding it behind a broad action', () => {
    const result = matchTextToCommunicationTiles(
      '我们坐轮椅下楼散步。',
      boardsFixture.advanced,
      { intl }
    );
    const walking = result.matches.find(item => item.token === '散步');
    expect(walking).toBeDefined();
    expect(walking.tile).toBeNull();
    expect(getReviewedArasaacIds('散步').length).toBeGreaterThan(0);
  });

  test('keeps the remaining unreviewed tokens explicit for safe follow-up', () => {
    expect(replayReviewedScenarios().unreviewedCounts).toEqual({
      呼吸困难: 1,
      先: 1,
      准确: 1,
      动作: 2,
      合适: 2,
      屋: 1,
      按铃: 1,
      捂: 1,
      无: 3,
      还是: 1,
      里: 3,
      闷: 1,
      出来: 1,
      到: 1,
      前: 1,
      叫: 1,
      吗: 5,
      或者: 1,
      抬: 1,
      换: 1,
      有事: 1,
      步: 1,
      用: 4,
      的: 5,
      路: 1,
      还有: 1,
      遮住: 1,
      音乐: 1
    });
  });

  test.each([
    ['daily-02', '吃药', 1, []],
    ['daily-32', '吃药', 2, []],
    ['daily-24', '可以', 1, [35949]],
    ['daily-34', '可以', 1, [35949]]
  ])(
    '%s retains %s without substituting a related object',
    (id, token, count, ids) => {
      const text = REVIEWED_SCENARIOS.find(row => row[0] === id)[1];
      const result = matchTextToCommunicationTiles(
        text,
        boardsFixture.advanced,
        { intl }
      );
      const matches = result.matches.filter(item => item.token === token);
      expect(matches).toHaveLength(count);
      matches.forEach(item => {
        if (token === '吃药') {
          expect(item.tile.tile.pictogramOriginalId).toBe('30117');
          expect(item.tile.tile.labelKey).not.toBe('symbol.healthcareMedicalItems.medicine');
        } else expect(item.tile).toBeNull();
      });
      expect(result.matches.map(item => item.token).join('')).toBe(text);
      expect(getReviewedArasaacIds(token)).toEqual(ids);
    }
  );
});
