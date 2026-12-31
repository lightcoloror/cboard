import React from 'react';

export default function StartupLoading() {
  return (
    <section
      className="StartupLoading"
      lang="zh-CN"
      aria-label="正在加载图板"
      aria-busy="true"
    >
      <div className="StartupLoading__visual" aria-hidden="true">
        <svg
          className="StartupLoading__emblem"
          viewBox="0 0 96 96"
          fill="none"
          role="presentation"
        >
          <circle cx="48" cy="48" r="40" stroke="#cde2dc" strokeWidth="5" />
          <circle
            className="StartupLoading__ring"
            cx="48"
            cy="48"
            r="40"
            stroke="#146152"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray="78 180"
          />
          <g className="StartupLoading__board">
            <rect
              x="27"
              y="27"
              width="18"
              height="18"
              rx="4.5"
              fill="#e3f2ee"
              stroke="#146152"
              strokeWidth="2.6"
            />
            <rect
              x="51"
              y="27"
              width="18"
              height="18"
              rx="4.5"
              fill="#edf4fb"
              stroke="#12497a"
              strokeWidth="2.6"
            />
            <rect
              x="27"
              y="51"
              width="18"
              height="18"
              rx="4.5"
              fill="#edf4fb"
              stroke="#12497a"
              strokeWidth="2.6"
            />
            <rect
              x="51"
              y="51"
              width="18"
              height="18"
              rx="4.5"
              fill="#146152"
              stroke="#146152"
              strokeWidth="2.6"
            />
            <circle cx="60" cy="60" r="3.4" fill="#ffffff" />
          </g>
        </svg>
        <span className="StartupLoading__dots">
          <i />
          <i />
          <i />
        </span>
      </div>
      <p className="StartupLoading__status" role="status">
        正在打开图板，请稍候
      </p>
      <div className="StartupLoading__cards" aria-label="临时沟通卡">
        <strong>是</strong>
        <strong>不是</strong>
        <strong>等一下</strong>
        <strong>帮帮我</strong>
      </div>
    </section>
  );
}
