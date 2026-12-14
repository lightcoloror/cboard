import boards from '../../api/boards.json';
import messages from '../../translations/zh-CN.communication';
import {
  COMMUNICATION_STORAGE_KEYS as keys,
  createCommunicationRepository
} from './repository';
import {
  buildReceiverHistoryEntry,
  buildReceiverHistoryPlayback,
  buildReceiverLoopState,
  prepareReceiverAssistedItems,
  restoreReceiverLoopState
} from './receiverPipeline';
import {
  normalizeCommunicationHistory,
  normalizeCommunicationReceiverRecords,
  buildCommunicationSupportCloudSettings
} from './storage';
import { buildConfirmedReceiverSyncPayload } from './receiverSync';
import {
  buildReceiverReading,
  getReceiverRetractedPictureIndices
} from './receiverReading';
import {
  buildReceiverCorrectionFromHistoryEdit,
  getEffectiveReceiverHistoryEntry,
  RECEIVER_CORRECTION_ACTIONS
} from './receiverLifecycle';

const intl = { messages, formatMessage: ({ id }) => messages[id] || id };
const water = '/symbols/mulberry/water.svg';
const cold = '/symbols/mulberry/cold_water.svg';
const swapped = '/symbols/mulberry/no.svg';

function entryFor(text) {
  const { reviewItems } = buildReceiverLoopState(text, boards.advanced, {
    intl
  });
  return buildReceiverHistoryEntry(
    text,
    prepareReceiverAssistedItems(reviewItems, text)
  );
}

// Serialize through the real repository on each side of a simulated restart.
function persist(entry) {
  const bytes = new Map();
  let id = 0;
  const open = () =>
    createCommunicationRepository({
      createId: prefix => prefix + '-synthetic-' + ++id,
      storage: {
        getItem: key => bytes.get(key) ?? null,
        setItem: (key, value) => bytes.set(key, value),
        removeItem: key => bytes.delete(key)
      }
    });
  const draft = open().createReceiverDraft(entry);
  const reopened = open().loadResumableReceiverRecord();
  const confirmed = open().confirmReceiverDraft(reopened, entry);
  function edit(key, mutate) {
    const rows = JSON.parse(bytes.get(key));
    mutate(rows[0]);
    bytes.set(key, JSON.stringify(rows));
  }
  return {
    draft,
    reopened,
    confirmed,
    edit,
    open,
    receiver: () => open().loadReceiverRecords()[0],
    history: () => open().loadCommunicationHistory()[0]
  };
}

const paths = [
  ['receiver', keys.receiverRecords, normalizeCommunicationReceiverRecords],
  ['history', keys.history, normalizeCommunicationHistory]
];

function repeats(second = cold) {
  return buildReceiverHistoryEntry('水，水', [
    {
      token: '水',
      matchType: 'exact',
      tile: { id: 'same', tile: { label: '水', image: water } }
    },
    { token: '，', tile: { id: 'comma', textOnly: true } },
    {
      token: '水',
      matchType: 'exact',
      tile: { id: 'same', tile: { label: '水', image: second } }
    }
  ]);
}

function evidence(rows) {
  return rows.map(row => [row.preparedOutputIndex, row.preparedImage]);
}

function expectTextOnly(item, label) {
  expect(item).toMatchObject({ textOnly: true, label });
  expect(item.image).toBeFalsy();
  expect(item.video).toBeFalsy();
}

test('preserves five output positions and four packaged paths from draft through both stores', () => {
  const entry = entryFor('我把水递给爸爸');
  const before = JSON.stringify(entry);
  const expected = [
    [0, '/symbols/arasaac/picinterpreter-care/6632.png'],
    [1, undefined],
    [2, water],
    [3, '/symbols/cboard/hand_over_right.svg'],
    [4, '/symbols/mulberry/dad.svg']
  ];
  expect(evidence(entry.pictogramSequence)).toEqual(expected);
  const { draft, reopened, confirmed, receiver, history } = persist(entry);
  for (const row of [draft, reopened, confirmed, receiver(), history()]) {
    expect(evidence(row.pictogramSequence)).toEqual(expected);
    expect(row.pictogramSequence.map(s => s.sourceSpan)).toEqual(
      entry.pictogramSequence.map(s => s.sourceSpan)
    );
  }
  for (const row of [receiver(), history()]) {
    const playback = buildReceiverHistoryPlayback(row);
    expect(playback.needsReview).toBe(false);
    expect(evidence(playback.sequence)).toEqual(expected);
    expect(playback.items.map(i => i.image)).toEqual(
      entry.output.map(i => i.image)
    );
    expect(playback.snapshotItems).toEqual(row.output);
  }
  expect(JSON.stringify(entry)).toBe(before);
});

describe.each(paths)('%s persistence', (name, key, normalize) => {
  test('a same-ID image substitution in serialized output is not trusted on reopen', () => {
    const store = persist(entryFor('爸爸把水递给我'));
    const original = store[name]();
    store.edit(key, row => {
      row.output[2].image = swapped;
    });
    const record = store[name]();
    expect(record.output[2]).toEqual({ ...original.output[2], image: swapped });
    const before = JSON.stringify(record);
    const playback = buildReceiverHistoryPlayback(record);
    expect(playback.needsReview).toBe(true);
    expectTextOnly(playback.items[2], '水');
    expectTextOnly(playback.snapshotItems[2], '水');
    expect(playback.items[0].image).toEqual(original.output[0].image);
    expect(playback.items[4].image).toEqual(original.output[4].image);
    expect(JSON.stringify(record)).toBe(before);
    expect(store[name]()).toEqual(record);
    expect(
      restoreReceiverLoopState(record, boards.advanced, { intl }).missingTokens
    ).toContain('水');
  });

  test('reordering two editions of the same ID cannot borrow either picture', () => {
    const store = persist(repeats());
    store.edit(key, row => {
      row.output.reverse();
    });
    const playback = buildReceiverHistoryPlayback(store[name]());
    expect(playback.needsReview).toBe(true);
    for (const items of [playback.items, playback.snapshotItems]) {
      expectTextOnly(items[0], '水');
      expectTextOnly(items[2], '水');
    }
  });

  test('duplicating an index for identical images affects only the stale occurrence', () => {
    const store = persist(repeats(water));
    store.edit(key, row => {
      row.pictogramSequence[2].preparedOutputIndex = 0;
    });
    const playback = buildReceiverHistoryPlayback(store[name]());
    expect(playback.needsReview).toBe(true);
    for (const items of [playback.items, playback.snapshotItems]) {
      expect(items[0].image).toEqual(water);
      expectTextOnly(items[2], '水');
    }
  });

  test('a legacy row stays readable without inventing preparation evidence', () => {
    const legacy = entryFor('爸爸把水递给我');
    legacy.pictogramSequence.forEach(row => {
      delete row.preparedImage;
      delete row.preparedOutputIndex;
    });
    const record = persist(legacy)[name]();
    const playback = buildReceiverHistoryPlayback(record);
    expect(playback.inputText).toEqual(legacy.inputText);
    expect(playback.needsReview).toBe(false);
    expect(playback.items[2].image).toBe(water);
    expect(playback.snapshotItems).toEqual(record.output);
    for (const row of [...record.pictogramSequence, ...playback.sequence]) {
      expect(row).not.toHaveProperty('preparedOutputIndex');
      expect(row).not.toHaveProperty('preparedImage');
    }
  });

  test('a second normalization keeps stale evidence distinct from the changed output', () => {
    const record = persist(entryFor('爸爸把水递给我'))[name]();
    record.output[2].image = swapped;
    const [again] = normalize([record]);
    expect(again.pictogramSequence[2]).toMatchObject({
      preparedOutputIndex: 2,
      preparedImage: water
    });
    expect(again.output[2].image).toBe(swapped);
    expect(buildReceiverHistoryPlayback(again).needsReview).toBe(true);
  });
});

test('a corrected history edition is checked against its own image, not the original archive', () => {
  const store = persist(entryFor('爸爸把水递给我'));
  const record = store.history();
  const { reviewItems } = restoreReceiverLoopState(record, []);
  const next = reviewItems.map((item, index) =>
    index === 2
      ? {
          ...item,
          source: 'corrected',
          tile: { ...item.tile, tile: { ...item.tile.tile, image: cold } }
        }
      : item
  );
  const correction = buildReceiverCorrectionFromHistoryEdit(
    record,
    RECEIVER_CORRECTION_ACTIONS.replace,
    reviewItems,
    next,
    reviewItems[2].id
  );
  store.open().appendReceiverCorrection(correction);
  const effective = () =>
    getEffectiveReceiverHistoryEntry(
      record,
      store.open().loadReceiverCorrections()
    );
  const current = buildReceiverHistoryPlayback(effective(), record);
  expect(current.items[2].image).toBe(cold);
  expect(current.snapshotItems[2].image).toBe(water);
  store.edit(keys.receiverCorrections, row => {
    row.revisionAfter.output[2].image = swapped;
  });
  const edited = buildReceiverHistoryPlayback(effective(), record);
  expect(edited.needsReview).toBe(true);
  expectTextOnly(edited.items[2], '水');
  expect(edited.snapshotItems[2].image).toBe(water);
  expect(store.history()).toEqual(record);
});

describe('evidence boundaries', () => {
  test('only emitted text and picture rows consume positions in a sparse draft', () => {
    const entry = buildReceiverHistoryEntry('甲 水，水', [
      { token: '甲', matchType: 'none', tile: null },
      { token: ' ', tile: { id: 'blank', textOnly: true } },
      {
        token: '水',
        matchType: 'exact',
        tile: { id: 'same', tile: { label: '水', image: water } }
      },
      { token: '，', tile: { id: 'comma', textOnly: true } },
      {
        token: '水',
        matchType: 'exact',
        tile: { id: 'same', tile: { label: '水', image: cold } }
      }
    ]);
    const draft = persist(entry).reopened;
    expect(evidence(draft.pictogramSequence)).toEqual([
      [undefined, undefined],
      [undefined, undefined],
      [0, water],
      [1, undefined],
      [2, cold]
    ]);
    const restored = restoreReceiverLoopState(draft, []);
    expect(
      restored.reviewItems
        .filter(r => r.token === '水')
        .map(r => r.tile.tile.image)
    ).toEqual([water, cold]);
    expect(restored.missingTokens).toContain('甲');
  });

  test.each([-1, 1.5, '0', 9007199254740992, null, 10])(
    'an invalid saved index %j cannot become a trusted legacy record',
    index => {
      const entry = repeats(water);
      entry.pictogramSequence.forEach(row => {
        row.preparedOutputIndex = index;
      });
      const store = persist(entry);
      for (const row of [store.receiver(), store.history()]) {
        expect(
          row.pictogramSequence.every(c => !('preparedOutputIndex' in c))
        ).toBe(true);
        const playback = buildReceiverHistoryPlayback(row);
        expect(playback.needsReview).toBe(true);
        expect(playback.items.some(i => i.image)).toBe(false);
        expect(playback.snapshotItems.some(i => i.image)).toBe(false);
      }
    }
  );

  test.each([
    'data:image/png;base64,AAAA',
    'blob:synthetic',
    'wxfile://synthetic.png',
    'file:///synthetic.png',
    'https://example.invalid/a.png',
    '/symbols/custom/a.svg',
    '/symbols/mulberry/../secret.png',
    '/symbols/cboard/a.svg?private=1',
    '/symbols/cboard/a.svg#private',
    '/symbols/mulberry/a%2Fb.svg',
    '/symbols/cboard//x.png',
    '/symbols/cboard/test.html'
  ])('never stores unsupported preparation media %s', image => {
    const entry = repeats(image);
    expect(entry.pictogramSequence[2]).not.toHaveProperty('preparedImage');
    entry.pictogramSequence[2].preparedImage = image;
    const store = persist(entry);
    for (const row of [store.receiver(), store.history()]) {
      expect(row.pictogramSequence[2]).not.toHaveProperty('preparedImage');
      expect(row.pictogramSequence[2].preparedOutputIndex).toBe(2);
      const playback = buildReceiverHistoryPlayback(row);
      expect(playback.needsReview).toBe(true);
      expectTextOnly(playback.items[2], '水');
      expectTextOnly(playback.snapshotItems[2], '水');
      expect(playback.items[0].image).toBe(water);
    }
  });

  test('a personal image reference stays out of the sequence and upload contracts', () => {
    const entry = repeats();
    entry.pictogramSequence[2].source = 'user';
    entry.output[2].personId = 'synthetic-person';
    const store = persist(entry);
    const record = store.receiver();
    expect(record.pictogramSequence[2]).not.toHaveProperty('preparedImage');
    expect(record.pictogramSequence[0].preparedImage).toBe(water);
    expect(buildConfirmedReceiverSyncPayload([record])).toEqual([]);
    expect(
      buildCommunicationSupportCloudSettings([], [store.history()])
    ).toEqual({ savedPhrases: [], history: [] });
  });

  test('position-only snapshots do not gain paths during replay', () => {
    const entry = repeats();
    entry.pictogramSequence.forEach(row => {
      delete row.preparedImage;
    });
    const saved = persist(entry).history();
    const playback = buildReceiverHistoryPlayback(saved);
    expect(playback.needsReview).toBe(false);
    expect(evidence(playback.sequence)).toEqual([
      [0, undefined],
      [1, undefined],
      [2, undefined]
    ]);
    expect(playback.items.map(row => row.image)).toEqual([water, '', cold]);
  });
});

describe('persisted controls', () => {
  test('one missing path in an otherwise edition-bound sequence cannot vouch for a substituted image', () => {
    const store = persist(entryFor('爸爸把水递给我'));
    store.edit(keys.history, row => {
      delete row.pictogramSequence[2].preparedImage;
      row.output[2].image = swapped;
    });
    const record = store.history();
    expect(record.pictogramSequence[2]).not.toHaveProperty('preparedImage');
    const playback = buildReceiverHistoryPlayback(record);
    expect(playback.needsReview).toBe(true);
    expectTextOnly(playback.items[2], '水');
    expectTextOnly(playback.snapshotItems[2], '水');
    expect(playback.items[0].image).toBe(record.output[0].image);
  });

  test('a missing occurrence index cannot redirect a repeated picture', () => {
    const store = persist(repeats(water));
    store.edit(keys.receiverRecords, row => {
      delete row.pictogramSequence[2].preparedOutputIndex;
    });
    const playback = buildReceiverHistoryPlayback(store.receiver());
    expect(playback.needsReview).toBe(true);
    expect(playback.items[0].image).toBe(water);
    expectTextOnly(playback.items[2], '水');
    expectTextOnly(playback.snapshotItems[2], '水');
  });

  test('moving the sequence and output together does not reset stored positions', () => {
    const store = persist(repeats());
    store.edit(keys.history, row => {
      row.pictogramSequence.reverse();
      row.output.reverse();
    });
    const record = store.history();
    expect(evidence(record.pictogramSequence)).toEqual([
      [2, cold],
      [1, undefined],
      [0, water]
    ]);
    const playback = buildReceiverHistoryPlayback(record);
    expect(playback.needsReview).toBe(true);
    expect(playback.items.filter(item => item.image)).toEqual([]);
    expect(playback.snapshotItems.filter(item => item.image)).toEqual([]);
  });

  test('a missing output cannot silently borrow a current catalog tile for a bound record', () => {
    const store = persist(entryFor('爸爸把水递给我'));
    store.edit(keys.receiverRecords, row => {
      delete row.output;
    });
    const record = store.receiver();
    expect(
      restoreReceiverLoopState(record, boards.advanced, { intl }).missingTokens
    ).toContain('水');
    const playback = buildReceiverHistoryPlayback(record);
    expect(playback.needsReview).toBe(true);
    expectTextOnly(playback.items[2], '水');
    expect(playback.snapshotItems).toEqual([]);
    const legacy = {
      ...record,
      contractVersion: 1,
      pictogramSequence: record.pictogramSequence.map(row => ({
        originalToken: row.originalToken,
        pictogramId: row.pictogramId,
        matchType: row.matchType,
        label: row.label,
        textOnly: row.textOnly
      }))
    };
    expect(
      restoreReceiverLoopState(legacy, boards.advanced, { intl }).reviewItems[2]
        .tile.tile.image
    ).toBe(water);
    const old = buildReceiverHistoryPlayback(legacy);
    expect(old.needsReview).toBe(true);
    expectTextOnly(old.items[2], '水');
    expect(
      old.sequence.every(
        row => !('preparedOutputIndex' in row) && !('preparedImage' in row)
      )
    ).toBe(true);
  });

  test('both stores keep the same corrected occurrence after a JSON restart', () => {
    const store = persist(entryFor('我要一杯热水，不是，要一杯冷水。'));
    for (const record of [store.history(), store.receiver()]) {
      const { inputText, items, sequence } = buildReceiverHistoryPlayback(
        record
      );
      const reading = buildReceiverReading(inputText, sequence, items);
      expect(reading.canSegment).toBe(true);
      const withdrawn = getReceiverRetractedPictureIndices(reading);
      const oldIndex = items.findIndex(item => item.label === '热水');
      const newIndex = items.findIndex(item => item.label === '冷水');
      expect(withdrawn.has(oldIndex)).toBe(true);
      expect(withdrawn.has(newIndex)).toBe(false);
      expect(sequence[newIndex].preparedImage).toBe(items[newIndex].image);
    }
  });
});

describe('final storage checks', () => {
  test('mixed packaged and non-packaged cards retain independent order without copying private URLs', () => {
    const entry = repeats('wxfile://synthetic-private.png');
    const store = persist(entry);
    for (const row of [store.receiver(), store.history()]) {
      expect(evidence(row.pictogramSequence)).toEqual([
        [0, water],
        [1, undefined],
        [2, undefined]
      ]);
      expect(JSON.stringify(row.pictogramSequence)).not.toContain(
        'synthetic-private'
      );
      expect(
        restoreReceiverLoopState(row, []).outputPreview.map(i => i.image)
      ).toEqual([water, '', 'wxfile://synthetic-private.png']);
      expect(buildReceiverHistoryPlayback(row).needsReview).toBe(false);
    }
  });

  test('a changed preparation path alone invalidates a stale draft writer', () => {
    const entry = entryFor('我把水递给爸爸');
    const { open } = persist(entry);
    const saved = open().createReceiverDraft(entry);
    const stale = JSON.parse(JSON.stringify(saved));
    stale.pictogramSequence[2].preparedImage = swapped;
    expect(() => open().updateReceiverDraft(stale, entry)).toThrow(
      /草稿已有新内容/u
    );
    expect(open().loadResumableReceiverRecord()).toEqual(saved);
  });

  test('a stale text index is flagged even when every other picture still agrees', () => {
    const store = persist(repeats());
    store.edit(keys.receiverRecords, row => {
      row.pictogramSequence[1].preparedOutputIndex = 2;
    });
    const playback = buildReceiverHistoryPlayback(store.receiver());
    expect(playback.needsReview).toBe(true);
    expectTextOnly(playback.items[1], '，');
    expect(playback.items[0].image).toBe(water);
    expect(playback.items[2].image).toBe(cold);
  });

  test('the current correction and original archive cannot share fallback evidence', () => {
    const record = persist(entryFor('爸爸把水递给我')).history();
    const original = JSON.parse(JSON.stringify(record));
    original.output[2].image = swapped;
    const playback = buildReceiverHistoryPlayback(record, original);
    expect(playback.items[2].image).toBe(water);
    expectTextOnly(playback.snapshotItems[2], '水');
    expect(playback.needsReview).toBe(true);
    expect(original.output[2].image).toBe(swapped);
  });
});

test('mixed records in one repository keep each occurrence bound to its own edition', () => {
  const { open, confirmed } = persist(entryFor('我把水递给爸爸'));
  const copy = id => ({ ...JSON.parse(JSON.stringify(confirmed)), id });
  const old = copy('legacy');
  old.pictogramSequence.forEach(row => {
    delete row.preparedImage;
    delete row.preparedOutputIndex;
  });
  const changed = copy('same-id');
  changed.output[2].image = swapped;
  const moved = copy('wrong-roles');
  [moved.output[0], moved.output[4]] = [moved.output[4], moved.output[0]];
  const together = [old, changed, moved, confirmed];
  open().overwriteReceiverRecords(together);
  open().overwriteCommunicationHistory(together);
  for (const list of [
    open().loadReceiverRecords(),
    open().loadCommunicationHistory()
  ]) {
    expect(list).toHaveLength(4);
    const play = id =>
      buildReceiverHistoryPlayback(list.find(row => row.id === id));
    const valid = play(confirmed.id);
    const legacy = play('legacy');
    expect(valid.needsReview).toBe(false);
    expect(legacy.needsReview).toBe(false);
    expect(valid.sequence[2].preparedImage).toBe(water);
    expect(legacy.sequence[2]).not.toHaveProperty('preparedImage');
    expect(legacy.items.map(item => item.image)).toEqual(
      valid.items.map(item => item.image)
    );
    const replaced = play('same-id');
    const reordered = play('wrong-roles');
    expect(replaced.needsReview).toBe(true);
    expect(reordered.needsReview).toBe(true);
    for (const field of ['items', 'snapshotItems']) {
      expectTextOnly(replaced[field][2], '水');
      expectTextOnly(reordered[field][0], '我');
      expectTextOnly(reordered[field][4], '爸爸');
      expect(reordered[field][2].image).toBe(water);
    }
  }
});
