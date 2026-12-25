import boardsData from '../../api/boards.json';
import communicationMessages from '../../translations/zh-CN.communication';
import cuePilotIndex from './cuePilotIndex.json';
import {
  CUE_STEPS,
  MAX_CANDIDATES_PER_GROUP,
  MAX_CUE_OPTIONS_PER_SCREEN,
  MAX_DIFFERENCE_HINT_LENGTH,
  buildCandidateDisplayList,
  buildCueGuidedCatalog,
  createCueGuidedFinderState,
  cueGuidedFinderReducer,
  filterCandidatesByCues,
  getCueOptionsForStep,
  getPilotIndexCoverage
} from './cueGuidedFinder';
import {
  DEVICE_PRIVATE_PICTOGRAM_PROVIDER,
  createDevicePrivatePictogramAttribution
} from './pictogramAttribution';

function createZhIntl() {
  return {
    locale: 'zh-CN',
    messages: communicationMessages,
    formatMessage: ({ id }) => communicationMessages[id] || id
  };
}

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

describe('cueGuidedFinder (P1-02 GF-T01~T10)', () => {
  const intl = createZhIntl();
  const realBoards = boardsData.advanced;

  test('pilot index covers 30-50 real everyday cards resolved via catalog', () => {
    const coverage = getPilotIndexCoverage(cuePilotIndex);
    expect(coverage).toBeGreaterThanOrEqual(30);
    expect(coverage).toBeLessThanOrEqual(50);

    const catalog = buildCueGuidedCatalog(realBoards, intl, cuePilotIndex);
    const byId = new Map(catalog.map(item => [item.id, item]));
    cuePilotIndex.items.forEach(entry => {
      const resolved = byId.get(entry.tileId);
      expect(resolved).toBeDefined();
      expect(resolved.displayLabel.length).toBeGreaterThan(0);
      expect(resolved.hasCues).toBe(true);
      expect(resolved.locations.length).toBeGreaterThan(0);
      expect(resolved.purposes.length).toBeGreaterThan(0);
      expect(resolved.related.length).toBeGreaterThan(0);
      expect(Array.from(resolved.differenceHint).length).toBeLessThanOrEqual(
        MAX_DIFFERENCE_HINT_LENGTH
      );
    });
  });

  test('GF-T01: three-step narrowing (location -> purpose -> related) finds target and supports any start step', () => {
    const originalSentence = '我想拿那个客厅里的东西';
    const originalItems = [{ id: 'orig-1', label: '我要' }];
    let state = createCueGuidedFinderState({
      boards: realBoards,
      intl,
      originalSentence,
      originalItems,
      initialStep: 'location'
    });

    const locationOptions = getCueOptionsForStep(state.candidatePool, 'location');
    expect(locationOptions.length).toBeGreaterThan(0);
    expect(locationOptions.length).toBeLessThanOrEqual(MAX_CUE_OPTIONS_PER_SCREEN);

    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'location',
      value: '客厅'
    });
    expect(state.step).toBe('purpose');
    expect(state.status).toBe('browsing');

    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'purpose',
      value: '看电视与通讯'
    });
    expect(state.step).toBe('related');

    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'related',
      value: '电视'
    });
    expect(state.step).toBe('candidates');
    expect(state.candidatePool.map(c => c.id)).toContain('SJgvNRcpQ9KZ');
    expect(state.selectedCandidateId).toBeNull();
    expect(state.status).toBe('browsing');
    expect(state.originalSentence).toBe(originalSentence);

    // Starting from purpose or related directly also works.
    let fromRelated = createCueGuidedFinderState({
      boards: realBoards,
      intl,
      initialStep: 'related'
    });
    expect(fromRelated.step).toBe('related');
    fromRelated = cueGuidedFinderReducer(fromRelated, {
      type: 'SELECT_CUE',
      dimension: 'related',
      value: '电视'
    });
    expect(CUE_STEPS).toContain(fromRelated.step);
    expect(fromRelated.candidatePool.map(c => c.id)).toContain('SJgvNRcpQ9KZ');
    expect(fromRelated.status).toBe('browsing');
  });

  test('GF-T02: skipping any step still narrows accurately without dropping selected cues', () => {
    let state = createCueGuidedFinderState({
      boards: realBoards,
      intl,
      originalSentence: '帮我找那个'
    });

    state = cueGuidedFinderReducer(state, {
      type: 'SKIP_STEP',
      dimension: 'location'
    });
    expect(state.skippedSteps).toEqual(['location']);
    expect(state.filters.location).toBeNull();
    expect(state.step).toBe('purpose');

    state = cueGuidedFinderReducer(state, {
      type: 'SKIP_STEP',
      dimension: 'purpose'
    });
    expect(state.skippedSteps).toEqual(['location', 'purpose']);
    expect(state.step).toBe('related');

    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'related',
      value: '药盒'
    });
    expect(state.step).toBe('candidates');
    expect(state.filters).toEqual({
      location: null,
      purpose: null,
      related: '药盒'
    });
    expect(state.skippedSteps).toEqual(['location', 'purpose']);
    const ids = state.candidatePool.map(c => c.id);
    expect(ids).toContain('r1mpNRqaX5YZ');
    expect(ids).toContain('HyDTN05pX9KW');
  });

  test('GF-T03: chained UNDO_STEP restores filters, skippedSteps, rejectedTileIds and handles empty stack', () => {
    const originalSentence = '我找眼镜';
    let state = createCueGuidedFinderState({
      boards: realBoards,
      intl,
      originalSentence
    });

    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'location',
      value: '卫生间'
    });
    state = cueGuidedFinderReducer(state, {
      type: 'SKIP_STEP',
      dimension: 'purpose'
    });
    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'related',
      value: '水'
    });
    const beforeRejectIds = state.candidatePool.map(item => item.id);
    state = cueGuidedFinderReducer(state, {
      type: 'REJECT_ALL_CANDIDATES',
      tileIds: beforeRejectIds.slice(0, 2)
    });
    expect(state.rejectedTileIds).toEqual(beforeRejectIds.slice(0, 2));

    state = cueGuidedFinderReducer(state, { type: 'UNDO_STEP' });
    expect(state.rejectedTileIds).toEqual([]);
    expect(state.filters.related).toBe('水');

    state = cueGuidedFinderReducer(state, { type: 'UNDO_STEP' });
    expect(state.filters.related).toBeNull();
    expect(state.skippedSteps).toEqual(['purpose']);

    state = cueGuidedFinderReducer(state, { type: 'UNDO_STEP' });
    expect(state.skippedSteps).toEqual([]);
    expect(state.filters.location).toBe('卫生间');

    state = cueGuidedFinderReducer(state, { type: 'UNDO_STEP' });
    expect(state.filters).toEqual({
      location: null,
      purpose: null,
      related: null
    });
    expect(state.step).toBe('location');

    // Undo on empty history stack must not crash or lose originalSentence.
    state = cueGuidedFinderReducer(state, { type: 'UNDO_STEP' });
    expect(state.history).toEqual([]);
    expect(state.step).toBe('location');
    expect(state.originalSentence).toBe(originalSentence);
  });

  test('GF-T04: REJECT_ALL_CANDIDATES advances to next group then enters empty_miss keeping originalSentence', () => {
    const originalSentence = '卫生间那个用的';
    let state = createCueGuidedFinderState({
      boards: realBoards,
      intl,
      originalSentence
    });
    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'location',
      value: '卫生间'
    });
    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'purpose',
      value: '洗漱与清洁'
    });
    state = cueGuidedFinderReducer(state, {
      type: 'SKIP_STEP',
      dimension: 'related'
    });

    const totalInitially = state.candidatePool.length;
    expect(totalInitially).toBeGreaterThan(MAX_CANDIDATES_PER_GROUP);

    const firstGroup = buildCandidateDisplayList(state.candidatePool).map(
      item => item.id
    );
    state = cueGuidedFinderReducer(state, {
      type: 'REJECT_ALL_CANDIDATES',
      tileIds: firstGroup
    });
    expect(state.status).toBe('browsing');
    expect(state.step).toBe('candidates');
    expect(state.candidatePool.length).toBe(totalInitially - firstGroup.length);

    let guard = 0;
    while (state.candidatePool.length > 0 && guard < 10) {
      const nextGroup = buildCandidateDisplayList(state.candidatePool).map(
        item => item.id
      );
      state = cueGuidedFinderReducer(state, {
        type: 'REJECT_ALL_CANDIDATES',
        tileIds: nextGroup
      });
      guard += 1;
    }

    expect(state.candidatePool).toHaveLength(0);
    expect(state.step).toBe('not_found');
    expect(state.status).toBe('empty_miss');
    expect(state.originalSentence).toBe(originalSentence);
    expect(state.selectedCandidateId).toBeNull();
  });

  test('GF-T05: RETURN_TO_BOARD has zero side effects and preserves originalItems and originalSentence', () => {
    const originalSentence = '我要找杯子';
    const originalItems = [{ id: 't1', label: '我' }, { id: 't2', label: '要' }];
    const snapshot = deepClone(originalItems);
    let state = createCueGuidedFinderState({
      boards: realBoards,
      intl,
      originalSentence,
      originalItems
    });
    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'location',
      value: '厨房'
    });
    state = cueGuidedFinderReducer(state, { type: 'RETURN_TO_BOARD' });
    expect(state.status).toBe('returned');
    expect(state.selectedCandidateId).toBeNull();
    expect(state.focusedCandidateId).toBeNull();
    expect(state.originalSentence).toBe(originalSentence);
    expect(state.originalItems).toEqual(snapshot);
  });

  test('GF-T06: zero auto-selection when only 1 candidate remains and confirm without focus is rejected', () => {
    let state = createCueGuidedFinderState({
      boards: realBoards,
      intl
    });
    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'location',
      value: '客厅'
    });
    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'purpose',
      value: '看电视与通讯'
    });
    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'related',
      value: '电视'
    });

    expect(state.candidatePool).toHaveLength(1);
    expect(state.candidatePool[0].id).toBe('SJgvNRcpQ9KZ');
    expect(state.status).not.toBe('confirmed');
    expect(state.status).toBe('browsing');
    expect(state.selectedCandidateId).toBeNull();

    // Skipping FOCUS_CANDIDATE must be rejected.
    const skippedFocus = cueGuidedFinderReducer(state, {
      type: 'EXPLICIT_CONFIRM_CANDIDATE',
      tileId: 'SJgvNRcpQ9KZ',
      trigger: 'explicit'
    });
    expect(skippedFocus.status).not.toBe('confirmed');
    expect(skippedFocus.selectedCandidateId).toBeNull();
    expect(skippedFocus.error).toBeTruthy();

    // Focus alone still does not confirm.
    const focused = cueGuidedFinderReducer(state, {
      type: 'FOCUS_CANDIDATE',
      tileId: 'SJgvNRcpQ9KZ'
    });
    expect(focused.status).toBe('awaiting_confirm');
    expect(focused.selectedCandidateId).toBeNull();

    // Non-explicit trigger must be rejected even after focus.
    const nonExplicit = cueGuidedFinderReducer(focused, {
      type: 'EXPLICIT_CONFIRM_CANDIDATE',
      tileId: 'SJgvNRcpQ9KZ',
      trigger: 'timeout'
    });
    expect(nonExplicit.status).not.toBe('confirmed');
    expect(nonExplicit.selectedCandidateId).toBeNull();

    // Two-step explicit confirmation succeeds.
    const confirmed = cueGuidedFinderReducer(focused, {
      type: 'EXPLICIT_CONFIRM_CANDIDATE',
      tileId: 'SJgvNRcpQ9KZ',
      trigger: 'explicit'
    });
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.selectedCandidateId).toBe('SJgvNRcpQ9KZ');
  });

  test('GF-T07: missing-label / untagged cards do not crash, misclassify, or pollute option counts', () => {
    const fixtureBoards = [
      {
        id: 'b-test',
        name: '测试板',
        tiles: [
          {
            id: 'tagged-cup',
            label: '杯子',
            image: '/symbols/mulberry/mug_2.svg'
          },
          {
            id: 'untagged-mystery',
            label: '神秘物',
            image: '/symbols/mulberry/water.svg'
          },
          {
            id: 'excluded-item',
            label: '误标物',
            image: '/symbols/mulberry/soap.svg',
            communicationRelatedTerms: '电视',
            communicationExcludeTokens: '客厅,电视'
          }
        ]
      }
    ];
    const fixtureIndex = {
      schemaVersion: 1,
      items: [
        {
          tileId: 'tagged-cup',
          locations: ['厨房'],
          purposes: ['喝水'],
          related: ['水']
        },
        {
          tileId: 'excluded-item',
          locations: ['客厅'],
          purposes: ['测试'],
          related: ['电视']
        }
      ]
    };

    const catalog = buildCueGuidedCatalog(fixtureBoards, intl, fixtureIndex);
    const untagged = catalog.find(item => item.id === 'untagged-mystery');
    expect(untagged).toBeDefined();
    expect(untagged.hasCues).toBe(false);
    expect(untagged.locations).toEqual([]);

    const excluded = catalog.find(item => item.id === 'excluded-item');
    expect(excluded.locations).toEqual([]);
    expect(excluded.related).toEqual([]);

    const options = getCueOptionsForStep(catalog, 'location');
    expect(options).toEqual([{ value: '厨房', count: 1 }]);

    const filtered = filterCandidatesByCues(catalog, { location: '厨房' });
    expect(filtered.map(item => item.id)).toEqual(['tagged-cup']);
  });

  test('GF-T08: out-of-library target (missing remote, only TV present) enters empty_miss without spoofing TV', () => {
    const fixtureBoards = [
      {
        id: 'b-living',
        name: '客厅板',
        tiles: [
          {
            id: 'only-tv',
            label: '电视',
            image: '/symbols/mulberry/flatscreen_tv.svg'
          }
        ]
      }
    ];
    const fixtureIndex = {
      schemaVersion: 1,
      items: [
        {
          tileId: 'only-tv',
          locations: ['客厅'],
          purposes: ['看电视'],
          related: ['电视', '沙发']
        }
      ]
    };

    let state = createCueGuidedFinderState({
      boards: fixtureBoards,
      intl,
      pilotIndex: fixtureIndex,
      originalSentence: '拿一下遥控器'
    });
    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'location',
      value: '客厅'
    });
    state = cueGuidedFinderReducer(state, {
      type: 'SKIP_STEP',
      dimension: 'purpose'
    });
    state = cueGuidedFinderReducer(state, {
      type: 'SELECT_CUE',
      dimension: 'related',
      value: '电视'
    });
    expect(state.candidatePool.map(item => item.id)).toEqual(['only-tv']);
    expect(state.status).toBe('browsing');

    state = cueGuidedFinderReducer(state, {
      type: 'REJECT_ALL_CANDIDATES',
      tileIds: ['only-tv']
    });
    expect(state.step).toBe('not_found');
    expect(state.status).toBe('empty_miss');
    expect(state.selectedCandidateId).toBeNull();
    expect(state.originalSentence).toBe('拿一下遥控器');
  });

  test('GF-T09: two similar distractors (洗手液 vs 肥皂) both stay visible with short difference hints', () => {
    const filtered = filterCandidatesByCues(
      buildCueGuidedCatalog(realBoards, intl, cuePilotIndex),
      {
        location: '卫生间',
        purpose: '洗漱与清洁',
        related: '洗手台'
      }
    );
    const ids = filtered.map(item => item.id);
    expect(ids).toContain('tuyujia-builtin-liquid-soap');
    expect(ids).toContain('SywVBAcTQ5tW');

    const displayed = buildCandidateDisplayList(filtered);
    const soap = displayed.find(item => item.id === 'SywVBAcTQ5tW');
    const liquidSoap = displayed.find(
      item => item.id === 'tuyujia-builtin-liquid-soap'
    );
    expect(soap.isSimilarGroup).toBe(true);
    expect(liquidSoap.isSimilarGroup).toBe(true);
    expect(soap.differenceHint.length).toBeGreaterThan(0);
    expect(liquidSoap.differenceHint.length).toBeGreaterThan(0);
    expect(soap.differenceHint).not.toBe(liquidSoap.differenceHint);
    expect(Array.from(soap.differenceHint).length).toBeLessThanOrEqual(
      MAX_DIFFERENCE_HINT_LENGTH
    );
    expect(Array.from(liquidSoap.differenceHint).length).toBeLessThanOrEqual(
      MAX_DIFFERENCE_HINT_LENGTH
    );
  });

  test('GF-T10: private device-private cards are filtered out and input boards remain deep-equal unchanged', () => {
    const boardsWithPrivate = deepClone(realBoards);
    boardsWithPrivate.push({
      id: 'private-board',
      name: '私密',
      tiles: [
        {
          id: 'priv-person-1',
          label: '张三',
          image: 'data:image/png;base64,c3ludGhldGlj',
          communicationCategory: 'people',
          pictogramAttribution: createDevicePrivatePictogramAttribution({
            boardId: 'private-board',
            tileId: 'priv-person-1',
            label: '张三'
          })
        },
        {
          id: 'priv-photo-1',
          label: '私拍药盒',
          image: 'data:image/png;base64,c3ludGhldGljMg==',
          pictogramAttribution: {
            provider: DEVICE_PRIVATE_PICTOGRAM_PROVIDER,
            originalId: 'priv-photo-1',
            name: '私拍药盒',
            license: '设备私有',
            sourceUrl: 'device-private://personal-image/private-board/priv-photo-1'
          }
        }
      ]
    });

    const boardSnapshot = deepClone(boardsWithPrivate);
    const pilotWithPrivate = {
      schemaVersion: 1,
      items: [
        ...cuePilotIndex.items,
        {
          tileId: 'priv-person-1',
          locations: ['客厅'],
          purposes: ['看电视与通讯'],
          related: ['电视']
        },
        {
          tileId: 'priv-photo-1',
          locations: ['卧室'],
          purposes: ['吃药与照护'],
          related: ['药盒']
        }
      ]
    };

    const state = createCueGuidedFinderState({
      boards: boardsWithPrivate,
      intl,
      pilotIndex: pilotWithPrivate
    });

    const allIds = state.allCatalog.map(item => item.id);
    expect(allIds).not.toContain('priv-person-1');
    expect(allIds).not.toContain('priv-photo-1');
    expect(boardsWithPrivate).toEqual(boardSnapshot);
  });
});
