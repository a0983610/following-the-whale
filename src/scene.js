/* ============================================================
   scene.js — 共用的 uniform 和 GLSL、岩壁、岩柱、海底點雲、海葵
   每樣東西自己算「聲波到我這裡了沒」（D006），圈的大小、速度、亮多久都讀 Rules.K，畫面和規則才會一致。
   一張圖的地形是一張貼圖（峽谷座標 u、z），換圖只重傳貼圖和幾個 buffer。
   ============================================================ */
(function () {
'use strict';
const T = THREE, { rng, clamp } = Core, K = Rules.K, V3 = T.Vector3, V4 = T.Vector4;
const NP = G.NP = 5, ND = G.ND = 3, NS = G.NS = 4, HU = 60, f = x => { const s = String(+x.toFixed(6)); return /[.e]/.test(s) ? s : s + '.'; };

const noiseTex = new T.DataTexture(Core.noise(), Core.NOISE, Core.NOISE, T.RGBAFormat); Object.assign(noiseTex, { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, magFilter: T.LinearFilter, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });

const vec = n => Array.from({ length: n }, () => new V4(0, 0, 0, -1));
const U = G.U = {                                                       // joy：唱對的那一幕，從哪裡亮開、亮到多遠；joyA 多亮
  N: { value: noiseTex }, H: { value: null }, PATH: { value: null }, time: { value: 0 }, res: { value: 900 }, eye: { value: new V3() }, subP: { value: new V3() },
  pulse: { value: vec(NP) }, pz: { value: vec(NP) },                   // 每圈波：圓心、現在半徑；照多遠、多強
  dark: { value: vec(ND) },                                             // 影：位置、半徑
  lampP: { value: new V3() }, lampD: { value: new V3(0, 0, 1) }, lampK: { value: new V4(4.5, 1, 1, 0) }, lampC: { value: new V3(1, .64, .3) },      // 船頭燈：照多遠、多亮、暖光團多大
  glowP: { value: new V4(0, 0, 0, 0) },                                 // 鯨發亮時照亮身邊
  night: { value: 0 }, self: { value: 1 }, dread: { value: 0 }, snowT: { value: 0 }, wl: { value: 1 }, wv: { value: 1 }, joy: { value: new V4(0, 0, 0, 0) }, joyA: { value: 0 }, sky: { value: 0 }, spot: { value: vec(NS) }, spotC: { value: Array.from({ length: NS }, () => new V3()) },      // sky：微光那一段的天光；spot：最近的幾盞固定光（鯨骨、熱泉），w 是暗得多快
  ball: { value: new V4(0, 0, 0, 0) }, whale: { value: new T.Matrix4() },
};

let RS = .25, NU = 1, NZ = 1, Z0 = -40;
/* 地形的尺寸寫死在 shader 裡，要先知道格子多大 */
G.LIB = () => `const int NP=${NP}, ND=${ND}, NS=${NS};
  uniform sampler2D N, H, PATH; uniform float time, res, night, dread, snowT, self, wl, wv, joyA, sky; uniform vec4 joy; uniform vec4 spot[NS]; uniform vec3 spotC[NS]; uniform vec4 pulse[NP], pz[NP], dark[ND], lampK, glowP, ball; uniform vec3 eye, subP, lampP, lampD, lampC;
  const float HU=${f(HU)}, RS=${f(RS)}, NU=${f(NU)}, NZ=${f(NZ)}, Z0=${f(Z0)}, WAVE=${f(K.WAVE)}, GLOW=${f(K.GLOW)};
  vec4 path(float z){ float t=clamp((z-Z0)/RS,0.,NZ-1.01), i=floor(t); return mix(texelFetch(PATH,ivec2(int(i),0),0), texelFetch(PATH,ivec2(int(i)+1,0),0), t-i); }   // 中線 x、谷底 y、半寬
  vec2 zone(float z){ return texelFetch(PATH,ivec2(int(clamp((z-Z0)/RS,0.,NZ-1.01)),1),0).xy; }                                                                          // 這一段：天光多亮、會發光的小生物多不多
  vec4 land(vec2 q){ return textureLod(H, vec2(((q.x+HU)/RS+.5)/NU, ((q.y-Z0)/RS+.5)/NZ), 0.); }                                                                       // 離谷底多高、法線 x z、凹凸
  float shade(vec3 p){ float k=1.; for(int i=0;i<ND;i++) if(dark[i].w>0.) k*=smoothstep(dark[i].w*.8, dark[i].w*2.3, distance(p,dark[i].xyz)); return k; }              // 影的旁邊，光會被吃掉
  // 共用的聲波：x 波前正掃過、y 掃過後的餘光。nk 是要不要看岩面朝哪邊（背對聲波的那面照不到）
  vec2 sonarN(vec3 p, vec3 n, float nk){ float a=0., b=0.; for(int i=0;i<NP;i++){ float R=pulse[i].w; if(R>0.){ vec3 d=pulse[i].xyz-p; float l=length(d), e=R-l, at=pz[i].y*(1.-smoothstep(.72,1.,l/pz[i].x));
      if(at>0. && e>-3.){ at*=mix(1., .16+.84*max(dot(n,d)/l,0.), nk); a+=exp(-e*e*(e>0.?.09:2.4))*at; b=max(b, smoothstep(0.,1.5,e)*(1.-smoothstep(GLOW*.3,GLOW*1.6,e/WAVE))*at); } } } float k=shade(p); return vec2(min(a,1.5),b)*k; }
  vec2 sonar(vec3 p){ return sonarN(p, vec3(0.,1.,0.), 0.); }
  float joyful(vec3 p){ return joyA*smoothstep(joy.w, joy.w-9., distance(p,joy.xyz)); }
  vec3 aurora(vec3 p){ float a=texture(N,p.xz*.0085+vec2(time*.006,p.y*.012)).r, b=texture(N,p.zx*.012+vec2(p.y*.02,-time*.008)).g; return mix(mix(vec3(.02,.62,.52),vec3(.04,.30,.86),smoothstep(.36,.62,a)),vec3(.46,.16,.88),smoothstep(.52,.74,b)*.5)*.82; }
  vec3 spots(vec3 p, vec3 n){ vec3 c=vec3(0.); for(int i=0;i<NS;i++){ vec3 d=spot[i].xyz-p; float l=length(d); c+=spotC[i]*(.22+.78*max(dot(n,d)/max(l,.01),0.))/(1.+l*l*spot[i].w); } return c*shade(p); }
  float fogK(float d){ return exp(-d*.019); }
  vec3 deep(vec3 v){ return mix(vec3(.0006,.0022,.0050), vec3(.0019,.0090,.0175), smoothstep(-.1,.95,v.y))*(1.-.45*dread)+vec3(.0035,.022,.050)*sky*(.10+.90*pow(max(v.y*.5+.5,0.),2.6)); }
  float lamp(vec3 p){ vec3 d=p-lampP; float l=length(d), c=dot(d/max(l,.01),lampD), q=max(1.-l/(lampK.x*1.75),0.); return smoothstep(.80,.965,c)*q*q*lampK.y*5.; }
  float warm(vec3 p){ float q=max(1.-distance(p,subP)/(1.6+2.6*lampK.z),0.); return q*q*lampK.y*lampK.z*.5; }
  vec3 whaleLight(vec3 p, vec3 n){ if(glowP.w<.01) return vec3(0.); vec3 d=glowP.xyz-p; float l=length(d); return vec3(.05,.42,.50)*glowP.w*wl*(.2+.8*max(dot(n,d)/l,0.))/(1.+l*l*.0045)*shade(p); }\n`;
G.VH = () => 'precision highp float; precision highp int; precision highp sampler2D; uniform mat4 viewMatrix, projectionMatrix; ' + G.LIB();
G.FH = () => G.HEAD + G.LIB() + 'out vec4 O;\n';
G.mat = (vs, fs, o = {}, extra = {}) => new T.RawShaderMaterial(Object.assign({ glslVersion: T.GLSL3, uniforms: Object.assign({}, U, extra), vertexShader: G.VH() + vs, fragmentShader: G.FH() + fs }, o));
G.ADD = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor };
const scene = G.scene = new T.Scene(); G.cam = new T.PerspectiveCamera(60, 1.78, .1, 260); G.parts = {};
/* 每樣東西都有名字，測試可以單獨藏起來 */
G.add = (name, g, m, C = T.Mesh, ord = 0) => { const x = new C(g, m); x.frustumCulled = false; x.renderOrder = ord; scene.add(x); (G.parts[name] = G.parts[name] || []).push(x); return x; };
const buf = G.buf = (g, name, a, n, C = T.BufferAttribute) => { g.setAttribute(name, new C(a instanceof Float32Array ? a : new Float32Array(a), n)); return g; };

/* 一整趟的水母、海葵太多，只把鏡頭附近的交給顯卡。a 每筆 4 個數（z 在第 3 個）、b 每筆 2 個 */
G.window = (geos, back, ahead) => { let A, B, Z, cap = 0, last = 1e9; const IA = T.InstancedBufferAttribute; for (const g of geos) { buf(g, 'a', new Float32Array(4), 4, IA); buf(g, 'b', new Float32Array(2), 2, IA); g.instanceCount = 0; }
  const find = z => { let l = 0, r = Z.length; while (l < r) { const m = l + r >> 1; if (Z[m] < z) l = m + 1; else r = m; } return l; };
  return { set(a, b) { const n = b.length / 2, o = Array.from({ length: n }, (_, i) => i).sort((x, y) => a[x * 4 + 2] - a[y * 4 + 2]); A = new Float32Array(n * 4); B = new Float32Array(n * 2); Z = new Float32Array(n); o.forEach((s, i) => { for (let k = 0; k < 4; k++) A[i * 4 + k] = a[s * 4 + k]; B[i * 2] = b[s * 2]; B[i * 2 + 1] = b[s * 2 + 1]; Z[i] = A[i * 4 + 2]; }); cap = 1; for (let i = 0; i < n; i++) cap = Math.max(cap, find(Z[i] + back + ahead + 16) - i); for (const g of geos) { g.dispose(); buf(g, 'a', new Float32Array(cap * 4), 4, IA); buf(g, 'b', new Float32Array(cap * 2), 2, IA); g._maxInstanceCount = undefined; } last = 1e9; },
    update(z) { if (!Z || Math.abs(z - last) < 8) return; last = z; const l = find(z - back - 8), n = Math.min(cap, find(z + ahead + 8) - l); for (const g of geos) { g.attributes.a.array.set(A.subarray(l * 4, (l + n) * 4)); g.attributes.b.array.set(B.subarray(l * 2, (l + n) * 2)); g.attributes.a.needsUpdate = g.attributes.b.needsUpdate = true; g.instanceCount = n; } } }; };

/* ---------- 換一張圖：地形傳上顯卡 ---------- */
G.terrain = map => {
  const { nu, nz, res, H, CX, FY } = map; RS = res; NU = nu; NZ = nz; Z0 = map.z0; const half = T.DataUtils.toHalfFloat, d = new Uint16Array(nu * nz * 4), one = half(1), tab = new Uint16Array(2049); for (let i = 0; i <= 2048; i++) tab[i] = half(i / 1024 - 1);
  for (let j = 0; j < nz; j++) {
    const a = Math.max(0, j - 1), b = Math.min(nz - 1, j + 1), dz = (b - a) * res, bend = (CX[b] - CX[a]) / dz, drop = (FY[b] - FY[a]) / dz;
    for (let i = 0; i < nu; i++) {
      const k = j * nu + i, l = H[k - (i ? 1 : 0)], r = H[k + (i < nu - 1 ? 1 : 0)], n = H[b * nu + i], s = H[a * nu + i], hx = (r - l) / (2 * res), hz = (n - s) / dz + drop - bend * hx, q = 1 / Math.sqrt(1 + hx * hx + hz * hz);
      const o = k * 4; d[o] = half(H[k]); d[o + 1] = tab[(1 - hx * q) * 1024 | 0]; d[o + 2] = tab[(1 - hz * q) * 1024 | 0]; d[o + 3] = tab[clamp((1 + (l + r + n + s - 4 * H[k])) * 1024, 0, 2048) | 0];
    }
  }
  const old = [U.H.value, U.PATH.value], t = new T.DataTexture(d, nu, nz, T.RGBAFormat, T.HalfFloatType); t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; U.H.value = t;
  const p = new Float32Array(nz * 8); for (let j = 0; j < nz; j++) { p[j * 4] = CX[j]; p[j * 4 + 1] = FY[j]; p[j * 4 + 2] = map.HW[j]; } for (let j = 0; j < nz; j++) { const z = map.z0 + j * res, k = (nz + j) * 4; p[k] = map.zone(z, 'sky'); p[k + 1] = 1 - map.zone(z, 'solo'); } const q = new T.DataTexture(p, nz, 2, T.RGBAFormat, T.FloatType); q.needsUpdate = true; U.PATH.value = q; for (const x of old) if (x) x.dispose();
};

/* ---------- 岩石的表面：平常全黑，聲波、燈、鯨光、靜默時的夜眼才照得出來。岩壁和岩柱共用 ---------- */
const ROCK = `
  float veil(vec3 w){ vec3 a=subP-eye; float L=length(a); a/=L; vec3 q=w-eye; float t=dot(q,a), r=length(q-a*t); float k=t>0. ? mix(1., smoothstep(.5,2.2,r), smoothstep(L-.6,L-3.2,t)) : 1.; return min(k, smoothstep(.6,2.6,length(q))); }   // 擋在鏡頭和潛水艇中間的岩石淡掉
  vec3 rock(vec3 w, vec3 n, float cav){
    vec3 V=eye-w; float d=length(V); V/=d; vec2 s=sonarN(w,n,1.); float gr=texture(N,w.xz*.09+w.y*.05).b, g2=texture(N,w.xz*.021+w.y*.013).g;
    float y=w.y*.85+(g2-.5)*.5+gr*.05, fw=fwidth(w.y*.85)*1.1, line=smoothstep(fw+.035,.0,abs(fract(y)-.5))*smoothstep(.7,.1,fw);       // 等高線
    vec3 an=abs(n); vec2 q=(an.y>.62?w.xz:(an.x>an.z?w.zy:w.xy))*5.4; q=mat2(.83,.56,-.56,.83)*q+(texture(N,(w.xz+w.y*vec2(.7,-.4))*.017).rg-.5)*11.; vec2 id=floor(q), rj=fract(sin(vec2(dot(id,vec2(127.1,311.7)),dot(id,vec2(269.5,183.3))))*43758.5453);
    float px=min(max(fwidth(q.x),fwidth(q.y)),.6), dl=length(fract(q)-.5-(rj-.5)*.72), rad=.05+.13*rj.x*rj.x, dots=mix(smoothstep(rad+px,rad-px*.5,dl)*(.15+1.9*rj.y*rj.y), .075, smoothstep(.25,.58,px))*mix(.30,1.,smoothstep(2.,11.,d));      // 掃描點：轉個角度再推散，才不會排成格子
    line*=.35+1.5*smoothstep(.35,.68,texture(N,w.zx*.031+w.y*.02).r); float fr=pow(1.-max(dot(n,V),0.),3.), edge=clamp(cav*1.6,0.,1.);
    vec3 c=deep(-V)*(.55+.35*gr);
    vec3 L=normalize(lampP-w), S=normalize(subP-w); c+=lampC*(lamp(w)*max(dot(n,L),0.)*(.20+.55*gr)*.55 + warm(w)*(.3+.7*max(dot(n,S),0.))*(.18+.5*gr)*.42)*shade(w);
    c+=vec3(.05,.52,.64)*s.x*(.07+.16*gr+2.7*dots+.7*line+fr*.6+edge*.3)*1.15 + mix(vec3(.008,.085,.19),vec3(.03,.32,.38),s.y*g2)*s.y*(.035+.12*gr+3.0*dots+.55*line+fr*.45+edge*.25)*(.35+1.3*g2);
    c+=whaleLight(w,n)*(.12+1.7*dots+.5*line+fr*.4)*(.5+g2);
    float jo=joyful(w); if(jo>.001) c+=aurora(w)*jo*(.05+.16*gr+2.2*dots+.75*line+fr*.55)*(.35+1.2*g2)*(.75+.25*sin(time*.7+w.y*.35+g2*9.));
    float zy=zone(w.z).x*sky; if(zy>.001) c+=vec3(.012,.062,.115)*zy*(.35+.65*max(n.y,0.))*(.16+.5*gr+1.1*dots+.5*line+fr*.5)*(.5+g2);
    c+=spots(w,n)*(.10+.42*gr+1.5*dots+.45*line+fr*.35)*(.45+g2);
    float ne=night*(1.-smoothstep(2.5,${f(K.NIGHT * 1.6)},distance(w,subP))); c+=vec3(.030,.105,.145)*ne*(.16+.2*gr+1.0*line+2.0*dots+.7*fr);
    return mix(deep(-V),c,fogK(d)); }\n`;
const DITHER = 'float k=veil(w); if(k<.999 && k<fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))) discard; ';

const RINGV = 52, RINGA = 38;
G.buildScene = map => {
  // 底色
  G.add('water', new T.PlaneGeometry(2, 2), G.mat('in vec3 position; out vec3 v; void main(){ v=transpose(mat3(viewMatrix))*vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.); gl_Position=vec4(position.xy,.99999,1.); }', 'in vec3 v; void main(){ O=vec4(deep(normalize(v)),1.); }', { depthWrite: false, depthTest: false }), T.Mesh, -9);

  // 岩壁和谷底：格子跟著鏡頭走，但永遠落在同一組點上，走動時岩面不會游動
  { const us = [], zs = []; for (let u = -18; u <= 18.01; u += .25) us.push(u); for (let u = 18.5, s = .5; u < 59; u += s, s = u < 36 ? .62 : Math.min(3, s * 1.14)) { us.push(u); us.unshift(-u); }
    for (let z = -16; z < 34; z += .25) zs.push(z); for (let z = 34; z < 64; z += .5) zs.push(z); for (let z = 64; z < 100; z += 1) zs.push(z); for (let z = 100; z <= 136; z += 2) zs.push(z);
    const P = [], I = [], M = us.length; zs.forEach((z, j) => us.forEach((u, i) => { P.push(u, 0, z); if (i && j) { const k = j * M + i; I.push(k, k - M - 1, k - 1, k, k - M, k - M - 1); } }));
    const g = buf(new T.BufferGeometry(), 'position', P, 3); g.setIndex(new T.BufferAttribute(new Uint32Array(I), 1)); U.snap = { value: 0 };
    G.add('rock', g, G.mat('in vec3 position; uniform float snap; out vec3 w; out vec2 q; void main(){ q=vec2(position.x,position.z+snap); vec4 p=path(q.y); w=vec3(p.x+q.x,p.y+land(q).r,q.y); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
      ROCK + 'in vec3 w; in vec2 q; void main(){ ' + DITHER + 'vec4 h=land(q); vec3 n=normalize(vec3(h.g,sqrt(max(1.-h.g*h.g-h.b*h.b,.0004)),h.b)); O=vec4(rock(w,n,-h.a)*k*k,1.); }')); }

  // 岩柱：一百公尺一塊，離鏡頭遠的整塊不畫
  const PV = 'in vec3 position, normal; out vec3 w, n; void main(){ w=position; n=normal; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }', pm = G.mat(PV, ROCK + 'in vec3 w, n; void main(){ ' + DITHER + 'O=vec4(rock(w,normalize(n),0.)*k*k,1.); }'); G.pillars = Array.from({ length: 14 }, () => G.add('rock', new T.BufferGeometry(), pm));

  // 鯨骨：比岩石白，長滿會發光的小生物，不出聲也看得到淡淡的
  G.bones = G.add('bone', new T.BufferGeometry(), G.mat(PV, ROCK + `in vec3 w, n; void main(){ ${DITHER} vec3 m=normalize(n), V=eye-w; float d=length(V); V/=d; vec2 s=sonarN(w,m,.8); float gr=texture(N,w.xz*.11+w.y*.07).b, co=smoothstep(.44,.66,texture(N,vec2(w.x+w.y,w.z)*.034).g), fr=pow(1.-max(dot(m,V),0.),2.4);
    vec3 an=abs(m); vec2 q=(an.y>.62?w.xz:(an.x>an.z?w.zy:w.xy))*4.6; q+=(texture(N,(w.xz+w.y)*.021).rg-.5)*9.; vec2 id=floor(q), rj=fract(sin(vec2(dot(id,vec2(127.1,311.7)),dot(id,vec2(269.5,183.3))))*43758.5453); float px=min(max(fwidth(q.x),fwidth(q.y)),.6), dl=length(fract(q)-.5-(rj-.5)*.7), rad=.09+.20*rj.x*rj.x, dt=smoothstep(rad+px,rad-px*.5,dl)*(.25+1.4*rj.y);
    vec3 hu=rj.y<.62?vec3(.10,.95,.66):rj.y<.88?vec3(.12,.55,1.):vec3(.75,.95,.45); vec3 c=deep(-V)*(.6+.5*gr); c+=vec3(.16,.42,.40)*(s.x*(.35+.5*gr+fr)+s.y*(.14+.22*gr+fr*.8)); c+=hu*dt*co*(.30*self+2.2*s.x+1.1*s.y)*(.7+.3*sin(time*(.8+rj.x*1.6)+rj.y*40.)); c+=vec3(.05,.30,.24)*(fr*.34+.05*gr)*self*(.4+co);
    c+=lampC*(lamp(w)*max(dot(m,normalize(lampP-w)),0.)*.30+warm(w)*(.25+.5*gr)*.42)*shade(w)+whaleLight(w,m)*(.4+fr)+aurora(w)*joyful(w)*(.2+fr+dt*.8); float ne=night*(1.-smoothstep(2.5,9.6,distance(w,subP))); c+=vec3(.05,.13,.15)*ne*(.2+fr); O=vec4(mix(deep(-V),c,fogK(d)*mix(1.,shade(w),.9))*k*k,1.); }`));

  // 谷底和岩壁的點雲
  { const n = 130000, r = rng(3), P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { P[i * 3] = r() * 2 - 1; P[i * 3 + 1] = r(); P[i * 3 + 2] = r(); }
    G.add('dust', buf(new T.BufferGeometry(), 'position', P, 3), G.mat(`in vec3 position; out vec3 c; void main(){ float z=position.z*120.; z+=120.*floor((eye.z+38.-z)/120.+.5); vec4 p=path(z); float t=position.x, k=position.y; float u=k<.5 ? sign(t)*(p.z-3.5+abs(t)*8.) : t*(k<.86?p.z:34.); vec4 h=land(vec2(u,z)); vec3 n=vec3(h.g,sqrt(max(1.-h.g*h.g-h.b*h.b,0.)),h.b), w=vec3(p.x+u,p.y+h.r,z)+n*.05; k=fract(k*17.3+t*3.1);
      vec2 s=sonarN(w,n,.8); float d=distance(w,eye), tw=.6+.4*sin(time*(1.+k*3.)+k*90.), bio=step(.972,k)*smoothstep(.45,.62,textureLod(N,vec2(w.x,z)*.0125,0.).g); float a=(s.x*2.2+s.y*.60*(.4+k))*(.35+k*.9);
      c=mix(vec3(.04,.36,.55),vec3(.35,1.,.92),clamp(s.x*1.2,0.,1.))*a; c+=mix(vec3(.08,.85,.75),vec3(.55,.25,1.),step(.99,k))*bio*(.05*self+3.*s.x+1.3*s.y)*tw*zone(z).y; c+=spots(w,n)*(.2+k)*.8+vec3(.02,.10,.16)*zone(z).x*sky*k*.6; c+=whaleLight(w,n)*(.3+k)+aurora(w)*joyful(w)*(.2+k)*tw*1.3; c*=fogK(d)*1.2*smoothstep(1.5,5.,d);
      gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); gl_PointSize=clamp((.045+.05*k+bio*.10)*res/gl_Position.w,1.,12.); if(max(c.g,c.b)<.004 || z<Z0+1. || z>Z0+RS*NZ-2.) gl_Position=vec4(2.,2.,2.,1.); }`,
      'in vec3 c; void main(){ vec2 p=gl_PointCoord*2.-1.; O=vec4(c*max(exp(-dot(p,p)*4.)-.018,0.),1.); }', G.ADD), T.Points, 3); }

  // 海葵：一叢一叢長在谷底，聲波經過一起亮
  { const g = new T.InstancedBufferGeometry(), q = [], I = []; for (let i = 0; i <= 7; i++) { q.push(-1, i / 7, 0, 1, i / 7, 0); if (i) I.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } buf(g, 'position', q, 3); g.setIndex(I); G.weeds = G.window([g], 42, 105);
    G.add('weed', g, G.mat('in vec3 position; in vec4 a; in vec2 b; out vec3 c; out vec2 q; void main(){ if(abs(a.z-eye.z-30.)>66.){ gl_Position=vec4(2.,2.,2.,1.); return; } float t=position.y; vec3 w=a.xyz; w.y+=t*a.w; w.x+=sin(time*.9+a.x*.6+t*1.6+b.y*2.)*t*t*.28; w.z+=cos(time*.7+a.z*.7+t*1.3)*t*t*.22; vec3 V=normalize(eye-w), s=normalize(cross(vec3(0.,1.,0.),V)); float d=distance(w,eye); w+=s*position.x*(.012+.035*smoothstep(.78,1.,t)+d*.0006); vec2 so=sonar(w); vec3 h=b.x<.45?vec3(.05,.95,.80):b.x<.8?vec3(.16,.42,1.):b.x<.95?vec3(.72,.22,1.):vec3(.35,.95,.40); c=h*(.03+.2*t+1.7*smoothstep(.72,1.,t))*(.05*self+1.1*joyful(w)+3.2*so.x+1.5*so.y)*(.7+.3*sin(time*1.7+b.y*6.28))*fogK(d)*smoothstep(4.,10.,d); q=vec2(position.x,t); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
      'in vec3 c; in vec2 q; void main(){ O=vec4(c*exp(-q.x*q.x*2.4)*smoothstep(1.,.80,q.y+q.x*q.x*.16),1.); }', Object.assign({ side: T.DoubleSide }, G.ADD)), T.Mesh, 3); }
};

/* 換一張圖：重做岩柱和海葵 */
G.placeScene = map => {
  const noise = Core.noise(), a = new V3(), b = new V3(), ax = new V3(), e1 = new V3(), e2 = new V3(), c = new V3(), v = new V3();
  G.pillars.forEach((mesh, ci) => { const P = [], I = [], z0 = ci * 100 - 20; mesh.userData.z = z0 + 50;
  for (const q of map.rocks) { if (q.z < z0 && ci || q.z >= z0 + 100 && ci < G.pillars.length - 1) continue;
    a.set(...q.a); b.set(...q.b); ax.subVectors(b, a).normalize(); e1.set(ax.y > .9 ? 1 : 0, ax.y > .9 ? 0 : 1, 0).cross(ax).normalize(); e2.crossVectors(ax, e1); const base = P.length / 3;
    for (let i = 0; i <= RINGV; i++) { const t = i / (RINGV - 1), cap = i === RINGV, R = cap ? .02 : map.rad(q, t); c.lerpVectors(a, b, Math.min(t, 1)); if (cap && !q.beam) c.addScaledVector(ax, R * 6 + .7);
      for (let j = 0; j < RINGA; j++) { const an = j / RINGA * Math.PI * 2; v.copy(e1).multiplyScalar(Math.cos(an)).addScaledVector(e2, Math.sin(an)); const x = c.x + v.x * R, y = c.y + v.y * R, z = c.z + v.z * R;
        const n = Core.tap(noise, x * .045 + y * .03 + q.seed, z * .045 - y * .037, 0) - .5, m = Core.tap(noise, x * .05 + q.seed, y * .06 + z * .05, 1) - .5, k = 1 + n * .55 + m * .30 + .05 * Math.sin(y * 5.3); P.push(c.x + v.x * R * k, c.y + v.y * R * k, c.z + v.z * R * k); } }
    for (let i = 0; i < RINGV; i++) for (let j = 0; j < RINGA; j++) { const k = base + i * RINGA + j, l = base + i * RINGA + (j + 1) % RINGA; I.push(k, l, k + RINGA, l, l + RINGA, k + RINGA); }
  }
  const g = buf(new T.BufferGeometry(), 'position', P, 3); g.setIndex(new T.BufferAttribute(new Uint32Array(I), 1)); g.computeVertexNormals();
  // 法線一律朝外：岩柱的軸線在裡面
  mesh.geometry.dispose(); mesh.geometry = g; });
  bones(map);
  const r = rng(map.seed * 31 + 5), A = [], B = [];
  const spots = []; for (let z = 6; z < map.L + 30; z += 1) if (r() < map.zone(z, 'weed')) spots.push([z + r(), null]); for (const g of map.stages) for (let i = 0; i < (g.solo ? 0 : 46); i++) { const an = r() * 6.28, d = 6 + r() * (g.wide ? 24 : 13); spots.push([g.end + 8 + Math.sin(an) * d, Math.cos(an) * d]); }      // 深潭裡多種幾叢
  for (const [z, su] of spots) { const w = map.hw(z), u = su !== null ? su : (r() < .5 ? -1 : 1) * w * (.35 + .6 * Math.sqrt(r())), hue = r(), m = 14 + r() * 46 | 0; for (let i = 0; i < m; i++) { const an = r() * 6.28, d = Math.sqrt(r()) * (.5 + r() * 1.1), Z = z + Math.sin(an) * d, x = map.cx(Z) + u + Math.cos(an) * d, y = map.height(x, Z); if (y - map.fy(Z) > 4) continue; A.push(x, y - .05, Z, (.35 + r() * 1.1) * (1.2 - d * .35)); B.push(hue, r()); } }
  G.weeds.set(A, B);
};
/* 骨頭：沿著彎的線掃出管子。脊椎一節一節鼓起來，上面有棘突；頭骨扁而寬 */
function bones(map) {
  const P = [], I = [], M = 14, noise = Core.noise(), up = new V3(0, 1, 0), e1 = new V3(), e2 = new V3(), tn = new V3(), c = new V3();
  for (const b of map.bows) { const cv = new T.CatmullRomCurve3(b.pts.map(p => new V3(...p))), len = cv.getLength(), n = Math.ceil(len / (b.kind === 'spine' ? .22 : .42)), base = P.length / 3, at = t => { const k = t * (b.R.length - 1), i = Math.min(b.R.length - 2, Math.floor(k)); return b.R[i] + (b.R[i + 1] - b.R[i]) * (k - i); };
    for (let i = 0; i <= n; i++) { const t = i / n; cv.getPointAt(t, c); cv.getTangentAt(t, tn); e1.crossVectors(Math.abs(tn.y) > .93 ? new V3(0, 0, 1) : up, tn).normalize(); e2.crossVectors(tn, e1); let R = at(cv.getUtoTmapping(t)), fin = 0; const cap = i === 0 || i === n ? .05 : 1; if (b.kind === 'spine') { const v = (t * len / 1.75) % 1, k = Math.sin(v * Math.PI); R *= .52 + .55 * Math.pow(k, .45); fin = 1.7 * Math.pow(k, 5) * R; }
      for (let j = 0; j < M; j++) { const a = j / M * Math.PI * 2, s = Math.sin(a), k = (1 + (Core.tap(noise, c.x * .09 + a * .05 + b.seed, c.z * .09 + c.y * .07, 0) - .5) * .34) * R * cap, x = Math.cos(a) * k * (b.kind === 'skull' ? 1.55 : 1), y = s * k * (b.kind === 'skull' ? .72 : 1) + (s > .9 ? fin : 0); P.push(c.x + e1.x * x + e2.x * y, c.y + e1.y * x + e2.y * y, c.z + e1.z * x + e2.z * y); if (i) { const p = base + (i - 1) * M + j, q = base + (i - 1) * M + (j + 1) % M; I.push(p, q, p + M, q, q + M, p + M); } } } }
  const g = buf(new T.BufferGeometry(), 'position', P, 3); g.setIndex(new T.BufferAttribute(new Uint32Array(I), 1)); g.computeVertexNormals(); G.bones.geometry.dispose(); G.bones.geometry = g; G.bones.userData.z = map.bows.length ? (map.bones.z0 + map.bones.z1) / 2 : 1e9; G.bones.userData.far = 170;
}
/* 每格：離太遠的整塊不畫；挑最近的幾盞固定光 */
G.updateScene = (map, eye) => {
  G.weeds.update(eye.z); for (const m of [...G.pillars, G.bones]) m.userData.off = m.userData.z - eye.z > (m.userData.far || 185) || m.userData.z - eye.z < -85;
  const near = map.lights.map(q => [q, Math.abs(q.z - eye.z - 14)]).filter(q => q[1] < 32).sort((a, b) => a[1] - b[1]); for (let i = 0; i < NS; i++) { const q = near[i], C = U.spotC.value[i]; if (q) { U.spot.value[i].set(q[0].x, q[0].y, q[0].z, q[0].k); C.set(...q[0].c).multiplyScalar(Core.smooth(32, 21, q[1]) * U.self.value); } else C.set(0, 0, 0); }
};
})();
