import React from 'react';

function cards(count, columns, selected = -1) {
  return Array.from({length:count}, (_,i) => (
    <rect key={i} x={4 + (i % columns)*31} y={4 + Math.floor(i / columns)*22}
      width="25" height="17" rx="4" fill={i===selected ? '#ffcf84' : '#dbf2ec'}
      stroke={i===selected ? '#954404' : '#247968'} strokeWidth={i===selected ? 3 : 1.5} />
  ));
}

const previews = {
  display: ['字号与图卡同步放大', <>
    <path d="M10 28h22l-3 26H13Z M12 39h18" />
    <g className="PreviewZoom"><path d="M65 14h36l-5 41H70Z M68 31h30" />
      <text x="112" y="49" fontSize="36" fontWeight="700" fill="currentColor" stroke="none">字</text></g>
    <path d="M43 34h12l-6-6m6 6-6 6" />
  </>],
  operation: ['滑到目标，抬手选中', <>
    <g transform="translate(36 23)">{cards(3,3,2)}</g>
    <path d="M107 34l5 4 8-9" stroke="#954404" />
    <circle className="PreviewTouch" cx="114" cy="49" r="7" fill="#2069b0" stroke="none" />
  </>],
  patient: ['依次朗读亲选的两张图卡', <>
    <g transform="translate(10 17) scale(1.4)">{cards(2,2)}</g>
    <path className="PreviewRead" d="M16 55h77" stroke="#ba5705" strokeWidth="5" />
    <path d="M108 30h7l10-8v27l-10-8h-7Z M133 28q7 7 0 14 M141 22q14 13 0 26"/>
  </>],
  family: ['右下角是可自定义的求助短句', <>
    <g transform="translate(29 0)">{cards(9,3,8)}</g>
    <path className="PreviewZoom" d="M128 55h18m-9-9v18" stroke="#954404" strokeWidth="5" />
  </>],
  boards: ['调整图卡位置', <>
    <g transform="translate(35 9)">{cards(6,3)}</g>
    <rect className="PreviewMove" x="101" y="13" width="25" height="17" rx="4" fill="#ffcf84" stroke="#954404" />
  </>],
  scanner: ['扫描框逐格移动，图卡位置不变', <>
    <g transform="translate(15 21)">{cards(4,4)}</g>
    <rect className="PreviewScan" x="18" y="24" width="27" height="19" rx="4" stroke="#b42318" strokeWidth="4" />
  </>],
  profiles: ['两份档案各自保存', <>
    <g transform="translate(11 8)">{cards(4,2,1)}</g>
    <g transform="translate(88 8)">{cards(4,2,2)}</g>
    <path className="PreviewProfile" d="M16 60h54" stroke="#2069b0" strokeWidth="5" />
  </>],
  layout: ['浅色和深色下的选中效果', <>
    {['#fff','#143746'].map((color,i)=><g key={color} transform={`translate(${i*79+5} 6)`}>
      <rect width="70" height="57" rx="9" fill={color} />
      <g transform="translate(3 5)">{cards(4,2,1)}</g>
    </g>)}
    <rect className="PreviewLayout" x="42" y="15" width="33" height="25" rx="6" stroke="#b42318" />
  </>]
};

export default function SettingsPreview({kind, delay=2000}) {
  const [label, drawing] = previews[kind];
  return <svg className="SettingsPreview" width="164" height="70" viewBox="0 0 164 70"
    role="img" aria-label={label} fill="none" stroke="currentColor" strokeWidth="3"
    strokeLinejoin="round" strokeLinecap="round" style={{'--scan-cycle':4*delay+'ms'}}>
    {drawing}
  </svg>;
}
