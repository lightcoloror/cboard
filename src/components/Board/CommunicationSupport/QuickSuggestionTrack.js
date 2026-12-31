import React, { useEffect, useRef, useState } from 'react';
import PatientPictogram from './PatientPictogram';
import PatientVisualIcon from './PatientVisualIcons';

export default function QuickSuggestionTrack({ items, onSelect }) {
  const track = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  function updateEdges() {
    const list = track.current;
    if (!list) return;
    const rtl = window.getComputedStyle(list).direction === 'rtl';
    const offset = rtl ? -list.scrollLeft : list.scrollLeft;
    const start = offset <= 1;
    const end = offset + list.clientWidth >= list.scrollWidth - 1;
    setEdges(current => current.start === start && current.end === end ? current : { start, end });
  }

  useEffect(() => {
    const list = track.current;
    if (!list) return undefined;
    updateEdges();
    window.addEventListener('resize', updateEdges);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(updateEdges) : null;
    observer?.observe(list);
    return () => {
      window.removeEventListener('resize', updateEdges);
      observer?.disconnect();
    };
  }, [items.length]);

  function page(offset) {
    const list = track.current;
    const direction = window.getComputedStyle(list).direction === 'rtl' ? -1 : 1;
    list.scrollBy({ left: offset * direction * list.clientWidth });
  }

  if (!items.length) return null;
  return (
    <div className="Board__quickSuggestions">
      <div className="Board__quickTrack" ref={track} onScroll={updateEdges} role="group" aria-label="快捷图卡">
        {items.map((item, index) => (
          <button type="button" key={`${item.boardId || 'b'}:${item.id || item.label}:${index}`}
            className="Board__zoneCItem" title={item.label} onClick={() => onSelect(item)}>
            <PatientPictogram image={item.image} label={item.label} size={40} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>
      {(!edges.start || !edges.end) && (
        <div className="Board__quickPager">
          <button type="button" aria-label="前面的快捷图卡" onClick={() => page(-1)} disabled={edges.start}>
            <PatientVisualIcon kind="back" size={22} />
          </button>
          <button type="button" aria-label="后面的快捷图卡" onClick={() => page(1)} disabled={edges.end}>
            <PatientVisualIcon kind="back" size={22} />
          </button>
        </div>
      )}
    </div>
  );
}
