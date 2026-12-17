import React, { useState } from 'react';
import ImageOutlinedIcon from '@material-ui/icons/ImageOutlined';

// Object and symptom pictures support the accompanying sentence; they do not
// claim to encode the whole sentence. All paths are packaged local assets.
const EXAMPLE_IMAGES = {
  '想喝水': '/symbols/arasaac/water.png',
  '要喝牛奶': '/symbols/mulberry/milk.svg',
  '想要苹果': '/symbols/mulberry/apple.svg',
  '头疼': '/symbols/mulberry/headache.svg',
  '开心': '/symbols/arasaac/happy.png',
  '渴': '/symbols/mulberry/thirsty.svg'
};

export function ExamplePictogram({ phrase }) {
  const [failed, setFailed] = useState(false);
  const src = EXAMPLE_IMAGES[phrase];
  if (!src || failed) return <ImageOutlinedIcon className="CommunicationSupportPanel__exampleImage" aria-hidden="true" />;
  return <img className="CommunicationSupportPanel__exampleImage" src={src} alt="" onError={() => setFailed(true)} />;
}
