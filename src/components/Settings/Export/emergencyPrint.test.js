import { EMERGENCY_COMMUNICATION_PHRASES } from '../../../common/communicationSupport/emergencyCommunication';
import { printEmergencySheet } from './emergencyPrint';
import { pdfExportAdapter } from './nativePrint';

jest.mock('./nativePrint', () => ({ pdfExportAdapter: jest.fn() }));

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
  expect(tiles.map(tile => tile.image)).toEqual(EMERGENCY_COMMUNICATION_PHRASES.map(phrase => phrase.image));
  expect(tiles.every(tile => tile.image?.startsWith('/symbols/'))).toBe(true);
  expect(options.emergencySheet).toBe(true);
  const qr = readSvg(options.qrImage);
  expect(qr.namespaceURI).toBe('http://www.w3.org/2000/svg');
  expect(qr.querySelector('path')).not.toBeNull();
});
