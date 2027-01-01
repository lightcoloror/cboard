import React from 'react';
import fs from 'fs';
import path from 'path';
import { mount, shallow } from 'enzyme';
import { act } from 'react-dom/test-utils';
import BoardTour from './BoardTour';
import PhotoStep from './PhotoStep';
import Board from '../Board.component';
import BoardMenuDrawer from '../BoardMenuDrawer';
import Grid from '../../Grid';
import { readGuide, recordGuide } from './guideState';
import { saveGuidePhoto, withGuidePhotos, photoScope } from './photoCard';
import { patientPicture } from './patientPictures';
import {
  loadPersonalImageRuntime, savePersonalImagePreference
} from '../../../common/communicationSupport/localData';
import { DEFAULT_PERSONAL_IMAGE_PREFERENCE_LIMIT } from '../../../common/communicationSupport/personalImagePreferences';
import { invalidateImageOperations } from '../../../common/communicationSupport/imageOperationEpoch';
import { playStaticMandarin, planStaticMandarin } from '../../../providers/SpeechProvider/staticMandarinSpeech';
import prompts from './prompts.json';

jest.mock('../../../providers/SpeechProvider/staticMandarinSpeech', () => ({
  ...jest.requireActual('../../../providers/SpeechProvider/staticMandarinSpeech'),
  unlockStaticMandarin: jest.fn(() => ({})),
  playStaticMandarin: jest.fn()
}));
jest.mock('../CommunicationSupport', () => 'CommunicationSupportFeature');
jest.mock('../Output', () => 'OutputContainer');
jest.mock('react-intl', () => ({
  ...jest.requireActual('react-intl'),
  defineMessages: messages => messages
}));

const tile = { id: 'a', label: '是', image: '/symbols/mulberry/correct.svg' };
const board = { id: 'root', name: '家', tiles: [tile] };
const intl = { messages: {}, formatMessage: item => item.id };
let wrapper;
let props;
let ref;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  playStaticMandarin.mockResolvedValue({ ok: true });
  localStorage.clear();
  sessionStorage.clear();
  ref = React.createRef();
  props = {
    ref, volume: 1, stage: 'first', example: '是', boardId: 'root',
    onStage: jest.fn(), onSpoken: jest.fn(), onSimple: jest.fn(),
    onClose: jest.fn(), onSaved: jest.fn()
  };
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  jest.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
});

test('guest goes directly to real cards without persistent intro card and can open guide on demand', () => {
  const disableTour = jest.fn();
  wrapper = shallow(<Board intl={intl} board={board} isRootBoardTourEnabled isLocked
    disableTour={disableTour} />);
  expect(wrapper.state('coreMode')).toBe('express');
  expect(wrapper.find(BoardTour)).toHaveLength(0);
  expect(wrapper.find('#btnBoardGuide')).toHaveLength(0);
  expect(wrapper.find('.Board__alarmBtn')).toHaveLength(1);
  expect(wrapper.find('.Tile--guide')).toHaveLength(0);
  expect(wrapper.find('[role="dialog"]')).toHaveLength(0);
  expect(disableTour).not.toHaveBeenCalled();

  wrapper.find(BoardMenuDrawer).prop('onOpenGuide')();
  expect(wrapper.find(BoardTour).prop('stage')).toBe('family');
  expect(wrapper.find('.Tile--guide')).toHaveLength(1);
  expect(wrapper.instance().canCollapseZoneA()).toBe(false);
  wrapper.find(BoardTour).prop('onClose')();
  expect(readGuide().patient).toBe('dismissed');
  expect(disableTour).toHaveBeenCalledTimes(1);
  expect(wrapper.find(BoardTour)).toHaveLength(0);

  wrapper.find(BoardMenuDrawer).prop('onOpenGuide')();
  expect(wrapper.find(BoardTour).prop('stage')).toBe('family');
  wrapper.find(BoardTour).prop('onSpoken')('family');
  expect(readGuide()).toEqual({ patient: 'spoken', family: 'photo' });
  expect(wrapper.find(BoardTour).prop('stage')).toBe('photo');
  wrapper.find(BoardTour).prop('onSaved')();
  expect(wrapper.find(BoardTour).prop('stage')).toBe('photo');
  wrapper.find(BoardTour).prop('onStage')('simple');
  expect(wrapper.find(BoardTour).prop('stage')).toBe('simple');
  wrapper.find(BoardTour).prop('onSimple')();
  expect(wrapper.find('.SimpleExpressionHost')).toHaveLength(1);
  expect(localStorage.getItem('tuyujia-last-tab')).toBe('simple');
  expect(readGuide().family).toBe('done');
});

test.each(['simple', 'receive'])('does not override stored %s or expose hidden narration', mode => {
  localStorage.setItem('tuyujia-last-tab', mode);
  wrapper = shallow(<Board intl={intl} board={board} isRootBoardTourEnabled isLocked />);
  expect(wrapper.find(BoardTour)).toHaveLength(0);
  expect(playStaticMandarin).not.toHaveBeenCalled();
});

test('can skip individual stages or exit the whole guide using large labelled controls', () => {
  wrapper = mount(<BoardTour {...props} />);
  const nextStage = { first: 'demo', family: 'demo', demo: 'practice', practice: 'photo', photo: 'simple' };
  for (const stage of ['first','family','photo','simple','demo','practice']) {
    wrapper.setProps({ stage, allowPhoto: true });
    expect(wrapper.text()).not.toMatch(/下一步|×/);
    expect(wrapper.getDOMNode().querySelectorAll('[role="dialog"],svg text')).toHaveLength(0);
    const controls = wrapper.find('.BoardTour__controls button');
    const skip = controls.filterWhere(button => button.text().includes('跳过这一步'));
    if (nextStage[stage]) {
      expect(skip).toHaveLength(1);
      skip.simulate('click');
      expect(props.onStage).toHaveBeenLastCalledWith(nextStage[stage]);
      expect(props.onSpoken).not.toHaveBeenCalled();
      expect(props.onSaved).not.toHaveBeenCalled();
    } else expect(skip).toHaveLength(0);
    expect(wrapper.find('.BoardTour__controls').text()).toContain('先不用了');
    expect(wrapper.find('.BoardTour__primary').length).toBeLessThanOrEqual(1);
    wrapper.find('button').forEach(button => {
      expect(button.getDOMNode().querySelectorAll('svg,img').length).toBeGreaterThan(0);
      expect(button.text().trim()).not.toBe('');
    });
    controls.filterWhere(button => button.text().includes('先不用了')).simulate('click');
  }
  expect(props.onClose).toHaveBeenCalledTimes(6);
});

test('demo speaks once, then waits for a real tap, never advancing family or persisting a choice', async () => {
  wrapper = mount(<BoardTour {...props} stage="demo" />);
  expect(playStaticMandarin.mock.calls[0][0]).toEqual(planStaticMandarin(prompts.demo));
  await act(async () => { jest.advanceTimersByTime(3200); await Promise.resolve(); });
  expect(playStaticMandarin).toHaveBeenCalledTimes(1);
  await act(async () => { jest.advanceTimersByTime(200); await Promise.resolve(); });
  expect(playStaticMandarin).toHaveBeenCalledTimes(2);
  expect(playStaticMandarin.mock.calls[1][0]).toEqual(planStaticMandarin('是'));
  expect(props.onStage.mock.calls).toEqual([['practice']]);
  wrapper.setProps({ stage: 'practice' });
  await act(async () => { jest.advanceTimersByTime(30000); await Promise.resolve(); });
  expect(props.onSpoken).not.toHaveBeenCalled();
  expect(readGuide().patient).toBeFalsy();
  act(() => { ref.current.beginTap()(); });
  expect(props.onSpoken).toHaveBeenCalledWith('practice');
});

test('dismiss or emergency during a demonstration invalidates its scheduled word', async () => {
  wrapper = mount(<BoardTour {...props} stage="demo" />);
  act(() => ref.current.interrupt());
  await act(async () => { jest.advanceTimersByTime(5000); await Promise.resolve(); });
  expect(playStaticMandarin).toHaveBeenCalledTimes(1);
  expect(props.onStage).not.toHaveBeenCalled();
  expect(props.onSpoken).not.toHaveBeenCalled();
});

test('autoplay denial, replay, cancellation, late callbacks and duplicate completions are not real taps', async () => {
  playStaticMandarin.mockResolvedValueOnce({ ok: false, reason: 'autoplay_blocked' });
  await act(async () => { wrapper = mount(<BoardTour {...props} />); await Promise.resolve(); });
  wrapper.update();
  expect(wrapper.find('[role="status"]').text()).toContain('再听一遍');
  await act(async () => { wrapper.find('button').first().simulate('click'); await Promise.resolve(); });
  expect(playStaticMandarin).toHaveBeenCalledTimes(2);
  act(() => {
    ref.current.beginTap()({ error: true });
    ref.current.beginTap()({ reason: 'stopped' });
    const stale = ref.current.beginTap();
    ref.current.interrupt();
    stale();
  });
  expect(props.onSpoken).not.toHaveBeenCalled();
  act(() => {
    const done = ref.current.beginTap();
    done();
    done();
  });
  expect(props.onSpoken.mock.calls).toEqual([['first']]);
});

test('muted volume and edit lock cannot constitute spoken or saved success', () => {
  wrapper = mount(<BoardTour {...props} volume={0} />);
  act(() => { ref.current.beginTap()(); });
  expect(props.onSpoken).not.toHaveBeenCalled();
  expect(playStaticMandarin).not.toHaveBeenCalled();
  wrapper.setProps({ stage: 'photo', allowPhoto: false });
  expect(wrapper.find('input[type="file"]')).toHaveLength(0);
  expect(wrapper.find('[role="alert"]')).toHaveLength(1);
  expect(props.onSaved).not.toHaveBeenCalled();
});

test('all guidance can play locally, without remote speech or data-dependent interpolation', () => {
  for (const prompt of Object.values(prompts)) {
    const plan = planStaticMandarin(prompt);
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatch(/^\/audio\/zh-CN\/[a-f0-9]+\.mp3$/);
    expect(fs.statSync(path.join(__dirname, '../../../../public', plan[0])).size).toBeGreaterThan(700);
  }
});

test('a scoped local photo survives a readback, retry is idempotent and changes cannot overwrite it', () => {
  const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEHYAAAAASUVORK5CYII=';
  const entry = { boardId: 'root', tileId: 'device_private_guide_synthetic', image: photo };
  const draft = { scope: photoScope(), entry };
  expect(saveGuidePhoto(draft, 'other', '杯子')).toBe(false);
  expect(saveGuidePhoto(draft, 'root', '  ')).toBe(false);
  expect(saveGuidePhoto(draft, 'root', '杯子')).toBe(true);
  expect(saveGuidePhoto(draft, 'root', '杯子')).toBe(true);
  const { preferences, identity } = loadPersonalImageRuntime();
  expect(preferences).toHaveLength(1);
  const projected = withGuidePhotos(board.tiles, preferences, identity, 'root');
  expect(projected).toHaveLength(2);
  const onLayoutChange = jest.fn();
  wrapper = shallow(<Board intl={intl} board={board} isLocked
    personalImageIdentity={identity} personalImagePreferences={preferences}
    onLayoutChange={onLayoutChange} />);
  expect(wrapper.find(Grid).prop('children')).toHaveLength(2);
  expect(wrapper.find(Grid).prop('onLayoutChange')).toBeUndefined();
  wrapper.setProps({ isLocked: false });
  expect(wrapper.find(Grid).prop('children')).toHaveLength(1);
  expect(wrapper.find(Grid).prop('onLayoutChange')).toBe(onLayoutChange);
  expect(projected[1]).toMatchObject({ label: '杯子', image: photo, scope: 'device-private' });
  expect(withGuidePhotos(board.tiles, preferences, { ...identity, patientId: 'other' }, 'root')).toEqual(board.tiles);
  expect(withGuidePhotos(board.tiles, preferences, identity, 'other')).toEqual(board.tiles);
  savePersonalImagePreference({ ...entry, image: photo + 'AA' });
  expect(saveGuidePhoto(draft, 'root', '杯子')).toBe(false);
  expect(loadPersonalImageRuntime().preferences[0].image).toBe(photo + 'AA');
  invalidateImageOperations();
  expect(saveGuidePhoto(draft, 'root', '杯子')).toBe(false);
  expect(board.tiles).toHaveLength(1);
});

test('persisted progress has no photo, patient text or filenames, resumes at the saved action', () => {
  recordGuide({ patient: 'spoken', family: 'photo' });
  wrapper = shallow(<Board intl={intl} board={board} isLocked />);
  wrapper.find(BoardMenuDrawer).prop('onOpenGuide')();
  expect(wrapper.find(BoardTour).prop('stage')).toBe('photo');
  expect(JSON.parse(localStorage.getItem('tuyujia-board-guide-v1'))).toEqual({
    patient: 'spoken', family: 'photo'
  });
});

test('stock clarification pictures leave custom images intact and the tactile cue respects motion preferences', () => {
  expect(patientPicture({ id: 'pi-home-want', image: 'data:image/png;base64,AA' })).toBe('data:image/png;base64,AA');
  const css = fs.readFileSync(path.join(__dirname, 'BoardTour.css'), 'utf8');
  expect(css).toMatch(/min-height: 60px/);
  expect(css).toMatch(/min-width: 56px/);
  expect(css).toMatch(/font-size: max\(22px/);
  expect(css).toMatch(/border: 4px solid #00382d/);
  expect(css).toMatch(/guide-breathe 3\.6s/);
  expect(css).toMatch(/prefers-reduced-motion: reduce/);
  expect(css).not.toMatch(/position:\s*fixed|rgba\(0,\s*0,\s*0/);
  const dir = path.join(__dirname, 'illustrations');
  for (const file of fs.readdirSync(dir)) {
    expect(fs.readFileSync(path.join(dir, file), 'utf8')).not.toMatch(/<text|<foreignObject|<script/);
  }
});

test('replay repeats the latest photo instruction, never an earlier step', async () => {
  wrapper = mount(<BoardTour {...props} stage="photo" allowPhoto />);
  for (const message of [prompts.choose, prompts.photoError]) {
    await act(async () => {
      wrapper.find(PhotoStep).prop('announce')(message);
      await Promise.resolve();
    });
    await act(async () => {
      wrapper.find('button[aria-label="再听一遍"]').simulate('click');
      await Promise.resolve();
    });
    expect(playStaticMandarin.mock.calls.at(-1)[0]).toEqual(planStaticMandarin(message));
  }
  wrapper.setProps({ stage: 'family' });
  expect(playStaticMandarin.mock.calls.at(-1)[0]).toEqual(planStaticMandarin(prompts.family));
});

test('a slow explanation finishes before the spoken example starts', async () => {
  let release;
  playStaticMandarin.mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
  wrapper = mount(<BoardTour {...props} stage="demo" />);
  act(() => { jest.advanceTimersByTime(4200); });
  expect(playStaticMandarin).toHaveBeenCalledTimes(1);
  await act(async () => { release({ ok: true }); await Promise.resolve(); });
  expect(playStaticMandarin).toHaveBeenCalledTimes(2);
  expect(props.onStage).toHaveBeenCalledWith('practice');
  expect(props.onSpoken).not.toHaveBeenCalled();
});

test('a quiet board keeps its setting and offers an explicit, audible practice card only inside help', async () => {
  wrapper = shallow(<Board intl={intl} board={board} isLocked isRootBoardTourEnabled
    navigationSettings={{ quietBuilderMode: true }} />);
  expect(wrapper.find(BoardTour)).toHaveLength(0);
  wrapper.find(BoardMenuDrawer).prop('onOpenGuide')();
  expect(wrapper.find(BoardTour).prop('sampleOnly')).toBe(true);
  expect(wrapper.find('.Tile--guide')).toHaveLength(0);
  wrapper.unmount();
  wrapper = mount(<BoardTour {...props} stage="family" sampleOnly example={null} />);
  expect(wrapper.find('button.BoardTour__demo')).toHaveLength(1);
  expect(props.onSpoken).not.toHaveBeenCalled();
  await act(async () => {
    wrapper.find('button.BoardTour__sample').simulate('click');
    await Promise.resolve();
  });
  expect(playStaticMandarin.mock.calls.at(-1)[0]).toEqual(planStaticMandarin('我要喝水'));
  expect(props.onSpoken).toHaveBeenCalledWith('family');
});

test('a full personal library refuses the new photo and retains every prior entry', () => {
  const entry = { boardId: 'root', image: 'data:image/png;base64,TEST', tileId: 'device_private_guide_new' };
  for (let i = 0; i < DEFAULT_PERSONAL_IMAGE_PREFERENCE_LIMIT; i++) {
    savePersonalImagePreference({ ...entry, tileId: 'existing-' + i });
  }
  const before = loadPersonalImageRuntime().preferences;
  expect(before).toHaveLength(DEFAULT_PERSONAL_IMAGE_PREFERENCE_LIMIT);
  expect(() => saveGuidePhoto({ scope: photoScope(), entry }, 'root', '杯子')).toThrow(RangeError);
  expect(loadPersonalImageRuntime().preferences).toEqual(before);
});
test('blocked playback has a visible cue and highlighted replay', () => {
  const Controls = require('./BoardTour').GuideControls;
  wrapper = mount(<Controls blocked replay={jest.fn()} close={jest.fn()} />);
  expect(wrapper.find('[role="status"]').hasClass('BoardTour__blocked')).toBe(true);
  expect(wrapper.find('button').first().hasClass('BoardTour__retry')).toBe(true);
});

test('foreground resumes practice even when narration never settles', () => {
  playStaticMandarin.mockReturnValueOnce(new Promise(() => {}));
  wrapper = mount(<BoardTour {...props} stage="demo" />);
  const hidden = jest.spyOn(document, 'hidden', 'get');
  try {
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    act(() => { jest.advanceTimersByTime(3400); });
    expect(props.onStage).not.toHaveBeenCalled();
    hidden.mockReturnValue(false);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(props.onStage).toHaveBeenCalledWith('practice');
  } finally { hidden.mockRestore(); }
});

test('ignore repeated taps on the same button for 350ms', () => {
  wrapper = mount(<BoardTour {...props} />);
  const close = wrapper.find('.BoardTour__controls button').last();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1000);
  try {
    close.simulate('click');
    clock.mockReturnValue(1349);
    close.simulate('click');
    expect(props.onClose).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(1350);
    close.simulate('click');
    expect(props.onClose).toHaveBeenCalledTimes(2);
  } finally { clock.mockRestore(); }
});

test('photo captions can be filled without typing', async () => {
  const prepare = jest.spyOn(require('./photoCard'), 'prepareGuidePhoto')
    .mockResolvedValue({ entry: { image: 'sample.png' } });
  try {
    wrapper = mount(<BoardTour {...props} stage="photo" allowPhoto />);
    await act(async () => {
      wrapper.find('input[aria-label="常用照片"]').simulate('change', { target: { files: [{}] } });
    });
    wrapper.update();
    for (const word of ['喝水', '疼', '上厕所', '呼叫家人']) {
      const choice = wrapper.find('button').filterWhere(item => item.text() === word);
      expect(choice.find('svg')).toHaveLength(1);
      choice.simulate('click');
      expect(wrapper.find('#guide-caption').prop('value')).toBe(word);
    }
  } finally { prepare.mockRestore(); }
});
