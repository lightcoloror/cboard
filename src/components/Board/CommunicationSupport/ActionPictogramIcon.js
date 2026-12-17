import React from 'react';

// Decorative pictures supplement, rather than replace, the button label.
export default function ActionPictogramIcon({ kind, size = 28 }) {
  const card = <><rect x="38" y="9" width="20" height="22" rx="3" fill="#fff" stroke="#245d8b" strokeWidth="2"/><circle cx="44" cy="15" r="3" fill="#f5b73c"/><path d="M40 28l6-7 4 4 3-3 4 6z" fill="#59ae78"/></>;
  const arrow = <path d="M29 20h7m-3-3 3 3-3 3" fill="none" stroke="#263d54" strokeWidth="2.5" strokeLinecap="round"/>;
  const mic = <><circle cx="15" cy="20" r="14" fill="#c6e8f6"/><rect x="11" y="7" width="8" height="17" rx="4" fill="#166bb0"/><path d="M7 18c0 11 16 11 16 0M15 29v4m-5 0h10" fill="none" stroke="#125383" strokeWidth="2.5" strokeLinecap="round"/></>;
  let art;
  switch (kind) {
    case 'receive': case 'voice': art = <>{mic}{arrow}{card}</>; break;
    case 'express': art = <><rect x="2" y="6" width="22" height="24" rx="3" fill="#ffe6a1" stroke="#aa6b21" strokeWidth="2"/><circle cx="9" cy="12" r="3" fill="#ec8d3b"/><path d="M5 26l5-7 5 5 4-4 3 6" fill="#4eaa76"/><path d="M15 34V20c0-3 4-3 4 0v4l2-2c2-1 5 1 4 4l-3 8" fill="#eeb587" stroke="#8c5538" strokeWidth="2"/>{arrow}<path d="M40 16h6l8-6v21l-8-6h-6z" fill="#276fb0"/><path d="M56 16q6 5 0 10" fill="none" stroke="#e28b21" strokeWidth="3"/></>; break;
    case 'stop': art = <><circle cx="20" cy="20" r="16" fill="#ffe1df" stroke="#c93434" strokeWidth="3"/><rect x="12" y="12" width="16" height="16" rx="2" fill="#c93434"/><path d="M41 13q6 7 0 14m7-19q10 12 0 24" fill="none" stroke="#e75656" strokeWidth="3"/></>; break;
    case 'keyboard': art = <><rect x="3" y="13" width="35" height="20" rx="4" fill="#417cb3"/><path d="M9 19h4m4 0h4m4 0h4m-20 5h4m4 0h4m4 0h4m-17 5h15" stroke="white" strokeWidth="2.5"/><path d="M40 6h18v15H48l-5 5v-5h-3z" fill="#ffe0a3" stroke="#9f6c25" strokeWidth="2"/></>; break;
    case 'generate': art = <><rect x="2" y="8" width="21" height="25" rx="3" fill="#fff1cc" stroke="#b77a25" strokeWidth="2"/><path d="M6 14h13M6 19h13M6 24h10" stroke="#a66425" strokeWidth="2"/>{arrow}{card}</>; break;
    case 'tools': art = <><rect x="7" y="13" width="42" height="23" rx="4" fill="#e4a33b" stroke="#8e591e" strokeWidth="2"/><path d="M19 13V8h18v5" fill="none" stroke="#8e591e" strokeWidth="3"/><path d="M23 20l9 9m-8-11 4 4-3 3-4-4m10 7 3 3" stroke="#45566a" strokeWidth="3" strokeLinecap="round"/></>; break;
    case 'care': art = <><rect x="7" y="12" width="42" height="24" rx="4" fill="#d93c42"/><path d="M19 12V8h18v4" fill="none" stroke="#9b2730" strokeWidth="3"/><path d="M25 17h6v5h5v6h-5v5h-5v-5h-5v-6h5z" fill="white"/></>; break;
    case 'edit': art = <>{card}<path d="M7 29L24 12l6 6L13 35l-8 2z" fill="#f5bf42" stroke="#9b6321" strokeWidth="2"/></>; break;
    case 'confirm': art = <><circle cx="22" cy="20" r="16" fill="#d7f2dc" stroke="#24844a" strokeWidth="3"/><path d="M13 20l6 6 12-13" fill="none" stroke="#168044" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/></>; break;
    case 'fullscreen': art = <><rect x="12" y="8" width="36" height="25" rx="2" fill="#d7effb"/><path d="M8 16V5h11M45 5h11v11M8 25v11h11m26 0h11V25" fill="none" stroke="#2479ae" strokeWidth="4"/></>; break;
    case 'sound': art = <><path d="M7 14h9l11-8v28l-11-8H7z" fill="#286fa9"/><path d="M33 13q8 7 0 14m6-20q14 13 0 26" fill="none" stroke="#ee9a32" strokeWidth="3"/></>; break;
    case 'copy': art = <><rect x="12" y="5" width="24" height="29" rx="2" fill="#a9d8f2" stroke="#246a9e" strokeWidth="2"/><rect x="20" y="10" width="24" height="29" rx="2" fill="#fff3cf" stroke="#b97a26" strokeWidth="2"/><path d="M24 18h16m-16 5h16m-16 5h12" stroke="#946c3d" strokeWidth="2"/></>; break;
    default: art = <>{card}</>;
  }
  return <svg className="ActionPictogramIcon" width={size * 1.5} height={size} viewBox="0 0 62 40" aria-hidden="true" focusable="false">{art}</svg>;
}
