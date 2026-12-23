/* ============================================================
   whale.js — 鯨：曲面公式描出外形，再灑七萬多個光點（從樣張搬來，加上回應時從頭亮到尾、眼睛）
   位置、方向、亮不亮由 rules.js 決定，這裡只畫。
   ============================================================ */
(function () {
'use strict';
const T = THREE, { mix, rng } = Core, buf = G.buf, LEN = 27, POD = 9;
const key = (ks, t) => { for (let i = 1; i < ks.length; i++) if (t <= ks[i][0]) { const a = ks[i - 1], b = ks[i], p = ks[Math.max(0, i - 2)], n = ks[Math.min(ks.length - 1, i + 1)], u = (t - a[0]) / (b[0] - a[0]), m0 = (b[1] - p[1]) / (b[0] - p[0] || 1) * (b[0] - a[0]), m1 = (n[1] - a[1]) / (n[0] - a[0] || 1) * (b[0] - a[0]), u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * a[1] + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * b[1] + (u3 - u2) * m1; } return ks[ks.length - 1][1]; };
const kw = [[0, .12], [.02, .5], [.06, .92], [.13, 1.42], [.22, 1.86], [.32, 2.05], [.44, 1.86], [.56, 1.42], [.68, .94], [.8, .52], [.9, .27], [1, .16]], kt = [[0, .02], [.02, .16], [.06, .34], [.13, .62], [.19, .98], [.28, 1.42], [.4, 1.62], [.52, 1.46], [.64, 1.12], [.76, .74], [.88, .4], [1, .2]], kb = [[0, .1], [.02, .5], [.06, .98], [.13, 1.62], [.22, 2.15], [.32, 2.2], [.42, 1.8], [.54, 1.28], [.66, .86], [.78, .54], [.9, .3], [1, .16]];
const body = (t, a) => { const c = Math.cos(a), s = Math.sin(a), w = key(kw, t), e = t < .2 ? mix(.72, 1, t / .2) : 1; return [Math.sign(c) * Math.abs(c) ** e * w, s > 0 ? s * key(kt, t) : s * key(kb, t), LEN * (.42 - t)]; };
const pec = side => (u, a) => { const ch = 1.25 * (1 - u * .62) * Math.sqrt(Math.max(0, 1 - u ** 7)) + .02, x = u * 8.2, sw = u * u * 3.1, kn = .09 * Math.max(0, Math.sin(u * 34)) * (Math.cos(a) > .6 ? 1 : 0); return [side * (1.55 + x * .93), -1.15 - x * .30 + Math.sin(a) * .17 * (1 - u * .7) + .35 * Math.sin(u * 3.1), LEN * .42 - .275 * LEN - sw + Math.cos(a) * ch * .62 + kn]; };
const fluke = side => (u, a) => { const ch = (1.75 * (1 - u) ** .72 + .06) * (1 - .35 * Math.exp(-u * 9)), x = u * 4.3; return [side * x, Math.sin(a) * .13 * (1 - u * .8) + u * u * .35, LEN * (.42 - 1) + .55 - u * u * 2.1 - u * .7 + Math.cos(a) * ch * .55 - .2]; };
const dorsal = (u, a) => [Math.cos(a) * .13 * (1 - u), key(kt, .66) - .1 + u * .75, LEN * (.42 - .655) - u * 1.05 + Math.sin(a) * .85 * (1 - u) ** .8];

G.buildWhale = () => {
  const parts = [[body, 170, 72, 0], [pec(1), 60, 20, 1], [pec(-1), 60, 20, -1], [fluke(1), 40, 18, 0], [fluke(-1), 40, 18, 0], [dorsal, 14, 16, 0]], WP = [], WN = [], WA = [], WI = [], r = rng(5);
  const build = (parts, WP, WN, WA, WI) => { let base = 0; parts.forEach(([f, nu, nv, fin], pi) => {
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, a = j / nv * Math.PI * 2, p = f(u, a), e = 1e-3, pu = f(Math.min(1, u + e), a), pm = f(Math.max(0, u - e), a), pa = f(u, a + e * 4), pb = f(u, a - e * 4), n = [0, 1, 2].map(k => pu[k] - pm[k]), m = [0, 1, 2].map(k => pa[k] - pb[k]), c = [n[1] * m[2] - n[2] * m[1], n[2] * m[0] - n[0] * m[2], n[0] * m[1] - n[1] * m[0]], l = Math.hypot(...c) || 1, out = pi ? 1 : Math.sign(c[0] * p[0] + c[1] * p[1]) || 1;
      WP.push(...p); WN.push(...c.map(v => v / l * out)); WA.push(u, pi ? 9 : a, fin * u, pi); if (i && j) { const k = base + i * (nv + 1) + j; WI.push(k, k - 1, k - nv - 1, k - 1, k - nv - 2, k - nv - 1); }
    } base += (nu + 1) * (nv + 1);
  }); }; build(parts, WP, WN, WA, WI);
  // A：x 從頭到尾、y 繞身體一圈的角度（>8 是鰭）、z 胸鰭擺動多少
  const SW = `uniform mat4 whale; vec3 swim(vec3 p, float fin){ float t=(${(LEN * .42).toFixed(2)}-p.z)/${LEN}., a=time*1.25; float y=sin(a-t*2.5)*(.18+2.3*t*t)-sin(a)*.18; p.y+=y; p.z+=cos(a-t*2.5)*p.y*.05*t; float f=abs(fin); p.y+=f*f*sin(time*.62-f*1.3)*2.5; p.z-=f*f*.7*cos(time*.62-f); return p; }\n`, MARK = `
    vec3 marks(vec4 A){ float t=A.x, a=A.y; if(a>8.) return vec3(0.); float s=sin(a), c=abs(cos(a)); float pl=smoothstep(.5,1.,sin(a*46.))*smoothstep(.02,.07,t)*smoothstep(.56,.42,t)*smoothstep(-.12,-.38,s);      // x 腹褶
      float my=mix(.02,-.36,smoothstep(.10,.245,t))+.05*sin(t*30.), mo=smoothstep(.045,.0,abs(s-my))*smoothstep(.262,.25,t); vec2 e=vec2((t-.232)*27.,(s+.13)*1.9); return vec3(pl,mo,length(e)); }                       // y 嘴線、z 離眼睛多遠
    float glowAt(float t){ return glowP.w*(.55+.45*sin(t*8.-time*3.2)); }\n`;        // 回應時一道光從頭流到尾
  const g = buf(buf(buf(new T.BufferGeometry(), 'position', WP, 3), 'normal', WN, 3), 'A', WA, 4); g.setIndex(new T.BufferAttribute(new Uint32Array(WI), 1));
  G.add('whale', g, G.mat(SW + 'in vec3 position, normal; in vec4 A; out vec3 w, n; out vec4 a; void main(){ vec4 p=whale*vec4(swim(position,A.z),1.); w=p.xyz; n=mat3(whale)*normal; a=A; gl_Position=projectionMatrix*viewMatrix*p; }',
    MARK + `in vec3 w, n; in vec4 a; void main(){ vec3 V=eye-w; float d=length(V); V/=d; vec3 m=normalize(n); if(dot(m,V)<0.) m=-m; vec2 s=sonar(w); vec3 k=marks(a); float g=glowAt(a.y>8.?.3:a.x); s.y=max(s.y*.8,g*.55); float fr=pow(1.-max(dot(m,V),0.),2.6), gr=texture(N,vec2(a.x*2.4,a.y*.16)).g, bl=smoothstep(.1,-.5,sin(a.y))*step(a.y,8.);
      vec3 c=deep(-V)*(.5+.5*gr); c*=1.-.6*k.x; c+=vec3(.05,.42,.52)*s.x*(.25+fr*1.6+gr*.5)+vec3(.012,.10,.165)*s.y*(.35+fr*1.9+bl*.8*(1.-k.x)); c+=vec3(.2,1.,.95)*k.y*(.8*s.y+s.x)*.5; c+=lampC*(lamp(w)+warm(w)*.5)*max(dot(m,normalize(lampP-w)),0.)*.12; c+=vec3(.012,.066,.105)*sky*zone(w.z).x*(.12+1.1*pow(max(m.y,0.),1.5))*(.5+gr)*(1.-.5*k.x);
      if(a.y<8. && k.z<.7){ vec2 ev=vec2((a.x-.232)*27.,(sin(a.y)+.13)*1.9); float e=length(ev*vec2(1.,1.3)), lid=smoothstep(-.10,.16,ev.y); c*=mix(.45,1.,smoothstep(.16,.60,e)); c=mix(vec3(.0006,.0025,.004),c,smoothstep(.125,.150,e)); c+=vec3(.30,.95,.88)*smoothstep(.030,.0,abs(e-.165-.02*lid))*(.10+.55*lid)*(.04+s.y+s.x)+vec3(.7,1.,1.)*smoothstep(.034,.012,length(ev-vec2(-.045,.045)))*(.12+.7*s.y+.6*s.x); }        // 眼睛：黑的，上眼皮一道光，裡面一點亮
      O=vec4(mix(deep(-V),c,fogK(d*.72)*wv),1.); }`, { side: T.DoubleSide }));
  const scatter = (n, WP, WN, WA, WI) => { const P = [], Nn = [], A = [], areas = []; let tot = 0; for (let i = 0; i < WI.length; i += 3) { const [a, b, c] = [WI[i] * 3, WI[i + 1] * 3, WI[i + 2] * 3], e = [0, 1, 2].map(k => WP[b + k] - WP[a + k]), f = [0, 1, 2].map(k => WP[c + k] - WP[a + k]); tot += Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) * (WA[WI[i] * 4 + 3] ? 1.5 : 1); areas.push(tot); }
  let t = 0; for (let i = 0; i < n; i++) { const q = (i + r()) / n * tot; while (areas[t] < q) t++; let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const I = [WI[t * 3], WI[t * 3 + 1], WI[t * 3 + 2]], g = (B, s, k) => B[I[0] * s + k] * (1 - u - v) + B[I[1] * s + k] * u + B[I[2] * s + k] * v; for (let k = 0; k < 3; k++) { P.push(g(WP, 3, k)); Nn.push(g(WN, 3, k)); } for (let k = 0; k < 3; k++) A.push(g(WA, 4, k)); A.push(r()); } return { P, Nn, A }; };
  const { P, Nn, A } = scatter(74000, WP, WN, WA, WI);
  G.add('whale', buf(buf(buf(new T.BufferGeometry(), 'position', P, 3), 'normal', Nn, 3), 'A', A, 4), G.mat(SW + MARK + `in vec3 position, normal; in vec4 A; out vec3 c; void main(){ vec4 p=whale*vec4(swim(position+normal*mix(.03,.13,step(.8,A.w)),A.z),1.); vec3 n=normalize(mat3(whale)*normal), V=eye-p.xyz; float d=length(V); V/=d; vec2 s=sonar(p.xyz); vec3 k=marks(A); float fr=pow(1.-abs(dot(n,V)),1.8), r=A.w, t=A.x, body=step(A.y,8.), sn=sin(A.y), g=glowAt(A.y>8.?.3:t); s.y=max(s.y*.8,g*.5);
      float row=body*(smoothstep(.03,.0,abs(sn-.16-.10*sin(t*9.)))+smoothstep(.026,.0,abs(sn+.30-.08*sin(t*7.+1.)))*.8)*step(.3,t)*step(t,.95)*step(.80,r), spot=step(.991,r), flow=.55+.45*sin(t*22.-time*2.4); float I=.05+fr*.42+k.y*.9+k.x*.05; I*=(.035*self+2.2*s.y+3.4*s.x)*mix(1.,.30,pow(abs(dot(normalize(whale[2].xyz),V)),5.)); if(k.z<.26 && body>.5) I=0.;      // 從正後方看，幾萬個點會疊成一顆白球，壓暗
     
      c=mix(vec3(.03,.30,.52),vec3(.42,1.,.95),clamp(fr*.7+s.x+g*.3,0.,1.))*I*(.4+.8*r); c+=vec3(.22,1.,.86)*(row*2.4*flow+spot*1.1)*(.05*self+s.y*1.6+s.x*2.); c*=fogK(d*.72)*.95*wv*shade(p.xyz)*smoothstep(1.5,5.,d);
      gl_Position=projectionMatrix*viewMatrix*p; gl_PointSize=clamp((.055+.05*r+(row+spot)*.10)*res/gl_Position.w,1.,14.); }`, 'in vec3 c; void main(){ vec2 p=gl_PointCoord*2.-1.; O=vec4(c*max(exp(-dot(p,p)*3.4)-.035,0.),1.); }', G.ADD), T.Points, 3);

  // ---------- 海溝底的鯨群：平常在黑暗裡看不見，回應了才亮。九頭各自畫、共用一份形狀；用 instancing 畫點，在 D3D11 上會又慢又錯位（D024） ----------
  const PW = SW.replace('a=time*1.25', 'a=time*1.05+id*1.7').replace(/time\*\.62/g, '(time*.55+id*2.1)').replace('uniform mat4 whale;', 'uniform mat4 pm; uniform float pg, id;');
  const wp = [], wn = [], wa = [], wi = []; build([[body, 56, 26, 0], [pec(1), 18, 8, 1], [pec(-1), 18, 8, -1], [fluke(1), 14, 8, 0], [fluke(-1), 14, 8, 0]], wp, wn, wa, wi); const mg = buf(buf(buf(new T.BufferGeometry(), 'position', wp, 3), 'normal', wn, 3), 'A', wa, 4); mg.setIndex(wi);
  const q = scatter(11000, wp, wn, wa, wi), qg = buf(buf(buf(new T.BufferGeometry(), 'position', q.P, 3), 'normal', q.Nn, 3), 'A', q.A, 4);
  G.pod = Array.from({ length: POD }, (_, i) => {
    const ex = { pm: { value: new T.Matrix4() }, pg: { value: 0 }, id: { value: i } };
    const skin = G.add('pod', mg, G.mat(PW + 'in vec3 position, normal; in vec4 A; out vec3 w, n; out vec4 a; void main(){ a=A; vec4 p=pm*vec4(swim(position,A.z),1.); w=p.xyz; n=mat3(pm)*normal; gl_Position=projectionMatrix*viewMatrix*p; }',
      'uniform float pg, id; in vec3 w, n; in vec4 a; void main(){ vec3 V=eye-w; float d=length(V); V/=d; vec3 m=normalize(n); if(dot(m,V)<0.) m=-m; float fr=pow(1.-max(dot(m,V),0.),2.2), gg=pg*smoothstep(4.,11.,d), gr=texture(N,vec2(a.x*1.7,a.y*.21)).g, t=a.x, pl=a.y<8.?smoothstep(.55,1.,sin(a.y*38.))*smoothstep(.03,.08,t)*smoothstep(.54,.40,t)*smoothstep(-.12,-.38,sin(a.y)):0., flow=.55+.45*sin(t*9.-time*2.4+id*2.); if(gg<.999 && gg<fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))) discard; vec3 c=mix(vec3(.002,.013,.028),vec3(.018,.155,.235),(.10+.90*pow(max(m.y,0.),1.4))*(.35+1.1*gr))*(.6+.9*flow)+vec3(.05,.42,.52)*fr*(.35+.6*flow); c*=(1.-.55*pl)*pg; c+=lampC*lampK.y*.10*max(dot(m,normalize(subP-w)),0.)*exp(-distance(w,subP)*.05); O=vec4(mix(deep(-V),c,fogK(d*.55)),1.); }', { side: T.DoubleSide }, ex));
    const dots = G.add('pod', qg, G.mat(PW + 'in vec3 position, normal; in vec4 A; out vec3 c; void main(){ vec4 p=pm*vec4(swim(position+normal*.05,A.z),1.); vec3 n=normalize(mat3(pm)*normal), V=eye-p.xyz; float d=length(V); V/=d; float fr=pow(1.-abs(dot(n,V)),1.8), flow=.5+.5*sin(A.x*9.-time*2.4+id*2.), sn=sin(A.y), row=step(A.y,8.)*smoothstep(.05,.0,abs(sn-.16-.10*sin(A.x*9.)))*step(.3,A.x)*step(.72,A.w), big=max(step(.975,A.w),row); c=mix(vec3(.05,.42,.62),vec3(.55,1.,.95),clamp(fr*.8+big*.5,0.,1.))*(.07+fr*.70+big*1.7)*(.35+.9*A.w)*pg*(.45+1.1*flow)*fogK(d*.55)*smoothstep(2.,7.,d); gl_Position=projectionMatrix*viewMatrix*p; gl_PointSize=clamp((.060+.05*A.w+big*.10)*res/gl_Position.w,1.,12.); }', 'in vec3 c; void main(){ vec2 p=gl_PointCoord*2.-1.; O=vec4(c*max(exp(-dot(p,p)*3.4)-.035,0.),1.); }', G.ADD, ex), T.Points, 3);
    return { ex, all: [skin, dots] };
  });
};
/* 每格：九頭鯨各自繞著船游，遠近高低都不同；w.kin 是有幾頭回應了 */
const glow = new Float32Array(POD), eu = new T.Euler(), sc = new T.Vector3(); let podT = 0;
G.updatePod = (w, dt) => {
  if (w.kin) podT += dt; const s = w.kin ? Rules.stage(w.map, w.stage) : null;
  for (let i = 0; i < POD; i++) {      // 裡面一圈三頭、外面一圈六頭。鏡頭一開始在兩圈裡面（15 公尺），最後升到 32 公尺高往下看，都不會碰到
    const on = i < w.kin ? 1 : 0, late = w.duet && w.duet.won ? Math.max(0, w.duet.wt - .4 - i % 3 * .5) : w.duet ? Math.max(0, w.duet.t - (i % 3) * .55) : 9; glow[i] = Core.damp(glow[i], on && late > 0 || glow[i] > .5 ? on : 0, on ? 1.5 : 4, dt); const { ex, all } = G.pod[i]; ex.pg.value = glow[i]; for (const m of all) m.userData.off = glow[i] < .01; if (!s || glow[i] < .001 && !on) continue;
    const inner = i < 3, k = inner ? i / 3 : (i - 3) / 6, R = inner ? 22 : 36 + [0, 2.5, -1.5, 1, 3, -.5][i - 3], h = inner ? [3.2, 5.5, 1.6][i] : [10, 13.5, 8.5, 12, 9.5, 14][i - 3], a = s.yaw + (inner ? .55 : .2) + (inner ? k : [0, 2, 4, 1, 3, 5][i - 3] / 6) * Math.PI * 2 + podT * (4.6 / R), big = [.92, 1.0, .82, 1.18, 1.05, 1.25, 1.1, 1.22, 1.0][i];
    ex.pm.value.makeRotationFromEuler(eu.set(.05 * Math.sin(podT * .3 + i), a + Math.PI / 2, .16 + .1 * Math.sin(podT * .21 + i * 2), 'YXZ')).scale(sc.setScalar(big)).setPosition(s.x + Math.sin(a) * R, s.y + h + 1.2 * Math.sin(podT * .24 + i * 1.3), s.z + Math.cos(a) * R);
  }
};
})();
