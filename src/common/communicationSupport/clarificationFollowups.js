import {
  buildReceiverHistoryEntry,
  buildReceiverLoopState,
  buildReceiverOutputPreview
} from './receiverPipeline';
import {
  getLocalPictogramCandidates,
  isPictogramSemanticMatchAllowed
} from './pictogramSemantics';
import {
  DROP_ACTION_TOKEN_RE,
  classifyDropSubjectFromItems,
  hasEquivalentReceiverPicture,
  isCupDropPicture,
  isGenericDropPicture,
  isGrammaticalFunctionWord,
  isReceiverPunctuation
} from './receiverContract';
import { buildCommunicationTileCatalog } from './symbolMatching';
import { findChineseCommunicationEntry } from './chineseLexicon';
import { isPrivatePerson } from './personalPeople';

export const EXPRESSION_CLARIFICATION_FOLLOWUP = 'clarification-followup';

const DRINKABLE = /^(水|温水|开水|温开水|凉水|茶|咖啡|牛奶|豆浆|果汁|橙汁|苹果汁|汤)$/u;
const EDIBLE = /^(鸡蛋|苹果|香蕉|面包|米饭|面条|饼干|馒头|包子|橙子|葡萄|鱼|肉|蔬菜|水果)$/u;
const TRANSFERABLE = /^(杯子|水杯|茶杯|咖啡杯|玻璃杯|保温杯|马克杯|塑料杯|纸杯|勺子|碗|盘子|书|眼镜|钥匙|手机|耳机|毛巾|瓶子|牙刷|纸巾|笔)$/u;
const CUP_OBJECT_WORDS = /^(杯子|水杯|茶杯|咖啡杯|玻璃杯|保温杯|马克杯|塑料杯|纸杯|空杯)$/u;
const SPILL_WORDS = /^(洒了|洒|洒出来)$/u;
const DROP_WORDS = /^(掉了|掉|掉下来|掉落)$/u;
const CANNOT_FIND_WORDS = /^(找不到|找不到了|不见了|丢了)$/u;
const COLD_WATER_WORDS = /^(冷水|凉水|冰水)$/u;
const HOT_WATER_WORDS = /^(热水|开水)$/u;
const NEGATION_WORDS = /^(不|不要)$/u;
const DESIRE_WORDS = /^(想|要|想要|需要)$/u;
const TOILET_MEANINGS = ['要上厕所', '需要卫生纸'];
const TOILET_TIMING_MEANINGS = ['现在要上厕所', '可以等一下再上厕所'];
const TOILET_TIMING_QUESTION = `${TOILET_TIMING_MEANINGS.join('，还是')}？`;
const REPLY_SHELL_PREFIX = /^(?:你是说|你是不是|是不是|你是|是|那)/u;
const REPLY_TRAILING_PARTICLES = /(?:吗|么|呢|吧|啊|呀)+$/u;
const REPLY_IGNORED_WORDS = new Set(['吧', '啊', '呀', '吗', '么', '呢']);
const TRANSFER_VERBS = /^(?:递给|送给|交给|拿给|传给|给|递)$/u;
const UNKNOWN_PERSON_WORDS = /^(?:谁|别人|他人|某人|有人|那个人|这个人|大家|人|人物|家人|朋友|同学)$/u;
const SINGULAR_PERSONAL_PRONOUNS = /^(?:我|你|他|她)$/u;
const KNOWN_PERSON_ROLES = /^(?:爸爸|妈妈|爷爷|奶奶|外公|外婆|哥哥|姐姐|弟弟|妹妹|儿子|女儿|丈夫|妻子|老公|老婆|老师|医生|护士|语言治疗师|护工|保姆|叔叔|阿姨|伯伯|姑姑|舅舅)$/u;
const PRONOUN_INVERSION = {
  你: '我',
  您: '我',
  我: '你',
  你的: '我的',
  您的: '我的',
  我的: '你的',
  我们: '你们',
  你们: '我们',
  你自己: '我自己',
  我自己: '你自己'
};
const PRONOUN_PREFERRED_IDS = {
  我: ['pi-core-i'],
  你: ['pi-core-you']
};

export function normalizeExpressionOutput(output) {
  return (Array.isArray(output) ? output : [])
    .filter(item => item && String(item.label || '').trim())
    .map(item => ({
      ...item,
      label: String(item.label).trim()
    }));
}

export function buildExpressionOutputSignature(output) {
  return JSON.stringify(
    normalizeExpressionOutput(output).map(item => [
      String(item.id || item.keyPath || ''),
      item.label
    ])
  );
}

function getEffectiveLabel(item) {
  return String(item?.label || item?.vocalization || '').trim();
}

function isSparseToiletPaperExpression(output) {
  const [tile, ...rest] = normalizeExpressionOutput(output);
  return Boolean(tile?.image && !tile.textOnly && !tile.personId && !isPrivatePerson(tile) && !rest.length &&
    findChineseCommunicationEntry(tile.label)?.zh === '卫生纸');
}

function normalizeToiletQuestionStatement(text) {
  return normalizeQuestionKey(text)
    .replace(/^(?:你|您|我)?(?:是不是|是说|是)?/u, '')
    .replace(REPLY_TRAILING_PARTICLES, '');
}

function toiletMeaningKey(text) {
  const core = normalizeToiletQuestionStatement(text);
  const meaning = findChineseCommunicationEntry(core)?.zh;
  if (meaning === '上厕所' || meaning === TOILET_MEANINGS[0]) return TOILET_MEANINGS[0];
  if (meaning === '卫生纸' || meaning === TOILET_MEANINGS[1]) return TOILET_MEANINGS[1];
  return null;
}

function deniedToiletMeanings(rejectedQuestions = []) {
  return new Set((Array.isArray(rejectedQuestions) ? rejectedQuestions : []).flatMap(question =>
    String(question || '').split('还是').map(toiletMeaningKey).filter(Boolean)));
}

function isToiletContrastQuestion(question) {
  const meanings = normalizeQuestionKey(question).split('还是').map(toiletMeaningKey);
  return meanings.length === 2 && TOILET_MEANINGS.every(meaning => meanings.includes(meaning));
}

function toiletTimingMeaningKey(text) {
  const meaning = normalizeToiletQuestionStatement(text);
  if (meaning === TOILET_TIMING_MEANINGS[1] || meaning === '等一下') return TOILET_TIMING_MEANINGS[1];
  if (meaning.startsWith('现在') && toiletMeaningKey(meaning.slice(2)) === TOILET_MEANINGS[0]) {
    return TOILET_TIMING_MEANINGS[0];
  }
  return null;
}

function isToiletTimingQuestion(question) {
  const meanings = normalizeQuestionKey(question).split('还是').map(toiletTimingMeaningKey);
  return meanings.length === 2 && TOILET_TIMING_MEANINGS.every(meaning => meanings.includes(meaning));
}

export function canAdoptToiletClarificationReply(originalOutput, sentence, rejectedQuestions = []) {
  if (!isSparseToiletPaperExpression(originalOutput)) return true;
  const denied = deniedToiletMeanings(rejectedQuestions);
  const timing = toiletTimingMeaningKey(sentence);
  return !denied.has(toiletMeaningKey(sentence)) &&
    !(timing === TOILET_TIMING_MEANINGS[0] && denied.has(TOILET_MEANINGS[0])) &&
    !(timing && rejectedQuestions.some(question =>
      String(question || '').split('还是').map(toiletTimingMeaningKey).includes(timing)));
}

export function isConfusableGlassesSearch(output) {
  const labels = normalizeExpressionOutput(output).map(getEffectiveLabel);
  const search = labels[0] === '请' ? labels.slice(1) : labels;
  if (search[0] !== '找') return false;
  if (search.length === 2) return search[1] === '眼镜';
  return search.length === 3 && search.includes('眼镜') && search.includes('眼镜盒');
}

const GLASSES_CONTRAST = '找眼镜盒，还是找眼镜？';
const GLASSES_CASE_ONLY = '找眼镜盒吗？';

function explicitlyDeniesGlasses(text) {
  const value = String(text || '').trim();
  return !/[？?]|(?:吗|么)(?:[。！!]?)$/u.test(value) &&
    /(?:不是眼镜|不找眼镜|别找眼镜)(?:[。！!]|$)/u.test(value);
}

function hasDeniedGlassesSearch(conversation, rejectedKeys) {
  const turns = conversation?.turns;
  const lastTurn = Array.isArray(turns) ? turns[turns.length - 1] : null;
  return explicitlyDeniesGlasses(lastTurn?.text) ||
    rejectedKeys.some(key => /^(?:我|你|请)?找眼镜(?:吗)?$/u.test(key));
}

export function canAdoptGlassesSearchReply(originalOutput, sentence, conversation, rejectedQuestions = []) {
  if (!isConfusableGlassesSearch(originalOutput)) return true;
  const key = normalizeQuestionKey(sentence);
  const rejected = rejectedQuestions.map(normalizeQuestionKey);
  if (rejected.some(value => value === normalizeQuestionKey(GLASSES_CONTRAST) || value === key)) return false;
  if (key === '找眼镜盒') return !rejected.includes(normalizeQuestionKey(GLASSES_CASE_ONLY));
  return key === '找眼镜' && !hasDeniedGlassesSearch(conversation, rejected);
}

function buildExpandedVisualTile(catalogItem, label) {
  const tile = catalogItem?.tile;
  if (!tile || !tile.image) return null;
  return {
    ...tile,
    boardId: catalogItem.boardId || tile.boardId || '',
    label,
    vocalization: label
  };
}

export function expandActionNegationVisuals(output, boards, intl) {
  if (!Array.isArray(output) || !output.length) return output;
  if (
    !output.some(
      item =>
        CANNOT_FIND_WORDS.test(getEffectiveLabel(item)) ||
        item?.id === 'tuyujia-builtin-cannot-find'
    )
  ) {
    return output;
  }
  const catalog = buildCommunicationTileCatalog(boards, intl);
  const findCard = findCatalogTileByLabels(catalog, ['找'], ['S1QA7CcTQ9YW']);
  const noCard = findCatalogTileByLabels(
    catalog,
    ['不'],
    ['pi-core-no', 'SkBQMRqpX5t-']
  );
  const findTile = buildExpandedVisualTile(findCard, '找');
  const noTile = buildExpandedVisualTile(noCard, '不');
  if (!findTile || !noTile) return output;

  const expanded = [];
  for (const item of output) {
    const label = getEffectiveLabel(item);
    if (
      CANNOT_FIND_WORDS.test(label) ||
      item?.id === 'tuyujia-builtin-cannot-find'
    ) {
      expanded.push({ ...findTile }, { ...noTile });
    } else {
      expanded.push(item);
    }
  }
  return expanded;
}

function isSentenceEquivalent(candidate, boards, intl) {
  const { reviewItems } = buildReceiverLoopState(candidate, boards, { intl });
  const pictures = [];
  for (let index = 0; index < reviewItems.length; index += 1) {
    const item = reviewItems[index];
    const image = item.tile?.tile?.image;
    if (
      image &&
      item.matchType !== 'partial' &&
      hasEquivalentReceiverPicture(item.token, item.tile, {
        reviewItems,
        itemIndex: index
      })
    ) {
      pictures.push({ token: item.token, image });
    } else if (
      !isReceiverPunctuation(item.token) &&
      !/^(请|把)$/u.test(item.token)
    ) {
      return null;
    }
  }
  if (pictures.length < 2) return null;
  const rawOutput = buildReceiverOutputPreview(reviewItems)
    .filter(item => item && item.image && !item.textOnly)
    .map(item => ({
      ...item,
      label: String(item.label || '').trim()
    }));
  const output = expandActionNegationVisuals(rawOutput, boards, intl);
  if (output.length < 2) return null;
  const signature = JSON.stringify(output.map(item => item.image));
  return { sentence: candidate, pictures, output, signature };
}

/**
 * Resolves supplemented expression tile sequences (e.g. 我+水+洒了 or
 * 我+米饭+不+吃饭) into natural sentences without altering existing 2-card pairs.
 */
export function resolveSupplementedExpressionChoices(output) {
  const labels = normalizeExpressionOutput(output).map(getEffectiveLabel);
  if (labels.length < 2 || labels.length > 5) return null;

  const nonSpeaker = labels[0] === '我' ? labels.slice(1) : labels;
  if (nonSpeaker.length === 2) {
    const drink = nonSpeaker.find(label => DRINKABLE.test(label));
    const spill = nonSpeaker.find(label => SPILL_WORDS.test(label));
    if (drink && spill && drink !== spill) {
      const sentence = `${drink}洒了。`;
      return {
        localSentence: sentence,
        candidates: [sentence],
        needsPartnerChoice: false
      };
    }

    const coldWater = nonSpeaker.find(label => COLD_WATER_WORDS.test(label));
    if (coldWater && (nonSpeaker.includes('水') || labels[0] === '我')) {
      return {
        localSentence: '我要冷水。',
        candidates: ['我要冷水。'],
        needsPartnerChoice: false
      };
    }

    const hotWater = nonSpeaker.find(label => HOT_WATER_WORDS.test(label));
    if (hotWater && (nonSpeaker.includes('水') || labels[0] === '我')) {
      return {
        localSentence: '我要热水。',
        candidates: ['我要热水。'],
        needsPartnerChoice: false
      };
    }

    const item = nonSpeaker.find(label => TRANSFERABLE.test(label));
    if (item && nonSpeaker.some(label => DROP_WORDS.test(label))) {
      const sentence = `${item}掉了。`;
      return {
        localSentence: sentence,
        candidates: [sentence],
        needsPartnerChoice: false
      };
    }
    if (item && nonSpeaker.some(label => CANNOT_FIND_WORDS.test(label))) {
      const sentence = `我找不到${item}。`;
      return {
        localSentence: sentence,
        candidates: [sentence],
        needsPartnerChoice: false
      };
    }
    if (item && nonSpeaker.includes('哪里')) {
      const sentence = `我的${item}在哪里？`;
      return {
        localSentence: sentence,
        candidates: [sentence],
        needsPartnerChoice: false
      };
    }
  }

  if (labels[0] === '我') {
    const rest = labels.slice(1);
    const hasCold = rest.some(label => COLD_WATER_WORDS.test(label));
    if (hasCold && rest.every(label => label === '水' || label === '要' || COLD_WATER_WORDS.test(label))) {
      return {
        localSentence: '我要冷水。',
        candidates: ['我要冷水。'],
        needsPartnerChoice: false
      };
    }
    const hasHot = rest.some(label => HOT_WATER_WORDS.test(label));
    if (hasHot && rest.every(label => label === '水' || label === '要' || HOT_WATER_WORDS.test(label))) {
      return {
        localSentence: '我要热水。',
        candidates: ['我要热水。'],
        needsPartnerChoice: false
      };
    }

    const drinkObj = rest.find(label => DRINKABLE.test(label));
    const hasNegDrink =
      drinkObj &&
      rest.some(label => NEGATION_WORDS.test(label)) &&
      rest.includes('喝') &&
      rest.every(
        label =>
          label === drinkObj ||
          NEGATION_WORDS.test(label) ||
          label === '喝' ||
          label === '想'
      );
    if (hasNegDrink && rest.join('') !== `不想喝${drinkObj}`) {
      const sentence = `我不想喝${drinkObj}。`;
      return {
        localSentence: sentence,
        candidates: [sentence],
        needsPartnerChoice: false
      };
    }

    const transferObj = rest.find(label => TRANSFERABLE.test(label));
    if (transferObj) {
      const hasFindAndNeg =
        rest.includes('找') &&
        rest.some(label => NEGATION_WORDS.test(label)) &&
        rest.every(
          label =>
            label === transferObj ||
            label === '找' ||
            NEGATION_WORDS.test(label)
        );
      if (hasFindAndNeg) {
        const sentence = `我找不到${transferObj}。`;
        return {
          localSentence: sentence,
          candidates: [sentence],
          needsPartnerChoice: false
        };
      }
    }

    const hasEatMeal = rest.includes('吃饭');
    const hasNeg = rest.some(label => NEGATION_WORDS.test(label));
    const allowedEatingTokens = rest.every(
      label =>
        NEGATION_WORDS.test(label) ||
        label === '想' ||
        label === '米饭' ||
        label === '吃饭'
    );
    const isLegacyDirectNegation =
      rest.join('') === '不吃饭' || rest.join('') === '不想吃饭';
    if (
      hasEatMeal &&
      hasNeg &&
      allowedEatingTokens &&
      !isLegacyDirectNegation
    ) {
      return {
        localSentence: '我不想吃饭。',
        candidates: ['我不想吃饭。'],
        needsPartnerChoice: false
      };
    }

    if (labels.length === 3) {
      const negIndex = rest.findIndex(label => NEGATION_WORDS.test(label));
      const itemIndex = rest.findIndex(
        label => EDIBLE.test(label) || DRINKABLE.test(label)
      );
      if (negIndex >= 0 && itemIndex >= 0 && negIndex !== itemIndex) {
        const object = rest[itemIndex];
        const literal = `${labels.join('')}。`;
        if (EDIBLE.test(object)) {
          const rejectSentence =
            object === '米饭' ? '我不想吃饭。' : `我不想吃${object}。`;
          return {
            localSentence: literal,
            candidates: [rejectSentence, `那不是我的${object}。`],
            needsPartnerChoice: true
          };
        }
        if (DRINKABLE.test(object)) {
          return {
            localSentence: literal,
            candidates: [`我不想喝${object}。`, `那不是我的${object}。`],
            needsPartnerChoice: true
          };
        }
      }
    }
  }

  return null;
}

function proposeFollowupSentences(labels) {
  if (labels[0] !== '我') return [];
  const second = labels[1];
  const object = labels[labels.length - 1];
  const validShape =
    labels.length === 2 || (labels.length === 3 && DESIRE_WORDS.test(second));
  if (!validShape) return [];

  if (DRINKABLE.test(object)) {
    if (object === '水') {
      return ['水洒了。', '我要冷水。', '我不想喝水。'];
    }
    return [`${object}洒了。`, `我不想喝${object}。`];
  }
  if (EDIBLE.test(object)) {
    const negationSentence =
      object === '米饭' ? '我不想吃饭。' : `我不想吃${object}。`;
    return [negationSentence, `请把${object}递给我。`];
  }
  if (TRANSFERABLE.test(object)) {
    return [`${object}掉了。`, `我找不到${object}。`];
  }
  return [];
}

/**
 * Builds picture-verified secondary clarification candidates after the initial
 * 2 candidates are rejected. Returns null if fewer than 2 distinct, fully
 * pictured options exist in the current boards.
 */
export function buildClarificationFollowupState(
  output,
  boards,
  { rejectedSentences = [], intl } = {}
) {
  const normalizedOutput = normalizeExpressionOutput(output);
  if (!normalizedOutput.length || !Array.isArray(boards) || !boards.length) {
    return null;
  }

  const rejectedSet = new Set(
    (Array.isArray(rejectedSentences) ? rejectedSentences : [])
      .map(s => String(s || '').trim())
      .filter(Boolean)
  );
  const labels = normalizedOutput.map(getEffectiveLabel);
  const proposed = proposeFollowupSentences(labels).filter(
    sentence => !rejectedSet.has(sentence)
  );
  if (proposed.length < 2) return null;

  const verified = [];
  const seenSignatures = new Set();
  for (const sentence of proposed) {
    const resolved = isSentenceEquivalent(sentence, boards, intl);
    if (!resolved || seenSignatures.has(resolved.signature)) continue;
    seenSignatures.add(resolved.signature);
    verified.push(resolved);
  }
  if (verified.length < 2) return null;

  const reviewedOutputsBySentence = Object.fromEntries(
    verified.map(item => [item.sentence, item.output])
  );

  return {
    contractVersion: 1,
    outputSignature: buildExpressionOutputSignature(normalizedOutput),
    outputSnapshot: normalizedOutput,
    candidateSentences: verified.map(item => item.sentence),
    selectedIndex: 0,
    needsPartnerChoice: true,
    partnerSelected: false,
    candidateProvider: EXPRESSION_CLARIFICATION_FOLLOWUP,
    reviewedOutputsBySentence
  };
}

/**
 * Resolves a verified output snapshot for a confirmed clarification sentence
 * from the active boards so confirmation works even after a draft reload.
 */
export function resolveFollowupReviewedOutput(sentence, boards, intl) {
  if (!sentence || !Array.isArray(boards) || !boards.length) return null;
  const resolved = isSentenceEquivalent(sentence, boards, intl);
  return resolved ? resolved.output : null;
}

function findCatalogTileByLabels(catalog, preferredLabels, preferredIds = []) {
  for (const id of preferredIds) {
    const byId = catalog.find(
      item => item.id === id && item.tile && item.tile.image
    );
    if (byId) return byId;
  }
  for (const target of preferredLabels) {
    const exact = catalog.find(
      item =>
        item.tile &&
        item.tile.image &&
        (item.displayLabel === target || item.labels.includes(target))
    );
    if (exact) return exact;
  }
  return null;
}

function catalogItemToOutputTile(item, labelOverride) {
  if (!item || !item.tile || !item.tile.image) return null;
  const label = labelOverride || item.displayLabel || item.tile.label;
  return {
    ...item.tile,
    boardId: item.boardId || item.tile.boardId || '',
    label,
    vocalization: label
  };
}

/**
 * Extracts context-relevant action and action-linked negation supplement cards
 * from the real board catalog during clarification mode.
 */
export function getClarificationSupplementTiles(output, boards, intl) {
  const normalizedOutput = normalizeExpressionOutput(output);
  if (!normalizedOutput.length || !Array.isArray(boards) || !boards.length) {
    return [];
  }
  const labels = normalizedOutput.map(getEffectiveLabel);
  const catalog = buildCommunicationTileCatalog(boards, intl);
  const supplements = [];

  if (labels.some(label => DRINKABLE.test(label))) {
    const spill = findCatalogTileByLabels(
      catalog,
      ['洒了'],
      ['tuyujia-builtin-spill']
    );
    const pour = findCatalogTileByLabels(
      catalog,
      ['倒水'],
      ['reviewed-action-7298']
    );
    const dontWant = findCatalogTileByLabels(
      catalog,
      ['不要'],
      ['pi-home-dont-want']
    );
    const noCard = findCatalogTileByLabels(
      catalog,
      ['不'],
      ['pi-core-no', 'SkBQMRqpX5t-']
    );
    const drinkAction = findCatalogTileByLabels(catalog, ['喝']);
    const coldWater = labels.includes('水')
      ? findCatalogTileByLabels(
          catalog,
          ['冷水'],
          ['tuyujia-builtin-cold-water']
        )
      : null;
    const hotWater = labels.includes('水')
      ? findCatalogTileByLabels(
          catalog,
          ['热水'],
          ['tuyujia-builtin-hot-water']
        )
      : null;

    if (spill) {
      const tile = catalogItemToOutputTile(spill, '洒了');
      supplements.push({
        id: `supplement-${tile.id}`,
        label: '洒了',
        pictures: [{ token: '洒了', image: tile.image }],
        appendTiles: [tile]
      });
    }
    if (coldWater) {
      const tile = catalogItemToOutputTile(coldWater, '冷水');
      supplements.push({
        id: `supplement-${tile.id}`,
        label: '冷水',
        pictures: [{ token: '冷水', image: tile.image }],
        appendTiles: [tile]
      });
    }
    if (hotWater) {
      const tile = catalogItemToOutputTile(hotWater, '热水');
      supplements.push({
        id: `supplement-${tile.id}`,
        label: '热水',
        pictures: [{ token: '热水', image: tile.image }],
        appendTiles: [tile]
      });
    }
    if (pour) {
      const tile = catalogItemToOutputTile(pour, '倒水');
      supplements.push({
        id: `supplement-${tile.id}`,
        label: '倒水',
        pictures: [{ token: '倒水', image: tile.image }],
        appendTiles: [tile]
      });
    }
    if (noCard && drinkAction) {
      const noTile = catalogItemToOutputTile(noCard, '不');
      const drinkTile = catalogItemToOutputTile(drinkAction, '喝');
      supplements.push({
        id: 'supplement-no-drink',
        label: '不想喝',
        pictures: [
          { token: '不', image: noTile.image },
          { token: '喝', image: drinkTile.image }
        ],
        appendTiles: [noTile, drinkTile]
      });
    } else if (dontWant) {
      const tile = catalogItemToOutputTile(dontWant, '不要');
      supplements.push({
        id: `supplement-${tile.id}`,
        label: '不要',
        pictures: [{ token: '不要', image: tile.image }],
        appendTiles: [tile]
      });
    }
  }

  if (labels.some(label => EDIBLE.test(label))) {
    const noCard = findCatalogTileByLabels(
      catalog,
      ['不'],
      ['pi-core-no', 'SkBQMRqpX5t-']
    );
    const eatMeal = findCatalogTileByLabels(
      catalog,
      ['吃饭'],
      ['reviewed-common-38057']
    );
    const eatAction = findCatalogTileByLabels(
      catalog,
      ['吃'],
      ['tuyujia-builtin-eat']
    );
    const giveCard = findCatalogTileByLabels(
      catalog,
      ['给', '递给'],
      ['pi-core-give', 'SkZ2m0qTmqY-']
    );

    if (noCard && eatMeal) {
      const noTile = catalogItemToOutputTile(noCard, '不');
      const eatMealTile = catalogItemToOutputTile(eatMeal, '吃饭');
      supplements.push({
        id: 'supplement-no-eat-meal',
        label: '不想吃饭',
        pictures: [
          { token: '不', image: noTile.image },
          { token: '吃饭', image: eatMealTile.image }
        ],
        appendTiles: [noTile, eatMealTile]
      });
    }
    if (eatMeal) {
      const eatMealTile = catalogItemToOutputTile(eatMeal, '吃饭');
      supplements.push({
        id: `supplement-${eatMealTile.id}`,
        label: '吃饭',
        pictures: [{ token: '吃饭', image: eatMealTile.image }],
        appendTiles: [eatMealTile]
      });
    } else if (noCard && eatAction) {
      const noTile = catalogItemToOutputTile(noCard, '不');
      const eatTile = catalogItemToOutputTile(eatAction, '吃');
      supplements.push({
        id: 'supplement-no-eat',
        label: '不想吃',
        pictures: [
          { token: '不', image: noTile.image },
          { token: '吃', image: eatTile.image }
        ],
        appendTiles: [noTile, eatTile]
      });
    }
    if (giveCard) {
      const giveTile = catalogItemToOutputTile(giveCard, '给');
      supplements.push({
        id: `supplement-${giveTile.id}`,
        label: '递给',
        pictures: [{ token: '给', image: giveTile.image }],
        appendTiles: [giveTile]
      });
    }
  }

  if (labels.some(label => TRANSFERABLE.test(label))) {
    const hasCupSubject = labels.some(label => CUP_OBJECT_WORDS.test(label));
    const hasNonCupTransferable = labels.some(
      label => TRANSFERABLE.test(label) && !CUP_OBJECT_WORDS.test(label)
    );
    const dropCard =
      hasCupSubject && !hasNonCupTransferable
        ? findCatalogTileByLabels(
            catalog,
            ['杯子掉落'],
            ['tuyujia-builtin-cup-drop']
          ) ||
          findCatalogTileByLabels(
            catalog,
            ['掉了'],
            ['tuyujia-builtin-drop']
          )
        : findCatalogTileByLabels(
            catalog,
            ['掉了'],
            ['tuyujia-builtin-drop']
          );
    const findCard = findCatalogTileByLabels(
      catalog,
      ['找'],
      ['S1QA7CcTQ9YW']
    );
    const noCard = findCatalogTileByLabels(
      catalog,
      ['不'],
      ['pi-core-no', 'SkBQMRqpX5t-']
    );
    const cannotFindCard = findCatalogTileByLabels(
      catalog,
      ['找不到'],
      ['tuyujia-builtin-cannot-find']
    );
    const whereCard = findCatalogTileByLabels(
      catalog,
      ['哪里'],
      ['pi-core-where']
    );

    if (dropCard) {
      const dropTile = catalogItemToOutputTile(dropCard, '掉了');
      supplements.push({
        id: `supplement-${dropTile.id}`,
        label: '掉了',
        pictures: [{ token: '掉了', image: dropTile.image }],
        appendTiles: [dropTile]
      });
    }
    if (findCard && noCard) {
      const findTile = catalogItemToOutputTile(findCard, '找');
      const noTile = catalogItemToOutputTile(noCard, '不');
      supplements.push({
        id: 'supplement-cannot-find',
        label: '找不到',
        pictures: [
          { token: '找', image: findTile.image },
          { token: '不', image: noTile.image }
        ],
        appendTiles: [findTile, noTile]
      });
    } else if (cannotFindCard) {
      const tile = catalogItemToOutputTile(cannotFindCard, '找不到');
      supplements.push({
        id: `supplement-${tile.id}`,
        label: '找不到',
        pictures: [{ token: '找不到', image: tile.image }],
        appendTiles: [tile]
      });
    }
    if (whereCard) {
      const whereTile = catalogItemToOutputTile(whereCard, '哪里');
      supplements.push({
        id: `supplement-${whereTile.id}`,
        label: '在哪里',
        pictures: [{ token: '哪里', image: whereTile.image }],
        appendTiles: [whereTile]
      });
    }
  }

  return supplements;
}

/**
 * Returns non-intrusive example clarification questions for the caregiver input
 * area based on the originally selected cards.
 */
export function getClarificationQuestionExamples(output) {
  if (isSparseToiletPaperExpression(output)) return [`${TOILET_MEANINGS.join('，还是')}？`];
  const labels = normalizeExpressionOutput(output).map(getEffectiveLabel);
  const drink = labels.find(label => DRINKABLE.test(label));
  if (drink) {
    if (drink === '水') {
      return ['水洒了，还是不想喝水？', '你要冷水，还是想喝热水？', '水洒了吗？'];
    }
    return [`${drink}洒了，还是不想喝${drink}？`, `${drink}洒了吗？`];
  }
  const food = labels.find(label => EDIBLE.test(label));
  if (food) {
    if (food === '米饭') {
      return ['你不想吃饭吗？', `不想吃饭，还是我把${food}递给你？`];
    }
    return [`你不想吃${food}吗？`, `不想吃${food}，还是我把${food}递给你？`];
  }
  const obj = labels.find(label => TRANSFERABLE.test(label));
  if (obj) {
    return [`${obj}掉了，还是找不到${obj}？`, `${obj}掉了吗？`, `你找不到${obj}吗？`];
  }
  return [];
}

function resolvePerspectiveTile(targetLabel, replyOutput, originalOutput, catalog) {
  const matchOutputTile = items =>
    (Array.isArray(items) ? items : []).find(
      item =>
        item &&
        !item.textOnly &&
        item.image &&
        !item.personId &&
        getEffectiveLabel(item) === targetLabel
    );

  const normalizedOriginal = normalizeExpressionOutput(originalOutput);
  const preferredTile =
    targetLabel === '我'
      ? matchOutputTile(normalizedOriginal) || matchOutputTile(replyOutput)
      : matchOutputTile(replyOutput) || matchOutputTile(normalizedOriginal);
  if (preferredTile) {
    return {
      ...preferredTile,
      label: targetLabel,
      vocalization: targetLabel
    };
  }
  if (Array.isArray(catalog) && catalog.length) {
    const found = findCatalogTileByLabels(
      catalog,
      [targetLabel],
      PRONOUN_PREFERRED_IDS[targetLabel] || []
    );
    const tile = catalogItemToOutputTile(found, targetLabel);
    if (tile && tile.image && getEffectiveLabel(tile) === targetLabel) {
      return tile;
    }
  }
  return null;
}

function isValidTransferPerson(entry) {
  if (!entry || !entry.tile || !entry.tile.image || entry.tile.textOnly) {
    return false;
  }
  const token = String(entry.token || '').trim();
  if (!token || UNKNOWN_PERSON_WORDS.test(token)) {
    return false;
  }
  if (SINGULAR_PERSONAL_PRONOUNS.test(token) || KNOWN_PERSON_ROLES.test(token)) {
    return true;
  }
  const isPrivate = Boolean(
    entry.tile.personId ||
      entry.item?.source === 'user' ||
      entry.tile.semanticDomain === 'people'
  );
  return isPrivate && getEffectiveLabel(entry.tile) === token;
}

function sliceTokensBySpan(tokens, startOffset, endOffset) {
  let cursor = 0;
  const kept = [];
  for (const item of tokens) {
    const token = String(item.originalToken || '');
    const start = cursor;
    const end = start + token.length;
    cursor = end;
    if (end <= startOffset || start >= endOffset) continue;
    if (start < startOffset || end > endOffset) return null;
    kept.push(item);
  }
  return kept.length ? kept : null;
}

function applyTransferRoleValidation(entries) {
  let core = entries;
  if (
    core.length >= 2 &&
    core[0].token === '我' &&
    /^(要|想)$/u.test(core[1].token)
  ) {
    core = core.slice(2);
  }

  const baIndex = core.findIndex(entry => entry.token === '把');
  const verbIndex = core.findIndex(entry => TRANSFER_VERBS.test(entry.token));
  if (verbIndex < 0) return { valid: false };

  let giverEntries;
  let objectEntries;
  let recipientEntries;

  if (baIndex >= 0) {
    if (baIndex !== 1 || verbIndex <= baIndex + 1 || verbIndex >= core.length - 1) {
      return { valid: false };
    }
    giverEntries = core.slice(0, baIndex);
    objectEntries = core.slice(baIndex + 1, verbIndex);
    recipientEntries = core.slice(verbIndex + 1);
  } else {
    if (verbIndex !== 1 || core.length < 4) {
      return { valid: false };
    }
    giverEntries = [core[0]];
    recipientEntries = [core[2]];
    objectEntries = core.slice(3);
  }

  if (
    giverEntries.length !== 1 ||
    recipientEntries.length !== 1 ||
    !objectEntries.length
  ) {
    return { valid: false };
  }

  const giver = giverEntries[0];
  const recipient = recipientEntries[0];
  const verb = core[verbIndex];
  if (!verb.tile || !verb.tile.image) return { valid: false };
  if (!isValidTransferPerson(giver) || !isValidTransferPerson(recipient)) {
    return { valid: false };
  }
  if (
    giver.token === recipient.token ||
    giver.tile.image === recipient.tile.image ||
    (giver.tile.personId &&
      recipient.tile.personId &&
      giver.tile.personId === recipient.tile.personId)
  ) {
    return { valid: false };
  }

  const picturedObjects = objectEntries.filter(
    entry => !isReceiverPunctuation(entry.token) && !isGrammaticalFunctionWord(entry.token)
  );
  if (
    !picturedObjects.length ||
    picturedObjects.some(
      entry =>
        !entry.tile ||
        !entry.tile.image ||
        entry.tile.image === giver.tile.image ||
        entry.tile.image === recipient.tile.image
    )
  ) {
    return { valid: false };
  }

  return {
    valid: true,
    entries: entries.map(entry =>
      entry === recipient
        ? { ...entry, tile: { ...entry.tile, transferRecipient: true } }
        : entry
    )
  };
}

function isValidWhereOutputItem(item, outputItem) {
  if (!item || !outputItem || item.textOnly || outputItem.textOnly || !outputItem.image) {
    return false;
  }
  const token = String(item.originalToken || '').trim();
  if (!/^(?:哪里|在哪里)$/u.test(token)) return false;
  return (
    /(?:^|\/)where(?:_1)?\.svg(?:[?#]|$)/u.test(String(outputItem.image || '')) ||
    outputItem.label === '哪里' ||
    outputItem.label === '在哪里'
  );
}

function isLocationLinkerAt(keptItems, index, replyOutput) {
  const current = keptItems[index];
  if (!current || String(current.originalToken || '').trim() !== '在') {
    return false;
  }
  for (let nextIdx = index + 1; nextIdx < keptItems.length; nextIdx += 1) {
    const nextToken = String(keptItems[nextIdx]?.originalToken || '').trim();
    if (!nextToken || isReceiverPunctuation(nextToken)) continue;
    if (nextToken === '哪里') {
      const nextOutput = Number.isInteger(keptItems[nextIdx].preparedOutputIndex)
        ? replyOutput[keptItems[nextIdx].preparedOutputIndex]
        : null;
      return isValidWhereOutputItem(keptItems[nextIdx], nextOutput);
    }
    return false;
  }
  return false;
}

function invertPerspectivePronouns(text) {
  return String(text || '')
    .split(/(你的|您的|我的|你们|我们|你自己|我自己|你|您|我)/u)
    .map(part => PRONOUN_INVERSION[part] || part)
    .join('');
}

function buildSuggestedShortQuestion(statement) {
  const core = String(statement || '').replace(/[。.!！?？]+$/u, '').trim();
  if (!core) return '';
  if (/^(?:现在)(不想|不要|找不到|想喝|想吃|想要|要)/u.test(core)) {
    return `你${core.slice(2)}吗？`;
  }
  if (/哪里$/u.test(core)) {
    return `${invertPerspectivePronouns(core)}？`;
  }
  return `${invertPerspectivePronouns(core)}吗？`;
}

function normalizeQuestionKey(question) {
  return String(question || '')
    .replace(/[\s，。！？、；：,.!?;:"'“”‘’「」『』（）()]+/gu, '')
    .trim();
}

function buildOptionFromReplySlice(
  sequenceSlice,
  replyOutput,
  originalOutput,
  options = {}
) {
  const trimmed = sequenceSlice.slice();
  while (
    trimmed.length &&
    (isReceiverPunctuation(trimmed[0].originalToken) ||
      REPLY_IGNORED_WORDS.has(trimmed[0].originalToken))
  ) {
    trimmed.shift();
  }
  while (
    trimmed.length &&
    (isReceiverPunctuation(trimmed[trimmed.length - 1].originalToken) ||
      REPLY_IGNORED_WORDS.has(trimmed[trimmed.length - 1].originalToken))
  ) {
    trimmed.pop();
  }
  if (!trimmed.length) return null;

  const sliceText = trimmed.map(item => item.originalToken).join('');
  let keptItems = null;
  if (/^你是不是把/u.test(sliceText)) {
    const firstToken = String(trimmed[0]?.originalToken || '');
    const remainder = sliceText.slice(firstToken.length);
    const tailTrimmed = remainder.replace(/^是不是/u, '').replace(REPLY_TRAILING_PARTICLES, '').trim();
    const tailStart = sliceText.length - remainder.length + (remainder.length - remainder.replace(/^是不是/u, '').length);
    const tailEnd = tailStart + tailTrimmed.length;
    const tailItems = tailTrimmed ? sliceTokensBySpan(trimmed, tailStart, tailEnd) : null;
    if (firstToken === '你' && tailItems) {
      keptItems = [trimmed[0], ...tailItems];
    }
  } else {
    const withoutPrefix = sliceText.replace(REPLY_SHELL_PREFIX, '');
    const prefixLength = sliceText.length - withoutPrefix.length;
    const strippedText = withoutPrefix.replace(REPLY_TRAILING_PARTICLES, '').trim();
    if (!strippedText) return null;
    keptItems = sliceTokensBySpan(
      trimmed,
      prefixLength,
      prefixLength + strippedText.length
    );
  }
  const rawText = (keptItems && keptItems.length ? keptItems : trimmed)
    .map(item => item.originalToken)
    .join('');
  if (!keptItems || !keptItems.length) {
    return { valid: false, reason: 'empty', missingTokens: [], rawText };
  }

  const firstKeptToken = String(keptItems[0]?.originalToken || '');
  if (firstKeptToken === '请') {
    return { valid: false, reason: 'imperative_prefix', missingTokens: [], rawText };
  }
  if (keptItems.some(item => UNKNOWN_PERSON_WORDS.test(String(item.originalToken || '')))) {
    return { valid: false, reason: 'ambiguous_roles', missingTokens: [], rawText };
  }

  const keptDropContextItems = keptItems.map(entry => {
    const out = Number.isInteger(entry.preparedOutputIndex)
      ? replyOutput[entry.preparedOutputIndex]
      : null;
    return {
      token: String(entry.originalToken || ''),
      tile: out && !out.textOnly && out.image ? { tile: out } : null
    };
  });
  const missingTokens = [];
  keptItems.forEach((item, index) => {
    const token = String(item.originalToken || '');
    if (isReceiverPunctuation(token) || isGrammaticalFunctionWord(token)) {
      return;
    }
    if (isLocationLinkerAt(keptItems, index, replyOutput)) {
      return;
    }
    const outputItem = Number.isInteger(item.preparedOutputIndex)
      ? replyOutput[item.preparedOutputIndex]
      : null;
    if (!outputItem || item.textOnly || outputItem.textOnly || !outputItem.image) {
      if (!missingTokens.includes(token)) missingTokens.push(token);
      return;
    }
    if (
      item.matchType === 'partial' ||
      item.source === 'unresolved'
    ) {
      if (!missingTokens.includes(token)) missingTokens.push(token);
      return;
    }
    const pseudoPicture = {
      id: item.pictogramId || outputItem.id,
      displayLabel: outputItem.label || item.label,
      labels: [outputItem.label || item.label].filter(Boolean),
      ...(outputItem.personId ? { semanticDomain: 'people' } : {}),
      ...(item.attribution || outputItem.attribution
        ? { pictogramAttribution: item.attribution || outputItem.attribution }
        : {}),
      tile: {
        id: item.pictogramId || outputItem.id,
        label: outputItem.label || item.label,
        vocalization: outputItem.vocalization || outputItem.label,
        image: outputItem.image,
        ...(outputItem.personId
          ? { personId: outputItem.personId, semanticDomain: 'people' }
          : {}),
        pictogramSemantics: item.pictogramSemantics,
        pictogramAttribution: item.attribution || outputItem.attribution
      }
    };
    if (
      DROP_ACTION_TOKEN_RE.test(token) &&
      (isCupDropPicture(pseudoPicture) || isGenericDropPicture(pseudoPicture))
    ) {
      const dropSubject = classifyDropSubjectFromItems(keptDropContextItems, index);
      if (!hasEquivalentReceiverPicture(token, pseudoPicture, { dropSubject }) && !missingTokens.includes(token)) {
        missingTokens.push(token);
      }
      return;
    }
    const reviewed = getLocalPictogramCandidates(token, [pseudoPicture])[0];
    const equivalent = reviewed
      ? reviewed.relation === 'equivalent'
      : isPictogramSemanticMatchAllowed(token, item.pictogramSemantics) ||
        hasEquivalentReceiverPicture(token, pseudoPicture);
    if (!equivalent && !missingTokens.includes(token)) {
      missingTokens.push(token);
    }
  });

  if (missingTokens.length > 0) {
    return { valid: false, reason: 'missing_pictures', missingTokens, rawText };
  }

  const catalog =
    Array.isArray(options.boards) && options.boards.length
      ? buildCommunicationTileCatalog(options.boards, options.intl)
      : null;

  let entries = [];
  for (let index = 0; index < keptItems.length; index += 1) {
    const item = keptItems[index];
    const token = String(item.originalToken || '');
    const outputItem = Number.isInteger(item.preparedOutputIndex)
      ? replyOutput[item.preparedOutputIndex]
      : null;
    if (/^(?:你的|您的|我的)$/u.test(token)) {
      const targetPronoun = token.startsWith('我') ? '你' : '我';
      const invertedTile = resolvePerspectiveTile(
        targetPronoun,
        replyOutput,
        originalOutput,
        catalog
      );
      if (!invertedTile || !invertedTile.image) {
        return { valid: false, reason: 'ambiguous_roles', missingTokens: [], rawText };
      }
      entries.push({ token: targetPronoun, item, tile: invertedTile });
      entries.push({ token: '的', item, tile: null });
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(PRONOUN_INVERSION, token)) {
      const invertedToken = PRONOUN_INVERSION[token];
      const invertedTile = resolvePerspectiveTile(
        invertedToken,
        replyOutput,
        originalOutput,
        catalog
      );
      if (!invertedTile || !invertedTile.image) {
        return { valid: false, reason: 'ambiguous_roles', missingTokens: [], rawText };
      }
      entries.push({ token: invertedToken, item, tile: invertedTile });
      continue;
    }
    if (/[你您我]/u.test(token)) {
      return { valid: false, reason: 'ambiguous_roles', missingTokens: [], rawText };
    }
    if (isLocationLinkerAt(keptItems, index, replyOutput)) {
      entries.push({ token: '在', item, tile: null });
      continue;
    }
    entries.push({
      token,
      item,
      tile: outputItem && !outputItem.textOnly && outputItem.image ? outputItem : null
    });
  }

  const speakerEntry = entries.find(entry => entry.token === '我' && entry.tile?.image);
  const addresseeEntry = entries.find(entry => entry.token === '你' && entry.tile?.image);
  if (speakerEntry && addresseeEntry && speakerEntry.tile.image === addresseeEntry.tile.image) {
    return { valid: false, reason: 'ambiguous_roles', missingTokens: [], rawText };
  }

  let statement = entries.map(entry => entry.token).join('');
  // The reviewed toilet-request pictograms already express the request as a
  // unit. An extra person picture would obscure the action/object contrast.
  const wholeToiletRequest = entries.length === 1 && TOILET_MEANINGS.includes(
    findChineseCommunicationEntry(statement)?.zh
  );
  if (!wholeToiletRequest && /^(不想|不要|找不到|想喝|想吃|想要|要)/u.test(statement)) {
    const speakerTile = resolvePerspectiveTile('我', replyOutput, originalOutput, catalog);
    if (!speakerTile || !speakerTile.image) {
      return { valid: false, reason: 'ambiguous_roles', missingTokens: [], rawText };
    }
    statement = `我${statement}`;
    entries = [{ token: '我', item: null, tile: speakerTile }, ...entries];
  }

  const hasTransferRole = entries.some(
    entry => entry.token === '把' || TRANSFER_VERBS.test(entry.token)
  );
  if (hasTransferRole) {
    const transfer = applyTransferRoleValidation(entries);
    if (!transfer.valid) {
      return { valid: false, reason: 'ambiguous_roles', missingTokens: [], rawText };
    }
    entries = transfer.entries;
  }

  if (!/[。.!！?？]$/.test(statement)) {
    statement = /哪里$/u.test(statement) ? `${statement}？` : `${statement}。`;
  }

  const rawReviewedOutput = entries
    .map(entry => entry.tile)
    .filter(tile => tile && !tile.textOnly && tile.image);
  const reviewedOutput = expandActionNegationVisuals(
    rawReviewedOutput,
    options.boards,
    options.intl
  );
  if (!reviewedOutput.length) {
    return { valid: false, reason: 'missing_pictures', missingTokens: [], rawText };
  }

  return {
    valid: true,
    rawText,
    missingTokens: [],
    sentence: statement,
    suggestedQuestion: buildSuggestedShortQuestion(statement),
    reviewedOutput,
    items: keptItems
      .map(item =>
        Number.isInteger(item.preparedOutputIndex)
          ? replyOutput[item.preparedOutputIndex]
          : null
      )
      .filter(Boolean)
  };
}

/**
 * Inspects a caregiver clarification reply to determine whether its key meaning
 * words are all backed by verified pictures, enabling non-text visual choice
 * or yes/no response without letting incomplete picture questions confirm.
 */
export function extractClarificationReplyChoices(
  reply,
  originalOutput,
  options = {}
) {
  const sequence = Array.isArray(reply?.pictogramSequence)
    ? reply.pictogramSequence
    : [];
  const replyOutput = Array.isArray(reply?.output) ? reply.output : [];
  if (!sequence.length || !replyOutput.length) {
    return {
      canConfirmByPictures: false,
      mode: 'none',
      options: [],
      blockedReason: 'empty',
      missingTokens: [],
      validHalfOptions: [],
      sides: []
    };
  }

  const separators = sequence.filter(item => item.originalToken === '还是');
  if (separators.length > 2) {
    return {
      canConfirmByPictures: false,
      mode: 'none',
      options: [],
      blockedReason: 'multiple_separators',
      missingTokens: [],
      validHalfOptions: [],
      sides: []
    };
  }

  if (separators.length) {
    const boundaries = [-1, ...separators.map(item => sequence.indexOf(item)), sequence.length];
    const replyOptions = boundaries.slice(1).map((end, index) =>
      buildOptionFromReplySlice(
        sequence.slice(boundaries[index] + 1, end), replyOutput, originalOutput, options
      )
    );
    const sides = replyOptions.map((opt, index) => ({
      index,
      text: opt?.rawText || '',
      valid: Boolean(opt?.valid),
      reason: opt?.reason || '',
      missingTokens: opt?.missingTokens || [],
      option: opt?.valid ? opt : null
    }));
    const missingTokens = Array.from(new Set(replyOptions.flatMap(opt => opt?.missingTokens || [])));
    const validHalfOptions = replyOptions.filter(opt => opt?.valid);
    if (validHalfOptions.length !== replyOptions.length) {
      return {
        canConfirmByPictures: false,
        mode: 'choice',
        options: [],
        blockedReason: validHalfOptions.length
          ? 'partial_missing_pictures'
          : missingTokens.length
          ? 'missing_pictures'
          : 'ambiguous_roles',
        missingTokens,
        validHalfOptions,
        sides
      };
    }
    const pictureSignature = option =>
      JSON.stringify(
        (option.reviewedOutput || []).map(item => [
          item?.image || '',
          Boolean(item?.transferRecipient)
        ])
      );
    if (
      new Set(replyOptions.map(option => option.sentence)).size !== replyOptions.length ||
      new Set(replyOptions.map(pictureSignature)).size !== replyOptions.length
    ) {
      return {
        canConfirmByPictures: false,
        mode: 'choice',
        options: [],
        blockedReason: 'duplicate_pictures',
        missingTokens: [],
        validHalfOptions: [],
        sides
      };
    }
    return {
      canConfirmByPictures: true,
      mode: 'choice',
      options: replyOptions,
      blockedReason: '',
      missingTokens: [],
      validHalfOptions: [],
      sides
    };
  }

  const singleOption = buildOptionFromReplySlice(
    sequence,
    replyOutput,
    originalOutput,
    options
  );
  if (!singleOption?.valid) {
    const missingTokens = singleOption?.missingTokens || [];
    return {
      canConfirmByPictures: false,
      mode: 'yes-no',
      options: [],
      blockedReason: missingTokens.length ? 'missing_pictures' : 'ambiguous_roles',
      missingTokens,
      validHalfOptions: [],
      sides: [
        {
          index: 0,
          text: singleOption?.rawText || '',
          valid: false,
          reason: singleOption?.reason || '',
          missingTokens,
          option: null
        }
      ]
    };
  }
  return {
    canConfirmByPictures: true,
    mode: 'yes-no',
    options: [singleOption],
    blockedReason: '',
    missingTokens: [],
    validHalfOptions: [],
    sides: [
      {
        index: 0,
        text: singleOption.rawText || '',
        valid: true,
        reason: '',
        missingTokens: [],
        option: singleOption
      }
    ]
  };
}

/**
 * Evaluates a caregiver clarification draft before display so the caregiver can
 * inspect both patient-perspective pictograms and missing tokens beforehand.
 */
export function assessClarificationReplyDraft(
  inputText,
  reviewItems,
  originalOutput,
  options = {}
) {
  const previewReply = buildReceiverHistoryEntry(inputText, reviewItems);
  const analysis = extractClarificationReplyChoices(
    previewReply,
    originalOutput,
    options
  );
  return {
    ...analysis,
    previewReply
  };
}

/**
 * Computes ordered short picture-expressible recovery questions for the same
 * clarification session, prioritizing an already-valid half of a partial reply
 * and unasked context questions (e.g. cold/hot water after spill rejection).
 */
export function buildClarificationRecoveryQuestions(
  originalOutput,
  choices = null,
  askedQuestions = [],
  rejectedQuestions = [],
  conversation = null
) {
  const labels = normalizeExpressionOutput(originalOutput).map(getEffectiveLabel);
  const askedKeys = new Set(
    (Array.isArray(askedQuestions) ? askedQuestions : [])
      .map(normalizeQuestionKey)
      .filter(Boolean)
  );
  const rejectedKeys = (Array.isArray(rejectedQuestions) ? rejectedQuestions : [])
    .map(normalizeQuestionKey)
    .filter(Boolean);

  if (isSparseToiletPaperExpression(originalOutput)) {
    const denied = deniedToiletMeanings(rejectedQuestions);
    const remaining = TOILET_MEANINGS.filter(meaning => !denied.has(meaning));
    if (remaining.length === 2) return getClarificationQuestionExamples(originalOutput);
    if (remaining.length === 1) return [`${remaining[0]}吗？`];
    return [];
  }

  if (isConfusableGlassesSearch(originalOutput)) {
    const question = hasDeniedGlassesSearch(conversation, rejectedKeys)
      ? GLASSES_CASE_ONLY : GLASSES_CONTRAST;
    return rejectedKeys.includes(normalizeQuestionKey(question)) ? [] : [question];
  }
  const deniedSpill =
    rejectedKeys.some(key => /洒/.test(key)) ||
    (!rejectedKeys.length &&
      Array.from(askedKeys).some(
        key => key === '水洒了吗' || key === '水洒了还是不想喝水'
      ));
  const deniedNotDrink = rejectedKeys.some(key => /不想喝/.test(key));
  const deniedColdHot = rejectedKeys.some(key => /(?:冷水|热水|凉水|开水)/u.test(key));
  const deniedDrop = rejectedKeys.some(key => /掉/.test(key));
  const deniedCannotFind = rejectedKeys.some(key => /(?:找不到|不见了|丢了)/u.test(key));
  const deniedWhere = rejectedKeys.some(key => /(?:哪里|哪儿)/u.test(key));

  const isDeniedQuestion = question => {
    const key = normalizeQuestionKey(question);
    if (!key) return false;
    if (rejectedKeys.includes(key)) return true;
    if (deniedSpill && /洒/.test(key)) return true;
    if (deniedNotDrink && /不想喝/.test(key)) return true;
    if (deniedColdHot && /(?:冷水|热水|凉水|开水)/u.test(key)) return true;
    if (deniedDrop && /掉/.test(key) && !/找不到|不见|丢|哪里|哪儿/.test(key)) return true;
    if (deniedCannotFind && /(?:找不到|不见了|丢了)/u.test(key) && !/掉|哪里|哪儿/.test(key)) return true;
    if (deniedWhere && /(?:哪里|哪儿)/u.test(key) && !/找不到/.test(key)) return true;
    return false;
  };

  const pool = [];
  const pushUnique = question => {
    const clean = String(question || '').trim();
    if (!clean || isDeniedQuestion(clean)) return;
    const key = normalizeQuestionKey(clean);
    if (!key) return;
    if (pool.some(existing => normalizeQuestionKey(existing) === key)) return;
    pool.push(clean);
  };

  if (choices?.validHalfOptions?.length === 1 && choices.validHalfOptions[0].suggestedQuestion) {
    pushUnique(choices.validHalfOptions[0].suggestedQuestion);
  }

  const baseExamples = getClarificationQuestionExamples(originalOutput);
  if (labels.includes('水') && (deniedSpill || deniedNotDrink)) {
    if (deniedSpill && !deniedColdHot) {
      pushUnique('你要冷水，还是想喝热水？');
    }
    if (!deniedNotDrink) {
      pushUnique('你不想喝水吗？');
    }
    if (!deniedSpill) {
      pushUnique('水洒了吗？');
    }
    if (!deniedColdHot) {
      pushUnique('你要冷水，还是想喝热水？');
    }
  }
  baseExamples.forEach(pushUnique);

  const obj = labels.find(label => TRANSFERABLE.test(label));
  if (obj) {
    if (!deniedCannotFind && !deniedWhere) {
      pushUnique(`你找不到${obj}，还是你的${obj}在哪里？`);
    }
    if (!deniedCannotFind) {
      pushUnique(`你找不到${obj}吗？`);
    }
    if (!deniedWhere) {
      pushUnique(`你的${obj}在哪里？`);
    }
    if (!deniedDrop) {
      pushUnique(`${obj}掉了吗？`);
    }
  }

  const unasked = pool.filter(q => !askedKeys.has(normalizeQuestionKey(q)));
  return (unasked.length ? unasked : pool).slice(0, 4);
}

const PUBLIC_QUESTION_TOPICS = [
  [/洒|溢/u, '液体洒了'],
  [/冷水|热水|凉水|开水|太烫|温度/u, '饮水温度'],
  [/不想喝|不喝/u, '不想喝水'],
  [/喝水|递水/u, '喝水'],
  [/不想吃|不吃/u, '不想吃饭'],
  [/吃|米饭/u, '吃饭'],
  [/递给|拿给/u, '递物'],
  [/掉了|掉下来|掉到|掉落/u, '物件掉落'],
  [/找不到|不见了|丢了/u, '寻找未果'],
  [/哪里|哪儿|在哪/u, '询问位置'],
  [/眼镜盒|眼镜/u, '眼镜与眼镜盒'],
  [/上厕所/u, '要上厕所'],
  [/卫生纸|卫生卷纸|厕纸/u, '需要卫生纸']
];

function publicQuestionTopics(text) {
  return PUBLIC_QUESTION_TOPICS.filter(([pattern]) => pattern.test(String(text || '')))
    .map(([, topic]) => topic);
}

function verifiedQuestionOptions(question, originalOutput, boards, intl) {
  const { reviewItems } = buildReceiverLoopState(question, boards, { intl });
  const assessment = assessClarificationReplyDraft(question, reviewItems, originalOutput, { boards, intl });
  return assessment.canConfirmByPictures ? assessment.options : [];
}

function buildVerifiedQuestionPool({
  originalOutput, boards, intl, askedQuestions = [], rejectedQuestions = [], uncertainQuestions = [],
  conversation, choices
}) {
  const labels = normalizeExpressionOutput(originalOutput)
    .filter(item => !item.personId)
    .map(getEffectiveLabel);
  const pair = isConfusableGlassesSearch(originalOutput);
  const toilet = isSparseToiletPaperExpression(originalOutput);
  // Uncertainty about both first-round pictures may concern timing. Keep the
  // paper option available separately, and never treat uncertainty as denial.
  const asked = new Set(askedQuestions.map(normalizeQuestionKey));
  const toiletTiming = toilet && !deniedToiletMeanings(rejectedQuestions).size &&
    uncertainQuestions.some(question =>
      asked.has(normalizeQuestionKey(question)) && isToiletContrastQuestion(question) &&
      verifiedQuestionOptions(question, originalOutput, boards, intl).length === TOILET_MEANINGS.length);
  const earlier = toiletTiming
    ? [
      ...(!askedQuestions.some(isToiletTimingQuestion) ? [TOILET_TIMING_QUESTION] : []),
      `${TOILET_MEANINGS[1]}吗？`
    ]
    : pair || toilet
    ? buildClarificationRecoveryQuestions(originalOutput, null, askedQuestions, rejectedQuestions, conversation)
    : buildClarificationRecoveryQuestions(originalOutput);
  const drink = labels.find(label => DRINKABLE.test(label)) ||
    (labels.some(label => /^(?:冷水|热水)$/u.test(label)) ? '水' : '');
  const food = labels.find(label => EDIBLE.test(label));
  const object = labels.find(label => TRANSFERABLE.test(label));
  const extra = [];
  if (!pair && drink) extra.push(`你想喝${drink}吗？`);
  if (!pair && food) extra.push(`你想吃${food}吗？`);
  if (!pair && object) {
    extra.push(`你把${object}递给我，还是我把${object}递给你？`);
  }
  const usableHalf = !toilet && choices?.validHalfOptions?.length === 1
    ? choices.validHalfOptions[0].suggestedQuestion : null;
  const questions = [...new Set([usableHalf, ...earlier, ...extra].filter(Boolean))];
  const denied = new Set(rejectedQuestions.map(normalizeQuestionKey));
  const optionKeys = option => [option.rawText, option.sentence].map(normalizeQuestionKey);
  rejectedQuestions.forEach(question => {
    verifiedQuestionOptions(question, originalOutput, boards, intl)
      .forEach(option => optionKeys(option).forEach(key => denied.add(key)));
  });
  const available = new Map();
  const ready = [];
  for (const question of questions) {
    const options = verifiedQuestionOptions(question, originalOutput, boards, intl);
    const remaining = options.filter(option =>
      option.rawText && !optionKeys(option).some(key => denied.has(key)));
    for (const option of remaining) {
      const key = normalizeQuestionKey(option.sentence);
      if (!available.has(key)) available.set(key, option);
    }
    if (remaining.length && remaining.length === options.length && !asked.has(normalizeQuestionKey(question))) {
      ready.push(question);
    }
  }
  return { ready, asked, options: [...available.values()], toiletTiming };
}

export function buildVerifiedClarificationRecoveryQuestions(config) {
  const { ready, asked, options } = buildVerifiedQuestionPool(config);
  const unique = [...ready];
  if (!unique.length && options.length > 1) {
    const question = `${options.slice(0, 3).map(option => option.rawText).join('，还是')}？`;
    if (!asked.has(normalizeQuestionKey(question)) &&
        verifiedQuestionOptions(question, config.originalOutput, config.boards, config.intl).length > 1) {
      unique.push(question);
    }
  }
  options.forEach(option => {
    const question = option.suggestedQuestion;
    if (question && !asked.has(normalizeQuestionKey(question)) && !unique.includes(question) &&
        verifiedQuestionOptions(question, config.originalOutput, config.boards, config.intl)
          .some(result => normalizeQuestionKey(result.sentence) === normalizeQuestionKey(option.sentence))) {
      unique.push(question);
    }
  });
  return unique.slice(0, 4);
}

export function buildOnlineClarificationQuestionRequest({
  originalOutput, boards, intl, askedQuestions = [], rejectedQuestions = [], uncertainQuestions = [], conversation
}) {
  const toilet = isSparseToiletPaperExpression(originalOutput);
  const pictogramLabels = toilet ? ['卫生纸'] : normalizeExpressionOutput(originalOutput)
    .filter(item => !item.personId && (item.label === '我' || item.label === '你' ||
      DRINKABLE.test(item.label) || EDIBLE.test(item.label) || TRANSFERABLE.test(item.label) ||
      /^(?:冷水|热水)$/u.test(item.label)))
    .map(item => item.label);
  if (!pictogramLabels.length) return null;

  const glassesSearch = isConfusableGlassesSearch(originalOutput);
  const { options, toiletTiming } = buildVerifiedQuestionPool({
    originalOutput, boards, intl, askedQuestions, rejectedQuestions, uncertainQuestions, conversation
  });
  const meaningOptions = (toiletTiming
    ? options.filter(option => TOILET_TIMING_MEANINGS.includes(option.rawText))
    : options.slice(0, 6)).map(option => option.rawText);
  if (meaningOptions.length < 2) return null;

  // Send public semantic topics rather than the caregiver's raw words or stored history.
  const latestTurns = (conversation?.turns || []).slice(-2).flatMap(turn =>
    publicQuestionTopics(turn?.sentence || turn?.inputText || turn?.text)
  );
  const recentSentences = Array.from(new Set([
    ...latestTurns, ...askedQuestions.slice(-2).flatMap(publicQuestionTopics),
    ...(glassesSearch ? ['眼镜与眼镜盒'] : []),
    ...(toilet ? ['如厕与卫生纸'] : [])
  ])).slice(-6);
  const candidateFeedback = Array.from(new Set(rejectedQuestions.flatMap(publicQuestionTopics)))
    .map(sentence => ({ sentence, feedback: 'down' }));
  return { pictogramLabels: toiletTiming ? [...pictogramLabels, '上厕所'] : pictogramLabels,
    candidateMode: 'compose-question', meaningOptions,
    context: { recentSentences, candidateFeedback } };
}

export function readOnlineClarificationQuestion(
  response, meaningOptions, originalOutput, boards, intl, askedQuestions = []
) {
  const indexes = response?.composedMeaningIndexes;
  if (response?.isOfflineFallback !== false || !Array.isArray(indexes) ||
      indexes.length < 2 || indexes.length > 3 || new Set(indexes).size !== indexes.length ||
      indexes.some(index => !Number.isInteger(index) || index < 1 || index > meaningOptions.length)) {
    return null;
  }
  const question = `${indexes.map(index => meaningOptions[index - 1]).join('，还是')}？`;
  if (response.candidates?.[0] !== question) return null;
  const options = verifiedQuestionOptions(question, originalOutput, boards, intl);
  if (options.length !== indexes.length) return null;
  const signature = items => JSON.stringify(items.map(option => normalizeQuestionKey(option.sentence)).sort());
  if (askedQuestions.some(previous =>
    signature(verifiedQuestionOptions(previous, originalOutput, boards, intl)) === signature(options))) {
    return null;
  }
  return { question, options };
}
