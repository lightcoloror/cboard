import React, { useState } from 'react';
import PropTypes from 'prop-types';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import PatientActionButton from './PatientActionButton.component';
import PatientVisualIcon from './PatientVisualIcons';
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
          <p role="status" className="CommunicationSupportPanel__iconStatus">
            <PatientVisualIcon kind="stop" size={18} />
            <span>已停止这组作答</span>
          </p>
          {!readOnly && <PatientActionButton action={PATIENT_ACTION_IDS.undo}
            label="撤销拒绝" ariaLabel="撤销拒绝" onClick={() => save({ answers: {} })} />}
        </>
      ) : (
        <>
          {!readOnly && (
            <p className="CommunicationSupportPanel__iconStatus">
              <PatientVisualIcon kind="gesturePoint" size={18} />
              <span>请本人指选并确认。伙伴可按本人明确的指认协助操作。</span>
            </p>
          )}
          {groups.map(group => {
            const value = Object.prototype.hasOwnProperty.call(pending, group.id)
              ? pending[group.id] : answers[group.id];
            const isPending = Boolean(value && Object.prototype.hasOwnProperty.call(pending, group.id));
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
                <p role="status" className="CommunicationSupportPanel__iconStatus">
                  <PatientVisualIcon kind={value ? (isPending ? 'info' : 'yes') : 'questionBadge'} size={16} />
                  <span>{value ? (isPending ? '待确认' : '已确认') : '未作答'}</span>
                </p>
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
      {saveFailed && (
        <p role="alert" className="CommunicationSupportPanel__iconStatus">
          <PatientVisualIcon kind="warn" size={18} />
          <span>作答状态未能保存，请重试。</span>
        </p>
      )}
    </section>
  );
}

ReceiverChoice.propTypes = {
  groups: PropTypes.array.isRequired,
  saved: PropTypes.object,
  readOnly: PropTypes.bool,
  onSave: PropTypes.func
};
