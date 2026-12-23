/* ============================================================
   main.js — 把規則、畫面、聲音接起來：載入、標題、操作、鏡頭、介面、每一格
   網址參數：?map=7 固定同一張圖、?scale=.8 鎖住內部解析度。測試用的門在最下面的 __game。
   ============================================================ */
(function () {
'use strict';
const T = THREE, { clamp, mix, smooth, damp } = Core, K = Rules.K, U = G.U, V3 = T.Vector3, $ = id => document.getElementById(id), R = G.r, cam = G.cam; G.hidden = {}; G.flash = 0;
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
  const s = Math.min(innerWidth, innerHeight * 1.7) * .40; input.turn = kx || tc.vx || (mouse.on ? axis(mouse.x / s) : 0); input.lift = ky || tc.vy || (mouse.on ? axis(-mouse.y / (s * .72)) : 0); input.sing = !!(keys.Space || mouse.L || tc.sing !== null); input.quiet = !!(keys.ShiftLeft || keys.ShiftRight || mouse.R || tc.quiet !== null); return input;
}
addEventListener('pointermove', e => { if (e.pointerType === 'touch') return touchMove(e); if (e.movementX || e.movementY) touchUI(false); if (mode === 'photo') return Photo.move(e); const x = e.clientX - innerWidth / 2, y = e.clientY - innerHeight / 2; if (!mouse.on && Math.hypot(x - mouse.x, y - mouse.y) < 3) return; mouse.x = x; mouse.y = y; mouse.on = true; guide.kb = false; });
addEventListener('pointerdown', e => { if (e.pointerType === 'touch') return touchDown(e); touchUI(false); if (e.target.closest('.hit')) return; Sound.unlock(); if (mode === 'photo') return Photo.down(e); if (mode === 'title' && e.button === 0) return begin(); if (e.button === 0) mouse.L = true; if (e.button === 2) mouse.R = true; });
addEventListener('wheel', e => { if (mode === 'photo') Photo.wheel(e); }, { passive: true });
addEventListener('pointerup', e => { if (e.pointerType === 'touch') return touchUp(e, true); if (mode === 'photo') return Photo.up(e); if (e.button === 0) mouse.L = false; if (e.button === 2) mouse.R = false; }); addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  if (/^(Space|Arrow)/.test(e.code) && !e.target.closest('input')) e.preventDefault(); if (e.repeat) return; Sound.unlock(); touchUI(false);
  if (mode === 'photo') { if (e.code === 'Escape' || e.code === 'KeyC') return unshoot(); if (e.code === 'Enter' && !e.target.closest('button')) return Photo.save(); if (e.code === 'KeyH') return document.body.classList.toggle('bare'); if (e.code === 'KeyM') return mute(); return e.target.closest('input') && /^Arrow/.test(e.code) ? null : Photo.key(e.code, true); }
  keys[e.code] = true; if (/^(Space|Shift|Arrow|Key[WASD])/.test(e.code)) guide.kb = true;
  if (mode === 'title' && (e.code === 'Space' || e.code === 'Enter')) { keys.Space = false; return begin(); }
  if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'run') pause(); else if (mode === 'pause') resume(); } if (e.code === 'KeyC') shoot(); if (e.code === 'KeyM') mute(); if (e.code === 'KeyH') document.body.classList.toggle('bare');
});
addEventListener('keyup', e => { keys[e.code] = false; Photo.key(e.code, false); });
const drop = () => { for (const k in keys) keys[k] = false; for (const k in Photo.keys) Photo.key(k, false); mouse.L = mouse.R = false; letGo(); };
const away = () => { drop(); if (mode === 'run' && !api.keepOnBlur) pause(); }; addEventListener('blur', away); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); if (G.touch && mode !== 'pause') Sound.suspend(document.hidden); });      // 手機切到別的 App 還會繼續出聲，要自己停

/* ---------- 畫面上的字 ---------- */
const show = (id, on) => $(id).classList.toggle('on', on);
let guide = Guide.create(), shown = '', beat = 0;      // 說什麼由 guide.js 決定，這裡只負責把字放上去
function hints(w, dt) {
  const h = Guide.update(guide, w, dt), k = h ? h.text : ''; if (h && k !== shown) { $('hint').innerHTML = '<span>' + k + '</span>'; shown = k; } if (!h) shown = ''; show('hint', !!h); $('hint').classList.toggle('done', !!h && h.done); beat = h && h.key === 'cost' ? beat + dt : 0;
}
/* 長短記號：上面是牠唱的、下面是你唱的。短是點、長是條；按住的時候看著它從點變成條 */
/* 段名：進到新的一段，淡淡寫一下在哪裡 */
const NUM = '一二三四五'; let chT = 0;
function chapter(i) { $('chapter').innerHTML = `<small>${NUM[i]}</small>${map.stages[i].name}`; show('chapter', true); clearTimeout(chT); chT = setTimeout(() => show('chapter', false), 4600); }
let drawn = '';
function marks(w) {
  const d = w.duet, on = w.state === 'duet' && d.phase !== 'come' && !(d.won && d.wt > 2.6); $('duet').classList.toggle('on', !!on); if (!on) { if (w.state !== 'duet') drawn = ''; return; }
  const kind = q => q ? 'l' : 's', keep = d.phase === 'sing' || d.phase === 'part' || d.won || d.tries >= 2, his = d.song.map((q, i) => `<i class="${kind(q)}${keep && (d.phase !== 'sing' || i < d.i) ? ' on' : ''}${d.phase === 'sing' && i === d.i - 1 && d.on > 0 ? ' now' : ''}"></i>`).join('');
  const mine = d.phase === 'sing' ? '' : d.heard.map(q => `<i class="${kind(q)} on"></i>`).join('') + (d.phase === 'listen' ? (w.hold >= 0 ? '<i class="grow on"></i>' : '') + '<i class="s"></i>'.repeat(Math.max(0, (d.solo ? Math.min(3, d.heard.length + 1) : d.song.length) - d.heard.length - (w.hold >= 0 ? 1 : 0))) : ''), html = `<div class="his">${his}</div><div class="mine">${mine}</div>`;
  if (html !== drawn) { $('duet').innerHTML = drawn = html; } $('duet').className = 'on ' + d.phase; $('duet').style.setProperty('--g', clamp(w.hold / K.HOLD));
}
function mute() { Sound.setMuted(!Sound.muted); label(); }
const label = () => { $('mute').textContent = Sound.muted ? '聲音：關' : '聲音：開'; };
const BEST = 'xunjing.best5', store = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 不能存就算了 */ } } };
let gain = clamp(+store.get('xunjing.bright') || 1, .6, 2.4); const tune = () => { for (const id of ['bright', 'bright0']) $(id).value = gain; $('tuneWhale').style.fill = Tune.color(gain); $('tune').style.background = Tune.back(gain); }; tune(); for (const id of ['bright', 'bright0']) $(id).addEventListener('input', e => { gain = +e.target.value; store.set('xunjing.bright', gain); tune(); });

/* ---------- 流程 ---------- */
let early = false, since = -1, view = 0, black = 1, blackTo = 0, ended = false, wispN = 0;
function toTitle() { world = Rules.create(map, { wait: true }); mode = 'title'; view = 0; ended = early = false; blackTo = 0; shown = ''; show('hint', false); show('title', true); show('hud', false); show('end', false); show('pause', false); show('chapter', false); document.body.classList.remove('playing'); G.placed = false; since = -1; const b = store.get(BEST); $('was').textContent = b ? `最安靜的一次　出聲 ${b.sing} 次` + (b.rescue ? `、被托起 ${b.rescue} 次` : '') : ''; }
function begin() { if (mode !== 'title') return; if (black > .5) { early = true; return; } early = false; Sound.unlock();      // 標題還在淡入就按了：先記住，亮起來就開始
  Rules.begin(world); since = 0; mode = 'run'; show('title', false); show('hud', true); document.body.classList.add('playing'); }
function pause() { if (mode !== 'run') return; mode = 'pause'; drop(); show('pause', true); document.body.classList.remove('playing'); Sound.suspend(true); }
function resume() { if (mode !== 'pause') return; mode = 'run'; show('pause', false); document.body.classList.add('playing'); Sound.suspend(false); }
/* 拍照：從玩到一半、暫停、成績進來，離開就回到原來的地方 */
let from0 = 'run';
function shoot() { if (mode !== 'run' && mode !== 'pause') return; from0 = mode; drop(); mode = 'photo'; Sound.suspend(false); Sound.still(true); document.body.classList.remove('playing'); Photo.enter(map, world, { sound: (n, o) => Sound.play(n, o), draw: () => render(0) }); }
function unshoot() { if (mode !== 'photo') return; Photo.leave(); Sound.still(false); mode = from0; if (mode === 'pause') Sound.suspend(true); else if (!ended) document.body.classList.add('playing'); }
async function again() { show('end', false); show('pause', false); Sound.suspend(false); blackTo = 1; mode = 'swap'; while (black < .98) await nap(); if (!G.q.has('map')) mapNo = 1 + mapNo * 7 % 9999; await load(mapNo); toTitle(); }
const nap = () => new Promise(r => requestAnimationFrame(r));
function finish(w) {
  ended = true; document.body.classList.remove('playing'); const s = Score.make(w, store.get(BEST)); if (s.better) store.set(BEST, s.keep); $('word').textContent = s.word; $('stats').innerHTML = s.rows.map(q => `<div><dt>${q[0]}</dt><dd>${q[1]}</dd></div>`).join(''); $('way').innerHTML = Score.chart(w); $('life').innerHTML = Score.life(s); $('best').textContent = s.note; show('hud', false); show('end', true);
}
$('shoot').onclick = $('shootEnd').onclick = shoot; $('leave').onclick = unshoot; $('dark').onclick = () => Photo.clear(); $('save').onclick = () => Photo.save();
$('resume').onclick = () => { resume(); immerse(); }; $('mute').onclick = mute; $('restart').onclick = $('again').onclick = () => again(); $('pauseBtn').onclick = pause;

/* ---------- 觸控：左半邊按住滑是方向、右半邊是出聲、靜默一顆鈕，兩根拇指同時用（D029） ---------- */
const REACH = 56, fingers = new Map(), tc = { on: false, steer: null, sing: null, quiet: null, x: 0, y: 0, vx: 0, vy: 0 };      // REACH：手指滑開幾個像素算轉到底
/* 最後用的是手指還是鍵盤滑鼠，畫面上的按鈕和說明就跟著換 */
function touchUI(on) { if (tc.on === on) return; tc.on = guide.touch = on; document.body.classList.toggle('touch', on); mouse.on = false; if (!on) letGo(); }
const mark = (id, x, y) => { const e = $(id); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; e.classList.add('on'); };
function touchDown(e) {
  touchUI(true); if (e.target.closest('.hit')) return; const x = e.clientX, y = e.clientY; fingers.set(e.pointerId, { x, y, title: mode === 'title' });
  if (mode === 'photo') return fingers.size === 1 ? Photo.down(e) : Photo.grip(null); if (mode !== 'run' || ended) return;
  if (x < innerWidth / 2) { if (tc.steer === null) { tc.steer = e.pointerId; tc.x = x; tc.y = y; mark('stick', x, y); $('knob').style.transform = ''; $('zoneL').classList.add('used'); } }
  else if (tc.sing === null) { tc.sing = e.pointerId; mark('grip', x, y); $('zoneR').classList.add('used'); }
}
function touchMove(e) {
  const f = fingers.get(e.pointerId); if (!f) return; const x = e.clientX, y = e.clientY, dx = x - f.x, dy = y - f.y, o = fingers.size === 2 ? [...fingers.values()].find(q => q !== f) : null;
  if (mode === 'photo') { if (o) { Photo.zoom(Math.max(20, Math.hypot(f.x - o.x, f.y - o.y)) / Math.max(20, Math.hypot(x - o.x, y - o.y))); Photo.pan(dx / 2, dy / 2); } else if (fingers.size === 1) Photo.move(e); }
  f.x = x; f.y = y; if (e.pointerId !== tc.steer) return;
  // 滑過頭時中心跟著手指走，往回滑馬上就會轉回來
  const a = x - tc.x, b = y - tc.y, d = Math.hypot(a, b); if (d > REACH) { tc.x = x - a / d * REACH; tc.y = y - b / d * REACH; mark('stick', tc.x, tc.y); }
  tc.vx = axis((x - tc.x) / REACH); tc.vy = axis((tc.y - y) / REACH); $('knob').style.transform = `translate(${(x - tc.x).toFixed(1)}px,${(y - tc.y).toFixed(1)}px)`;
}
/* 手指要等放開，瀏覽器才肯出聲、才肯滿版，所以標題是放開才開始。lift：真的放開，不是被系統收走 */
function touchUp(e, lift) {
  const f = fingers.get(e.pointerId); fingers.delete(e.pointerId); if (lift && mode !== 'pause') Sound.unlock();
  if (mode === 'photo' && f) { if (fingers.size === 1) Photo.grip([...fingers.values()][0]); else if (lift) Photo.up(e); else Photo.grip(null); }
  if (e.pointerId === tc.steer) { tc.steer = null; tc.vx = tc.vy = 0; $('stick').classList.remove('on'); } if (e.pointerId === tc.sing) { tc.sing = null; $('grip').classList.remove('on'); } if (e.pointerId === tc.quiet) { tc.quiet = null; $('quietBtn').classList.remove('held'); }
  if (lift && f && f.title && mode === 'title') { begin(); immerse(); }
}
function letGo() { fingers.clear(); tc.steer = tc.sing = tc.quiet = null; tc.vx = tc.vy = 0; for (const id of ['stick', 'grip']) $(id).classList.remove('on'); $('quietBtn').classList.remove('held'); }
$('quietBtn').addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && tc.quiet === null) { tc.quiet = e.pointerId; $('quietBtn').classList.add('held'); } }); addEventListener('pointercancel', e => touchUp(e, false));
/* 手機：滿版、轉成橫的。iPhone 的瀏覽器兩樣都不給，就照原本的樣子玩。按返回鍵離開滿版等於暫停 */
async function immerse() { if (!G.touch || document.fullscreenElement) return; try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation.lock('landscape'); } catch (e) { /* 沒有就算了 */ } }
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) away(); }); if (!document.fullscreenEnabled) document.body.classList.add('nofull');
/* 切出去太久，系統可能把顯示卡的東西整個收走，畫面會變黑，只能重新載入 */
$('view').addEventListener('webglcontextlost', () => { mode = 'lost'; Sound.suspend(true); show('lost', true); }); $('reload').onclick = () => location.reload(); touchUI(G.touch);

/* ---------- 規則裡發生的事，變成聲音和畫面 ---------- */
let kick = 0, shake = 0; const right = new V3(), tmp = new V3(), look = new V3();
const side = (x, y, z) => { tmp.set(x, y, z).sub(cam.position).normalize(); return clamp(tmp.dot(right) * 1.2, -1, 1); };
/* 被叫醒的生物回一聲：波走到牠那裡才響，左右和遠近是真的。同一種太密就少響幾個，對唱時小聲，才不會蓋過歌 */
const nextReply = {}, EVERY = { jelly: .06, weed: .12, fish: .5, bone: .15 };
function reply(w, e) { if (w.time < (nextReply[e.k] || 0) && w.time > nextReply[e.k] - 1) return; nextReply[e.k] = w.time + EVERY[e.k]; Sound.play('wake', { k: e.k, tone: e.tone, pan: side(e.x, e.y, e.z), g: (w.duet ? .3 : 1) / (1 + e.d / 26) }); }
function react(w) {
  for (const e of w.events) {
    Guide.tell(guide, e.name, e);
    if (e.name === 'wake') { reply(w, e); continue; }
    if (e.name === 'ping') {
      const echo = []; for (const [a, p] of [[0, 0], [.7, -.55], [-.7, .55], [1.57, -.95], [-1.57, .95]]) { const d = map.ray(w.x, w.y, w.z, Math.sin(w.yaw + a), 0, Math.cos(w.yaw + a), 40); if (d < 40) echo.push({ delay: .08 + 2 * d / K.WAVE, pan: p, gain: 1 - d / 46 }); }
      Sound.play('ping', { long: e.long, echo }); kick = e.long ? 1.6 : 1; G.flash = e.long ? -1 : -.7;
    } else if (e.name === 'sing' || e.name === 'answer') { const h = w.whale, d = Math.hypot(h.x - w.x, h.y - w.y, h.z - w.z), p = side(h.x, h.y, h.z); Sound.play(e.name, { live: true, near: clamp(1 - d / 80) }); glint(p); }
    else if (e.name === 'wisp') { Sound.play('wisp', { n: wispN++ }); G.flash = .9; } else if (e.name === 'hit') { Sound.play('hit', { hard: e.hard }); shake = .5 + e.hard; }
    else if (e.name === 'note') { const h = w.whale; Sound.play('note', { long: e.long, whale: e.whale, live: e.whale }); if (e.whale) kick = Math.max(kick, .5); else { kick = e.long ? 1.4 : .9; G.flash = e.long ? .8 : .5; } }
    else if (e.name === 'enter') { chapter(e.stage); if (e.stage) Sound.play('enter'); } else if (e.name === 'yes' || e.name === 'part') { Sound.play(e.name, e); G.flash = 1; } else if (e.name === 'wave') kick = Math.max(kick, .9);
    else { Sound.play(e.name, e); if (e.name === 'touch') shake = 1.2; if (e.name === 'rescued') G.placed = false; }
  }
  w.events.length = 0;
}
/* 鯨叫的時候，那一側的水亮一下：靜音也知道牠在哪邊 */
const glint = p => { const e = $(p < 0 ? 'left' : 'rightG'); e.style.setProperty('--a', .25 + .6 * Math.abs(p)); e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); };

/* ---------- 鏡頭 ---------- */
let cy = 0, cp = 0, dist = 9.6, duoV = 0, duoW = 0, duoS = null, duoT = 0; const df = new V3(), da = new V3(), off = new V3(), from = new V3(), aim = new V3(), tp = new V3(), ta = new V3();
function camera(w, dt) {
  if (mode === 'photo') return Photo.look();
  if (!G.placed) { cy = w.yaw; cp = w.pitch; dist = 9.6; if (!w.duet) duoV = duoW = 0; }
  cy = damp(cy, w.yaw, 3.4, dt); cp = damp(cp, w.pitch, 2.6, dt); const cs = Math.cos(cp * .7), dx = Math.sin(cy) * cs, dy = Math.sin(cp * .7), dz = Math.cos(cy) * cs;
  // 從船往後退，退到快碰到岩石為止
  let D = 2.4; for (; D < 9.8; D += .4) { const k = D / 9.8; if (map.hit(w.x - dx * D, w.y - dy * D + 2.5 * k, w.z - dz * D, .55)) break; } dist = damp(dist, clamp(D - .4, 6.4, 9.6), D < dist ? 7 : 1.6, dt); const k = dist / 9.6;
  from.set(w.x - dx * dist, w.y - dy * dist + 2.5 * k, w.z - dz * dist); aim.set(w.x + dx * 10, w.y + dy * 10 + 1.5, w.z + dz * 10);
  // 對唱：退到船後面看牠，唱對了拉遠拉高；把船還給玩家之後再慢慢回到船後面。結局退得最遠，才裝得下一群鯨
  if (w.duet) { duoS = Rules.stage(map, w.stage); duoT = w.duet.wt || 0; duoV = Math.min(1, duoV + dt / 3.6); duoW = damp(duoW, w.duet.won ? w.kin ? .4 + .6 * smooth(.8, 11, duoT) : smooth(.6, 7, duoT) : w.kin ? .4 : 0, w.kin ? 1.1 : 1.6, dt); } else duoV = Math.max(0, duoV - dt / 3.2);
  if (duoV > 0 && duoS) {
    const s = duoS, big = duoS.i === map.stages.length - 1, a = s.yaw + .16 * Math.sin(time * .11) * (1 - duoW) + duoW * (.38 + duoT * .016), up = big ? smooth(.4, 1, duoW) : 0, low = Math.min(1, duoW / .4), D = big ? mix(11.5, 15, low) + (12 + 5 * smooth(10, 26, duoT)) * up : mix(11.5, 23, duoW), fx = Math.sin(a), fz = Math.cos(a), px = mouse.on ? clamp(mouse.x / innerWidth, -.5, .5) : 0, py = mouse.on ? clamp(mouse.y / innerHeight, -.5, .5) : 0;
    df.set(s.x - fx * D, s.y + (big ? mix(3.0, 5.5, low) + (33 + 9 * smooth(10, 26, duoT)) * up : mix(3.0, 9.2, duoW)), s.z - fz * D); const out = big && w.state === 'end' ? smooth(0, 4, w.st) : 0, tall = cam.zoom < 1, fw = (big ? mix(9, 1, up) : mix(9, 2, duoW)) - (tall ? 24 * out : 0), sd = tall ? 0 : (innerHeight > 520 ? 9 : 34) * out;      // 出現成績時把船讓到右邊；手機橫拿時字佔得寬，要讓更多，直拿時讓到上面
    da.set(s.x + fx * fw + fz * (sd - px * 5), s.y + (big ? mix(1.5, 3.6, low) * (1 - up) : 1.5) - py * 3, s.z + fz * fw - fx * (sd - px * 5)); const u = smooth(0, 1, duoV); from.lerp(df, u); aim.lerp(da, u);
  } else duoW = 0;
  { tmp.copy(from).add(off); const n = map.hit(tmp.x, tmp.y, tmp.z, .9); if (n) off.addScaledVector(look.set(n.nx, n.ny * .6, n.nz), 5 * dt); else off.multiplyScalar(Math.exp(-dt * .7)); if (!G.placed) off.set(0, 0, 0); if (off.length() > 3) off.setLength(3); from.add(off); }      // 鏡頭碰到岩石就被推開
  if (w.state === 'empty') { const u = smooth(0, 5, w.st); from.y += 2.2 * u; from.addScaledVector(tmp.set(-dz, 0, dx), 5 * u); aim.lerp(tmp.set(w.x, w.y - .5, w.z), u * .8); }
  // 標題：從側後方看，鯨就在旁邊，只是還看不見
  const s = map.start, X = map.cx(s.z), Y = map.fy(s.z) + s.h, sw = Math.sin(time * .13) * .5; tp.set(X - 9.5, Y + .9, s.z - 9); ta.set(X + 3.4, Y + 2.0, s.z + 5); if (since < 0) G.placeName(tp, ta, 55, cam.aspect); tp.x += sw;
  const v = smooth(0, 1, view); cam.position.lerpVectors(tp, from, v); look.lerpVectors(ta, aim, v);
  shake = Math.max(0, shake - dt * 1.7); if (shake) { const q = shake * shake * .16; cam.position.x += Math.sin(time * 61) * q; cam.position.y += Math.sin(time * 53 + 1) * q; } kick = damp(kick, 0, 4.5, dt);
  cam.fov = 60 - 5 * (1 - v) + kick * 2.2 + (w.quietT > 0 ? -2 * smooth(0, 2, w.quietT) : 0); cam.updateProjectionMatrix(); cam.lookAt(look); cam.updateMatrixWorld(); right.set(cam.matrixWorld.elements[0], cam.matrixWorld.elements[1], cam.matrixWorld.elements[2]); G.placed = true;
}

/* ---------- 每一格 ---------- */
const WM = new T.Matrix4(), RM = new T.Matrix4(), zero = new V3(); let hold = 0, joyT = 0;
function uniforms(w, dt) {
  U.time.value = time; U.snowT.value += dt * (1 - w.dread) ** 2 * (w.quiet ? .7 : 1); U.night.value = Rules.night(w); U.self.value = mode === 'title' ? 0 : damp(U.self.value, 1, .5, dt); U.dread.value = w.dread; U.sky.value = U.self.value * map.zone(cam.position.z, 'sky'); U.bare.value = map.zone(cam.position.z, 'solo'); U.wv.value = 1 - w.whale.away;
  const p = (Photo.dark ? [] : w.pulses).concat(Photo.waves).slice(-G.NP).reverse(), far = q => q.R ?? Math.max(.01, (w.time - q.t) * K.WAVE); for (let i = 0; i < G.NP; i++) { const q = p[i]; if (q) { U.pulse.value[i].set(q.x, q.y, q.z, far(q)); U.pz.value[i].set(q.range, q.power, 0, 0); } else U.pulse.value[i].w = -1; }      // 最新的排第一個，海雪和扭曲都看它
  const h = w.whale; RM.makeRotationFromEuler(new T.Euler(-h.pitch, h.yaw, (w.duet ? .05 : -.16) + .12 * Math.sin(time * .23) + h.roll, 'YXZ')); WM.copy(RM).setPosition(h.x, h.y, h.z); U.whale.value.copy(WM); U.glowP.value.set(h.x, h.y - 1, h.z, h.glow); U.wl.value = w.state === 'empty' ? .3 : 1; U.joyA.value = w.joy * (w.kin ? .42 : 1); if (w.duet) joyT = w.duet.wt; else joyT += dt; if (duoS) U.joy.value.set(duoS.x, duoS.y, duoS.z, Math.max(0, (joyT - .1) * 9));
  U.eye.value.copy(cam.position); if (mode !== 'photo') U.seat.value.copy(cam.position); U.snap.value = Math.round(cam.position.z / 2) * 2;
  const c = comp.uniforms, q = p[0], age = q ? far(q) / K.WAVE : 9; if (age < 1.1 && tmp.set(q.x, q.y, q.z).project(cam).z < 1) { c.shock.value.set(tmp.x * .5 + .5, tmp.y * .5 + .5, age * 1.15 + .02, (q.long ? .060 : .040) * (w.duet ? .3 : 1) * smooth(1.1, .1, age)); } else c.shock.value.w = 0;
  black = damp(black, blackTo, blackTo ? 6 : 2.2, dt); if (w.state === 'empty') black = Math.max(black, smooth(K.E_DARK + K.E_RISE, K.E_DARK + K.E_RISE + K.E_FADE * .9, w.st)); c.fade.value = 1 - black; c.gain.value = gain * (1 + .35 * U.night.value); c.calm.value = damp(c.calm.value, Math.max(w.quiet ? 1 : 0, w.dread * .8), 2, dt);
}
function draw() {
  R.setRenderTarget(rtS); R.clear(); R.render(G.scene, cam); const b = bloom.run(rtS, .35, 1.2), u = comp.uniforms; u.t.value = rtS.texture; u.b.value = b; G.blit(comp, rtC); fin.uniforms.t.value = rtC.texture; fin.uniforms.time.value = time; G.blit(fin);
}
function hud(w, dt) {
  { const deep = z => 240 + (map.fy(map.start.z) - map.fy(z)) * 30, now = Math.max(200, deep(w.z) - (w.y - map.fy(w.z) - map.start.h) * 9); $('depth').textContent = Math.round(now); $('left2').textContent = Math.max(0, Math.round(deep(map.end + 8) - now)); } hold = w.hold > .09 ? clamp(w.hold / K.HOLD) : 0; const a = $('aim'), on = mouse.on || hold > 0; a.style.transform = `translate(${mouse.on ? mouse.x : 0}px,${mouse.on ? mouse.y : 0}px)`; a.style.opacity = on && (w.state === 'run' || (w.state === 'duet' && hold)) ? (hold ? 1 : .38) : 0; a.style.setProperty('--h', hold); a.classList.toggle('full', hold >= 1); if (tc.sing !== null) { $('grip').style.setProperty('--h', hold); $('grip').classList.toggle('full', hold >= 1); } hints(w, dt); marks(w); $('hud').classList.toggle('singing', !!w.duet);
}
function step(raw) {
  const dt = Math.min(raw * api.rate, api.rate > 1 ? .3 : .1), w = world;      // 平常最多補 0.1 秒；測試快轉時可以一格走多一點
  if (mode === 'photo') { Photo.step(Math.min(raw, .05)); return render(0); }
  time += dt; if (since >= 0 && since < 9) since += dt;
  if (mode === 'run' || mode === 'title') { const inp = api.input || (api.auto && mode === 'run' ? (api.pilot = api.pilot || Pilot.make('會玩', 1)) : null); if (!api.manual) { if (inp && inp.drive) { w.acc += dt; while (w.acc >= K.STEP) { w.acc -= K.STEP; Rules.tick(w, inp.drive(w, K.STEP), K.STEP); } } else Rules.advance(w, inp || read(), dt); } react(w); }
  if (early && mode === 'title' && black <= .5) begin();
  if (mode === 'run') { view = Math.min(1, view + dt / 3.4); hud(w, dt); if (w.state === 'end' && w.st > .5 && !ended) finish(w); }
  render(dt);
}
/* 這裡聽起來像哪裡：頭頂的天光、鯨骨裡面、影的地盤、離最近的熱泉多近在哪一邊 */
function place(w) { const z = w.z, b = map.bones, bones = map.bows.length ? smooth(b.z0 - 6, b.z0 + 26, z) * smooth(b.z1 + 18, b.z1 - 4, z) : 0; let vent = 0, pan = 0; for (const v of map.vents) if (v.s === 1 && Math.abs(v.z - z) < 40) { const k = 1 / (1 + (Math.hypot(v.x - w.x, v.y - w.y, v.z - z) / 9) ** 2); if (k > vent) { vent = k; pan = side(v.x, v.y, v.z); } } return { sky: map.zone(z, 'sky'), bones, solo: map.zone(z, 'solo'), vent, pan }; }
function render(dt) {
  const w = world; G.flash = damp(G.flash, 0, 2.6, dt); if (beat) G.flash = .55 * Math.sin(beat * 4.2); if (w.joy) G.flash = Math.max(G.flash, w.joy * (1 + .15 * Math.sin(time * 1.7))); camera(w, dt); G.updateSub(w, time, dt); G.updateName(mode === 'title' ? -1 : since < 0 ? 9 : since); G.updateLife(w, dt); G.updatePod(w, dt); uniforms(w, dt); for (const n in G.parts) if (n !== 'shade') for (const m of G.parts[n]) m.visible = !G.hidden[n] && !m.userData.off && !(n === 'whale' && w.whale.away > .99) && !(n === 'pod' && !w.kin); draw();
  Sound.update({ speed: w.v / K.SPEED, quiet: w.quiet, dread: w.dread, charge: hold, scrape: w.scrape > 0 && w.state === 'run', deep: clamp(w.z / map.L), hush: mode === 'title' ? .35 : mode === 'photo' ? .8 : w.duet ? .45 : black * .7, alive: w.state !== 'empty' && mode !== 'title', whale: side(w.whale.x, w.whale.y, w.whale.z), place: place(w) });
}
function frame(now) {
  requestAnimationFrame(frame); const raw = Math.max(0, (now - last) / 1000); last = now; if (mode === 'load' || mode === 'lost' || (mode === 'pause' && !api.manual)) return;
  const t0 = performance.now(); G.beginGpu(); step(raw); G.endGpu(); G.govern(raw); api.cpu = mix(api.cpu, performance.now() - t0, .05); if (api.onFrame) api.onFrame(raw);
}

/* ---------- 載入：分段做，每段之間讓畫面喘口氣，進度才會動 ---------- */
async function load(no, tell = () => { }) { map = Canyon.make(no, { lazy: true }); const n = map.steps.length; for (let i = 0; i < n; i++) { map.steps[i](); if (i % 3 === 2) { tell(i / n); await nap(); } } G.terrain(map); if (G.pillars) { G.placeScene(map); G.placeLife(map); } }
async function boot() {
  const t0 = performance.now(), bar = p => { $('bar').style.transform = `scaleX(${p})`; api.bar.push(p); }; bar(.03); await nap(); await nap(); Core.noise(); bar(.12); await nap(); await load(mapNo, p => bar(.12 + .3 * p));
  bar(.45); await nap(); G.buildScene(map); G.buildWhale(); bar(.55); await nap(); G.buildLife(); G.buildSub(); G.buildName(); G.placeScene(map); G.placeLife(map); bar(.62); await nap();
  G.onSize((w, h, W, H) => { if (rtS) { rtS.dispose(); rtC.dispose(); } rtS = G.rt(w, h, { depthBuffer: true }); rtC = G.rt(w, h, { type: T.UnsignedByteType }); bloom.size(w, h); cam.aspect = W / H; cam.zoom = W < H ? (W / H) ** .55 : 1; cam.updateProjectionMatrix(); U.res.value = h * cam.zoom / (2 * Math.tan(cam.fov * Math.PI / 360));      // 直的畫面：上下看多一點，左右才不會窄到只剩一條縫
    comp.uniforms.asp.value.set(W / H, 1); fin.uniforms.px.value.set(1 / w, 1 / h); });
  toTitle(); mode = 'load'; for (const s of G.shades) { s.core.visible = true; for (const v of s.veils) v.visible = true; } R.setRenderTarget(rtS); let done = false; R.compileAsync(G.scene, cam).then(() => { done = true; }); let p = .62; const t1 = performance.now(); while (!done && performance.now() - t1 < 4000) { p += (.93 - p) * .06; bar(p); await nap(); }      // 最多等 4 秒：顯卡被別的程式佔滿時，瀏覽器可能一直不回報編好了，直接畫第一格它就會編完
  Sound.prepare(); world.pulses = []; render(.016); G.gl.finish(); bar(1); await nap(); label(); api.bootMs = performance.now() - t0; mode = 'title'; last = performance.now(); show('loading', false); window.ready = true;
}

/* ---------- 給測試和截圖用：直接設定到某個時刻，不用快轉（D011） ---------- */
const api = window.__game = {
  get world() { return world; }, get map() { return map; }, get mode() { return mode; }, get time() { return time; }, quality: G.quality, hidden: G.hidden, renderer: R, camera: cam, cpu: 0, bar: [], bootMs: 0, auto: false, manual: false, input: null, keepOnBlur: false, onFrame: null, pilot: null, rate: 1,
  /* o：z、u、h、yaw、energy、quiet（已經靜默幾秒）、wave（聲波發出多久了）、long、shade {dz,du,dh,state}、dread、glow */
  jump(o = {}) {
    const w = world = Rules.create(map, { energy: o.energy }); w.z = o.z ?? api.z(1, .4); w.stage = map.stages.findIndex(q => w.z < q.b); w.whale.away = map.stages[w.stage].solo && w.z > map.stages[w.stage].a + 20 ? 1 : 0; w.passed = o.shade !== undefined; w.x = map.cx(w.z) + (o.u || 0); w.y = map.fy(w.z) + (o.h ?? 5.5); w.yaw = Math.atan(map.bendAt(w.z)) + (o.yaw || 0); w.pitch = Math.atan(map.dropAt(w.z)); w.v = o.quiet ? K.SPEED_QUIET : K.SPEED; w.time = 100; w.whale.s = w.z + (o.whale ?? K.W_AHEAD); w.whale.yaw = Math.atan(map.bendAt(w.whale.s)); Rules.whaleAt(w); w.whale.glow = o.glow || 0;
    if (o.quiet) { w.quiet = true; w.quietT = o.quiet; } if (o.wave !== undefined) w.pulses.push({ x: w.x, y: w.y, z: w.z, t: w.time - o.wave, range: (o.long ? K.LONG : K.SHORT).range, loud: 0, power: 1, long: !!o.long, told: [] });
    if (o.shade) { const s = o.shade, z = w.z + s.dz; w.shades = [Object.assign(Rules.shade(map.cx(z) + (s.du || 0), map.fy(z) + (s.dh || 5.5), z, true), { state: s.state || 'idle', heard: { x: w.x, y: w.y, z: w.z } })]; } else if (o.shade === null) w.shades = []; w.dread = o.dread || 0;
    mode = 'run'; view = 1; black = 0; blackTo = 0; ended = false; since = -1; shown = ''; api.pilot = null; if (Photo.on) Photo.leave(); for (const s of ['title', 'end', 'pause', 'chapter']) show(s, false); show('hud', true); G.placed = false; document.body.classList.add('playing');
  },
  z(i, f) { const q = map.stages[i]; return q.a + (q.body - q.a) * f; },      // 第 i 段（從 0 算）走到幾成的地方
  /* 直接跳到第 stage 段的對唱：phase 是 listen（換你唱）、yes（唱對了多久：wt）；part 唱到結局的第幾句 */
  sing(o = {}) {
    const i = o.stage ?? 1; api.jump({ z: map.stages[i].end - 1, energy: o.energy, shade: null }); const w = world, s = Rules.stage(map, i); w.wisps = []; Rules.startDuet(w); w.x = s.x; w.y = s.y; w.z = s.z; w.yaw = s.yaw; w.v = 0; w.vel = { x: 0, y: 0, z: 0 }; const d = w.duet; d.tries = o.tries || 0; if (o.part) { d.part = o.part; d.song = d.songs[o.part]; w.kin = 3 * o.part; } if (o.phase) { d.phase = o.phase; d.i = d.song.length; } duoV = 1; duoW = 0; duoS = s; G.placed = true;
    if (o.wt) { if (d.songs.length > 1) { d.part = 2; d.song = d.songs[2]; w.kin = 9; } w.whale.away = 0; d.won = true; d.phase = 'yes'; d.heard = d.song.slice(); w.joy = clamp(o.wt / 2.5); d.wt = o.wt; duoW = smooth(.6, 7, o.wt); for (const t of [.05, 1.7, 3.6, 5.8, 8.2]) if (o.wt > t) w.pulses.push({ x: s.x, y: s.y + 3, z: s.z + 12, t: w.time - (o.wt - t), range: 95, loud: 0, power: 1.1, long: true, told: [] }); }
  },
  get guide() { return guide; }, get since() { return since; }, shoot, unshoot, hush() { guide.off = true; }, teach() { guide = Guide.create(); guide.touch = tc.on; }, toTitle, begin, draw: (dt = 0) => render(dt),
  /* 讀畫面：把現在這一格畫好，回傳一塊區域的平均亮度（0～255） */
  read(x = 0, y = 0, w = 1, h = 1) { render(0); const W = rtC.width, H = rtC.height, X = Math.floor(x * W), Y = Math.floor(y * H), ww = Math.max(1, Math.floor(w * W)), hh = Math.max(1, Math.floor(h * H)), d = new Uint8Array(ww * hh * 4); R.readRenderTargetPixels(rtC, X, Y, ww, hh, d); const s = [0, 0, 0]; let top = 0; for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; top = Math.max(top, d[i + 1]); } return { r: s[0] / ww / hh, g: s[1] / ww / hh, b: s[2] / ww / hh, top, d: api.raw ? Array.from(d) : null, w: ww, h: hh }; },
};
requestAnimationFrame(frame); boot().catch(e => { console.error(e); $('loadText').textContent = '載入時出了問題：' + e.message; });
})();
