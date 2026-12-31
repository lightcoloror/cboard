import React from 'react';

// Inline scenes also work when the original image and image cache fail.
const face = <><circle cx="24" cy="23" r="16" fill="#fff7ed" />
  <path d="M18 20h.1m11.9 0h.1" strokeWidth="3.5" /></>;
const people = <><circle cx="13" cy="18" r="5" fill="#e3f2ee" />
  <circle cx="29" cy="13" r="7" fill="#edf4fb" />
  <path d="M4 39v-5a9 9 0 0118 0v5zm14 0V32a11 11 0 0122 0v7z" fill="#e3f2ee" /></>;
const glass = <>
  <path d="M9 17h23l-4 25H13z" fill="#edf4fb" />
  <path d="M12 27c4-5 10 5 18 0l-2 15H13z" fill="#60a5fa" stroke="#12497a" />
</>;
const question = <path d="M34 9a5 5 0 1110 0c0 4-5 4-5 8m0 5h.1"
  stroke="#12497a" strokeWidth="3" />;
const signal = <path d="M41 5l4-2m-3 8h5m-6 6l4 2" stroke="#146152" />;

export const patientScenes = {
  help: <path d="M14 43l-9-14c-3-5 2-8 5-4l5 6V12a3 3 0 016 0v11-16a3 3 0 016 0v16-13a3 3 0 016 0v13-8a3 3 0 016 0v14c0 6-3 11-6 14z"
    fill="#fff7ed" />,
  pain: <><path d="M8 39c2-8 8-13 16-13s14 5 16 13M16 12a8 8 0 1116 0"
    fill="#edf4fb" /><path d="M27 12L16 29h9l-4 13 15-20h-10z" fill="#f1a200" stroke="#b91c1c" /></>,
  doctor: <><circle cx="17" cy="14" r="8" fill="#fff7ed" />
    <path d="M4 40V33a13 13 0 0126 0v7zM12 25l5 12 5-12" fill="#edf4fb" />
    <path d="M36 19v15m-7-7h14" stroke="#b91c1c" strokeWidth="4" />{signal}</>,
  scared: <>{face}<path d="M15 17l5-3m8 0 5 3" />
    <ellipse cx="24" cy="30" rx="4" ry="5" fill="#b91c1c" /><path d="M6 7L3 3m39 4 3-4" /></>,
  uncomfortable: <>{face}<path d="M14 17l5 1m10 0 5-1M17 31c2-4 4-4 7-2s5 2 7-2" />
    <path d="M39 6q5 7 0 10-5-3 0-10z" fill="#edf4fb" stroke="#12497a" /></>,
  quiet: <>{face}<path d="M19 26c3-2 7-2 10 0" />
    <path d="M21 42V25a3 3 0 016 0v9h6v8" fill="#fff7ed" /></>,
  water: <><path d="M4 34c0-5 5-9 10-9v-3a10 10 0 0118-6l2 5h-5v4l-7 3v14H4z" fill="#fff7ed" />
    <path d="M24 17h.1" strokeWidth="3" />
    <g transform="translate(28 0) rotate(28) scale(.55)">{glass}</g>
    <path d="M33 7q5 5 4 7" stroke="#12497a" /></>,
  wantWater: <><g transform="translate(19 -4) scale(.8)">{glass}</g>
    <path d="M4 42V29l6-4 9-2c4-1 6 4 2 6l-5 2 12-1c5 0 6 5 1 6l-16 6z" fill="#fff7ed" />
    <path d="M9 17l6-6m-1 0h4v4" stroke="#146152" /></>,
  toilet: <><path d="M5 7h13v18h22c0 8-5 13-14 14v4H12v-7c-4-2-7-6-7-11z" fill="#edf4fb" />
    <path d="M5 25h13m-9-13h4m7 8h21" stroke="#12497a" /></>,
  family: people,
  callFamily: <>{people}{signal}</>,
  breath: <><path d="M23 5v15m2-15v15M23 18C12 8 6 17 4 32c-1 10 13 9 18 4V23m3-5c11-10 17-1 19 14 1 10-13 9-18 4V23"
    fill="#fee2e2" /><path d="M9 34l6-11h7l5 7 5-5h7" stroke="#b91c1c" strokeWidth="3" /></>,
  explain: <>{people}{question}<path d="M4 7h16" stroke="#146152" strokeDasharray="2 4" /></>,
  question: <><path d="M24 5c-11 0-19 7-19 16s8 15 15 15l8 7v-7c9-1 15-7 15-15S35 5 24 5z" fill="#edf4fb" />
    <path d="M18 17a6 6 0 1111 4c-2 2-5 2-5 6m0 5h.1" stroke="#12497a" strokeWidth="3" /></>,
  confused: <><circle cx="19" cy="28" r="14" fill="#fff7ed" />
    <path d="M11 25l4-2m7 0 4 2m-11 10q4-7 8 0" />{question}</>,
  negative: <><circle cx="24" cy="24" r="18" fill="#fef2f2" stroke="#b91c1c" strokeWidth="3" />
    <path d="M12 36l24-24" stroke="#b91c1c" strokeWidth="4" /></>,
  lack: <><path d="M7 18l8-9h18l8 9-7 18H14zM7 18h34" fill="#edf4fb" />
    <path d="M18 25h12" stroke="#b91c1c" strokeWidth="4" />
    <path d="M19 41h10" strokeDasharray="2 5" /></>,
  unable: <><path d="M5 30l5-7 7 3 8-10c3-3 6 1 4 4l-9 14-7 2-8-2z" fill="#fff7ed" />
    <path d="M33 12l8 8m0-8l-8 8M4 41h40" stroke="#b91c1c" strokeWidth="4" /></>,
  expressRole: <><path d="M4 7h23v24H4z" fill="#edf4fb" />
    <path d="M9 22l5-6 6 6M21 42V22c0-4 5-4 5 0v8h6c4 0 6 3 6 6v6z" fill="#fff7ed" />
    <path d="M33 12h4l4-4v15l-4-4h-4zm12 0 2-3m-2 9 2 3" stroke="#146152" /></>,
  receiveRole: <>{people}<path d="M2 3h20v7h-9l-4 4v-4H2z" fill="#edf4fb" />
    <path d="M32 25h13v16H32zM35 36l4-6 3 6" fill="#fff7ed" /></>,
  emergencyCall: <><path d="M7 7l7-3 7 11-5 5c3 5 7 9 12 12l5-5 11 7-3 7C21 47 1 27 7 7z" fill="#edf4fb" />
    <path d="M34 4v14m-7-7h14" stroke="#b91c1c" strokeWidth="3" /></>,
  custom: <><rect x="5" y="13" width="26" height="20" rx="4" fill="#edf4fb" />
    <path d="M31 19h8l4 6v8H31z" fill="#fee2e2" />
    <circle cx="14" cy="35" r="4" fill="#fff" />
    <circle cx="35" cy="35" r="4" fill="#fff" />
    <path d="M18 18v10m-5-5h10" stroke="#b91c1c" strokeWidth="3.2" />
    <path d="M15 9h6" stroke="#b91c1c" strokeWidth="3" /></>
};
