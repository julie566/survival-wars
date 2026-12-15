// Original illustration: a calm dog at a desk while the room burns. Shared by cover and avatar.
function flames(seed0, xs, base, hMin, hMax, wMin, wMax){
  let seed=seed0; const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
  const one=(x,b,w,h,c)=>{const lean=(rnd()-.5)*w*.5;
    return `<path d="M${x-w/2} ${b} C${x-w/2} ${b-h*.4} ${x-w*.25+lean*.3} ${b-h*.6} ${x+lean} ${b-h} C${x+w*.05+lean*.5} ${b-h*.7} ${x+w/2} ${b-h*.45} ${x+w/2} ${b} Z" fill="${c}"/>`};
  let out='';
  for(const x of xs){const w=wMin+rnd()*(wMax-wMin), h=hMin+rnd()*(hMax-hMin);
    out+=one(x,base,w,h,'#c8492a')+one(x,base,w*.72,h*.72,'#ef8a3c')+one(x,base,w*.42,h*.42,'#f7c873');}
  return out;
}
const DEFS=`<defs>
<radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="500" cy="330" r="300"><stop offset="0" stop-color="#ef7a3a" stop-opacity=".42"/><stop offset=".5" stop-color="#ef7a3a" stop-opacity=".1"/><stop offset="1" stop-color="#ef7a3a" stop-opacity="0"/></radialGradient>
<linearGradient id="smoke" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05060a" stop-opacity=".95"/><stop offset="1" stop-color="#05060a" stop-opacity="0"/></linearGradient>
<filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
</defs>`;
function dog(){ // centred at x=490, head ~170, body ~262
  return `
<ellipse cx="490" cy="262" rx="52" ry="48" fill="#c99a66"/>
<ellipse cx="490" cy="272" rx="29" ry="31" fill="#ead2b0"/>
<g transform="rotate(16 446 188)"><ellipse cx="446" cy="188" rx="15" ry="40" fill="#6e4a2f"/></g>
<g transform="rotate(-16 534 188)"><ellipse cx="534" cy="188" rx="15" ry="40" fill="#6e4a2f"/></g>
<ellipse cx="490" cy="166" rx="42" ry="39" fill="#c99a66"/>
<path d="M476 134 q14 -10 28 0 q-6 14 -14 14 q-8 0 -14 -14z" fill="#b5844f"/>
<ellipse cx="490" cy="190" rx="25" ry="18" fill="#ead2b0"/>
<ellipse cx="490" cy="180" rx="8.5" ry="6" fill="#16181d"/>
<path d="M490 186 v6 M480 194 q10 8 20 0" stroke="#16181d" stroke-width="2.6" fill="none" stroke-linecap="round"/>
<path d="M465 163 q8 -6 16 0 M499 163 q8 -6 16 0" stroke="#16181d" stroke-width="3" fill="none" stroke-linecap="round"/>
<rect x="458" y="206" width="64" height="9" rx="4.5" fill="#8ab4ff"/>
<circle cx="490" cy="221" r="6" fill="#f5c26b"/>`;
}
function desk(){
  return `
<rect x="380" y="278" width="232" height="12" rx="6" fill="#2c313b"/>
<rect x="392" y="290" width="10" height="34" rx="4" fill="#232831"/><rect x="590" y="290" width="10" height="34" rx="4" fill="#232831"/>
<path d="M398 278 L404 228 L462 228 L467 278 Z" fill="#1d2129" stroke="#343b47" stroke-width="2"/>
<circle cx="434" cy="252" r="12" fill="none" stroke="#8ab4ff" stroke-opacity=".75" stroke-width="2"/>
<line x1="434" y1="252" x2="444" y2="245" stroke="#8ab4ff" stroke-width="2" stroke-linecap="round"/><circle cx="434" cy="252" r="2.5" fill="#8ab4ff"/><circle cx="429" cy="246" r="2.2" fill="#7fe0b4"/>
<rect x="516" y="242" width="27" height="31" rx="6" fill="#8ab4ff"/><path d="M543 250 q12 0 12 9.5 q0 9.5 -12 9.5" stroke="#8ab4ff" stroke-width="5" fill="none"/>
<text x="529.5" y="262" font-family="Inter" font-size="10" font-weight="700" fill="#0b1220" text-anchor="middle">ok</text>
<ellipse cx="514" cy="262" rx="12" ry="9.5" fill="#c99a66"/>
<path d="M523 236 q-5 -8 0 -16 q5 -8 0 -16 M535 236 q-5 -8 0 -16" stroke="#7b8494" stroke-width="2" fill="none" stroke-linecap="round" opacity=".8"/>`;
}
