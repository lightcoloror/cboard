import boards from '../../api/boards.json';
import zhMessages from '../../translations/zh-CN.communication';
import { buildWorkspaceCorrectionMemory } from './correctionMemory';
import { applyMissingTokenResolutions } from './missingTokens';
import { buildReceiverMeaningAssessment } from './receiverContract';
import { createCommunicationRepository } from './repository';
import { buildDevicePrivateRuntimePictogram } from './runtimePictogram';
import { matchTextToCommunicationTiles } from './symbolMatching';

const variants = ['', '请', '麻烦', '能不能'].flatMap(prefix =>
  [[], ['妈妈', '说'], ['医生', '说']].flatMap(shell =>
    [['妈妈', '爸爸'], ['爸爸', '妈妈']].map(([sender, recipient]) => {
      const tokens = [
        ...shell,
        ...(prefix ? [prefix] : []),
        sender,
        '把',
        '水',
        '递给',
        recipient
      ];
      return [tokens.join(''), tokens];
    })
  )
);

test.each(variants)(
  '%s requires confirmation only for indistinguishable roles',
  (text, tokens) => {
    const assess = sameImage =>
      buildReceiverMeaningAssessment(
        text,
        tokens.map((token, index) => {
          const image =
            sameImage && /^(妈妈|爸爸)$/.test(token)
              ? '/shared.png'
              : '/' + token + '.png';
          return {
            id: 'row-' + index,
            token,
            tile: { tile: { id: token, label: token, image } }
          };
        })
      );
    const directionGap = expect.objectContaining({
      token: '递给方向',
      reason: 'transfer-direction-needs-confirmation'
    });
    const same = assess(true);
    expect(same.requiresAssistance).toBe(true);
    expect(same.unresolvedMeaningItems).toContainEqual(directionGap);
    expect(assess(false).unresolvedMeaningItems).not.toContainEqual(
      directionGap
    );
  }
);

const workspaceId = 'ptds-fuzz-workspace';
const now = 1700000000000;
const sensation = 'temperature:person-sensation';
const drink = 'temperature:drink-object';
const cases = [
  ['水太冷，我也冷', [drink, sensation]],
  ['我冷，但水不冷', [sensation, drink]]
];
const rules = [sensation, drink].map((contextScope, index) => {
  const id = 'custom-cold-' + index;
  const label = index === 0 ? '体感低温' : '低温饮品';
  const image = 'data:image/png;base64,' + (index === 0 ? 'YQ==' : 'Yg==');
  const privatePicture = buildDevicePrivateRuntimePictogram({
    recordId: id,
    label,
    image
  });
  return {
    tile: { id, label, image },
    correction: {
      id,
      expressionId: 'draft-' + index,
      workspaceId,
      contextScope,
      normalizedToken: '冷',
      action: 'replace_pictogram',
      pictogramIdAfter: id,
      isUsedForLearning: true,
      createdAt: now
    },
    missing: {
      id,
      normalizedToken: '冷',
      contextScope,
      status: 'resolved',
      resolvedPictogramId: privatePicture.id,
      resolvedPictogram: privatePicture,
      reviewedByCaregiver: true,
      updatedAt: now
    }
  };
});
const customBoard = {
  id: 'cold-alternatives',
  name: '测试候选',
  tiles: rules.map(rule => rule.tile)
};
const intl = {
  messages: zhMessages,
  formatMessage: ({ id }) => zhMessages[id] || id
};
const match = (text, correctionMemory, preSegmented) =>
  matchTextToCommunicationTiles(text, [...boards.advanced, customBoard], {
    intl,
    correctionMemory,
    preSegmented
  }).matches;
const coldRows = rows => rows.filter(row => /^(?:不)?冷$/.test(row.token));
const rulesFor = scopes =>
  scopes.map(scope =>
    rules.find(rule => rule.correction.contextScope === scope)
  );

test.each(cases)('%s matches each use of 冷 independently', (text, scopes) => {
  expect(
    coldRows(match(text)).map(row => [row.token, row.tile?.id ?? null])
  ).toEqual(
    scopes.map(scope => [
      scope === drink && text.includes('不冷') ? '不冷' : '冷',
      scope === sensation ? 'daily-concept-cold' : null
    ])
  );
});

test.each(cases)(
  '%s preserves matching and backfill across reversed storage order',
  (text, scopes) => {
    // Exercise two rules for the same token through the manual segmentation API.
    // Automatic segmentation keeps 不冷 together in the negated clause.
    const tokens =
      text === cases[1][0]
        ? ['我', '冷', '，', '但', '水', '不', '冷']
        : undefined;
    const baseline = match(text, undefined, tokens);
    const run = ordered => {
      const values = new Map();
      const config = {
        storage: {
          getItem: key => values.get(key) ?? null,
          setItem: (key, value) => values.set(key, value),
          removeItem: key => values.delete(key)
        }
      };
      const writer = createCommunicationRepository(config);
      writer.overwriteReceiverCorrections(ordered.map(rule => rule.correction));
      writer.overwriteMissingTokens(ordered.map(rule => rule.missing));
      const reader = createCommunicationRepository(config);
      const corrections = reader.loadReceiverCorrections();
      const missing = reader.loadMissingTokens();
      expect(corrections).toHaveLength(2);
      expect(missing).toHaveLength(2);
      const memory = buildWorkspaceCorrectionMemory(corrections, {
        workspaceId,
        now
      });
      const gaps = baseline.map((row, index) => ({
        ...row,
        id: 'gap-' + index,
        ...(row.token === '冷' ? { tile: null } : {})
      }));
      return {
        match: match(text, memory, tokens),
        backfill: applyMissingTokenResolutions(gaps, missing, [], text)
      };
    };
    const forward = run(rules);
    expect(run([...rules].reverse())).toEqual(forward);
    expect(coldRows(forward.match).map(row => row.tile?.id)).toEqual(
      rulesFor(scopes).map(rule => rule.tile.id)
    );
    expect(coldRows(forward.backfill).map(row => row.tile?.id)).toEqual(
      rulesFor(scopes).map(rule => rule.missing.resolvedPictogramId)
    );
  }
);
