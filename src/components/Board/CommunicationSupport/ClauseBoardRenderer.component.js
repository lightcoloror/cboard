import React from 'react';
import PropTypes from 'prop-types';
import UndoIcon from '@material-ui/icons/Undo';
import { isCordova } from '../../../cordova-util';
import './ClauseBoardRenderer.css';

function formatSrc(src) {
  return isCordova() && src && src.startsWith('/') ? `.${src}` : src;
}

function normalizeLabel(value) {
  return String(value || '').trim();
}

function hasPicture(item) {
  return Boolean(
    item &&
      !item.textOnly &&
      typeof item.image === 'string' &&
      item.image.trim()
  );
}

function itemLabel(item) {
  return normalizeLabel(item.originalToken || item.label);
}

const KNOWN_PARTICIPANT_ROLES = new Set([
  '我',
  '你',
  '照护者',
  '家人',
  '妈妈',
  '爸爸',
  '爷爷',
  '奶奶',
  '外公',
  '外婆',
  '哥哥',
  '姐姐',
  '弟弟',
  '妹妹',
  '儿子',
  '女儿',
  '孙子',
  '孙女',
  '医生',
  '护士',
  '护工',
  '阿姨',
  '叔叔',
  '姑姑',
  '舅舅',
  '老师',
  '朋友',
  '老伴',
  '丈夫',
  '妻子',
  '老公',
  '老婆'
]);

function hasPersonParticipantEvidence(participant, matchedItem) {
  const { localRef } = participant;
  const knownRole = KNOWN_PARTICIPANT_ROLES.has(
    normalizeLabel(participant.label)
  );
  const matchedLabel = itemLabel(matchedItem);
  return (
    (localRef === 'SELF' &&
      Boolean(matchedItem.isSelf || matchedLabel === '我')) ||
    (localRef === 'CAREGIVER' && knownRole) ||
    (typeof localRef === 'string' &&
      localRef.startsWith('PERSON_') &&
      matchedItem.personId === localRef) ||
    Boolean(
      matchedItem.personId ||
        matchedItem.devicePrivate ||
        matchedItem.localPersonPhoto ||
        matchedItem.semanticDomain === 'people'
    ) ||
    knownRole ||
    KNOWN_PARTICIPANT_ROLES.has(matchedLabel)
  );
}

export function resolveConfirmedParticipantCard(participant, items) {
  if (!participant || !Array.isArray(items)) return null;
  const picturedItems = items.filter(hasPicture);
  const localRef = participant.localRef;
  const exactMatches = picturedItems.filter(
    it => localRef && it.personId === localRef
  );
  const labels = [participant.label, localRef]
    .map(normalizeLabel)
    .filter(Boolean);
  const matches = exactMatches.length
    ? exactMatches
    : picturedItems.filter(
        it =>
          labels.includes(itemLabel(it)) &&
          !(
            it.personId &&
            localRef &&
            normalizeLabel(it.personId) !== normalizeLabel(localRef)
          )
      );
  if (new Set(matches.map(it => it.image)).size !== 1) return null;

  const [matched] = matches;
  if (!hasPersonParticipantEvidence(participant, matched)) return null;
  return {
    label: itemLabel(matched) || participant.label || localRef,
    image: matched.image,
    isPhoto: Boolean(
      matched.personId ||
        matched.devicePrivate ||
        /^data:image\//i.test(matched.image)
    )
  };
}

function hasDistinctParticipantCards(agentCard, recipientCard) {
  return Boolean(
    agentCard &&
      recipientCard &&
      normalizeLabel(agentCard.label) !== normalizeLabel(recipientCard.label) &&
      agentCard.image !== recipientCard.image
  );
}

export function hasResolvedDistinctTransferStage(clauseIr, items = []) {
  if (!clauseIr || !Array.isArray(clauseIr.clauses)) return false;
  const { clauses } = clauseIr;
  if (clauses.some(clause => clause && clause.polarity === 'negated'))
    return false;
  const transfers = clauses.filter(
    clause =>
      clause &&
      ((clause.agent && clause.recipient) ||
        (clause.action && clause.action.lemma === '递给'))
  );
  return (
    transfers.length > 0 &&
    transfers.every(clause => {
      const cards = pickClauseVisualItems(clause, items);
      return hasDistinctParticipantCards(
        resolveConfirmedParticipantCard(clause.agent, cards),
        resolveConfirmedParticipantCard(clause.recipient, cards)
      );
    })
  );
}

function ClauseTileImage({ item, showNegation }) {
  return (
    <div className="ClauseBoardRenderer__tileImgWrap">
      <img
        className="ClauseBoardRenderer__tileImg"
        src={formatSrc(item.image)}
        alt=""
      />
      {showNegation && (
        <svg
          className="ClauseBoardRenderer__tileNegOverlay"
          viewBox="0 0 56 56"
          width="56"
          height="56"
          aria-hidden="true"
        >
          <circle
            cx="28"
            cy="28"
            r="23"
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
          />
          <path
            d="M12 12l32 32"
            stroke="currentColor"
            strokeWidth="6"
            strokeLinecap="round"
          />
        </svg>
      )}
    </div>
  );
}

ClauseTileImage.propTypes = {
  item: PropTypes.shape({ image: PropTypes.string.isRequired }).isRequired,
  showNegation: PropTypes.bool.isRequired
};

function pickClauseVisualItems(clause, items = []) {
  // Labels can recur with different pictures, or inside a longer word.
  const indices = clause.itemIndices;
  if (!Array.isArray(indices) || !Array.isArray(items)) return [];
  const picked = [];
  for (const index of indices) {
    if (!Number.isInteger(index) || !items[index]) return [];
    picked.push(items[index]);
  }
  return picked;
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
        const showProhibition = clause.showProhibition === true;
        const visualItems = pickClauseVisualItems(clause, items);
        const isActive = activeStepIndex === null || activeStepIndex === index;
        const agentCard = resolveConfirmedParticipantCard(
          clause.agent,
          visualItems
        );
        const recipientCard = resolveConfirmedParticipantCard(
          clause.recipient,
          visualItems
        );
        const hasTransferStage = hasDistinctParticipantCards(
          agentCard,
          recipientCard
        );
        const temporalLabel = normalizeLabel(
          clause.temporal && clause.temporal.text
        );
        const objectLabel = normalizeLabel(
          clause.object && clause.object.lemma
        );
        const actionLabel = normalizeLabel(
          clause.action && clause.action.lemma
        );
        const coreObjectLabel = objectLabel || actionLabel || clause.text;
        const centerItem =
          hasTransferStage &&
          visualItems.find(
            item =>
              hasPicture(item) &&
              itemLabel(item) === (objectLabel || actionLabel)
          );

        const badgeLabels = visualItems.some(item => item.retracted)
          ? []
          : Array.from(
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
                showProhibition ? ' ClauseBoardRenderer__clause--negated' : ''
              }${!isActive ? ' ClauseBoardRenderer__clause--dimmed' : ''}`}
              aria-label={`第 ${clause.order || index + 1} 步：${
                showProhibition ? '禁止，' : ''
              }${clause.text}`}
              data-polarity={clause.polarity}
            >
              <div className="ClauseBoardRenderer__clauseHeader">
                {isMultiStep && (
                  <span className="ClauseBoardRenderer__stepBadge">
                    {clause.order || index + 1}
                  </span>
                )}
                {showProhibition && (
                  <span className="ClauseBoardRenderer__negBadge" role="status">
                    <svg
                      className="ClauseBoardRenderer__negSvg"
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      aria-hidden="true"
                    >
                      <circle
                        cx="12"
                        cy="12"
                        r="9"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                      />
                      <line
                        x1="6"
                        y1="6"
                        x2="18"
                        y2="18"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                    </svg>
                    <span>✕ 不要 / 禁止</span>
                  </span>
                )}
                {badgeLabels.map(mod => (
                  <span
                    key={mod}
                    className="ClauseBoardRenderer__modifierChip"
                    data-grammatical-role="modifier"
                  >
                    {mod}
                  </span>
                ))}
              </div>

              {hasTransferStage ? (
                <div
                  className="ClauseBoardRenderer__transferStage"
                  data-transfer="true"
                >
                  <div
                    className="ClauseBoardRenderer__roleSlot ClauseBoardRenderer__roleSlot--agent"
                    data-grammatical-role="agent"
                  >
                    <span className="ClauseBoardRenderer__roleBadge ClauseBoardRenderer__roleBadge--agent">
                      <svg
                        viewBox="0 0 16 16"
                        width="12"
                        height="12"
                        aria-hidden="true"
                      >
                        <path
                          d="M3 8h9m-3.5-3.5L12 8l-3.5 3.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span>给出</span>
                    </span>
                    <img
                      className={`ClauseBoardRenderer__tileImg${
                        agentCard.isPhoto
                          ? ' ClauseBoardRenderer__tileImg--photo'
                          : ''
                      }`}
                      src={formatSrc(agentCard.image)}
                      alt=""
                    />
                    <span className="ClauseBoardRenderer__tileLabel">
                      {agentCard.label}
                    </span>
                  </div>
                  <div
                    className="ClauseBoardRenderer__transferCenter"
                    data-grammatical-role="object"
                  >
                    <svg
                      className="ClauseBoardRenderer__transferArrowSvg"
                      viewBox="0 0 120 28"
                      aria-hidden="true"
                    >
                      <line
                        x1="8"
                        y1="14"
                        x2="104"
                        y2="14"
                        stroke="currentColor"
                        strokeWidth="5"
                        strokeLinecap="round"
                      />
                      <polyline
                        points="92,5 112,14 92,23"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <div className="ClauseBoardRenderer__transferObjectBox">
                      {centerItem && (
                        <ClauseTileImage
                          item={centerItem}
                          showNegation={
                            showProhibition &&
                            itemLabel(centerItem) !== temporalLabel
                          }
                        />
                      )}
                      <span className="ClauseBoardRenderer__tileLabel">
                        {coreObjectLabel}
                      </span>
                    </div>
                  </div>
                  <div
                    className="ClauseBoardRenderer__roleSlot ClauseBoardRenderer__roleSlot--recipient"
                    data-grammatical-role="recipient"
                  >
                    <span className="ClauseBoardRenderer__roleBadge ClauseBoardRenderer__roleBadge--recipient">
                      <svg
                        viewBox="0 0 16 16"
                        width="12"
                        height="12"
                        aria-hidden="true"
                      >
                        <circle
                          cx="8"
                          cy="8"
                          r="5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                        <circle cx="8" cy="8" r="2" fill="currentColor" />
                      </svg>
                      <span>接收</span>
                    </span>
                    <img
                      className={`ClauseBoardRenderer__tileImg${
                        recipientCard.isPhoto
                          ? ' ClauseBoardRenderer__tileImg--photo'
                          : ''
                      }`}
                      src={formatSrc(recipientCard.image)}
                      alt=""
                    />
                    <span className="ClauseBoardRenderer__tileLabel">
                      {recipientCard.label}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="ClauseBoardRenderer__tilesRow">
                  {visualItems.length > 0 ? (
                    visualItems.map((item, itemIdx) => (
                      <div
                        className="ClauseBoardRenderer__tile"
                        key={`${item.id || item.label}-${itemIdx}`}
                      >
                        {hasPicture(item) ? (
                          <ClauseTileImage
                            item={item}
                            showNegation={
                              showProhibition && itemLabel(item) !== temporalLabel
                            }
                          />
                        ) : (
                          <div className="ClauseBoardRenderer__textFallback">
                            {item.retracted ? (
                              <strong className="CommunicationSupportPanel__retractedPicture">
                                <UndoIcon /> 已撤回
                              </strong>
                            ) : (
                              <strong>{item.label}</strong>
                            )}
                          </div>
                        )}
                        {(hasPicture(item) || item.retracted) && (
                          <span className="ClauseBoardRenderer__tileLabel">
                            {item.retracted ? <s>{item.label}</s> : item.label}
                          </span>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="ClauseBoardRenderer__tile">
                      <span className="ClauseBoardRenderer__tileLabel">
                        {clause.text}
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
