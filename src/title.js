/* ============================================================
   title.js — 標題的兩個字，還有調亮度用的那頭鯨
   字跟海底是同一種東西：一堆光點，平常只有一點點亮，第一圈聲波掃到就亮起來，然後散進水裡（D026）。
   ============================================================ */
(function () {
'use strict';
const T = THREE, { rng, clamp } = Core, U = G.U, V3 = T.Vector3, FONT = '"Noto Serif TC", "Source Han Serif TC", "PMingLiU", "MingLiU", serif';
const at = { O: { value: new V3() }, X: { value: new V3() }, Y: { value: new V3() }, since: { value: -1 } };      // 字的左上角、往右一個字高、往上一個字高；第一聲之後過了幾秒

G.buildName = () => {
  // 把字畫在看不見的畫布上，挑有墨的地方撒點；筆畫的邊上撒密一點，才看得出是宋體
  const S = 300, c = document.createElement('canvas'); c.width = S * 2.6; c.height = S * 1.25; const x = c.getContext('2d', { willReadFrequently: true }); x.font = `${S}px ${FONT}`; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff'; x.fillText('尋', S * .04, S * .98); x.fillText('鯨', S * 1.36, S * .98);
  const W = c.width, H = c.height, d = x.getImageData(0, 0, W, H).data, ink = (i, j) => i < 0 || j < 0 || i >= W || j >= H ? 0 : d[(j * W + i) * 4 + 3], r = rng(21), P = [], Q = []; let guard = 0;
  while (P.length < 15000 * 3 && guard++ < 900000) { const i = r() * W | 0, j = r() * H | 0; if (ink(i, j) < 128) continue; const e = [[3, 0], [-3, 0], [0, 3], [0, -3]].some(([a, b]) => ink(i + a, j + b) < 128) ? 1 : 0; if (!e && r() < .55) continue; P.push((i + r()) / S, 1 - (j + r()) / S, (r() - .5) * .04); Q.push(r(), e); }
  if (!P.length) { P.push(0, 0, 0); Q.push(0, 0); }
  // 底下墊一層淡淡的字，筆畫才清楚；聲波掃到就交給光點，這層退掉
  const tex = new T.CanvasTexture(c); tex.minFilter = T.LinearMipmapLinearFilter; tex.generateMipmaps = true; const ex = { O0: at.O, X0: at.X, Y0: at.Y, since: at.since };
  G.add('name', G.buf(new T.BufferGeometry(), 'position', [0, 1 - H / S, 0, W / S, 1 - H / S, 0, 0, 1, 0, 0, 1, 0, W / S, 1 - H / S, 0, W / S, 1, 0], 3), G.mat('uniform vec3 O0, X0, Y0; in vec3 position; out vec2 q; out vec3 w; void main(){ q=position.xy; w=O0+X0*position.x+Y0*position.y; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }',
    `uniform sampler2D M; uniform float since; in vec2 q; in vec3 w; void main(){ float a=texture(M,vec2(q.x/${(W / S).toFixed(3)},1.+(q.y-1.)/${(H / S).toFixed(3)})).a, age=since<0.?-1.:since-distance(w,subP)/WAVE, on=age<0.?1.:exp(-age*26.); a=smoothstep(.30,.70,a); float n=texture(N,q*.42+time*.004).g; O=vec4(vec3(.030,.170,.215)*a*(.35+1.3*n)*on,1.); }`, Object.assign({ depthTest: false, side: T.DoubleSide }, G.ADD), Object.assign({ M: { value: tex } }, ex)), T.Mesh, 11);
  G.add('name', G.buf(G.buf(new T.BufferGeometry(), 'position', P, 3), 'q', Q, 2), G.mat(`uniform vec3 O0, X0, Y0; uniform float since; in vec3 position; in vec2 q; out vec3 c; void main(){
      vec3 w=O0+X0*position.x+Y0*position.y+normalize(cross(X0,Y0))*position.z*length(X0); float k=fract(q.x*37.7); w+=X0*.0025*sin(time*(.5+k)+q.x*50.)+Y0*.0025*cos(time*(.4+k)+q.x*70.);
      float age=since<0.?-1.:since-distance(w,subP)/WAVE, hit=age<0.?0.:exp(-age*1.5); vec3 n=vec3(textureLod(N,position.xy*.31+.1,0.).rg,textureLod(N,position.yx*.27+.6,0.).b)-.5;
      if(age>0.){ float g=1.-exp(-age*.55); w+=normalize(w-subP)*g*(1.2+3.5*k)+(n*9.+vec3(0.,1.4,0.))*g*g*(.5+k)+normalize(w-subP)*exp(-age*7.)*sin(min(age*9.,3.14))*.5; }
      float tw=.72+.28*sin(time*(.7+k*1.6)+q.x*90.), on=age<0.?1.:exp(-age*.85)+hit*1.1; c=mix(vec3(.10,.50,.60),vec3(.42,.95,1.),.30*q.y+.60*hit)*(.07+.20*q.y+1.5*k*k*k*k*k)*tw*on; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); gl_PointSize=clamp((.012+.026*k*k*k*k+.010*hit)*length(X0)/1.8*res/gl_Position.w,1.,9.); }`,
    'in vec3 c; void main(){ vec2 p=gl_PointCoord*2.-1.; O=vec4(c*max(exp(-dot(p,p)*3.)-.04,0.),1.); }', Object.assign({ depthTest: false }, G.ADD), ex), T.Points, 11);
};
/* 擺在標題鏡頭的左上角：不管視窗多寬，離左邊和上面都一樣遠。鏡頭開走之後字留在原地 */
const F = new V3(), Rt = new V3(), Up = new V3();
G.placeName = (from, to, fov, aspect) => { const D = 11, h = Math.tan(fov * Math.PI / 360) * D / G.cam.zoom, size = Math.min(h * .40, h * aspect * .36); F.subVectors(to, from).normalize(); Rt.crossVectors(F, new V3(0, 1, 0)).normalize(); Up.crossVectors(Rt, F); at.O.value.copy(from).addScaledVector(F, D).addScaledVector(Rt, -h * aspect * .84).addScaledVector(Up, h * .84 - size); at.X.value.copy(Rt).multiplyScalar(size); at.Y.value.copy(Up).multiplyScalar(size); };
/* since：-1 是還沒出聲；散光之後就不用畫了 */
G.updateName = since => { at.since.value = since; for (const m of G.parts.name) m.userData.off = since > 6; };

/* 調亮度的那頭鯨：跟遊戲畫面走同一條曲線，拉到剛好看得見，遊戲裡最暗的岩石輪廓就剛好看得見 */
const curve = x => { x *= 1.75; const a = clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14)) ** (1 / 2.2); return a + (a * a * (3 - 2 * a) - a) * .18; };
window.Tune = { color: gain => 'rgb(' + [.0030, .0072, .0084].map(v => Math.round(curve(v * gain) * 255)).join() + ')', back: gain => 'rgb(' + [.0004, .0014, .0030].map(v => Math.round(curve(v * gain) * 255)).join() + ')' };
})();
