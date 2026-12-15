// Original line art: a dog sitting on a chair in profile, facing left. Monochrome on the dark theme.
const BG='#0e1014', INK='#eceef2', DIM='#8a919c';
const S=(w=2.6,c=INK)=>`fill="${BG}" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const L=(w=2.6,c=INK)=>`fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
function dogOnChair(){ // drawn around x 400..560, y 110..335
  return `
<line x1="392" y1="334" x2="566" y2="334" ${L(2,DIM)}/>
<rect x="514" y="146" width="13" height="112" rx="6.5" ${S()}/>
<path d="M432 260 L426 332 M520 260 L526 332" ${L()}/>
<line x1="430" y1="300" x2="522" y2="300" ${L(2,DIM)}/>
<path d="M512 232 q30 -6 36 -34 q2 -10 -6 -12" ${L()}/>
<path d="M454 176 C430 198 430 234 440 252 L516 252 C522 220 510 190 492 176 Z" ${S()}/>
<ellipse cx="496" cy="234" rx="27" ry="21" ${S()}/>
<path d="M452 194 C446 214 444 232 446 250" ${L(2.2,DIM)}/>
<path d="M462 196 C458 216 456 234 458 250" ${L()}/>
<rect x="422" y="250" width="108" height="10" rx="5" ${S()}/>
<ellipse cx="450" cy="249" rx="13" ry="6.5" ${S()}/>
<path d="M470 254 C470 276 466 292 458 300" ${L()}/><ellipse cx="452" cy="302" rx="12" ry="6" ${S()}/>
<circle cx="470" cy="150" r="34" ${S()}/>
<path d="M446 134 C430 132 412 136 404 144 C398 152 404 164 416 168 C428 172 444 170 456 166 Z" ${S()}/>
<path d="M447 136 C452 148 452 158 456 166" stroke="${BG}" stroke-width="6" fill="none"/>
<ellipse cx="404" cy="146" rx="7.5" ry="6" fill="${INK}"/>
<path d="M418 162 q14 9 30 2" ${L(2.4)}/>
<path d="M451 141 q8 -6 16 0" ${L(2.8)}/>
<g transform="rotate(-14 498 158)"><ellipse cx="498" cy="158" rx="13" ry="31" ${S()}/></g>
<path d="M456 178 q22 8 40 -2" ${L(2.2,DIM)}/>`;
}
