/* ============================================================
   pilot.js — 自動駕駛：D012 的七種玩法，改用真的規則開。測試、效能、示範都用它
   它只知道「照到過、還記得」的路，跟玩家一樣；其他的憑感覺直直開。
   ============================================================ */
(function (root, make) {
  const node = typeof module !== 'undefined' && module.exports, api = node ? make(require('./core.js'), require('./rules.js')) : make(root.Core, root.Rules);
  if (node) module.exports = api; else root.Pilot = api;
})(typeof window !== 'undefined' ? window : globalThis, function (Core, Rules) {
'use strict';
const { clamp } = Core, { K, lamp, dim } = Rules, { abs, sign, min, max, atan2, hypot, sin } = Math;
const KINDS = ['會玩', '新手', '數拍子', '狂按', '不按', '靜默', '跟鯨'], MEMORY = { 會玩: 4, 新手: 2, 狂按: 4, 不按: 4, 靜默: 4, 跟鯨: 3, 數拍子: 4 };

function make(kind, seed) {
  const memory = MEMORY[kind]; let next = 0, inp = { turn: 0, lift: 0, sing: false, quiet: false }, tap = 0, known = -1, until = 0, bait = null, side = 1, aim = [0, 5], beat = 0, seen = null, head = null, hum = 0, sung = 0; const late = [];
  /* 從這裡往前看，彎道後面看不到 */
  const sight = (w, d) => { const m = w.map, x = w.x; let k = 2; for (; k < d; k += 2) { const X = m.cx(w.z + k); let ok = true; for (let j = 2; j < k; j += 3) if (abs(x + (X - x) * j / k - m.cx(w.z + j)) > m.hw(w.z + j)) { ok = false; break; } if (!ok) break; } return k; };
  const sing = (w, long) => { if (w.gap > 0 || tap > 0 || w.quiet) return; tap = long ? K.HOLD + .08 : .06; inp.sing = true; };
  return {
    kind,
    /* 每一步都叫；想事情每 0.1 秒一次 */
    drive(w, dt) {
      if (w.state === 'duet') { const d = w.duet; inp = { turn: 0, lift: 0, sing: false, quiet: false }; if (d.phase !== 'listen') { hum = sung = 0; return inp; } if (sung !== d.heard.length) { sung = d.heard.length; hum = 0; } hum += dt; inp.sing = sung < d.song.length && hum > .6 && hum < .6 + (d.song[sung] ? K.HOLD + .3 : .09); return inp; }      // 對唱：照牠唱的唱回去
      if (w.state !== 'run') { inp = { turn: 0, lift: 0, sing: false, quiet: false }; tap = 0; bait = null; return inp; }
      if (tap > 0 && (tap -= dt) <= 0) inp.sing = false;
      // 剛發出去的聲波，走到哪裡就看到哪裡
      const p = w.pulses[w.pulses.length - 1]; if (p && p !== seen) { seen = p; p.far = p.z + sight(w, p.range); } if (p && p.far) { const R = (w.time - p.t) * K.WAVE; if (R < p.range + 4) { known = max(known, min(p.far, p.z + R)); until = w.time + K.GLOW + memory; } }
      if ((next -= dt) > 0) return inp; next = .1; this.think(w); return inp;
    },
    /* 一片黑：只知道燈照得到（或靜默時身邊幾公尺）的岩石，加上鯨叫的時候聽出來的方向；看到到動手要 0.3 秒 */
    grope(w, want) {
      const m = w.map, see = w.quiet ? (w.quietT > K.NIGHT_IN ? K.NIGHT : 1.2) : max(lamp(w), dim(w)); if (head === null) head = w.yaw;
      if (w.whale.sing > K.W_SING - .6 || w.whale.glow > .6) head = clamp(atan2(w.whale.x - w.x, w.whale.z - w.z), -1, 1);
      const look = (a, b) => m.ray(w.x, w.y, w.z, sin(w.yaw + a) * Math.cos(w.pitch + b), sin(w.pitch + b), Math.cos(w.yaw + a) * Math.cos(w.pitch + b), see), c = look(0, 0), l = look(.42, 0), r = look(-.42, 0), u = look(0, .42), d = look(0, -.42);
      let turn = clamp((w.yaw - head) * 1.5, -.6, .6), lift = 0; if (want !== null) turn = clamp((w.x - m.cx(w.z) - want) * .3, -.7, .7);
      if (min(c, l, r) < see) { turn = l > r ? -1 : r > l ? 1 : side; if (min(c, l, r) < see) head = w.yaw - turn * .5; } if (min(u, d) < see) lift = u > d ? 1 : -1;
      late.push([turn, lift]); if (late.length > 3) late.shift(); inp.turn = late[0][0]; inp.lift = late[0][1];
    },
    think(w) {
      const m = w.map, z = w.z, off = w.x - m.cx(z), hw = m.hw(z), h = w.y - m.fy(z); let left = max(w.time < until ? known - z : 0, dim(w)), vis = max(lamp(w), w.quiet && w.quietT > K.NIGHT_IN ? K.NIGHT : 1.5, left), want = null, quiet = false;
      let foe = null; for (const s of w.shades) { const d = hypot(s.x - w.x, s.y - w.y, s.z - w.z); if (s.state !== 'leave' && s.state !== 'pass' && d < 48 && s.z > z - 11 && (!foe || d < foe.d)) foe = { s, d }; }
      const whaleCall = w.whale.sing > K.W_SING - .15;
      if (kind === '狂按') sing(w); if (kind === '數拍子' && w.time - beat >= 4) { beat = w.time; sing(w); } if (kind === '靜默') quiet = true; if (kind === '跟鯨' && whaleCall) sing(w);
      if (kind === '會玩') {        // 誘餌：在這裡出一聲，趁牠還沒來換到另一邊，關燈等牠過去
        if (!bait && foe && foe.d < 46 && foe.d > 16 && foe.s.z > z + 6) { bait = { s: foe.s, t: 0 }; }
        if (bait && (['leave', 'gone'].includes(bait.s.state) || bait.s.z < z - 9 || (bait.t && w.time > bait.t + 22))) bait = null;
        if (bait) { const d = hypot(bait.s.x - w.x, bait.s.y - w.y, bait.s.z - z); if (!bait.t) { if (d < 40) { side = abs(off) < 1 ? sign(bait.s.x - w.x) || 1 : sign(off); sing(w); bait.t = w.time + .1; } } else { want = -side * hw * .62; if (abs(off - want) < 1.6 || d < 14 || w.time > bait.t + 6) quiet = true; } }
        else if (foe && foe.d < 13) { quiet = true; want = (foe.s.x > w.x ? -1 : 1) * hw * .6; }
      } else if (kind === '新手' && foe && foe.d < 12 && foe.s.z > z - 5) { quiet = true; want = (foe.s.x > w.x ? -1 : 1) * hw * .5; }
      if (kind === '會玩' || kind === '新手') {
        const pro = kind === '會玩', edge = pro ? (w.noise > 1.9 ? 6 : 13) : 17;
        if (!quiet && !bait && left < edge && !(pro && foe && foe.d < 24)) sing(w, pro && w.energy > 70 && !foe && w.noise < .9);
      }
      // ---- 往哪開：在前面一片洞口裡挑一個最不擋路、又離現在最近的 ----
      if (left > 5 || (quiet && w.time < until + 4)) {
        head = null; vis = max(vis, 6);
        const la = min(quiet || want !== null ? 6 : 9, max(3, vis)), H = m.hw(z + la) - 2.2; let u0 = want === null ? 0 : want, h0 = 5.5;
        if (want === null && vis > 8 && kind !== '狂按') { let best = null; for (const q of w.wisps) if (q.on && q.z > z + 2.5 && q.z < z + min(vis, 16) && (!best || q.z < best.z)) best = q; if (best) { u0 = best.x - m.cx(best.z); h0 = best.y - m.fy(best.z); } }
        let top = 1e9; for (let i = -8; i <= 8; i++) for (let j = 0; j < 5; j++) {
          const u = i / 8 * H, v = 2.8 + j * 1.5; let c = abs(u - u0) * .5 + abs(v - h0) * .35 + (abs(u - off) + abs(v - h)) * .15;
          for (let d = 1.5; d < min(vis, 20) && c < top; d += 1.7) { const k = d < la ? d / la : 1, X = off + (u - off) * k + m.cx(z + d), Y = h + (v - h) * k + m.fy(z + d), q = 1.9 - m.clear(X, Y, z + d); if (q > 0) c += (4 + q * 5) * (1.3 - d / 24); }
          if (c < top) { top = c; aim = [u, v]; }
        }
        const x1 = m.cx(z + la) + aim[0], y1 = m.fy(z + la) + aim[1]; let yaw = atan2(x1 - w.x, la); if (kind === '新手') yaw += .12 * sin(w.time * 1.7 + seed);
        inp.turn = clamp((w.yaw - yaw) * 3.2, -1, 1); inp.lift = clamp((Math.atan2(y1 - w.y, la) - Math.atan(m.dropAt(z))) / K.PITCH * 1.5, -1, 1);
      } else this.grope(w, want);
      inp.quiet = quiet; if (quiet) { inp.sing = false; tap = 0; }
    },
  };
}
/* 從頭開到結局，或電用完；o.on 是被托回去也繼續。給 node 測試用 */
function run(kind, map, seed, o = {}) {
  const w = Rules.create(map, o), ai = make(kind, seed); const far = o.time || 900;
  while (w.time < far && w.state !== 'end' && (o.on || w.state !== 'empty')) { Rules.tick(w, ai.drive(w, K.STEP), K.STEP); w.events.length = 0; }
  return { ok: w.state === 'end', stage: w.stage, t: w.time, z: w.z, energy: w.energy, count: w.count, world: w };
}
return { KINDS, make, run };
});
