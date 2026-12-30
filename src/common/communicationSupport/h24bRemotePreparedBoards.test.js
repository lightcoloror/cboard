import React from 'react';
import { mount } from 'enzyme';
import { act } from 'react-dom/test-utils';
import {
  buildRemotePreparedTileOutputItem,
  createSimulatedHospitalPreparedBoard,
  getVisibleRemotePreparedBoards,
  grantRemotePreparedBoardPermission,
  normalizeRemotePreparedBoardsState,
  rejectRemotePreparedBoard,
  revokeRemotePreparedBoardPermission,
  skipRemotePreparedBoard,
  stageRemotePreparedBoard
} from './remotePreparedBoards';
import { createRemotePreparedBoardsStore } from './remotePreparedBoardsStore';
import CommunicationSupportPanel from '../../components/Board/CommunicationSupport/CommunicationSupportPanel.component';
import CommunicationManagementDialog from '../../components/Board/CommunicationSupport/CommunicationManagementDialog.component';

jest.mock('../../components/Board/CommunicationSupport/ReceiverLoopPanel.component', () => () => (
  <div>mock receiver</div>
));
jest.mock('../../components/Board/CommunicationSupport/ExpressionLoopPanel.component', () => () => (
  <div>mock expression</div>
));

describe('H24b local simulated remote prepared boards permission and instant revocation', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test('enforces least-privilege capabilities, prevents overwriting existing boards, and blocks stale backfill on instant revocation', () => {
    const initial = normalizeRemotePreparedBoardsState(null);
    expect(initial.permission.status).toBe('ungranted');
    expect(getVisibleRemotePreparedBoards(initial)).toEqual([]);

    // Ungranted staging is rejected
    const ungrantedStage = stageRemotePreparedBoard(
      initial,
      createSimulatedHospitalPreparedBoard()
    );
    expect(ungrantedStage.ok).toBe(false);
    expect(ungrantedStage.reason).toBe('PERMISSION_NOT_GRANTED');

    // Grant simulated permission
    const granted = grantRemotePreparedBoardPermission(initial, {
      caregiverLabel: '家属甲（模拟）',
      now: () => 1000
    });
    expect(granted.permission.status).toBe('granted');
    expect(granted.permission.capabilities).toEqual({
      prepareBoards: true,
      readConversationHistory: false,
      viewUsageStats: false,
      overwriteExistingBoards: false,
      overwriteUserPreferences: false,
      outboundPrivatePhotos: false
    });

    // Cannot overwrite an existing board ID
    const collideAttempt = stageRemotePreparedBoard(
      granted,
      { ...createSimulatedHospitalPreparedBoard(), id: 'root' },
      { existingBoardIds: ['root', 'food'] }
    );
    expect(collideAttempt.ok).toBe(false);
    expect(collideAttempt.reason).toBe('CANNOT_OVERWRITE_EXISTING_BOARD');

    // Stage a valid prepared board
    const staged = stageRemotePreparedBoard(
      granted,
      createSimulatedHospitalPreparedBoard(),
      {
        existingBoardIds: ['root', 'food'],
        expectedGrantId: granted.permission.grantId,
        expectedScopeVersion: granted.permission.scopeVersion,
        now: () => 2000
      }
    );
    expect(staged.ok).toBe(true);
    expect(getVisibleRemotePreparedBoards(staged.state)).toHaveLength(1);

    // Patient can pick directly or skip/reject without altering existing boards
    const pickedTile = buildRemotePreparedTileOutputItem(
      staged.board,
      staged.board.tiles[0]
    );
    expect(pickedTile).toMatchObject({
      id: 'remote_hospital_register',
      label: '挂号',
      remotePrepared: true
    });

    const skipped = skipRemotePreparedBoard(staged.state, staged.board.id);
    expect(getVisibleRemotePreparedBoards(skipped)).toEqual([]);

    const rejected = rejectRemotePreparedBoard(staged.state, staged.board.id);
    expect(getVisibleRemotePreparedBoards(rejected)).toEqual([]);

    // Instant revocation immediately clears prepared boards and invalidates old grant/scopeVersion
    const revoked = revokeRemotePreparedBoardPermission(staged.state, {
      now: () => 3000
    });
    expect(revoked.permission.status).toBe('revoked');
    expect(revoked.boards).toEqual([]);
    expect(getVisibleRemotePreparedBoards(revoked)).toEqual([]);

    // Stale backfill attempt after revocation is rejected
    const staleBackfillAfterRevoke = stageRemotePreparedBoard(
      revoked,
      createSimulatedHospitalPreparedBoard(),
      {
        expectedGrantId: granted.permission.grantId,
        expectedScopeVersion: granted.permission.scopeVersion
      }
    );
    expect(staleBackfillAfterRevoke.ok).toBe(false);
    expect(staleBackfillAfterRevoke.reason).toBe('PERMISSION_NOT_GRANTED');
    expect(getVisibleRemotePreparedBoards(staleBackfillAfterRevoke.state)).toEqual([]);

    // Even after re-granting, stale payload from old grant/scopeVersion cannot backfill
    const regranted = grantRemotePreparedBoardPermission(revoked, {
      now: () => 4000
    });
    const staleRegrantBackfill = stageRemotePreparedBoard(
      regranted,
      createSimulatedHospitalPreparedBoard(),
      {
        expectedGrantId: granted.permission.grantId,
        expectedScopeVersion: granted.permission.scopeVersion
      }
    );
    expect(staleRegrantBackfill.ok).toBe(false);
    expect(staleRegrantBackfill.reason).toBe('STALE_SCOPE_VERSION');
    expect(getVisibleRemotePreparedBoards(regranted)).toEqual([]);
  });

  test('store persists simulated permission and revocation locally with zero network calls', () => {
    const store = createRemotePreparedBoardsStore(window.localStorage);
    const granted = store.grant({ now: () => 100 });
    const staged = store.stageBoard(createSimulatedHospitalPreparedBoard(), {
      existingBoardIds: ['root'],
      expectedGrantId: granted.permission.grantId,
      expectedScopeVersion: granted.permission.scopeVersion
    });
    expect(staged.ok).toBe(true);
    expect(getVisibleRemotePreparedBoards(store.load())).toHaveLength(1);

    const revoked = store.revoke({ now: () => 200 });
    expect(revoked.permission.status).toBe('revoked');
    expect(getVisibleRemotePreparedBoards(store.load())).toEqual([]);
  });

  test('CommunicationSupportPanel displays authorized prepared board for one-tap use and hides it immediately upon revocation', () => {
    const onApplyOutput = jest.fn();
    const boards = [
      {
        id: 'home',
        name: '首页',
        tiles: [{ id: 'water', label: '水', image: '/symbols/mulberry/water.svg' }]
      }
    ];
    const wrapper = mount(
      <CommunicationSupportPanel
        boards={boards}
        output={[]}
        activeBoardId="home"
        initiallyExpanded
        initialMode="express"
        onApplyOutput={onApplyOutput}
        onJumpBoard={jest.fn()}
        onSpeak={jest.fn()}
        onCancelSpeech={jest.fn()}
        pictogramOrdering={{}}
        onPictogramUsed={jest.fn()}
        onChangeSpeechRate={jest.fn()}
        onChangeDisplaySettings={jest.fn()}
      />
    );

    // Initially no remote prepared board visible
    expect(wrapper.find('[aria-label="家属远程备好图组"]')).toHaveLength(0);

    // Grant simulated remote prepared board in management dialog
    const mgmt = wrapper.find(CommunicationManagementDialog);
    act(() => {
      mgmt.prop('onGrantRemotePreparedBoard')();
    });
    wrapper.update();

    const preparedSection = wrapper.find('[aria-label="家属远程备好图组"]');
    expect(preparedSection).toHaveLength(1);
    expect(preparedSection.text()).toContain('就医备图板（远程模拟）');

    // Patient taps prepared tile directly without opening any editor
    act(() => {
      preparedSection
        .find('button[aria-label="选择备图：挂号"]')
        .simulate('click');
    });
    expect(onApplyOutput).toHaveBeenCalledWith([
      expect.objectContaining({
        id: 'remote_hospital_register',
        label: '挂号',
        remotePrepared: true
      })
    ]);

    // Revoke immediately -> prepared board disappears at once
    act(() => {
      wrapper.find(CommunicationManagementDialog).prop('onRevokeRemotePreparedBoard')();
    });
    wrapper.update();
    expect(wrapper.find('[aria-label="家属远程备好图组"]')).toHaveLength(0);
    wrapper.unmount();
  });
});
