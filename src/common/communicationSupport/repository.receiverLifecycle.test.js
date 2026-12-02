import { createCommunicationRepository } from './repository';
import {
  RECEIVER_CORRECTION_ACTIONS,
  buildReceiverCorrectionFromEdit,
  buildReceiverCorrectionFromHistoryEdit
} from './receiverLifecycle';

function createMemoryStorage() {
  const values = new Map();

  return {
    getItem: key => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
}

const receiverEntry = {
  contractVersion: 1,
  direction: 'receive',
  inputText: '想喝水',
  labels: ['想', '水'],
  output: [{ id: 'want', label: '想' }, { id: 'water', label: '水' }],
  pictogramSequence: [
    {
      pictogramId: 'water',
      label: '水',
      source: 'local_dict',
      boardId: 'home',
      matchType: 'exact',
      confidence: 1,
      originalToken: '水'
    }
  ]
};

describe('communication repository receiver lifecycle', () => {
  test('reopening a voice draft requires a fresh speaker check and confirmation only stores the sentence', () => {
    const storage = createMemoryStorage();
    const open = () => createCommunicationRepository({ storage });
    const entry = { ...receiverEntry, speakerReviewRequired: true };
    const first = open().createReceiverDraft(entry);
    const reopened = open();
    const saved = reopened.loadResumableReceiverRecord();
    expect(saved.id).toBe(first.id);
    expect(saved.speakerReviewRequired).toBe(true);
    expect(reopened.loadCommunicationHistory()).toHaveLength(0);
    reopened.confirmReceiverDraft(saved, entry);
    const confirmed = open().loadCommunicationHistory()[0];
    expect(confirmed.inputText).toBe(entry.inputText);
    expect(confirmed).not.toHaveProperty('speakerReviewRequired');
    expect(confirmed).not.toHaveProperty('receiverChoiceId');
    expect(confirmed).not.toHaveProperty('patientFeedback');
  });

  test('restores unfinished work after idle expiry without restoring old AI context', () => {
    const storage = createMemoryStorage();
    let timestamp = 100;
    let sequence = 0;
    const open = () =>
      createCommunicationRepository({
        storage,
        now: () => timestamp,
        createId: prefix => `${prefix}-${++sequence}`
      });
    const first = open();
    first.appendCommunicationHistory({
      direction: 'express',
      sentence: '旧对话',
      labels: ['旧对话']
    });
    const draft = first.createReceiverDraft(receiverEntry);
    timestamp += 31 * 60 * 1000;
    const reopened = open();
    const restored = reopened.loadResumableReceiverRecord();
    expect(restored).toEqual(
      expect.objectContaining({
        id: draft.id,
        inputText: receiverEntry.inputText,
        pictogramSequence: draft.pictogramSequence
      })
    );
    expect(restored.sessionId).not.toBe(draft.sessionId);
    expect(reopened.loadConversationContext().turns).toEqual([]);
    expect(open().loadResumableReceiverRecord().id).toBe(draft.id);
    reopened.resetConversationSession();
    expect(open().loadResumableReceiverRecord()).toBeNull();
    expect(open().loadCommunicationHistory()).toHaveLength(1);
  });
  test('supports the 51st draft without treating it as legacy history needing a backup', () => {
    const storage = createMemoryStorage();
    const originalSet = storage.setItem;
    storage.setItem = jest.fn((key, value) =>
      key.endsWith(':before-history-50') ? false : originalSet(key, value)
    );
    let timestamp = 0;
    let id = 0;
    const open = () =>
      createCommunicationRepository({
        storage,
        now: () => ++timestamp,
        createId: prefix => `${prefix}-${++id}`
      });
    let repository = open();
    for (let i = 0; i < 51; i++) {
      const draft = repository.createReceiverDraft({
        ...receiverEntry,
        inputText: `合成记录${i}`
      });
      repository = open();
      expect(repository.loadCommunicationHistory()).toHaveLength(
        Math.min(i, 50)
      );
      repository.confirmReceiverDraft(draft, {
        ...receiverEntry,
        inputText: `合成记录${i}`
      });
      repository = open();
      expect(repository.loadCommunicationHistory()).toHaveLength(
        Math.min(i + 1, 50)
      );
    }
    expect(
      repository
        .loadReceiverRecords()
        .filter(r => r.recordStatus === 'confirmed')
    ).toHaveLength(50);
    expect(
      repository
        .loadCommunicationHistory()
        .some(r => r.inputText === '合成记录0')
    ).toBe(false);
    expect(
      storage.setItem.mock.calls.some(([key]) =>
        key.endsWith(':before-history-50')
      )
    ).toBe(false);
  });
  test('keeps drafts private until fullscreen confirmation', () => {
    const storage = createMemoryStorage();
    let timestamp = 0;
    let id = 0;
    const repository = createCommunicationRepository({
      storage,
      now: () => ++timestamp,
      createId: prefix => `${prefix}-${++id}`
    });

    const draft = repository.createReceiverDraft(receiverEntry);

    expect(draft).toEqual(
      expect.objectContaining({
        recordStatus: 'draft',
        patientId: expect.stringMatching(/^patient-/),
        workspaceId: expect.stringMatching(/^workspace-/)
      })
    );
    expect(repository.loadCommunicationHistory()).toEqual([]);
    expect(repository.loadReceiverRecords()).toEqual([
      expect.objectContaining({ id: draft.id, recordStatus: 'draft' })
    ]);

    const confirmed = repository.confirmReceiverDraft(draft, receiverEntry);

    expect(confirmed.recordStatus).toBe('confirmed');
    expect(repository.loadReceiverRecords()[0].recordStatus).toBe('confirmed');
    expect(repository.loadCommunicationHistory()[0]).toEqual(
      expect.objectContaining({
        id: draft.id,
        direction: 'receive',
        recordStatus: 'confirmed'
      })
    );
  });

  test('keeps one resumable draft per identity and session', () => {
    const storage = createMemoryStorage();
    let timestamp = 0;
    let id = 0;
    const repository = createCommunicationRepository({
      storage,
      now: () => ++timestamp,
      createId: prefix => `${prefix}-${++id}`
    });

    const first = repository.createReceiverDraft(receiverEntry);
    const second = repository.createReceiverDraft({
      ...receiverEntry,
      inputText: '需要休息'
    });

    expect(second.id).not.toBe(first.id);
    expect(
      repository
        .loadReceiverRecords()
        .filter(record => record.recordStatus === 'draft')
    ).toEqual([
      expect.objectContaining({
        id: second.id,
        inputText: '需要休息'
      })
    ]);
    expect(repository.loadResumableReceiverRecord()).toEqual(
      expect.objectContaining({ id: second.id })
    );
    expect(repository.discardResumableReceiverRecord(second.id)).toBe(true);
    expect(repository.loadResumableReceiverRecord()).toBeNull();
  });

  test('persists caregiver corrections outside visible history', () => {
    const repository = createCommunicationRepository({
      storage: createMemoryStorage(),
      now: () => 100,
      createId: prefix => `${prefix}-fixed`
    });
    const draft = repository.createReceiverDraft(receiverEntry);
    const before = [{ id: 'review-water', token: '水', tile: { id: 'water' } }];
    const after = [{ id: 'review-water', token: '水', tile: { id: 'drink' } }];
    const correction = buildReceiverCorrectionFromEdit(
      draft,
      RECEIVER_CORRECTION_ACTIONS.replace,
      before,
      after,
      'review-water',
      { now: () => 101, createId: prefix => `${prefix}-1` }
    );

    repository.appendReceiverCorrection(correction);

    expect(repository.loadReceiverCorrections()).toEqual([
      expect.objectContaining({
        expressionId: draft.id,
        action: 'replace_pictogram',
        pictogramIdBefore: 'water',
        pictogramIdAfter: 'drink',
        pictogramIdsBefore: ['water'],
        pictogramIdsAfter: ['drink'],
        isUsedForLearning: true
      })
    ]);
    expect(repository.loadCommunicationHistory()).toEqual([]);
  });

  test('persists historical review snapshots separately from the original record', () => {
    const repository = createCommunicationRepository({
      storage: createMemoryStorage(),
      now: () => 100,
      createId: prefix => `${prefix}-fixed`
    });
    const draft = repository.createReceiverDraft(receiverEntry);
    const confirmed = repository.confirmReceiverDraft(draft, receiverEntry);
    const before = [
      {
        id: 'review-water',
        token: '水',
        matchType: 'exact',
        tile: {
          id: 'water',
          boardId: 'home',
          displayLabel: '水',
          tile: { id: 'water', label: '水', image: '/water.png' }
        }
      }
    ];
    const after = [
      {
        id: 'review-water',
        token: '喝',
        matchType: 'manual',
        tile: {
          id: 'drink',
          boardId: 'home',
          displayLabel: '喝',
          tile: { id: 'drink', label: '喝', image: '/drink.png' }
        }
      }
    ];

    repository.appendReceiverCorrection(
      buildReceiverCorrectionFromHistoryEdit(
        confirmed,
        RECEIVER_CORRECTION_ACTIONS.replace,
        before,
        after,
        'review-water',
        { now: () => 101, createId: prefix => `${prefix}-history` }
      )
    );

    expect(repository.loadReceiverCorrections()[0]).toEqual(
      expect.objectContaining({
        context: 'caregiver_history_review',
        expressionId: confirmed.id,
        revisionAfter: expect.objectContaining({
          labels: ['喝'],
          pictogramSequence: [expect.objectContaining({ pictogramId: 'drink' })]
        })
      })
    );
    expect(repository.loadCommunicationHistory()[0]).toEqual(
      expect.objectContaining({
        id: confirmed.id,
        labels: receiverEntry.labels
      })
    );
  });

  test('persists patient feedback on the confirmed record and visible history', () => {
    let timestamp = 10;
    const repository = createCommunicationRepository({
      storage: createMemoryStorage(),
      now: () => ++timestamp,
      createId: prefix => `${prefix}-fixed`
    });
    const draft = repository.createReceiverDraft(receiverEntry);
    const confirmed = repository.confirmReceiverDraft(draft, receiverEntry);
    const feedback = repository.recordReceiverPatientFeedback(
      confirmed.id,
      'not_understood'
    );

    expect(feedback).toEqual(
      expect.objectContaining({
        id: confirmed.id,
        recordStatus: 'confirmed',
        patientFeedback: 'not_understood',
        patientFeedbackEvents: [
          expect.objectContaining({ type: 'not_understood' })
        ]
      })
    );
    expect(repository.loadCommunicationHistory()[0]).toEqual(
      expect.objectContaining({
        id: confirmed.id,
        patientFeedback: 'not_understood'
      })
    );
    expect(repository.loadResumableReceiverRecord()).toEqual(
      expect.objectContaining({
        id: confirmed.id,
        patientFeedback: 'not_understood'
      })
    );
    expect(repository.discardResumableReceiverRecord(confirmed.id)).toBe(true);
    expect(repository.loadResumableReceiverRecord()).toBeNull();
    repository.recordReceiverPatientFeedback(confirmed.id, 'not_understood');
    repository.recordReceiverPatientFeedback(confirmed.id, 'understood');
    expect(repository.loadResumableReceiverRecord()).toBeNull();
    expect(
      repository.recordReceiverPatientFeedback('missing-record', 'understood')
    ).toBeNull();
  });

  test('saves an explicit pictured answer on the same local history without changing feedback', () => {
    const storage = createMemoryStorage();
    let stamp = 100;
    const open = () => createCommunicationRepository({
      storage, now: () => ++stamp, createId: prefix => `${prefix}-choice`
    });
    const repository = open();
    const options = [
      { id: 'rkn2EAqpQ5tW', label: '头疼', image: '/symbols/mulberry/headache.svg' },
      { id: 'Sk024C9aXctb', label: '牙痛', image: '/symbols/mulberry/toothache.svg' }
    ];
    const entry = {
      ...receiverEntry, inputText: '是头痛还是牙痛？', output: options,
      labels: ['是', '头痛', '还是', '牙痛', '？']
    };
    const draft = repository.createReceiverDraft(entry);
    expect(repository.recordReceiverChoice(draft.id, options[0].id)).toBeNull();
    const confirmed = repository.confirmReceiverDraft(draft, entry);
    const originalHistory = repository.loadCommunicationHistory()[0];
    expect(confirmed.receiverChoiceId).toBeUndefined();
    expect(repository.recordReceiverChoice(confirmed.id, 'not-an-option')).toBeNull();
    const saved = repository.recordReceiverChoice(confirmed.id, options[1].id);
    expect(saved).toEqual({ ...confirmed, receiverChoiceId: options[1].id });
    expect(repository.recordReceiverChoice(confirmed.id, options[1].id)).toEqual(saved);
    expect(open().loadCommunicationHistory()).toEqual([
      { ...originalHistory, receiverChoiceId: options[1].id }
    ]);
    expect(open().loadReceiverRecords()).toEqual([saved]);
    expect(saved.patientFeedback).toBeUndefined();
  });

  test('reopens each independently confirmed hand answer without inventing feedback or another history record', () => {
    const storage = createMemoryStorage();
    const open = () => createCommunicationRepository({
      storage, now: () => 110, createId: prefix => prefix + '-split-hands'
    });
    const item = (label,file) => ({id:label,label,image:'/symbols/'+file});
    const hurt = item('痛','arasaac/i_am_pain.png');
    const entry = {...receiverEntry, inputText:'左手不痛还是右手痛？', output: [
      item('左手','mulberry/left_hand.svg'), item('不','mulberry/no.svg'), hurt,
      {id:'or',label:'还是',textOnly:true}, item('右手','mulberry/right_hand.svg'), hurt
    ]};
    const repository = open();
    const record = repository.confirmReceiverDraft(repository.createReceiverDraft(entry),entry);
    const snapshot = open().loadCommunicationHistory()[0];
    for (const id of ['hands/no-pain/open', 'hands/no-pain/pain', 'hands/unsure/pain', 'hands/unsure/pain']) {
      expect(open().recordReceiverChoice(record.id,id)).toMatchObject({receiverChoiceId:id});
      expect(open().loadCommunicationHistory()).toEqual([{...snapshot,receiverChoiceId:id}]);
    }
    expect(open().recordReceiverChoice(record.id,'right-hand-pain')).toBeNull();
    expect(open().loadCommunicationHistory()[0].patientFeedback).toBeUndefined();
  });

  test('overwrites normalized correction learning flags without deleting audit rows', () => {
    const repository = createCommunicationRepository({
      storage: createMemoryStorage(),
      now: () => 100,
      createId: prefix => `${prefix}-fixed`
    });
    const draft = repository.createReceiverDraft(receiverEntry);
    const correction = buildReceiverCorrectionFromEdit(
      draft,
      RECEIVER_CORRECTION_ACTIONS.replace,
      [{ id: 'review-water', token: '水', tile: { id: 'water' } }],
      [{ id: 'review-water', token: '水', tile: { id: 'drink' } }],
      'review-water',
      { now: () => 101, createId: prefix => `${prefix}-1` }
    );

    repository.appendReceiverCorrection(correction);
    const saved = repository.overwriteReceiverCorrections([
      {
        ...correction,
        isUsedForLearning: false
      }
    ]);

    expect(saved).toEqual([
      expect.objectContaining({
        id: correction.id,
        action: 'replace_pictogram',
        isUsedForLearning: false
      })
    ]);
    expect(repository.loadReceiverCorrections()).toEqual(saved);
  });

  test('reuses stable anonymous patient and workspace identities', () => {
    const repository = createCommunicationRepository({
      storage: createMemoryStorage(),
      createId: prefix => `${prefix}-stable`
    });

    expect(repository.loadCommunicationIdentity()).toEqual(
      repository.loadCommunicationIdentity()
    );
  });
});
