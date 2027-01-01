import React from 'react';
import PropTypes from 'prop-types';
import LocalSnapshotImage from './LocalSnapshotImage.component';
import PatientPictogram from './PatientPictogram';
import './ClauseBoardRenderer.css';

function normalizeLabel(value) {
  return String(value || '').trim();
}

function findMatchingItem(tokenOrRef, items = []) {
  const clean = normalizeLabel(tokenOrRef);
  if (!clean || !Array.isArray(items)) return null;
  if (clean === 'SELF') {
    return (
      items.find(
        it =>
          it &&
          (it.isSelf ||
            normalizeLabel(it.label) === '我' ||
            normalizeLabel(it.originalToken) === '我')
      ) || null
    );
  }
  return (
    items.find(
      it =>
        it &&
        (normalizeLabel(it.personId) === clean ||
          normalizeLabel(it.originalToken) === clean ||
          normalizeLabel(it.label) === clean)
    ) || null
  );
}

function resolveParticipantCard(participant, items) {
  if (!participant) return null;
  const matched =
    findMatchingItem(participant.localRef, items) ||
    findMatchingItem(participant.label, items);
  const fallbackImage =
    participant.localRef === 'SELF' ? '/symbols/arasaac/picinterpreter-care/6632.png' : null;
  return {
    label:
      (matched && (matched.originalToken || matched.label)) ||
      participant.label ||
      participant.localRef,
    image: (matched && !matched.textOnly && matched.image) || fallbackImage,
    isPhoto: Boolean(
      matched &&
        (matched.personId ||
          matched.devicePrivate ||
          /^data:image\//i.test(matched.image || ''))
    )
  };
}

function pickClauseVisualItems(clause, items) {
  const [start, end] = clause.sourceSpan || [];
  return items.filter(item => {
    if (item.clauseSourceSpan && Number.isInteger(start)) {
      return item.clauseSourceSpan[0] >= start && item.clauseSourceSpan[1] <= end;
    }
    // Older snapshots can predate stored text offsets.
    const label = normalizeLabel(item.originalToken || item.label);
    return label && clause.text.includes(label);
  });
}

export default function ClauseBoardRenderer({
  clauseIr,
  items = [],
  compact = false,
  activeStepIndex = null
}) {
  if (
    !clauseIr ||
    !Array.isArray(clauseIr.clauses) ||
    clauseIr.clauses.length === 0
  ) {
    return null;
  }

  const isMultiStep = clauseIr.clauses.length >= 2;

  return (
    <div
      className={`ClauseBoardRenderer${
        compact ? ' ClauseBoardRenderer--compact' : ''
      }`}
      data-clause-ir-version={clauseIr.version || 'clause-ir.v1'}
    >
      {clauseIr.clauses.map((clause, index) => {
        const isNegated = clause.polarity === 'negated';
        const isActive = activeStepIndex === null || activeStepIndex === index;
        const clauseItems = pickClauseVisualItems(clause, items);
        const agentCard = resolveParticipantCard(clause.agent, clauseItems);
        const recipientCard = resolveParticipantCard(clause.recipient, clauseItems);
        const hasTransferStage = Boolean(agentCard && recipientCard);
        const visualItems = clauseItems.filter(item => !item.textOnly);
        const tileRowItems = [...clauseItems];
        if (clause.action?.inheritedFrom) {
          const inheritedId = clause.action.inheritedFrom.split('.')[0];
          const previous = clauseIr.clauses.find(candidate => candidate.id === inheritedId);
          const inherited = previous && findMatchingItem(clause.action.lemma, pickClauseVisualItems(previous, items));
          if (inherited?.image && !visualItems.includes(inherited)) {
            visualItems.push(inherited);
            tileRowItems.push(inherited);
          }
        }
        const coreObjectLabel =
          (clause.object && clause.object.lemma) ||
          (clause.action && clause.action.lemma) ||
          clause.text;
        const centerItem =
          findMatchingItem(clause.object && clause.object.lemma, visualItems) ||
          findMatchingItem(clause.action && clause.action.lemma, visualItems) ||
          visualItems.find(
            it =>
              it &&
              (!agentCard ||
                normalizeLabel(it.label) !== normalizeLabel(agentCard.label)) &&
              (!recipientCard ||
                normalizeLabel(it.label) !==
                  normalizeLabel(recipientCard.label))
          ) ||
          null;

        const badgeLabels = Array.from(
          new Set([
            ...(clause.temporal && clause.temporal.text
              ? [clause.temporal.text]
              : []),
            ...(Array.isArray(clause.modifiers) ? clause.modifiers : [])
          ])
        );

        return (
          <React.Fragment key={clause.id || `clause-${index}`}>
            {index > 0 && (
              <div
                className="ClauseBoardRenderer__seqConnector"
                aria-hidden="true"
              >
                ➔
              </div>
            )}
            <section
              className={`ClauseBoardRenderer__clause${
                isNegated ? ' ClauseBoardRenderer__clause--negated' : ''
              }${!isActive ? ' ClauseBoardRenderer__clause--dimmed' : ''}`}
              aria-label={`第 ${clause.order || index + 1} 步：${
                isNegated ? '否定 · ' : ''
              }${clause.text}`}
              data-polarity={clause.polarity}
            >
              <div className="ClauseBoardRenderer__clauseHeader">
                {isMultiStep && (
                  <span className="ClauseBoardRenderer__stepBadge">
                    {clause.order || index + 1}
                  </span>
                )}
                {isNegated && (
                  <span className="ClauseBoardRenderer__negBadge" role="status">
                    ✕ 否定：{clause.negationMarkers?.join('、')}
                  </span>
                )}
                {badgeLabels.map(mod => (
                  <span key={mod} className="ClauseBoardRenderer__modifierChip">
                    {mod}
                  </span>
                ))}
              </div>

              <p className="ClauseBoardRenderer__source">{clause.text}</p>
              {hasTransferStage ? (
                <div
                  className="ClauseBoardRenderer__transferStage"
                  data-transfer="true"
                >
                  <div className="ClauseBoardRenderer__roleSlot">
                    {agentCard.image ? (
                      <LocalSnapshotImage allowPackaged fallback={<PatientPictogram label={agentCard.label} />}
                        className={`ClauseBoardRenderer__tileImg${
                          agentCard.isPhoto
                            ? ' ClauseBoardRenderer__tileImg--photo'
                            : ''
                        }`}
                        src={agentCard.image}
                        alt=""
                      />
                    ) : (
                      <span className="ClauseBoardRenderer__rolePlaceholder">
                        <PatientPictogram label={agentCard.label} />
                      </span>
                    )}
                    <span className="ClauseBoardRenderer__tileLabel">
                      {agentCard.label}
                    </span>
                  </div>
                  <div className="ClauseBoardRenderer__transferCenter">
                    <LocalSnapshotImage allowPackaged fallback={<span aria-hidden="true" />}
                      className="ClauseBoardRenderer__arrowIcon"
                      src={'/symbols/tuyujia/hand-to-me.svg'}
                      alt=""
                    />
                    {centerItem?.image && !centerItem.textOnly ? (
                      <LocalSnapshotImage allowPackaged fallback={<PatientPictogram label={coreObjectLabel} />}
                        className="ClauseBoardRenderer__tileImg"
                        src={centerItem.image}
                        alt=""
                      />
                    ) : <PatientPictogram label={coreObjectLabel} />}
                    <span className="ClauseBoardRenderer__tileLabel">
                      {coreObjectLabel}
                    </span>
                  </div>
                  <div className="ClauseBoardRenderer__roleSlot">
                    {recipientCard.image ? (
                      <LocalSnapshotImage allowPackaged fallback={<PatientPictogram label={recipientCard.label} />}
                        className={`ClauseBoardRenderer__tileImg${
                          recipientCard.isPhoto
                            ? ' ClauseBoardRenderer__tileImg--photo'
                            : ''
                        }`}
                        src={recipientCard.image}
                        alt=""
                      />
                    ) : (
                      <span className="ClauseBoardRenderer__rolePlaceholder">
                        <PatientPictogram label={recipientCard.label} />
                      </span>
                    )}
                    <span className="ClauseBoardRenderer__tileLabel">
                      {recipientCard.label}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="ClauseBoardRenderer__tilesRow">
                  {tileRowItems.length > 0 ? (
                    tileRowItems.map((item, itemIdx) => (
                      <div
                        className="ClauseBoardRenderer__tile"
                        key={`${item.id || item.label}-${itemIdx}`}
                      >
                        {item.image && !item.textOnly ? (
                          <LocalSnapshotImage allowPackaged
                            fallback={<PatientPictogram label={item.originalToken || item.label} />}
                            className="ClauseBoardRenderer__tileImg"
                            src={item.image}
                            alt=""
                          />
                        ) : <PatientPictogram label={item.originalToken || item.label} />}
                        <span className="ClauseBoardRenderer__tileLabel">
                          {item.label}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="ClauseBoardRenderer__tile">
                      <PatientPictogram label={clause.action?.lemma || clause.text} />
                      <span className="ClauseBoardRenderer__tileLabel">
                        {clause.action ? clause.action.lemma : clause.text}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </section>
          </React.Fragment>
        );
      })}
    </div>
  );
}

ClauseBoardRenderer.propTypes = {
  clauseIr: PropTypes.shape({
    version: PropTypes.string,
    sourceText: PropTypes.string,
    clauses: PropTypes.arrayOf(PropTypes.object)
  }),
  items: PropTypes.arrayOf(PropTypes.object),
  compact: PropTypes.bool,
  activeStepIndex: PropTypes.number
};
