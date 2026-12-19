import { useId } from 'react';

export function NorthStarMark({ className = '' }) {
  return <svg className={className} viewBox="0 0 100 100" aria-hidden="true">
    <path fill="currentColor" d="m50 0 8 32 25-15-15 25 32 8-32 8 15 25-25-15-8 32-8-32-25 15 15-25L0 50l32-8-15-25 25 15Z" />
  </svg>;
}

function DocumentPlane({ travel, children }) {
  return <g className="assembly-plane"><g data-travel={travel}>{children}</g></g>;
}

export default function FileAssembly() {
  const dots = useId();
  const hatch = useId();
  return <svg viewBox="0 0 610 500" className="file-assembly" data-tilt="" role="img" aria-label="Exploded drawing of a NorthStar file, with an orange cover floating above image and document layers">
    <defs>
      <pattern id={dots} width="13" height="13" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".8" fill="#0D0D0D" opacity=".22"/></pattern>
      <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse"><path d="m-2 2 4-4M0 6l6-6m-2 8 4-4" stroke="#0D0D0D" strokeWidth=".8"/></pattern>
    </defs>
    <rect x="18" y="20" width="574" height="457" fill={`url(#${dots})`}/>
    <g stroke="#0D0D0D" strokeWidth="1.4" fill="none">
      {[ [18,20], [592,20], [18,477], [592,477] ].map(([x,y])=><path key={x+'-'+y} d={`M${x-6} ${y}h12m-6 -6v12`}/>)}
    </g>
    <g className="assembly-parts" stroke="#0D0D0D" strokeLinejoin="round">
      <g transform="matrix(1 -.39 .79 .64 94 333)">
        <path d="M0 0H244L276 32V177H0Z" fill={`url(#${hatch})`} strokeWidth="2"/>
      </g>
      <path d="M94 171v160m276-263v166m-136 48v166m276-252v132" fill="none" strokeDasharray="3 6" opacity=".55"/>
      <DocumentPlane travel={4}>
        <g className="assembly-base" transform="matrix(1 -.39 .79 .64 94 313)">
        <path d="M0 0H244L276 32V177H0Z" fill="#0D0D0D" transform="translate(-7 10)" strokeWidth="3"/>
        <path d="M0 0H244L276 32V177H0Z" fill="#F0F0F0" strokeWidth="2.5"/>
        {Array.from({length:7},(_,i)=><path key={i} d={`M20 ${24+i*15}h${i%3===0?130:215}`} strokeWidth="3"/>)}
        </g>
      </DocumentPlane>
      <DocumentPlane travel={9}>
        <g className="assembly-image" transform="matrix(1 -.39 .79 .64 94 263)">
        <path d="M0 0H244L276 32V177H0Z" fill="#0D0D0D" transform="translate(-3 5)" strokeWidth="3"/>
        <path d="M0 0H244L276 32V177H0Z" fill="#FFFFFF" strokeWidth="2.5"/>
        <path d="M20 22h208v125H20z" fill="#C4E5FF" strokeWidth="2"/>
        <path d="m21 136 66-67 39 39 29-28 74 67H21Z" fill="#0D0D0D"/><circle cx="177" cy="52" r="13" fill="white" strokeWidth="2"/>
        </g>
      </DocumentPlane>
      <DocumentPlane travel={14}>
        <g transform="matrix(1 -.39 .79 .64 94 185)">
          <path d="M0 0H226L276 50V177H0Z" fill="#0D0D0D" transform="translate(-5 8)" strokeWidth="3"/>
          <path d="M0 0H226L276 50V177H0Z" fill="#FF531A" strokeWidth="3"/>
          <path d="M226 0v50h50Z" fill="#FFFFFF" strokeWidth="2.5"/>
          <g transform="translate(67 80)"><path d="m0-48 8 31 24-15-15 24 31 8-31 8 15 24-24-15-8 31-8-31-24 15 15-24-31-8 31-8-15-24 24 15Z" fill="#0D0D0D"/></g>
          <path d="M16 140h242" fill="none" strokeWidth="2"/>
          <text x="17" y="162" stroke="none" fontSize="15" fontWeight="700" fontFamily="Inter Variable, sans-serif" letterSpacing="1">NORTHSTAR</text>
          {[1,3,2,1,4,2,3,1,2,4,1,2].map((w,i)=><path key={i} d={`M${193+i*5} 149v15`} strokeWidth={w}/>)}
        </g>
      </DocumentPlane>
    </g>
    <g stroke="#0D0D0D" fill="none" strokeWidth="1.25">
      <path className="assembly-leader" pathLength="1" d="M153 180H84l-16-16H35m401 91 37-36h56M264 401l-36 32h-65"/>
      <g fill="#0D0D0D">{[[153,180],[436,255],[264,401]].map(([x,y])=><circle key={x} cx={x} cy={y} r="3"/>)}</g>
    </g>
    <g className="assembly-label" fill="#0D0D0D" fontSize="12" letterSpacing="1">
      <text x="35" y="154">COVER</text><text x="482" y="208">IMAGE</text><text x="164" y="454">DOCUMENT</text>
    </g>
  </svg>;
}

