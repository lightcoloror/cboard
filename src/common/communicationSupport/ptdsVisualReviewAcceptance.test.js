import { createHash, webcrypto } from 'crypto';
import { analyzeCommunicationMatching } from './matchingDiagnostics';
import {
  evaluateMissingTokenCandidates,
  filterMissingTokenResolutionsByCorrectionMemory,
  getMissingTokenVisualReview,
  getMissingTokenVisualReviewStatus,
  getReceiverOnlineSuggestions
} from './missingTokens';
import {
  assessPictogramCandidateList,
  buildPictogramSemantics,
  rankPictogramCandidates
} from './pictogramSemantics';
import {
  readReviewedPictogramImage,
  receiverVisualIntent,
  reconcilePublicPictogramReviews,
  reviewClarificationContrast,
  validatePictogramVisualReview,
  verifyStoredVisualReviewAgainstBytes
} from './pictogramVisualReview';
import { createCommunicationRepository } from './repository';

const digest = bytes =>
  createHash('sha256')
    .update(Buffer.from(bytes))
    .digest('hex');
const makePicture = (id, token, label) => ({
  id,
  image: '/symbols/arasaac/' + id + '.png',
  label: token,
  source: {
    provider: 'arasaac',
    originalId: id,
    name: 'ARASAAC',
    license: 'CC BY-NC-SA 4.0',
    sourceUrl: 'https://arasaac.org/pictograms/' + id
  },
  semantics: buildPictogramSemantics({
    token,
    provider: 'arasaac',
    originalId: id,
    sourceLabels: [label]
  })
});
const glasses = makePicture('101', '眼镜', 'glasses');
const glassesForCase = makePicture('101', '眼镜盒', 'glasses');
const glassesCase = makePicture('102', '眼镜盒', 'glasses case');
const caseForGlasses = makePicture('102', '眼镜', 'glasses case');
const oldBytes = Uint8Array.of(1, 3, 5);
const newBytes = Uint8Array.of(2, 4, 6);

const reviewed = (picture, verdict = 'match') => ({
  id: picture.id,
  image: picture.image,
  sha256: picture.sha256 || digest(oldBytes),
  verdict,
  ...(picture.assetVersion ? { assetVersion: picture.assetVersion } : {})
});
const recordFor = (token, candidates, reviews) => ({
  id: 'missing-item',
  status: 'suggested',
  normalizedToken: token,
  suggestedPictograms: candidates,
  contextualVisualReview: {
    intent: token,
    reviews,
    preferredId: reviews.find(item => item.verdict === 'match')?.id
  }
});

test('AAC-PTDS-02 contrasts the object and container in both directions', async () => {
  expect(receiverVisualIntent('眼镜', '帮我找眼镜')).toBeNull();
  expect(receiverVisualIntent('眼镜盒', '找眼镜盒')).toMatchObject({
    intent: '眼镜盒'
  });
  const shared = { image: '/symbols/cboard/find.svg' };
  const review = jest.fn(async ([picture], scope) => [
    reviewed(
      picture,
      scope.intent === '眼镜盒' && picture.id !== glassesCase.id
        ? 'conflict'
        : 'match'
    )
  ]);
  const wrongContrastCard = {
    ...glassesForCase,
    image: '/symbols/arasaac/other-glasses.png'
  };
  const contrast = await reviewClarificationContrast(
    [
      { sentence: '找眼镜', reviewedOutput: [shared, glasses] },
      { sentence: '找眼镜盒', reviewedOutput: [shared, wrongContrastCard] }
    ],
    { review, isCurrent: () => true }
  );
  const correctedContrast = await reviewClarificationContrast(
    [
      { sentence: '找眼镜', reviewedOutput: [shared, glasses] },
      { sentence: '找眼镜盒', reviewedOutput: [shared, glassesCase] }
    ],
    { review, isCurrent: () => true }
  );
  expect(correctedContrast.map(item => item.verdict)).toEqual([
    'match',
    'match'
  ]);
  expect(contrast.map(item => item.verdict)).toEqual(['match', 'conflict']);
  expect(review.mock.calls[1][1].criticalFeatures[0]).toContain(
    '要看得到用于装眼镜的盒子'
  );

  for (const [token, good, wrong] of [
    ['眼镜', glasses, caseForGlasses],
    ['眼镜盒', glassesCase, glassesForCase]
  ]) {
    const candidates = [wrong, good];
    const list = assessPictogramCandidateList(token, candidates);
    expect(list.accepted).toEqual(rankPictogramCandidates(token, candidates));
    expect(list.accepted.map(picture => picture.id)).toEqual([good.id]);
    const result = evaluateMissingTokenCandidates(
      recordFor(token, candidates, [reviewed(good)]),
      '找' + token,
      { currentSha256: digest(oldBytes) }
    );
    expect(result.finalPictogram.id).toBe(good.id);
    expect(result.excluded).toEqual([
      expect.objectContaining({
        id: wrong.id,
        reason: 'conflicting-meaning',
        stage: 'semantic-assessment'
      })
    ]);
  }

  const unclassified = { ...wrongContrastCard, semantics: undefined };
  const visualResult = evaluateMissingTokenCandidates(
    recordFor(
      '眼镜盒',
      [unclassified, glassesCase],
      [reviewed(unclassified, 'conflict'), reviewed(glassesCase)]
    ),
    '找眼镜盒',
    { currentSha256: digest(oldBytes) }
  );
  expect(visualResult.finalPictogram.id).toBe(glassesCase.id);
  expect(visualResult.excluded).toEqual([
    expect.objectContaining({
      id: unclassified.id,
      reason: 'visual-conflict',
      stage: 'visual-review'
    })
  ]);

  const diagnostics = analyzeCommunicationMatching('眼镜盒', [], {
    preSegmented: ['眼镜盒'],
    candidatePoolByToken: { 眼镜盒: [glassesForCase, glassesCase] }
  });
  expect(diagnostics.candidateExclusions['眼镜盒'][0].reason).toBe(
    'conflicting-meaning'
  );
});

test.each([
  ['image-digest-changed', { sha256: digest(newBytes) }],
  ['asset-version-changed', { assetVersion: 'v2' }]
])(
  'AAC-PTDS-04 invalidates %s and retains the receipt as a verification constraint on reload',
  (reason, change) => {
    const before = {
      ...glassesCase,
      sha256: digest(oldBytes),
      assetVersion: 'v1'
    };
    const oldReview = reviewed(before);
    const initial = recordFor('眼镜盒', [before], [oldReview]);
    const open = () => createCommunicationRepository({ storage: localStorage });
    localStorage.clear();
    open().overwriteMissingTokens([initial]);
    const [saved] = open().loadMissingTokens();
    const savedPicture = saved.suggestedPictograms[0];
    expect(getMissingTokenVisualReview(saved, savedPicture)).toBeNull();
    expect(
      getReceiverOnlineSuggestions([saved], '眼镜盒', '找眼镜盒')[0]
    ).toMatchObject({ canPrefill: false, verifyBeforePrefill: true });

    const replacement = { ...savedPicture, ...change };
    const reopened = {
      ...saved,
      suggestedPictograms: [replacement],
      suggestedPictogram: replacement
    };
    expect(getMissingTokenVisualReview(reopened, replacement)).toBeNull();
    expect(
      getMissingTokenVisualReviewStatus(reopened, replacement)
    ).toMatchObject({
      status: 'invalidated',
      reason,
      requiresReReview: true,
      review: null
    });
    expect(evaluateMissingTokenCandidates(reopened, '找眼镜盒')).toMatchObject({
      finalPictogram: null,
      requiresReReview: true,
      pendingReviewReasons: [{ id: replacement.id, reason }]
    });
    expect(
      getReceiverOnlineSuggestions([reopened], '眼镜盒', '找眼镜盒')[0]
    ).toMatchObject({
      review: null,
      canPrefill: false
    });
    const options = change.sha256
      ? { currentDigestsById: { [before.id]: change.sha256 } }
      : {
          currentAssetVersionsById: new Map([[before.id, change.assetVersion]])
        };
    expect(
      getReceiverOnlineSuggestions([saved], '眼镜盒', '找眼镜盒', options)[0]
        .canPrefill
    ).toBe(false);

    open().overwriteMissingTokens([reopened]);
    const [reloaded] = open().loadMissingTokens();
    expect(
      getMissingTokenVisualReviewStatus(
        reloaded,
        reloaded.suggestedPictograms[0]
      ).status
    ).toBe('invalidated');
    expect(
      getReceiverOnlineSuggestions([reloaded], '眼镜盒', '找眼镜盒')[0]
        .canPrefill
    ).toBe(false);

    open().overwriteMissingTokens([
      recordFor('眼镜盒', [replacement], [reviewed(replacement)])
    ]);
    expect(
      getReceiverOnlineSuggestions(
        open().loadMissingTokens(),
        '眼镜盒',
        '找眼镜盒'
      )[0]
    ).toMatchObject({ canPrefill: false, verifyBeforePrefill: true });
  }
);

test('AAC-PTDS-04 verifies byte views and blocks changed bytes before reading the image', async () => {
  const original = reviewed(glassesCase);
  const hashImage = async bytes => digest(bytes);
  await expect(
    verifyStoredVisualReviewAgainstBytes(
      glassesCase,
      original,
      oldBytes.buffer,
      { hashImage }
    )
  ).resolves.toMatchObject({ valid: true });
  await expect(
    verifyStoredVisualReviewAgainstBytes(
      glassesCase,
      original,
      Buffer.from(newBytes),
      { hashImage }
    )
  ).resolves.toMatchObject({ valid: false, reason: 'image-digest-changed' });
  await expect(
    verifyStoredVisualReviewAgainstBytes(
      glassesCase,
      original,
      {},
      { hashImage }
    )
  ).resolves.toMatchObject({
    valid: false,
    reason: 'image-digest-unavailable'
  });

  const crypto = window.crypto;
  Object.defineProperty(window, 'crypto', {
    configurable: true,
    value: webcrypto
  });
  try {
    const download = async () => ({ arrayBuffer: async () => newBytes.buffer });
    const readImage = jest.fn(async () => 'data:image/png;base64,AA==');
    await expect(
      readReviewedPictogramImage(glassesCase, original, download, readImage)
    ).rejects.toThrow('The reviewed picture changed before confirmation');
    expect(readImage).not.toHaveBeenCalled();
    await expect(
      readReviewedPictogramImage(
        glassesCase,
        { ...original, sha256: digest(newBytes) },
        download,
        readImage
      )
    ).resolves.toBe('data:image/png;base64,AA==');
  } finally {
    Object.defineProperty(window, 'crypto', {
      configurable: true,
      value: crypto
    });
  }
});

test('local asset version is carried through review reconciliation', () => {
  const sha256 = digest(oldBytes);
  const result = reconcilePublicPictogramReviews(
    [{ id: 'image', sha256, assetVersion: 'v1' }],
    {
      reviews: [
        {
          id: 'image',
          sha256,
          verdict: 'match',
          observed: '',
          assetVersion: 'remote'
        }
      ]
    }
  );
  expect(result).toEqual([
    { id: 'image', sha256, verdict: 'match', assetVersion: 'v1' }
  ]);
});

test('a same-URL receipt is pending until fresh bytes match, even with surviving catalog metadata', async () => {
  const picture = { ...glassesCase, sha256: digest(oldBytes) };
  const oldReview = reviewed(picture);
  const record = recordFor('眼镜盒', [picture], [oldReview]);
  expect(getMissingTokenVisualReviewStatus(record, picture)).toMatchObject({
    valid: false,
    reason: 'image-digest-unavailable',
    requiresReReview: true
  });
  const [candidate] = getReceiverOnlineSuggestions([record], '眼镜盒', '找眼镜盒');
  expect(candidate).toMatchObject({
    review: null, canPrefill: false, verifyBeforePrefill: true, storedReview: oldReview
  });
  expect(getReceiverOnlineSuggestions([record], '眼镜盒', '找眼镜盒', {
    currentSha256: digest(newBytes)
  })[0]).toMatchObject({ canPrefill: false, verifyBeforePrefill: false });

  const originalCrypto = window.crypto;
  Object.defineProperty(window, 'crypto', { configurable: true, value: webcrypto });
  try {
    const download = jest.fn()
      .mockResolvedValueOnce({ arrayBuffer: async () => oldBytes.buffer })
      .mockResolvedValueOnce({ arrayBuffer: async () => newBytes.buffer })
      .mockResolvedValueOnce({ arrayBuffer: async () => new ArrayBuffer(0) })
      .mockRejectedValueOnce(new Error('offline'));
    const readImage = jest.fn(async () => 'data:image/png;base64,AA==');
    const prepare = () => readReviewedPictogramImage(
      candidate.picture, candidate.storedReview, download, readImage
    );
    await expect(prepare()).resolves.toBe('data:image/png;base64,AA==');
    await expect(prepare()).rejects.toThrow('changed before confirmation');
    await expect(prepare()).rejects.toThrow('changed before confirmation');
    await expect(prepare()).rejects.toThrow('offline');
    expect(readImage).toHaveBeenCalledTimes(1);
    expect(download.mock.calls).toEqual(Array(4).fill([candidate.picture, { fresh: true }]));
  } finally {
    Object.defineProperty(window, 'crypto', { configurable: true, value: originalCrypto });
  }
});

test('all matching correction contexts can veto a resolution', () => {
  const records = ['desk', 'outdoors', undefined].map(contextScope => ({
    normalizedToken: '眼镜',
    status: 'resolved',
    resolvedPictogramId: '101',
    contextScope
  }));
  expect(
    filterMissingTokenResolutionsByCorrectionMemory(records, {
      rules: [
        {
          token: '眼镜',
          contextKey: 'desk',
          tombstones: [{ pictogramId: '101', createdAt: 2 }]
        },
        { token: '眼镜', contextKey: 'outdoors', tombstones: [] }
      ]
    })
  ).toEqual([records[1]]);
});

test('candidate assessment reports duplicates and overflow in ranking order', () => {
  const duplicateSource = { ...glassesCase, id: 'another-id' };
  const overflow = makePicture('103', '眼镜盒', 'eyeglass case');
  const result = assessPictogramCandidateList(
    '眼镜盒',
    [glassesCase, glassesCase, duplicateSource, overflow],
    { limit: 1 }
  );
  expect(result.accepted.map(picture => picture.id)).toEqual([glassesCase.id]);
  expect(
    result.excluded.map(item => [item.id, item.reason, item.stage])
  ).toEqual([
    [glassesCase.id, 'duplicate-id', 'duplicate-identity'],
    [duplicateSource.id, 'duplicate-source', 'duplicate-identity'],
    [overflow.id, 'candidate-limit', 'candidate-limit']
  ]);
});

test('AAC-PTDS-04 direct review lookups apply currentDigestsById/versions and reject malformed digests', () => {
  const barePicture = { ...glassesCase };
  delete barePicture.sha256;
  delete barePicture.assetVersion;
  const oldSha = 'a'.repeat(64);
  const newSha = 'b'.repeat(64);
  const oldReview = {
    id: barePicture.id,
    image: barePicture.image,
    sha256: oldSha,
    verdict: 'match'
  };
  const record = recordFor('眼镜盒', [barePicture], [oldReview]);

  expect(
    getMissingTokenVisualReview(record, barePicture, {
      currentDigestsById: { [barePicture.id]: newSha }
    })
  ).toBeNull();
  expect(
    getMissingTokenVisualReviewStatus(record, barePicture, {
      currentDigestsById: { [barePicture.id]: newSha }
    })
  ).toMatchObject({
    status: 'invalidated',
    valid: false,
    reason: 'image-digest-changed',
    requiresReReview: true,
    review: null
  });
  expect(
    validatePictogramVisualReview(oldReview, barePicture, {
      currentSha256: 'invalid'
    })
  ).toMatchObject({
    valid: false,
    reason: 'invalid-image-digest',
    requiresReReview: true,
    review: null
  });
  expect(
    validatePictogramVisualReview(oldReview, barePicture, {
      currentAssetVersion: ''
    })
  ).toMatchObject({
    valid: false,
    reason: 'invalid-asset-version',
    requiresReReview: true,
    review: null
  });
});
