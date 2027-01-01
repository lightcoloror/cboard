import React from 'react';

export default function ReceiverEmptyAnimation() {
  return (
    <div className="tyj-rx-empty-anim" role="img" aria-label="左边的人说话，图卡依次出现，右边的人指着水杯，微笑点头">
      <svg viewBox="0 0 360 168" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <style>{`
          @keyframes rxSay {0%,30%,100%{opacity:1}40%,90%{opacity:.12}}
          @keyframes rxPop {0%,18%{transform:translateY(14px);opacity:0}32%,96%{transform:none;opacity:1}}
          @keyframes rxPoint {0%,42%{transform:translate(78px,38px)}60%,90%{transform:none}}
          @keyframes rxYes {0%,61%{opacity:0}68%,93%{opacity:1}}
          @keyframes rxNod {70%,88%{transform:none}79%{transform:translateY(6px) rotate(-8deg)}}
          @keyframes rxTap {0%,58%{opacity:0;transform:scale(.3)}62%{opacity:1}74%,100%{opacity:0;transform:scale(1.6)}}
          @media (prefers-reduced-motion:no-preference) {
            .tyj-rx-empty-anim [data-motion] {animation:var(--motion) 5s ease-in-out infinite both;transform-box:fill-box;transform-origin:center}
          }
        `}</style>
        <path fill="#4589bc" d="M0 149Q0 95 30 95T65 149Z"/>
        <circle cx="30" cy="70" r="26" fill="#fcc89e"/>
        <path fill="#263b52" d="M5 82Q-4 37 33 43Q51 44 56 57L29 54L12 81Z"/>
        <circle cx="44" cy="66" r="3" fill="#263b52"/>
        <ellipse cx="49" cy="80" rx="4" ry="5" fill="#943e33"/>
        <path data-motion="" style={{'--motion':'rxSay'}} stroke="#2589bc" strokeWidth="4" d="M63 74q5 6 0 12M70 68q10 12 0 24M78 62q15 18 0 36"/>
        {['#ffe4b7','#d5f2ff','#ddf6dc'].map((color,i)=>(
          <g key={color} transform={`translate(${99+i*57} 45)`}>
            <g data-motion="" style={{'--motion':'rxPop',animationDelay:i*.32+'s'}}>
              <rect width="52" height="65" rx="10" fill={color} stroke="#628995"/>
              {i===0 ? <path d="M9 36Q26 -12 43 36Z M26 36v12q-1 11-9 3" fill="#f89c40" stroke="#905225" strokeWidth="3"/>
                : i===1 ? <><path d="M12 17h28l-4 33H16Z" fill="white" stroke="#236395" strokeWidth="3"/><path d="M16 29q6 5 20 0l-3 18H19Z" fill="#389ddc"/></>
                : <><circle cx="26" cy="36" r="15" fill="#da5945"/><path d="M26 21Q28 8 40 12Q37 22 26 21" fill="#398754"/></>}
            </g>
          </g>
        ))}
        <path fill="#168879" d="M280 151Q284 96 318 96T360 151Z"/>
        <g data-motion="" style={{'--motion':'rxNod'}}>
          <circle cx="318" cy="68" r="28" fill="#f6bc88"/>
          <path d="M290 58Q302 26 333 43Q357 51 342 88L328 63L313 52Z" fill="#455566"/>
          <path d="M300 68h1m13 0h1" stroke="#263b52" strokeWidth="6"/>
          <path data-motion="" style={{'--motion':'rxYes'}} d="M301 80q7 8 15 0" stroke="#943e33" strokeWidth="3"/>
        </g>
        <g data-motion="" style={{'--motion':'rxPoint'}}>
          <path d="M308 130L243 140L215 118" stroke="#f6bc88" strokeWidth="18"/>
          <path d="M224 120L206 102L199 108L182 92" stroke="#f6bc88" strokeWidth="10"/>
          <circle cx="211" cy="116" r="14" fill="#f6bc88"/>
        </g>
        <circle data-motion="" style={{'--motion':'rxTap'}} cx="182" cy="92" r="14" stroke="#147d57" strokeWidth="3"/>
        <g data-motion="" style={{'--motion':'rxYes'}}><circle cx="207" cy="40" r="15" fill="#158453"/><path d="M200 40l5 5 9-11" stroke="white" strokeWidth="4"/></g>
      </svg>
    </div>
  );
}
