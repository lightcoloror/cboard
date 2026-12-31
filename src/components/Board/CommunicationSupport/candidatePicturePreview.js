import { segmentChineseCommunicationText } from '../../../common/communicationSupport/segmentation';
import { patientPictogramFor } from './PatientPictogram';

const connective = /^(?:请|了|的|地|得|着|吧|啊)$/u;
const punctuation = /^[\s\p{P}]+$/u;
const presentationPrefix = /^(?:我想说|我想表达的是|请听我说|请注意)[，,]\s*/u;

export function candidatePicturePreview(candidate, selected) {
  if (candidate.pictureChoice) {
    // Reviewed minimal pairs already carry the intended action or object.
    return candidate.pictureChoice.map(tile =>
      selected.find(card => tile.id && card.id === tile.id && card.label === tile.label) || tile
    );
  }

  const text = String(candidate.text || '').replace(presentationPrefix, '');
  const originals = new Map();
  for (const tile of selected) {
    const label = tile.label?.trim();
    if (!label || !tile.image || tile.textOnly) continue;
    if (!originals.has(label)) originals.set(label, tile);
    else if (originals.get(label)?.id !== tile.id || originals.get(label)?.image !== tile.image) {
      // A repeated name may refer to different people.
      originals.set(label, null);
    }
  }

  const { segments } = segmentChineseCommunicationText(text);
  const cards = [];
  for (let start = 0; start < segments.length;) {
    let end = start + 1;
    let label = segments[start];
    if (punctuation.test(label) && !patientPictogramFor(label)) {
      start = end;
      continue;
    }
    let whole = '';
    for (let index = start; index < Math.min(segments.length, start + 12); index += 1) {
      if (index > start && punctuation.test(segments[index])) break;
      whole += segments[index];
      if (originals.has(whole) || patientPictogramFor(whole)) {
        label = whole;
        end = index + 1;
      }
    }
    start = end;
    if (connective.test(label)) continue;
    const original = originals.get(label);
    const kind = originals.has(label) && !original ? 'explain' : patientPictogramFor(label);
    if (kind === 'question' && cards.some(card => patientPictogramFor(card.label) === 'question')) continue;
    const last = cards[cards.length - 1];
    if (!original && !kind && last?.needsPartner) {
      last.label += label;
    } else {
      cards.push(original || { label, kind: kind || 'explain', needsPartner: !kind || kind === 'explain' });
    }
  }
  return cards.length ? cards : [{ label: text, kind: 'explain', needsPartner: true }];
}
