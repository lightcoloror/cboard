import React from 'react';
import PropTypes from 'prop-types';

// The pad of the index finger stays on the target. No glyphs or pointer events.
export function TapHand({ demo = false }) {
  return (
    <svg viewBox="0 0 102 126" aria-hidden="true" focusable="false"
      className={'GuideHand' + (demo ? ' GuideHand--demo' : '')}
      strokeLinecap="round" strokeLinejoin="round">
      <g fill="none" stroke="#fff" strokeWidth="10">
        <circle cx="25" cy="25" r="18" />
      </g>
      <circle cx="25" cy="25" r="18" stroke="#073d37" strokeWidth="5" fill="#ffe293" />
      <path d="M43 121l-6-13C24 102 12 88 5 74c-4-9 4-15 11-11l13 12-12-45c-4-15 12-18 16-5l10 29c-2-10 11-14 16-5 2-9 14-9 17-1 6-5 13-2 15 5 7 19 11 32 4 50l2 10" fill="#fff" stroke="#fff" strokeWidth="9" />
      <path d="M43 121l-6-13C24 102 12 88 5 74c-4-9 4-15 11-11l13 12-12-45c-4-15 12-18 16-5l10 29c-2-10 11-14 16-5 2-9 14-9 17-1 6-5 13-2 15 5 7 19 11 32 4 50l2 10" fill="#f3b17c" stroke="#322621" strokeWidth="4" />
      <path d="M41 104Q17 89 8 71q-2-9 8-4l16 14-11-51q-2-12 8-7l13 43c0-16 1-20 12-17l6 16q-4-27 12-17l5 16q-2-21 10-12 12 33-5 44z" fill="#ffd3a5" />
      <path d="M43 54l3 15m13-20 5 16m12-17 4 14M29 75q11 7 10 16" stroke="#6f442f" strokeWidth="3" fill="none" />
      <path d="M25 27l4 14M12 69l8 7" stroke="#ffebca" strokeWidth="5" />
      <path d="M37 110l58-11 3 15-54 10z" fill="#227aab" stroke="#163448" strokeWidth="4" />
      <circle cx="85" cy="108" r="3.5" fill="white" />
    </svg>
  );
}
TapHand.propTypes = { demo: PropTypes.bool };

export function FamilyIcon() {
  return (
    <svg viewBox="0 0 84 62" width="66" height="48" aria-hidden="true" focusable="false"
      stroke="#142f42" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
      <path fill="#68bcbe" d="M3 59v-7a18 18 0 0 1 36-3l4 10z" />
      <circle cx="21" cy="21" r="15" fill="#ffdbad" />
      <path d="M6 23Q2 2 19 2q17-1 18 16L22 9Q17 18 6 18Z" fill="#25384d" />
      <path d="M19 21h.1m9-1h.1m-8 8q4 3 8-1" fill="none" />
      <path d="M47 59q0-22 16-22t17 22z" fill="#f7bc4e" />
      <circle cx="63" cy="24" r="15" fill="#ffd2a2" />
      <path d="M48 22q-2-15 8-14 10-9 18 2 8 2 4 16l-7-8q-14 4-18-3z" fill="#e0e6ee" />
      <g fill="#fff" strokeWidth="2"><circle cx="56" cy="25" r="4"/><circle cx="68" cy="25" r="4"/><path d="M60 25h4m-7 8q4 2 8-1"/></g>
      <rect x="29" y="38" width="25" height="22" rx="3" fill="#fff" />
      <path d="M33 55l7-10 5 7 5-3v6z" stroke="none" fill="#00765f" />
      <path d="M17 51l13 4 9-7" strokeWidth="6" stroke="#142f42" fill="none"/>
      <path d="M17 51l13 4 9-7" strokeWidth="3" stroke="#ffdbad" fill="none"/>
    </svg>
  );
}
