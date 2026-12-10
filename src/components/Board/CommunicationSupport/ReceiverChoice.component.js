import React, { useState } from 'react';
import PropTypes from 'prop-types';
import ClearIcon from '@material-ui/icons/Clear';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';
import {
  PICTURE_CHOICE_OTHER_RESPONSES,
  POINTED_RECIPIENT
} from '../../../common/communicationSupport/receiverChoice';
import PatientActionButton from './PatientActionButton.component';

const pictureSources = option => option.pictures || [option.image];
const pictureKey = (option, index) =>
  option.id + ':' + index + ':' + pictureSources(option)[index];

export default function ReceiverChoice({
  options,
  savedChoiceId,
  readOnly,
  otherResponses = PICTURE_CHOICE_OTHER_RESPONSES,
  onRecord
}) {
  const [selectedId, setSelectedId] = useState(savedChoiceId);
  const [imageStates, setImageStates] = useState({});
  const [failed, setFailed] = useState(false);
  const pictureOptions = options.filter(option => !option.declinesBoth);
  const declineBoth = options.find(option => option.declinesBoth);
  const picturesReady = pictureOptions.every(option =>
    pictureSources(option).every(
      (_, index) => imageStates[pictureKey(option, index)] === 'loaded'
    )
  );
  const selected = readOnly ? savedChoiceId : selectedId;
  const needsPointing = selected === POINTED_RECIPIENT.id;
  const confirmLabel = needsPointing ? '已指认，确认选择' : '确认选择';
  const recorded = [...options, ...otherResponses].find(
    option => option.id === savedChoiceId
  );
  const declinesBothSelected = declineBoth && selected === declineBoth.id;
  const DeclineControl = readOnly ? 'div' : 'button';

  function select(id) {
    setFailed(false);
    setSelectedId(id);
  }

  function updateImage(key, state) {
    setImageStates(current => ({ ...current, [key]: state }));
  }

  // Uncertainty can be reported even when one picture fails to load.
  // Choosing a picture or rejecting both requires seeing both alternatives.
  const canConfirm = Boolean(
    selectedId &&
      selectedId !== savedChoiceId &&
      (picturesReady || selectedId === 'picture-choice-unsure')
  );

  function confirm() {
    if (!canConfirm || !onRecord) return;
    setFailed(!onRecord(selectedId));
  }

  return (
    <section
      className="CommunicationSupportPanel__receiverChoice"
      aria-label="图卡选择"
    >
      <div
        className="CommunicationSupportPanel__receiverChoiceCards"
        role="group"
        aria-label="回答选项"
      >
        {pictureOptions.map(option => {
          const active = selected === option.id;
          const Choice = readOnly ? 'div' : 'button';
          return (
            <Choice
              className="CommunicationSupportPanel__receiverChoiceCard"
              data-selected={active}
              key={option.id}
              {...(readOnly
                ? {}
                : {
                    type: 'button',
                    disabled: !picturesReady,
                    'aria-pressed': active,
                    onClick: () => select(option.id)
                  })}
            >
              <span
                className="CommunicationSupportPanel__receiverChoicePictures"
                data-count={pictureSources(option).length}
              >
                {pictureSources(option).map((src, index) => {
                  const key = pictureKey(option, index);
                  return (
                    <img
                      key={key}
                      src={src}
                      alt=""
                      onLoad={event =>
                        updateImage(
                          key,
                          event.currentTarget.naturalWidth
                            ? 'loaded'
                            : 'unavailable'
                        )
                      }
                      onError={() => updateImage(key, 'unavailable')}
                    />
                  );
                })}
              </span>
              <span>{option.label}</span>
              {active && <span aria-hidden="true">✓</span>}
            </Choice>
          );
        })}
        {declineBoth && (!readOnly || declinesBothSelected) && (
          <DeclineControl
            className="CommunicationSupportPanel__declineBoth"
            data-selected={declinesBothSelected}
            {...(readOnly
              ? {}
              : {
                  type: 'button',
                  disabled: !picturesReady,
                  'aria-label': declineBoth.label,
                  'aria-pressed': declinesBothSelected,
                  onClick: () => select(declineBoth.id)
                })}
          >
            <ClearIcon aria-hidden="true" />
            <span>{declineBoth.shortLabel || '都不要'}</span>
          </DeclineControl>
        )}
      </div>
      {Object.values(imageStates).includes('unavailable') && (
        <p role="status">部分图卡无法显示，请伙伴核对。</p>
      )}
      {options.some(option => option.id === POINTED_RECIPIENT.id) && (
        <p role="status">
          {readOnly
            ? '如需再次使用，请说话者重新指出收水的人。'
            : '请说话者指出水要递给谁。看不清指的是谁，可以选「我不确定」。'}
        </p>
      )}
      {!readOnly && (
        <div className="CommunicationSupportPanel__receiverChoiceActions">
          {otherResponses
            .filter(
              response =>
                !declineBoth || response.id !== 'picture-choice-neither'
            )
            .map(response => (
              <PatientActionButton
                key={response.id}
                action={response.action}
                label={response.label}
                ariaLabel={response.label}
                aria-pressed={selectedId === response.id}
                variant={selectedId === response.id ? 'contained' : 'outlined'}
                color="primary"
                disabled={
                  !picturesReady && response.id !== 'picture-choice-unsure'
                }
                onClick={() => select(response.id)}
              />
            ))}
          <PatientActionButton
            action={PATIENT_ACTION_IDS.confirm}
            label={confirmLabel}
            ariaLabel={confirmLabel}
            color="primary"
            variant="contained"
            disabled={!canConfirm}
            onClick={confirm}
          />
        </div>
      )}
      {failed && <p role="status">选择未保存，可以重试。</p>}
      {recorded && !failed && <p role="status">已记录：{recorded.label}</p>}
    </section>
  );
}

ReceiverChoice.propTypes = {
  options: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      shortLabel: PropTypes.string,
      declinesBoth: PropTypes.bool,
      image: PropTypes.string,
      pictures: PropTypes.arrayOf(PropTypes.string)
    })
  ).isRequired,
  savedChoiceId: PropTypes.string,
  readOnly: PropTypes.bool,
  otherResponses: PropTypes.arrayOf(PropTypes.object),
  onRecord: PropTypes.func
};
