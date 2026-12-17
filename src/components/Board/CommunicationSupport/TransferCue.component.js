import React from 'react';
import PropTypes from 'prop-types';
import { transferTemplate } from '../../../common/communicationSupport/pictureReviewPolicy';

// Keep both people in place. Only the arrow changes, from the speaker's perspective.
export default function TransferCue({ text }) {
  const cue = transferTemplate(text);
  if (!cue) return null;
  return (
    <div className="CommunicationSupportPanel__transfer" role="img" aria-label={cue.label} dir="ltr">
      {cue.negative && <img src="/symbols/arasaac/no.png" alt="" />}
      <img src="/symbols/arasaac/me.png" alt="" />
      <span>
        <img src="/symbols/arasaac/water.png" alt="" />
        <b>{cue.outgoing ? '→' : '←'}</b>
      </span>
      <img src="/symbols/arasaac/you.png" alt="" />
    </div>
  );
}

TransferCue.propTypes = { text: PropTypes.string };
