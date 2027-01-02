import React, { useCallback, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import Dialog from '@material-ui/core/Dialog';
import { instantBoardDialog } from './BoardMotionDialog';
import ExpressImeIcon from './ExpressImeIcons';
import PatientPictogram from './CommunicationSupport/PatientPictogram';
import { candidatePicturePreview } from './CommunicationSupport/candidatePicturePreview';
import {
  handleDialogInput
} from './externalInputGuard';
import {
  buildExpressionClarificationChoices,
  buildLocalActionSequence,
  buildPartnerExpressionChoices,
  dedupeOverlappingLabelPrefixes,
  renderLocationSentence,
  generateCommunicationCandidateSentences,
  isNegationExpressionLabel,
  splitRefusalAndRequest,
  SUBJECT_PRONOUN_RE
} from '../../common/communicationSupport/phraseSuggestions';
import { resolveSupplementedExpressionChoices } from '../../common/communicationSupport/clarificationFollowups';
import {
  buildPartnerExpressionLoopState,
  evaluateClarificationHighlightSignal
} from '../../common/communicationSupport/expressionPipeline';
import {
  FEWER_CANDIDATES_LIMIT,
  segmentTextIntoShortPhrases
} from '../../common/communicationSupport/communicationMethodPreferences';
import {
  formatCardIndexBadge,
  formatClarificationCandidatesWechatText,
  formatSingleCandidateWechatText
} from '../../common/communicationSupport/communicationShare';
import { shareExpressionPhrase } from '../../common/communicationSupport/shareExpressionPhrase';

const MODAL_ONLY_SET = new Set([
  '要',
  '想',
  '想要',
  '需要',
  '是',
  '对了',
  '我',
  '现在',
  '现在要'
]);
const FUNCTION_WORDS = new Set(['在', '的', '了', '着']);
const CANNOT_FIND_CARD_RE = /^(?:找不到|找不到了|不见了)$/u;
const ABILITY_NEGATION_CARD_RE = /^(?:(?:我)?(?:说不出(?:话|来)?|表达不了|听不(?:懂|清)|看不(?:懂|清|见)|睡不着|拿不动|走不动|吃不下|喝不下|起不来|站不稳|呼吸不顺|喘不过气|透不过气|搵唔到|瞓唔[着著]))$/u;
const POTENTIAL_COMPLEMENT_VERB_RE = /^(?:找|听|看|睡|说|拿|走|站|坐|起|吃|喝|穿|脱|记|想|打|开)$/u;
const POTENTIAL_RESULT_COMPLEMENT_RE = /^(?:到|见|清|清楚|懂|明白|着|出|出来|动|下|了|开|起|起来|稳|好|上|进|过)$/u;
const PURE_DRINK_REQUEST_TOKEN_RE = /^(?:我|现在|要|想|想要|需要|请|帮我|在|的|了|着|水|温水|热水|冷水|凉水|凉白开|凉开水|常温水|冰水|冰开水|加冰水|冰镇水|开水|温开水|杯水|喝|喝水|口渴|渴|渴了|我渴了|我要喝水|我想喝水)$/u;
const SPILL_ACTION_RE = /^(?:洒了|洒|洒出来)$/u;
const COMPOUND_PAIN_SCALE_RE = /^(不疼|不痛|没有疼|有一点疼|有些疼|很疼|非常疼|说不清)$/;
const COMPOUND_NEGATED_PAIN_RE = /^(不疼|不痛|没有疼)$/;
const NON_NEGATION_BU_PREFIX_RE = /^(不舒服|我不舒服|不错)$/;

function filterNonComplementFunctionWords(labels) {
  return labels.filter((label, idx) => {
    if (!FUNCTION_WORDS.has(label)) return true;
    if ((label === '着' || label === '了') && labels[idx - 1] === '不') {
      return true;
    }
    return false;
  });
}

function extractPotentialOrAbilityNegationSentence(rawLabels) {
  const labels = rawLabels
    .map(label => String(label || '').trim())
    .filter(Boolean);
  if (!labels.length) return null;

  const hasSubject = SUBJECT_PRONOUN_RE.test(labels[0]);
  const subject = hasSubject ? labels[0] : '我';
  const rest = hasSubject ? labels.slice(1) : labels;

  // 1. [我?, 找不到/不见了, 物品] -> "我找不到眼镜"
  if (
    rest.length === 2 &&
    CANNOT_FIND_CARD_RE.test(rest[0]) &&
    !isNegationExpressionLabel(rest[1])
  ) {
    return {
      kind: 'cannot-find',
      subject,
      object: rest[1],
      base: `${subject}找不到${rest[1]}`
    };
  }

  // 2. [我?, 找, 不, (到)?, 物品] -> "我找不到眼镜" (E20)
  if (
    (rest.length === 3 &&
      rest[0] === '找' &&
      rest[1] === '不' &&
      !POTENTIAL_RESULT_COMPLEMENT_RE.test(rest[2]) &&
      !isNegationExpressionLabel(rest[2])) ||
    (rest.length === 4 &&
      rest[0] === '找' &&
      rest[1] === '不' &&
      rest[2] === '到' &&
      !isNegationExpressionLabel(rest[3]))
  ) {
    const object = rest[rest.length - 1];
    return {
      kind: 'cannot-find',
      subject,
      object,
      base: `${subject}找不到${object}`
    };
  }

  // 3. [我?, 动词, 不, 补语, (宾语)?] -> e.g. [我, 听, 不, 清] / [我, 睡, 不, 着]
  if (
    (rest.length === 3 || rest.length === 4) &&
    POTENTIAL_COMPLEMENT_VERB_RE.test(rest[0]) &&
    rest[1] === '不' &&
    POTENTIAL_RESULT_COMPLEMENT_RE.test(rest[2]) &&
    (rest.length === 3 || !isNegationExpressionLabel(rest[3]))
  ) {
    const prefix = hasSubject ? labels[0] : '';
    return {
      kind: 'ability-negation',
      base: `${prefix}${rest.join('')}`
    };
  }

  // 4. Single/subject + complete ability-negation card (e.g. [我, 听不清], [睡不着])
  if (rest.length === 1 && ABILITY_NEGATION_CARD_RE.test(rest[0])) {
    const card = rest[0];
    const base =
      hasSubject && !card.startsWith(labels[0]) ? `${labels[0]}${card}` : card;
    return {
      kind: 'ability-negation',
      base
    };
  }

  return null;
}

function normalizeNegationCore(seq) {
  const nonNegTokens = seq.filter(t => !isNegationExpressionLabel(t.label));
  const substantive = nonNegTokens.filter(t => !MODAL_ONLY_SET.has(t.label));
  const sourceList = substantive.length > 0 ? substantive : nonNegTokens;

  const cleanedParts = [];
  const previewTokens = [];
  sourceList.forEach(t => {
    let core = String(t.label || '').trim();
    if (!core || FUNCTION_WORDS.has(core)) return;
    const stripped = core
      .replace(
        /^(?:我现在|现在|请你|请先|请帮我|请|我要|我想|我需要|想要|需要|想|要|我)+/,
        ''
      )
      .trim();
    if (stripped) core = stripped;
    if (
      !core ||
      isNegationExpressionLabel(core) ||
      (substantive.length > 0 && MODAL_ONLY_SET.has(core))
    ) {
      return;
    }
    if (cleanedParts.some(existing => existing.includes(core))) return;
    const subsumedIdx = cleanedParts.findIndex(existing =>
      core.includes(existing)
    );
    if (subsumedIdx >= 0) {
      cleanedParts[subsumedIdx] = core;
      previewTokens[subsumedIdx] = { label: core, image: t.image };
    } else {
      cleanedParts.push(core);
      previewTokens.push({ label: core, image: t.image });
    }
  });

  if (
    cleanedParts.length === 2 &&
    cleanedParts[0] === '喝水' &&
    /水$/.test(cleanedParts[1])
  ) {
    return {
      target: '喝' + cleanedParts[1],
      isStative: false,
      tokens: [
        { label: '喝' + cleanedParts[1], image: previewTokens[1]?.image }
      ]
    };
  }

  const joined = cleanedParts.join('、') || '这个';
  const stativeRe = /^(痛|疼|不舒服|难受|饿|饿了|累|冷|太冷|热|太热|头疼|胸闷|肚子疼|头晕|想吐|害怕)$/;
  const isStative =
    cleanedParts.length === 1 && stativeRe.test(cleanedParts[0]);
  const stativeClean = isStative
    ? cleanedParts[0].replace(/了$/, '').replace(/^太/, '')
    : joined;
  return {
    target: isStative ? stativeClean : joined,
    isStative,
    tokens: previewTokens.length
      ? previewTokens.slice(0, 3)
      : [{ label: '这个', image: '' }]
  };
}

/**
 * Deduplicate full-sentence card prefixes (e.g. "我 + 要 + 我想上厕所" -> "我想上厕所。")
 * while preserving original negation & semantic differences.
 */
export function synthesizeNaturalBaseSentence(seq) {
  const items = (Array.isArray(seq) ? seq : []).filter(
    item => item && typeof item.label === 'string' && item.label.trim()
  );
  if (!items.length) return '';
  const rawLabels = items.map(item => item.label.trim());
  const clauses = splitRefusalAndRequest(rawLabels);
  if (clauses) return clauses.join('，') + '。';
  const potentialNeg = extractPotentialOrAbilityNegationSentence(rawLabels);
  if (potentialNeg) {
    return `${potentialNeg.base}。`;
  }
  const supplemented = resolveSupplementedExpressionChoices(items);
  if (
    supplemented &&
    !supplemented.needsPartnerChoice &&
    supplemented.localSentence
  ) {
    return supplemented.localSentence;
  }
  const labels = dedupeOverlappingLabelPrefixes(
    filterNonComplementFunctionWords(rawLabels)
  );
  if (!labels.length) return dedupeOverlappingLabelPrefixes(rawLabels).join('');

  if (
    labels.length === 2 &&
    !/^(我|你|他|她)/.test(labels[0]) &&
    COMPOUND_PAIN_SCALE_RE.test(labels[1])
  ) {
    const predicate = labels[1] === '说不清' ? '说不清有多疼' : labels[1];
    return `我${labels[0]}${predicate}。`;
  }

  const generated = generateCommunicationCandidateSentences(labels, 3);
  if (Array.isArray(generated) && generated[0]) {
    const first = generated[0];
    // Extra guard for prefix duplication on full-phrase cards ("我 + 要 + 我想上厕所")
    const deduped = first
      .replace(/^(?:我)+(我要|我想|我需要|我不|我痛|我饿)/, '$1')
      .replace(/^(?:我)?(?:要|想|想要|需要)+(我要|我想|我需要)/, '$1');
    return deduped;
  }
  return labels.join('') + '。';
}

export function buildCandidateSentenceBatch(seq, batch = 0, options = {}) {
  const fewerCandidates = Boolean(options && options.fewerCandidates);
  if (!fewerCandidates) {
    return buildRawCandidateSentenceBatch(seq, batch);
  }
  const normalizedBatch = Math.max(0, Number.isInteger(batch) ? batch : 0);
  const evenItems = buildRawCandidateSentenceBatch(seq, 0);
  const oddItems = buildRawCandidateSentenceBatch(seq, 1);
  const pool = [...evenItems, ...oddItems];
  if (!pool.length) return [];
  const pageSize = FEWER_CANDIDATES_LIMIT;
  const pageCount = Math.ceil(pool.length / pageSize);
  const pageIndex = normalizedBatch % pageCount;
  const start = pageIndex * pageSize;
  return pool.slice(start, start + pageSize).map((item, idx) => ({
    ...item,
    id: `cand-${normalizedBatch}-${idx + 1}`
  }));
}

// The proposed verb belongs in the comparison only. Saving, playback of
// selected cards, and history retain the exact input sequence in tokens.
function pictureAlternatives(items, batch, options) {
  const ordered = batch % 2 ? [...options].reverse() : options;
  return ordered.map(([text, pictureChoice], index) => ({
    id: 'cand-' + batch + '-' + (index + 1),
    text,
    tag: '可能意思 · 待澄清',
    tokens: items,
    pictureChoice
  }));
}

// Change the framing, never the symptom, timing or assistance requested.
function statementChoices(items, sentence, batch) {
  return (batch % 2 === 0
    ? ['', '我想说，', '请听我说，']
    : ['我想表达的是，', '请注意，']
  ).map((prefix, index) => ({
    id: 'cand-' + batch + '-' + (index + 1),
    text: prefix + sentence,
    tag: '保留原意',
    tokens: items
  }));
}

function buildRawCandidateSentenceBatch(seq, batch = 0) {
  const items = (Array.isArray(seq) ? seq : []).filter(
    item => item && typeof item.label === 'string' && item.label.trim()
  );
  if (!items.length) return [];

  const labels = items.map(t => t.label.trim());
  const joined = labels.join(' ');
  if (labels[0] === '停止') {
    const sequence = buildLocalActionSequence(labels);
    if (sequence?.choices) {
      const finish = { label: '做完', image: '/symbols/mulberry/finish.svg' };
      return pictureAlternatives(items, batch, [
        [sequence.choices[0], items],
        [sequence.choices[1], [finish, ...items.slice(1)]]
      ]);
    }
  }
  const clauses = splitRefusalAndRequest(labels);
  if (clauses) {
    const [refusal, request] = clauses;
    const sentence = refusal + '，' + request + '。';
    return (batch % 2 === 0
      ? [sentence, refusal + '。' + request + '。', '请听我说，' + sentence]
      : ['我想说的是，' + sentence, '请注意，' + sentence]
    ).map((text, index) => ({
      id: `cand-${batch}-${index + 1}`,
      text,
      tag: '保留两段原意',
      tokens: items
    }));
  }
  const compoundNegPain = items.find(t =>
    COMPOUND_NEGATED_PAIN_RE.test(t.label.trim())
  );
  const hasBareNeg = items.some(t => {
    const lbl = t.label.trim();
    if (NON_NEGATION_BU_PREFIX_RE.test(lbl) || COMPOUND_NEGATED_PAIN_RE.test(lbl)) {
      return false;
    }
    return isNegationExpressionLabel(lbl);
  });
  const coreTokens = items
    .filter((t, idx) => {
      const label = t.label.trim();
      if (!FUNCTION_WORDS.has(label)) return true;
      return (label === '着' || label === '了') && labels[idx - 1] === '不';
    })
    .slice(0, 4)
    .map(t => ({ id: t.id, label: t.label.trim(), image: t.image }));

  const potentialNeg = extractPotentialOrAbilityNegationSentence(labels);
  if (potentialNeg) {
    if (potentialNeg.kind === 'cannot-find') {
      const { object, base } = potentialNeg;
      return batch % 2 === 0
        ? [
            {
              id: `cand-${batch}-1`,
              text: `${base}。`,
              tag: '保留否定原意',
              tokens: coreTokens
            },
            {
              id: `cand-${batch}-2`,
              text: `${base}，麻烦帮我找一下。`,
              tag: '请人帮找',
              tokens: coreTokens
            },
            {
              id: `cand-${batch}-3`,
              text: `我没看到${object}，请问放在哪里了？`,
              tag: '询问位置',
              tokens: coreTokens
            }
          ]
        : [
            {
              id: `cand-${batch}-1`,
              text: `我的${object}不见了，麻烦帮我看看。`,
              tag: '请求协助',
              tokens: coreTokens
            },
            {
              id: `cand-${batch}-2`,
              text: `现在找不到${object}，请帮我找找。`,
              tag: '补充说明',
              tokens: coreTokens
            }
          ];
    }

    const { base } = potentialNeg;
    const barePredicate = base.replace(/^我/, '');
    return batch % 2 === 0
      ? [
          {
            id: `cand-${batch}-1`,
            text: `${base}。`,
            tag: '保留否定原意',
            tokens: coreTokens
          },
          {
            id: `cand-${batch}-2`,
            text: `${base}，麻烦帮帮我。`,
            tag: '请求协助',
            tokens: coreTokens
          },
          {
            id: `cand-${batch}-3`,
            text: `不好意思，${base}，请慢一点。`,
            tag: '补充说明',
            tokens: coreTokens
          }
        ]
      : [
          {
            id: `cand-${batch}-1`,
            text: `我现在${barePredicate}，请稍等一下。`,
            tag: '状态说明',
            tokens: coreTokens
          },
          {
            id: `cand-${batch}-2`,
            text: `${base}，需要你帮我一下。`,
            tag: '请求配合',
            tokens: coreTokens
          }
        ];
  }

  if (compoundNegPain && !hasBareNeg) {
    const subjectParts = labels.filter(
      lbl => !COMPOUND_NEGATED_PAIN_RE.test(lbl) && lbl !== '我'
    );
    const bodyTarget = subjectParts.join('');
    const negWord = compoundNegPain.label.trim();
    const directText = bodyTarget
      ? `我${bodyTarget}${negWord}。`
      : `我现在${negWord}。`;
    return batch % 2 === 0
      ? [
          {
            id: `cand-${batch}-1`,
            text: directText,
            tag: '保留否定原意',
            tokens: coreTokens
          },
          {
            id: `cand-${batch}-2`,
            text: bodyTarget
              ? `我现在${bodyTarget}${negWord}，不用担心。`
              : `我现在${negWord}，不用担心。`,
            tag: '状态说明',
            tokens: coreTokens
          },
          {
            id: `cand-${batch}-3`,
            text: bodyTarget
              ? `不是${bodyTarget}疼，我是别的地方需要帮忙。`
              : '不是疼，我是别的方面需要帮忙。',
            tag: '排除纠偏',
            tokens: coreTokens
          }
        ]
      : [
          {
            id: `cand-${batch}-1`,
            text: bodyTarget
              ? `我已经${bodyTarget}${negWord}了，先休息一下。`
              : `我已经${negWord}了，先休息一下。`,
            tag: '舒缓报安',
            tokens: coreTokens
          },
          {
            id: `cand-${batch}-2`,
            text: directText,
            tag: '简短清晰',
            tokens: coreTokens
          }
        ];
  }

  const hasNeg = hasBareNeg;
  if (hasNeg) {
    const negCard = items.find(t => isNegationExpressionLabel(t.label.trim()));
    const negInfo = normalizeNegationCore(items);
    const target = negInfo.target;
    // Do not soften an explicit refusal into a request to try again later.
    const refusalIndex = labels[0] === '我' ? 1 : 0;
    const afterRefusal = refusalIndex + (labels[refusalIndex] === '不' ? 2 : 1);
    const objectLabels = labels.slice(afterRefusal);
    if (
      labels.slice(refusalIndex, afterRefusal).join('') === '不要' &&
      objectLabels.length &&
      !negInfo.isStative &&
      !objectLabels.some(isNegationExpressionLabel)
    ) {
      // A trailing modal is unfinished. Keep it visible, without inventing
      // a second object or letting normalization swallow the last card.
      const object = MODAL_ONLY_SET.has(labels[labels.length - 1])
        ? objectLabels.join('')
        : target.replace(/^(喝|吃)、/u, '$1');
      const subject = refusalIndex ? '我' : '';
      return statementChoices(items, subject + '不要' + object + '。', batch);
    }
    const negTokens = [
      { label: negCard?.label || '不', image: negCard?.image || '' },
      ...negInfo.tokens
    ];
    if (negInfo.isStative) {
      return batch % 2 === 0
        ? [
            {
              id: `cand-${batch}-1`,
              text: `我现在不${target}，不用担心。`,
              tag: '保留否定原意',
              tokens: negTokens
            },
            {
              id: `cand-${batch}-2`,
              text: `不是${target}，我是别的地方需要帮忙。`,
              tag: '排除纠偏',
              tokens: negTokens
            },
            {
              id: `cand-${batch}-3`,
              text: `刚才那个不对，我并不是${target}。`,
              tag: '澄清否认',
              tokens: negTokens
            }
          ]
        : [
            {
              id: `cand-${batch}-1`,
              text: `我已经不${target}了，先休息一下。`,
              tag: '状态说明',
              tokens: negTokens
            },
            {
              id: `cand-${batch}-2`,
              text: `不是说${target}，请换个问题问我。`,
              tag: '换个说法',
              tokens: negTokens
            }
          ];
    }
    return batch % 2 === 0
      ? [
          {
            id: `cand-${batch}-1`,
            text: `我现在不要${target}，谢谢。`,
            tag: '保留否定原意',
            tokens: negTokens
          },
          {
            id: `cand-${batch}-2`,
            text: `先不用${target}，等会儿再说。`,
            tag: '温和婉拒',
            tokens: negTokens
          },
          {
            id: `cand-${batch}-3`,
            text: `不是${target}，我想要别的。`,
            tag: '排除纠偏',
            tokens: negTokens
          }
        ]
      : [
          {
            id: `cand-${batch}-1`,
            text: `不需要${target}，请先停一下。`,
            tag: '简短清晰',
            tokens: negTokens
          },
          {
            id: `cand-${batch}-2`,
            text: `这个不对，我不想${target}。`,
            tag: '直接否定',
            tokens: negTokens
          }
        ];
  }

  const highlightSignal = evaluateClarificationHighlightSignal(items);
  if (highlightSignal.reason === 'verbless-pair') {
    // Use the same resolved location grammar as the partner expression loop.
    const localSentence = renderLocationSentence(labels, items[0].personId);
    if (localSentence) {
      return (batch % 2 === 0
        ? ['', '我想说，', '请听我说，']
        : ['我想表达的是，', '请注意，']
      ).map((prefix, index) => ({
        id: `cand-${batch}-${index + 1}`,
        text: prefix + localSentence,
        tag: '地点表达',
        tokens: coreTokens
      }));
    }
    const cleanJoined = coreTokens.map(t => t.label).join('、');
    const isPhonePair =
      labels.length === 2 &&
      labels[0] === '我' &&
      /^(?:手机|手機|智能手机|智能手機|iPhone)$/iu.test(labels[1]);
    if (isPhonePair) {
      const { reviewedOutputsBySentence } = buildPartnerExpressionLoopState(
        items, { localOnly: true }
      );
      if (reviewedOutputsBySentence) {
        return pictureAlternatives(items, batch, Object.entries(reviewedOutputsBySentence));
      }
    }
    const reviewedChoices = isPhonePair
      ? ['我拿手机。', '我打电话。']
      : buildExpressionClarificationChoices(labels);
    const pendingTag = '可能意思 · 待澄清';

    if (reviewedChoices.length >= 2) {
      return batch % 2 === 0
        ? [
            {
              id: `cand-${batch}-1`,
              text: reviewedChoices[0],
              tag: pendingTag,
              tokens: coreTokens
            },
            {
              id: `cand-${batch}-2`,
              text: reviewedChoices[1],
              tag: pendingTag,
              tokens: coreTokens
            },
            {
              id: `cand-${batch}-3`,
              text: `请和我一起核对「${cleanJoined}」的意思。`,
              tag: pendingTag,
              tokens: coreTokens
            }
          ]
        : [
            {
              id: `cand-${batch}-1`,
              text: reviewedChoices[1],
              tag: pendingTag,
              tokens: coreTokens
            },
            {
              id: `cand-${batch}-2`,
              text: reviewedChoices[0],
              tag: pendingTag,
              tokens: coreTokens
            }
          ];
    }

    const firstGuess =
      labels.length === 2 && labels[0] === '我'
        ? `我想要${labels[1]}。`
        : `请看看「${cleanJoined}」。`;
    const secondGuess =
      labels.length === 2 && labels[0] === '我'
        ? `请把${labels[1]}递给我。`
        : `我想说关于「${cleanJoined}」的事。`;
    return batch % 2 === 0
      ? [
          {
            id: `cand-${batch}-1`,
            text: firstGuess,
            tag: pendingTag,
            tokens: coreTokens
          },
          {
            id: `cand-${batch}-2`,
            text: secondGuess,
            tag: pendingTag,
            tokens: coreTokens
          },
          {
            id: `cand-${batch}-3`,
            text: `请和我一起核对「${cleanJoined}」的意思。`,
            tag: pendingTag,
            tokens: coreTokens
          }
        ]
      : [
          {
            id: `cand-${batch}-1`,
            text: `我指的是「${cleanJoined}」。`,
            tag: pendingTag,
            tokens: coreTokens
          },
          {
            id: `cand-${batch}-2`,
            text: `请看看我选的「${cleanJoined}」。`,
            tag: pendingTag,
            tokens: coreTokens
          }
        ];
  }

  if (labels.some(label => SPILL_ACTION_RE.test(label))) {
    const base = synthesizeNaturalBaseSentence(items).replace(/[。！？]+$/, '');
    return batch % 2 === 0
      ? [
          {
            id: `cand-${batch}-1`,
            text: `${base}。`,
            tag: '自然整理',
            tokens: coreTokens
          },
          {
            id: `cand-${batch}-2`,
            text: `${base}，麻烦帮我擦一下。`,
            tag: '请求协助',
            tokens: coreTokens
          },
          {
            id: `cand-${batch}-3`,
            text: `小心，${base}。`,
            tag: '提醒注意',
            tokens: coreTokens
          }
        ]
      : [
          {
            id: `cand-${batch}-1`,
            text: `麻烦帮我清理一下，${base}。`,
            tag: '清理协助',
            tokens: coreTokens
          },
          {
            id: `cand-${batch}-2`,
            text: `不好意思，${base}。`,
            tag: '温和说明',
            tokens: coreTokens
          }
        ];
  }

  const isPureDrinkRequest =
    labels.some(label => /水|喝|渴/u.test(label)) &&
    labels.every(label => PURE_DRINK_REQUEST_TOKEN_RE.test(label));
  if (/厕所|洗手间/.test(joined)) {
    // Normalize the desire prefix without replacing an explicit request for help.
    const { localSentence } = buildPartnerExpressionChoices(items);
    return statementChoices(items, localSentence, batch);
  }

  // The short picture preview is not the source for a complete utterance.
  // Preserve the selected temperature, amount and any second action.
  if (
    isPureDrinkRequest ||
    /痛|疼|不舒服|胸闷|头晕/.test(joined) ||
    coreTokens.length < items.length
  ) {
    return statementChoices(items, synthesizeNaturalBaseSentence(items), batch);
  }

  const base = synthesizeNaturalBaseSentence(items).replace(/[。！？]+$/, '');
  const cleanJoined = coreTokens.map(t => t.label).join('、');
  return batch % 2 === 0
    ? [
        {
          id: `cand-${batch}-1`,
          text: `${base}。`,
          tag: '自然整理',
          tokens: coreTokens
        },
        {
          id: `cand-${batch}-2`,
          text: `麻烦帮我一下：${base}。`,
          tag: '礼貌完整',
          tokens: coreTokens
        },
        {
          id: `cand-${batch}-3`,
          text: `我需要「${cleanJoined}」，可以吗？`,
          tag: '确认问句',
          tokens: coreTokens
        }
      ]
    : [
        {
          id: `cand-${batch}-1`,
          text: `我现在想表达：${base}。`,
          tag: '清晰直接',
          tokens: coreTokens
        },
        {
          id: `cand-${batch}-2`,
          text: `请看看我选的「${cleanJoined}」。`,
          tag: '配合看图',
          tokens: coreTokens
        }
      ];
}

export default function CandidateSentencesDialog({
  open,
  suspended,
  symbols,
  candidates,
  confirmedId,
  rejected,
  highlightClarification = false,
  clarificationReason = null,
  clarificationHint = '',
  auditionId,
  isSpeaking,
  isScannerActive,
  autoReadEnabled,
  shortPhraseSegmentation,
  countdownSec,
  totalCountdownSec,
  getSavedScrollTop,
  onScrollPositionChange,
  onClose,
  onEmergency,
  onRefreshBatch,
  onToggleAutoRead,
  onStartAutoCountdown,
  onCancelAutoCountdown,
  onAuditionCandidate,
  onConfirmCandidate,
  onOverturnConfirmation,
  onShowCandidatePaged,
  onSaveConfirmedPhrase,
  onSpeakConfirmed,
  onStopSpeech,
  onRejectAll,
  onUndoReject,
  onEscalateClarify
}) {
  const [picked, setPicked] = useState(null);
  const [wechatCopyNotice, setWechatCopyNotice] = useState('');
  useEffect(() => {
    setPicked(null);
    setWechatCopyNotice('');
  }, [open, rejected, confirmedId]);

  const handleCopyWechatText = async mode => {
    const selectedItem =
      lockedItem ||
      candidates.find(item => item.id === picked) ||
      candidates[0] ||
      null;
    const text =
      mode === 'clarify'
        ? formatClarificationCandidatesWechatText(symbols, candidates)
        : formatSingleCandidateWechatText(selectedItem && selectedItem.text);
    if (!text) return;
    const result = await shareExpressionPhrase(text, {
      preferDesktopClipboard: true
    });
    setWechatCopyNotice(
      (result && result.message) || '已尝试复制纯文字，可去微信粘贴发送。'
    );
  };

  const restoreScrollOnMount = useCallback(
    node => {
      if (node) node.scrollTop = getSavedScrollTop?.() || 0;
    },
    [getSavedScrollTop]
  );

  const handleDialogKeyDown = event =>
    handleDialogInput(event, {
      isSpeaking,
      isScannerActive,
      onBack: onClose,
      onStop: onStopSpeech,
      onReject: !confirmedId && !rejected ? onRejectAll : undefined
    });

  if (!open) return null;

  const lockedItem = candidates.find(item => item.id === confirmedId) || null;
  const isSpeakingNonAudition = Boolean(isSpeaking && !auditionId && onStopSpeech);
  const showClarifyRecommendation = Boolean(
    highlightClarification && !confirmedId && !rejected
  );
  const pct =
    totalCountdownSec > 0
      ? Math.max(0, Math.round((countdownSec / totalCountdownSec) * 100))
      : 0;

  return (
    <Dialog
      {...instantBoardDialog}
      fullScreen
      open={!suspended}
      keepMounted
      onClose={onClose}
      aria-labelledby="expression-candidates-title"
      className="ExpressImeOverlayDialog"
      disableEscapeKeyDown
      onKeyDown={handleDialogKeyDown}
    >
      <div className="ExpressImeCandPage">
        <header className="ExpressImeFullscreen__head">
          <button
            type="button"
            className="ExpressImeTopBtn"
            onClick={onClose}
            aria-label="返回"
          >
            <ExpressImeIcon kind="back" size={18} />
            <span>返回</span>
          </button>
          <strong
            id="expression-candidates-title"
            className="ExpressImeFullscreen__title"
          >
            <ExpressImeIcon kind="spark" size={20} />
            <span>整理成一句话</span>
          </strong>
          <button
            type="button"
            className="ExpressImeTopBtn ExpressImeTopBtn--accent"
            onClick={onRefreshBatch}
            aria-label="换一批候选句"
          >
            <ExpressImeIcon kind="refresh" size={18} />
            <span>换一批</span>
          </button>
          {onEmergency && (
            <button
              type="button"
              className="ExpressImeTopBtn ExpressImeTopBtn--sos"
              aria-label="紧急求助"
              onClick={onEmergency}
            >
              <ExpressImeIcon kind="sosBell" size={20} />
              <span>求助</span>
            </button>
          )}
        </header>

        {isSpeakingNonAudition && (
          <div className="ExpressImeSpeechStopBar" role="status" aria-live="polite">
            <span className="ExpressImeSpeechStopBar__status">
              <ExpressImeIcon kind="speak" size={18} />
              <span>正在播报</span>
            </span>
            <button
              type="button"
              className="ExpressImeSpeechStopBtn"
              aria-label="停止播报"
              onClick={onStopSpeech}
            >
              <ExpressImeIcon kind="stop" size={18} />
              <span>停止播报</span>
            </button>
          </div>
        )}

        <div
          ref={restoreScrollOnMount}
          className="ExpressImeCandMain"
          onScroll={event => {
            if (onScrollPositionChange) {
              onScrollPositionChange(event.currentTarget.scrollTop);
            }
          }}
        >
          <div
            className="ExpressImeCandOrigStrip"
            aria-label="本人原选图卡序列"
          >
            <span className="ExpressImeSecTitle">
              <ExpressImeIcon kind="lock" size={16} />
              <span>本人原选图卡（原意锁定保留）</span>
            </span>
            <div className="ExpressImeCandOrigChips">
              {symbols.map((tk, idx) => (
                <React.Fragment key={`${tk.id || tk.label}-${idx}`}>
                  {idx > 0 && (
                    <span className="ExpressImeSeqArrow" aria-hidden="true">
                      →
                    </span>
                  )}
                  <span className="ExpressImeOrigChip">
                    {tk.image ? (
                      <img src={tk.image} alt="" />
                    ) : (
                      <ExpressImeIcon kind="textCard" size={22} />
                    )}
                    <span>{tk.label}</span>
                  </span>
                </React.Fragment>
              ))}
            </div>
          </div>

          <section
            className="ExpressImeAutoReadBox"
            aria-label="亲选图卡自动朗读设置"
          >
            <div className="ExpressImeSecTitle ExpressImeSecTitle--blue">
              <ExpressImeIcon kind="clock" size={18} />
              <span>亲选图卡自动朗读（默认关闭 · 只读本人选的卡）</span>
            </div>
            <div className="ExpressImeAutoReadBtns">
              <button
                type="button"
                className="ExpressImeAutoReadToggle"
                aria-pressed={Boolean(autoReadEnabled)}
                onClick={onToggleAutoRead}
              >
                <ExpressImeIcon kind="speak" size={18} />
                <span>
                  {autoReadEnabled ? '自动朗读：已开启' : '自动朗读：已关闭'}
                </span>
              </button>
              <button
                type="button"
                className="ExpressImeAutoReadToggle"
                onClick={onStartAutoCountdown}
              >
                <ExpressImeIcon kind="play" size={18} />
                <span>{`${totalCountdownSec} 秒倒计时朗读`}</span>
              </button>
            </div>

            {countdownSec > 0 && (
              <div
                className="ExpressImeCountdownBar"
                role="status"
                aria-live="polite"
              >
                <div className="ExpressImeCountdownInfo">
                  <span className="ExpressImeCountdownText">
                    <ExpressImeIcon kind="clock" size={16} />
                    <span>
                      {`${countdownSec} 秒后朗读本人亲选图卡（不读未确认候选句）`}
                    </span>
                  </span>
                  <div className="ExpressImeCountdownTrack" aria-hidden="true">
                    <div
                      className="ExpressImeCountdownFill"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  className="ExpressImeCountdownStop"
                  onClick={onCancelAutoCountdown}
                  aria-label="取消自动朗读倒计时"
                >
                  <ExpressImeIcon kind="stop" size={18} />
                  <span>取消</span>
                </button>
              </div>
            )}
          </section>

          {lockedItem && (
            <section
              className="ExpressImeConfirmedBox"
              aria-label="已锁定确认句"
            >
              <div className="ExpressImeConfirmedTop" role="status">
                <ExpressImeIcon kind="check" size={34} />
                <div>
                  <strong>{`TA 已锁定：${lockedItem.text}`}</strong>
                  <small>
                    仅本人点击锁定 · 随时可重播、全屏给TA看、收藏或改口
                  </small>
                </div>
              </div>
              <div className="ExpressImeConfirmedGrid">
                <button
                  type="button"
                  className={
                    isSpeakingNonAudition
                      ? 'ExpressImeModalBtn ExpressImeModalBtn--speaking'
                      : 'ExpressImeModalBtn ExpressImeModalBtn--primary'
                  }
                  onClick={() =>
                    isSpeakingNonAudition
                      ? onStopSpeech()
                      : onSpeakConfirmed(lockedItem)
                  }
                >
                  <ExpressImeIcon
                    kind={isSpeakingNonAudition ? 'stop' : 'speak'}
                    size={20}
                  />
                  <span>{isSpeakingNonAudition ? '停止播报' : '播报这句'}</span>
                </button>
                <button
                  type="button"
                  className="ExpressImeModalBtn ExpressImeModalBtn--clarify"
                  onClick={() => {
                    const idx = candidates.findIndex(
                      c => c.id === lockedItem.id
                    );
                    onShowCandidatePaged(Math.max(0, idx));
                  }}
                >
                  <ExpressImeIcon kind="fullShow" size={20} />
                  <span>全屏给TA看</span>
                </button>
                <button
                  type="button"
                  className="ExpressImeModalBtn"
                  onClick={() => onSaveConfirmedPhrase(lockedItem)}
                >
                  <ExpressImeIcon kind="star" size={20} />
                  <span>收藏常用句</span>
                </button>
                <button
                  type="button"
                  className="ExpressImeOverturnBtn"
                  onClick={onOverturnConfirmation}
                >
                  <ExpressImeIcon kind="undo" size={20} />
                  <span>改口 / 撤回</span>
                </button>
              </div>
            </section>
          )}

          {rejected ? (
            <section
              className="ExpressImeRejectedBox"
              aria-label="已拒绝本组候选"
            >
              <strong className="ExpressImeHintLine" role="status">
                <ExpressImeIcon kind="noCircle" size={20} />
                <span>已拒绝这组候选句（原选图卡完整保留）</span>
              </strong>
              <div className="ExpressImeConfirmedGrid">
                <button
                  type="button"
                  className="ExpressImeModalBtn"
                  onClick={onUndoReject}
                >
                  <ExpressImeIcon kind="undo" size={20} />
                  <span>撤销拒绝</span>
                </button>
                <button
                  type="button"
                  className="ExpressImeModalBtn ExpressImeModalBtn--clarify"
                  onClick={onEscalateClarify}
                >
                  <ExpressImeIcon kind="clarifyDual" size={20} />
                  <span>一起澄清</span>
                </button>
              </div>
            </section>
          ) : (
            <>
              {showClarifyRecommendation && (
                <div
                  role="status"
                  className="ExpressImeClarifyNotice"
                  data-clarify-highlighted="true"
                >
                  <ExpressImeIcon kind="clarifyDual" size={18} />
                  <span>
                    {clarificationHint ||
                      '建议先点下方「一起澄清」核对真实意思'}
                  </span>
                </div>
              )}
              <div
                className="ExpressImeCandList"
                aria-label="自然中文候选句列表"
              >
                {candidates.map((item, idx) => {
                  const isLocked = confirmedId === item.id;
                  const isAuditioning = isSpeaking && auditionId === item.id;
                  const chosen = picked === item.id || isLocked;
                  const pending = !isLocked && (
                    clarificationReason === 'verbless-pair' || item.tag === '可能意思 · 待澄清'
                  );
                  const tag = pending ? '可能意思 · 待澄清'
                    : isLocked && item.tag === '可能意思 · 待澄清' ? '已确认' : item.tag;
                  const Strip = item.pictureChoice ? 'button' : 'div';
                  const pickProps = item.pictureChoice ? {
                    type: 'button',
                    'aria-label': item.text,
                    'aria-pressed': chosen,
                    disabled: Boolean(confirmedId),
                    onClick: () => setPicked(item.id)
                  } : {};
                  const pictures = candidatePicturePreview(item, symbols);
                  return (
                    <article
                      key={item.id}
                      className={
                        isLocked
                          ? 'ExpressImeCandCard is-confirmed'
                          : 'ExpressImeCandCard'
                      }
                    >
                      <Strip
                        className={item.pictureChoice
                          ? 'ExpressImeCandOrigChips ExpressImeCandChoice'
                          : 'ExpressImeCandOrigChips'}
                        {...pickProps}
                      >
                        {pictures.map((tk, tIdx) => (
                          <React.Fragment key={`${tk.label}-${tIdx}`}>
                            {tIdx > 0 && (
                              <span
                                className="ExpressImeSeqArrow"
                                aria-hidden="true"
                              >
                                →
                              </span>
                            )}
                            <span className="ExpressImeOrigChip ExpressImeCandidatePicture">
                              <PatientPictogram image={tk.image} label={tk.label} kind={tk.kind} size={40} />
                              <span>{tk.label}</span>
                            </span>
                          </React.Fragment>
                        ))}
                        {item.pictureChoice && chosen && (
                          <ExpressImeIcon kind="check" size={26} />
                        )}
                      </Strip>
                      {pictures.some(picture => picture.needsPartner) && (
                        <span className="ExpressImeStatusLine">有未图示的词，请伙伴用实物或动作核对</span>
                      )}
                      <div
                        className="ExpressImeCandText"
                        data-short-segmented={
                          shortPhraseSegmentation ? 'true' : undefined
                        }
                      >
                        {(() => {
                          if (!shortPhraseSegmentation) return item.text;
                          const split = segmentTextIntoShortPhrases(item.text);
                          if (!split.isSegmented) return item.text;
                          return split.segments.map((seg, sIdx) => (
                            <span
                              key={`${item.id}-seg-${sIdx}`}
                              className="ExpressImeShortSegment"
                              data-short-segment="true"
                            >
                              {seg}
                            </span>
                          ));
                        })()}
                      </div>
                      <div className="ExpressImeCandMeta">
                        <ExpressImeIcon
                          kind={isLocked ? 'check' : 'clock'}
                          size={15}
                        />
                        <span>
                          {`${formatCardIndexBadge(idx)} 候选 ${idx + 1} · `}
                          <strong
                            className={pending
                              ? 'ExpressImeCandTag is-pending-clarify'
                              : 'ExpressImeCandTag'}
                            data-candidate-tag={tag}
                          >
                            {tag}
                          </strong>
                          {` · ${
                            isLocked
                              ? 'TA 本人已确认'
                              : item.pictureChoice && !chosen
                              ? '先点选上面的图，再确认'
                              : '试听不锁定，点「就是这句」才确认'
                          }`}
                        </span>
                      </div>
                      <div className="ExpressImeCandActs">
                        <button
                          type="button"
                          className={
                            isAuditioning
                              ? 'ExpressImeCandAct ExpressImeCandAct--speaking'
                              : 'ExpressImeCandAct'
                          }
                          onClick={() => onAuditionCandidate(item)}
                        >
                          <ExpressImeIcon
                            kind={isAuditioning ? 'stop' : 'speak'}
                            size={20}
                          />
                          <span>{isAuditioning ? '停止' : '试听'}</span>
                        </button>
                        <button
                          type="button"
                          className="ExpressImeCandAct ExpressImeCandAct--yes"
                          disabled={isLocked || (Boolean(item.pictureChoice) && !chosen)}
                          onClick={() => onConfirmCandidate(item.id)}
                        >
                          <ExpressImeIcon kind="check" size={20} />
                          <span>{isLocked ? '已确认' : '就是这句'}</span>
                        </button>
                        <button
                          type="button"
                          className="ExpressImeCandAct ExpressImeCandAct--show"
                          onClick={() => onShowCandidatePaged(idx)}
                        >
                          <ExpressImeIcon kind="pagedSentence" size={20} />
                          <span>逐句看</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div className="ExpressImeConfirmedGrid">
                <button
                  type="button"
                  data-testid="candidate-dialog-copy-single"
                  className="ExpressImeModalBtn"
                  onClick={() => handleCopyWechatText('single')}
                >
                  <ExpressImeIcon kind="shareUp" size={20} />
                  <span>复制这句文字</span>
                </button>
                <button
                  type="button"
                  data-testid="candidate-dialog-copy-clarify"
                  className="ExpressImeModalBtn"
                  onClick={() => handleCopyWechatText('clarify')}
                >
                  <ExpressImeIcon kind="savedPhrases" size={20} />
                  <span>复制候选给家属核对</span>
                </button>
              </div>
              {wechatCopyNotice && (
                <p className="ExpressImeStatusLine" role="status">
                  {wechatCopyNotice}
                </p>
              )}

              <div className="ExpressImeConfirmedGrid">
                <button
                  type="button"
                  className="ExpressImeModalBtn ExpressImeModalBtn--wrong"
                  onClick={onRejectAll}
                >
                  <ExpressImeIcon kind="noCircle" size={20} />
                  <span>都不是（拒绝）</span>
                </button>
                <button
                  type="button"
                  className="ExpressImeModalBtn"
                  onClick={onRefreshBatch}
                >
                  <ExpressImeIcon kind="refresh" size={20} />
                  <span>换一批说法</span>
                </button>
              </div>
            </>
          )}

          <button
            type="button"
            className={
              showClarifyRecommendation
                ? 'ExpressImeModalBtn ExpressImeModalBtn--clarifyPrimary is-recommended'
                : 'ExpressImeModalBtn ExpressImeModalBtn--clarifyPrimary'
            }
            data-clarify-highlighted={
              showClarifyRecommendation ? 'true' : undefined
            }
            onClick={onEscalateClarify}
          >
            <ExpressImeIcon kind="clarifyDual" size={20} />
            <span>还是不对？进「一起澄清」双人专页</span>
            {showClarifyRecommendation && (
              <small className="ExpressImeClarifyBadge">建议先核对</small>
            )}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

CandidateSentencesDialog.propTypes = {
  open: PropTypes.bool,
  suspended: PropTypes.bool,
  symbols: PropTypes.arrayOf(PropTypes.object),
  candidates: PropTypes.arrayOf(PropTypes.object),
  confirmedId: PropTypes.string,
  rejected: PropTypes.bool,
  highlightClarification: PropTypes.bool,
  clarificationReason: PropTypes.string,
  clarificationHint: PropTypes.string,
  auditionId: PropTypes.string,
  isSpeaking: PropTypes.bool,
  isScannerActive: PropTypes.bool,
  autoReadEnabled: PropTypes.bool,
  shortPhraseSegmentation: PropTypes.bool,
  countdownSec: PropTypes.number,
  totalCountdownSec: PropTypes.number,
  getSavedScrollTop: PropTypes.func,
  onScrollPositionChange: PropTypes.func,
  onEmergency: PropTypes.func,
  onClose: PropTypes.func.isRequired,
  onRefreshBatch: PropTypes.func.isRequired,
  onToggleAutoRead: PropTypes.func.isRequired,
  onStartAutoCountdown: PropTypes.func.isRequired,
  onCancelAutoCountdown: PropTypes.func.isRequired,
  onAuditionCandidate: PropTypes.func.isRequired,
  onConfirmCandidate: PropTypes.func.isRequired,
  onOverturnConfirmation: PropTypes.func.isRequired,
  onShowCandidatePaged: PropTypes.func.isRequired,
  onSaveConfirmedPhrase: PropTypes.func.isRequired,
  onSpeakConfirmed: PropTypes.func.isRequired,
  onStopSpeech: PropTypes.func,
  onRejectAll: PropTypes.func.isRequired,
  onUndoReject: PropTypes.func.isRequired,
  onEscalateClarify: PropTypes.func.isRequired
};

CandidateSentencesDialog.defaultProps = {
  open: false,
  suspended: false,
  symbols: [],
  candidates: [],
  confirmedId: null,
  rejected: false,
  auditionId: null,
  isSpeaking: false,
  isScannerActive: false,
  autoReadEnabled: false,
  shortPhraseSegmentation: false,
  countdownSec: 0,
  totalCountdownSec: 5,
  onStopSpeech: null,

  onScrollPositionChange: null
};
