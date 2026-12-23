/* ============================================================
   main.js — 把規則、畫面、聲音接起來：載入、標題、操作、鏡頭、介面、每一格
   網址參數：?map=7 固定同一張圖、?scale=.8 鎖住內部解析度。測試用的門在最下面的 __game。
   ============================================================ */
(function () {
'use strict';
const T = THREE, { clamp, mix, smooth, damp } = Core, K = Rules.K, U = G.U, V3 = T.Vector3, $ = id => document.getElementById(id), R = G.r, cam = G.cam; G.hidden = {};
let map, world, mode = 'load', time = 0, mapNo = +G.q.get('map') || 1 + Math.floor(Math.random() * 9999), last = 0;

/* ---------- 後製：聲波推過水的扭曲、泛光、調色 ---------- */
const bloom = new G.Bloom(6), fin = G.final(); fin.uniforms.grain.value = .024; let rtS, rtC;
const comp = G.pass(`uniform sampler2D t, b; uniform vec4 shock; uniform vec2 asp; uniform float fade, gain, calm; vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
  void main(){ vec2 q=uv, c=uv-.5; vec2 d=(uv-shock.xy)*asp; float r=length(d), e=(r-shock.z)/(.045+shock.z*.16); vec2 m=smoothstep(vec2(0.),vec2(.09),min(uv,1.-uv)); q-=d/max(r,.001)/asp*exp(-e*e)*e*shock.w*m.x*m.y;
    float k=dot(c,c); vec3 x; x.r=textureLod(t,q+c*k*.008,0.).r; x.g=textureLod(t,q,0.).g; x.b=textureLod(t,q-c*k*.008,0.).b; x+=textureLod(b,q,0.).rgb*.055; x*=1.-k*mix(.95,1.5,calm); x=aces(x*1.75*gain); x=pow(x,vec3(1./2.2)); x=mix(x,x*x*(3.-2.*x),.18); O=vec4(x*fade,1.); }`,
  { t: { value: null }, b: { value: null }, shock: { value: new T.Vector4(.5, .5, 9, 0) }, asp: { value: new T.Vector2(1.78, 1) }, fade: { value: 0 }, gain: { value: 1 }, calm: { value: 0 } });

/* ---------- 操作：一手方向、一手動作 ---------- */
const keys = {}, mouse = { x: 0, y: 0, on: false, L: false, R: false }, input = { turn: 0, lift: 0, sing: false, quiet: false };
const axis = v => { const a = Math.abs(v); return a < .07 ? 0 : Math.sign(v) * Math.min(1, (a - .07) / .93) ** 1.25; };
function read() {
  const kx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), ky = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0); if (kx || ky) mouse.on = false;
  const s = Math.min(innerWidth, innerHeight * 1.7) * .40; input.turn = kx || (mouse.on ? axis(mouse.x / s) : 0); input.lift = ky || (mouse.on ? axis(-mouse.y / (s * .72)) : 0); input.sing = !!(keys.Space || mouse.L); input.quiet = !!(keys.ShiftLeft || keys.ShiftRight || mouse.R); return input;
}
addEventListener('pointermove', e => { const x = e.clientX - innerWidth / 2, y = e.clientY - innerHeight / 2; if (!mouse.on && Math.hypot(x - mouse.x, y - mouse.y) < 3) return; mouse.x = x; mouse.y = y; mouse.on = true; });
addEventListener('pointerdown', e => { if (e.target.closest('.hit')) return; Sound.unlock(); if (mode === 'title' && e.button === 0) return begin(); if (e.button === 0) mouse.L = true; if (e.button === 2) mouse.R = true; });
addEventListener('pointerup', e => { if (e.button === 0) mouse.L = false; if (e.button === 2) mouse.R = false; }); addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  if (/^(Space|Arrow)/.test(e.code) && !e.target.closest('input')) e.preventDefault(); if (e.repeat) return; keys[e.code] = true; Sound.unlock();
  if (mode === 'title' && (e.code === 'Space' || e.code === 'Enter')) { keys.Space = false; return begin(); }
  if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'run') pause(); else if (mode === 'pause') resume(); } if (e.code === 'KeyM') mute(); if (e.code === 'KeyH') document.body.classList.toggle('bare');
});
addEventListener('keyup', e => { keys[e.code] = false; });
const drop = () => { for (const k in keys) keys[k] = false; mouse.L = mouse.R = false; };
const away = () => { drop(); if (mode === 'run' && !api.keepOnBlur) pause(); }; addEventListener('blur', away); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });

/* ---------- 畫面上的字 ---------- */
const show = (id, on) => $(id).classList.toggle('on', on);
let hintT = 0, told = {}, queue = [];
const hint = (key, text, sec = 5, still) => { if (told[key]) return; told[key] = true; queue.push([text, sec, still]); };
function hints(w, dt) {
  if ((hintT -= dt) < -.7 && queue.length) { const [t, s, still] = queue.shift(); if (!still || still(w)) { $('hint').innerHTML = t; show('hint', true); hintT = s; } } else if (hintT < 0) show('hint', false);      // 輪到時已經用不上的就跳過
  if (w.state !== 'run') return; const since = time - began, n = w.count.short + w.count.long;
  if (since > 2.6) hint('steer', '移動<b>滑鼠</b>或 <b>W A S D</b>　控制方向', 5.5); if (since > 7.5 && !n) hint('short', '暗下來了　<b>點一下</b>左鍵或空白鍵，再出一聲', 6, w => !(w.count.short + w.count.long)); if (n >= 2) hint('long', '<b>按住再放開</b>　更長的一聲，照得更遠，也傳得更遠', 6.5);
  if (w.nearShade < 40 && w.shades.some(s => s.state !== 'leave')) hint('shade', '有一塊東西不會亮。牠聽得到你　<b>按住右鍵</b>或 <b>Shift</b> 靜默', 7.5, w => w.shades.length > 0); if (w.energy < 22) hint('low', '暖光快沒了　飄在路上的<b>光絮</b>可以補一點', 6, w => w.energy < 30);
}
function mute() { Sound.setMuted(!Sound.muted); label(); }
const label = () => { $('mute').textContent = Sound.muted ? '聲音：關' : '聲音：開'; };
const BEST = 'xunjing.best', store = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 不能存就算了 */ } } };
let gain = clamp(+store.get('xunjing.bright') || 1, .6, 2.4); $('bright').value = gain; $('bright').addEventListener('input', e => { gain = +e.target.value; store.set('xunjing.bright', gain); });

/* ---------- 流程 ---------- */
let began = 0, view = 0, black = 1, blackTo = 0, ended = false, wispN = 0;
function toTitle() { world = Rules.create(map, { wait: true }); mode = 'title'; view = 0; ended = false; blackTo = 0; queue = []; hintT = 0; show('hint', false); show('title', true); show('hud', false); show('end', false); show('pause', false); document.body.classList.remove('playing'); G.placed = false; }
function begin() { if (mode !== 'title' || black > .6) return; Sound.unlock(); Rules.begin(world); mode = 'run'; began = time; show('title', false); show('hud', true); document.body.classList.add('playing'); }
function pause() { if (mode !== 'run') return; mode = 'pause'; drop(); show('pause', true); document.body.classList.remove('playing'); Sound.suspend(true); }
function resume() { if (mode !== 'pause') return; mode = 'run'; show('pause', false); document.body.classList.add('playing'); Sound.suspend(false); }
async function again() { show('end', false); show('pause', false); Sound.suspend(false); blackTo = 1; mode = 'swap'; while (black < .98) await nap(); if (!G.q.has('map')) mapNo = 1 + mapNo * 7 % 9999; await load(mapNo); toTitle(); }
const nap = () => new Promise(r => requestAnimationFrame(r));
function finish(w) {
  ended = true; document.body.classList.remove('playing'); const n = w.count.short + w.count.long, b = store.get(BEST), better = !b || w.count.rescue < b.rescue || (w.count.rescue === b.rescue && n < b.sing); if (better) store.set(BEST, { sing: n, rescue: w.count.rescue, time: w.time });
  const m = Math.floor(w.time / 60), s = Math.floor(w.time % 60); $('stats').innerHTML = [['出聲', n + ' 次'], ['被托起', w.count.rescue + ' 次'], ['碰到影', w.count.touch + ' 次'], ['時間', `${m}:${String(s).padStart(2, '0')}`]].map(q => `<div><dt>${q[0]}</dt><dd>${q[1]}</dd></div>`).join('');
  $('best').textContent = better ? '目前最安靜的一次' : `最安靜的一次：出聲 ${b.sing} 次、被托起 ${b.rescue} 次`; show('hud', false); show('end', true);
}
$('resume').onclick = resume; $('mute').onclick = mute; $('restart').onclick = $('again').onclick = () => again();

/* ---------- 規則裡發生的事，變成聲音和畫面 ---------- */
let kick = 0, shake = 0; const right = new V3(), tmp = new V3(), look = new V3();
const side = (x, y, z) => { tmp.set(x, y, z).sub(cam.position).normalize(); return clamp(tmp.dot(right) * 1.2, -1, 1); };
function react(w) {
  for (const e of w.events) {
    if (e.name === 'ping') {
      const echo = []; for (const [a, p] of [[0, 0], [.7, -.55], [-.7, .55], [1.57, -.95], [-1.57, .95]]) { const d = map.ray(w.x, w.y, w.z, Math.sin(w.yaw + a), 0, Math.cos(w.yaw + a), 40); if (d < 40) echo.push({ delay: .08 + 2 * d / K.WAVE, pan: p, gain: 1 - d / 46 }); }
      Sound.play('ping', { long: e.long, echo }); kick = e.long ? 1.6 : 1;
    } else if (e.name === 'sing' || e.name === 'answer') { const h = w.whale, d = Math.hypot(h.x - w.x, h.y - w.y, h.z - w.z), p = side(h.x, h.y, h.z); Sound.play(e.name, { pan: p, near: clamp(1 - d / 80) }); glint(p); }
    else if (e.name === 'wisp') Sound.play('wisp', { n: wispN++ }); else if (e.name === 'hit') { Sound.play('hit', { hard: e.hard }); shake = .5 + e.hard; }
    else if (e.name === 'summon') hint('noisy', '太吵了　前面的黑暗裡，有什麼醒過來了', 6); else if (e.name === 'end') { Sound.play('end'); }
    else { Sound.play(e.name); if (e.name === 'empty') { queue = []; hintT = 0; } if (e.name === 'touch') shake = 1.2; if (e.name === 'rescued') { hint('saved', '牠把你帶回來了。慢慢來', 5); G.placed = false; } }
  }
  w.events.length = 0;
}
/* 鯨叫的時候，那一側的水亮一下：靜音也知道牠在哪邊 */
const glint = p => { const e = $(p < 0 ? 'left' : 'rightG'); e.style.setProperty('--a', .25 + .6 * Math.abs(p)); e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); };

/* ---------- 鏡頭 ---------- */
let cy = 0, cp = 0, dist = 9.6; const off = new V3(), from = new V3(), aim = new V3(), tp = new V3(), ta = new V3();
function camera(w, dt) {
  if (!G.placed) { cy = w.yaw; cp = w.pitch; dist = 9.6; }
  cy = damp(cy, w.yaw, 3.4, dt); cp = damp(cp, w.pitch, 2.6, dt); const cs = Math.cos(cp * .7), dx = Math.sin(cy) * cs, dy = Math.sin(cp * .7), dz = Math.cos(cy) * cs;
  // 從船往後退，退到快碰到岩石為止
  let D = 2.4; for (; D < 9.8; D += .4) { const k = D / 9.8; if (map.hit(w.x - dx * D, w.y - dy * D + 2.5 * k, w.z - dz * D, .55)) break; } dist = damp(dist, clamp(D - .4, 6.4, 9.6), D < dist ? 7 : 1.6, dt); const k = dist / 9.6;
  from.set(w.x - dx * dist, w.y - dy * dist + 2.5 * k, w.z - dz * dist); aim.set(w.x + dx * 10, w.y + dy * 10 + 1.5, w.z + dz * 10);
  { tmp.copy(from).add(off); const n = map.hit(tmp.x, tmp.y, tmp.z, .9); if (n) off.addScaledVector(look.set(n.nx, n.ny * .6, n.nz), 5 * dt); else off.multiplyScalar(Math.exp(-dt * .7)); if (!G.placed) off.set(0, 0, 0); if (off.length() > 3) off.setLength(3); from.add(off); }      // 鏡頭碰到岩石就被推開
  if (w.state === 'empty') { const u = smooth(0, 5, w.st); from.y += 2.2 * u; from.addScaledVector(tmp.set(-dz, 0, dx), 5 * u); aim.lerp(tmp.set(w.x, w.y - .5, w.z), u * .8); } if (w.state === 'end') { const u = smooth(0, 6, w.st); aim.lerp(tmp.set(w.whale.x, w.whale.y - 3, w.whale.z), u * .55); }
  // 標題：從側後方看，鯨就在旁邊，只是還看不見
  const s = map.start, X = map.cx(s.z), Y = map.fy(s.z) + s.h, sw = Math.sin(time * .13) * .5; tp.set(X - 9.5 + sw, Y + .9, s.z - 9); ta.set(X + 3.4, Y + 2.0, s.z + 5);
  const v = smooth(0, 1, view); cam.position.lerpVectors(tp, from, v); look.lerpVectors(ta, aim, v);
  shake = Math.max(0, shake - dt * 1.7); if (shake) { const q = shake * shake * .16; cam.position.x += Math.sin(time * 61) * q; cam.position.y += Math.sin(time * 53 + 1) * q; } kick = damp(kick, 0, 4.5, dt);
  cam.fov = 60 - 5 * (1 - v) + kick * 2.2 + (w.quietT > 0 ? -2 * smooth(0, 2, w.quietT) : 0); cam.updateProjectionMatrix(); cam.lookAt(look); cam.updateMatrixWorld(); right.set(cam.matrixWorld.elements[0], cam.matrixWorld.elements[1], cam.matrixWorld.elements[2]); G.placed = true;
}

/* ---------- 每一格 ---------- */
const WM = new T.Matrix4(), RM = new T.Matrix4(), zero = new V3(); let hold = 0;
function uniforms(w, dt) {
  U.time.value = time; U.snowT.value += dt * (1 - w.dread) ** 2 * (w.quiet ? .7 : 1); U.night.value = Rules.night(w); U.self.value = mode === 'title' ? 0 : damp(U.self.value, 1, .5, dt); U.dread.value = w.dread;
  const p = w.pulses.slice(-G.NP).reverse(); for (let i = 0; i < G.NP; i++) { const q = p[i]; if (q) { U.pulse.value[i].set(q.x, q.y, q.z, Math.max(.01, (w.time - q.t) * K.WAVE)); U.pz.value[i].set(q.range, q.power, 0, 0); } else U.pulse.value[i].w = -1; }      // 最新的排第一個，海雪和扭曲都看它
  const h = w.whale; RM.makeRotationFromEuler(new T.Euler(-h.pitch, h.yaw, -.16 + .12 * Math.sin(time * .23), 'YXZ')); WM.copy(RM).setPosition(h.x, h.y, h.z); U.whale.value.copy(WM); U.glowP.value.set(h.x, h.y - 1, h.z, h.glow); U.wl.value = w.state === 'empty' ? .3 : 1;
  U.eye.value.copy(cam.position); U.snap.value = Math.round(cam.position.z / 2) * 2;
  const c = comp.uniforms, q = p[0], age = q ? w.time - q.t : 9; if (age < 1.1) { tmp.set(q.x, q.y, q.z).project(cam); c.shock.value.set(tmp.x * .5 + .5, tmp.y * .5 + .5, age * 1.15 + .02, (q.long ? .060 : .040) * smooth(1.1, .1, age)); } else c.shock.value.w = 0;
  black = damp(black, blackTo, blackTo ? 6 : 2.2, dt); if (w.state === 'empty') black = Math.max(black, smooth(K.E_DARK + K.E_RISE, K.E_DARK + K.E_RISE + K.E_FADE * .9, w.st)); c.fade.value = 1 - black; c.gain.value = gain * (1 + .35 * U.night.value); c.calm.value = damp(c.calm.value, Math.max(w.quiet ? 1 : 0, w.dread * .8), 2, dt);
}
function draw() {
  R.setRenderTarget(rtS); R.clear(); R.render(G.scene, cam); const b = bloom.run(rtS, .35, 1.2), u = comp.uniforms; u.t.value = rtS.texture; u.b.value = b; G.blit(comp, rtC); fin.uniforms.t.value = rtC.texture; fin.uniforms.time.value = time; G.blit(fin);
}
function hud(w, dt) {
  $('depth').textContent = Math.round(240 + (map.fy(map.start.z) + map.start.h - w.y) * 9); hold = w.hold > .09 ? clamp(w.hold / K.HOLD) : 0; const a = $('aim'), on = mouse.on || hold > 0; a.style.transform = `translate(${mouse.on ? mouse.x : 0}px,${mouse.on ? mouse.y : 0}px)`; a.style.opacity = on && w.state === 'run' ? (hold ? 1 : .38) : 0; a.style.setProperty('--h', hold); a.classList.toggle('full', hold >= 1); hints(w, dt);
}
function step(raw) {
  const dt = Math.min(raw * api.rate, .1), w = world; time += dt;
  if (mode === 'run' || mode === 'title') { const inp = api.input || (api.auto && mode === 'run' ? (api.pilot = api.pilot || Pilot.make('會玩', 1)) : null); if (!api.manual) { if (inp && inp.drive) { w.acc += dt; while (w.acc >= K.STEP) { w.acc -= K.STEP; Rules.tick(w, inp.drive(w, K.STEP), K.STEP); } } else Rules.advance(w, inp || read(), dt); } react(w); }
  if (mode === 'run') { view = Math.min(1, view + dt / 3.4); hud(w, dt); if (w.state === 'end' && w.st > 4.5 && !ended) finish(w); }
  render(dt);
}
function render(dt) {
  const w = world; camera(w, dt); G.updateSub(w, time, dt); G.updateLife(w, dt); uniforms(w, dt); for (const n in G.parts) if (n !== 'shade') for (const m of G.parts[n]) m.visible = !G.hidden[n]; draw();
  Sound.update({ speed: w.v / K.SPEED, quiet: w.quiet, dread: w.dread, charge: hold, scrape: w.scrape > 0 && w.state === 'run', deep: clamp(w.z / map.L), hush: mode === 'title' ? .35 : black * .7, alive: w.state !== 'empty' && mode !== 'title' });
}
function frame(now) {
  requestAnimationFrame(frame); const raw = Math.max(0, (now - last) / 1000); last = now; if (mode === 'load' || (mode === 'pause' && !api.manual)) return;
  const t0 = performance.now(); G.beginGpu(); step(raw); G.endGpu(); G.govern(raw); api.cpu = mix(api.cpu, performance.now() - t0, .05); if (api.onFrame) api.onFrame(raw);
}

/* ---------- 載入：分段做，每段之間讓畫面喘口氣，進度才會動 ---------- */
async function load(no, tell = () => { }) { map = Canyon.make(no, { lazy: true }); const n = map.steps.length; for (let i = 0; i < n; i++) { map.steps[i](); if (i % 3 === 2) { tell(i / n); await nap(); } } G.terrain(map); if (G.pillars) { G.placeScene(map); G.placeLife(map); } }
async function boot() {
  const t0 = performance.now(), bar = p => { $('bar').style.transform = `scaleX(${p})`; api.bar.push(p); }; bar(.03); await nap(); await nap(); Core.noise(); bar(.12); await nap(); await load(mapNo, p => bar(.12 + .3 * p));
  bar(.45); await nap(); G.buildScene(map); G.buildWhale(); bar(.55); await nap(); G.buildLife(); G.buildSub(); G.placeScene(map); G.placeLife(map); bar(.62); await nap();
  G.onSize((w, h, W, H) => { if (rtS) { rtS.dispose(); rtC.dispose(); } rtS = G.rt(w, h, { depthBuffer: true }); rtC = G.rt(w, h, { type: T.UnsignedByteType }); bloom.size(w, h); cam.aspect = W / H; cam.updateProjectionMatrix(); U.res.value = h / (2 * Math.tan(cam.fov * Math.PI / 360)); comp.uniforms.asp.value.set(W / H, 1); fin.uniforms.px.value.set(1 / w, 1 / h); });
  toTitle(); mode = 'load'; for (const s of G.shades) { s.core.visible = true; for (const v of s.veils) v.visible = true; } R.setRenderTarget(rtS); let done = false; R.compileAsync(G.scene, cam).then(() => { done = true; }); let p = .62; while (!done) { p += (.93 - p) * .06; bar(p); await nap(); }
  Sound.prepare(); world.pulses = []; render(.016); G.gl.finish(); bar(1); await nap(); label(); api.bootMs = performance.now() - t0; mode = 'title'; last = performance.now(); show('loading', false); window.ready = true;
}

/* ---------- 給測試和截圖用：直接設定到某個時刻，不用快轉（D011） ---------- */
const api = window.__game = {
  get world() { return world; }, get map() { return map; }, get mode() { return mode; }, get time() { return time; }, quality: G.quality, hidden: G.hidden, renderer: R, camera: cam, cpu: 0, bar: [], bootMs: 0, auto: false, manual: false, input: null, keepOnBlur: false, onFrame: null, pilot: null, rate: 1,
  /* o：z、u、h、yaw、energy、quiet（已經靜默幾秒）、wave（聲波發出多久了）、long、shade {dz,du,dh,state}、dread、glow */
  jump(o = {}) {
    const w = world = Rules.create(map, { energy: o.energy }); w.z = o.z ?? 120; w.x = map.cx(w.z) + (o.u || 0); w.y = map.fy(w.z) + (o.h ?? 5.5); w.yaw = Math.atan(map.bendAt(w.z)) + (o.yaw || 0); w.pitch = Math.atan(map.dropAt(w.z)); w.v = o.quiet ? K.SPEED_QUIET : K.SPEED; w.time = 100; w.whale.z = w.z + (o.whale ?? K.W_AHEAD); w.whale.yaw = Math.atan(map.bendAt(w.whale.z)); Rules.whaleAt(w); w.whale.glow = o.glow || 0;
    if (o.quiet) { w.quiet = true; w.quietT = o.quiet; } if (o.wave !== undefined) w.pulses.push({ x: w.x, y: w.y, z: w.z, t: w.time - o.wave, range: (o.long ? K.LONG : K.SHORT).range, loud: 0, power: 1, long: !!o.long, told: [] });
    if (o.shade) { const s = o.shade, z = w.z + s.dz; w.shades = [Object.assign(Rules.shade(map.cx(z) + (s.du || 0), map.fy(z) + (s.dh || 5.5), z, true), { state: s.state || 'idle', heard: { x: w.x, y: w.y, z: w.z } })]; } else if (o.shade === null) w.shades = []; w.dread = o.dread || 0;
    mode = 'run'; view = 1; black = 0; blackTo = 0; ended = false; began = time - 60; queue = []; api.pilot = null; for (const s of ['title', 'end', 'pause']) show(s, false); show('hud', true); G.placed = false; document.body.classList.add('playing');
  },
  hush() { for (const k of ['steer', 'short', 'long', 'shade', 'low', 'noisy', 'saved']) told[k] = true; queue = []; show('hint', false); }, toTitle, begin, draw: () => render(0),
  /* 讀畫面：把現在這一格畫好，回傳一塊區域的平均亮度（0～255） */
  read(x = 0, y = 0, w = 1, h = 1) { render(0); const W = rtC.width, H = rtC.height, X = Math.floor(x * W), Y = Math.floor(y * H), ww = Math.max(1, Math.floor(w * W)), hh = Math.max(1, Math.floor(h * H)), d = new Uint8Array(ww * hh * 4); R.readRenderTargetPixels(rtC, X, Y, ww, hh, d); const s = [0, 0, 0]; let top = 0; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; top = Math.max(top, d[i + 1]); } return { r: s[0] / ww / hh, g: s[1] / ww / hh, b: s[2] / ww / hh, top, d: api.raw ? Array.from(d) : null, w: ww, h: hh }; },
};
requestAnimationFrame(frame); boot().catch(e => { console.error(e); $('loadText').textContent = '載入時出了問題：' + e.message; });
})();
