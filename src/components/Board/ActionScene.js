import React from 'react';
import PropTypes from 'prop-types';

const ink = '#183e54';
const green = '#00745b';
const red = '#b51f36';

function Picture() {
  return <g stroke={ink} strokeWidth="3">
    <rect x="4" y="8" width="55" height="46" rx="7" fill="#e4f6ff" />
    <circle cx="45" cy="20" r="6" fill="#ffbf42" stroke="none" />
    <path d="M9 43l16-19 11 13 6-5 12 14H9z" fill="#32a88b" />
  </g>;
}

function Tap() {
  return <g>
    <Picture />
    <circle cx="31" cy="34" r="10" fill="none" stroke="#fff" strokeWidth="4" />
    <path d="M36 68L20 51q-3-7 5-6l5 4-3-14q0-8 7-4l5 12q20-4 19 10l-2 15z" fill="#ffd19c" stroke={ink} strokeWidth="3" />
  </g>;
}

function Sound() {
  return <g fill="currentColor">
    <path d="M5 25h13L38 9v54L18 47H5z" />
    <path d="M47 25q11 11 0 22M56 15q20 21 0 42" fill="none" stroke="currentColor" strokeWidth="6" />
  </g>;
}

function Next() {
  return <path d="M67 35h22m-9-10 10 10-10 10" stroke="currentColor" fill="none" strokeWidth="5" />;
}

function Scene({ kind }) {
  switch (kind) {
    case 'tap':
      return <Tap />;
    case 'express':
      return <><Tap /><Next /><g transform="translate(96 0)"><Sound /></g></>;
    case 'simple':
      return <>
        {[3, 58, 113].map((x, i) => <rect key={x} x={x} y="8" width="48" height="55" rx="8"
          fill={i === 1 ? '#c7f8e5' : '#fff'} stroke={i === 1 ? green : ink} strokeWidth="3" />)}
        <path d="M12 18h8v13h21q0 10-9 12l3 7H19l2-9q-5-3-5-8h-4z" fill="#cdeaff" stroke={ink} strokeWidth="3" />
        <path d="M69 34l10 10 16-20" fill="none" stroke={green} strokeWidth="7" />
        <path d="M140 19a16 16 0 1011 25q-21 1-11-25" fill="#ffbc34" stroke={ink} strokeWidth="3" />
      </>;
    case 'receive':
      return <>
        <rect x="6" y="3" width="52" height="66" rx="8" fill={ink} />
        <g transform="translate(7 4) scale(.8)"><Picture /></g>
        <path d="M27 59h10" stroke="white" strokeWidth="4" />
        <path d="M71 27q9 9 0 18m11-29q18 20 0 40" fill="none" stroke="#1677c5" strokeWidth="5" />
        <path d="M106 30c0-39 65-33 46 7-4 8-13 10-15 19-4 17-27 14-26-3" stroke={ink} strokeWidth="5" fill="#ffdab8" />
        <path d="M117 29c1-22 32-13 19 3l-11 11" stroke={ink} strokeWidth="5" fill="none" />
      </>;
    case 'voice':
      return <>
        <rect x="18" y="4" width="25" height="39" rx="13" fill="currentColor" />
        <path d="M8 31a22 22 0 0045 0M31 54v11m-12 0h24" fill="none" stroke="currentColor" strokeWidth="5" />
        <Next /><g transform="translate(98 5)"><Picture /></g>
      </>;
    case 'help':
      return <g stroke="currentColor" strokeWidth="5" fill="none">
        <path d="M14 52c14-12 0-38 22-38s8 26 22 38z" fill="currentColor" />
        <path d="M36 9V6M30 61q6 9 12 0M12 13Q4 20 5 33M60 13q8 7 7 20" />
      </g>;
    case 'enter':
      return <path d="M30 14V6h30v60H30v-8M6 36h39L33 24m12 12L33 48" fill="none" stroke="currentColor" strokeWidth="6" />;
    case 'stop':
      return <><circle cx="36" cy="36" r="32" fill={red} stroke="white" strokeWidth="4" />
        <path d="M23 23l26 26M23 49l26-26" stroke="white" strokeWidth="8" /></>;
    case 'undo':
      return <path d="M32 6L3 32l29 24V41q24-2 36 22Q66 26 32 24z" fill="currentColor" />;
    case 'grid':
      return [0,1,2,3,4,5,6,7,8].map(i => <rect key={i} x={4+i%3*23} y={4+Math.floor(i/3)*23} width="18" height="18" rx="4" fill="currentColor" opacity={i%2 ? .72 : 1} />);
    case 'web':
      return <>
        <rect x="5" y="3" width="58" height="66" rx="8" stroke={ink} strokeWidth="3" fill="white" />
        {[37,46,55].map(x => <circle key={x} cx={x} cy="14" r="3.3" fill={ink} />)}
        <path d="M14 56Q16 30 49 24l-8 14m8-14-16-2" fill="none" stroke="#db6100" strokeWidth="6" />
        <Next />
        <g transform="translate(99 0)" stroke="#135f9d" strokeWidth="3">
          <circle cx="36" cy="36" r="30" fill="#daefff" />
          <ellipse cx="36" cy="36" rx="13" ry="30" fill="none" />
          <path d="M6 36h60M12 19h48M12 53h48" />
        </g>
        <g transform="translate(110 0)"><Next /></g>
        <g transform="translate(207 0)"><Sound /></g>
        <rect x="270" y="43" width="27" height="23" rx="4" fill="#ffbf42" stroke={ink} strokeWidth="3" />
        <path d="M276 42v-9a9 9 0 0118 0" fill="none" stroke={ink} strokeWidth="4" />
      </>;
    default:
      return <Sound />;
  }
}

export default function ActionScene({ kind, width, className }) {
  const span = kind === 'web' ? 302 : ['express','simple','receive','voice'].includes(kind) ? 164 : 72;
  return <svg className={className} viewBox={`0 0 ${span} 72`} style={{ width, height: width * 72 / span, flexShrink: 0 }}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <Scene kind={kind} />
  </svg>;
}

Scene.propTypes = { kind: PropTypes.string.isRequired };
ActionScene.propTypes = { ...Scene.propTypes, width: PropTypes.number.isRequired, className: PropTypes.string };
