/* ============================================================
   rules.js — 規則：開船、聲波、靜默、電力、影、鯨、被托起來
   不碰 three、不碰畫面。岩石用傳進來的 map（height／hit／cx／fy…）取得，遊戲傳真的峽谷、測試傳一條直路，node 直接測。
   固定步長 STEP，畫面幾 fps 都走到同一個地方。數字從 D012 來、五段串起來後在 D023 重調，改了要重跑偷懶的玩法（M11）。
   ============================================================ */
(function (root, make) {
  const node = typeof module !== 'undefined' && module.exports, api = make(node ? require('./core.js') : root.Core);
  if (node) module.exports = api; else root.Rules = api;
})(typeof window !== 'undefined' ? window : globalThis, function (Core) {
'use strict';
const { clamp, mix, smooth, damp } = Core, { sin, cos, exp, hypot, max, min, atan2, abs, sign } = Math;

const K = {
  STEP: 1 / 120, R: .9,                                     // 潛水艇當成半徑幾公尺的球
  SPEED: 5, SPEED_QUIET: 2, THRUST: .6, GLIDE: 1.6,         // 每秒幾公尺；加速、關引擎後幾秒慢下來
  TURN: 1.5, RESPOND: 7, MAX_YAW: 1.15, PITCH: .72,          // 轉向每秒幾弧度、舵多快跟上、最多偏離前進方向多少、抬頭低頭最多多少
  DRAIN: .4, DRAIN_QUIET: .38,                              // 每秒掉幾 %
  SHORT: { range: 42, cost: 1.4, loud: 45, noise: 1 },      // 照多遠、花多少電、多遠聽得到、記多少吵
  LONG: { range: 80, cost: 3.2, loud: 100, noise: 2 },
  HOLD: .38, GAP: 1.2,                                      // 按多久算長聲、兩聲至少隔幾秒
  WAVE: 30, GLOW: 3.5,                                      // 波每秒走幾公尺、掃過後還看得清楚幾秒
  LAMP: 3.6, LAMP_MIN: .35, NIGHT: 6, NIGHT_IN: 1.5,        // 船頭燈照多遠（滿電）、快沒電時剩幾成；靜默多久後看得到身邊幾公尺
  ENGINE: 9,                                                // 引擎多近會被影聽到
  WISP: 1.5, WISP_R: 2.2, WISP_PULL: 4, WISP_SEE: 6,        // 一團光絮回幾 %、多近會被吸進來、多近開始飄過來（靠引擎吸，靜默時沒有）。聲波照過才會醒，天然亮到這麼遠的地方本來就醒著（D023）
  HIT: 8, HIT_GRAZE: .5, SLIDE: .18, SCRAPE: 4,        // 正面撞掉幾 %、擦邊只算幾成、多斜以內算沿著滑、貼著滑每秒掉幾 %
  STUN: .7, SAFE: 1.4,                                      // 撞到暈幾秒、幾秒內不再扣
  TOUCH: 24, BLIND: 2,                                      // 被影碰到掉幾 %、燈滅幾秒
  S_WAIT: 3, S_SPEED: 3.5, S_R: 3, S_GIVE: 4, S_LEAVE: 5,   // 影：聽到先停幾秒、每秒幾公尺、半徑、撲空等幾秒、沉下去要幾秒
  N_DECAY: 12, N_MAX: 3, N_GAP: 18, N_AHEAD: 42,            // 吵：幾秒消掉大半、超過多少招來影、兩隻至少隔幾秒、從前面多遠浮上來
  W_SING: 13, W_AHEAD: 36, W_UP: 20, W_GLOW: 6, W_SPEED: 9, // 鯨：隔幾秒唱一聲、游在前面多遠、谷底上面多高、回應後亮幾秒、最快每秒幾公尺
  START: 100, RESCUE: 60, EASE: 12, KIND: 3,                // 出發時的電、被托回來時的電；同一段每多被托一次，再多給幾 %、少一隻影；被托幾次後再吵也不招影，不然一直按的人會卡死（D015）
  D_SHORT: .5, D_LONG: 1.6, D_GAP: .5,                      // 對唱：鯨唱短音、長音各幾秒、中間隔幾秒
  D_COME: 3.8, D_MINE: .25, D_IDLE: 9, D_HALF: 4,           // 停下來幾秒才開始唱、玩家兩聲至少隔幾秒、多久沒唱牠就再唱一次、唱一半停多久
  D_THINK: .8, D_NO: 1.6, D_YES: 11, CHORUS: 16,            // 唱完停半拍才揭曉、搖頭幾秒、唱對的那一幕幾秒、回多少電
  D_REST: 1.5, D_DARK: 2.6, D_FAR: 2.5,                     // 沒有人領唱時：安靜幾秒算唱完、黑暗裡等幾秒才有回答、牠從遠處游過來多花幾秒
  D_PART: 3.6, D_END: 15, W_TURN: .52, JOY: 10,             // 結局：句子之間停幾秒、最後一幕幾秒；繞著船游每秒幾弧度；離開後深潭幾秒暗回去
  E_DARK: 2.2, E_RISE: 4.2, E_FADE: 1.4,                    // 電用完：全黑幾秒、鯨把你托起來幾秒、換地方幾秒
};

function create(map, o = {}) {
  const s = map.start, w = {
    map, time: 0, acc: 0, state: o.wait ? 'wait' : 'run', st: 0,              // state：wait 標題、run、empty 電用完、duet 對唱、end 到底了
    x: map.cx(s.z), y: map.fy(s.z) + s.h, z: s.z, yaw: 0, pitch: 0, turn: 0, lift: 0, v: 0, energy: o.energy || K.START,
    quiet: false, quietT: 0, hold: -1, armed: true, gap: 0, scrape: 0, jam: 0, mark: { z: -9, t: 0 }, stun: 0, safe: 0, blind: 0, noise: 0, summon: 0,
    pulses: [], shades: [], wisps: [], whale: null, dread: 0, panic: 0, duet: null, joy: 0, stage: 0, kin: 0, again: 0, passed: false, far: 5,      // stage 走到第幾段、kin 有幾頭別的鯨回應了、again 這一段被托起幾次；woke 叫醒過誰、log 在哪裡出過聲（成績用）
    count: { short: 0, long: 0, hit: 0, touch: 0, rescue: 0, wisp: 0, summon: 0 }, woke: { jelly: new Set(), weed: new Set(), fish: new Set(), wisp: new Set() }, log: [], events: [], home: { x: 0, y: 0, z: 0 },
  };
  w.yaw = Math.atan(map.bendAt(s.z)); w.pitch = Math.atan(map.dropAt(s.z)); w.home = { x: w.x, y: w.y, z: w.z, yaw: w.yaw };
  w.wisps = map.wisps.map(q => ({ x: q.x, y: q.y, z: q.z, on: true, pull: 0 }));
  w.shades = map.shades.map(q => shade(q.x, q.y, q.z, true)); w.whale = { x: w.x, y: w.y, z: 0, s: s.z + K.W_AHEAD, roll: 0, v: K.SPEED, sing: 5, glow: 0, answer: 0, yaw: 0, pitch: 0, ox: 0, oy: 0, stay: 0, away: 0 };      // away：1 是不在
  if (o.wait) { const h = w.whale; h.s = s.z + 8; h.v = 0; h.sing = 99; h.yaw = w.yaw + .12; h.ox = map.cx(s.z) + 9 - map.cx(h.s); h.oy = s.h + 3.2 - K.W_UP; }      // 標題：牠就在旁邊，一直都在
  if (o.from) { const q = stage(map, o.from - 1); w.stage = o.from; w.x = q.x; w.y = q.y; w.z = q.z; w.yaw = q.yaw; w.home = { x: q.x, y: q.y, z: q.z, yaw: q.yaw }; w.whale.s = q.z + 13; }      // 從第幾段開始（測試、效能用）
  whaleAt(w);
  return w;
}
const here = w => w.map.stages[w.stage];
/* 影的狀態：pass 只是經過（什麼都聽不到）、idle 待著、hear 聽到了先停住、go 游過去、search 撲空了等一下、leave 沉下去、gone 走了 */
const shade = (x, y, z, idle) => ({ x, y, z, hx: x, hy: y, hz: z, state: idle ? 'idle' : 'hear', t: 0, tx: x, ty: y, tz: z, heard: null, yaw: Math.PI, rise: idle ? 1 : 0, ph: x * 1.7 + z });
const say = (w, name, data) => { w.events.push(Object.assign({ name }, data)); };

/* ---------- 看得到多遠：畫面照這幾個數字畫，規則和玩家看到的才會一樣 ---------- */
const lamp = w => w.quiet || w.blind > 0 || w.state === 'empty' ? 0 : K.LAMP * max(K.LAMP_MIN, w.energy / 100);
/* 這一段不出聲也看得到多遠（微光的天光、鯨骨和熱泉的光） */
const dim = w => w.map.see ? w.map.see(w.z) : 0;
const night = w => smooth(K.NIGHT_IN * .6, K.NIGHT_IN * 1.4, w.quietT);
/* 這個點被聲波照亮幾成（0～1）：波到了沒、過了多久、離多遠 */
function lit(w, x, y, z) {
  let m = 0; for (const p of w.pulses) { const d = hypot(x - p.x, y - p.y, z - p.z), age = w.time - p.t - d / K.WAVE; if (age > 0) m = max(m, fade(age) * (1 - smooth(.72, 1, d / p.range)) * p.power); }
  return m;
}
const fade = age => 1 - smooth(K.GLOW * .3, K.GLOW * 1.6, age);
const PULSE_LIFE = p => p.range / K.WAVE + K.GLOW * 1.6;

/* ---------- 聲波 ---------- */
function ping(w, long, free) {
  const q = long ? K.LONG : K.SHORT; if (w.gap > 0 || w.quiet || w.blind > 0) return false;
  w.gap = K.GAP; if (!free) { w.energy -= q.cost; w.noise += q.noise; w.count[long ? 'long' : 'short']++; w.log.push({ k: long ? 'long' : 'short', z: w.z }); }
  w.pulses.push({ x: w.x, y: w.y, z: w.z, t: w.time, range: q.range, loud: q.loud, power: 1, long: !!long, told: [] }); say(w, 'ping', { long: !!long });
  return true;
}
/* 這圈波碰得到哪些生物：第一次就照遠近排好，之後只要看走到第幾個 */
const reach = (w, p) => (w.map.lives || []).filter(q => abs(q.z - p.z) < p.range).map(q => [hypot(q.x - p.x, q.y - p.y, q.z - p.z), q]).filter(q => q[0] < p.range * .9).sort((a, b) => a[0] - b[0]);
/* 波走到誰那裡，誰才聽到 */
function carry(w) {
  for (const p of w.pulses) {
    const R = (w.time - p.t) * K.WAVE; if (R < p.range + 5) w.wisps.forEach((q, i) => { if (!q.awake && abs(q.z - p.z) < R && hypot(q.x - p.x, q.y - p.y, q.z - p.z) < min(R, p.range * .9)) { q.awake = true; w.woke.wisp.add(i); } });
    if (!p.near) { p.near = reach(w, p); p.n = 0; } while (p.n < p.near.length && p.near[p.n][0] < R) { const [d, q] = p.near[p.n++]; if (w.woke[q.k]) w.woke[q.k].add(q.id); say(w, 'wake', { k: q.k, x: q.x, y: q.y, z: q.z, d, tone: q.tone }); }
    if (R > p.loud + 5) continue;
    for (const s of w.shades) if (!p.told.includes(s) && hypot(s.x - p.x, s.y - p.y, s.z - p.z) < min(R, p.loud)) { p.told.push(s); hear(w, s, p.x, p.y, p.z); }
    const h = w.whale; if (h.away < .3 && !p.told.includes(h) && hypot(h.x - p.x, h.y - p.y, h.z - p.z) < min(R, p.loud)) { p.told.push(h); h.glow = 1; if (h.answer <= 0) { h.answer = 7; h.sing = max(h.sing, 6); say(w, 'answer'); } }
  }
  while (w.pulses.length && w.time - w.pulses[0].t > PULSE_LIFE(w.pulses[0])) w.pulses.shift();
}

/* ---------- 影：只知道「剛才聲音從哪來」（D013） ---------- */
function hear(w, s, x, y, z, engine) {
  if (s.state === 'leave' || s.state === 'gone') return;
  if (s.state === 'idle' || s.state === 'search') { s.t = s.state === 'idle' ? 0 : K.S_WAIT * .5; s.state = 'hear'; say(w, 'heard', { engine: !!engine }); }
  s.heard = { x, y, z };
}
function shades(w, dt) {
  const m = w.map; let near = 99, fish = 99;
  for (const s of w.shades) {
    if (s.state === 'gone') continue; s.t += dt; const px = s.x, pz = s.z; let d = hypot(s.x - w.x, s.y - w.y, s.z - w.z);
    if (s.state === 'leave') { s.rise = 1 - s.t / K.S_LEAVE; s.y -= 2.2 * dt; if (s.t > K.S_LEAVE) s.state = 'gone'; continue; }
    s.rise = min(1, s.rise + dt / K.S_WAIT);
    if (s.state === 'pass') { s.x += s.vx * dt; s.y += .5 * cos(s.t) * dt; s.yaw = s.vx > 0 ? 1.57 : -1.57; near = min(near, d); if (s.t > 8) { s.state = 'leave'; s.t = 0; } continue; }
    if (w.state === 'run' && !w.quiet && w.stun <= 0 && d < K.ENGINE) hear(w, s, w.x, w.y, w.z, true);
    if (s.state === 'hear' && s.t > K.S_WAIT) { s.state = 'go'; s.t = 0; }
    if (s.state === 'go') {
      const h = s.heard, D = hypot(h.x - s.x, h.y - s.y, h.z - s.z);
      if (D < .6) { s.state = 'search'; s.t = 0; } else { const q = K.S_SPEED * dt / D; s.x += (h.x - s.x) * q; s.y += (h.y - s.y) * q; s.z += (h.z - s.z) * q; }
    } else if (s.state === 'search' && s.t > K.S_GIVE) { s.state = 'leave'; s.t = 0; say(w, 'giveup'); }
    else if (s.state === 'idle') { const tz = s.hz + 10 * sin(w.time * .3 + s.ph), u = 4 * sin(w.time * .23 + s.ph); s.x += (m.cx(s.z) + u - s.x) * dt * .4; s.z += (tz - s.z) * dt * .4; s.y += (m.fy(s.z) + 5.5 + 1.2 * sin(w.time * .37 + s.ph) - s.y) * dt * .5; }
    { const c = m.cx(s.z), k = max(1, m.hw(s.z) - 1.6); s.x = clamp(s.x, c - k, c + k); s.y = max(s.y, m.fy(s.z) + 2.6); }                       // 貼著峽谷走，不會鑽進岩壁
    const vx = s.x - px, vz = s.z - pz; let to = null; if (s.state === 'hear') to = atan2(s.heard.x - s.x, s.heard.z - s.z); else if (hypot(vx, vz) > .2 * dt) to = atan2(vx, vz); if (to !== null) { const a = atan2(sin(to - s.yaw), cos(to - s.yaw)); s.yaw += clamp(a, -.9 * dt, .9 * dt); }
    d = hypot(s.x - w.x, s.y - w.y, s.z - w.z); near = min(near, d * mix(2, 1, s.rise));
    if (w.state === 'run' && d < K.S_R && s.rise > .6) { w.energy -= K.TOUCH; w.count.touch++; w.log.push({ k: 'touch', z: w.z }); w.blind = K.BLIND; s.state = 'leave'; s.t = 0; say(w, 'touch'); }
  }
  w.shades = w.shades.filter(s => s.state !== 'gone'); w.nearShade = near;
  // 預兆：影靠近，或快要太吵了
  const loud = smooth(K.N_MAX * .72, K.N_MAX * 1.05, w.noise) * .55; w.dread = damp(w.dread, max(smooth(30, 7, near), loud), 1.6, dt);
}
/* 太吵就從前面的黑暗裡招來一隻 */
function summon(w, dt) {
  w.noise *= exp(-dt / K.N_DECAY); w.summon -= dt; const m = w.map, z = w.z + K.N_AHEAD;
  if (m.pass && !w.passed && w.z > m.pass.z - 50 && w.z < m.pass.z) { w.passed = true; const s = shade(m.cx(m.pass.z) - 7, m.fy(m.pass.z) + 7, m.pass.z, true); s.state = 'pass'; s.rise = 0; s.vx = 1.7; w.shades.push(s); w.whale.sing = min(w.whale.sing, 2.5); }      // 遠遠經過一隻；鯨這時唱一聲，照得出牠的輪廓
  if (w.noise > K.N_MAX && w.summon <= 0 && z < here(w).end && !m.at(w.z).calm && w.again < K.KIND) { w.summon = K.N_GAP; w.count.summon++; const s = shade(m.cx(z), m.fy(z) + 4, z); s.heard = { x: w.x, y: w.y, z: w.z }; w.shades.push(s); say(w, 'summon'); }
}

/* ---------- 鯨：在前面上方慢慢游，隔一陣子唱一聲 ---------- */
function whaleAt(w) { const h = w.whale, m = w.map; h.z = h.s; h.x = m.cx(h.s) * .6 + m.cx(h.s + 14) * .4 + 9 * sin(h.s / 10.5 + 1) + h.ox; h.y = m.fy(h.s) + K.W_UP + 1.4 * sin(h.s / 13) + h.oy; }      // s：游到路線的哪裡
/* 第 i 段的深潭中間：船停在哪、鯨在哪等 */
const stage = (m, i) => { const z = m.stages[i].end + 8, a = Math.atan(m.bendAt(z)); return { i, x: m.cx(z), y: m.fy(z) + 7, z, yaw: a, fx: sin(a), fz: cos(a) }; };
const lerpAngle = (a, b, t) => a + atan2(sin(b - a), cos(b - a)) * t;
function whale(w, dt) {
  const h = w.whale, m = w.map, q0 = here(w), E = q0.end; h.glow = max(0, h.glow - dt / K.W_GLOW); h.answer -= dt; if (h.free) return;                            // 救援時由 rescue 擺
  h.away = clamp(h.away + (q0.solo && w.z > q0.a + 6 ? dt / 3 : -dt)); h.roll = damp(h.roll, 0, .8, dt);                                                          // 影的地盤：游著游著就不見了
  if (w.state === 'wait' && (w.far -= dt) <= 0) { w.far = 11 + 3 * sin(w.time); say(w, 'far', { side: sin(w.time * 7) }); }                                          // 標題：還沒出聲就聽得到遠遠有鯨
  if (w.state === 'wait' || (h.stay -= dt) > 0) { whaleAt(w); h.y += .35 * sin(w.time * .5); return; } h.ox *= exp(-dt / 3); h.oy *= exp(-dt / 3.4);
  const want = min(w.z + K.W_AHEAD, E + 26), gap = want - h.s, v = clamp(K.SPEED * .8 + gap * .5, gap < -12 ? 0 : .6, K.W_SPEED); h.v = damp(h.v, v, .8, dt);      // 玩家停著，牠也停下來等
  whaleAt(w); const x = h.x, y = h.y, z = h.z; h.s += h.v * dt; whaleAt(w); const dx = h.x - x, dy = h.y - y, dz = h.z - z, l = hypot(dx, dz); if (l > .2 * dt) { h.py = lerpAngle(h.py ?? h.yaw, atan2(dx, dz), 1 - exp(-1.2 * dt)); h.pitch = damp(h.pitch, atan2(dy, l), 1.5, dt); } h.yaw = h.py ?? h.yaw;
  // 快到深潭時牠先下來、轉過身，側著等你
  if (!q0.solo && E - w.z < 50) { const k = smooth(50, 10, E - w.z), q = pose(w); h.x = mix(h.x, q.x, k); h.y = mix(h.y, q.y, k); h.z = mix(h.z, q.z, k); h.yaw = lerpAngle(h.yaw, q.yaw, k); h.pitch *= 1 - k; }
  if (q0.songs.length > 1 && (w.far -= dt) <= 0) { w.far = 8 + 3 * sin(w.time); say(w, 'far', { side: sin(w.time * 7) }); }                                      // 海溝底：遠遠聽到不只一頭
  if (h.away > .3) h.sing = max(h.sing, 3); else if ((h.sing -= dt) <= 0) { h.sing = K.W_SING; h.glow = max(h.glow, .45); say(w, 'sing'); }
}

/* 牠在深潭裡的位置：平常側著等；唱對之後繞著船游 */
function pose(w) {
  const s = stage(w.map, w.stage), d = w.duet, solo = here(w).solo, t = d && d.won ? d.wt : 0, e = max(0, t - (solo ? K.D_FAR + .9 : .9)), far = solo ? 1 - smooth(0, 5.4, t) : 0, a = s.yaw + K.W_TURN * (e - 2.2 * (1 - exp(-e / 2.2))), R = mix(16, 13, smooth(1, 6, t)) + 32 * far, bob = .5 * sin(w.time * .5);      // far：沒有人在等，牠從黑暗裡游過來
  return { x: s.x + sin(a) * R, y: s.y + 3.4 + bob + 1.6 * sin(e * .42) * smooth(0, 3, e), z: s.z + cos(a) * R, yaw: a + mix(1.92, Math.PI / 2, smooth(0, 4, e)) + 1.1 * far, roll: .22 * smooth(0, 3, e) };
}

/* ---------- 對唱：牠唱一句，你用同一顆鍵唱回去（D014、D022） ---------- */
function startDuet(w) {
  const q = here(w), solo = !!q.solo; w.state = 'duet'; w.st = 0; w.quiet = false; w.quietT = 0; w.hold = -1; w.gap = 0; w.noise = 0; const v = w.v; w.vel = { x: sin(w.yaw) * cos(w.pitch) * v, y: sin(w.pitch) * v, z: cos(w.yaw) * cos(w.pitch) * v };
  w.duet = { phase: 'come', t: 0, songs: q.songs.map(s => s.map(Boolean)), part: 0, song: q.songs[0].map(Boolean), solo, i: 0, next: 0, on: 0, heard: [], last: 0, tries: 0, won: false, wt: 0 }; for (const s of w.shades) if (s.state !== 'leave' && s.z < q.b) { s.state = 'leave'; s.t = 0; } say(w, 'duet', { solo });      // 鯨在身邊，影不靠近；後面幾段的還在
}
/* 一個音：從唱的人身上散出一圈波。不花電、不算吵、影聽不到 */
function note(w, whale, long) { const h = w.whale, p = whale ? { x: h.x + sin(h.yaw) * 9, y: h.y, z: h.z + cos(h.yaw) * 9 } : w; w.pulses.push({ x: p.x, y: p.y, z: p.z, t: w.time, range: whale ? (long ? 52 : 36) : (long ? 40 : 28), loud: 0, power: whale ? 1 : .8, long: !!long, told: [] }); say(w, 'note', { whale, long: !!long }); }
function duet(w, inp, dt) {
  const d = w.duet, s = stage(w.map, w.stage), h = w.whale, go = p => { d.phase = p; d.t = 0; }, turn = () => { go(d.solo ? 'listen' : 'sing'); d.i = 0; d.heard = []; d.last = 0; d.next = .3; }; d.t += dt;      // turn：輪到牠唱；沒有人領唱就直接換你
  // 船自己滑到潭中間停下來
  for (const k of ['x', 'y', 'z']) { w.vel[k] += (.55 * (s[k] - w[k]) - 1.5 * w.vel[k]) * dt; w[k] += w.vel[k] * dt; } w.v = damp(w.v, .4, 1, dt); w.yaw = lerpAngle(w.yaw, s.yaw, 1 - exp(-1.1 * dt)); w.pitch = damp(w.pitch, .05, 1.2, dt); w.turn = damp(w.turn, 0, 2, dt); w.lift = 0;
  let bright = .16;
  if (d.phase === 'come') { if (d.t > K.D_COME) turn(); }
  else if (d.phase === 'sing') {
    d.on -= dt; if ((d.next -= dt) <= 0) { if (d.i < d.song.length) { const long = d.song[d.i++]; d.on = long ? K.D_LONG : K.D_SHORT; d.next = d.on + K.D_GAP; note(w, true, long); } else { go('listen'); d.heard = []; d.last = 0; } } if (d.on > 0) bright = 1;
  } else if (d.phase === 'listen') {
    d.last += dt; if (inp.sing) w.hold = w.hold < 0 ? (w.armed ? 0 : -1) : w.hold + dt; else { if (w.hold >= 0 && w.gap <= 0) { const long = w.hold >= K.HOLD; note(w, false, long); d.heard.push(long); d.last = 0; w.gap = K.D_MINE; } w.hold = -1; } w.armed = !inp.sing || w.hold >= 0;
    if (d.solo) { if (d.heard.length >= 3 || (w.hold < 0 && d.heard.length && d.last > K.D_REST)) go('think'); }                     // 不知道你要唱哪一句：安靜下來才算唱完
    else if (d.heard.length === d.song.length) go('think'); else if (w.hold < 0 && d.heard.length && d.last > K.D_HALF) { go('no'); say(w, 'no'); } else if (w.hold < 0 && !d.heard.length && d.last > K.D_IDLE) turn();
  } else if (d.phase === 'think') {
    if (d.t > (d.solo ? K.D_DARK : K.D_THINK)) {
      if (!(d.solo ? learned(w) : [d.song]).some(q => same(d.heard, q))) { go('no'); say(w, 'no'); }
      else if (d.part < d.songs.length - 1) { go('part'); w.kin = 3 * (d.part + 1); say(w, 'part', { n: d.part }); }                 // 結局：每唱完一句，多幾頭鯨回應
      else { go('yes'); d.won = true; if (d.songs.length > 1) w.kin = 9; w.home = { x: s.x, y: s.y, z: s.z, yaw: s.yaw }; w.again = 0; say(w, 'yes', { solo: d.solo, last: d.songs.length > 1 }); }
    }
  } else if (d.phase === 'part') { bright = .8; if (d.t > K.D_PART) { d.part++; d.song = d.songs[d.part]; d.tries = 0; turn(); } }
  else if (d.phase === 'no') { if (d.t > K.D_NO) { d.tries++; turn(); } }
  if (d.phase !== 'listen') { w.hold = -1; w.armed = !inp.sing; }
  if (d.won) {
    bright = 1; if (h.away > 0) h.away = max(0, h.away - dt * 2); chorus(w, dt); const last = w.stage === w.map.stages.length - 1;
    if (d.wt > (last ? K.D_END : K.D_YES + (d.solo ? K.D_FAR : 0))) { if (last) { w.state = 'end'; w.st = 0; say(w, 'end'); } else return release(w); }
  }
  h.glow = damp(h.glow, bright, bright > h.glow ? 7 : 2.6, dt); hang(w);
}
const same = (a, b) => a.length === b.length && a.every((q, i) => q === !!b[i]), learned = w => { const s = w.map.stages.slice(0, w.stage).filter(q => !q.solo).flatMap(q => q.songs); return s.length ? s : here(w).songs; };
/* 唱完了，把船還給玩家：鯨從你頭上游過去，繼續帶路 */
function release(w) {
  const h = w.whale, { x, y, z } = h; w.stage++; w.duet = null; w.state = 'run'; w.st = 0; w.v = 1.2; w.gap = .3; w.hold = -1; w.armed = false; w.summon = 0; h.s = z; h.ox = h.oy = 0; whaleAt(w); h.ox = x - h.x; h.oy = y - h.y; whaleAt(w); h.v = K.SPEED; h.py = h.yaw; h.sing = K.W_SING * .5; h.answer = 0; say(w, 'enter', { stage: w.stage });
}
/* 唱對的那一幕：牠身上一圈一圈的光散出去，電回來一大截 */
function chorus(w, dt) {
  const d = w.duet, a = d.wt; d.wt += dt; w.joy = min(1, w.joy + dt / 2.5); if (a < 3.6) w.energy = min(100, w.energy + K.CHORUS * dt / 3.6);
  for (const t of [.05, 1.7, 3.6, 5.8, 8.2, 10.8, 13.2]) if (a <= t && d.wt > t) { const h = d.songs.length > 1 ? w : w.whale; w.pulses.push({ x: h.x, y: h.y, z: h.z, t: w.time, range: 95, loud: 0, power: 1.1, long: true, told: [] }); say(w, 'wave'); }
}
const hang = w => { const h = w.whale, q = pose(w); h.x = q.x; h.y = q.y; h.z = q.z; h.yaw = q.yaw; h.roll = q.roll; h.pitch = damp(h.pitch, 0, 1, 1 / 60); };

/* ---------- 開船 ---------- */
const slopeYaw = (m, z) => Math.atan(m.bendAt(z));
function drive(w, inp, dt) {
  const m = w.map, turn = clamp(inp.turn || 0, -1, 1), lift = clamp(inp.lift || 0, -1, 1), slope = Math.atan(m.dropAt(w.z)), up = w.y - m.fy(w.z);
  w.turn = damp(w.turn, turn, K.RESPOND, dt); w.lift = lift; w.yaw = clamp(w.yaw - w.turn * K.TURN * dt, -K.MAX_YAW, K.MAX_YAW);                        // 畫面的右邊是 -X，往右轉 yaw 變小
  const top = smooth(m.CEIL, m.CEIL - 3, up), want = slope + (lift > 0 ? lift * top : lift) * K.PITCH - (1 - top) * .12; w.pitch = damp(w.pitch, want, 3.2, dt);
  const v = w.quiet ? K.SPEED_QUIET : K.SPEED; w.v += (v - w.v) * dt / (w.quiet ? K.GLIDE : K.THRUST); const s = w.v * (w.stun > 0 ? .35 : 1) * dt;
  const dx = sin(w.yaw) * cos(w.pitch), dy = sin(w.pitch), dz = cos(w.yaw) * cos(w.pitch); w.x += dx * s; w.y += dy * s; w.z += dz * s;
  w.y = min(w.y, m.fy(w.z) + m.CEIL + .5); if (w.z < 2) { w.z = 2; }
  // 保險：3 秒幾乎沒前進就是被夾住了，慢慢滑回路中間，這段時間穿得過岩石
  if (w.time > w.mark.t + 3) { if (abs(w.z - w.mark.z) < 1.2) w.jam = 1.4; w.mark = { z: w.z, t: w.time }; }
  if ((w.jam -= dt) > 0) { w.yaw = lerpAngle(w.yaw, slopeYaw(m, w.z), 1 - exp(-4 * dt)); w.x = damp(w.x, m.cx(w.z), 2, dt); w.y = max(damp(w.y, m.fy(w.z) + 6, 2, dt), m.height(w.x, w.z) + K.R); return; }
  const n = m.hit(w.x, w.y, w.z, K.R);
  if (n) {
    const into = max(0, -(dx * n.nx + dy * n.ny + dz * n.nz)); for (let i = 0; i < 60; i++) { w.x += n.nx * .05; w.y += n.ny * .05; w.z += n.nz * .05; const q = m.hit(w.x, w.y, w.z, K.R); if (!q) break; if (i % 12 === 11) Object.assign(n, q); }
    // 船頭被帶開：順著岩面往前的方向，再往外偏一點。正面撞上就照原本偏的那邊繞到底，不要每次重選，不然會在原地左右抖
    const flat = hypot(n.nx, n.nz); if (flat > .2 && into > .03) { const side = abs(n.nx) > .25 * flat ? sign(n.nx) : abs(w.yaw - slopeYaw(m, w.z)) > .15 ? sign(w.yaw - slopeYaw(m, w.z)) : sign(m.cx(w.z + 4) - w.x) || 1; w.yaw = clamp(mix(w.yaw, atan2(-n.nz * side, abs(n.nx)) + side * .22, .85), -K.MAX_YAW, K.MAX_YAW); }
    if (into > .03 && (abs(n.ny) > .15 || abs(n.nx) < .3 * flat)) w.pitch = mix(w.pitch, slope + (up < 3.5 || n.ny > .15 ? .55 : n.ny < -.15 ? -.4 : 0), .6);      // 躺在谷底的從上面過，架在上面的從下面過
    if (into <= K.SLIDE) { w.energy -= K.SCRAPE * dt; w.scrape = .15; }
    if (w.safe <= 0 && into > K.SLIDE) { w.energy -= K.HIT * mix(K.HIT_GRAZE, 1, smooth(.2, .7, into)); w.count.hit++; w.stun = K.STUN; w.safe = K.SAFE; w.v *= .5; say(w, 'hit', { hard: into, nx: n.nx, ny: n.ny, nz: n.nz }); }
  }
}
function wisps(w, dt) {
  const bright = dim(w) > K.WISP_SEE;
  for (const q of w.wisps) {
    if (!q.on || q.z < w.z - 6 || q.z > w.z + 6) continue; if (bright) q.awake = true; else if (!q.awake) continue; const dx = w.x - q.x, dy = w.y - q.y, dz = w.z - q.z, d = hypot(dx, dy, dz);
    if (d < K.WISP_R * .5) { q.on = false; w.energy = min(100, w.energy + K.WISP); w.count.wisp++; say(w, 'wisp'); } else if (w.quiet) q.pull = 0; else if (q.pull > 0 || d < K.WISP_R + 1) { q.pull = min(1, q.pull + dt * 2.5); const s = (3 + 9 * q.pull) * dt / d; q.x += dx * s; q.y += dy * s; q.z += dz * s; }
    else if (d < K.WISP_PULL) { const s = 1.6 * dt / d; q.x += dx * s; q.y += dy * s; q.z += dz * s; }
  }
}

/* ---------- 電用完：全黑，鯨從下面托起來，回到上一次的地方（D015） ---------- */
function rescue(w, dt) {
  const h = w.whale, m = w.map, t = w.st; w.v = damp(w.v, 0, .9, dt);
  if (t < K.E_DARK) { w.y = max(w.y - .35 * dt, m.fy(w.z) + 2.4); w.pitch = damp(w.pitch, -.25, .5, dt); return; }
  if (!h.free) { h.free = true; h.from = w.y; h.sing = 99; h.yaw = Math.atan(m.bendAt(w.z)); h.pitch = 0; say(w, 'carry'); }
  const u = t - K.E_DARK, a = smooth(0, K.E_RISE * .62, u), lift = max(0, u - K.E_RISE * .5); h.glow = smooth(.2, 2, u); h.x = w.x; h.z = w.z - 1.5;
  const y = h.from + lift * lift * 1.3; w.y = y; h.y = y - 3.1 - 24 * (1 - a); w.pitch = damp(w.pitch, .05, 1.2, dt); w.yaw = damp(w.yaw, h.yaw, 1.2, dt);
  if (u > K.E_RISE + K.E_FADE) {
    const b = w.home, ease = w.again++; w.state = 'run'; w.st = 0; w.x = b.x; w.y = b.y; w.z = b.z; w.yaw = b.yaw; w.v = 1.5; w.energy = min(100, K.RESCUE + K.EASE * ease); w.count.rescue++; w.joy = 0; w.passed = false; h.away = 0; w.noise = 0; w.summon = 6; w.pulses = []; w.quietT = 0; w.stun = w.safe = w.blind = 0; w.dread = 0;
    w.shades = m.shades.filter(q => q.z > b.z).slice(ease).map(q => shade(q.x, q.y, q.z, true)); w.wisps = m.wisps.map(q => ({ x: q.x, y: q.y, z: q.z, on: true, pull: 0 })); h.free = false; h.s = b.z + 13; h.py = h.yaw; h.v = 5; h.ox = 0; h.oy = 3 - K.W_UP; h.glow = 1; h.sing = 4; h.answer = 0; whaleAt(w); say(w, 'rescued', { stage: w.stage });
  }
}

/* 標題按下去的第一聲：不花電，照得最遠。牠回一聲，停一下，才轉身往下游 */
function begin(w) { say(w, 'enter', { stage: 0 }); w.state = 'run'; w.st = 0; w.gap = 0; ping(w, true, true); w.gap = K.GAP; const h = w.whale; h.stay = 2.2; h.sing = K.W_SING; w.noise = 0; }

/* 走一步。inp：turn 右正左負、lift 上正下負、sing 按著沒、quiet 按著沒 */
function tick(w, inp, dt) {
  w.time += dt; w.st += dt; w.gap -= dt; w.scrape -= dt; w.stun -= dt; w.safe -= dt; w.blind -= dt;
  if (w.state === 'run') {
    const q = !!inp.quiet; if (q !== w.quiet) { w.quiet = q; w.hold = -1; say(w, q ? 'quiet' : 'wake'); } w.quietT = q ? w.quietT + dt : max(0, min(w.quietT, K.NIGHT_IN) - dt * 4);
    if (inp.sing && !q) w.hold = w.hold < 0 ? (w.armed ? 0 : -1) : w.hold + dt; else { if (w.hold >= 0 && !q) ping(w, w.hold >= K.HOLD); w.hold = -1; } w.armed = !inp.sing || w.hold >= 0;      // 靜默時按著的那一下不算
    drive(w, inp, dt); wisps(w, dt); summon(w, dt); w.energy -= (q ? K.DRAIN_QUIET : K.DRAIN) * dt;
    w.joy = max(0, w.joy - dt / K.JOY); if (w.z > here(w).end) startDuet(w);
    else if (w.energy <= 0) { w.energy = 0; w.state = 'empty'; w.st = 0; w.quiet = false; w.quietT = 0; w.hold = -1; w.log.push({ k: 'empty', z: w.z }); say(w, 'empty'); }
  } else if (w.state === 'empty') rescue(w, dt);
  else if (w.state === 'duet') duet(w, inp, dt);
  else if (w.state === 'end') { w.duet.wt += dt; w.whale.glow = damp(w.whale.glow, .8, 2, dt); hang(w); }
  shades(w, dt); if (!w.duet) whale(w, dt); carry(w);
}
/* 一格畫面走幾步；最多補 0.1 秒，切回分頁才不會跳一大段 */
function advance(w, inp, dt) { w.acc += min(dt, .1); while (w.acc >= K.STEP) { w.acc -= K.STEP; tick(w, inp, K.STEP); } }
return { K, create, begin, tick, advance, ping, lit, fade, lamp, dim, night, hear, shade, whaleAt, startDuet, stage };
});
