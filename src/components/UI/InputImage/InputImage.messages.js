import { defineMessages } from 'react-intl';

export default defineMessages({
  opaqueBackground: {
    id: 'cboard.components.InputImage.opaqueBackground',
    defaultMessage: 'The picture has an opaque or white background. Choose a transparent icon or use the original as a photo.'
  },
  transparencyUnverified: {
    id: 'cboard.components.InputImage.transparencyUnverified',
    defaultMessage: 'The picture background could not be checked. For icons, try a transparent PNG or WebP.'
  },
  imageReadError: {
    id: 'cboard.components.InputImage.imageReadError',
    defaultMessage: 'Could not read the picture. Please choose the file again.'
  },
  uploadImage: {
    id: 'cboard.components.InputImage.uploadImage',
    defaultMessage: 'Upload image'
  }
});
