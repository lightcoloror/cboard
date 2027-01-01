import API from '../../../api';
import { loadCommunicationPreferences, saveCommunicationPreferences } from '../../../common/communicationSupport/localData';
import { commitPreferences, mergeCboardPreferences } from './nativePreferences';

jest.mock('../../../api', () => ({ updateSettings: jest.fn() }));
jest.mock('../../../common/communicationSupport/localData', () => ({
  loadCommunicationPreferences: jest.fn(),
  saveCommunicationPreferences: jest.fn(value => value)
}));

const native = {
  isLogged: true,
  displaySettings: { fontSize: 'Large', uiSize: 'Standard', darkTheme: true },
  speechSettings: { rate: 0.7, volume: 0.8 },
  onChangeSpeechRate: jest.fn(),
  onChangeDisplaySettings: jest.fn()
};

beforeEach(() => {
  jest.clearAllMocks();
  saveCommunicationPreferences.mockImplementation(value => value);
  loadCommunicationPreferences.mockReturnValue({ highContrast: true, speechRate: 1 });
});

test('native values win on reopen and changing font alone preserves other settings', async () => {
  const previous = mergeCboardPreferences({ highContrast: false }, 0.7, 'Large', 'Standard');
  expect(previous).toMatchObject({ speechRate: 0.7, fontSize: 'large', gridColumns: 4 });
  const apply = jest.fn();
  await commitPreferences(previous, { ...previous, fontSize: 'extra-large' }, native, apply, jest.fn());
  expect(native.onChangeSpeechRate).not.toHaveBeenCalled();
  expect(API.updateSettings).toHaveBeenCalledWith({
    display: { ...native.displaySettings, fontSize: 'ExtraLarge' }
  });
  expect(apply).toHaveBeenCalledWith(expect.objectContaining({
    highContrast: true, speechRate: 0.7, fontSize: 'extra-large'
  }));
});

test('reports failed local persistence and keeps demo updates offline', async () => {
  const notify = jest.fn();
  const apply = jest.fn();
  saveCommunicationPreferences.mockImplementationOnce(() => { throw new Error('quota'); });
  await commitPreferences({}, { speechRate: 1.3 }, native, apply, notify);
  expect(notify).toHaveBeenCalledWith(expect.stringContaining('未保存'), 'local-save-failed');
  expect(apply).not.toHaveBeenCalled();
  await commitPreferences({}, { speechRate: 1.3 }, { ...native, demoMode: true }, apply, notify);
  expect(native.onChangeSpeechRate).toHaveBeenCalledWith(1.3);
  expect(API.updateSettings).not.toHaveBeenCalled();
});
