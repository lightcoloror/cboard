// Layer 4 of the offline 4-layer pictogram prediction engine:
// SpeakFaster-inspired offline constrained vocabulary reranker driven by the
// partner's latest confirmed receiver utterance ("听懂对方" -> "快速回复").
// Zero cloud calls, zero hallucinated tiles, 5-minute TTL, answered-turn
// retirement, and >= 2 unrelated-card topic-switch decay.

import { simplifyTraditionalChineseText } from './dialectNormalization';
import { PREDICTION_ROLES } from './predictionSlots';

export const RECEIVER_CONTEXT_TTL_MS = 5 * 60 * 1000;

function normalizeText(value) {
  return value === undefined || value === null ? '' : String(value).trim();
}

function normalizeKey(value) {
  return normalizeText(value).toLowerCase();
}

// Fast local Cantonese/colloquial phrase bridge for offline question parsing
const FAST_QUESTION_DIALECT_PAIRS = Object.freeze([
  ['食药', '吃药'],
  ['饮热水', '喝热水'],
  ['饮冻水', '喝冷水'],
  ['饮冷水', '喝冷水'],
  ['饮水', '喝水'],
  ['饮茶', '喝茶'],
  ['饮奶', '喝牛奶'],
  ['食饭', '吃饭'],
  ['食嘢', '吃东西'],
  ['饮嘢', '喝东西'],
  ['去厕所', '上厕所'],
  ['去洗手间', '上厕所'],
  ['边度', '哪里'],
  ['乜嘢', '什么'],
  ['唔舒服', '不舒服'],
  ['肚痛', '肚子疼'],
  ['定系', '还是'],
  ['系唔系', '是不是'],
  ['要唔要', '要不要'],
  ['想唔想', '想不想'],
  ['痛唔痛', '痛不痛'],
  ['饿唔饿', '饿不饿'],
  ['渴唔渴', '渴不渴']
]);

function normalizeQuestionText(raw) {
  let text = simplifyTraditionalChineseText(normalizeText(raw));
  if (!text) return '';
  for (let i = 0; i < FAST_QUESTION_DIALECT_PAIRS.length; i += 1) {
    const [src, dst] = FAST_QUESTION_DIALECT_PAIRS[i];
    if (text.indexOf(src) >= 0) {
      text = text.split(src).join(dst);
    }
  }
  return text.replace(/\s+/g, '');
}

function stripPunctuationAndParticles(text) {
  return text
    .replace(/^[，,。！？?!、：:“”"'‘’（）()]+/, '')
    .replace(/[，,。！？?!、：:“”"'‘’（）()]+$/g, '')
    .replace(/(?:吗|呢|呀|啊|吧|嘛|喔|哦)+$/g, '');
}

function cleanChoiceSegment(segment, index) {
  let s = stripPunctuationAndParticles(segment);
  if (!s) return '';
  // Strip conversational framing on left/right branches ("你现在要吃药" -> "吃药")
  const stripped = s.replace(
    /^(?:请问|那|现在|先|今天|一会儿)?(?:你|您|咱们|我们)?(?:现在|先)?(?:到底是|究竟是|是想|是要|要不要|想不想|需不需要|要|想|需要|想喝|想吃|去|来|还是)+/,
    ''
  );
  // Keep verb if stripping "想喝/想吃" lost the verb before an object (e.g. "想喝水" -> keep "喝水")
  const gentleStripped = s.replace(
    /^(?:请问|那|现在|先|今天|一会儿)?(?:你|您|咱们|我们)?(?:现在|先)?(?:到底是|究竟是|要不要|想不想|需不需要|要|想|需要|是)+/,
    ''
  );
  if (gentleStripped) return gentleStripped;
  if (stripped) return stripped;
  return index >= 0 ? s : s;
}

// Known semantic decompositions for multi-char option phrases so choice
// questions activate both exact/phrase cards AND atomic head nouns/verbs/modifiers
const PHRASE_DECOMPOSITIONS = Object.freeze([
  {
    match: '喝水',
    exactGroups: [['我要喝水'], ['喝水']],
    subGroups: [['水'], ['喝'], ['热水']]
  },
  {
    match: '喝热水',
    exactGroups: [['热水'], ['我要喝水']],
    subGroups: [['喝'], ['水']]
  },
  {
    match: '喝冷水',
    exactGroups: [['冷水']],
    subGroups: [['喝'], ['水']]
  },
  {
    match: '吃药',
    exactGroups: [['吃药']],
    subGroups: [['药']]
  },
  {
    match: '上厕所',
    exactGroups: [['我想上厕所', '上厕所']],
    subGroups: [['帮帮我', '帮忙']]
  },
  {
    match: '吃饭',
    exactGroups: [['吃饭']],
    subGroups: [['吃'], ['米饭'], ['粥'], ['面条']]
  },
  {
    match: '睡觉',
    exactGroups: [['睡觉', '休息', '（男士）睡觉']],
    subGroups: [['关灯']]
  },
  {
    match: '休息',
    exactGroups: [['休息', '睡觉']],
    subGroups: [['关灯']]
  },
  {
    match: '看医生',
    exactGroups: [['请叫医生']],
    subGroups: [['医生'], ['我痛']]
  },
  {
    match: '叫医生',
    exactGroups: [['请叫医生']],
    subGroups: [['医生']]
  }
]);

export function resolveActiveReceiveTurn(conversationContext, now = Date.now()) {
  if (!conversationContext || typeof conversationContext !== 'object') {
    return null;
  }

  const turns = Array.isArray(conversationContext.turns)
    ? conversationContext.turns
    : [];
  if (!turns.length) return null;

  // Locate the latest receive turn
  let latestReceiveIndex = -1;
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const turn = turns[i];
    if (
      turn &&
      turn.direction === 'receive' &&
      (normalizeText(turn.text) ||
        (Array.isArray(turn.labels) && turn.labels.length > 0))
    ) {
      latestReceiveIndex = i;
      break;
    }
  }

  if (latestReceiveIndex < 0) return null;

  // If patient already confirmed an express turn AFTER this receive turn, retire it
  for (let j = latestReceiveIndex + 1; j < turns.length; j += 1) {
    const after = turns[j];
    if (after && after.direction === 'express') {
      return null;
    }
  }

  const receiveTurn = turns[latestReceiveIndex];
  const createdAt = Number(receiveTurn.createdAt);
  if (!Number.isFinite(createdAt) || createdAt <= 0) {
    return null;
  }

  const effectiveNow = Number.isFinite(now) && now > 0 ? now : Date.now();
  const ageMs = effectiveNow - createdAt;
  if (ageMs > RECEIVER_CONTEXT_TTL_MS || ageMs < -60 * 1000) {
    return null;
  }

  const rawText =
    normalizeText(receiveTurn.text) ||
    (Array.isArray(receiveTurn.labels) ? receiveTurn.labels.join('') : '');
  if (!rawText) return null;

  return {
    id: receiveTurn.id || null,
    text: rawText,
    createdAt
  };
}

function findBestCatalogItemForTerm(
  term,
  eligibleCatalog,
  usedEntities,
  preferredBoardId,
  allowSubstringPhrase = false
) {
  const key = normalizeKey(term);
  if (!key) return null;

  // 1. Exact label match
  let candidates = eligibleCatalog.filter(
    item =>
      !usedEntities.has(item.entityKey) &&
      normalizeKey(item.label) === key &&
      !item.excludeKeys.includes(key)
  );
  if (candidates.length) {
    return (
      (preferredBoardId &&
        candidates.find(item => item.boardId === preferredBoardId)) ||
      candidates[0]
    );
  }

  // 2. Synonym exact match
  candidates = eligibleCatalog.filter(
    item =>
      !usedEntities.has(item.entityKey) &&
      item.synonymKeys.includes(key) &&
      !item.excludeKeys.includes(key)
  );
  if (candidates.length) {
    return (
      (preferredBoardId &&
        candidates.find(item => item.boardId === preferredBoardId)) ||
      candidates[0]
    );
  }

  // 3. Complete-need phrase card containing a >=2 char option phrase (e.g. "喝水" -> "我要喝水")
  if (allowSubstringPhrase && key.length >= 2) {
    candidates = eligibleCatalog.filter(
      item =>
        !usedEntities.has(item.entityKey) &&
        item.role === PREDICTION_ROLES.complete_need &&
        normalizeKey(item.label).includes(key) &&
        !item.excludeKeys.includes(key)
    );
    if (candidates.length) {
      return (
        (preferredBoardId &&
          candidates.find(item => item.boardId === preferredBoardId)) ||
        candidates[0]
      );
    }
  }

  return null;
}

function matchTopicsInSentence(
  cleanText,
  eligibleCatalog,
  usedEntities,
  preferredBoardId
) {
  if (!cleanText) return [];

  // Match catalog items whose label (>=2 chars, or high-value 1-char care nouns)
  // appears inside the caregiver question, longest match first.
  const SINGLE_CHAR_CARE_NOUNS = new Set([
    '水',
    '药',
    '茶',
    '粥',
    '痛',
    '疼',
    '痒',
    '饿',
    '渴',
    '头'
  ]);
  const hits = [];

  for (let i = 0; i < eligibleCatalog.length; i += 1) {
    const item = eligibleCatalog[i];
    if (usedEntities.has(item.entityKey)) continue;
    if (
      item.role === PREDICTION_ROLES.subject ||
      item.role === PREDICTION_ROLES.modal ||
      item.role === PREDICTION_ROLES.negation ||
      item.role === PREDICTION_ROLES.question
    ) {
      continue;
    }

    const label = normalizeText(item.label);
    const excluded = item.excludeKeys.some(
      ex => ex && cleanText.indexOf(ex) >= 0
    );
    if (excluded) continue;

    let matchLen = 0;
    let pos = -1;
    if (
      label &&
      (label.length >= 2 || SINGLE_CHAR_CARE_NOUNS.has(label)) &&
      cleanText.indexOf(label) >= 0
    ) {
      // Avoid matching "吃" inside "吃药"
      if (!(label === '吃' && cleanText.indexOf('吃药') >= 0)) {
        matchLen = label.length;
        pos = cleanText.indexOf(label);
      }
    }

    if (!matchLen && item.synonymKeys.length) {
      for (let s = 0; s < item.synonymKeys.length; s += 1) {
        const syn = item.synonymKeys[s];
        if (
          syn &&
          (syn.length >= 2 || SINGLE_CHAR_CARE_NOUNS.has(syn)) &&
          cleanText.indexOf(syn) >= 0
        ) {
          if (syn.length > matchLen) {
            matchLen = syn.length;
            pos = cleanText.indexOf(syn);
          }
        }
      }
    }

    if (matchLen > 0) {
      hits.push({ item, matchLen, pos });
    }
  }

  hits.sort(
    (a, b) =>
      b.matchLen - a.matchLen ||
      a.pos - b.pos ||
      (a.item.boardId === preferredBoardId ? -1 : 0) -
        (b.item.boardId === preferredBoardId ? -1 : 0) ||
      a.item.index - b.item.index
  );

  const picked = [];
  for (let i = 0; i < hits.length; i += 1) {
    const candidate = hits[i].item;
    if (usedEntities.has(candidate.entityKey)) continue;
    usedEntities.add(candidate.entityKey);
    picked.push(candidate);
  }
  return picked;
}

function buildChoiceQuestionPlan(
  normalizedText,
  eligibleCatalog,
  selectedEntityKeys,
  preferredBoardId
) {
  const rawParts = normalizedText.split(/还是|或者|抑或/);
  const options = rawParts
    .map((part, idx) => cleanChoiceSegment(part, idx))
    .filter(Boolean);
  if (options.length < 2) return null;

  const branches = options.map(optText => {
    const branchUsed = new Set(selectedEntityKeys);
    const tier1 = [];
    const tier2Nouns = [];
    const tier2Verbs = [];
    const tier2Modifiers = [];
    const branchEntitySet = new Set();

    const addItem = (targetArr, item) => {
      if (!item || branchUsed.has(item.entityKey)) return;
      branchUsed.add(item.entityKey);
      branchEntitySet.add(item.entityKey);
      targetArr.push(item);
    };

    // Check curated care phrase decomposition first
    let decomposed = null;
    for (let d = 0; d < PHRASE_DECOMPOSITIONS.length; d += 1) {
      if (optText.indexOf(PHRASE_DECOMPOSITIONS[d].match) >= 0) {
        decomposed = PHRASE_DECOMPOSITIONS[d];
        break;
      }
    }

    // Exact / phrase-level match for option text itself
    const directExact = findBestCatalogItemForTerm(
      optText,
      eligibleCatalog,
      branchUsed,
      preferredBoardId,
      true
    );
    if (directExact) {
      addItem(tier1, directExact);
    }

    if (decomposed) {
      decomposed.exactGroups.forEach(group => {
        for (let g = 0; g < group.length; g += 1) {
          const hit = findBestCatalogItemForTerm(
            group[g],
            eligibleCatalog,
            branchUsed,
            preferredBoardId,
            true
          );
          if (hit) {
            addItem(tier1, hit);
            break;
          }
        }
      });
      decomposed.subGroups.forEach(group => {
        for (let g = 0; g < group.length; g += 1) {
          const hit = findBestCatalogItemForTerm(
            group[g],
            eligibleCatalog,
            branchUsed,
            preferredBoardId,
            false
          );
          if (hit) {
            if (
              hit.role === PREDICTION_ROLES.verb_drink ||
              hit.role === PREDICTION_ROLES.verb_eat ||
              hit.role === PREDICTION_ROLES.verb_care
            ) {
              addItem(tier2Verbs, hit);
            } else if (
              hit.label === '热水' ||
              hit.label === '冷水' ||
              hit.label === '吸管'
            ) {
              addItem(tier2Modifiers, hit);
            } else {
              addItem(tier2Nouns, hit);
            }
            break;
          }
        }
      });
    } else {
      // Generic option sub-token extraction against catalog
      const subHits = matchTopicsInSentence(
        optText,
        eligibleCatalog,
        branchUsed,
        preferredBoardId
      );
      subHits.forEach(hit => {
        branchEntitySet.add(hit.entityKey);
        if (!tier1.length) {
          tier1.push(hit);
        } else if (
          hit.role === PREDICTION_ROLES.verb_drink ||
          hit.role === PREDICTION_ROLES.verb_eat ||
          hit.role === PREDICTION_ROLES.verb_care
        ) {
          tier2Verbs.push(hit);
        } else {
          tier2Nouns.push(hit);
        }
      });
    }

    return {
      optText,
      tier1,
      tier2Nouns,
      tier2Verbs,
      tier2Modifiers,
      branchEntitySet
    };
  });

  return { type: 'choice', branches };
}

export function buildReceiverContextScoreMap(
  conversationContext,
  selectedItems,
  eligibleCatalog,
  selectedEntityKeys,
  options = {}
) {
  const emptyResult = {
    active: false,
    questionType: '',
    receiveTurnId: null,
    scoresByEntity: new Map()
  };

  const receiveTurn = resolveActiveReceiveTurn(
    conversationContext,
    options.now
  );
  if (!receiveTurn) return emptyResult;

  const normalized = normalizeQuestionText(receiveTurn.text);
  if (!normalized) return emptyResult;

  const preferredBoardId = normalizeText(options.activeBoardId);
  const selected = Array.isArray(selectedItems) ? selectedItems : [];
  const cleanCore = stripPunctuationAndParticles(normalized);

  // --------------------------------------------------------------------------
  // 1. Choice Question ("A 还是 B" / "A 或者 B")
  // --------------------------------------------------------------------------
  if (/还是|或者|抑或/.test(normalized)) {
    const plan = buildChoiceQuestionPlan(
      normalized,
      eligibleCatalog,
      selectedEntityKeys,
      preferredBoardId
    );
    if (plan) {
      const allBranchEntities = new Set();
      const allBranchRoles = new Set();
      plan.branches.forEach(b => {
        b.branchEntitySet.forEach(ek => allBranchEntities.add(ek));
        [...b.tier1, ...b.tier2Nouns, ...b.tier2Verbs, ...b.tier2Modifiers].forEach(
          it => allBranchRoles.add(it.role)
        );
      });

      // Topic-switch check: >= 2 selected content cards unrelated to the question
      const contentSelected = selected.filter(
        s =>
          s.role !== PREDICTION_ROLES.subject &&
          s.role !== PREDICTION_ROLES.modal &&
          s.role !== PREDICTION_ROLES.negation
      );
      const unrelatedCount = contentSelected.filter(
        s =>
          !allBranchEntities.has(s.entityKey) &&
          !(
            s.role === PREDICTION_ROLES.object_drink &&
            allBranchRoles.has(PREDICTION_ROLES.object_drink)
          ) &&
          !(
            s.role === PREDICTION_ROLES.object_med &&
            allBranchRoles.has(PREDICTION_ROLES.object_med)
          )
      ).length;
      if (unrelatedCount >= 2) {
        return emptyResult;
      }

      // If patient already tapped a card matching a specific branch (e.g. "喝" for "喝水"),
      // converge onto THAT branch's remaining complements (e.g. 水, 热水, 冷水, 吸管)!
      let activeBranches = plan.branches;
      if (contentSelected.length > 0) {
        const lastContent = contentSelected[contentSelected.length - 1];
        const narrowed = plan.branches.filter(
          b =>
            b.branchEntitySet.has(lastContent.entityKey) ||
            (lastContent.role === PREDICTION_ROLES.verb_drink &&
              b.optText.indexOf('喝') >= 0) ||
            (lastContent.role === PREDICTION_ROLES.verb_eat &&
              b.optText.indexOf('吃') >= 0 &&
              b.optText.indexOf('吃药') < 0)
        );
        if (narrowed.length === 1) {
          activeBranches = narrowed;
        }
      }

      const ordered = [];
      const seen = new Set(selectedEntityKeys);
      const pushUnique = item => {
        if (!item || seen.has(item.entityKey)) return;
        seen.add(item.entityKey);
        ordered.push(item);
      };

      if (contentSelected.length > 0 && activeBranches.length === 1) {
        // Branch convergence (e.g., patient clicked "喝" after "要吃药还是喝水？"):
        // prioritize atomic nouns & modifiers (水, 热水, 冷水, 吸管) over full-sentence card ("我要喝水")
        const b = activeBranches[0];
        b.tier2Nouns.forEach(pushUnique);
        b.tier2Modifiers.forEach(pushUnique);
        if (b.optText.indexOf('水') >= 0 || b.optText.indexOf('喝') >= 0) {
          ['热水', '水', '冷水', '吸管'].forEach(lbl => {
            pushUnique(
              findBestCatalogItemForTerm(
                lbl,
                eligibleCatalog,
                seen,
                preferredBoardId,
                false
              )
            );
          });
        }
      } else {
        // Initial choice prompt:
        // 1) Tier 1 option heads in branch order (e.g., 吃药, 我要喝水)
        activeBranches.forEach(b => b.tier1.forEach(pushUnique));
        // 2) Tier 2 core nouns (reverse-interleaved or branch-paired so immediate complement of B & A both surface: 水, 药)
        const nounsReversed = activeBranches
          .slice()
          .reverse()
          .flatMap(b => b.tier2Nouns);
        nounsReversed.forEach(pushUnique);
        // 3) Tier 2 verbs & modifiers (喝, 热水)
        activeBranches.forEach(b => b.tier2Verbs.forEach(pushUnique));
        activeBranches.forEach(b => b.tier2Modifiers.forEach(pushUnique));
        // 4) Choice refusal / pause buffers (不要, 等一下) when no card selected yet
        if (selected.length === 0) {
          ['不要', '等一下'].forEach(bufLabel => {
            pushUnique(
              findBestCatalogItemForTerm(
                bufLabel,
                eligibleCatalog,
                seen,
                preferredBoardId,
                false
              )
            );
          });
        }
      }

      if (ordered.length > 0) {
        const scoresByEntity = new Map();
        ordered.forEach((item, idx) => {
          scoresByEntity.set(item.entityKey, {
            score: Math.max(0.4, 1.0 - idx * 0.04),
            preferredItemKey: item.key
          });
        });
        return {
          active: true,
          questionType: 'choice',
          receiveTurnId: receiveTurn.id,
          scoresByEntity
        };
      }
    }
  }

  // --------------------------------------------------------------------------
  // 2. Open Wh-Slot Questions (哪里疼 / 喝什么 / 吃什么 / 怎么了)
  // --------------------------------------------------------------------------
  let whGroups = null;
  let whAllowedRoles = null;

  if (
    /(?:哪里|哪儿|什么地方|哪个部位).*(?:疼|痛|不舒服|难受|痒)|(?:疼|痛|不舒服|难受|痒).*(?:哪里|哪儿)/.test(
      normalized
    )
  ) {
    whGroups = [
      ['头'],
      ['肚子'],
      ['喉咙'],
      ['后背'],
      ['我这里疼', '我痛'],
      ['我不舒服'],
      ['请叫医生'],
      ['药']
    ];
    whAllowedRoles = new Set([
      PREDICTION_ROLES.body_part,
      PREDICTION_ROLES.symptom,
      PREDICTION_ROLES.object_med
    ]);
  } else if (
    /(?:喝|饮).*(?:什么|啥)|(?:什么|啥).*(?:喝|饮)/.test(normalized)
  ) {
    whGroups = [
      ['水'],
      ['热水'],
      ['冷水'],
      ['茶'],
      ['牛奶', '奶'],
      ['橙汁', '果汁'],
      ['苹果汁'],
      ['不要']
    ];
    whAllowedRoles = new Set([
      PREDICTION_ROLES.object_drink,
      PREDICTION_ROLES.verb_drink
    ]);
  } else if (
    /(?:吃|食).*(?:什么|啥)|(?:什么|啥).*(?:吃|食)/.test(normalized)
  ) {
    whGroups = [
      ['粥'],
      ['面条'],
      ['米饭'],
      ['面包'],
      ['鸡蛋', '煮鸡蛋'],
      ['苹果'],
      ['香蕉'],
      ['不要']
    ];
    whAllowedRoles = new Set([
      PREDICTION_ROLES.object_food,
      PREDICTION_ROLES.verb_eat
    ]);
  } else if (
    /(?:怎么了|咋了|怎么啦|要什么|想要什么|需要什么|有什么事|哪里需要帮忙|帮.*什么)/.test(
      normalized
    )
  ) {
    whGroups = [
      ['我要喝水'],
      ['我想上厕所', '上厕所'],
      ['我痛', '我这里疼'],
      ['我不舒服'],
      ['吃药'],
      ['帮帮我', '帮忙'],
      ['休息', '睡觉'],
      ['请叫医生']
    ];
    whAllowedRoles = new Set([
      PREDICTION_ROLES.complete_need,
      PREDICTION_ROLES.symptom,
      PREDICTION_ROLES.verb_care
    ]);
  }

  if (whGroups) {
    const contentSelected = selected.filter(
      s =>
        s.role !== PREDICTION_ROLES.subject &&
        s.role !== PREDICTION_ROLES.modal &&
        s.role !== PREDICTION_ROLES.negation
    );
    const unrelatedCount = contentSelected.filter(
      s => !whAllowedRoles.has(s.role)
    ).length;
    if (unrelatedCount >= 2) return emptyResult;

    // Once patient already selected a content card answering the wh-question (e.g. "肚子"),
    // let Layer 1 & Layer 2 drive follow-up completions ("肚子疼 / 我这里疼") unless output is empty or modal-only!
    if (contentSelected.length > 0) {
      return emptyResult;
    }

    const seen = new Set(selectedEntityKeys);
    const scoresByEntity = new Map();
    let rank = 0;
    whGroups.forEach(group => {
      for (let g = 0; g < group.length; g += 1) {
        const hit = findBestCatalogItemForTerm(
          group[g],
          eligibleCatalog,
          seen,
          preferredBoardId,
          false
        );
        if (hit) {
          seen.add(hit.entityKey);
          scoresByEntity.set(hit.entityKey, {
            score: Math.max(0.4, 1.0 - rank * 0.04),
            preferredItemKey: hit.key
          });
          rank += 1;
          break;
        }
      }
    });

    if (scoresByEntity.size > 0) {
      return {
        active: true,
        questionType: 'wh_slot',
        receiveTurnId: receiveTurn.id,
        scoresByEntity
      };
    }
  }

  // --------------------------------------------------------------------------
  // 3. Polar Yes/No Questions (吗 / 要不要 / 想不想 / 疼不疼 / 饿不饿 / 是不是 / 好不好)
  // --------------------------------------------------------------------------
  const isWantPolar = /(?:要不要|想不想|需不需要)/.test(normalized);
  const isOkPolar = /(?:好不好|行不行|可不可以|能不能)/.test(normalized);
  const isPolar =
    isWantPolar ||
    isOkPolar ||
    /(?:吗|么)[？?!！。]*$/.test(normalized) ||
    /(?:是不是|对不对|疼不疼|痛不痛|饿不饿|渴不渴|冷不冷|热不热|困不困|累不累|舒服吗)/.test(
      normalized
    ) ||
    /[？?]$/.test(receiveTurn.text.trim());

  if (isPolar) {
    const usedForTopics = new Set(selectedEntityKeys);
    const topicItems = matchTopicsInSentence(
      cleanCore,
      eligibleCatalog,
      usedForTopics,
      preferredBoardId
    );
    const topicEntitySet = new Set(topicItems.map(it => it.entityKey));

    const contentSelected = selected.filter(
      s =>
        s.role !== PREDICTION_ROLES.subject &&
        s.role !== PREDICTION_ROLES.modal &&
        s.role !== PREDICTION_ROLES.negation &&
        s.role !== PREDICTION_ROLES.pragmatic
    );
    const unrelatedCount = contentSelected.filter(
      s => !topicEntitySet.has(s.entityKey)
    ).length;
    if (unrelatedCount >= 2) return emptyResult;

    // Polar reply boosts apply primarily when starting the reply (selected.length === 0)
    if (selected.length > 0) {
      return emptyResult;
    }

    const seen = new Set(selectedEntityKeys);
    const ordered = [];
    const pushUnique = item => {
      if (!item || seen.has(item.entityKey)) return;
      seen.add(item.entityKey);
      ordered.push(item);
    };

    const replyHeads = isWantPolar
      ? ['要', '不要']
      : isOkPolar
      ? ['好', '不要', '不']
      : ['是', '不', '不要'];

    replyHeads.forEach(lbl => {
      pushUnique(
        findBestCatalogItemForTerm(
          lbl,
          eligibleCatalog,
          seen,
          preferredBoardId,
          false
        )
      );
    });

    topicItems.slice(0, 4).forEach(pushUnique);

    // Add domain-appropriate care follow-ups for medical/pain polar questions (e.g. "肚子疼吗？")
    if (/(?:疼|痛|不舒服|难受)/.test(cleanCore)) {
      ['我这里疼', '我不舒服', '药', '请叫医生'].forEach(lbl => {
        pushUnique(
          findBestCatalogItemForTerm(
            lbl,
            eligibleCatalog,
            seen,
            preferredBoardId,
            false
          )
        );
      });
    }

    pushUnique(
      findBestCatalogItemForTerm(
        '等一下',
        eligibleCatalog,
        seen,
        preferredBoardId,
        false
      )
    );

    if (ordered.length > 0) {
      const scoresByEntity = new Map();
      ordered.forEach((item, idx) => {
        scoresByEntity.set(item.entityKey, {
          score: Math.max(0.4, 1.0 - idx * 0.04),
          preferredItemKey: item.key
        });
      });
      return {
        active: true,
        questionType: 'polar',
        receiveTurnId: receiveTurn.id,
        scoresByEntity
      };
    }
  }

  return emptyResult;
}
