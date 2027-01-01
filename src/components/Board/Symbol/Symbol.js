import React, { useState, useRef, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import classNames from 'classnames';
import { isCordova } from '../../../cordova-util';
import OutlinedInput from '@material-ui/core/OutlinedInput';
import messages from '../Board.messages';

import { LABEL_POSITION_BELOW } from '../../Settings/Display/Display.constants';
import './Symbol.css';
import { Typography } from '@material-ui/core';
import { getArasaacDB } from '../../../idb/arasaac/arasaacdb';
import useMediaQuery from '@material-ui/core/useMediaQuery';
import LocalSnapshotImage from '../CommunicationSupport/LocalSnapshotImage.component';
import ExpressImeIcon from '../ExpressImeIcons';
import useAccountMediaSource from '../useAccountMediaSource';

const propTypes = {
  /**
   * Image to display
   */
  image: PropTypes.string,
  mediaType: PropTypes.oneOf(['image', 'gif', 'video']),
  video: PropTypes.string,
  videoAutoPlay: PropTypes.bool,
  videoControls: PropTypes.bool,
  videoLoop: PropTypes.bool,
  localImageFallback: PropTypes.node,
  /**
   * Label to display
   */
  label: PropTypes.oneOfType([PropTypes.string, PropTypes.node]).isRequired,
  labelpos: PropTypes.string,
  type: PropTypes.string,
  onWrite: PropTypes.func,
  intl: PropTypes.object
};

function formatSrc(src) {
  return isCordova() && src?.startsWith('/') ? `.${src}` : src;
}

function Symbol(props) {
  const {
    className,
    label,
    labelpos,
    keyPath,
    type,
    onWrite,
    intl,
    image,
    mediaType,
    video,
    videoAutoPlay,
    videoControls,
    videoLoop,
    localOnly = false,
    localImageFallback,
    idbTimeoutMs = 1500,
    ...other
  } = props;

  const [src, setSrc] = useState(image ? formatSrc(image) : '');
  const [failedSource, setFailedSource] = useState('');
  const objectUrlRef = useRef(null);

  const fetchArasaacImagefromIndexedDB = useCallback(async id => {
    if (!id) return null;

    try {
      const arasaacDB = getArasaacDB();
      return await arasaacDB.getImageById(id);
    } catch (error) {
      console.error('Failed to fetch Arasaac image from Indexed DB:', error);
      return null;
    }
  }, []);

  useEffect(
    () => {
      let cancelled = false;
      let idbTimer = null;
      const immediateSrc = image ? formatSrc(image) : '';
      setSrc(immediateSrc);

      async function getSrc() {
        // A captured private/embedded image wins over a mutable library key.
        // Never block packaged image display on a slow or stalled IndexedDB read.
        if (!keyPath || /^data:image\//.test(image || '')) {
          return;
        }
        const lookup = fetchArasaacImagefromIndexedDB(keyPath);
        lookup.catch(() => {});
        const imageFromIndexedDb =
          Number.isFinite(idbTimeoutMs) && idbTimeoutMs > 0
            ? await Promise.race([
                lookup,
                new Promise(resolve => {
                  idbTimer = setTimeout(() => {
                    idbTimer = null;
                    resolve(null);
                  }, idbTimeoutMs);
                })
              ])
            : await lookup;
        if (idbTimer !== null) {
          clearTimeout(idbTimer);
          idbTimer = null;
        }

        if (cancelled) return;

        if (imageFromIndexedDb) {
          const blob = new Blob([imageFromIndexedDb.data], {
            type: imageFromIndexedDb.type
          });
          const url = URL.createObjectURL(blob);
          setSrc(url);

          if (objectUrlRef.current) {
            URL.revokeObjectURL(objectUrlRef.current);
          }
          objectUrlRef.current = url;
        }
      }
      getSrc();

      return () => {
        cancelled = true;
        if (idbTimer !== null) {
          clearTimeout(idbTimer);
          idbTimer = null;
        }
        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = null;
        }
      };
    },
    [fetchArasaacImagefromIndexedDB, idbTimeoutMs, image, keyPath]
  );

  const symbolClassName = classNames('Symbol', className, {
    'Symbol--compactCjk': typeof label === 'string' && /^[\p{Script=Han}]{5,6}$/u.test(label)
  });
  const visualSrc = useAccountMediaSource(src, !localOnly);
  const videoSrc = useAccountMediaSource(video ? formatSrc(video) : '',
    !localOnly && mediaType === 'video' && (videoAutoPlay || videoControls));
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const isAnimated = mediaType === 'gif' || /^data:image\/gif;/i.test(image || '');
  const stillCanvas = useRef(null);

  useEffect(() => {
    const canvas = stillCanvas.current;
    if (!canvas || !visualSrc) return;
    const frame = new Image();
    frame.onload = () => {
      // A single draw snapshots the current frame without a playback loop.
      const scale = Math.min(1, 800 / Math.max(frame.naturalWidth, frame.naturalHeight));
      canvas.width = Math.max(1, Math.round(frame.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(frame.naturalHeight * scale));
      canvas.getContext('2d')?.drawImage(frame, 0, 0, canvas.width, canvas.height);
    };
    frame.src = visualSrc;
    return () => { frame.onload = null; };
  }, [reduceMotion, isAnimated, visualSrc]);

  const shouldRenderVideo =
    mediaType === 'video' && videoSrc && (videoAutoPlay || videoControls);

  const handleKeyPress = event => {
    if (event.key === 'Enter') {
      event.preventDefault(); //prevent new line in next textArea
      return;
    }
  };

  return (
    <div className={symbolClassName} image={visualSrc} {...other}>
      {props.type === 'live' && (
        <OutlinedInput
          id="outlined-live-input"
          margin="none"
          color="primary"
          variant="filled"
          placeholder={intl.formatMessage(messages.writeAndSay)}
          autoFocus={true}
          multiline
          rows={5}
          value={label}
          onChange={onWrite}
          fullWidth={true}
          onKeyPress={handleKeyPress}
          style={{
            padding: '0.5em 0.8em 0.5em 0.8em',
            height: '100%'
          }}
          className={'liveInput'}
        />
      )}
      {props.type !== 'live' &&
        props.labelpos === 'Above' &&
        props.labelpos !== 'Hidden' && (
          <Typography className="Symbol__label">{label}</Typography>
        )}

      <div className="Symbol__image-container">
        {shouldRenderVideo ? (
          <video
            autoPlay={videoAutoPlay}
            className="Symbol__image Symbol__video"
            controls={videoControls}
            loop={videoLoop}
            muted
            playsInline
            poster={visualSrc}
            src={videoSrc}
          />
        ) : reduceMotion && isAnimated && (!localOnly || /^data:image\//i.test(image || '')) ? (
          <canvas className="Symbol__image" ref={stillCanvas} role="img"
            aria-label={typeof label === 'string' ? label : undefined}
          />
        ) : localOnly ? (
          <LocalSnapshotImage
            className="Symbol__image"
            src={image}
            allowEmbeddedSvg={isAnimated}
            alt={typeof label === 'string' ? label : ''}
            fallback={localImageFallback || (
              <span className="Symbol__fallback" role="status">
                <ExpressImeIcon kind="textCard" size={24} />
                <span>
                  {typeof label === 'string' && label
                    ? `${label} · 本机图片暂不可用，请重新检查或选择图片`
                    : '本机图片暂不可用，请重新检查或选择图片'}
                </span>
              </span>
            )}
          />
        ) : (
          visualSrc && <img className="Symbol__image" src={visualSrc} alt=""
            style={failedSource === visualSrc ? { display: 'none' } : undefined}
            onLoad={() => setFailedSource('')}
            onError={() => setFailedSource(visualSrc)} />
        )}
        {!shouldRenderVideo && !localOnly && (!visualSrc || failedSource === visualSrc) && (
          <span className="Symbol__fallback" role="status">
            <ExpressImeIcon kind="textCard" size={24} />
            <span>
              {typeof label === 'string' && label
                ? `${label} · 图片暂不可用，可在编辑中重新选择或保留文字`
                : '图片暂不可用，可在编辑中重新选择或保留文字'}
            </span>
          </span>
        )}
      </div>

      {props.type !== 'live' &&
        props.labelpos === 'Below' &&
        props.labelpos !== 'Hidden' && (
          <Typography className="Symbol__label">{label}</Typography>
        )}
    </div>
  );
}
Symbol.propTypes = propTypes;
Symbol.defaultProps = {
  labelpos: LABEL_POSITION_BELOW,
  videoAutoPlay: false,
  videoControls: false,
  videoLoop: true
};

export default Symbol;
