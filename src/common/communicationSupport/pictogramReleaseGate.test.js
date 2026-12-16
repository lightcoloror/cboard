import { createPictogramReleaseGate } from './pictogramReleaseGate';

const HELLO_SHA256 =
  '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';
const releaseId = 'reviewed-20261217';
const asset = (assetId, extra) => ({
  assetId,
  reviewVersion: 1,
  reviewStatus: 'approved',
  ...extra
});
const bytes = () => Uint8Array.of(104, 101, 108, 108, 111);
const refs = [asset('action'), asset('object')];
const semantics = extra => ({
  quantity: null,
  negation: null,
  direction: null,
  ...extra
});

function setup(text, expected, actual) {
  const manifest = {
    releaseId,
    assets: refs.map(ref => ({
      ...ref,
      mediaType: 'image/png',
      sha256: HELLO_SHA256
    })),
    expressions: [{ text, semantics: semantics(expected) }],
    combinations: [
      { assets: refs.map(ref => ({ ...ref })), semantics: semantics(actual) }
    ]
  };
  return {
    manifest,
    request: {
      releaseId,
      text,
      displayedAssets: refs.map(ref => ({ ...ref, displayBytes: bytes() }))
    }
  };
}

test('pins the manifest and returns immutable blobs made from the verified bytes', () => {
  const { manifest, request } = setup('喝水');
  const gate = createPictogramReleaseGate(manifest);
  manifest.assets[0].sha256 = '0'.repeat(64);
  manifest.combinations[0].semantics.negation = { kind: 'denial', scope: '喝' };
  const result = gate(request);
  expect(result).toMatchObject({ decision: 'adopt', releaseId });
  expect(result.assets[0].displayBlob).toMatchObject({
    size: 5,
    type: 'image/png'
  });
  expect(Object.keys(result.assets[0]).sort()).toEqual([
    'assetId',
    'displayBlob',
    'reviewVersion'
  ]);

  request.displayedAssets[0].displayBytes[0] = 99;
  expect(gate(request)).toEqual({
    decision: 'abstain',
    reason: 'asset_hash_mismatch',
    preserveText: request.text
  });
});

test.each(['unchecked', 'revoked', undefined])(
  'requires both reviews to be approved (%s)',
  reviewStatus => {
    const { manifest, request } = setup('喝水');
    const expected = {
      decision: 'abstain',
      reason: 'asset_not_approved',
      preserveText: request.text
    };
    request.displayedAssets[0].reviewStatus = reviewStatus;
    expect(createPictogramReleaseGate(manifest)(request)).toEqual(expected);

    request.displayedAssets[0].reviewStatus = 'approved';
    manifest.assets[0].reviewStatus = reviewStatus;
    expect(createPictogramReleaseGate(manifest)(request)).toEqual({
      ...expected,
      reason:
        reviewStatus === undefined
          ? 'invalid_release_manifest'
          : expected.reason
    });
  }
);

test.each([
  ['release_mismatch', { releaseId: 'older-release' }],
  ['missing_asset_evidence', { displayedAssets: [] }],
  [
    'asset_not_in_release',
    { displayedAssets: [asset('action', { reviewVersion: 2 })] }
  ],
  ['missing_display_bytes', { displayedAssets: [asset('action')] }],
  ['missing_semantic_evidence', { text: ' 喝水 ' }]
])('abstains with %s and preserves the raw source text', (reason, change) => {
  const { manifest, request } = setup('喝水');
  const input = { ...request, ...change };
  expect(createPictogramReleaseGate(manifest)(input)).toEqual({
    decision: 'abstain',
    reason,
    preserveText: input.text
  });
});

const twoCups = { value: 2, unit: '杯', scope: '水' };
const prohibition = { kind: 'prohibition', scope: '喝' };
const passToSpeaker = {
  action: '递给',
  agent: 'listener',
  recipient: 'speaker'
};

test.each([
  ['两杯水', 'quantity', twoCups, null],
  ['两杯水', 'quantity', twoCups, { ...twoCups, unit: '瓶' }],
  ['两杯水', 'quantity', twoCups, { ...twoCups, scope: '茶' }],
  ['不要喝', 'negation', prohibition, null],
  ['不要喝', 'negation', prohibition, { kind: 'denial', scope: '我喝' }],
  ['不要喝', 'negation', prohibition, { ...prohibition, scope: '我喝' }],
  [
    '你递给我',
    'direction',
    passToSpeaker,
    { ...passToSpeaker, agent: 'speaker', recipient: 'listener' }
  ]
])('checks %s for %s conflicts', (text, dimension, expected, actual) => {
  const failing = setup(
    text,
    { [dimension]: expected },
    { [dimension]: actual }
  );
  expect(createPictogramReleaseGate(failing.manifest)(failing.request)).toEqual(
    {
      decision: 'abstain',
      reason: dimension + '_conflict',
      preserveText: text
    }
  );
  const passing = setup(
    text,
    { [dimension]: expected },
    { [dimension]: expected }
  );
  expect(
    createPictogramReleaseGate(passing.manifest)(passing.request).decision
  ).toBe('adopt');
});

test('requires complete semantic evidence for the exact ordered combination', () => {
  const { manifest, request } = setup('喝水');
  const gate = createPictogramReleaseGate(manifest);
  [
    request.displayedAssets.slice().reverse(),
    request.displayedAssets.slice(1)
  ].forEach(displayedAssets => {
    expect(gate({ ...request, displayedAssets })).toEqual({
      decision: 'abstain',
      reason: 'missing_semantic_evidence',
      preserveText: request.text
    });
  });
  delete manifest.combinations[0].semantics.direction;
  expect(createPictogramReleaseGate(manifest)(request)).toEqual({
    decision: 'abstain',
    reason: 'invalid_release_manifest',
    preserveText: request.text
  });
});
