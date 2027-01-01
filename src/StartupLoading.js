import React from 'react';

// Share the inline shell styles so hydration keeps the same loading layout.
export default function StartupLoading() {
  return (
    <section
      className="startup-loader"
      lang="zh-CN"
      aria-label="正在加载图板"
      aria-busy="true"
    >
      <div className="startup-loader__topbar" aria-hidden="true">
        <span /><span /><span />
      </div>
      <div className="startup-loader__grid" aria-hidden="true">
        {Array.from({ length: 9 }, (_, index) => (
          <span className="startup-loader__tile" key={index} />
        ))}
        <svg className="startup-loader__emblem" viewBox="0 0 96 96" fill="none" role="presentation">
          <circle cx="48" cy="48" r="40" stroke="#cde2dc" strokeWidth="5" />
          <circle
            className="startup-loader__ring"
            cx="48"
            cy="48"
            r="40"
            stroke="#146152"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray="78 180"
          />
          <g className="startup-loader__board">
            <rect x="27" y="27" width="18" height="18" rx="4.5" fill="#e3f2ee" stroke="#146152" strokeWidth="2.6" />
            <rect x="51" y="27" width="18" height="18" rx="4.5" fill="#edf4fb" stroke="#12497a" strokeWidth="2.6" />
            <rect x="27" y="51" width="18" height="18" rx="4.5" fill="#edf4fb" stroke="#12497a" strokeWidth="2.6" />
            <rect x="51" y="51" width="18" height="18" rx="4.5" fill="#146152" stroke="#146152" strokeWidth="2.6" />
            <circle cx="60" cy="60" r="3.4" fill="#ffffff" />
          </g>
        </svg>
      </div>
    </section>
  );
}
