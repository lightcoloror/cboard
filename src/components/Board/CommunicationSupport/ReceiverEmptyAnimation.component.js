import React from 'react';

// Pure SVG+CSS 3.8s zero-text loop reused from receiver-redesign-prototype-helium-20261231.html.
export default function ReceiverEmptyAnimation() {
  return (
    <div
      className="tyj-rx-empty-anim"
      role="img"
      aria-label="演示动画：对着麦克风说话后，自动弹出三张彩色生活图卡，并放大呈现在患者面前"
    >
      <svg
        viewBox="0 0 340 168"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="tyjRxGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#e0f2fe" stopOpacity="0" />
          </radialGradient>
          <filter
            id="tyjRxCardShadow"
            x="-25%"
            y="-25%"
            width="150%"
            height="160%"
          >
            <feDropShadow
              dx="0"
              dy="4"
              stdDeviation="4"
              floodColor="#0f4c81"
              floodOpacity="0.16"
            />
          </filter>
        </defs>

        <rect
          x="4"
          y="8"
          width="332"
          height="152"
          rx="18"
          fill="#f4f8fc"
          stroke="#d7e5f2"
          strokeWidth="1.5"
        />

        <g>
          <circle cx="38" cy="64" r="14" fill="#12497a" />
          <path
            d="M16 118c0-15 10-25 22-25s22 10 22 25"
            fill="#12497a"
          />
          <path
            className="rx-wave-1"
            d="M56 64c4 4 4 12 0 16"
            stroke="#0f4c81"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            className="rx-wave-2"
            d="M62 58c7 7 7 21 0 28"
            stroke="#1d6fb3"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path
            className="rx-wave-3"
            d="M69 53c9 10 9 28 0 38"
            stroke="#60a5dc"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <g className="rx-mic">
            <rect x="78" y="64" width="16" height="28" rx="8" fill="#0f4c81" />
            <path
              d="M72 80v3a14 14 0 0 0 28 0v-3"
              stroke="#12497a"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <path
              d="M86 97v14M78 111h16"
              stroke="#12497a"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          </g>
        </g>

        <g>
          <circle
            className="rx-trail-dot-1"
            cx="110"
            cy="84"
            r="2.8"
            fill="#0f4c81"
          />
          <circle
            className="rx-trail-dot-2"
            cx="119"
            cy="84"
            r="3.2"
            fill="#1d6fb3"
          />
          <circle
            className="rx-trail-dot-3"
            cx="129"
            cy="84"
            r="3.5"
            fill="#3b8fd1"
          />
        </g>

        <circle
          className="rx-halo"
          cx="226"
          cy="82"
          r="56"
          fill="url(#tyjRxGlow)"
        />

        <g className="rx-card-1" filter="url(#tyjRxCardShadow)">
          <rect
            x="132"
            y="56"
            width="52"
            height="62"
            rx="11"
            fill="#fef3c7"
            stroke="#d97706"
            strokeWidth="2"
          />
          <path d="M144 86h28a14 14 0 0 1-28 0Z" fill="#f59e0b" />
          <rect x="148" y="100" width="20" height="4" rx="2" fill="#b45309" />
          <path
            d="M146 86a12 12 0 0 1 24 0"
            fill="#ffffff"
            stroke="#d97706"
            strokeWidth="1.5"
          />
          <path
            d="M153 70c-2 2 2 4 0 6M162 68c-2 2 2 4 0 6"
            stroke="#b45309"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>

        <g className="rx-card-2" filter="url(#tyjRxCardShadow)">
          <rect
            x="160"
            y="50"
            width="52"
            height="62"
            rx="11"
            fill="#fee2e2"
            stroke="#dc2626"
            strokeWidth="2"
          />
          <path
            d="M186 96s-14-8.5-14-18.5a7.5 7.5 0 0 1 14-3.8 7.5 7.5 0 0 1 14 3.8C200 87.5 186 96 186 96Z"
            fill="#ef4444"
          />
          <path
            d="M186 73v12M180 79h12"
            stroke="#ffffff"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>

        <g className="rx-card-3" filter="url(#tyjRxCardShadow)">
          <rect
            x="186"
            y="48"
            width="58"
            height="68"
            rx="12"
            fill="#e0f2fe"
            stroke="#0284c7"
            strokeWidth="2.4"
          />
          <path
            d="M226 78h5a5.5 5.5 0 0 1 0 11h-5"
            stroke="#0369a1"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path
            d="M201 72h26l-2.6 26a5 5 0 0 1-5 4.5h-10.8a5 5 0 0 1-5-4.5L201 72Z"
            fill="#ffffff"
            stroke="#0369a1"
            strokeWidth="2.2"
          />
          <path
            d="M203.2 84h21.6l-1.5 13a3.5 3.5 0 0 1-3.5 3h-11.6a3.5 3.5 0 0 1-3.5-3l-1.5-13Z"
            fill="#38bdf8"
          />
          <path
            d="M209 58c-2 2.5 2 5 0 7.5M218 57c-2 2.5 2 5 0 7.5"
            stroke="#0284c7"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>

        <g className="rx-patient">
          <circle cx="304" cy="64" r="14" fill="#146152" />
          <path
            d="M282 118c0-15 10-25 22-25s22 10 22 25"
            fill="#146152"
          />
          <circle cx="297" cy="62" r="2.1" fill="#ffffff" />
          <path
            d="M282 62c-5 4-5 12 0 16"
            stroke="#146152"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.65"
          />
        </g>
      </svg>
      <span className="rx-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}
