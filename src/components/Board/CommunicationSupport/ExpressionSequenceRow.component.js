import React, { useContext, useRef } from 'react';
import PropTypes from 'prop-types';
import ReorderIcon from '@material-ui/icons/Reorder';
import { DndContext, useDrag, useDrop } from 'react-dnd';

export const sequenceType = 'tuyujia-expression-sequence';
const rowClass = 'CommunicationSupportPanel__sequenceSortCard';
const gripClass = 'CommunicationSupportPanel__sequenceGrip';

export function getSequenceDropTarget(list, point) {
  if (!list || !point) return null;
  const card = document
    .elementFromPoint(point.x, point.y)
    ?.closest('[data-sequence-drop-target]');
  return card?.parentElement === list ? card : null;
}

function SortableSequenceRow({ picture, index, sequence, listRef, onMove }) {
  const rowRef = useRef(null);
  const [{ isDragging }, drag] = useDrag({
    item: { type: sequenceType, index, sequence },
    begin: () => ({
      type: sequenceType,
      index,
      sequence,
      scope: listRef.current
    }),
    collect: monitor => ({ isDragging: monitor.isDragging() })
  });
  const [{ isTarget, handlerId }, drop] = useDrop({
    accept: sequenceType,
    canDrop: item =>
      item.scope === listRef.current &&
      item.sequence === sequence &&
      item.index !== index,
    drop: (item, monitor) => {
      if (
        getSequenceDropTarget(listRef.current, monitor.getClientOffset()) ===
        rowRef.current
      ) {
        onMove(item.index, index);
      }
    },
    collect: monitor => ({
      isTarget: monitor.isOver() && monitor.canDrop(),
      handlerId: monitor.getHandlerId()
    })
  });
  drop(rowRef);

  return (
    <div
      ref={rowRef}
      data-sequence-drop-target={handlerId}
      className={`${rowClass}${isDragging ? ` ${rowClass}--dragging` : ''}${
        isTarget ? ` ${rowClass}--dropTarget` : ''
      }`}
      role="listitem"
    >
      <div ref={drag} className={`${gripClass} ${gripClass}--sortable`}>
        {picture}
        <span
          className="CommunicationSupportPanel__sequenceDragHint"
          aria-hidden="true"
        >
          <ReorderIcon fontSize="small" />
        </span>
      </div>
    </div>
  );
}

const rowProps = {
  picture: PropTypes.node.isRequired,
  index: PropTypes.number.isRequired,
  sequence: PropTypes.array.isRequired,
  listRef: PropTypes.shape({ current: PropTypes.any }).isRequired,
  onMove: PropTypes.func.isRequired
};

SortableSequenceRow.propTypes = rowProps;

export default function ExpressionSequenceRow(props) {
  const { dragDropManager } = useContext(DndContext);
  if (dragDropManager) {
    return <SortableSequenceRow {...props} />;
  }
  return (
    <div className={rowClass} role="listitem">
      {props.picture}
    </div>
  );
}

ExpressionSequenceRow.propTypes = rowProps;
