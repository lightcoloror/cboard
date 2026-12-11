'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const validation = path.resolve(root, '../../tuyujia-ptds-validation-20261211');
const fixture = require('../src/common/communicationSupport/fixtures/ptdsValidationPairs.json');
const baseline = require(path.join(validation, 'baseline-ptds-probes-4770d60d.json'));
const baselineCorpora = require(path.join(validation, 'baseline-aac-corpora-4770d60d.json'));
const { corpora, verifyFrozen } = require('./evaluateAacRegression.cjs');
const { loadCore, checkCorpus, evaluateLocal } = require('./evaluateCommunicationSegmentation.cjs');

const sha = value => crypto.createHash('sha256').update(value).digest('hex');

function loadModules() {
  const directory = path.join(root, 'src/common/communicationSupport');
  const translation = path.join(root, 'src/translations/zh-CN.communication.js');
  const previous = require.extensions['.js'];
  require.extensions['.js'] = (module, filename) => {
    if (!filename.startsWith(directory + path.sep) && filename !== translation) {
      return previous(module, filename);
    }
    const result = require('@babel/core').transformSync(fs.readFileSync(filename, 'utf8'), {
      filename,
      babelrc: false,
      configFile: false,
      plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')]
    });
    module._compile(result.code, filename);
  };
  try {
    return Object.fromEntries(
      [
        'symbolMatching',
        'correctionMemory',
        'receiverContract',
        'receiverPipeline',
        'pictogramSemantics',
        'pictogramVisualReview',
        'missingTokens',
        'matchingDiagnostics',
        'expressionPictureChoices',
        'receiverChoice',
        'clauseIr'
      ].map(name => [name, require(path.join(directory, name + '.js'))])
    );
  } finally {
    require.extensions['.js'] = previous;
  }
}

const summaryMatch = item => ({
  token: item.token,
  tileId: item.tile?.id ?? item.tile?.tile?.id ?? null,
  label: item.tile?.displayLabel ?? item.tile?.tile?.label ?? null,
  image: item.tile?.tile?.image ?? item.tile?.image ?? null,
  correctionDecision: item.correctionDecision ?? null
});

function evaluatePtds01Case(caseItem, spec) {
  const coldMatches = (caseItem?.draft?.matches || []).filter(m => /冷/.test(m.token));
  const actualTileIds = coldMatches.map(m => m.tileId);
  const expectedIds = spec.expectedColdTileIds || [];
  const forbiddenHit = (caseItem?.draft?.matches || []).some(m =>
    (spec.forbiddenTileIds || []).includes(m.tileId)
  );
  const expectedMatch =
    actualTileIds.length === expectedIds.length &&
    actualTileIds.every((id, index) => id === expectedIds[index]);
  const decisionMatch =
    spec.expectedDecisionStatus === undefined
      ? true
      : coldMatches.every(
          m => (m.correctionDecision?.status ?? null) === spec.expectedDecisionStatus
        );
  return {
    falseCrossContext: forbiddenHit,
    passed: !forbiddenHit && expectedMatch && decisionMatch
  };
}

function evaluateReportPass(report, pairFixture = fixture) {
  const comparisons = report?.corpora || {};
  const expectedCounts = { original: 20, expansion: 40, frozen: 20 };
  const regression =
    Object.keys(expectedCounts).some(name => !comparisons[name]) ||
    Object.entries(comparisons).some(
      ([name, c]) =>
        !c.corpusSha256?.equal ||
        c.sourcePreserved?.draft !== expectedCounts[name] ||
        c.sourcePreserved?.count !== expectedCounts[name] ||
        c.meanReferenceBoundaryF1?.delta < -1e-12 ||
        c.exactReferenceBoundaries?.delta < 0
    );

  const ptds01Specs = pairFixture['AAC-PTDS-01'] || [];
  const ptds01Cases = report?.cases?.['AAC-PTDS-01']?.cases || [];
  const ptds01Ok =
    ptds01Cases.length === ptds01Specs.length &&
    ptds01Specs.every(spec => {
      const actual = ptds01Cases.find(item => item.id === spec.id);
      return Boolean(actual) && evaluatePtds01Case(actual, spec).passed;
    });

  const ptds02Specs = pairFixture['AAC-PTDS-02']?.cases || [];
  const ptds02Draft = report?.cases?.['AAC-PTDS-02']?.draft || [];
  const ptds02Ok =
    ptds02Draft.length === ptds02Specs.length &&
    ptds02Specs.every(spec => {
      const item = ptds02Draft.find(entry => entry.text === spec.text);
      const evalRes = item?.evaluation;
      if (!evalRes || evalRes.token !== spec.token) return false;
      const finalId = evalRes.finalPictogram?.id || null;
      const excluded = Array.isArray(evalRes.excluded) ? evalRes.excluded : [];
      if (finalId !== spec.expectedFinalId) return false;
      if (excluded.some(ex => ex.id === finalId)) return false;
      return (spec.expectedExcludedIds || []).every(exId =>
        excluded.some(
          ex =>
            ex.id === exId &&
            (!spec.expectedExclusionReason || ex.reason === spec.expectedExclusionReason)
        )
      );
    });

  const ptds03Draft = report?.cases?.['AAC-PTDS-03']?.draft;
  const ptds03Ok = Boolean(
    ptds03Draft &&
      ptds03Draft.expressionReview &&
      ptds03Draft.expressionReview.directions?.length === 2 &&
      !ptds03Draft.indistinguishableReview &&
      ptds03Draft.visualDistinction?.distinguishable === true &&
      ptds03Draft.receiverChoices?.length === 2 &&
      ptds03Draft.sameImage?.requiresAssistance === true &&
      ptds03Draft.sameImage?.unresolvedMeaningItems?.some(
        g => g.reason === 'transfer-direction-needs-confirmation'
      ) &&
      Array.isArray(ptds03Draft.prefixedSameImage) &&
      ptds03Draft.prefixedSameImage.length ===
        (pairFixture['AAC-PTDS-03']?.prefixedSameImageTexts || []).length &&
      ptds03Draft.prefixedSameImage.every(
        item =>
          item.requiresAssistance === true &&
          item.unresolvedMeaningItems?.some(
            g => g.reason === 'transfer-direction-needs-confirmation'
          )
      )
  );

  const ptds04Draft = report?.cases?.['AAC-PTDS-04']?.draft;
  const ptds04Id = pairFixture['AAC-PTDS-04']?.id;
  const ptds04Ok = Boolean(
    ptds04Draft &&
      ptds04Draft.stale?.requiresReReview === true &&
      !ptds04Draft.stale?.finalPictogram &&
      ptds04Draft.staleByDigestLookup?.valid === false &&
      ptds04Draft.staleByDigestLookup?.reason === 'image-digest-changed' &&
      ptds04Draft.renewed?.finalPictogram?.id === ptds04Id &&
      ptds04Draft.verified?.valid === false
  );

  const crossContextFalseReuseCount =
    report?.cases?.['AAC-PTDS-01']?.crossContextFalseReuseCount;
  const probesPass = ptds01Ok && ptds02Ok && ptds03Ok && ptds04Ok;
  const pass = !regression && crossContextFalseReuseCount === 0 && probesPass;
  return { pass, probesPass, regression, ptds01Ok, ptds02Ok, ptds03Ok, ptds04Ok };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== '--out-dir')) {
    throw Error('INVALID_ARGUMENTS');
  }
  const out = args.length ? path.resolve(args[1]) : validation;
  if (!fs.statSync(out).isDirectory()) throw Error('OUTPUT_DIRECTORY_REQUIRED');

  const m = loadModules();
  const core = loadCore();
  const invariant = {
    boardsSha256: sha(fs.readFileSync(path.join(root, 'src/api/boards.json'))),
    semanticsVersion: m.pictogramSemantics.PICTOGRAM_SEMANTICS_VERSION,
    correctionMemoryContractVersion:
      m.correctionMemory.RECEIVER_CORRECTION_MEMORY_CONTRACT_VERSION,
    maxMissingTokenSuggestions: m.missingTokens.MAX_MISSING_TOKEN_SUGGESTIONS
  };
  for (const [k, v] of Object.entries(invariant)) {
    if (v !== baseline[k]) throw Error('BASELINE_INVARIANT_MISMATCH:' + k);
  }
  if (
    invariant.semanticsVersion !== '2026-10-18.2' ||
    invariant.correctionMemoryContractVersion !== 1 ||
    invariant.maxMissingTokenSuggestions !== 4
  ) {
    throw Error('CONTRACT_VERSION_MISMATCH');
  }

  let preExistingVerifyFrozenMismatch = false;
  try {
    verifyFrozen();
  } catch (e) {
    if (e.message !== 'FROZEN_CORPUS_CHANGED_REQUIRES_NEW_VERSION') throw e;
    preExistingVerifyFrozenMismatch = true;
  }

  const results = {};
  const comparisons = {};
  for (const [name, corpus] of Object.entries(corpora)) {
    const rows = evaluateLocal(core, checkCorpus(corpus));
    const result = {
      corpusSha256: sha(JSON.stringify(corpus)),
      count: rows.length,
      sourcePreserved: rows.filter(x => x.sourcePreserved).length,
      meanReferenceBoundaryF1:
        rows.reduce((s, x) => s + x.referenceBoundaryScore.f1, 0) / rows.length,
      exactReferenceBoundaries: rows.filter(x => x.referenceBoundaryScore.f1 === 1)
        .length,
      requiresHumanSemanticReview: true,
      rows
    };
    const old = baselineCorpora.results[name];
    results[name] = result;
    comparisons[name] = {
      corpusSha256: {
        baseline: old.corpusSha256,
        draft: result.corpusSha256,
        equal: old.corpusSha256 === result.corpusSha256
      },
      sourcePreserved: {
        baseline: old.sourcePreserved,
        draft: result.sourcePreserved,
        count: result.count
      },
      meanReferenceBoundaryF1: {
        baseline: old.meanReferenceBoundaryF1,
        draft: result.meanReferenceBoundaryF1,
        delta: result.meanReferenceBoundaryF1 - old.meanReferenceBoundaryF1
      },
      exactReferenceBoundaries: {
        baseline: old.exactReferenceBoundaries,
        draft: result.exactReferenceBoundaries,
        delta: result.exactReferenceBoundaries - old.exactReferenceBoundaries
      }
    };
  }

  let reviewSeq = 0;
  const createId = prefix => `${prefix}_${++reviewSeq}`;

  const boards = [
    ...core.boards,
    {
      id: 'ptds-test-alternatives',
      name: 'synthetic',
      tiles: [
        { id: 'custom-person-cold', label: '体感低温', image: '/synthetic/person-cold.png' },
        { id: 'custom-drink-cold', label: '低温饮品', image: '/synthetic/drink-cold.png' }
      ]
    }
  ];
  const makeMemory = (contextScope, pictogramIdAfter) =>
    m.correctionMemory.buildWorkspaceCorrectionMemory(
      [
        {
          action: 'replace_pictogram',
          normalizedToken: '冷',
          contextScope,
          isUsedForLearning: true,
          createdAt: 1700000000000,
          workspaceId: 'synthetic',
          pictogramIdAfter
        }
      ],
      { workspaceId: 'synthetic', now: 1700000000000 }
    );

  const run = (test, memory) => {
    const options = {
      intl: core.intl,
      correctionMemory: memory,
      createId,
      ...(test.preSegmented ? { preSegmented: test.preSegmented } : {})
    };
    const matched = m.symbolMatching.matchTextToCommunicationTiles(
      test.text,
      boards,
      options
    );
    const state = m.receiverPipeline.buildReceiverLoopState(test.text, boards, options);
    const meaning = m.receiverContract.buildReceiverMeaningAssessment(
      test.text,
      state.reviewItems
    );
    return {
      matches: matched.matches.map(summaryMatch),
      requiresAssistance: meaning.requiresAssistance,
      unresolvedMeaningItems: meaning.unresolvedMeaningItems
    };
  };

  const memories = {
    person: makeMemory('temperature:person-sensation', 'custom-person-cold'),
    drink: makeMemory('temperature:drink-object', 'custom-drink-cold')
  };
  const coldCases = fixture['AAC-PTDS-01'].map(spec => {
    const draft = run(spec, memories[spec.memoryType]);
    const outcome = evaluatePtds01Case({ draft }, spec);
    return {
      id: spec.id,
      text: spec.text,
      memoryType: spec.memoryType,
      hasBaselineParity: spec.hasBaselineParity !== false,
      baseline: spec.hasBaselineParity !== false
        ? baseline.AAC_PTDS_01.cases.find(x => x.id === spec.id) || null
        : null,
      baselineUnavailable: spec.hasBaselineParity === false,
      draft,
      falseCrossContext: outcome.falseCrossContext,
      passed: outcome.passed
    };
  });
  const crossContextFalseReuseCount = coldCases.filter(x => x.falseCrossContext).length;

  const ptds02 = fixture['AAC-PTDS-02'];
  const makeCandidate = (c, token) => ({
    id: c.id,
    image: '/synthetic/' + c.id + '.png',
    label: token,
    source: { provider: 'arasaac', originalId: c.id },
    semantics: m.pictogramSemantics.buildPictogramSemantics({
      token,
      provider: 'arasaac',
      originalId: c.id,
      sourceLabels: [c.sourceLabel]
    })
  });
  const candidateCases = ptds02.cases.map(spec => {
    const candidates = ptds02.candidates.map(c => makeCandidate(c, spec.token));
    const assessment = m.pictogramSemantics.assessPictogramCandidateList(
      spec.token,
      candidates
    );
    const expectedGood = candidates.find(c => c.id === spec.expectedFinalId);
    const review = {
      id: expectedGood.id,
      image: expectedGood.image,
      sha256: 'a'.repeat(64),
      verdict: 'match'
    };
    const record = {
      id: 'missing-item',
      status: 'suggested',
      normalizedToken: spec.token,
      suggestedPictograms: candidates,
      contextualVisualReview: {
        intent: spec.token,
        reviews: [review],
        preferredId: expectedGood.id
      }
    };
    return {
      id: spec.id,
      text: spec.text,
      token: spec.token,
      matches: run({ text: spec.text }, null),
      assessment,
      evaluation: m.missingTokens.evaluateMissingTokenCandidates(record, spec.text)
    };
  });

  const mother = { id: 'mum', label: '妈妈', image: '/symbols/mulberry/mum.svg' };
  const father = { id: 'dad', label: '爸爸', image: '/symbols/mulberry/dad.svg' };
  const water = { id: 'water', label: '水', image: '/symbols/mulberry/water.svg' };
  const give = { id: 'give', label: '递给', image: '/symbols/mulberry/give_,_to.svg' };
  const previousFlag = process.env.REACT_APP_CARE_PICTURE_CANDIDATES;
  process.env.REACT_APP_CARE_PICTURE_CANDIDATES = 'true';
  const review = m.expressionPictureChoices.getWaterTransferReview([mother, father, water]);
  const indistinguishableReview = m.expressionPictureChoices.getWaterTransferReview([
    { ...mother, image: fixture['AAC-PTDS-03'].sameImage },
    { ...father, image: fixture['AAC-PTDS-03'].sameImage },
    water
  ]);
  if (previousFlag === undefined) delete process.env.REACT_APP_CARE_PICTURE_CANDIDATES;
  else process.env.REACT_APP_CARE_PICTURE_CANDIDATES = previousFlag;

  const choice = m.receiverChoice.getReceiverChoiceOptions(
    '妈妈把水递给爸爸，还是爸爸把水递给妈妈？',
    [mother, water, give, father, { id: 'or', label: '还是', textOnly: true }, father, water, give, mother]
  );
  const transfer = fixture['AAC-PTDS-03'].texts.map(text => ({
    text,
    ...run({ text }, null)
  }));
  const sameFather = { ...father, image: fixture['AAC-PTDS-03'].sameImage };
  const sameMother = { ...mother, image: fixture['AAC-PTDS-03'].sameImage };
  const sameRows = [
    sameMother,
    { id: 'ba', label: '把', image: '/ba.svg' },
    water,
    give,
    sameFather
  ].map(card => ({ id: card.id, token: card.label, tile: { tile: card } }));
  const sameImage = m.receiverContract.buildReceiverMeaningAssessment(
    '妈妈把水递给爸爸',
    sameRows
  );
  const prefixedSameImage = (fixture['AAC-PTDS-03'].prefixedSameImageTexts || []).map(
    text => {
      const items =
        text === '请妈妈把水递给爸爸。'
          ? [
              { id: 'p0', token: '请', tile: { tile: { id: 'please', label: '请', image: '/please.svg' } } },
              { id: 'p1', token: '妈妈', tile: { tile: sameMother } },
              { id: 'p2', token: '把', tile: { tile: { id: 'ba', label: '把', image: '/ba.svg' } } },
              { id: 'p3', token: '水', tile: { tile: water } },
              { id: 'p4', token: '递给', tile: { tile: give } },
              { id: 'p5', token: '爸爸', tile: { tile: sameFather } },
              { id: 'p6', token: '。', tile: { id: 'dot', label: '。', image: '', textOnly: true } }
            ]
          : [
              { id: 'q0', token: '妈妈', tile: { tile: sameMother } },
              { id: 'q1', token: '说', tile: { tile: { id: 'say', label: '说', image: '/say.svg' } } },
              { id: 'q2', token: '爸爸', tile: { tile: sameFather } },
              { id: 'q3', token: '把', tile: { tile: { id: 'ba', label: '把', image: '/ba.svg' } } },
              { id: 'q4', token: '水', tile: { tile: water } },
              { id: 'q5', token: '递给', tile: { tile: give } },
              { id: 'q6', token: '妈妈', tile: { tile: sameMother } }
            ];
      return {
        text,
        ...m.receiverContract.buildReceiverMeaningAssessment(text, items)
      };
    }
  );

  const f = fixture['AAC-PTDS-04'];
  const baseCasePicture = makeCandidate(ptds02.candidates[1], '眼镜盒');
  const picture = {
    ...baseCasePicture,
    id: f.id,
    image: f.image,
    sha256: f.oldSha256,
    assetVersion: f.oldAssetVersion
  };
  const pictureWithoutInlineDigest = {
    ...baseCasePicture,
    id: f.id,
    image: f.image
  };
  const oldReview = {
    id: f.id,
    image: f.image,
    sha256: f.oldSha256,
    assetVersion: f.oldAssetVersion,
    verdict: 'match'
  };
  const changed = {
    ...picture,
    sha256: f.newSha256,
    assetVersion: f.newAssetVersion
  };
  const makeRecord = (p, r) => ({
    id: 'missing-item',
    status: 'suggested',
    normalizedToken: '眼镜盒',
    suggestedPictograms: [p],
    contextualVisualReview: { intent: '眼镜盒', reviews: [r], preferredId: p.id }
  });
  const stale = m.missingTokens.evaluateMissingTokenCandidates(
    makeRecord(changed, oldReview),
    '找眼镜盒'
  );
  const staleByDigestLookup = m.missingTokens.getMissingTokenVisualReviewStatus(
    makeRecord(pictureWithoutInlineDigest, oldReview),
    pictureWithoutInlineDigest,
    { currentDigestsById: { [f.id]: f.newSha256 } }
  );
  const renewed = m.missingTokens.evaluateMissingTokenCandidates(
    makeRecord(changed, {
      ...oldReview,
      sha256: f.newSha256,
      assetVersion: f.newAssetVersion
    }),
    '找眼镜盒'
  );
  const verified = await m.pictogramVisualReview.verifyStoredVisualReviewAgainstBytes(
    picture,
    oldReview,
    Buffer.from([1]),
    { hashImage: async () => f.newSha256 }
  );

  const report = {
    schemaVersion: 1,
    evaluatedAt: new Date().toISOString(),
    evidenceType: 'synthetic-offline-software-regression',
    patientComprehensionStatus: 'pending-human-evaluation',
    evidenceBoundary: '软件回归不代表真实患者理解或表达效果已评估。',
    baselineCommit: '4770d60d',
    preExistingVerifyFrozenMismatch,
    invariants: invariant,
    corpora: comparisons,
    cases: {
      'AAC-PTDS-01': {
        baselineCrossContextFalseReuseCount:
          baseline.AAC_PTDS_01.crossContextFalseReuseCount,
        crossContextFalseReuseCount,
        baselinePairedCaseCount: coldCases.filter(c => c.hasBaselineParity).length,
        draftOnlyCaseCount: coldCases.filter(c => !c.hasBaselineParity).length,
        cases: coldCases
      },
      'AAC-PTDS-02': {
        baseline: baseline.AAC_PTDS_02,
        draft: candidateCases
      },
      'AAC-PTDS-03': {
        baseline: baseline.AAC_PTDS_03,
        draft: {
          transfer,
          expressionFeatureFlag: 'enabled for probe',
          expressionReview: review,
          indistinguishableReview,
          visualDistinction: review
            ? m.expressionPictureChoices.assessTransferVisualDistinction(
                review.directions
              )
            : null,
          receiverChoices: choice,
          sameImage,
          prefixedSameImage
        }
      },
      'AAC-PTDS-04': {
        baseline: baseline.AAC_PTDS_04,
        draft: { stale, staleByDigestLookup, renewed, verified }
      }
    }
  };

  const gate = evaluateReportPass(report, fixture);
  report.probesPass = gate.probesPass;
  report.pass = gate.pass;
  report.gateChecks = gate;

  fs.writeFileSync(
    path.join(out, 'draft-aac-corpora.json'),
    JSON.stringify(
      {
        evaluatedAt: report.evaluatedAt,
        evidenceType: report.evidenceType,
        preExistingVerifyFrozenMismatch,
        results
      },
      null,
      2
    ) + '\n'
  );
  fs.writeFileSync(
    path.join(out, 'ptds-baseline-vs-draft-report.json'),
    JSON.stringify(report, null, 2) + '\n'
  );

  const md = [
    '# PTDS 基线与草案离线回归',
    '',
    `结果：${report.pass ? '通过' : '未通过'}；证据：${report.evidenceType}；患者理解：${report.patientComprehensionStatus}。`,
    report.evidenceBoundary,
    `冻结清单原有摘要不一致：${preExistingVerifyFrozenMismatch}；本次直接使用导出语料，未改清单。`,
    '',
    '## 80 条语料',
    ...Object.entries(comparisons).map(
      ([n, c]) =>
        `- ${n}: 原文 ${c.sourcePreserved.baseline} → ${c.sourcePreserved.draft}/${c.sourcePreserved.count}；摘要一致 ${c.corpusSha256.equal}；平均 F1 ${c.meanReferenceBoundaryF1.baseline} → ${c.meanReferenceBoundaryF1.draft}；精确边界 ${c.exactReferenceBoundaries.baseline} → ${c.exactReferenceBoundaries.draft}`
    ),
    '',
    `## AAC-PTDS-01：跨语境误复用 ${baseline.AAC_PTDS_01.crossContextFalseReuseCount} → ${crossContextFalseReuseCount}（同输入基线配对 ${report.cases['AAC-PTDS-01'].baselinePairedCaseCount} 条，仅草案补充 ${report.cases['AAC-PTDS-01'].draftOnlyCaseCount} 条）`,
    '',
    ...coldCases.map(
      c =>
        `- ${c.id}: 基线 ${JSON.stringify(c.baseline?.matches ?? '无同案例基线')}；草案 ${JSON.stringify(c.draft)}`
    ),
    '',
    '## AAC-PTDS-02：候选与排除原因',
    ...candidateCases.map(c => `- ${c.text}: ${JSON.stringify(c)}`),
    '',
    '## AAC-PTDS-03：方向与同图负例',
    JSON.stringify(report.cases['AAC-PTDS-03']),
    '',
    '## AAC-PTDS-04：复核绑定与重审',
    JSON.stringify(report.cases['AAC-PTDS-04']),
    ''
  ];
  fs.writeFileSync(
    path.join(out, 'ptds-baseline-vs-draft-report.md'),
    md.join('\n')
  );

  console.log(
    JSON.stringify({
      pass: report.pass,
      gate,
      crossContextFalseReuseCount,
      corpora: comparisons,
      preExistingVerifyFrozenMismatch
    })
  );
  if (!report.pass) process.exitCode = 1;
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.stack);
    process.exitCode = 1;
  });
}

module.exports = {
  evaluatePtds01Case,
  evaluateReportPass,
  loadModules,
  main
};
