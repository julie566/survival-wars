// Original line-art scene: a calm dog at a desk with coffee while the room burns. Monochrome, dark theme.
const BG='#0e1014', INK='#eceef2', DIM='#8a919c';
const S=(w=2.6,c=INK)=>`fill="${BG}" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const L=(w=2.6,c=INK)=>`fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
function flames(seed0, xs, base, hMin, hMax, wMin, wMax, sw=2.4){
  let seed=seed0; const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
  // cartoon flame in unit space: base at y=0, tip at y=-1, x in about -0.6..0.6
  const U=[[-0.5,0],[-0.66,-0.34],[-0.18,-0.46],[-0.3,-0.72],[-0.1,-0.56],[0.02,-0.66],[0.06,-1],[0.24,-0.74],[0.56,-0.6],[0.36,-0.34],[0.56,-0.28],[0.6,-0.12],[0.5,0]];
  const path=(x,b,w,h,m,closed)=>{const p=U.map(([u,v])=>`${(x+u*w*m).toFixed(1)} ${(b+v*h).toFixed(1)}`);
    return `M${p[0]} C${p[1]} ${p[2]} ${p[3]} C${p[4]} ${p[5]} ${p[6]} C${p[7]} ${p[8]} ${p[9]} C${p[10]} ${p[11]} ${p[12]}${closed?' Z':''}`};
  let out='';
  for(const x of xs){const w=wMin+rnd()*(wMax-wMin), h=hMin+rnd()*(hMax-hMin), m=rnd()<.5?1:-1;
    out+=`<path d="${path(x,base+4,w,h,m,true)}" ${S(sw)}/><path d="${path(x,base+4,w*.5,h*.5,m,false)}" ${L(sw*.8,DIM)}/>`;}
  return out;
}
const DEFS='';
function dog(){ // centred at x=490, head ~166, body ~262
  return `
<ellipse cx="490" cy="262" rx="52" ry="48" ${S()}/>
<path d="M468 252 q22 -14 44 0" ${L(2,DIM)}/>
<g transform="rotate(16 446 188)"><ellipse cx="446" cy="188" rx="15" ry="40" ${S()}/></g>
<g transform="rotate(-16 534 188)"><ellipse cx="534" cy="188" rx="15" ry="40" ${S()}/></g>
<ellipse cx="490" cy="166" rx="42" ry="39" ${S()}/>
<ellipse cx="490" cy="190" rx="25" ry="18" ${S()}/>
<ellipse cx="490" cy="180" rx="8" ry="5.6" fill="${INK}"/>
<path d="M490 186 v6 M480 194 q10 8 20 0" ${L(2.4)}/>
<path d="M465 163 q8 -6 16 0 M499 163 q8 -6 16 0" ${L(2.8)}/>
<path d="M462 206 q28 10 56 0" ${L(2.4)}/>`;
}
function desk(){
  return `
<path d="M388 290 V326 M604 290 V326" ${L()}/><rect x="392" y="290" width="208" height="36" ${S(0)}/><rect x="380" y="278" width="232" height="12" rx="6" ${S()}/>
<path d="M398 278 L404 228 L462 228 L467 278 Z" ${S()}/>
<circle cx="434" cy="252" r="11" ${L(2,DIM)}/><line x1="434" y1="252" x2="443" y2="246" ${L(2,DIM)}/>
<rect x="522" y="242" width="27" height="31" rx="6" ${S()}/><path d="M549 250 q12 0 12 9.5 q0 9.5 -12 9.5" ${L()}/>
<text x="537" y="262" font-family="Inter" font-size="10" font-weight="650" fill="${INK}" text-anchor="middle">ok</text>
<ellipse cx="515" cy="264" rx="11" ry="9" ${S()}/>
<path d="M530 236 q-5 -8 0 -16 q5 -8 0 -16 M542 236 q-5 -8 0 -16" ${L(2,DIM)}/>`;
}
