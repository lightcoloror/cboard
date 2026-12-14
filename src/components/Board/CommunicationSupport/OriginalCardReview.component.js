import React from 'react';
import PropTypes from 'prop-types';
import Button from '@material-ui/core/Button';
import Dialog from '@material-ui/core/Dialog';
import AddPhotoAlternateOutlinedIcon from '@material-ui/icons/AddPhotoAlternateOutlined';
import VisibilityIcon from '@material-ui/icons/Visibility';
import HelpOutlineIcon from '@material-ui/icons/HelpOutline';
import CloseIcon from '@material-ui/icons/Close';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import PatientActionButton from './PatientActionButton.component';
import './OriginalCardReview.css';

function Cards({ output }) {
  return (
    <ol className="OriginalCardReview__cards" aria-label="原图顺序">
      {output.map((tile, index) => (
        <li key={index}>
          {tile.image && !tile.textOnly && (
            <LocalSnapshotImage
              src={tile.image}
              allowPackaged
              alt=""
              fallback={<HelpOutlineIcon aria-label="图片暂不可用" />}
            />
          )}
          <span>{tile.label}</span>
        </li>
      ))}
    </ol>
  );
}
Cards.propTypes = { output: PropTypes.array.isRequired };

// Displaying an existing sequence is independent of sentence selection,
// history confirmation and audio. The dialog never receives a candidate.
export default function OriginalCardReview({
  output, stage, offerCheck, rejected, onStage, onAdd, onReject
}) {
  const showing = stage === 'show';
  const checking = stage === 'check';
  const supplement = (
    <Button variant="outlined" startIcon={<AddPhotoAlternateOutlinedIcon />} onClick={onAdd}>
      补图
    </Button>
  );
  const stop = (
    <PatientActionButton
      action={PATIENT_ACTION_IDS.stop}
      label="停下"
      ariaLabel="停下并保留原卡"
      variant="outlined"
      onClick={() => onStage('stop')}
    />
  );
  return (
    <section className="OriginalCardReview" aria-label="原卡表达">
      {!checking && <Cards output={output} />}
      <div className="OriginalCardReview__actions">
        <Button
          color="primary"
          variant="contained"
          startIcon={<VisibilityIcon />}
          onClick={() => onStage('show')}
        >
          {checking ? '跳过，只看原卡' : '给对方看原卡'}
        </Button>
        {!rejected && !checking && (
          <Button
            variant="outlined"
            startIcon={<HelpOutlineIcon />}
            aria-label={offerCheck ? '核对动作或方向，可跳过' : '手动查看说法'}
            onClick={() => onStage('check')}
          >
            {offerCheck ? '核对' : '看说法'}
          </Button>
        )}
        {!rejected && supplement}
        {stop}
      </div>
      {(stage === 'withdraw' || stage === 'stop') && (
        <p role="status">{stage === 'stop' ? '已停下，保留原卡' : '已撤回展示，保留原卡'}</p>
      )}
      {showing && (
        <Dialog
          open
          fullScreen
          onClose={() => onStage('withdraw')}
          aria-label="给对方看原卡"
          PaperProps={{ className: 'OriginalCardReview__display' }}
        >
          <Cards output={output} />
          <div className="OriginalCardReview__actions">
            {supplement}
            {!rejected && (
              <Button variant="outlined" startIcon={<CloseIcon />} onClick={onReject}>
                不对
              </Button>
            )}
            <PatientActionButton
              action={PATIENT_ACTION_IDS.undo}
              label="撤回"
              ariaLabel="撤回展示并返回原卡"
              variant="outlined"
              onClick={() => onStage('withdraw')}
            />
            {stop}
          </div>
        </Dialog>
      )}
    </section>
  );
}

OriginalCardReview.propTypes = {
  output: PropTypes.array.isRequired,
  stage: PropTypes.string.isRequired,
  offerCheck: PropTypes.bool.isRequired,
  rejected: PropTypes.bool.isRequired,
  onStage: PropTypes.func.isRequired,
  onAdd: PropTypes.func.isRequired,
  onReject: PropTypes.func.isRequired
};
