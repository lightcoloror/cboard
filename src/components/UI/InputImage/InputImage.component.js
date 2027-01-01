import React, { Component } from 'react';
import PropTypes from 'prop-types';
import { injectIntl, intlShape } from 'react-intl';
import { isAndroid } from '../../../cordova-util';
import PhotoCameraIcon from '@material-ui/icons/PhotoCamera';
import { readAndCompressImage } from 'browser-image-resizer';
import { compressPhoto } from '../../../common/communicationSupport/photoCompressGuard';
import messages from './InputImage.messages';
import './InputImage.css';
import Button from '@material-ui/core/Button';
import { findTransparencyIssue } from '../../../common/symbolTransparency';

async function inspectTransparency(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const issue = findTransparencyIssue(data, canvas.width, canvas.height);
    if (issue === 'empty') return messages.transparencyUnverified;
    return issue ? messages.opaqueBackground : null;
  } finally {
    URL.revokeObjectURL(url);
  }
}


const configLQ = {
  quality: 7,
  maxWidth: 200,
  maxHeight: 200,
  autoRotate: true,
  debug: false,
  mimeType: 'image/png'
};
const configHQ = {
  quality: 1,
  maxWidth: 800,
  maxHeight: 800,
  autoRotate: true,
  debug: false,
  mimeType: 'image/png'
};
export function isAnimatedGifFile(file, imageName = '') {
  const mediaType = String(file && file.type ? file.type : '').toLowerCase();
  const fileName = String(imageName || (file && file.name) || '').toLowerCase();
  return mediaType === 'image/gif' || fileName.endsWith('.gif');
}

export class InputImage extends Component {
  static propTypes = {
    /**
     * @ignore
     */
    intl: intlShape.isRequired,
    /**
     * Callback fired when input changes
     */
    onChange: PropTypes.func.isRequired,
    /**
     * Set image loading state
     */
    setIsLoadingImage: PropTypes.func.isRequired,
    createChangeGuard: PropTypes.func,
    checkSymbolTransparency: PropTypes.bool
  };

  state = { transparencyNotice: null };

  changeRevision = 0;
  unmounted = false;

  componentWillUnmount() {
    this.unmounted = true;
    this.changeRevision += 1;
  }

  beginChange = () => {
    const revision = ++this.changeRevision;
    const parentGuard = this.props.createChangeGuard ? this.props.createChangeGuard() : () => true;
    return () => !this.unmounted && revision === this.changeRevision && parentGuard();
  };

  async resizeImage(file, imageName = null, guard = this.beginChange()) {
    //if you cancel the image uploaded, the event is dispached and the file is null
    try {
      const { onChange, checkSymbolTransparency } = this.props;
      if (!guard()) return;
      const fileName = imageName || file.name;
      if (checkSymbolTransparency) this.setState({ transparencyNotice: null });
      if (isAnimatedGifFile(file, fileName)) {
        if (checkSymbolTransparency) {
          this.setState({ transparencyNotice: { message: messages.transparencyUnverified, guard } });
        }
        onChange(file, fileName, file);
        return;
      }
      if (!checkSymbolTransparency || /^image\/jpeg$/i.test(file.type)) {
        const photo = await compressPhoto(file, { isCurrent: guard });
        if (guard()) onChange(photo, fileName, photo);
        return;
      }
      const resizedBlob = await readAndCompressImage(file, configLQ);
      if (!guard()) return;
      const blobHQ = await readAndCompressImage(file, configHQ);
      if (!guard()) return;
      if (checkSymbolTransparency) {
        const message = await inspectTransparency(resizedBlob)
          .catch(() => messages.transparencyUnverified);
        if (!guard()) return;
        this.setState({ transparencyNotice: message ? { message, guard } : null });
      }
      onChange(resizedBlob, fileName, blobHQ);
    } catch (err) {
      if (this.props.checkSymbolTransparency && guard()) {
        this.setState({ transparencyNotice: { message: messages.imageReadError, guard } });
      } else {
        console.error(err);
      }
    }
  }

  onClick = async () => {
    const { setIsLoadingImage } = this.props;
    const guard = this.beginChange();
    try {
      const imageURL = await window.cordova.plugins.safMediastore.selectFile();
      if (!guard()) return;
      const imageName = await window.cordova.plugins.safMediastore.getFileName(
        imageURL
      );
      if (!guard()) return;
      setIsLoadingImage(true);
      const file = await new Promise((resolve, reject) => {
        window.resolveLocalFileSystemURL(
          imageURL,
          fileEntry => {
            fileEntry.file(
              file => {
                resolve(file);
              },
              err => {
                console.error(err);
                resolve(null);
              }
            );
          },
          err => {
            console.error(err);
            resolve(null);
          }
        );
      });

      if (file && guard()) {
        await this.resizeImage(file, imageName, guard);
      }
    } catch (err) {
      console.error(err);
    }
    if (guard()) setIsLoadingImage(false);
  };

  handleChange = async event => {
    const { setIsLoadingImage } = this.props;
    const guard = this.beginChange();
    setIsLoadingImage(true);
    const file = event.target.files[0];
    if (file) {
      //if you cancel the image uploaded, the event is dispached and the file is null
      await this.resizeImage(file, null, guard);
    }
    if (guard()) setIsLoadingImage(false);
  };
  render() {
    const { intl } = this.props;
    const { transparencyNotice } = this.state;
    return (
      <div>
        {isAndroid() ? (
          <div className="InputImage__buttonContainer">
            <Button
              variant="outlined"
              onClick={this.onClick}
              startIcon={<PhotoCameraIcon />}
              className="InputImage__button"
            >
              {intl.formatMessage(messages.uploadImage)}
            </Button>
          </div>
        ) : (
          <div className="InputImage">
            <PhotoCameraIcon />
            <label className="InputImage__label">
              {intl.formatMessage(messages.uploadImage)}
              <input
                className="InputImage__input"
                type="file"
                accept="image/*"
                onChange={this.handleChange}
              />
            </label>
          </div>
        )}
        {transparencyNotice?.guard() && (
          <p role="status">{intl.formatMessage(transparencyNotice.message)}</p>
        )}
      </div>
    );
  }
}

export default injectIntl(InputImage);
