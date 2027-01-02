import React, { useState } from 'react';
import PatientVisualIcon from './PatientVisualIcons';
import pictureGroups from '../../../common/communicationSupport/patientSemanticPictures.json';
import { semanticPictogram } from '../../../common/communicationSupport/semanticPictograms.cjs';
import useAccountMediaSource from '../useAccountMediaSource';
import { StaticFirstImage } from '../animatedTileMedia';

// Exact labels only. These display aids never become stored matches.
const pictures = new Map(pictureGroups.flatMap(([visual, labels]) =>
  labels.split(' ').map(label => [label, visual])
));

export const patientPictogramFor = label =>
  pictures.get(String(label || '').trim().normalize('NFKC').replace(/[。！!]+$/u, ''));

export default function PatientPictogram(props) {
  const { image, label, kind } = props;
  return <PictogramSource key={JSON.stringify([image, label, kind])} {...props} />;
}

function PictogramSource({ image, label, kind, size = 44, className = '', render }) {
  const [failed, setFailed] = useState([]);
  const fallback = kind || patientPictogramFor(label);
  const imageSource = useAccountMediaSource(image);
  const fallbackSource = fallback?.startsWith('/') ? fallback : semanticPictogram(fallback);
  const src = [imageSource, fallbackSource, semanticPictogram('explain')]
    .find(url => url && !failed.includes(url));
  const icon = fallback && !fallbackSource ? fallback : 'textCard';
  const visual = src ? (
    <StaticFirstImage key={src} data-patient-icon={src === imageSource ? undefined :
      src === fallbackSource ? fallback : 'explain'} className={className} src={src} alt="" width={size} height={size}
      style={{ objectFit: 'contain' }} draggable={false}
      onError={() => setFailed(current => [...current, src])} />
  ) : <PatientVisualIcon kind={icon} size={size} className={className} />;
  return render ? render(visual, !src || (src !== imageSource && src !== fallbackSource)) : visual;
}
