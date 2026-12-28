import React from 'react';
import { TapHand } from './GuideArt';

function Phone({ menu }) {
  return (
    <div className="BrowserSteps__phone" aria-hidden="true">
      <svg viewBox="0 0 150 245" fill="none" stroke="#133449" strokeWidth="4"
        strokeLinecap="round" strokeLinejoin="round" focusable="false">
        <rect x="7" y="3" width="136" height="238" rx="19" fill="#153547" />
        <rect x="13" y="10" width="124" height="222" rx="14" fill="white" stroke="none" />
        <path d="M15 46h120" stroke="#b4cbd2" />
        <path d="M34 22l-8 8 8 8" />
        <path d="M53 224h44" />
        {!menu && <rect x="79" y="13" width="55" height="31" rx="14" fill="#ffdb71" />}
        {[93,106,119].map(x => <circle key={x} cx={x} cy="29" r="4" fill="#143042" stroke="none"/>)}
        <g fill="#c7e7da" stroke="#376055" strokeWidth="2">
          {[0,1,2,3,4,5].map(i => <rect key={i} x={20 + (i % 2) * 58}
            y={56 + Math.floor(i / 2) * 54} width="51" height="48" rx="6" />)}
        </g>
        <path d="M31 80l9 10 19-23m34 3 25 22m-25 0 25-22" strokeWidth="6"/>
        <path d="M29 142l11-17 10 12 6-6 8 11z" fill="#007453" />
        <circle cx="54" cy="121" r="5" fill="#e79122" stroke="none" />
        <path d="M87 122h10l11-9v33l-11-10H87z" fill="#153547" />
        <path d="M116 120q10 9 0 18" />
        {menu ? <>
          <rect x="14" y="99" width="122" height="116" rx="10" fill="#fff" stroke="#234154" strokeWidth="2" />
          <path d="M64 108h23" stroke="#9bb2b8" />
          <circle cx="42" cy="138" r="16" fill="#dde6ec" stroke="none"/>
          <path d="M35 143l13-11m-9 0h9v9" />
          <circle cx="42" cy="184" r="16" fill="#dde6ec" stroke="none"/>
          <path d="M35 184h14m-7-7v14" />
          <circle cx="96" cy="149" r="30" fill="#ffdb71" stroke="#133449"/>
          <circle cx="96" cy="149" r="22" fill="#137ec1" stroke="white" strokeWidth="2"/>
          <path d="M82 163l10-18 18-10-9 19z" fill="white" stroke="none"/>
          <path d="M92 145l18-10-9 19z" fill="#d5241e" stroke="none"/>
        </> : <path d="M39 182Q34 70 74 48l-4 19m4-19-19 2" stroke="#005243" strokeWidth="8"/>}
      </svg>
      <TapHand />
    </div>
  );
}

export default function BrowserSteps() {
  return (
    <div className="BrowserSteps" aria-hidden="true">
      <Phone />
      <svg viewBox="0 0 36 44" fill="#003b33" focusable="false">
        <path d="M1 15h14V2l20 20-20 20V29H1z" />
      </svg>
      <Phone menu />
    </div>
  );
}
