/* ============================================================
   gl.js — 畫布、全螢幕 pass、泛光、最後一關放大銳化、自動調內部解析度（從樣張的 common.js 搬來）
   掛在 window.G。
   ============================================================ */
(function () {
'use strict';
const T = THREE, { clamp } = Core, G = window.G = { q: new URLSearchParams(location.search) };

const R = G.r = new T.WebGLRenderer({ canvas: document.getElementById('view'), antialias: false, powerPreference: 'high-performance' });
R.setPixelRatio(1); R.autoClear = false; R.outputColorSpace = T.LinearSRGBColorSpace; R.toneMapping = T.NoToneMapping;      // 色調和 sRGB 都在自己的最後一關做
const gl = G.gl = R.getContext(); gl.getExtension('EXT_color_buffer_float'); const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');

/* ---------- 全螢幕 pass ---------- */
const tri = new T.BufferGeometry(); tri.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam = new T.Camera(), sc = new T.Scene(), quad = new T.Mesh(tri); quad.frustumCulled = false; sc.add(quad);
G.HEAD = 'precision highp float; precision highp int; precision highp sampler2D;\n';
G.pass = (frag, uniforms = {}) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, uniforms, depthTest: false, depthWrite: false,
  vertexShader: 'in vec3 position; out vec2 uv; void main(){ uv = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: G.HEAD + 'in vec2 uv; layout(location=0) out vec4 O;\n' + frag });
G.blit = (mat, target = null) => { quad.material = mat; R.setRenderTarget(target); R.render(sc, cam); };
G.rt = (w, h, o = {}) => new T.WebGLRenderTarget(w, h, Object.assign({ type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, generateMipmaps: false }, o));

/* ---------- 泛光：一路縮小再一路加回來 ---------- */
G.Bloom = class {
  constructor(levels) {
    this.n = levels; this.a = []; this.b = [];
    this.down = G.pass('uniform sampler2D t; uniform vec2 px; uniform float knee; vec3 s(vec2 d){ return min(textureLod(t, uv+d*px, 0.).rgb, vec3(60.)); } void main(){ vec3 c = s(vec2(0.))*4. + s(vec2(-1.,-1.)) + s(vec2(1.,-1.)) + s(vec2(-1.,1.)) + s(vec2(1.,1.)); c += (s(vec2(-2.,0.)) + s(vec2(2.,0.)) + s(vec2(0.,-2.)) + s(vec2(0.,2.)))*.5; c /= 10.; if(knee>0.){ float l = max(c.r, max(c.g, c.b)); c *= smoothstep(knee*.4, knee*1.6, l); } O = vec4(c, 1.); }', { t: { value: null }, px: { value: new T.Vector2() }, knee: { value: 0 } });
    this.up = G.pass('uniform sampler2D t, lo; uniform vec2 px; uniform float w; void main(){ vec3 c = textureLod(lo, uv, 0.).rgb*4.; c += (textureLod(lo, uv+vec2(px.x,0.),0.).rgb + textureLod(lo, uv-vec2(px.x,0.),0.).rgb + textureLod(lo, uv+vec2(0.,px.y),0.).rgb + textureLod(lo, uv-vec2(0.,px.y),0.).rgb)*2.; c += textureLod(lo, uv+px,0.).rgb + textureLod(lo, uv-px,0.).rgb + textureLod(lo, uv+vec2(px.x,-px.y),0.).rgb + textureLod(lo, uv+vec2(-px.x,px.y),0.).rgb; O = vec4(textureLod(t, uv, 0.).rgb + c/16.*w, 1.); }', { t: { value: null }, lo: { value: null }, px: { value: new T.Vector2() }, w: { value: 1 } });
  }
  size(w, h) { for (const x of [...this.a, ...this.b]) x.dispose(); this.a = []; this.b = []; for (let i = 0; i < this.n; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); this.a.push(G.rt(w, h)); this.b.push(G.rt(w, h)); } }
  run(src, knee, spread) {
    let s = src; for (let i = 0; i < this.n; i++) { const u = this.down.uniforms; u.t.value = s.texture; u.px.value.set(1 / s.width, 1 / s.height); u.knee.value = i ? 0 : knee; G.blit(this.down, this.a[i]); s = this.a[i]; }
    let lo = this.a[this.n - 1]; for (let i = this.n - 2; i >= 0; i--) { const u = this.up.uniforms; u.t.value = this.a[i].texture; u.lo.value = lo.texture; u.px.value.set(1 / lo.width, 1 / lo.height); u.w.value = spread; G.blit(this.up, this.b[i]); lo = this.b[i]; }
    return lo.texture;
  }
};

/* ---------- 最後一關：把低解析度畫面放大到視窗，順便反鋸齒、銳化、加顆粒 ---------- */
G.final = () => G.pass(`uniform sampler2D t; uniform vec2 px; uniform float time, sharp, grain;
  float L(vec3 c){ return dot(c, vec3(.299,.587,.114)); }
  void main(){
    vec3 m = textureLod(t, uv, 0.).rgb, a = textureLod(t, uv+px*vec2(-1.,-1.)*.5,0.).rgb, b = textureLod(t, uv+px*vec2(1.,-1.)*.5,0.).rgb, c = textureLod(t, uv+px*vec2(-1.,1.)*.5,0.).rgb, d = textureLod(t, uv+px*.5,0.).rgb;
    float la=L(a), lb=L(b), lc=L(c), ld=L(d), lm=L(m), mn=min(lm,min(min(la,lb),min(lc,ld))), mx=max(lm,max(max(la,lb),max(lc,ld)));
    vec2 dir = vec2(-((la+lb)-(lc+ld)), (la+lc)-(lb+ld)); float k = max((la+lb+lc+ld)*.03, .008); dir = clamp(dir/(min(abs(dir.x),abs(dir.y))+k), -6., 6.)*px;
    vec3 A = .5*(textureLod(t, uv+dir*(1./3.-.5),0.).rgb + textureLod(t, uv+dir*(2./3.-.5),0.).rgb), B = A*.5 + .25*(textureLod(t, uv-dir*.5,0.).rgb + textureLod(t, uv+dir*.5,0.).rgb);
    float lB = L(B); vec3 r = (lB<mn || lB>mx) ? A : B; if (mx-mn < .03) r = m;
    r += clamp((m - (a+b+c+d)*.25)*sharp, -.08, .08);
    float n = fract(sin(dot(gl_FragCoord.xy + fract(time)*97., vec2(12.9898,78.233)))*43758.5453) - .5;
    O = vec4(r + n*grain, 1.);
  }`, { t: { value: null }, px: { value: new T.Vector2() }, time: { value: 0 }, sharp: { value: .7 }, grain: { value: .02 } });

/* ---------- 內部解析度：看每格花多久，太重就降、有餘裕就升 ---------- */
const Q = G.quality = { scale: +(G.q.get('scale') || .7), lock: G.q.has('scale'), lo: .45, hi: .95, gpu: 0, W: 0, H: 0, w: 0, h: 0, target: 11.5, max: 14 };      // 超過 max 才降（降到略低於 max 就好）、低於 target 才升，中間不動：有些畫面的時間花在頂點，一直降只會變糊、省不到時間（D024）
let onSize = null, qs = [], acc = [], gaps = [], wait = 0, heavy = 0, cur = null;
const inner = () => { Q.w = Math.max(320, Math.round(Q.W * Q.scale / 2) * 2); Q.h = Math.max(180, Math.round(Q.H * Q.scale / 2) * 2); onSize(Q.w, Q.h, Q.W, Q.H); };
G.resize = () => { const d = Math.min(devicePixelRatio || 1, 2); Q.W = Math.max(2, Math.round(innerWidth * d)); Q.H = Math.max(2, Math.round(innerHeight * d)); R.setSize(Q.W, Q.H, false); inner(); };
G.onSize = f => { onSize = f; G.resize(); addEventListener('resize', G.resize); };
/* 存圖：換成指定的大小畫一張，馬上收下來，再換回去 */
G.shoot = async (W, H, draw) => { const s = Q.scale, old = [Q.W, Q.H]; Q.W = W; Q.H = H; Q.scale = 1; R.setSize(W, H, false); inner(); draw(); const blob = await new Promise((ok, no) => R.domElement.toBlob(b => b ? ok(b) : no(new Error('toBlob')), 'image/png')); [Q.W, Q.H] = old; Q.scale = s; G.resize(); wait = 14; return blob; };
G.beginGpu = () => { if (timer && qs.length < 6) { cur = gl.createQuery(); gl.beginQuery(timer.TIME_ELAPSED_EXT, cur); } };
G.endGpu = () => { if (cur) { gl.endQuery(timer.TIME_ELAPSED_EXT); qs.push(cur); cur = null; } };
const setScale = v => { v = Math.round(clamp(v, Q.lo, Q.hi) * 100) / 100; if (Math.abs(v - Q.scale) < .03) return; Q.scale = v; inner(); wait = 14; };
G.govern = raw => {
  while (qs.length) { const x = qs[0]; if (!gl.getQueryParameter(x, gl.QUERY_RESULT_AVAILABLE)) break; qs.shift(); if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) acc.push(gl.getQueryParameter(x, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(x); }
  if (wait-- > 0) { acc.length = gaps.length = 0; return; }
  if (timer) { if (acc.length < 24) return; const s = acc.sort((a, b) => a - b), ms = Q.gpu = s[s.length >> 1]; acc = []; heavy = ms > Q.max ? heavy + 1 : 0; if (!Q.lock) {
    // 連續兩次都太重才降（換場景那一下不算），降到略低於 max 就好；有餘裕就升，一次最多 .05。以前升的步子太小會被忽略，掉下去就回不來
    if (heavy > 1) { heavy = 0; setScale(Q.scale * Math.sqrt(clamp((Q.max - 1) / ms, .5, 1))); } else if (ms < Q.target - 1) setScale(Math.min(Q.scale * Math.sqrt(Q.target / ms), Q.scale + .05)); } return; }
  // 沒有顯卡計時的裝置：看每幀間隔，只降不升，免得來回跳（《逐日》D018）
  gaps.push(raw * 1000); if (gaps.length < 45) return; const s = gaps.sort((a, b) => a - b), ms = s[s.length >> 1]; gaps = []; if (!Q.lock && ms > 19) setScale(Q.scale * .88);
};
})();
