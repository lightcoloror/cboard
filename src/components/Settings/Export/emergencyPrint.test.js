import {
  EMERGENCY_COMMUNICATION_PHRASES,
  EMERGENCY_CUSTOM_SLOT_STORAGE_KEY,
  EMERGENCY_SHEET_META_STORAGE_KEY,
  getEmergencyCommunicationPhrases,
  loadEmergencyCustomSlot,
  loadEmergencySheetMeta,
  saveEmergencyCustomSlot
} from '../../../common/communicationSupport/emergencyCommunication';
import { printEmergencySheet } from './emergencyPrint';
import { pdfExportAdapter } from './nativePrint';

jest.mock('./nativePrint', () => ({ pdfExportAdapter: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  window.localStorage.removeItem(EMERGENCY_CUSTOM_SLOT_STORAGE_KEY);
  window.localStorage.removeItem(EMERGENCY_SHEET_META_STORAGE_KEY);
});

afterEach(() => {
  window.localStorage.removeItem(EMERGENCY_CUSTOM_SLOT_STORAGE_KEY);
  window.localStorage.removeItem(EMERGENCY_SHEET_META_STORAGE_KEY);
});

function readSvg(url) {
  expect(url).toMatch(/^data:image\/svg\+xml,/);
  return new DOMParser().parseFromString(
    decodeURIComponent(url.slice(url.indexOf(',') + 1)),
    'image/svg+xml'
  ).documentElement;
}

test('prints all nine pictograms and a vector QR on the emergency sheet', () => {
  printEmergencySheet({});
  const [[[{ tiles }], , , , options]] = pdfExportAdapter.mock.calls;

  expect(tiles.map(tile => tile.id)).toEqual([
    'breath', 'help', 'pain', 'doctor', 'stop', 'callFamily',
    'uncomfortable', 'scared', 'custom'
  ]);
  expect(tiles.map(tile => tile.slotNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(tiles.map(tile => tile.image)).toEqual(EMERGENCY_COMMUNICATION_PHRASES.map(phrase => phrase.image));
  expect(tiles.every(tile => tile.image?.startsWith('/symbols/'))).toBe(true);
  expect(options.emergencySheet).toBe(true);
  expect(options.sheetVersion).toBe(1);
  expect(options.sheetDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const qr = readSvg(options.qrImage);
  expect(qr.namespaceURI).toBe('http://www.w3.org/2000/svg');
  expect(qr.querySelector('path')).not.toBeNull();
});

test('N01 keeps A4 emergency print synchronized with hospital preset and custom 9th slot with incrementing version', () => {
  saveEmergencyCustomSlot({ mode: 'hospital', customText: '' });
  printEmergencySheet({});
  const hospitalCall = pdfExportAdapter.mock.calls[0];
  const hospitalTiles = hospitalCall[0][0].tiles;
  const hospitalOpts = hospitalCall[4];
  const screenHospital = getEmergencyCommunicationPhrases(loadEmergencyCustomSlot());

  expect(hospitalTiles.map(t => t.label)).toEqual(screenHospital.map(p => p.text));
  expect(hospitalTiles.map(t => t.image)).toEqual(screenHospital.map(p => p.image));
  expect(hospitalTiles[8].label).toBe('请叫护士，帮我吸痰');
  expect(hospitalOpts.sheetVersion).toBe(loadEmergencySheetMeta().version);
  expect(hospitalOpts.sheetVersion).toBe(2);

  saveEmergencyCustomSlot({ mode: 'custom', customText: '我有低血糖，请给我糖' });
  printEmergencySheet({});
  const customCall = pdfExportAdapter.mock.calls[1];
  const customTiles = customCall[0][0].tiles;
  const customOpts = customCall[4];
  const screenCustom = getEmergencyCommunicationPhrases(loadEmergencyCustomSlot());

  expect(customTiles.map(t => t.label)).toEqual(screenCustom.map(p => p.text));
  expect(customTiles[8].label).toBe('我有低血糖，请给我糖');
  expect(customTiles[8].slotNumber).toBe(9);
  expect(customOpts.sheetVersion).toBe(3);
  expect(customOpts.sheetDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});
