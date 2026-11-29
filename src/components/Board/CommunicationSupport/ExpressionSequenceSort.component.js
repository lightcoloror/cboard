import React, { useContext, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { DndContext } from 'react-dnd';
import ExpressionSequenceRow, {
  sequenceType,
  getSequenceDropTarget
} from './ExpressionSequenceRow.component';

function getScrollParent(node) {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (
      /auto|scroll/.test(window.getComputedStyle(parent).overflowY) &&
      parent.scrollHeight > parent.clientHeight
    )
      return parent;
  }
  return document.scrollingElement;
}

function scrollAtEdge(list, scroller, point, elapsed) {
  if (!scroller) return;
  const bounds = list.getBoundingClientRect();
  const viewport =
    scroller === document.scrollingElement
      ? { top: 0, bottom: window.innerHeight }
      : scroller.getBoundingClientRect();
  const top = Math.max(0, viewport.top);
  const bottom = Math.min(window.innerHeight, viewport.bottom);
  const edge = Math.min(56, (bottom - top) / 3);
  if (
    edge <= 0 ||
    point.x < bounds.left ||
    point.x >= bounds.right ||
    point.y < top ||
    point.y >= bottom
  )
    return;

  // Slow down away from the edge and stop when the final row is visible.
  const maxStep = (650 * elapsed) / 1000;
  if (point.y < top + edge && bounds.top < top) {
    scroller.scrollTop -= Math.min(
      top - bounds.top,
      (maxStep * (top + edge - point.y)) / edge
    );
  } else if (point.y > bottom - edge && bounds.bottom > bottom) {
    scroller.scrollTop += Math.min(
      bounds.bottom - bottom,
      (maxStep * (point.y - bottom + edge)) / edge
    );
  }
}

export default function ExpressionSequenceSort({ sequence, onMove }) {
  const listRef = useRef(null);
  const { dragDropManager } = useContext(DndContext);

  useEffect(
    () => {
      if (!dragDropManager) return undefined;
      const scope = listRef.current;
      const monitor = dragDropManager.getMonitor();
      const actions = dragDropManager.getActions();
      let frame;
      let previousTime;
      let scroller;
      let cancelled = false;

      function update(time) {
        frame = undefined;
        const list = listRef.current;
        const point = monitor.getClientOffset();
        if (!list || !point || !isCurrentDrag()) return;
        scrollAtEdge(
          list,
          scroller,
          point,
          Math.min(time - (previousTime ?? time - 16), 32)
        );
        previousTime = time;
        // Scrolling can change the card under a stationary finger. Refresh the
        // target through the existing DnD monitor even without a touchmove.
        const targetId = getSequenceDropTarget(list, point)?.dataset
          .sequenceDropTarget;
        const currentTargets = monitor.getTargetIds();
        if (
          currentTargets.length !== Number(Boolean(targetId)) ||
          (targetId && currentTargets[0] !== targetId)
        ) {
          actions.hover(targetId ? [targetId] : [], { clientOffset: point });
        }
        if (!cancelled && frame === undefined && isCurrentDrag())
          frame = window.requestAnimationFrame(update);
      }

      function isCurrentDrag() {
        return (
          monitor.isDragging() &&
          !monitor.didDrop() &&
          monitor.getItemType() === sequenceType &&
          monitor.getItem()?.sequence === sequence &&
          monitor.getItem()?.scope === scope
        );
      }

      function stopFrame() {
        if (frame !== undefined) window.cancelAnimationFrame(frame);
        frame = undefined;
        previousTime = undefined;
        scroller = undefined;
      }

      const unsubscribe = monitor.subscribeToStateChange(() => {
        if (!isCurrentDrag()) {
          stopFrame();
          return;
        }
        if (!scroller) scroller = getScrollParent(listRef.current);
        if (frame === undefined) frame = window.requestAnimationFrame(update);
      });
      const cancel = () => {
        if (isCurrentDrag()) actions.endDrag();
      };
      window.addEventListener('touchcancel', cancel);
      window.addEventListener('blur', cancel);
      return () => {
        cancelled = true;
        unsubscribe();
        stopFrame();
        window.removeEventListener('touchcancel', cancel);
        window.removeEventListener('blur', cancel);
        cancel();
      };
    },
    [dragDropManager, sequence]
  );

  return (
    <div id="expression-sequence-sort">
      <p className="CommunicationSupportPanel__sequenceSortHelp">
        拖动图卡调整顺序，贴近上下边缘可继续滚动
      </p>
      <div
        ref={listRef}
        className="CommunicationSupportPanel__sequenceSort"
        role="list"
        aria-label="拖动图卡排序"
      >
        {sequence.map((item, index) => (
          <ExpressionSequenceRow
            key={`${item.id || item.label}-${index}`}
            index={index}
            sequence={sequence}
            listRef={listRef}
            onMove={onMove}
            picture={
              <>
                {item.image && (
                  <img
                    src={item.image}
                    alt=""
                    draggable={false}
                    onError={event => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                )}
                <span>{item.label}</span>
              </>
            }
          />
        ))}
      </div>
    </div>
  );
}

ExpressionSequenceSort.propTypes = {
  sequence: PropTypes.array.isRequired,
  onMove: PropTypes.func.isRequired
};
