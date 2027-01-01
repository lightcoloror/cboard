import React from 'react';
import PropTypes from 'prop-types';
import { patientScenes } from './PatientScenes';

const BASE_PROPS = {
  'aria-hidden': 'true',
  focusable: 'false'
};

export function PatientVisualIcon({ kind, size = 20, className = '' }) {
  const cls = `PatientVisualIcon ${className}`.trim();
  const common = {
    ...BASE_PROPS,
    className: cls,
    'data-patient-icon': kind,
    width: size,
    height: size,
    viewBox: '0 0 24 24'
  };

  if (Object.prototype.hasOwnProperty.call(patientScenes, kind)) {
    return <svg {...common} viewBox={kind === 'breath' ? '0 0 128 128' : '0 0 48 48'}
      fill="none" stroke="#283d37"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      {patientScenes[kind]}
    </svg>;
  }

  switch (kind) {
    case 'textCard':
      return (
        <svg {...common} viewBox="0 0 48 48">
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
    case 'sos':
      return (
        <svg {...common}>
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
            stroke="#ffffff"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'stop':
      return (
        <svg {...common}>
          <rect x="5" y="5" width="14" height="14" rx="2.5" fill="currentColor" />
        </svg>
      );
    case 'speak':
      return (
        <svg {...common}>
          <path d="M4 9h4.5L14 4.5v15L8.5 15H4z" fill="currentColor" />
          <path
            d="M17.5 8.5a5 5 0 010 7M20 5.5a9 9 0 010 13"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'silentScreen':
      return (
        <svg {...common}>
          <path d="M3 9h4l4.5-4v14L7 15H3z" fill="currentColor" opacity="0.35" />
          <path
            d="M15 9l6 6M21 9l-6 6"
            stroke="#b91c1c"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'back':
      return (
        <svg {...common}>
          <path
            d="M15 5l-7 7 7 7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'gridAll':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="8" height="8" rx="2" fill="currentColor" />
          <rect
            x="13"
            y="3"
            width="8"
            height="8"
            rx="2"
            fill="currentColor"
            opacity="0.6"
          />
          <rect
            x="3"
            y="13"
            width="8"
            height="8"
            rx="2"
            fill="currentColor"
            opacity="0.6"
          />
          <rect
            x="13"
            y="13"
            width="8"
            height="8"
            rx="2"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      );
    case 'singleZoom':
      return (
        <svg {...common}>
          <rect
            x="4"
            y="4"
            width="16"
            height="16"
            rx="3.5"
            fill="currentColor"
            opacity="0.18"
            stroke="currentColor"
            strokeWidth="2.2"
          />
          <circle cx="12" cy="11" r="2.8" fill="currentColor" />
          <path
            d="M7.5 17c1.2-2.2 2.8-3 4.5-3s3.3.8 4.5 3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'clarify':
      return (
        <svg {...common}>
          <circle
            cx="8.5"
            cy="9"
            r="3"
            fill="#dbeafe"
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
            fill="#e3f2ee"
            stroke="#146152"
            strokeWidth="1.9"
          />
          <path
            d="M13 18c.4-2.3 1.9-3.7 4-3.7 2 0 3.5 1.4 3.5 3.7"
            fill="none"
            stroke="#146152"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'flip':
      return (
        <svg {...common}>
          <path
            d="M7 5v14m0 0l-3-3m3 3l3-3M17 19V5m0 0l-3 3m3-3l3 3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'pin':
      return (
        <svg {...common}>
          <path
            d="M12 21s-6-5.2-6-10a6 6 0 1112 0c0 4.8-6 10-6 10z"
            fill="currentColor"
            opacity="0.22"
            stroke="currentColor"
            strokeWidth="2.1"
          />
          <circle cx="12" cy="11" r="2.2" fill="currentColor" />
        </svg>
      );
    case 'questionBadge':
      return (
        <svg {...common}>
          <circle
            cx="12"
            cy="12"
            r="9.5"
            fill="#ffffff"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M9.8 9.2a2.2 2.2 0 113.5 1.8c-.9.6-1.3 1-1.3 2M12 16.5v.3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'yes':
      return (
        <svg {...common}>
          <circle
            cx="12"
            cy="12"
            r="9.5"
            fill="currentColor"
            opacity="0.16"
            stroke="currentColor"
            strokeWidth="2.2"
          />
          <path
            d="M7.5 12.5l3 3 6-6.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'no':
      return (
        <svg {...common}>
          <circle
            cx="12"
            cy="12"
            r="9.5"
            fill="#ffffff"
            stroke="currentColor"
            strokeWidth="2.2"
          />
          <path
            d="M8.5 8.5l7 7M15.5 8.5l-7 7"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'swap':
      return (
        <svg {...common}>
          <path
            d="M5 9h12m0 0l-3-3m3 3l-3 3M19 15H7m0 0l3-3m-3 3l3 3"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'repeat':
      return (
        <svg {...common}>
          <path
            d="M6.5 12a5.5 5.5 0 019.6-3.7l1.4 1.4M17.5 12a5.5 5.5 0 01-9.6 3.7l-1.4-1.4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M17.5 6v4h-4M6.5 18v-4h4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'overturn':
      return (
        <svg {...common}>
          <path
            d="M8 7H4v4M4.8 10A7.5 7.5 0 116 17"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'gestureNod':
      return (
        <svg {...common}>
          <circle
            cx="12"
            cy="11"
            r="6"
            fill="#e3f2ee"
            stroke="#146152"
            strokeWidth="1.9"
          />
          <path
            d="M12 2v3M12 19v3M9.5 11.5l1.8 1.8 3.5-3.5"
            fill="none"
            stroke="#146152"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'gestureShake':
      return (
        <svg {...common}>
          <circle
            cx="12"
            cy="12"
            r="6"
            fill="#fee2e2"
            stroke="#b91c1c"
            strokeWidth="1.9"
          />
          <path
            d="M2 12h3M19 12h3M9.5 9.5l5 5M14.5 9.5l-5 5"
            stroke="#b91c1c"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'gesturePoint':
      return (
        <svg {...common}>
          <rect
            x="3"
            y="4"
            width="11"
            height="10"
            rx="2.5"
            fill="#edf4fb"
            stroke="#12497a"
            strokeWidth="1.8"
          />
          <path
            d="M11 11v8l2-1.3 1.7 3 1.7-1-1.7-3 2.5-.5z"
            fill="#12497a"
          />
        </svg>
      );
    case 'lock':
      return (
        <svg {...common}>
          <rect
            x="5"
            y="10.5"
            width="14"
            height="10"
            rx="2.5"
            fill="#fff7ed"
            stroke="#b45309"
            strokeWidth="2"
          />
          <path
            d="M8 10.5V7.5a4 4 0 018 0v3"
            fill="none"
            stroke="#b45309"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'warn':
      return (
        <svg {...common}>
          <path
            d="M12 3L2.5 19.5h19L12 3z"
            fill="#fff7ed"
            stroke="#b45309"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M12 9.5v4.5M12 16.5v.5"
            stroke="#b45309"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'info':
      return (
        <svg {...common}>
          <circle
            cx="12"
            cy="12"
            r="9.5"
            fill="#edf4fb"
            stroke="#12497a"
            strokeWidth="2"
          />
          <path
            d="M12 10.5v5M12 7.5v.5"
            stroke="#12497a"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'mic':
      return (
        <svg {...common}>
          <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
          <path
            d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3M9 21h6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'cardsPair':
      return (
        <svg {...common}>
          <rect
            x="3"
            y="5"
            width="8"
            height="14"
            rx="2"
            fill="currentColor"
            opacity="0.28"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <rect
            x="13"
            y="5"
            width="8"
            height="14"
            rx="2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          />
        </svg>
      );
    case 'chevronUp':
      return (
        <svg {...common}>
          <path
            d="M6 15l6-6 6 6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'chevronDown':
      return (
        <svg {...common}>
          <path
            d="M6 9l6 6 6-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'eye':
      return (
        <svg {...common}>
          <path
            d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          />
          <circle cx="12" cy="12" r="3" fill="currentColor" />
        </svg>
      );
    case 'structure':
      return (
        <svg {...common}>
          <rect
            x="3"
            y="4"
            width="7"
            height="6"
            rx="1.5"
            fill="currentColor"
            opacity="0.24"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <rect
            x="14"
            y="4"
            width="7"
            height="6"
            rx="1.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <rect
            x="8.5"
            y="14"
            width="7"
            height="6"
            rx="1.5"
            fill="currentColor"
            opacity="0.24"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M10 7h4M12 10v4"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'brokenImage':
      return (
        <svg {...common} viewBox="0 0 48 48">
          <rect
            x="6"
            y="8"
            width="36"
            height="32"
            rx="6"
            fill="#fef2f2"
            stroke="#b91c1c"
            strokeWidth="2.5"
          />
          <path
            d="M10 34l9-9 6 6 6-7 7 10M16 14l16 20"
            fill="none"
            stroke="#b91c1c"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle
            cx="12"
            cy="12"
            r="9"
            fill="currentColor"
            opacity="0.18"
            stroke="currentColor"
            strokeWidth="2"
          />
        </svg>
      );
  }
}

PatientVisualIcon.propTypes = {
  kind: PropTypes.string.isRequired,
  size: PropTypes.number,
  className: PropTypes.string
};

export default PatientVisualIcon;
