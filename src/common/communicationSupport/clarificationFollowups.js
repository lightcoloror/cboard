import {
  buildReceiverLoopState,
  buildReceiverOutputPreview
} from './receiverPipeline';
import {
  getLocalPictogramCandidates,
  isPictogramSemanticMatchAllowed
} from './pictogramSemantics';
import {
  hasEquivalentReceiverPicture,
  isGrammaticalFunctionWord,
  isReceiverPunctuation
} from './receiverContract';
import { buildCommunicationTileCatalog } from './symbolMatching';
import {
  enforceNegationPolarityGuard,
  isNegationExpressionLabel
} from './phraseSuggestions';

export const EXPRESSION_CLARIFICATION_FOLLOWUP = 'clarification-followup';

const DRINKABLE = /^(水|温水|开水|温开水|凉水|凉白开|凉开水|常温水|茶|咖啡|牛奶|豆浆|果汁|橙汁|苹果汁|汤)$/u;
const ANY_DRINKABLE_WORDS = /^(水|温水|开水|温开水|凉水|凉白开|凉开水|常温水|冷水|冰水|冰开水|加冰水|冰镇水|热水|茶|咖啡|牛奶|豆浆|果汁|橙汁|苹果汁|汤)$/u;
const EDIBLE = /^(鸡蛋|苹果|香蕉|面包|米饭|面条|饼干|馒头|包子|橙子|葡萄|鱼|肉|蔬菜|水果)$/u;
const TRANSFERABLE = /^(杯子|水杯|茶杯|勺子|碗|盘子|书|眼镜|钥匙|手机|耳机|毛巾|瓶子|牙刷|纸巾|笔)$/u;
const SPILL_WORDS = /^(洒了|洒|洒出来)$/u;
const DROP_WORDS = /^(掉了|掉|掉下来|掉落)$/u;
const CANNOT_FIND_WORDS = /^(找不到|找不到了|不见了|丢了)$/u;
const COOL_WATER_WORDS = /^(冷水|凉水|凉白开|凉开水|常温水)$/u;
const ICE_WATER_WORDS = /^(冰水|冰开水|加冰水|冰镇水)$/u;
const HOT_WATER_WORDS = /^(热水|开水)$/u;
const NEGATION_WORDS = /^(不|不要)$/u;
const DESIRE_WORDS = /^(想|要|想要|需要)$/u;
const REPLY_SHELL_PREFIX = /^(?:你是说|你是不是|是不是|你是|是|那)/u;
const REPLY_TRAILING_PARTICLES = /(?:吗|么|呢|吧|啊|呀)+$/u;
const REPLY_IGNORED_WORDS = new Set(['请', '吧', '啊', '呀', '吗', '么', '呢']);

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

function expandActionNegationVisuals(output, boards, intl) {
  if (!Array.isArray(output) || !output.length) return output;
  if (!output.some(item => getEffectiveLabel(item) === '找不到')) {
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
    if (getEffectiveLabel(item) === '找不到') {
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
  for (const item of reviewItems) {
    const image = item.tile?.tile?.image;
    if (
      image &&
      item.matchType !== 'partial' &&
      hasEquivalentReceiverPicture(item.token, item.tile)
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

  const hasExplicitNegation = labels.some(isNegationExpressionLabel);
  const nonSpeaker = labels[0] === '我' ? labels.slice(1) : labels;
  if (nonSpeaker.length === 2 && !hasExplicitNegation) {
    const drink = nonSpeaker.find(label => ANY_DRINKABLE_WORDS.test(label));
    const spill = nonSpeaker.find(label => SPILL_WORDS.test(label));
    if (drink && spill && drink !== spill) {
      const sentence = `${drink}洒了。`;
      return {
        localSentence: sentence,
        candidates: [sentence],
        needsPartnerChoice: false
      };
    }

    const coolWater = nonSpeaker.find(label => COOL_WATER_WORDS.test(label));
    if (
      coolWater &&
      nonSpeaker.every(
        label =>
          label === '水' ||
          DESIRE_WORDS.test(label) ||
          COOL_WATER_WORDS.test(label)
      )
    ) {
      const sentence = `我要${coolWater}。`;
      return {
        localSentence: sentence,
        candidates: [sentence],
        needsPartnerChoice: false
      };
    }

    const iceWater = nonSpeaker.find(label => ICE_WATER_WORDS.test(label));
    if (
      iceWater &&
      nonSpeaker.every(
        label =>
          label === '水' ||
          DESIRE_WORDS.test(label) ||
          ICE_WATER_WORDS.test(label)
      )
    ) {
      const sentence = `我要${iceWater}。`;
      return {
        localSentence: sentence,
        candidates: [sentence],
        needsPartnerChoice: false
      };
    }

    const hotWater = nonSpeaker.find(label => HOT_WATER_WORDS.test(label));
    if (
      hotWater &&
      nonSpeaker.every(
        label =>
          label === '水' ||
          DESIRE_WORDS.test(label) ||
          HOT_WATER_WORDS.test(label)
      )
    ) {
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
    if (item && nonSpeaker.includes('哪里')) {
      const sentence = `我的${item}在哪里？`;
      return {
        localSentence: sentence,
        candidates: [sentence],
        needsPartnerChoice: false
      };
    }
  }

  if (nonSpeaker.length === 2) {
    const item = nonSpeaker.find(label => TRANSFERABLE.test(label));
    if (
      item &&
      nonSpeaker.some(label => CANNOT_FIND_WORDS.test(label)) &&
      nonSpeaker.every(label => label === item || CANNOT_FIND_WORDS.test(label))
    ) {
      const sentence = `我找不到${item}。`;
      return enforceNegationPolarityGuard(labels, {
        localSentence: sentence,
        candidates: [sentence],
        needsPartnerChoice: false
      });
    }
  }

  if (labels[0] === '我') {
    const rest = labels.slice(1);

    // A full 不要 gives an explicit refusal and must precede any temperature
    // or affirmative action template. Only a bare 不 before a food or drink
    // needs the refusal-versus-ownership clarification below.
    if (labels.length === 3 && rest[0] === '不要') {
      const sentence = `我不要${rest[1]}。`;
      return enforceNegationPolarityGuard(labels, {
        localSentence: sentence,
        candidates: [sentence],
        needsPartnerChoice: false
      });
    }
    if (
      labels.length === 3 &&
      rest[1] === '不要' &&
      !isNegationExpressionLabel(rest[0])
    ) {
      const sentence = `我不要${rest[0]}。`;
      return enforceNegationPolarityGuard(labels, {
        localSentence: sentence,
        candidates: [sentence],
        needsPartnerChoice: false
      });
    }

    if (!hasExplicitNegation) {
      const coolTerm = rest.find(label => COOL_WATER_WORDS.test(label));
      if (
        coolTerm &&
        rest.every(
          label =>
            label === '水' || label === '要' || COOL_WATER_WORDS.test(label)
        )
      ) {
        const sentence = `我要${coolTerm}。`;
        return {
          localSentence: sentence,
          candidates: [sentence],
          needsPartnerChoice: false
        };
      }
      const iceTerm = rest.find(label => ICE_WATER_WORDS.test(label));
      if (
        iceTerm &&
        rest.every(
          label =>
            label === '水' || label === '要' || ICE_WATER_WORDS.test(label)
        )
      ) {
        const sentence = `我要${iceTerm}。`;
        return {
          localSentence: sentence,
          candidates: [sentence],
          needsPartnerChoice: false
        };
      }
      const hasHot = rest.some(label => HOT_WATER_WORDS.test(label));
      if (
        hasHot &&
        rest.every(
          label =>
            label === '水' || label === '要' || HOT_WATER_WORDS.test(label)
        )
      ) {
        return {
          localSentence: '我要热水。',
          candidates: ['我要热水。'],
          needsPartnerChoice: false
        };
      }
    }

    const drinkObj = rest.find(label => ANY_DRINKABLE_WORDS.test(label));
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
    if (
      hasNegDrink &&
      ![`不喝${drinkObj}`, `不想喝${drinkObj}`, `不要喝${drinkObj}`].includes(
        rest.join('')
      )
    ) {
      const sentence = `我不想喝${drinkObj}。`;
      return enforceNegationPolarityGuard(labels, {
        localSentence: sentence,
        candidates: [sentence],
        needsPartnerChoice: false
      });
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
        return enforceNegationPolarityGuard(labels, {
          localSentence: sentence,
          candidates: [sentence],
          needsPartnerChoice: false
        });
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
      return enforceNegationPolarityGuard(labels, {
        localSentence: '我不想吃饭。',
        candidates: ['我不想吃饭。'],
        needsPartnerChoice: false
      });
    }

    if (labels.length === 3) {
      const negIndex = rest.findIndex(label => NEGATION_WORDS.test(label));
      const itemIndex = rest.findIndex(
        label => EDIBLE.test(label) || ANY_DRINKABLE_WORDS.test(label)
      );
      if (negIndex >= 0 && itemIndex >= 0 && negIndex !== itemIndex) {
        const object = rest[itemIndex];
        const literal = `${labels.join('')}。`;
        if (EDIBLE.test(object)) {
          const rejectSentence =
            object === '米饭' ? '我不想吃饭。' : `我不想吃${object}。`;
          return enforceNegationPolarityGuard(labels, {
            localSentence: literal,
            candidates: [rejectSentence, `那不是我的${object}。`],
            needsPartnerChoice: true
          });
        }
        if (ANY_DRINKABLE_WORDS.test(object)) {
          return enforceNegationPolarityGuard(labels, {
            localSentence: literal,
            candidates: [`我不想喝${object}。`, `那不是我的${object}。`],
            needsPartnerChoice: true
          });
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
    const iceWater = labels.includes('水')
      ? findCatalogTileByLabels(
          catalog,
          ['冰水'],
          ['tuyujia-builtin-ice-water']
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
    if (iceWater) {
      const tile = catalogItemToOutputTile(iceWater, '冰水');
      supplements.push({
        id: `supplement-${tile.id}`,
        label: '冰水',
        pictures: [{ token: '冰水', image: tile.image }],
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
    const dropCard = findCatalogTileByLabels(
      catalog,
      ['掉了'],
      ['tuyujia-builtin-drop']
    );
    const findCard = findCatalogTileByLabels(catalog, ['找'], ['S1QA7CcTQ9YW']);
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
  const labels = normalizeExpressionOutput(output).map(getEffectiveLabel);
  const drink = labels.find(label => DRINKABLE.test(label));
  if (drink) {
    if (drink === '水') {
      return [
        '水洒了，还是不想喝水？',
        '你要凉白开（冷水），还是冰水或热水？',
        '水洒了吗？'
      ];
    }
    return [`${drink}洒了，还是不想喝${drink}？`, `${drink}洒了吗？`];
  }
  const food = labels.find(label => EDIBLE.test(label));
  if (food) {
    if (food === '米饭') {
      return ['你不想吃饭吗？', `不想吃饭，还是把${food}递给你？`];
    }
    return [`你不想吃${food}吗？`, `不想吃${food}，还是把${food}递给你？`];
  }
  const obj = labels.find(label => TRANSFERABLE.test(label));
  if (obj) {
    return [
      `${obj}掉了，还是找不到${obj}？`,
      `${obj}掉了吗？`,
      `你找不到${obj}吗？`
    ];
  }
  return [];
}

function buildOptionFromReplySlice(sequenceSlice, replyOutput, originalOutput) {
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

  const sliceText = trimmed.map(item => item.originalToken).join('');
  const hadSecondPerson = /^(?:你是说你|你是不是|你是)/u.test(sliceText);
  const strippedText = sliceText
    .replace(REPLY_SHELL_PREFIX, '')
    .replace(REPLY_TRAILING_PARTICLES, '')
    .trim();
  if (!strippedText) return null;

  // Locate the tokens remaining in strippedText from the tail of trimmed.
  let remainingLength = strippedText.length;
  const keptItems = [];
  for (let i = trimmed.length - 1; i >= 0 && remainingLength > 0; i -= 1) {
    const token = String(trimmed[i].originalToken || '');
    keptItems.unshift(trimmed[i]);
    remainingLength -= token.length;
  }
  if (remainingLength !== 0 || !keptItems.length) return null;

  const hasMissingVisual = keptItems.some(item => {
    const token = String(item.originalToken || '');
    if (isReceiverPunctuation(token) || isGrammaticalFunctionWord(token)) {
      return false;
    }
    const outputItem = Number.isInteger(item.preparedOutputIndex)
      ? replyOutput[item.preparedOutputIndex]
      : null;
    if (
      !outputItem ||
      item.textOnly ||
      outputItem.textOnly ||
      !outputItem.image
    ) {
      return true;
    }
    if (item.matchType === 'partial' || item.source === 'unresolved') {
      return true;
    }
    const pseudoPicture = {
      id: item.pictogramId || outputItem.id,
      displayLabel: outputItem.label || item.label,
      labels: [outputItem.label || item.label].filter(Boolean),
      tile: {
        id: item.pictogramId || outputItem.id,
        label: outputItem.label || item.label,
        vocalization: outputItem.vocalization || outputItem.label,
        image: outputItem.image,
        pictogramSemantics: item.pictogramSemantics,
        pictogramAttribution: item.attribution || outputItem.attribution
      }
    };
    const reviewed = getLocalPictogramCandidates(token, [pseudoPicture])[0];
    if (reviewed) return reviewed.relation !== 'equivalent';
    if (isPictogramSemanticMatchAllowed(token, item.pictogramSemantics)) {
      return false;
    }
    return !hasEquivalentReceiverPicture(token, pseudoPicture);
  });

  if (hasMissingVisual) {
    return { valid: false };
  }

  const originalFirst = normalizeExpressionOutput(originalOutput)[0];
  let statement = strippedText;
  let reviewedOutput = keptItems
    .map(item =>
      Number.isInteger(item.preparedOutputIndex)
        ? replyOutput[item.preparedOutputIndex]
        : null
    )
    .filter(item => item && !item.textOnly && item.image);

  if (
    statement.startsWith('你') &&
    originalFirst &&
    getEffectiveLabel(originalFirst) === '我' &&
    originalFirst.image
  ) {
    statement = `我${statement.slice(1)}`;
    reviewedOutput = [
      { ...originalFirst },
      ...reviewedOutput.slice(keptItems[0]?.originalToken === '你' ? 1 : 0)
    ];
  } else if (
    (/^(不想|不要|找不到|想喝|想吃|想要|要)/u.test(statement) ||
      (hadSecondPerson && !statement.startsWith('我'))) &&
    originalFirst &&
    getEffectiveLabel(originalFirst) === '我' &&
    originalFirst.image
  ) {
    statement = `我${statement}`;
    reviewedOutput = [{ ...originalFirst }, ...reviewedOutput];
  }

  if (!/[。.!！?？]$/.test(statement)) {
    statement = `${statement}。`;
  }

  if (!reviewedOutput.length) return { valid: false };

  return {
    valid: true,
    sentence: statement,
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
export function extractClarificationReplyChoices(reply, originalOutput) {
  const sequence = Array.isArray(reply?.pictogramSequence)
    ? reply.pictogramSequence
    : [];
  const replyOutput = Array.isArray(reply?.output) ? reply.output : [];
  if (!sequence.length || !replyOutput.length) {
    return { canConfirmByPictures: false, mode: 'none', options: [] };
  }

  const separators = sequence.filter(item => item.originalToken === '还是');
  if (separators.length > 1) {
    return { canConfirmByPictures: false, mode: 'none', options: [] };
  }

  if (separators.length === 1) {
    const separatorIndex = sequence.indexOf(separators[0]);
    const beforeSlice = sequence.slice(0, separatorIndex);
    const afterSlice = sequence.slice(separatorIndex + 1);
    const firstOption = buildOptionFromReplySlice(
      beforeSlice,
      replyOutput,
      originalOutput
    );
    const secondOption = buildOptionFromReplySlice(
      afterSlice,
      replyOutput,
      originalOutput
    );
    if (!firstOption?.valid || !secondOption?.valid) {
      return { canConfirmByPictures: false, mode: 'choice', options: [] };
    }
    return {
      canConfirmByPictures: true,
      mode: 'choice',
      options: [firstOption, secondOption]
    };
  }

  const singleOption = buildOptionFromReplySlice(
    sequence,
    replyOutput,
    originalOutput
  );
  if (!singleOption?.valid) {
    return { canConfirmByPictures: false, mode: 'yes-no', options: [] };
  }
  return {
    canConfirmByPictures: true,
    mode: 'yes-no',
    options: [singleOption]
  };
}
