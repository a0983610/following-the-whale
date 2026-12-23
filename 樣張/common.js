// 樣張的底座：畫布、全螢幕 pass、雜訊貼圖、泛光、自動調解析度（從「遊戲畫面樣張」搬來，只拿掉切換列）
'use strict';
const SM = {};
(() => {
  SM.q = new URLSearchParams(location.search);
  SM.clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
  SM.mix = (a, b, t) => a + (b - a) * t;
  SM.smooth = (a, b, x) => { const t = SM.clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  SM.rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

  // ---- 畫布 ----
  SM.init = (o = {}) => {
    const r = SM.r = new THREE.WebGLRenderer({ antialias: !!o.antialias, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.setPixelRatio(1); r.autoClear = false; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping;   // 色調和 sRGB 都在自己的最後一關做
    document.body.prepend(r.domElement); SM.gl = r.getContext(); SM.gl.getExtension('EXT_color_buffer_float');
    SM.timer = SM.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    return r;
  };

  // ---- 全螢幕 pass ----
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const cam = new THREE.Camera(), sc = new THREE.Scene(), quad = new THREE.Mesh(tri); quad.frustumCulled = false; sc.add(quad);
  SM.HEAD = 'precision highp float; precision highp int; precision highp sampler2D;\n';
  SM.pass = (frag, uniforms = {}, o = {}) => new THREE.RawShaderMaterial(Object.assign({
    glslVersion: THREE.GLSL3, uniforms, depthTest: false, depthWrite: false,
    vertexShader: 'in vec3 position; out vec2 uv; void main(){ uv = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: SM.HEAD + 'in vec2 uv; layout(location=0) out vec4 O;\n' + frag
  }, o));
  SM.blit = (mat, target = null) => { quad.material = mat; SM.r.setRenderTarget(target); SM.r.render(sc, cam); };
  SM.rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, Object.assign({ type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }, o));

  // ---- 四邊接得起來的雜訊：R 大團、G 中、B 細、A 白雜訊 ----
  SM.noiseData = (N = 256, seed = 7) => {
    const rnd = SM.rng(seed), P = new Float32Array(65536); for (let i = 0; i < 65536; i++) P[i] = rnd() * Math.PI * 2;
    const g = (ix, iy, p, x, y, s) => { const a = P[(((iy % p + p) % p) * 251 + ((ix % p + p) % p) * 7 + s * 1031) & 65535]; return Math.cos(a) * x + Math.sin(a) * y; };
    const n2 = (x, y, p, s) => { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10); return SM.mix(SM.mix(g(ix, iy, p, fx, fy, s), g(ix + 1, iy, p, fx - 1, fy, s), u), SM.mix(g(ix, iy + 1, p, fx, fy - 1, s), g(ix + 1, iy + 1, p, fx - 1, fy - 1, s), u), v); };
    const fbm = (x, y, p, oct, s) => { let a = 1, r = 0, t = 0; for (let o = 0; o < oct; o++) { r += a * n2(x * p, y * p, p, s + o); t += a; a *= .5; p *= 2; } return r / t; };
    const d = new Uint8Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = (y * N + x) * 4, u = x / N, v = y / N; d[i] = 255 * SM.clamp(.5 + fbm(u, v, 4, 5, 1) * 1.15); d[i + 1] = 255 * SM.clamp(.5 + fbm(u, v, 13, 4, 11) * 1.15); d[i + 2] = 255 * SM.clamp(.5 + fbm(u, v, 41, 2, 23) * 1.05); d[i + 3] = 255 * rnd(); }
    return d;
  };
  SM.noise = (N = 256, seed = 7, mip = true) => { const t = new THREE.DataTexture(SM.noiseData(N, seed), N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = mip; t.needsUpdate = true; return t; };

  // ---- 泛光：一路縮小再一路加回來 ----
  SM.Bloom = class {
    constructor(levels = 5) {
      this.n = levels; this.a = []; this.b = [];
      this.down = SM.pass('uniform sampler2D t; uniform vec2 px; uniform float knee; vec3 s(vec2 d){ vec3 c = min(textureLod(t, uv+d*px, 0.).rgb, vec3(60.)); return c; } void main(){ vec3 c = s(vec2(0.))*4. + s(vec2(-1.,-1.)) + s(vec2(1.,-1.)) + s(vec2(-1.,1.)) + s(vec2(1.,1.)); c += (s(vec2(-2.,0.)) + s(vec2(2.,0.)) + s(vec2(0.,-2.)) + s(vec2(0.,2.)))*.5; c /= 10.; if(knee>0.){ float l = max(c.r, max(c.g, c.b)); c *= smoothstep(knee*.4, knee*1.6, l); } O = vec4(c, 1.); }', { t: { value: null }, px: { value: new THREE.Vector2() }, knee: { value: 0 } });
      this.up = SM.pass('uniform sampler2D t, lo; uniform vec2 px; uniform float w; void main(){ vec3 c = textureLod(lo, uv, 0.).rgb*4.; c += (textureLod(lo, uv+vec2(px.x,0.),0.).rgb + textureLod(lo, uv-vec2(px.x,0.),0.).rgb + textureLod(lo, uv+vec2(0.,px.y),0.).rgb + textureLod(lo, uv-vec2(0.,px.y),0.).rgb)*2.; c += textureLod(lo, uv+px,0.).rgb + textureLod(lo, uv-px,0.).rgb + textureLod(lo, uv+vec2(px.x,-px.y),0.).rgb + textureLod(lo, uv+vec2(-px.x,px.y),0.).rgb; O = vec4(textureLod(t, uv, 0.).rgb + c/16.*w, 1.); }', { t: { value: null }, lo: { value: null }, px: { value: new THREE.Vector2() }, w: { value: 1 } });
    }
    size(w, h) { for (const x of [...this.a, ...this.b]) x.dispose(); this.a = []; this.b = []; for (let i = 0; i < this.n; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); this.a.push(SM.rt(w, h)); this.b.push(SM.rt(w, h)); } }
    run(src, knee = 1, spread = 1) {
      let s = src; for (let i = 0; i < this.n; i++) { const u = this.down.uniforms; u.t.value = s.texture; u.px.value.set(1 / s.width, 1 / s.height); u.knee.value = i ? 0 : knee; SM.blit(this.down, this.a[i]); s = this.a[i]; }
      let lo = this.a[this.n - 1]; for (let i = this.n - 2; i >= 0; i--) { const u = this.up.uniforms; u.t.value = this.a[i].texture; u.lo.value = lo.texture; u.px.value.set(1 / lo.width, 1 / lo.height); u.w.value = spread; SM.blit(this.up, this.b[i]); lo = this.b[i]; }
      return this.tex = lo.texture;
    }
  };

  // ---- 跨影格反鋸齒：每格鏡頭偏不到一個像素，累積到視窗大小的畫布上 ----
  SM.TAA = class {
    constructor() { this.i = 0; this.off = new THREE.Vector2(); this.prev = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.inv = new THREE.Matrix4(); this.fresh = true;
      this.m = SM.pass(`uniform sampler2D cur, his; uniform highp sampler2D dz; uniform mat4 inv, prev; uniform vec2 px, off, hp; uniform float a;
        vec3 cat(vec2 p){ vec2 s=p/hp-.5, f=fract(s), c=(floor(s)+.5)*hp; vec2 w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f), w12=w1+w2, t=c+hp*w2/w12, t0=c-hp, t3=c+hp*2.; vec3 r=textureLod(his,t,0.).rgb*w12.x*w12.y+textureLod(his,vec2(t0.x,t.y),0.).rgb*w0.x*w12.y+textureLod(his,vec2(t3.x,t.y),0.).rgb*w3.x*w12.y+textureLod(his,vec2(t.x,t0.y),0.).rgb*w12.x*w0.y+textureLod(his,vec2(t.x,t3.y),0.).rgb*w12.x*w3.y; float k=w12.x*w12.y+w0.x*w12.y+w3.x*w12.y+w12.x*w0.y+w12.x*w3.y; return max(r/k,0.); }
        void main(){ vec2 q=uv+off; vec3 c=textureLod(cur,q,0.).rgb, m1=vec3(0.), m2=vec3(0.); float d=1.; for(int i=0;i<5;i++){ vec2 e=q+vec2(i==1?1.:i==2?-1.:0.,i==3?1.:i==4?-1.:0.)*px; vec3 v=textureLod(cur,e,0.).rgb; m1+=v; m2+=v*v; d=min(d,textureLod(dz,e,0.).r); } m1/=5.; vec3 sd=sqrt(max(m2/5.-m1*m1,0.))*1.5+.004;
          vec4 w=inv*vec4(uv*2.-1.,d*2.-1.,1.); w/=w.w; vec4 p=prev*w; vec2 u=p.xy/p.w*.5+.5; vec3 h=clamp(cat(u), m1-sd, m1+sd); float k=(u.x<0.||u.x>1.||u.y<0.||u.y>1.)?1.:a; float dn=fract(52.9829189*fract(dot(gl_FragCoord.xy+off*9000.,vec2(.06711056,.00583715))))-.5; O=vec4(mix(h,c,k)+dn/255.,1.); }`,   // 8 位元畫布比浮點省一半讀寫，抖動避免累積卡住
        { cur: { value: null }, his: { value: null }, dz: { value: null }, inv: { value: this.inv }, prev: { value: this.prev }, px: { value: new THREE.Vector2() }, hp: { value: new THREE.Vector2() }, off: { value: this.off }, a: { value: 1 } }); }
    size(w, h, W, H) { this.w = w; this.h = h; if (this.W !== W || this.H !== H) { if (this.A) { this.A.dispose(); this.B.dispose(); } this.A = SM.rt(W, H, { type: THREE.UnsignedByteType }); this.B = SM.rt(W, H, { type: THREE.UnsignedByteType }); this.W = W; this.H = H; this.fresh = true; } this.m.uniforms.px.value.set(1 / w, 1 / h); this.m.uniforms.hp.value.set(1 / W, 1 / H); }
    begin(cam) { const hal = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }; this.i = this.i % 16 + 1; const x = hal(this.i, 2) - .5, y = hal(this.i, 3) - .5; cam.updateProjectionMatrix(); this.prev.copy(this.vp); this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse.copy(cam.matrixWorld).invert()); this.inv.copy(this.vp).invert(); cam.projectionMatrix.elements[8] += 2 * x / this.w; cam.projectionMatrix.elements[9] += 2 * y / this.h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); this.off.set(-x / this.w, -y / this.h); return this.i; }
    run(cur, dz, a = .1) { const u = this.m.uniforms; u.cur.value = cur; u.dz.value = dz; u.his.value = this.A.texture; u.a.value = this.fresh ? 1 : a; this.fresh = false; SM.blit(this.m, this.B); [this.A, this.B] = [this.B, this.A]; return this.A.texture; }
  };

  // ---- 最後一關：把低解析度畫面放大到視窗，順便反鋸齒、銳化、加顆粒（輸入已經是 sRGB） ----
  SM.final = () => SM.pass(`uniform sampler2D t; uniform vec2 px; uniform float time, sharp, grain;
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
    }`, { t: { value: null }, px: { value: new THREE.Vector2() }, time: { value: 0 }, sharp: { value: .7 }, grain: { value: .02 } });

  // 已經累積過反鋸齒的畫面用這個：只銳化加顆粒
  SM.finalLite = () => SM.pass(`uniform sampler2D t; uniform vec2 px; uniform float time, sharp, grain; void main(){ vec3 m=textureLod(t,uv,0.).rgb, b=(textureLod(t,uv+vec2(px.x,0.),0.).rgb+textureLod(t,uv-vec2(px.x,0.),0.).rgb+textureLod(t,uv+vec2(0.,px.y),0.).rgb+textureLod(t,uv-vec2(0.,px.y),0.).rgb)*.25; m+=clamp((m-b)*sharp,-.07,.07); float n=fract(sin(dot(gl_FragCoord.xy+fract(time)*97.,vec2(12.9898,78.233)))*43758.5453)-.5; O=vec4(m+n*grain,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, time: { value: 0 }, sharp: { value: .7 }, grain: { value: .02 } });

  // ---- 內部解析度：用顯卡計時器看每格花多久，太重就降、有餘裕就升 ----
  SM.scale = 1; SM.gpu = 0; SM.fps = 60;
  let onSize = null, qs = [], acc = [], wait = 0;
  const size = () => { const W = innerWidth, H = innerHeight, d = Math.min(devicePixelRatio || 1, 2); SM.W = Math.round(W * d); SM.H = Math.round(H * d); SM.r.setSize(SM.W, SM.H, false); inner(); };
  const inner = () => { SM.w = Math.max(320, Math.round(SM.W * SM.scale / 2) * 2); SM.h = Math.max(180, Math.round(SM.H * SM.scale / 2) * 2); onSize && onSize(SM.w, SM.h, SM.W, SM.H); };
  const govern = (dt, lo, hi) => {
    const gl = SM.gl, ex = SM.timer;
    while (qs.length) { const x = qs[0]; if (!gl.getQueryParameter(x, gl.QUERY_RESULT_AVAILABLE)) break; qs.shift(); if (!gl.getParameter(ex.GPU_DISJOINT_EXT)) acc.push(gl.getQueryParameter(x, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(x); }
    SM.fps = SM.mix(SM.fps, 1 / Math.max(dt, .001), .05); if (wait-- > 0) { acc.length = 0; return; }
    if (acc.length < 24) return; const s = acc.sort((a, b) => a - b), ms = s[s.length >> 1]; acc = []; SM.gpu = ms; if (SM.lock) return;
    const want = SM.clamp(SM.scale * Math.sqrt(SM.clamp(12 / ms, .5, 1.5)), lo, hi), nx = SM.scale + (want - SM.scale) * (want < SM.scale ? .9 : .4); if (Math.abs(nx - SM.scale) > .03) { SM.scale = Math.round(nx * 100) / 100; inner(); wait = 12; }
  };
  SM.run = (o) => {
    onSize = o.size; SM.scale = +(SM.q.get('scale') || o.scale || .7); SM.lock = SM.q.has('scale'); size(); addEventListener('resize', size);
    let last = performance.now(), T = +(SM.q.get('t') || 0);
    const f = now => {
      requestAnimationFrame(f); const raw = Math.max(0, (now - last) / 1000); last = now; const dt = Math.min(raw, .05); T += dt; SM.t = T;
      let q = null; if (SM.timer && qs.length < 6) { q = SM.gl.createQuery(); SM.gl.beginQuery(SM.timer.TIME_ELAPSED_EXT, q); }
      o.frame(T, dt); if (q) { SM.gl.endQuery(SM.timer.TIME_ELAPSED_EXT); qs.push(q); } govern(raw, o.lo || .4, o.hi || 1); SM.frames = (SM.frames || 0) + 1; if (SM.onFrame) SM.onFrame(raw);
    }; for (let i = 0, n = (+(SM.q.get('skip') || 0)) * 30; i < n; i++) { T += 1 / 30; SM.t = T; o.frame(T, 1 / 30); if (i % 60 === 59) SM.gl.finish(); }   // 截圖用：先快轉幾秒
    last = performance.now(); requestAnimationFrame(f); window.ready = true;
  };

  // ---- 滑鼠：-1～1，慢慢跟上；停著不動一陣子就回到自動 ----
  SM.m = { x: 0, y: 0, tx: 0, ty: 0, idle: 99, down: false };
  addEventListener('pointermove', e => { SM.m.tx = e.clientX / innerWidth * 2 - 1; SM.m.ty = 1 - e.clientY / innerHeight * 2; SM.m.idle = 0; });
  addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('a')) return; SM.m.down = true; SM.m.tx = e.clientX / innerWidth * 2 - 1; SM.m.ty = 1 - e.clientY / innerHeight * 2; SM.m.idle = 0; SM.click && SM.click(); }); addEventListener('pointerup', () => { SM.m.down = false; });
  SM.mouse = (dt, k = 4) => { const m = SM.m; m.idle += dt; const e = 1 - Math.exp(-dt * k); m.x += (m.tx - m.x) * e; m.y += (m.ty - m.y) * e; return m; };

  // ---- 頁面樣式；按 H 藏起字 ----
  SM.page = () => {
    const s = document.createElement('style'); s.textContent = `html,body{margin:0;height:100%;overflow:hidden;background:#000}canvas{display:block;position:fixed;inset:0;width:100vw;height:100vh}
      .hint{position:fixed;left:26px;bottom:26px;font:14px/1.6 "Microsoft JhengHei",sans-serif;color:#dfe6eeb0;z-index:9;pointer-events:none;transition:opacity 1.2s}body.bare .hint{opacity:0}`; document.head.append(s);
    setTimeout(() => { const h = document.querySelector('.hint'); if (h) h.style.opacity = 0; }, 14000);
    addEventListener('keydown', e => { if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('bare'); });
  };
})();
