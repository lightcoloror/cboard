import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import qrCode from 'qrcode-generator';
import { pdfExportAdapter } from './nativePrint';
import PatientVisualIcon from '../../Board/CommunicationSupport/PatientVisualIcons';
import {
  FIXED_EMERGENCY_COMMUNICATION_PHRASES,
  EMERGENCY_CUSTOM_SLOT_PRESETS
} from '../../../common/communicationSupport/emergencyCommunication';

const publicBoardUrl = 'https://app.tuyujia.com.cn/board/root';
const svgImage = svg => 'data:image/svg+xml,' + encodeURIComponent(svg);

function printPictogram(kind) {
  const svg = renderToStaticMarkup(<PatientVisualIcon kind={kind} size={96} />);
  return svgImage(svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '));
}

export function printEmergencySheet(intl) {
  const tiles = [...FIXED_EMERGENCY_COMMUNICATION_PHRASES,
    { id: 'custom', ...EMERGENCY_CUSTOM_SLOT_PRESETS.home }]
    .map(phrase => ({
      id: phrase.id,
      label: phrase.text,
      image: phrase.image || printPictogram(phrase.id)
    }));
  const qr = qrCode(0, 'M');
  qr.addData(publicBoardUrl);
  qr.make();
  return pdfExportAdapter([{ name: '图语家 · 应急沟通', tiles }], 18, intl, false, {
    emergencySheet: true,
    qrImage: svgImage(qr.createSvgTag(5, 20))
  });
}
