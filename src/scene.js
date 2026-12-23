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
  night: { value: 0 }, self: { value: 1 }, dread: { value: 0 }, snowT: { value: 0 }, wl: { value: 1 }, wv: { value: 1 }, joy: { value: new V4(0, 0, 0, 0) }, joyA: { value: 0 }, sky: { value: 0 }, fwd: { value: 1 }, seat: { value: new V3() }, bare: { value: 0 }, sunD: { value: new V3(.22, .95, .20).normalize() }, spot: { value: vec(NS) }, spotC: { value: Array.from({ length: NS }, () => new V3()) },      // sky：微光那一段的天光；spot：最近的幾盞固定光（鯨骨、熱泉），w 是暗得多快；fwd：平常 1，東西只畫前面，拍照時 0，前後都畫；seat：凍結那一刻鏡頭在哪
  ball: { value: new V4(0, 0, 0, 0) }, whale: { value: new T.Matrix4() },
};

let RS = .25, NU = 1, NZ = 1, Z0 = -40;
/* 地形的尺寸寫死在 shader 裡，要先知道格子多大 */
G.LIB = () => `const int NP=${NP}, ND=${ND}, NS=${NS};
  uniform sampler2D N, H, PATH; uniform float time, res, night, dread, snowT, self, wl, wv, joyA, sky, bare, fwd; uniform vec3 sunD, seat; uniform vec4 joy; uniform vec4 spot[NS]; uniform vec3 spotC[NS]; uniform vec4 pulse[NP], pz[NP], dark[ND], lampK, glowP, ball; uniform vec3 eye, subP, lampP, lampD, lampC;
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
  vec3 spots(vec3 p, vec3 n){ vec3 c=vec3(0.); for(int i=0;i<NS;i++){ vec3 d=spot[i].xyz-p; float l=length(d); c+=spotC[i]*(.22+.78*max(dot(n,d)/max(l,.01),0.))*max(1./(1.+l*l*spot[i].w)-.035,0.); } return c*shade(p); }
  float fogK(float d){ return exp(-d*.019); }
  vec3 deep(vec3 v){ return mix(vec3(.0006,.0022,.0050), vec3(.0019,.0090,.0175), smoothstep(-.1,.95,v.y))*(1.-.45*dread)+sky*(vec3(.0016,.010,.026)*(.25+.75*pow(max(v.y*.5+.5,0.),2.))+vec3(.008,.062,.115)*pow(max(dot(v,sunD),0.),5.)+vec3(.05,.26,.34)*pow(max(dot(v,sunD),0.),26.)); }
  float lamp(vec3 p){ vec3 d=p-lampP; float l=length(d), c=dot(d/max(l,.01),lampD), q=max(1.-l/(lampK.x*1.75),0.); return smoothstep(.80,.965,c)*q*q*lampK.y*5.; }
  float warm(vec3 p){ float q=max(1.-distance(p,subP)/(1.9+3.3*lampK.z),0.); return q*q*lampK.y*lampK.z*.62; }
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
  /* 岩石的起伏：岩壁是一條條直的沖刷溝加一層層的岩層，谷底是亂的稜脈。回傳高低、稜線、細紋 */
  float rid(float v){ return 1.-abs(v*2.-1.); }
  float vein(float v, float wide){ float fw=max(fwidth(v),1e-5); return smoothstep(wide,wide*.25,abs(v-.5)/fw)*smoothstep(.09,.018,fw); }      // 雜訊的等值線，畫成固定粗細的細線；直接用「接近中間值」的話，平的地方會糊成一大塊
  vec3 relief(vec3 w, float fl){
    bool F=fl>.5; float s=w.z+w.x*.62, on=abs(fl*2.-1.); vec2 q=vec2(s,w.y), qa=F?w.xz*.023:vec2(q.x*.031,q.y*.0065), qf=F?w.xz*.12:q*.105;      // 岩壁和谷底二選一，交界的地方收平，才不用兩邊都讀
    float g=texture(N,qa).g, st=texture(N,vec2(q.x*.006,q.y*.082)).g, f1=texture(N,qf).b, r=rid(g); float line=max(vein(g,F?1.7:2.05)*(F?.62:1.),vein(f1,1.35)*(F?.24:.30)); if(!F) line=max(line,vein(st,1.5)*.55);
    return vec3((r*r*(F?.55:.75)+(F?0.:smoothstep(.36,.62,st)*.55)+f1*(F?.30:.24))*on, line*on, f1); }
  /* 掃描點：格子的大小跟著距離走，遠近看起來都一樣細；大小和亮度差很多，才不會像撒彩紙 */
  float dotsAt(vec2 q, float z, float many){ q=q/z; vec2 id=floor(q), r=fract(sin(vec2(dot(id,vec2(127.1,311.7)),dot(id,vec2(269.5,183.3)))+z*7.)*43758.5453); float l=length(fract(q)-.5-(r-.5)*.66), k=fract(r.x*71.7+r.y*13.1); float R=.045+.12*k*k*k*k; return step(fract(k*37.1),many)*smoothstep(R+.10,R-.03,l)*(.22+2.4*k*k*k); }
  vec3 rock(vec3 w, vec3 n, float cav){
    vec3 V=eye-w; float d=length(V); V/=d; float fl=smoothstep(.50,.80,n.y), fr=pow(1.-max(dot(n,V),0.),4.); vec3 re=relief(w,fl);      // fr 用平滑的面算，不然凹凸會變成一塊一塊的藍
   
    // 起伏換成法線：看高低在畫面上怎麼變。遠處變化比一個像素還細，就慢慢收平
    { vec3 px=dFdx(w), py=dFdy(w); float hx=dFdx(re.x), hy=dFdy(re.x), fw=length(px)+length(py); vec3 r1=cross(py,n), r2=cross(n,px); float det=dot(px,r1); vec3 g=sign(det)*(hx*r1+hy*r2); float k=.62*smoothstep(.55,.06,fw); n=normalize(abs(det)*n-g*k); }
    vec2 s=sonarN(w,n,1.); float g2=texture(N,w.xz*.021+w.y*.013).g, gr=re.z;
    vec2 tx=texture(N,vec2(w.z*.8+w.x,w.y*1.9)*.027).rg; float y=w.y*.62+(g2-.5)*.5, fw=fwidth(y)*1.15, br=smoothstep(.40,.60,tx.r), line=smoothstep(fw+.012,.0,abs(fract(y)-.5))*smoothstep(.55,.08,fw)*(.12+.88*br);       // 等高線：細，斷斷續續
    vec3 an=abs(n); vec2 q=fl>.5?w.xz:vec2(w.z+w.x*.62,w.y); q=mat2(.83,.56,-.56,.83)*q; float lo=log2(max(d,2.)/3.6), li=floor(lo), lf=lo-li, z=.060*exp2(li), many=clamp(.10+1.5*smoothstep(.40,.66,g2*.6+re.x*.42),0.,1.); float dots=mix(dotsAt(q,z,many),dotsAt(q,z*2.,many),lf), bar=1.-zone(w.z).y; dots*=1.-.94*bar; float y2=w.y*1.24+(g2-.5)*1.0, f2=fwidth(y2)*1.1; line=mix(line,smoothstep(f2+.010,.0,abs(fract(y2)-.5))*smoothstep(.55,.08,f2)*(.35+.65*br)*1.15,bar);      // bar：影的地盤，沒有光點，只剩一圈一圈的線
    float edge=clamp(cav*1.6,0.,1.), rim=re.y*(.30+.70*gr)*(.18+1.15*smoothstep(.42,.60,tx.g))*smoothstep(90.,20.,d)*(1.-.80*bar)+edge*.13*(.3+re.x*gr*1.6); vec3 c=deep(-V)*(.42+.45*gr);
    vec3 L=normalize(lampP-w), S=normalize(subP-w); c+=lampC*(lamp(w)*max(dot(n,L),0.)*(.10+.62*re.x*gr+.2*gr)*.62 + warm(w)*(.18+.82*max(dot(n,S),0.))*(.05+.75*re.x*(.5+gr)+rim*.35)*.95)*shade(w);
    c+=vec3(.05,.50,.62)*s.x*(.05+.11*re.x*gr+2.0*dots+.95*line+fr*.40+rim*1.25)*1.2 + mix(vec3(.006,.070,.19),vec3(.025,.30,.38),s.y*g2)*s.y*(.022+.15*re.x*gr+2.6*dots+.95*line+fr*.26+rim*1.5)*(.36+1.5*g2);
    c=mix(c,vec3(dot(c,vec3(.10,.45,.45)))*vec3(.80,.98,1.10),bar*.86*min(s.x+s.y,1.));
    c+=whaleLight(w,n)*(.06+.30*re.x+1.2*dots+.30*line+rim*.6+fr*.4)*(.5+g2);
    float jo=joyful(w); if(jo>.001) c+=aurora(w)*jo*(.03+.12*re.x*gr+1.7*dots+.75*line+rim*1.0+fr*.55)*(.35+1.2*g2)*(.75+.25*sin(time*.7+w.y*.35+g2*9.));
    float zy=zone(w.z).x*sky; if(zy>.001) { vec2 cu=w.xz-sunD.xz/sunD.y*(w.y-eye.y); float ca=texture(N,cu*.016+time*vec2(.0035,.002)).g+texture(N,cu*.021-time*vec2(.002,.0038)+.4).g, shaft=smoothstep(.98,1.22,ca); c+=zy*(vec3(.010,.055,.105)*(.18+.82*max(n.y,0.))*(.10+.70*re.x*gr+.6*dots+.20*line+rim*.4+fr*.4)*(.5+g2) + vec3(.05,.27,.36)*shaft*(.15+.85*max(dot(n,sunD),0.))*(.10+.75*re.x*gr+.7*dots+.2*rim)*(.4+g2)*exp(-max(d-10.,0.)*.018)); }
    { vec3 sp=spots(w,n); c+=sp*(.06+.62*re.x*gr+1.0*dots+.25*line+rim*.6+fr*.35)*(.45+g2); float ht=max(sp.r-2.*sp.g,0.); ht*=smoothstep(.02,.20,ht); c+=vec3(1.,.15,.03)*ht*(re.y*3.2+edge*.8)*(.55+.45*sin(time*.9+g2*30.+w.y))*2.; }      // 離熱泉近的裂縫像燒紅的炭
    float ne=night*(1.-smoothstep(2.5,${f(K.NIGHT * 1.6)},distance(w,subP))); c+=vec3(.024,.082,.115)*ne*(.05+.20*re.x+.6*line+1.2*dots+rim*1.2+.5*fr);
    return mix(deep(-V),c,fogK(d)); }\n`;
const DITHER = 'float k=veil(w); if(k<.999 && k<fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))) discard; ';

const RINGV = 88, RINGA = 36;
G.buildScene = map => {
  // 底色
  G.add('water', new T.PlaneGeometry(2, 2), G.mat('in vec3 position; out vec3 v; void main(){ v=transpose(mat3(viewMatrix))*vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.); gl_Position=vec4(position.xy,.99999,1.); }', 'in vec3 v; void main(){ O=vec4(deep(normalize(v)),1.); }', { depthWrite: false, depthTest: false }), T.Mesh, -9);

  // 岩壁和谷底：格子跟著鏡頭走，但永遠落在同一組點上，走動時岩面不會游動
  //  兩種密度：從高處往下看時（結局），密的那種每個三角形只剩幾個像素，顯卡會重複算好幾次，換成稀的
  { const grid = e => { const us = [], zs = []; for (let u = -18; u <= 18.01; u += e) us.push(u); for (let u = 18 + 2 * e, s = 2 * e; u < 59; u += s, s = u < 36 ? 2.5 * e : Math.min(3, s * 1.14)) { us.push(u); us.unshift(-u); }
      for (let z = -16; z < 34; z += e) zs.push(z); for (let z = 34; z < 64; z += Math.max(.5, e)) zs.push(z); for (let z = 64; z < 100; z += 1) zs.push(z); for (let z = 100; z <= 136; z += 2) zs.push(z);
      const P = [], I = [], M = us.length; zs.forEach((z, j) => us.forEach((u, i) => { P.push(u, 0, z); if (i && j) { const k = j * M + i; I.push(k, k - M - 1, k - 1, k, k - M, k - M - 1); } }));
      const g = buf(new T.BufferGeometry(), 'position', P, 3); g.setIndex(new T.BufferAttribute(new Uint32Array(I), 1)); return g; }, g = grid(.25), far = grid(1); U.snap = { value: 0 };      // 稀的間距要能整除 snap 的 2 公尺，移動時地面才不會抖
    G.ground = { near: g, far };
    const gm = face => G.mat('in vec3 position; uniform float snap, face; out vec3 w; out vec2 q; void main(){ q=vec2(position.x,position.z*face+snap); vec4 p=path(q.y); w=vec3(p.x+q.x,p.y+land(q).r,q.y); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
      ROCK + 'in vec3 w; in vec2 q; void main(){ ' + DITHER + 'vec4 h=land(q); vec3 n=normalize(vec3(h.g,sqrt(max(1.-h.g*h.g-h.b*h.b,.0004)),h.b)); O=vec4(rock(w,n,-h.a)*k*k,1.); }', { side: face < 0 ? T.BackSide : T.FrontSide }, { face: { value: face } });
    G.ground.mesh = G.add('rock', g, gm(1)); G.ground.rear = G.add('rock', g, gm(-1)); G.ground.rear.userData.off = true; }      // rear：往後的那一半，只有拍照能回頭看時才畫

  // 岩柱：一百公尺一塊，離鏡頭遠的整塊不畫
  const PV = 'in vec3 position, normal; out vec3 w, n; void main(){ w=position; n=normal; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }', pm = G.mat(PV, ROCK + 'in vec3 w, n; void main(){ ' + DITHER + 'O=vec4(rock(w,normalize(n),0.)*k*k,1.); }'); G.pillars = Array.from({ length: 14 }, () => G.add('rock', new T.BufferGeometry(), pm));

  // 鯨骨：象牙色、有孔有裂紋，長滿會發光的小生物，不出聲也看得到。q 是沿著骨頭多遠（公尺）、繞一圈的角度、粗細、離兩端多近
  G.bones = G.add('bone', new T.BufferGeometry(), G.mat('in vec3 position, normal; in vec4 q; out vec3 w, n; out vec4 b; void main(){ w=position; n=normal; b=q; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }', ROCK + `in vec3 w, n; in vec4 b; void main(){ ${DITHER} vec3 m=normalize(n), V=eye-w; float d=length(V); V/=d; vec2 u=vec2(b.x,abs(b.y-3.14159)*b.z);
    float pit=texture(N,u*vec2(.20,.42)).b, big=texture(N,u*vec2(.050,.12)+b.w).g, seam=vein(texture(N,u*vec2(.022,.24)+.3).g,1.5), hole=smoothstep(.62,.74,pit)*smoothstep(.55,.80,big+.42*(1.-b.w)), hgt=pit*.045-hole*.10+big*.20;
    { vec3 px=dFdx(w), py=dFdy(w); float hx=dFdx(hgt), hy=dFdy(hgt), fw=length(px)+length(py); vec3 r1=cross(py,m), r2=cross(m,px); float det=dot(px,r1); m=normalize(abs(det)*m-sign(det)*(hx*r1+hy*r2)*.55*smoothstep(.22,.02,fw)); }
    vec2 s=sonarN(w,m,.9); float fr=pow(1.-max(dot(m,V),0.),2.6), co=smoothstep(.47,.63,texture(N,vec2(w.x+w.y,w.z)*.034).g)*smoothstep(-.75,.35,m.y+.4*big), ao=.45+.55*smoothstep(-1.,.6,m.y);
    vec2 g=u*5.2; vec2 id=floor(g), rj=fract(sin(vec2(dot(id,vec2(127.1,311.7)),dot(id,vec2(269.5,183.3))))*43758.5453); float px=min(max(fwidth(g.x),fwidth(g.y)),.6), dl=length(fract(g)-.5-(rj-.5)*.6), rad=.06+.26*rj.x*rj.x*rj.x, dt=smoothstep(rad+px,rad-px*.5,dl)*(.2+1.8*rj.y*rj.y);
    vec3 hu=rj.y<.60?vec3(.10,.95,.66):rj.y<.86?vec3(.14,.55,1.):rj.y<.95?vec3(.55,.95,.85):vec3(.70,.32,.98), iv=mix(vec3(.80,.88,.86),vec3(.34,.42,.42),smoothstep(.32,.66,big))*(1.-.55*hole)*(.72+.5*pit);
    vec3 c=deep(-V)*(.5+.5*pit); c+=iv*vec3(.16,.44,.46)*(s.x*(.55+fr*1.4)+s.y*(.20+fr*.75))*ao*1.25+vec3(.05,.45,.45)*seam*(.06*self+s.x*.7+s.y*.35)*.5;
    c+=spots(w,m)*iv*(.55+fr*.9)*ao*(1.-.4*hole)*1.5+vec3(.020,.115,.125)*self*(.10+fr)*smoothstep(14.,46.,d)*iv; c+=hu*dt*co*(.42*self+2.2*s.x+1.1*s.y)*(.65+.35*sin(time*(.8+rj.x*1.6)+rj.y*40.)); c+=vec3(.04,.26,.26)*(fr*.20+.08*co*pit)*self*(.25+co);
    c+=lampC*iv*(lamp(w)*max(dot(m,normalize(lampP-w)),0.)*.55+warm(w)*(.25+.75*max(dot(m,normalize(subP-w)),0.))*1.15)*shade(w)+whaleLight(w,m)*iv*(.8+fr)+aurora(w)*joyful(w)*(.2+fr+dt*.8); float ne=night*(1.-smoothstep(2.5,9.6,distance(w,subP))); c+=vec3(.05,.13,.15)*ne*(.2+fr); O=vec4(mix(deep(-V),c,fogK(d*.8)*mix(1.,shade(w),.9))*k*k,1.); }`));

  // 骨頭上垂下來的細絲，像吊燈：末端一顆亮的，聲波經過一起亮
  { const g = new T.InstancedBufferGeometry(), q = [], I = []; for (let i = 0; i <= 9; i++) { q.push(-1, i / 9, 0, 1, i / 9, 0); if (i) I.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } buf(g, 'position', q, 3); g.setIndex(I); G.hangs = G.window([g], 40, 95);
    G.add('hang', g, G.mat('in vec3 position; in vec4 a; in vec2 b; out vec3 c; out float x, e; void main(){ float t=position.y; vec3 w=a.xyz; w.y-=t*a.w; float ph=time*.55+a.z*.35+b.y*6.; w.x+=sin(ph+t*1.8)*t*t*.16*a.w; w.z+=cos(ph*.83+t*1.4)*t*t*.13*a.w; { vec2 s0=sonar(w); w+=normalize(w-pulse[0].xyz+vec3(0.,.01,0.))*s0.x*t*.35; } vec3 V=normalize(eye-w), s=normalize(cross(vec3(0.,1.,0.),V)); float d=distance(w,eye), tip=smoothstep(.80,.97,t); w+=s*position.x*(mix(.008,.050,tip)*(.7+.6*b.y)+d*.00055); vec2 so=sonar(w); vec3 h=b.x<.62?vec3(.10,.92,.70):b.x<.86?vec3(.16,.50,1.):vec3(.60,.38,1.); float bead=pow(max(0.,sin(t*a.w*13.+b.y*9.)),10.); c=h*(.05+.30*bead+2.6*tip)*(.20*self*(.6+.4*sin(time*1.1+b.y*30.))+2.4*so.x+1.2*so.y)*fogK(d)*smoothstep(2.,6.,d); x=position.x; e=t; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
      'in vec3 c; in float x, e; void main(){ O=vec4(c*exp(-x*x*2.6)*smoothstep(1.,.95,e+x*x*.03),1.); }', Object.assign({ side: T.DoubleSide }, G.ADD)), T.Mesh, 4); }
  // 骨架裡面慢慢飄的光點
  { const n = 700, r = rng(17), P = new Float32Array(n * 3).map(() => r()); G.spore = { value: new V4(0, 0, 0, 0) }; G.add('spore', buf(new T.BufferGeometry(), 'position', P, 3), G.mat('uniform vec4 box; in vec3 position; out vec3 c; void main(){ float z=box.x+position.z*(box.y-box.x); vec4 p=path(z); float t=time*.05; vec3 w=vec3(p.x+(position.x*2.-1.)*7.5+sin(t*7.+position.y*40.)*.8, p.y+1.+fract(position.y+t*(.10+.2*position.x))*13., z+cos(t*5.+position.x*50.)*.9); vec2 s=sonar(w); float d=distance(w,eye), k=fract(position.x*91.7), tw=.35+.65*pow(max(0.,sin(time*(.5+k)+k*60.)),3.); c=mix(vec3(.25,1.,.72),vec3(.45,.60,1.),step(.7,k))*(.30*self*tw+1.2*s.x+.5*s.y)*fogK(d)*smoothstep(1.5,5.,d); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); gl_PointSize=clamp((.035+.05*k*k)*res/gl_Position.w,1.,8.); if(box.w<.5) gl_Position=vec4(2.,2.,2.,1.); }', 'in vec3 c; void main(){ vec2 p=gl_PointCoord*2.-1.; O=vec4(c*max(exp(-dot(p,p)*3.4)-.035,0.),1.); }', G.ADD, { box: G.spore }), T.Points, 7); }

  // 谷底和岩壁的點雲
  { const n = 130000, r = rng(3), P = new Float32Array(n * 3); for (let i = 0; i < n; i++) { P[i * 3] = r() * 2 - 1; P[i * 3 + 1] = r(); P[i * 3 + 2] = r(); }
    G.add('dust', buf(new T.BufferGeometry(), 'position', P, 3), G.mat(`in vec3 position; out vec3 c; void main(){ float z=position.z*120.; z+=120.*floor((eye.z+38.*fwd-z)/120.+.5); vec4 p=path(z); float t=position.x, k=position.y; float u=k<.5 ? sign(t)*(p.z-3.5+abs(t)*8.) : t*(k<.86?p.z:34.); vec4 h=land(vec2(u,z)); vec3 n=vec3(h.g,sqrt(max(1.-h.g*h.g-h.b*h.b,0.)),h.b), w=vec3(p.x+u,p.y+h.r,z)+n*.05; k=fract(k*17.3+t*3.1);
      { vec2 s0=sonar(w); w+=(n+normalize(w-pulse[0].xyz+vec3(0.,.01,0.))*.8)*s0.x*(.10+.55*k*k); }                    // 波掃過時，沙塵被掀起來往外推
      vec2 s=sonarN(w,n,.8); float d=distance(w,eye), tw=.6+.4*sin(time*(1.+k*3.)+k*90.), bio=step(.972,k)*smoothstep(.45,.62,textureLod(N,vec2(w.x,z)*.0125,0.).g); float a=(s.x*2.6+s.y*.62*(.3+k))*(.30+k*k*1.3)*(.12+.88*zone(z).y);
      c=mix(vec3(.04,.36,.55),vec3(.35,1.,.92),clamp(s.x*1.2,0.,1.))*a; c+=mix(vec3(.08,.85,.75),vec3(.55,.25,1.),step(.99,k))*bio*(.05*self+3.*s.x+1.3*s.y)*tw*zone(z).y; c+=spots(w,n)*(.2+k)*.8+vec3(.02,.10,.16)*zone(z).x*sky*k*.6; c+=whaleLight(w,n)*(.3+k)+aurora(w)*joyful(w)*(.2+k)*tw*1.3; c*=fogK(d)*1.2*smoothstep(1.5,5.,d);
      gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); gl_PointSize=clamp((.022+.055*k*k*k+bio*.075)*res/gl_Position.w,1.,9.); if(max(c.g,c.b)<.004 || z<Z0+1. || z>Z0+RS*NZ-2.) gl_Position=vec4(2.,2.,2.,1.); }`,
      'in vec3 c; void main(){ vec2 p=gl_PointCoord*2.-1.; O=vec4(c*max(exp(-dot(p,p)*4.)-.018,0.),1.); }', G.ADD), T.Points, 3); }

  // 海葵：一叢一叢長在谷底，聲波經過一起亮
  { const g = new T.InstancedBufferGeometry(), q = [], I = []; for (let i = 0; i <= 7; i++) { q.push(-1, i / 7, 0, 1, i / 7, 0); if (i) I.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } buf(g, 'position', q, 3); g.setIndex(I); G.weeds = G.window([g], 42, 105);
    G.add('weed', g, G.mat('in vec3 position; in vec4 a; in vec2 b; out vec3 c; out vec2 q; void main(){ if(abs(a.z-eye.z-30.*fwd)>66.){ gl_Position=vec4(2.,2.,2.,1.); return; } float t=position.y; vec3 w=a.xyz; w.y+=t*a.w; w.x+=sin(time*.9+a.x*.6+t*1.6+b.y*2.)*t*t*.28; w.z+=cos(time*.7+a.z*.7+t*1.3)*t*t*.22; vec3 V=normalize(eye-w), s=normalize(cross(vec3(0.,1.,0.),V)); float d=distance(w,eye); w+=s*position.x*(.012+.035*smoothstep(.78,1.,t)+d*.0006); vec2 so=sonar(w); vec3 h=b.x<.45?vec3(.05,.95,.80):b.x<.8?vec3(.16,.42,1.):b.x<.95?vec3(.72,.22,1.):vec3(.35,.95,.40); c=h*(.03+.2*t+1.7*smoothstep(.72,1.,t))*(.05*self+1.1*joyful(w)+3.2*so.x+1.5*so.y)*(.7+.3*sin(time*1.7+b.y*6.28))*fogK(d)*smoothstep(4.,10.,d); q=vec2(position.x,t); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
      'in vec3 c; in vec2 q; void main(){ O=vec4(c*exp(-q.x*q.x*2.4)*smoothstep(1.,.80,q.y+q.x*q.x*.16),1.); }', Object.assign({ side: T.DoubleSide }, G.ADD)), T.Mesh, 3); }
};

/* 換一張圖：重做岩柱和海葵 */
G.placeScene = map => {
  const noise = Core.noise(), a = new V3(), b = new V3(), ax = new V3(), e1 = new V3(), e2 = new V3(), c = new V3(), v = new V3();
  G.pillars.forEach((mesh, ci) => { const P = [], I = [], z0 = ci * 100 - 20; mesh.userData.z = z0 + 50;
  for (const q of map.rocks) { if (q.z < z0 && ci || q.z >= z0 + 100 && ci < G.pillars.length - 1) continue;
    a.set(...q.a); b.set(...q.b); ax.subVectors(b, a).normalize(); e1.set(ax.y > .9 ? 1 : 0, ax.y > .9 ? 0 : 1, 0).cross(ax).normalize(); e2.crossVectors(ax, e1); const base = P.length / 3, spire = !q.beam && map.at(q.z).solo ? 1 : 0;
    for (let i = 0; i <= RINGV; i++) { const t = i / (RINGV - 1), cap = i === RINGV, R = cap ? .02 : map.rad(q, t); c.lerpVectors(a, b, Math.min(t, 1)); if (cap && !q.beam) c.addScaledVector(ax, R * 6 + .7);
      for (let j = 0; j < RINGA; j++) { const an = j / RINGA * Math.PI * 2; v.copy(e1).multiplyScalar(Math.cos(an)).addScaledVector(e2, Math.sin(an)); const x = c.x + v.x * R, y = c.y + v.y * R, z = c.z + v.z * R;
        const n = Core.tap(noise, x * .045 + y * .03 + q.seed, z * .045 - y * .037, 0) - .5, m = Core.tap(noise, x * .05 + q.seed, y * .06 + z * .05, 1) - .5, st = (Core.tap(noise, (z + x * .62) * .006, (y - .16) * .082, 1) + Core.tap(noise, (z + x * .62) * .006, y * .082, 1) + Core.tap(noise, (z + x * .62) * .006, (y + .16) * .082, 1)) / 3, fl = Core.tap(noise, (Math.cos(an) * R + z * .3 + q.seed) * .055, y * .010 + q.seed * .1, 1), k = 1 + n * .42 + m * .22 + (Core.smooth(.38, .60, st) - .5) * (q.beam ? .10 : .26) - (1 - Math.abs(fl * 2 - 1)) ** 3 * .24; const sp = spire * Core.smooth(11, 24, c.y - map.fy(q.z)), kk = k * (1 - .93 * sp); P.push(c.x + v.x * R * kk, c.y + v.y * R * kk + sp * sp * 7, c.z + v.z * R * kk); } }
    for (let i = 0; i < RINGV; i++) for (let j = 0; j < RINGA; j++) { const k = base + i * RINGA + j, l = base + i * RINGA + (j + 1) % RINGA; I.push(k, l, k + RINGA, l, l + RINGA, k + RINGA); }
  }
  const g = buf(new T.BufferGeometry(), 'position', P, 3); g.setIndex(new T.BufferAttribute(new Uint32Array(I), 1)); g.computeVertexNormals();
  // 法線一律朝外：岩柱的軸線在裡面
  mesh.geometry.dispose(); mesh.geometry = g; });
  bones(map);
  const r = rng(map.seed * 31 + 5), A = [], B = [];
  for (const { z, u, tone } of map.weeds) { const m = 14 + r() * 46 | 0; for (let i = 0; i < m; i++) { const an = r() * 6.28, d = Math.sqrt(r()) * (.5 + r() * 1.1), Z = z + Math.sin(an) * d, x = map.cx(Z) + u + Math.cos(an) * d, y = map.height(x, Z); if (y - map.fy(Z) > 4) continue; A.push(x, y - .05, Z, (.35 + r() * 1.1) * (1.2 - d * .35)); B.push(tone, r()); } }
  G.weeds.set(A, B);
};
/* 骨頭：沿著彎的線掃出管子。脊椎一節一節鼓起來，上面有棘突；頭骨扁而寬 */
function bones(map) {
  const P = [], Q = [], I = [], M = 18, noise = Core.noise(), up = new V3(0, 1, 0), zed = new V3(0, 0, 1), e1 = new V3(), e2 = new V3(), tn = new V3(), c = new V3(), r = rng(map.seed + 77), A = [], B = [], S = Core.smooth;
  for (const b of map.bows) { const cv = new T.CatmullRomCurve3(b.pts.map(p => new V3(...p))), len = cv.getLength(), n = Math.ceil(len / (b.kind === 'spine' ? .16 : .26)), base = P.length / 3, at = t => { const k = t * (b.R.length - 1), i = Math.min(b.R.length - 2, Math.floor(k)); return b.R[i] + (b.R[i + 1] - b.R[i]) * (k - i); };
    for (let i = 0; i <= n; i++) { const t = i / n, l = t * len; cv.getPointAt(t, c); cv.getTangentAt(t, tn); e1.crossVectors(b.kind === 'rib' ? zed : up, tn).normalize(); e2.crossVectors(tn, e1); let R = at(cv.getUtoTmapping(t)), fin = 0, wing = 0, fx = 1, fy = 1; const cap = i === 0 || i === n ? .04 : i === 1 || i === n - 1 ? .72 : 1;
      if (b.kind === 'spine') { const v = (l / 1.75) % 1, k = Math.sin(v * Math.PI); R *= .56 + .46 * Math.pow(k, .35) + .10 * (S(.0, .10, v) * S(.24, .14, v) + S(1, .90, v) * S(.76, .86, v)); fin = 1.9 * Math.pow(k, 6) * R; wing = .85 * Math.pow(k, 7) * R; }
      if (b.kind === 'rib') { R *= 1 + .75 * S(.9, .1, l) + .10 * Math.sin(l * 2.1 + b.seed) - .30 * S(len - 1.8, len, l); fx = .74; fy = 1.32; }      // 肋骨是扁的，接脊椎的那一頭鼓起來
      if (b.kind === 'jaw') { fx = .8; fy = 1.35; }
      for (let j = 0; j <= M; j++) { const a = j / M * Math.PI * 2, s = Math.sin(a), co = Math.cos(a), k = (1 + (Core.tap(noise, c.x * .09 + co * .12 + b.seed, c.z * .09 + c.y * .07 + s * .10, 0) - .5) * .30 + (Core.tap(noise, l * .16 + b.seed + co * .05, s * .12, 1) - .5) * .22) * R * cap; let x = co * k * fx, y = s * k * fy; if (b.kind === 'skull') { x *= 1.7; y *= s > 0 ? .95 : .45; } if (s > .92) y += fin; if (Math.abs(co) > .92) x += Math.sign(co) * wing; P.push(c.x + e1.x * x + e2.x * y, c.y + e1.y * x + e2.y * y, c.z + e1.z * x + e2.z * y); Q.push(l + b.seed * 3, a, Math.max(R, .3), Math.min(1, Math.min(l, len - l) / 1.2)); if (i && j < M) { const p = base + (i - 1) * (M + 1) + j; I.push(p, p + 1, p + M + 1, p + 1, p + M + 2, p + M + 1); } } }
    // 垂絲：一叢一叢，掛在比較高的骨頭底下
    const N1 = Math.round(len * (b.kind === 'spine' ? 15 : b.kind === 'rib' ? 8 : 9)); for (let i = 0; i < N1; i++) { const t = Math.pow(r(), b.kind === 'rib' ? 1.5 : 1); cv.getPointAt(t, c); const h = c.y - map.fy(c.z), cl = Core.tap(noise, c.x * .05 + b.seed, c.z * .05, 1); if (h < 5 || cl < .44) continue; const R = at(t); A.push(c.x + (r() - .5) * R * 1.4, c.y - R * .8, c.z + (r() - .5) * R * 1.6, Math.min(h - 3, (.35 + 2.6 * r() * r()) * (b.kind === 'spine' ? 1.25 : 1))); B.push(r(), r()); } }
  const g = buf(buf(new T.BufferGeometry(), 'position', P, 3), 'q', Q, 4); g.setIndex(new T.BufferAttribute(new Uint32Array(I), 1)); g.computeVertexNormals(); { const a = g.attributes.normal.array; for (let i = 0; i < a.length / 3; i += M + 1) for (let k = 0; k < 3; k++) { const p = i * 3 + k, q = (i + M) * 3 + k; a[p] = a[q] = (a[p] + a[q]) / 2; } } G.bones.geometry.dispose(); G.bones.geometry = g; G.bones.userData.z = map.bows.length ? (map.bones.z0 + map.bones.z1) / 2 : 1e9; G.bones.userData.far = 170; G.hangs.set(A, B); G.spore.value.set(map.bones.z0 + 12, map.bones.z1, 0, map.bows.length ? 1 : 0);
}
/* 每格：離太遠的整塊不畫；挑最近的幾盞固定光 */
G.updateScene = (map, eye) => { const all = U.fwd.value < .5, z = eye.z - (all ? 31 : 0); G.ground.rear.userData.off = !all;
  { const up = eye.y - map.fy(eye.z), m = G.ground.mesh; m.geometry = up > (m.geometry === G.ground.far ? 13 : 15) ? G.ground.far : G.ground.near; }
  G.weeds.update(z); G.hangs.update(z); G.spore.value.w = map.bows.length && eye.z > map.bones.z0 - 70 && eye.z < map.bones.z1 + 30 ? 1 : 0; for (const m of [...G.pillars, G.bones]) m.userData.off = m.userData.z - eye.z > (m.userData.far || 185) || m.userData.z - eye.z < -85;
  const near = map.lights.map(q => [q, Math.abs(q.z - eye.z - (all ? 0 : 14))]).filter(q => q[1] < 32).sort((a, b) => a[1] - b[1]); for (let i = 0; i < NS; i++) { const q = near[i], C = U.spotC.value[i]; if (q) { U.spot.value[i].set(q[0].x, q[0].y, q[0].z, q[0].k); C.set(...q[0].c).multiplyScalar(Core.smooth(32, 21, q[1]) * U.self.value); } else C.set(0, 0, 0); }
};
})();
