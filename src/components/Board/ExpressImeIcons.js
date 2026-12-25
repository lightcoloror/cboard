import React from 'react';
import PropTypes from 'prop-types';

/**
 * Distinct semantic inline SVG icons for the Patient Expression IME UI.
 * All icons are aria-hidden decorative supplements paired with labels
 * (or sole visual cue on the 16% collapsed asymmetric switch segment).
 */
export default function ExpressImeIcon({ kind, className, size }) {
  const style = size
    ? { width: size, height: size, flex: `0 0 ${size}px` }
    : undefined;

  switch (kind) {
    case 'menu':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M4 6h16M4 12h16M4 18h16"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'expressCompact':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 32 32"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="3"
            y="4"
            width="16"
            height="16"
            rx="4"
            fill="currentColor"
            opacity="0.22"
          />
          <rect
            x="3"
            y="4"
            width="16"
            height="16"
            rx="4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
          />
          <path
            d="M16 15v9l2.4-1.6L21 27l2.2-1.2-2.6-4.5 3.1-.5z"
            fill="currentColor"
          />
        </svg>
      );
    case 'expressFlow':
      return (
        <span className="ExpressImeIcon__flow" aria-hidden="true">
          <svg viewBox="0 0 32 32" focusable="false">
            <rect
              x="3"
              y="4"
              width="16"
              height="16"
              rx="4"
              fill="currentColor"
              opacity="0.22"
            />
            <rect
              x="3"
              y="4"
              width="16"
              height="16"
              rx="4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
            />
            <path
              d="M16 15v9l2.4-1.6L21 27l2.2-1.2-2.6-4.5 3.1-.5z"
              fill="currentColor"
            />
          </svg>
          <span className="ExpressImeIcon__arrow">→</span>
          <svg viewBox="0 0 32 32" focusable="false">
            <path d="M5 12h6l7-6v20l-7-6H5z" fill="currentColor" />
            <path
              d="M22 11a7 7 0 010 10M25.5 7.5a12 12 0 010 17"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </span>
      );
    case 'receiveCompact':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 32 32"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="11"
            y="4"
            width="10"
            height="15"
            rx="5"
            fill="currentColor"
          />
          <path
            d="M7 15a9 9 0 0018 0M16 24v4M12 28h8"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'receiveFlow':
      return (
        <span className="ExpressImeIcon__flow" aria-hidden="true">
          <svg viewBox="0 0 32 32" focusable="false">
            <rect
              x="11"
              y="4"
              width="10"
              height="15"
              rx="5"
              fill="currentColor"
            />
            <path
              d="M7 15a9 9 0 0018 0M16 24v4M12 28h8"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
          <span className="ExpressImeIcon__arrow">→</span>
          <svg viewBox="0 0 32 32" focusable="false">
            <rect
              x="4"
              y="6"
              width="24"
              height="20"
              rx="4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
            />
            <circle cx="11" cy="13" r="2.2" fill="currentColor" />
            <path
              d="M6 23l6-6 5 5 4-4 5 5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      );
    case 'galleryGrid':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 28 28"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="3"
            y="3"
            width="10"
            height="10"
            rx="2.6"
            fill="currentColor"
            opacity="0.92"
          />
          <rect
            x="15"
            y="3"
            width="10"
            height="10"
            rx="2.6"
            fill="currentColor"
            opacity="0.62"
          />
          <rect
            x="3"
            y="15"
            width="10"
            height="10"
            rx="2.6"
            fill="currentColor"
            opacity="0.62"
          />
          <rect
            x="15"
            y="15"
            width="10"
            height="10"
            rx="2.6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
          />
        </svg>
      );
    case 'savedPhrases':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 28 28"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M4 7a3.5 3.5 0 013.5-3.5h13A3.5 3.5 0 0124 7v9.5a3.5 3.5 0 01-3.5 3.5H12l-5 4.2V20H7.5A3.5 3.5 0 014 16.5V7z"
            fill="currentColor"
            opacity="0.22"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M9 10h10M9 14.5h6.5"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'sosBell':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M12 3a6 6 0 00-6 6v4l-2 3h16l-2-3V9a6 6 0 00-6-6z"
            fill="currentColor"
          />
          <path
            d="M10 19a2 2 0 004 0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M12 7.5v3.5M12 13.4v.4"
            stroke="#b91c1c"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'floorHolder':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 36 28"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M5 15V7a1.4 1.4 0 0 1 2.8 0v5-8a1.4 1.4 0 0 1 2.8 0v8-8a1.4 1.4 0 0 1 2.8 0v8-6a1.4 1.4 0 0 1 2.8 0v11l1.7-2.6a1.5 1.5 0 0 1 2.5 1.7l-2.6 5.2a6 6 0 0 1-5.3 3.2h-2A5.5 5.5 0 0 1 5 19v-4Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M22 12h3l4-3v12l-4-3h-3z" fill="currentColor" />
          <path
            d="M31.5 12a4.4 4.4 0 0 1 0 6m2-8a7.5 7.5 0 0 1 0 10"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'speak':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M4 9h4.5L14 4.5v15L8.5 15H4z" fill="currentColor" />
          <path
            d="M17.5 8.5a5 5 0 010 7M20 5.5a9 9 0 010 13"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'stop':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            cx="12"
            cy="12"
            r="9"
            fill="currentColor"
            opacity="0.25"
          />
          <rect
            x="8"
            y="8"
            width="8"
            height="8"
            rx="1.8"
            fill="currentColor"
          />
        </svg>
      );
    case 'fullShow':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M4 9V5.5A1.5 1.5 0 015.5 4H9M15 4h3.5A1.5 1.5 0 0120 5.5V9M20 15v3.5a1.5 1.5 0 01-1.5 1.5H15M9 20H5.5A1.5 1.5 0 014 18.5V15"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect
            x="8.5"
            y="8.5"
            width="7"
            height="7"
            rx="1.5"
            fill="currentColor"
            opacity="0.25"
            stroke="currentColor"
            strokeWidth="1.6"
          />
        </svg>
      );
    case 'backspace':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M9 6h10a2 2 0 012 2v8a2 2 0 01-2 2H9l-6-6 6-6z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M12.5 9.5l5 5m0-5l-5 5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'moreDots':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle cx="6" cy="12" r="2.2" fill="currentColor" />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
          <circle cx="18" cy="12" r="2.2" fill="currentColor" />
        </svg>
      );
    case 'spark':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M12 2.5l2.2 6.3 6.3 2.2-6.3 2.2L12 19.5l-2.2-6.3L3.5 11l6.3-2.2z"
            fill="currentColor"
          />
        </svg>
      );
    case 'star':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M12 3l2.6 5.4 6 .8-4.4 4.2 1.1 6L12 16.5 6.7 19.4l1.1-6-4.4-4.2 6-.8z"
            fill="currentColor"
          />
        </svg>
      );
    case 'clarifyDual':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            cx="8.5"
            cy="9"
            r="3"
            fill="currentColor"
            opacity="0.24"
            stroke="currentColor"
            strokeWidth="1.9"
          />
          <path
            d="M3.5 18c0-2.8 2.2-4.5 5-4.5s5 1.7 5 4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <circle
            cx="16.5"
            cy="9.5"
            r="2.6"
            fill="currentColor"
            opacity="0.24"
            stroke="currentColor"
            strokeWidth="1.9"
          />
          <path
            d="M13 18c.4-2.3 1.9-3.7 4-3.7 2 0 3.5 1.4 3.5 3.7"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'shareUp':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M12 15V4m0 0L8 8m4-4l4 4M5 14v5a2 2 0 002 2h10a2 2 0 002-2v-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'undo':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M8 7H4v4M4.8 10A7.5 7.5 0 116 17"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'trash':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2M7 7l1 12a2 2 0 002 2h4a2 2 0 002-2l1-12"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'close':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M6 6l12 12M18 6L6 18"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'check':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            cx="12"
            cy="12"
            r="9.5"
            fill="currentColor"
            opacity="0.2"
          />
          <path
            d="M7.5 12.5l3 3 6-6.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'back':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M15 5l-7 7 7 7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'forward':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M9 5l7 7-7 7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'topBarGrip':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M6 8h12m-10 5 4 4 4-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'textCard':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 48 48"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="7"
            y="6"
            width="34"
            height="36"
            rx="6"
            fill="#e2e8f0"
            stroke="#475569"
            strokeWidth="2.5"
          />
          <path
            d="M14 17h20m-20 7h15m-15 7h20"
            fill="none"
            stroke="#334155"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'muteToPicture':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 36 24"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M2 9h3.5L10 5v14l-4.5-4H2z" fill="#b45309" />
          <path
            d="M12 9.5l4 5m0-5l-4 5"
            stroke="#b91c1c"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M18 12h4m0 0l-1.8-1.8M22 12l-1.8 1.8"
            stroke="#146152"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <rect
            x="24"
            y="5"
            width="10"
            height="14"
            rx="2"
            fill="#e3f2ee"
            stroke="#146152"
            strokeWidth="1.8"
          />
          <circle cx="27.5" cy="9.5" r="1.3" fill="#146152" />
          <path
            d="M25.5 16l2.5-3 2 2 2.5-2.5"
            fill="none"
            stroke="#146152"
            strokeWidth="1.5"
          />
        </svg>
      );
    case 'refresh':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M6.5 12a5.5 5.5 0 019.6-3.7l1.4 1.4M17.5 12a5.5 5.5 0 01-9.6 3.7l-1.4-1.4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M17.5 6v4h-4M6.5 18v-4h4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'clock':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            cx="12"
            cy="12"
            r="9"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M12 7v5l3.2 2"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'play':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <polygon points="7,5 19,12 7,19" fill="currentColor" />
        </svg>
      );
    case 'allCards':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <rect x="3" y="3" width="8" height="8" rx="2" fill="currentColor" />
          <rect x="13" y="3" width="8" height="8" rx="2" fill="currentColor" />
          <rect x="3" y="13" width="8" height="8" rx="2" fill="currentColor" />
          <rect x="13" y="13" width="8" height="8" rx="2" fill="currentColor" />
        </svg>
      );
    case 'singleCard':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="6"
            y="4"
            width="12"
            height="16"
            rx="2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          />
          <path
            d="M3.2 9.5L1.5 12l1.7 2.5M20.8 9.5L22.5 12l-1.7 2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'pagedSentence':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="3"
            y="5"
            width="18"
            height="11"
            rx="2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
          />
          <path
            d="M6.5 9.5h11M6.5 12.5h7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="9" cy="19.5" r="1.5" fill="currentColor" />
          <circle cx="13" cy="19.5" r="1.2" fill="currentColor" opacity="0.45" />
          <circle
            cx="16.5"
            cy="19.5"
            r="1.2"
            fill="currentColor"
            opacity="0.45"
          />
        </svg>
      );
    case 'upIn':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M12 18V6m0 0l-5 5m5-5l5 5M5 20h14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'folder':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M3 7a2 2 0 012-2h5l2 2h7a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"
            fill="currentColor"
            opacity="0.24"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      );
    case 'lock':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="5"
            y="10.5"
            width="14"
            height="9.5"
            rx="2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M8.5 10.5V7.5a3.5 3.5 0 017 0v3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      );
    case 'search':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            cx="11"
            cy="11"
            r="6.5"
            fill="currentColor"
            opacity="0.18"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M16 16l4 4"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'numbers':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            cx="12"
            cy="12"
            r="8.5"
            fill="currentColor"
            opacity="0.18"
            stroke="currentColor"
            strokeWidth="1.9"
          />
          <path
            d="M9.5 9l2.5 3 2.5-3M9 12.5h6M9 15.5h6M12 12v5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'edit':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M4 16l10-10 4 4-10 10H4z"
            fill="currentColor"
            opacity="0.2"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'settings':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            cx="12"
            cy="12"
            r="3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
          />
          <path
            d="M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M17.7 6.3l-1.4 1.4M7.7 16.3l-1.4 1.4"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'home':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M4 11l8-7 8 7v8a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 19v-8z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'medical':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="4"
            y="4"
            width="16"
            height="16"
            rx="4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M12 8v8M8 12h8"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'noCircle':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            cx="12"
            cy="12"
            r="9.5"
            fill="currentColor"
            opacity="0.16"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M8.5 8.5l7 7M15.5 8.5l-7 7"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'warn':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            cx="12"
            cy="12"
            r="9.5"
            fill="currentColor"
            opacity="0.2"
          />
          <path
            d="M12 7.5v5.5M12 16.5v.5"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'sunContrast':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            cx="12"
            cy="12"
            r="4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          />
          <path
            d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'inbox':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="3"
            y="6"
            width="18"
            height="13"
            rx="2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M3 12h6l2 2h2l2-2h6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      );
    case 'screenAwake':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="4"
            y="3"
            width="16"
            height="18"
            rx="2.6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
          <circle cx="12" cy="11.5" r="2.6" fill="currentColor" />
          <path
            d="M12 6.5v1.4M12 15.1v1.4M7 11.5h1.4M15.6 11.5H17M8.5 8l1 1M14.5 14l1 1M15.5 8l-1 1M9.5 14l-1 1"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'passportCard':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="2.5"
            y="4.5"
            width="19"
            height="15"
            rx="3"
            fill="currentColor"
            opacity="0.16"
          />
          <rect
            x="2.5"
            y="4.5"
            width="19"
            height="15"
            rx="3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
          />
          <circle cx="8.5" cy="10.8" r="2.2" fill="currentColor" />
          <path
            d="M5.5 16c.6-1.8 1.8-2.6 3-2.6s2.4.8 3 2.6M13.5 9.5h5M13.5 13.5h4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'flipCard':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M20 11a8 8 0 0 0-13.8-5.5L4 7.8M4 3.5v4.5h4.5M4 13a8 8 0 0 0 13.8 5.5L20 16.2M15.5 16h4.5v4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'passportHero':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 64 64"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M17 30c0-8.8 6.5-15 14.5-15S46 21.2 46 30c0 5.5-2.6 9.2-5.4 11.8-2.2 2-3.4 4.1-3.4 7.2 0 3.4-2.5 6-6 6-3 0-5.4-1.8-6.2-4.6"
            fill="none"
            stroke="#1f2933"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <path
            d="M25.5 30.5c0-4 2.8-7 6.3-7 3.4 0 6.2 2.7 6.2 6.5 0 3-1.4 5.2-3.4 7"
            fill="none"
            stroke="#1f2933"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <circle
            cx="47"
            cy="46"
            r="11.5"
            fill="#dcf2e1"
            stroke="#1b5e3c"
            strokeWidth="3"
          />
          <path
            d="m41.8 46.2 3.6 3.6 7-7.4"
            fill="none"
            stroke="#1b5e3c"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'passportSlow':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 48 48"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            cx="24"
            cy="24"
            r="17"
            fill="#ffffff"
            stroke="#1f2933"
            strokeWidth="2.8"
          />
          <path
            d="M24 14v10l7 5"
            fill="none"
            stroke="#1b5e3c"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'passportOneQuestion':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 48 48"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="6"
            y="8"
            width="36"
            height="26"
            rx="8"
            fill="#ffffff"
            stroke="#1f2933"
            strokeWidth="2.8"
          />
          <path
            d="M16 34l-3 7 9-7"
            fill="#ffffff"
            stroke="#1f2933"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path
            d="M20 16l3.5-2.2V28"
            fill="none"
            stroke="#b45309"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M30 16.5a3.2 3.2 0 0 1 6.2 1c0 2-3 2.6-3 4.5"
            fill="none"
            stroke="#1f2933"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <circle cx="33.2" cy="26.8" r="1.7" fill="#1f2933" />
        </svg>
      );
    case 'passportPointCard':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 48 48"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="8"
            y="6"
            width="26"
            height="22"
            rx="4"
            fill="#ffffff"
            stroke="#1f2933"
            strokeWidth="2.8"
          />
          <circle
            cx="16"
            cy="14"
            r="3"
            fill="#fce4f0"
            stroke="#9d174d"
            strokeWidth="2.2"
          />
          <path
            d="M11 24l6-6 5 4 4-3 5 5"
            fill="none"
            stroke="#1f2933"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M26 24v12c0 3 2 5 5 5h5c3 0 5-2 5-5v-6a2.5 2.5 0 0 0-5 0v-2a2.5 2.5 0 0 0-5 0v-4a2.5 2.5 0 0 0-5 0Z"
            fill="#fde8d0"
            stroke="#1f2933"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'passportConfirm':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 48 48"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M37 22a13 13 0 0 0-22.4-9L11 16.5M11 10v7h7"
            fill="none"
            stroke="#5b21b6"
            strokeWidth="3.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M11 26a13 13 0 0 0 22.4 9L37 31.5M37 38v-7h-7"
            fill="none"
            stroke="#1f2933"
            strokeWidth="3.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="m19 24.5 3.6 3.6 7-7.4"
            fill="none"
            stroke="#1b5e3c"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'passportWrite':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 48 48"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="8"
            y="8"
            width="24"
            height="32"
            rx="4"
            fill="#ffffff"
            stroke="#1f2933"
            strokeWidth="2.8"
          />
          <path
            d="M13 17h14M13 25h10"
            fill="none"
            stroke="#1f2933"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
          <path
            d="M28 33l10-14 4 3-10 14-5 1 1-4Z"
            fill="#faf3c0"
            stroke="#1f2933"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'passportQuiet':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 48 48"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            cx="24"
            cy="24"
            r="17"
            fill="#ffffff"
            stroke="#1f2933"
            strokeWidth="2.8"
          />
          <path
            d="M24 14v20M17 19v10M31 20v8"
            fill="none"
            stroke="#1a4f8a"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'privacyLock':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="4"
            y="11"
            width="16"
            height="10"
            rx="2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          />
          <path
            d="M8 11V7a4 4 0 0 1 8 0v4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="12" cy="16" r="1.5" fill="currentColor" />
        </svg>
      );
    case 'privacyUnlock':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            x="4"
            y="11"
            width="16"
            height="10"
            rx="2.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
          />
          <path
            d="M8 11V7a4 4 0 0 1 7.5-1.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <circle cx="12" cy="16" r="1.5" fill="currentColor" />
        </svg>
      );
    case 'shieldLocal':
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M12 21s7-3.6 7-9.5V5.2L12 2.5 5 5.2v6.3C5 17.4 12 21 12 21Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="m9 12 2.1 2.1 4.2-4.4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'info':
    default:
      return (
        <svg
          className={className}
          style={style}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            cx="12"
            cy="12"
            r="9.5"
            fill="currentColor"
            opacity="0.2"
          />
          <path
            d="M12 10.5v5.5M12 7.5v.5"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}

ExpressImeIcon.propTypes = {
  kind: PropTypes.string.isRequired,
  className: PropTypes.string,
  size: PropTypes.number
};

ExpressImeIcon.defaultProps = {
  className: 'ExpressImeIcon',
  size: undefined
};
