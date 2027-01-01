import qrCode from 'qrcode-generator';
import { pdfExportAdapter } from './nativePrint';
import {
  FIXED_EMERGENCY_COMMUNICATION_PHRASES,
  EMERGENCY_CUSTOM_SLOT_PRESETS
} from '../../../common/communicationSupport/emergencyCommunication';

const publicBoardUrl = 'https://app.tuyujia.com.cn/board/root';
const svgImage = svg => 'data:image/svg+xml,' + encodeURIComponent(svg);

export function printEmergencySheet(intl) {
  const tiles = [...FIXED_EMERGENCY_COMMUNICATION_PHRASES,
    { id: 'custom', ...EMERGENCY_CUSTOM_SLOT_PRESETS.home }]
    .map(phrase => ({
      id: phrase.id,
      label: phrase.text,
      image: phrase.image
    }));
  const qr = qrCode(0, 'M');
  qr.addData(publicBoardUrl);
  qr.make();
  return pdfExportAdapter([{ name: '图语家 · 应急沟通', tiles }], 18, intl, false, {
    emergencySheet: true,
    qrImage: svgImage(qr.createSvgTag(5, 20))
  });
}
