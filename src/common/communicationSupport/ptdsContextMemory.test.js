import boardsFixture from '../../api/boards.json';
import zhMessages from '../../translations/zh-CN.communication';
import { buildWorkspaceCorrectionMemory } from './correctionMemory';
import { applyMissingTokenResolutions } from './missingTokens';
import { buildReceiverMeaningAssessment } from './receiverContract';
import { buildPictogramSemantics } from './pictogramSemantics';
import { buildDevicePrivateRuntimePictogram } from './runtimePictogram';
import { normalizeCommunicationMissingTokens } from './storage';
import { createCommunicationRepository } from './repository';
import { buildReceiverCorrectionFromEdit } from './receiverLifecycle';
import {
  buildReceiverHistoryEntry,
  buildReceiverLoopState,
  replaceReceiverReviewItem
} from './receiverPipeline';
import {
  applyCommunicationContextGuards,
  matchTextToCommunicationTiles
} from './symbolMatching';

const person = 'temperature:person-sensation';
const object = 'temperature:drink-object';
const personCold = 'daily-concept-cold';
const coldWater = 'tuyujia-builtin-cold-water';
const textPerson = '你冷不冷？';
const textDrink = '我要喝冷水';
const textObject = '这杯水很冷';
const splitDrink = ['我', '要', '喝', '冷', '水'];
const alternatives = ['person-alternative', 'object-alternative'];
const fixture = [
  ...boardsFixture.advanced,
  {
    id: 'ptds-test-alternatives',
    name: '测试候选',
    tiles: alternatives.map((id, i) => ({
      id,
      label: i === 0 ? '体感低温' : '低温饮品',
      image: '/' + id + '.svg'
    }))
  }
];
const intl = {
  messages: zhMessages,
  formatMessage: ({ id }) => zhMessages[id] || id
};
const run = (text, options = {}) =>
  matchTextToCommunicationTiles(text, fixture, { intl, ...options }).matches;

function makeRepository() {
  const values = new Map();
  let id = 0;
  const config = {
    storage: {
      getItem: key => values.get(key) || null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key)
    },
    now: () => 1700000000000,
    createId: prefix => prefix + '-' + ++id
  };
  const repository = createCommunicationRepository(config);
  const workspaceId = repository.loadCommunicationIdentity().workspaceId;
  return {
    repository,
    reload: () => createCommunicationRepository(config),
    memory: corrections =>
      buildWorkspaceCorrectionMemory(corrections, {
        workspaceId,
        now: 1700000000000
      })
  };
}

function learn(repository, text, tokens, imageIndex, options = {}) {
  const state = buildReceiverLoopState(text, fixture, {
    intl,
    preSegmented: tokens
  });
  const before = state.reviewItems;
  const item = before.find(
    value => value.token === '冷' || value.token === '冷水'
  );
  const candidate = run(imageIndex === 0 ? '体感低温' : '低温饮品', {
    preSegmented: [imageIndex === 0 ? '体感低温' : '低温饮品']
  })[0].tile;
  expect(candidate.id).toBe(alternatives[imageIndex]);
  const draft = repository.createReceiverDraft(
    buildReceiverHistoryEntry(text, before)
  );
  // Model semantically reviewed test alternatives without registering them
  // as automatic matches for the baseline cold token.
  const semantics = buildPictogramSemantics({ token: item.token });
  const after = replaceReceiverReviewItem(before, item.id, {
    ...candidate,
    tile: {
      ...candidate.tile,
      pictogramSemantics: {
        ...semantics,
        conceptId: semantics.queryConceptId,
        relation: 'reviewed',
        requiresReview: false
      }
    }
  });
  return repository.appendReceiverCorrection(
    buildReceiverCorrectionFromEdit(
      draft,
      'replace_pictogram',
      before,
      after,
      item.id,
      options
    )
  );
}

function coldMatches(matches) {
  return matches.filter(item => /冷/.test(item.token));
}

function visualMeaning(matches) {
  return matches.map(item => [
    item.token,
    item.tile && item.tile.id,
    item.tile && item.tile.displayLabel
  ]);
}

test('AAC-PTDS-01 preserves real segmentation and bundled cold concepts', () => {
  const sensation = run(textPerson);
  const drink = run(textDrink);
  expect(sensation.map(item => item.token)).toEqual([
    '你',
    '冷',
    '不',
    '冷',
    '？'
  ]);
  expect(drink.map(item => item.token)).toEqual(['我', '要', '喝', '冷水']);
  expect(coldMatches(sensation).map(item => item.tile.id)).toEqual([
    personCold,
    personCold
  ]);
  expect(coldMatches(drink)[0].tile.id).toBe(coldWater);
  expect(coldMatches(run(textObject))[0].tile).toBeNull();
  expect(
    coldMatches(run(textDrink, { preSegmented: splitDrink }))[0].tile
  ).toBeNull();
});

test.each([
  [textPerson, ['你', '冷', '不', '冷', '？'], 0, person],
  [textDrink, splitDrink, 1, object]
])(
  'reloads learned context for %s and keeps the other sense intact',
  (text, preSegmented, imageIndex, contextKey) => {
    const { repository, reload, memory } = makeRepository();
    expect(learn(repository, text, preSegmented, imageIndex)).toMatchObject({
      contextScope: contextKey,
      senseKey: contextKey,
      isUsedForLearning: true
    });
    const correctionMemory = memory(reload().loadReceiverCorrections());
    expect(correctionMemory.rules[0]).toMatchObject({
      token: '冷',
      contextKey
    });
    for (const item of coldMatches(
      run(text, { preSegmented, correctionMemory })
    )) {
      expect(item.tile.id).toBe(alternatives[imageIndex]);
      expect(item.correctionDecision).toEqual({
        status: 'applied',
        reason: 'matched-sense-context',
        contextKey
      });
    }

    const otherContexts =
      imageIndex === 0
        ? [[textDrink], [textObject], [textDrink, splitDrink]]
        : [[textPerson]];
    for (const [otherText, tokens] of otherContexts) {
      expect(
        visualMeaning(
          run(otherText, { preSegmented: tokens, correctionMemory })
        )
      ).toEqual(visualMeaning(run(otherText, { preSegmented: tokens })));
    }
    const opposite =
      imageIndex === 0
        ? run(textDrink, { preSegmented: splitDrink, correctionMemory })
        : run(textPerson, { correctionMemory });
    expect(coldMatches(opposite)[0].correctionDecision).toMatchObject({
      status: 'skipped-context-mismatch',
      skippedRuleContexts: [contextKey]
    });
  }
);

test('one-time confirmation survives reload without becoming a learned rule', () => {
  const { repository, reload, memory } = makeRepository();
  learn(repository, textPerson, undefined, 0, { isUsedForLearning: false });
  const corrections = reload().loadReceiverCorrections();
  expect(corrections[0]).toMatchObject({
    contextScope: person,
    isUsedForLearning: false
  });
  const correctionMemory = memory(corrections);
  expect(correctionMemory.rules).toEqual([]);
  expect(visualMeaning(run(textPerson, { correctionMemory }))).toEqual(
    visualMeaning(run(textPerson))
  );
});

test.each([
  ['冷', person, false, 'missing-context-condition'],
  [textPerson, null, false, 'unscoped-rule-on-context-sensitive-token'],
  [textPerson, person, true, 'conflicting-correction-rules']
])(
  'retains the original cold match in %s when the rule requires confirmation',
  (text, contextScope, conflict, reason) => {
    const { memory } = makeRepository();
    const base = {
      action: 'replace_pictogram',
      normalizedToken: '冷',
      contextScope,
      isUsedForLearning: true,
      createdAt: 1700000000000
    };
    // Obtain the workspace identifier without manufacturing an entry shape.
    const workspaceId = memory([]).workspaceId;
    const corrections = [
      { ...base, workspaceId, pictogramIdAfter: alternatives[0] }
    ];
    if (conflict)
      corrections.push({
        ...base,
        workspaceId,
        pictogramIdAfter: alternatives[1]
      });
    const correctionMemory = memory(corrections);
    const result = run(text, { correctionMemory });
    expect(visualMeaning(result)).toEqual(visualMeaning(run(text)));
    coldMatches(result).forEach(item => {
      expect(item.correctionDecision).toMatchObject({
        status: 'pending-confirmation',
        reason
      });
    });
  }
);

test('rejects a cold drink picture for body sensation while preserving an explicit choice', () => {
  const sensation = run(textPerson);
  const drinkPicture = coldMatches(run(textDrink))[0].tile;
  const mixed = sensation.map(item =>
    item.token === '冷'
      ? { ...item, tile: drinkPicture, source: 'corrected' }
      : item
  );
  expect(
    coldMatches(applyCommunicationContextGuards(mixed, [])).every(
      item => item.tile === null
    )
  ).toBe(true);
  expect(
    coldMatches(
      applyCommunicationContextGuards(mixed, [], {
        preserveExplicitChoices: true
      })
    ).every(item => item.tile.id === coldWater)
  ).toBe(true);
});

test('learns the whole cold-water token without treating it as a sensation', () => {
  const { repository, reload, memory } = makeRepository();
  expect(learn(repository, textDrink, undefined, 1)).toMatchObject({
    normalizedToken: '冷水',
    contextScope: object,
    isUsedForLearning: true
  });
  const correctionMemory = memory(reload().loadReceiverCorrections());
  expect(coldMatches(run(textDrink, { correctionMemory }))[0]).toMatchObject({
    tile: { id: alternatives[1] },
    correctionDecision: { status: 'applied', contextKey: object }
  });
  expect(visualMeaning(run(textPerson, { correctionMemory }))).toEqual(
    visualMeaning(run(textPerson))
  );
});

test('buildReceiverLoopState forwards pending-confirmation correctionDecision to receiverMeaningAssessment', () => {
  const { memory } = makeRepository();
  const workspaceId = memory([]).workspaceId;
  const correctionMemory = memory([
    {
      action: 'replace_pictogram',
      normalizedToken: '冷',
      contextScope: person,
      isUsedForLearning: true,
      createdAt: 1700000000000,
      workspaceId,
      pictogramIdAfter: alternatives[0]
    },
    {
      action: 'replace_pictogram',
      normalizedToken: '冷',
      contextScope: person,
      isUsedForLearning: true,
      createdAt: 1700000000000,
      workspaceId,
      pictogramIdAfter: alternatives[1]
    }
  ]);
  const state = buildReceiverLoopState('我很冷', fixture, {
    intl,
    correctionMemory
  });
  const coldItem = state.reviewItems.find(item => item.token === '冷');
  expect(coldItem.correctionDecision).toMatchObject({
    status: 'pending-confirmation',
    reason: 'conflicting-correction-rules'
  });
  const meaning = buildReceiverMeaningAssessment('我很冷', state.reviewItems);
  expect(meaning.requiresAssistance).toBe(true);
  expect(meaning.unresolvedMeaningItems).toContainEqual(
    expect.objectContaining({
      token: '冷',
      reason: 'conflicting-correction-rules'
    })
  );
});

test('missing-token backfill enforces contextScope, rejects unscoped cold, and tolerates load order', () => {
  const neutralSelfChosen = buildDevicePrivateRuntimePictogram({
    recordId: 'person-custom-z',
    label: '自选图',
    image: 'data:image/png;base64,cGVyc29uLXo='
  });
  const drinkCustom = buildDevicePrivateRuntimePictogram({
    recordId: 'drink-custom-d',
    label: '自选冰饮',
    image: 'data:image/png;base64,ZHJpbmstZA=='
  });
  const personRecord = {
    id: 'missing-cold-person',
    normalizedToken: '冷',
    status: 'resolved',
    contextScope: person,
    resolvedPictogramId: neutralSelfChosen.id,
    resolvedPictogram: neutralSelfChosen,
    reviewedByCaregiver: true,
    updatedAt: 100
  };
  const drinkRecord = {
    id: 'missing-cold-drink',
    normalizedToken: '冷',
    status: 'resolved',
    contextScope: object,
    resolvedPictogramId: drinkCustom.id,
    resolvedPictogram: drinkCustom,
    reviewedByCaregiver: true,
    updatedAt: 200
  };
  const waterTooCold = [
    {
      id: 'r1',
      token: '水',
      tile: { id: 'w', tile: { id: 'w', label: '水', image: '/w.svg' } }
    },
    { id: 'r2', token: '太', tile: null },
    { id: 'r3', token: '冷', tile: null }
  ];
  const areYouCold = [
    {
      id: 'q1',
      token: '你',
      tile: { id: 'y', tile: { id: 'y', label: '你', image: '/y.svg' } }
    },
    { id: 'q2', token: '冷', tile: null },
    { id: 'q3', token: '不', tile: null },
    { id: 'q4', token: '冷', tile: null }
  ];

  // Even when a valid device-private pictogram exists for person-sensation, it must not leak into 水太冷
  expect(
    applyMissingTokenResolutions(waterTooCold, [personRecord], [], '水太冷')[2]
      .tile
  ).toBeNull();
  expect(
    applyMissingTokenResolutions(areYouCold, [personRecord], [], '你冷不冷')[1]
      .tile.id
  ).toBe(neutralSelfChosen.id);

  const unscopedRecord = {
    id: 'missing-cold-legacy',
    normalizedToken: '冷',
    status: 'resolved',
    resolvedPictogramId: neutralSelfChosen.id,
    resolvedPictogram: neutralSelfChosen,
    reviewedByCaregiver: true,
    updatedAt: 50
  };
  expect(
    applyMissingTokenResolutions(
      waterTooCold,
      [unscopedRecord],
      [],
      '水太冷'
    )[2].tile
  ).toBeNull();

  for (const rawOrder of [
    [personRecord, drinkRecord],
    [drinkRecord, personRecord]
  ]) {
    const restored = normalizeCommunicationMissingTokens(rawOrder);
    expect(restored).toHaveLength(2);
    expect(
      applyMissingTokenResolutions(waterTooCold, restored, [], '水太冷')[2].tile
        .id
    ).toBe(drinkCustom.id);
    const sensationApplied = applyMissingTokenResolutions(
      areYouCold,
      restored,
      [],
      '你冷不冷'
    );
    expect(sensationApplied[1].tile.id).toBe(neutralSelfChosen.id);
    expect(sensationApplied[3].tile.id).toBe(neutralSelfChosen.id);
  }
});
