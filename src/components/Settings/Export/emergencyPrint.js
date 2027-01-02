import qrCode from 'qrcode-generator';
import { pdfExportAdapter } from './nativePrint';
import {
  formatEmergencySheetDate,
  getEmergencyCommunicationPhrases,
  loadEmergencyCustomSlot,
  loadEmergencySheetMeta
} from '../../../common/communicationSupport/emergencyCommunication';

const publicBoardUrl = 'https://app.tuyujia.com.cn/board/root';
const svgImage = svg => 'data:image/svg+xml,' + encodeURIComponent(svg);

export function printEmergencySheet(intl) {
  const customSlot = loadEmergencyCustomSlot();
  const meta = loadEmergencySheetMeta();
  const sheetDate = meta.updatedAt || formatEmergencySheetDate();
  const tiles = getEmergencyCommunicationPhrases(customSlot).map(
    (phrase, index) => ({
      id: phrase.id,
      slotNumber: index + 1,
      label: phrase.text,
      image: phrase.image
    })
  );
  const qr = qrCode(0, 'M');
  qr.addData(publicBoardUrl);
  qr.make();
  return pdfExportAdapter([{ name: '图语家 · 应急沟通', tiles }], 18, intl, false, {
    emergencySheet: true,
    sheetVersion: meta.version,
    sheetDate,
    qrImage: svgImage(qr.createSvgTag(5, 20))
  });
}
