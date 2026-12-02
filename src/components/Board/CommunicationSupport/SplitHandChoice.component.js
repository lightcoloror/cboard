import React, { useState } from 'react';
import PropTypes from 'prop-types';
import HelpOutlineIcon from '@material-ui/icons/HelpOutline';
import RadioButtonUncheckedIcon from '@material-ui/icons/RadioButtonUnchecked';
import {
  PICTURE_CHOICE_OTHER_RESPONSES,
  readHandAnswers,
  withHandAnswer
} from '../../../common/communicationSupport/receiverChoice';
import ReceiverChoice from './ReceiverChoice.component';
import PatientActionButton from './PatientActionButton.component';
import LocalSnapshotImage from './LocalSnapshotImage.component';

const uncertain = PICTURE_CHOICE_OTHER_RESPONSES.filter(item => item.id === 'picture-choice-unsure');
const answerLabel = { open: '尚未作答', unsure: '不确定', pain: '痛', 'no-pain': '不痛' };

export default function SplitHandChoice({ questions, savedChoiceId, readOnly, onRecord }) {
  const [asking, setAsking] = useState(false);
  const [side, setSide] = useState(questions[0].side);
  const answers = readHandAnswers(savedChoiceId) || { left: 'open', right: 'open' };
  if (readOnly && !savedChoiceId) return null;
  const showQuestions = readOnly ? questions : questions.filter(q => q.side === side && asking);
  return (
    <section aria-label="左右手分别作答">
      {(asking || savedChoiceId) && <p role="status">{questions.map(q =>
        q.label + '：' + answerLabel[answers[q.side]]
      ).join('；')}</p>}
      {!readOnly && !asking && (
        <PatientActionButton action="receive" label="分开问左右手" ariaLabel="分开问左右手" onClick={() => {
          setSide((questions.find(q => answers[q.side] === 'open') || questions[0]).side);
          setAsking(true);
        }} />
      )}
      {!readOnly && asking && (
        <div className="CommunicationSupportPanel__receiverChoiceActions">
          {questions.map(q => <button key={q.side} type="button" aria-pressed={side === q.side}
            onClick={() => setSide(q.side)}>{'问' + q.label}</button>)}
          <PatientActionButton action="back" label="返回原问题" ariaLabel="返回原问题" onClick={() => setAsking(false)} />
        </div>
      )}
      {showQuestions.map(q => {
        const current = answers[q.side];
        return (
          <section key={q.side} aria-label={q.label + '作答'}>
            <h3>{q.label}痛吗？</h3>
            {(!readOnly || current === 'pain' || current === 'no-pain') && <ReceiverChoice
              options={q.options} otherResponses={uncertain}
              savedChoiceId={current === 'unsure' ? uncertain[0].id : current === 'open' ? undefined : current}
              readOnly={readOnly}
              onRecord={id => onRecord(withHandAnswer(savedChoiceId, q.side, id === uncertain[0].id ? 'unsure' : id))}
            />}
            {readOnly && (current === 'open' || current === 'unsure') && (
              <figure className="CommunicationSupportPanel__recipientPrompt"
                aria-label={q.label + (current === 'open' ? '尚未作答' : '已记录不确定')}>
                <LocalSnapshotImage allowPackaged src={q.options[0].pictures[0]} alt={q.label} />
                {current === 'unsure' ? <HelpOutlineIcon fontSize="large" /> : <RadioButtonUncheckedIcon fontSize="large" />}
                <figcaption>{current === 'unsure' ? '已记录：我不确定' : '尚未作答'}</figcaption>
              </figure>
            )}
          </section>
        );
      })}
    </section>
  );
}

SplitHandChoice.propTypes = {
  questions: PropTypes.arrayOf(PropTypes.object).isRequired,
  savedChoiceId: PropTypes.string,
  readOnly: PropTypes.bool,
  onRecord: PropTypes.func
};
