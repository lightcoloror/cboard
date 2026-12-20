import React, { useState } from 'react';
import PropTypes from 'prop-types';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import PatientActionButton from './PatientActionButton.component';
import { PATIENT_ACTION_IDS } from '../../../common/communicationSupport/patientActionLanguage';

export default function ReceiverChoice({ groups, saved, readOnly, onSave }) {
  const [pending, setPending] = useState({});
  const [saveFailed, setSaveFailed] = useState(false);
  const answers = saved?.answers || {};
  const hasPending = Object.keys(pending).length > 0;

  function save(value) {
    const ok = onSave(value);
    setSaveFailed(!ok);
    if (ok || value.rejected) setPending({});
  }

  if (!groups.length) return null;
  return (
    <section className="CommunicationSupportPanel__pictureAnswers" aria-label="看图作答">
      {saved?.rejected ? (
        <>
          <p role="status">已停止这组作答</p>
          {!readOnly && <PatientActionButton action={PATIENT_ACTION_IDS.undo}
            label="撤销拒绝" ariaLabel="撤销拒绝" onClick={() => save({ answers: {} })} />}
        </>
      ) : (
        <>
          {!readOnly && <p>请本人指选并确认。伙伴可按本人明确的指认协助操作。</p>}
          {groups.map(group => {
            const value = Object.prototype.hasOwnProperty.call(pending, group.id)
              ? pending[group.id] : answers[group.id];
            return (
              <div key={group.id} role="group" aria-label={group.label}>
                <div className="CommunicationSupportPanel__answerOptions">
                  {group.options.map(option => (
                    <button type="button" key={option.id}
                      aria-pressed={value === option.id} disabled={readOnly}
                      className="CommunicationSupportPanel__answerOption"
                      onClick={() => setPending(current => ({ ...current, [group.id]: option.id }))}>
                      <span className={'CommunicationSupportPanel__answerPictures' + (option.crossed ? ' CommunicationSupportPanel__answerPictures--crossed' : '')}>
                        {option.pictures.map(image => <LocalSnapshotImage key={image} src={image} allowPackaged />)}
                      </span>
                      <span>{option.label}</span>
                    </button>
                  ))}
                </div>
                <p role="status">{value ? (Object.prototype.hasOwnProperty.call(pending, group.id) ? '待确认' : '已确认') : '未作答'}</p>
                {!readOnly && value && <PatientActionButton action={PATIENT_ACTION_IDS.clear}
                  label="取消这项回答" ariaLabel="取消这项回答"
                  onClick={() => setPending(current => ({ ...current, [group.id]: null }))} />}
              </div>
            );
          })}
          {!readOnly && (
            <div className="CommunicationSupportPanel__actions">
              {hasPending && (
                <>
                  <PatientActionButton action={PATIENT_ACTION_IDS.confirm} label="确认作答"
                    ariaLabel="确认作答" onClick={() => save({ answers: { ...answers, ...pending } })} />
                  <PatientActionButton action={PATIENT_ACTION_IDS.undo} label="取消本次选择"
                    ariaLabel="取消本次选择" onClick={() => setPending({})} />
                </>
              )}
              <PatientActionButton action={PATIENT_ACTION_IDS.stop} label="这组都不对"
                ariaLabel="这组都不对" onClick={() => save({ rejected: true })} />
            </div>
          )}
        </>
      )}
      {saveFailed && <p role="alert">作答状态未能保存，请重试。</p>}
    </section>
  );
}

ReceiverChoice.propTypes = {
  groups: PropTypes.array.isRequired,
  saved: PropTypes.object,
  readOnly: PropTypes.bool,
  onSave: PropTypes.func
};
