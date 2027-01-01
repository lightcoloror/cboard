import qrCode from 'qrcode-generator';
import { pdfExportAdapter } from './nativePrint';
import {
  FIXED_EMERGENCY_COMMUNICATION_PHRASES,
  EMERGENCY_CUSTOM_SLOT_PRESETS
} from '../../../common/communicationSupport/emergencyCommunication';
import pictograms from '../../../common/communicationSupport/emergencyPictograms.json';

const publicBoardUrl = 'https://app.tuyujia.com.cn/board/root';

export function printEmergencySheet(intl) {
  const tiles = [...FIXED_EMERGENCY_COMMUNICATION_PHRASES,
    { id: 'custom', ...EMERGENCY_CUSTOM_SLOT_PRESETS.home }]
    .map(phrase => ({
      id: phrase.id,
      label: phrase.text,
      image: phrase.image || pictograms[phrase.id] || undefined
    }));
  let qr = null;
  if ((process.env.REACT_APP_EMERGENCY_PUBLIC_URL ||
    (window.location.origin === new URL(publicBoardUrl).origin ? publicBoardUrl : '')) === publicBoardUrl) {
    qr = qrCode(0, 'M');
    qr.addData(publicBoardUrl);
    qr.make();
  }
  return pdfExportAdapter([{ name: '图语家 · 应急沟通', tiles }], 18, intl, false, {
    emergencySheet: true,
    qrImage: qr?.createDataURL(5, 20)
  });
}
