const CANTONESE_CARE_FALLBACKS = [
  ['安利', '屙尿', '去厕所 / 粤语近音纠偏'],
  ['阿尿', '屙尿', '去厕所 / 粤语近音纠偏'],
  ['严查', '饮茶', '喝茶 / 粤语近音纠偏'],
  ['阴茶', '饮茶', '喝茶 / 粤语近音纠偏'],
  ['石药', '食药', '吃药 / 粤语近音纠偏'],
  ['食要', '食药', '吃药 / 粤语近音纠偏'],
  ['吃要', '吃药', '近音纠偏'],
  ['无改', '唔该', '请/谢谢 / 粤语近音纠偏'],
  ['充量', '冲凉', '洗澡 / 粤语近音纠偏'],
  ['眼见合', '眼镜盒', '近音纠偏'],
  ['眼健盒', '眼镜盒', '近音纠偏'],
  ['住听器', '助听器', '近音纠偏'],
  ['论椅', '轮椅', '近音纠偏'],
  ['空付', '空腹', '近音纠偏'],
  ['白开谁', '白开水', '近音纠偏']
];

const PHONETIC_GROUPS = [
  '小肖晓筱',
  '林琳霖临邻',
  '李理里礼丽力立',
  '张章长',
  '王汪忘望',
  '陈尘晨沉',
  '刘流留六',
  '黄皇慌',
  '周舟州洲',
  '吴无五午伍唔',
  '子紫字自',
  '眼严言颜演延验',
  '镜净静井精经惊',
  '盒合喝和河何',
  '水谁睡税',
  '药要咬腰遥',
  '吃迟持池',
  '茶查察叉',
  '饮阴音因',
  '食石十时实是事',
  '助住主猪煮',
  '听停厅亭',
  '器气汽起期七',
  '轮论伦',
  '椅以医衣一已义意',
  '开凯慨',
  '窗床创',
  '空控恐',
  '腹付副扶福服',
  '杯被背辈备'
];

const CHAR_GROUP_MAP = new Map();
PHONETIC_GROUPS.forEach((group, idx) => {
  for (const ch of group) {
    if (!CHAR_GROUP_MAP.has(ch)) CHAR_GROUP_MAP.set(ch, new Set());
    CHAR_GROUP_MAP.get(ch).add(idx);
  }
});

function isPhoneticCharClose(a, b) {
  if (a === b) return true;
  const ga = CHAR_GROUP_MAP.get(a);
  const gb = CHAR_GROUP_MAP.get(b);
  if (!ga || !gb) return false;
  for (const id of ga) {
    if (gb.has(id)) return true;
  }
  return false;
}

export const PUBLIC_CARE_HOTWORDS = Object.freeze([
  '吃药',
  '食药',
  '喝水',
  '白开水',
  '温水',
  '热水',
  '冷水',
  '饮茶',
  '喝茶',
  '上厕所',
  '屙尿',
  '冲凉',
  '洗澡',
  '唔该',
  '眼镜盒',
  '眼镜',
  '助听器',
  '轮椅',
  '开窗',
  '关窗',
  '空腹',
  '饭前',
  '饭后',
  '半片',
  '一片',
  '两片',
  '左手',
  '右手',
  '抽血',
  '血压',
  '头疼',
  '头晕',
  '休息',
  '睡觉',
  '起床',
  '洗手',
  '刷牙',
  '医院',
  '医生',
  '护士',
  '帮忙',
  '空调',
  '遥控器',
  '手机',
  '充电器',
  '勺子',
  '杯子',
  '毛巾'
]);

/**
 * Returns ONLY static public care vocabulary safe for SenseVoice X-Tuyujia-Hotwords.
 * Never reads personalized boards, family names, or private person cards.
 */
export function extractPublicCareHotwords(maxCount = 48) {
  if (maxCount <= 0) return [];
  return PUBLIC_CARE_HOTWORDS.slice(0, maxCount);
}

/**
 * DEVICE-LOCAL ONLY — NEVER transmit over HTTP / X-Tuyujia-Hotwords.
 * Extracts board/family terms strictly for on-device phonetic correction chips.
 */
export function extractBoardHotwords(boards = [], maxCount = 48) {
  if (!Array.isArray(boards) || maxCount <= 0) return [];
  const scored = [];
  const seen = new Set();

  boards.forEach(board => {
    const boardName = String((board && (board.name || board.id)) || '');
    const isPriorityBoard = /(家人|称呼|人物|照护|常用|日常|person|people|family)/i.test(
      boardName
    );
    const tiles = Array.isArray(board && board.tiles) ? board.tiles : [];
    tiles.forEach(tile => {
      if (!tile || tile.loadBoard) return;
      const label = String(tile.label || '').trim();
      if (!label || label.length < 2 || label.length > 16) return;
      if (/^[\s\p{P}]+$/u.test(label) || seen.has(label)) return;
      seen.add(label);
      scored.push({
        label,
        priority: isPriorityBoard ? 2 : tile.personId ? 3 : 1
      });
    });
  });

  scored.sort(
    (a, b) => b.priority - a.priority || a.label.localeCompare(b.label)
  );
  return scored.slice(0, maxCount).map(item => item.label);
}

export function buildAsrCorrectionSuggestions(
  text = '',
  senseVoiceMeta = null,
  hotwords = []
) {
  const source = String(text || '').trim();
  if (!source) return [];

  const lowSpans = Array.isArray(senseVoiceMeta?.lowConfidenceSpans)
    ? senseVoiceMeta.lowConfidenceSpans
    : [];
  const lowChars = lowSpans.map(s => String(s?.text || '')).join('');
  const out = [];
  const seenReplacements = new Set();

  const pushSuggestion = item => {
    if (!item || !item.original || !item.suggested) return;
    const replacementText =
      String(item.replacementText || '').trim() ||
      source.replace(item.original, item.suggested);
    if (!replacementText || replacementText === source) return;
    if (seenReplacements.has(replacementText)) return;
    seenReplacements.add(replacementText);
    out.push({
      id: `${item.original}->${item.suggested}`,
      original: item.original,
      suggested: item.suggested,
      replacementText,
      reason: item.reason || '近音纠偏',
      confidence: Number(item.confidence) || 0.75,
      lowConfidence: Boolean(
        lowSpans.length > 0 &&
          lowSpans.some(s => item.original.includes(String(s?.text || '')))
      ),
      source: item.source || 'local_phonetic'
    });
  };

  // 1. Server CTC + phonetic suggestions
  const serverList = Array.isArray(senseVoiceMeta?.phoneticSuggestions)
    ? senseVoiceMeta.phoneticSuggestions
    : [];
  serverList.forEach(s => {
    pushSuggestion({
      original: s.original,
      suggested: s.suggested,
      replacementText: s.replacement_text || s.replacementText,
      reason: s.reason,
      confidence: s.confidence,
      source: s.source || 'server_sensevoice'
    });
  });

  // 2. Local curated Cantonese / elderly-care fallback
  CANTONESE_CARE_FALLBACKS.forEach(([wrong, right, reason]) => {
    if (source.includes(wrong)) {
      pushSuggestion({
        original: wrong,
        suggested: right,
        reason,
        confidence:
          lowChars && wrong.split('').some(c => lowChars.includes(c))
            ? 0.86
            : 0.76,
        source: 'local_cantonese_care'
      });
    }
  });

  // 3. Family/board hotword near-phonetic fallback
  if (Array.isArray(hotwords)) {
    hotwords.forEach(hwRaw => {
      const hw = String(hwRaw || '').trim();
      if (hw.length < 2 || source.includes(hw) || hw.length > source.length)
        return;
      for (let i = 0; i <= source.length - hw.length; i += 1) {
        const seg = source.slice(i, i + hw.length);
        if (seg === hw) continue;
        let closeAll = true;
        for (let j = 0; j < hw.length; j += 1) {
          if (!isPhoneticCharClose(seg[j], hw[j])) {
            closeAll = false;
            break;
          }
        }
        if (closeAll) {
          pushSuggestion({
            original: seg,
            suggested: hw,
            reason: `图卡热词近音 (${hw})`,
            confidence: 0.78,
            source: 'local_hotword_phonetic'
          });
          break;
        }
      }
    });
  }

  return out.sort((a, b) => b.confidence - a.confidence).slice(0, 3);
}
