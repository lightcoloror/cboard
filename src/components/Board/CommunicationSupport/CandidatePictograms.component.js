import React from 'react';
import PropTypes from 'prop-types';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import { buildReceiverLoopState, buildReceiverOutputPreview } from '../../../common/communicationSupport/receiverPipeline';
import {
  hasEquivalentReceiverPicture,
  isReceiverPunctuation
} from '../../../common/communicationSupport/receiverContract';
import { expandActionNegationVisuals } from '../../../common/communicationSupport/clarificationFollowups';

function isWhereLocationTile(item) {
  const image = String(item?.tile?.tile?.image || '');
  return /(?:^|\/)where(?:_1)?\.svg(?:[?#]|$)/u.test(image);
}

export function buildCandidatePictureOptions(sentences, boards) {
  const options = sentences.map(sentence => {
    const { reviewItems } = buildReceiverLoopState(sentence, boards);
    const rawPictures = [];
    let negationCard;
    let hasLocationQuestionPicture = false;
    let hasOtherError = false;
    for (let index = 0; index < reviewItems.length; index += 1) {
      const item = reviewItems[index];
      const tile = item.tile?.tile;
      const image = tile?.image;
      const next = reviewItems[index + 1];
      if (
        item.token === '在' &&
        next &&
        next.token === '哪里' &&
        isWhereLocationTile(next)
      ) {
        continue;
      }
      if (
        image &&
        item.matchType !== 'partial' &&
        hasEquivalentReceiverPicture(item.token, item.tile, {
          reviewItems,
          itemIndex: index
        })
      ) {
        rawPictures.push({
          token: item.token,
          id: tile.id,
          label: item.token,
          vocalization: item.token,
          image
        });
        if (item.token === '哪里' || item.token === '在哪里') {
          if (isWhereLocationTile(item)) hasLocationQuestionPicture = true;
        }
        if (item.token === '不') [negationCard] = buildReceiverOutputPreview([item]);
      } else if (
        !isReceiverPunctuation(item.token) &&
        !/^(请|把|的)$/u.test(item.token)
      ) {
        hasOtherError = true;
      }
    }
    const expanded = expandActionNegationVisuals(rawPictures, boards);
    const pictures = expanded.map(item => ({
      token: item.label || item.token,
      image: item.image
    }));
    const needsAssistance =
      hasOtherError ||
      pictures.length === 0 ||
      (/[?？]/u.test(sentence) && !hasLocationQuestionPicture);
    return { sentence, pictures, negationCard, needsAssistance };
  });
  const signatures = options.map(option => JSON.stringify(option.pictures.map(picture => picture.image)));
  const bySentence = new Map(options.map((option, index) => [option.sentence, {
    ...option,
    needsAssistance: option.needsAssistance || signatures.some((signature, other) => other !== index && signature === signatures[index])
  }]));
  for (const option of bySentence.values()) {
    const transfer = /^(.+?)把(.+?)递给(.+?)。$/u.exec(option.sentence);
    if (option.needsAssistance || !transfer) continue;
    const [, giver, object, recipient] = transfer;
    const reverse = bySentence.get(`${recipient}把${object}递给${giver}。`);
    if (!reverse || reverse.needsAssistance) continue;
    const row = option.pictures.filter(picture => picture.token !== '把');
    if (row.map(picture => picture.token).join('/') !== [giver, object, '递给', recipient].join('/') ||
        row[0].image === row[3].image) continue;
    option.pictures = option.pictures.map(picture =>
      picture === row[3] ? { ...picture, transferRecipient: true } : picture);
  }
  return bySentence;
}

export default function CandidatePictograms({ pictures }) {
  if (!pictures?.length) return null;
  return (
    <span className="CommunicationSupportPanel__candidatePictograms">
      {pictures.map(({ image, token, transferRecipient }, index) => (
        <React.Fragment key={`${token}-${index}`}>
          {transferRecipient && <span className="CommunicationSupportPanel__candidateTransferArrow" aria-hidden="true">→</span>}
          <span className="CommunicationSupportPanel__candidatePictogram">
            <LocalSnapshotImage
              src={image}
              alt={token}
              allowPackaged
              pendingIndicator={<span className="CommunicationSupportPanel__candidatePictogramPending" aria-label="正在检查本机图片" />}
              fallback={<span className="CommunicationSupportPanel__candidatePictogramUnavailable" role="img" aria-label={`${token}图卡不可用，请家属协助`} />}
            />
          </span>
        </React.Fragment>
      ))}
    </span>
  );
}

CandidatePictograms.propTypes = {
  pictures: PropTypes.arrayOf(PropTypes.shape({
    token: PropTypes.string.isRequired,
    image: PropTypes.string.isRequired,
    transferRecipient: PropTypes.bool
  }))
};
