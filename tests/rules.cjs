// 規則測試（M1～M25）：純 node，不開瀏覽器。跑法：node tests/rules.cjs [M4 M11 …]，全部約 40 秒（整趟的部分用好幾個執行緒同時跑）
// 全部通過 exit 0、有失敗 exit 1、測試自己壞掉 exit 2。案例說明見 e2e測試.md
'use strict';
const { Worker, isMainThread, workerData, parentPort } = require('worker_threads'), path = require('path'), S = path.join(process.env.GAME_DIR || path.join(__dirname, '..'), 'src'), Canyon = require(S + '/canyon.js'), Rules = require(S + '/rules.js'), Pilot = require(S + '/pilot.js'), Guide = require(S + '/guide.js'), Score = require(S + '/score.js');
const K = Rules.K, only = process.argv.slice(2).map(s => s.toUpperCase()); let bad = 0, ran = 0; const queue = [], test = (id, name, fn) => queue.push([id, name, fn]);
async function runTest(id, name, fn) {
  if (only.length && !only.includes(id)) return; ran++; const t0 = Date.now(), sec = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
  try { const note = await fn(); console.log(`✔ ${id} ${name}（${sec()}）${note ? '　' + note : ''}`); } catch (e) { if (!e.expected) { console.error(`測試自己壞了 ${id}：`, e); process.exit(2); } bad++; console.log(`✘ ${id} ${name}（${sec()}）\n    ${e.message}`); }
}
const ok = (c, m) => { if (!c) { const e = new Error(m); e.expected = true; throw e; } }, near = (a, b, d) => Math.abs(a - b) <= d;

/* 自動駕駛走整趟很久，拆給幾個執行緒：每個拿幾張圖，每種玩法各走一次 */
if (!isMainThread) {
  const { i, n, maps, on, kinds } = workerData, out = []; for (let k = 1; k <= maps; k++) if (k % n === i) { const m = Canyon.make(k, { res: .5 }); for (const kind of kinds) { const r = Pilot.run(kind, m, k, { time: 4000, on }); out.push({ kind, ok: r.ok, stage: r.stage, t: r.t, energy: r.energy, rescue: r.count.rescue }); } } parentPort.postMessage(out); return;
}
const trips = (maps, on, kinds = Pilot.KINDS) => { const n = Math.max(2, Math.min(8, require('os').cpus().length - 2)); return Promise.all(Array.from({ length: n }, (_, i) => new Promise((res, rej) => new Worker(__filename, { workerData: { i, n, maps, on, kinds } }).on('message', res).on('error', rej)))).then(a => { const r = {}; for (const q of a.flat()) (r[q.kind] = r[q.kind] || []).push(q); return r; }); };

/* 一條又直又平、兩邊是牆的路；rocks 是圓柱 [x, z, 半徑] */
function lane(o = {}) {
  const hw = 8.5, rocks = o.rocks || [], height = x => Math.abs(x) < hw ? 0 : 40;
  const hit = (x, y, z, r) => { let nx = 0, ny = 0, nz = 0; if (y < r) ny = 1; if (x + r > hw) nx = -1; if (x - r < -hw) nx = 1; for (const [a, b, R] of rocks) { const d = Math.hypot(x - a, z - b); if (d < R + r) { nx += (x - a) / d; nz += (z - b) / d; } } const l = Math.hypot(nx, ny, nz); return l ? { nx: nx / l, ny: ny / l, nz: nz / l } : null; };
  const seg = [{ a: 0, b: 50, calm: true }, { a: 50, b: 4000 }], stages = o.stages || [{ a: 0, b: 4000, end: o.end || 3990, songs: [o.song || [0, 1]] }]; return { L: 4000, stages, CEIL: 10.5, seg, at: z => seg.find(q => z < q.b), see: o.see ? () => o.see : null, start: { z: 8, h: 6 }, cx: () => 0, fy: () => 0, hw: () => hw, bendAt: () => 0, dropAt: () => 0, height, hit, wisps: o.wisps || [], shades: o.shades || [] };
}
const make = (o = {}, s = {}) => { const w = Rules.create(lane(o), { energy: 100 }); return Object.assign(w, { z: 100, y: 6, v: K.SPEED }, s); };
/* 走 sec 秒；inp 可以是固定的，也可以每一步現算 */
const go = (w, sec, inp = {}) => { const n = Math.round(sec / K.STEP), log = []; for (let i = 0; i < n; i++) { Rules.tick(w, typeof inp === 'function' ? inp(w, i * K.STEP) : inp, K.STEP); log.push(...w.events); w.events.length = 0; } return log; };
const tapAt = (every, len) => (w, t) => ({ sing: t % every < len });
const has = (log, n) => log.filter(e => e.name === n).length;

test('M1', '長聲比短聲耗電、照得遠、傳得遠', () => {
  const run = len => { const w = make(); go(w, 6, (w, t) => ({ sing: t > .1 && t < .1 + len })); return w; }, none = run(0), short = run(.08), long = run(K.HOLD + .2);
  ok(none.count.short + none.count.long === 0 && short.count.short === 1 && short.count.long === 0 && long.count.long === 1 && long.count.short === 0, '點一下沒有變短聲，或按住沒有變長聲'); ok(none.energy > short.energy + 1 && short.energy > long.energy + 1, `剩電 不出聲 ${none.energy.toFixed(1)}、短 ${short.energy.toFixed(1)}、長 ${long.energy.toFixed(1)}`);
  const reach = lg => { const w = make(); w.gap = 0; Rules.ping(w, lg); w.time += 1.2; let d = 0; for (; d < 200 && (d === 0 || Rules.lit(w, w.x, w.y, w.z + d + 1) > .1 || d < 20); d++); return d; };
  const far = lg => { let d = 0; for (const D of [30, 44, 60, 90, 110]) { const w = make({ shades: [{ x: 0, y: 6, z: 100 + D }] }); w.v = 0; w.gap = 0; Object.assign(w.shades[0], { hz: 100 + D }); Rules.ping(w, lg); for (let i = 0; i < 4 / K.STEP; i++) { w.z = 100; Rules.tick(w, { quiet: true }, K.STEP); } if (w.shades[0].state !== 'idle') d = D; } return d; };
  const fs = far(false), fl = far(true); ok(fs === 44 && fl === 90, `短聲在 ${fs} 公尺、長聲在 ${fl} 公尺還聽得到`); const a = Rules.K.SHORT.range, b = Rules.K.LONG.range; const at = (lg, d) => { const w = make(); w.gap = 0; Rules.ping(w, lg); w.time += d / K.WAVE + .3; return Rules.lit(w, w.x, w.y, w.z + d); };
  ok(at(false, a * .6) > .8 && at(false, a + 3) === 0 && at(true, a + 3) > .8 && at(true, b + 3) === 0, '照到的範圍不對'); return `照 ${a}／${b} 公尺，傳 ${fs}／${fl} 公尺`;
});

test('M2', '電力：會掉、撿光絮會回、不會超過上限', () => {
  const wisps = Array.from({ length: 12 }, (_, i) => ({ x: 0, y: 6, z: 110 + i * 6 })), a = make(), b = make({ wisps }), c = make({ wisps }); for (const w of [b, c]) for (const q of w.wisps) q.awake = true; a.energy = b.energy = 40; go(a, 16); go(b, 16); go(c, 16);
  ok(near(a.energy, 40 - 16 * K.DRAIN, .1), `不撿：${a.energy.toFixed(1)}`); const blind = make({ wisps }); blind.energy = 40; go(blind, 16); ok(blind.count.wisp === 0, `沒被聲波照過也撿了 ${blind.count.wisp} 團`); const lit = make({ wisps, see: 12 }); lit.energy = 40; go(lit, 16); ok(lit.count.wisp >= 11, `本來就亮的地方只撿到 ${lit.count.wisp} 團`); ok(b.count.wisp >= 11 && b.energy > a.energy + 11 * K.WISP - .1, `撿了 ${b.count.wisp} 團，剩 ${b.energy.toFixed(1)}`); ok(c.energy <= 100 && c.energy > 99, `滿電撿完 ${c.energy}`);
  const far = make({ wisps: wisps.map(q => ({ x: 7, y: 6, z: q.z })) }); for (const q of far.wisps) q.awake = true; go(far, 16); ok(far.count.wisp === 0, '隔著 7 公尺也撿得到'); return `${b.count.wisp} 團回 ${(b.energy - a.energy).toFixed(1)}%`;
});

test('M3', '狂按有間隔，電不會變成負的', () => {
  const w = make(); go(w, 12, tapAt(.1, .05)); const n = w.count.short; ok(n <= Math.ceil(12 / K.GAP) + 1 && n >= 8, `12 秒發了 ${n} 聲`); const e = make(); e.energy = .5; let low = 1; go(e, 2, (w, t) => { low = Math.min(low, w.energy); return tapAt(.1, .05)(w, t); }); ok(low >= 0 && e.state === 'empty', `最低 ${low}，狀態 ${e.state}`); return `12 秒 ${n} 聲`;
});

/* 影在前面 30 公尺；在右邊出一聲，然後照 plan 做 */
const lure = (du, quiet) => { const w = make({ shades: [{ x: 0, y: 6, z: 130 }] }, { x: -4 }); w.shades[0].hz = 130; w.gap = 0; w.v = 0; Rules.ping(w, false); const from = { x: w.x, z: w.z }; let end = null, min = 99; const log = []; for (let i = 0; i < 26 / K.STEP; i++) { w.x = -4 + du * Math.min(1, i * K.STEP / 3); w.z = 100; w.y = 6; w.v = 0; const s = w.shades[0]; if (s) { min = Math.min(min, Math.hypot(s.x - w.x, s.z - w.z)); if (s.state === 'search') end = { x: s.x, z: s.z }; } Rules.tick(w, { quiet }, K.STEP); log.push(...w.events); w.events.length = 0; } return { w, log, from, end, min }; };
test('M4', '影去的是出聲的地方：留著會被碰到，換邊靜默就沒事', () => {
  const stay = lure(0, true), move = lure(9, true); ok(stay.w.count.touch === 1, `留在原地沒被碰到（最近 ${stay.min.toFixed(1)}）`); ok(move.w.count.touch === 0, `換邊還是被碰到（最近 ${move.min.toFixed(1)}）`);
  ok(move.end && Math.hypot(move.end.x - move.from.x, move.end.z - move.from.z) < 2.5, `牠去的不是出聲的地方：${JSON.stringify(move.end)}`); ok(has(move.log, 'giveup') === 1 && move.w.shades.length === 0, '撲空之後沒有離開'); return `換邊時最近 ${move.min.toFixed(1)} 公尺`;
});

test('M5', '引擎太近會被聽到，靜默不會', () => {
  const run = (quiet, d) => { const w = make({ shades: [{ x: 0, y: 6, z: 100 + d }] }); w.shades[0].hz = 100 + d; let heard = false; for (let i = 0; i < 3 / K.STEP; i++) { const s = w.shades[0]; if (!s) break; s.x = 0; s.z = 100 + d; s.y = 6; w.x = 0; w.y = 6; w.z = 100; w.v = 0; if (s.state !== 'idle') heard = true; Rules.tick(w, { quiet }, K.STEP); } return heard; };
  ok(run(false, 7), '7 公尺開著引擎沒被聽到'); ok(!run(true, 7), '7 公尺靜默還是被聽到'); ok(!run(false, 14), '14 公尺開著引擎就被聽到');
});

test('M6', '太吵會招來影，不快的不會，起點怎麼吵都不會', () => {
  const run = (every, z) => { const w = make({}, { z }); w.energy = 100; let n = 0; for (let i = 0; i < 40 / K.STEP; i++) { w.energy = 100; w.z = z; w.x = 0; w.y = 6; if (w.shades.length) { n += w.shades.length; w.shades = []; } Rules.tick(w, { sing: i * K.STEP % every < .06 }, K.STEP); w.events.length = 0; } return w.count.summon; };
  const fast = run(1.5, 200), beat = run(4, 200), calm = run(6, 200), start = run(1.5, 20); ok(fast >= 2, `每 1.5 秒一聲招來 ${fast} 隻`); ok(beat >= 1, `每 4 秒一聲招來 ${beat} 隻`); ok(calm === 0, `每 6 秒一聲招來 ${calm} 隻`); ok(start === 0, `起點招來 ${start} 隻`);
  const w = make({}, { z: 200 }); w.noise = 9; go(w, .1); const s = w.shades[0]; ok(s && s.z > w.z + 30 && s.rise < .2, '沒有從前面的黑暗裡浮上來'); return `40 秒：${fast}、${beat}、${calm} 隻`;
});

test('M7', '靜默時發不出聲，放開才可以；速度是慢慢降', () => {
  const w = make(); go(w, .5, { quiet: true }); ok(w.v > 3 && w.v < K.SPEED, `半秒後速度 ${w.v.toFixed(1)}`); go(w, 5, (w, t) => ({ quiet: true, sing: t % 1 < .1 })); ok(w.count.short + w.count.long === 0, '靜默時發出聲了'); ok(near(w.v, K.SPEED_QUIET, .3), `速度停在 ${w.v.toFixed(1)}`); ok(Rules.lamp(w) === 0 && Rules.night(w) === 1, '燈沒關，或眼睛沒習慣');
  go(w, .3, { sing: true }); go(w, .2); ok(w.count.short === 1, '放開之後按了沒有聲音'); const held = make(); go(held, .5, { quiet: true, sing: true }); go(held, .3, { sing: true }); go(held, .3); ok(held.count.short + held.count.long === 0, '靜默時就按著的那一下，放開靜默後不該算'); ok(Rules.lamp(w) > 0, '燈沒回來');
});

test('M8', '被影碰到只扣一次，牠就離開', () => {
  const w = make({ shades: [{ x: 0, y: 6, z: 101 }] }); w.shades[0].hz = 101; w.v = 0; let blind = false; for (let i = 0; i < 8 / K.STEP; i++) { w.z = 100; w.x = 0; w.y = 6; Rules.tick(w, { quiet: true }, K.STEP); if (w.blind > 0) { blind = blind || Rules.lamp(w) === 0; w.gap = 0; w.quiet = false; ok(!Rules.ping(w, false), '燈還滅著就發得出聲'); w.quiet = true; } } ok(w.count.touch === 1, `碰了 ${w.count.touch} 次`); ok(near(w.energy, 100 - K.TOUCH - 8 * K.DRAIN_QUIET, .3), `剩電 ${w.energy.toFixed(1)}`); ok(blind && w.blind <= 0, '燈沒有滅，或沒有回來'); ok(!w.shades.length, '碰完還留著');
});

test('M9', '撞岩壁、撞岩柱：彈開、掉電、不會穿過去、還能開', () => {
  const out = [], cases = { 正面岩柱: [{ rocks: [[0, 112, 2]] }, 0, 0], 擦邊岩柱: [{ rocks: [[2.7, 112, 2]] }, 0, 0], 正面岩壁: [{}, 1.25, 0], 擦邊岩壁: [{}, .35, 5] };
  for (const n in cases) { const [o, yaw, x] = cases[n], w = make(o, { yaw, x }); let deep = 0; for (let i = 0; i < 6 / K.STEP; i++) { Rules.tick(w, {}, K.STEP); deep = Math.max(deep, Math.abs(w.x) - (8.5 - K.R), ...(o.rocks || []).map(([a, b, R]) => R + K.R - Math.hypot(w.x - a, w.z - b))); } ok(w.count.hit >= 1 && w.count.hit <= 2, `${n}撞了 ${w.count.hit} 次`); ok(deep < .12, `${n}陷進去 ${deep.toFixed(2)} 公尺`); ok(w.z > 116, `${n}卡住了，只到 z ${w.z.toFixed(0)}`); out.push([n, 100 - 6 * K.DRAIN - w.energy]); }
  ok(out[0][1] > out[1][1] + .5, `正面 ${out[0][1].toFixed(1)}% 沒有比擦邊 ${out[1][1].toFixed(1)}% 痛`); return out.map(q => `${q[0]} ${q[1].toFixed(1)}%`).join('、');
});

const maps = {}, map = i => maps[i] || (maps[i] = Canyon.make(i, { res: .5 }));
const Z10 = [30, 62, 95, 214, 246, 278, 310, 342, 374, 406, 516, 540, 556, 572, 588, 604, 618, 640, 664, 776, 800, 824, 848, 872, 976, 1010, 1044, 1078, 1112];      // 五段的窄路，鯨骨裡多放幾個
test('M10', '五段的窄路裡，從貼牆、岩柱旁、肋骨邊、死角起步都出得來', () => {
  let n = 0; for (const id of [3, 7, 12]) { const m = map(id); for (const z of Z10) for (const u of [-1, 1]) for (const yaw of [-1.2, 0, 1.2]) { const w = Rules.create(m, { energy: 100 }); w.stage = m.at(z).stage; w.shades = []; w.passed = true; w.z = z; w.x = m.cx(z); w.y = m.fy(z) + 4; for (let i = 0; i < 200 && !m.hit(w.x + u * .1, w.y, w.z, K.R); i++) w.x += u * .1; w.yaw = yaw; w.v = 5; const ai = Pilot.make('不按', 1); for (let i = 0; i < 9 / K.STEP; i++) Rules.tick(w, ai.drive(w, K.STEP), K.STEP); n++; ok(w.z > z + 11, `圖 ${id} 從 z ${z}、${u < 0 ? '右' : '左'}牆、朝 ${yaw} 起步，9 秒只走到 z ${w.z.toFixed(1)}`); ok(!m.hit(w.x, w.y, w.z, K.R * .8), `圖 ${id} z ${z} 停在岩石裡`); } } return `${n} 種起步`;
});

test('M23', '保險：真的被夾住，幾秒內會自己滑出來', () => {
  const box = lane({}); const wall = (x, y, z, r) => { if (z > 104.5 && z < 109 && Math.abs(x) > .5) return { nx: 0, ny: 0, nz: -1 }; if (z > 100 && z < 109 && x > 4) return { nx: 0, ny: 0, nz: -1 }; return y < r ? { nx: 0, ny: 1, nz: 0 } : null; }; const w = Rules.create(Object.assign(box, { hit: wall }), { energy: 100 }); Object.assign(w, { x: 3, y: 6, z: 101, v: 5 }); let t = 0; for (; t < 20 && w.z < 112; t += K.STEP) { Rules.tick(w, {}, K.STEP); w.events.length = 0; } ok(w.z >= 112, `20 秒還在 z ${w.z.toFixed(1)}`); ok(t > 3, '沒有真的被夾住，這條測不到東西'); return `${t.toFixed(1)} 秒`;
});
test('M11', '整趟五段：偷懶的玩法沒辦法不被托起就走到底，會動腦的可以（D012、D023）', async () => {
  const all = await trips(40), r = {}; for (const k in all) r[k] = 100 * all[k].filter(q => q.ok).length / all[k].length;
  const s = Object.entries(r).map(q => q[0] + ' ' + q[1].toFixed(0) + '%').join('、'); ok(r.會玩 >= 90 && r.新手 >= 65, s); for (const k of ['數拍子', '狂按', '靜默']) ok(r[k] <= 5, s); ok(r.不按 <= 15 && r.跟鯨 < r.會玩 && r.跟鯨 > r.不按, s); const t = all.會玩.filter(q => q.ok); return s + `；會玩平均 ${(t.reduce((a, q) => a + q.t, 0) / t.length / 60).toFixed(1)} 分鐘`;
});
test('M20', '被托回去之後，每一種玩法最後都看得到結局，不會卡死在同一段（D015）', async () => {
  const all = await trips(8, true), out = []; for (const k in all) { const lost = all[k].filter(q => !q.ok); ok(!lost.length, `${k}有 ${lost.length} 張圖走不完，停在第 ${lost.map(q => q.stage + 1)} 段`); out.push(`${k} ${(all[k].reduce((a, q) => a + q.rescue, 0) / all[k].length).toFixed(1)}`); } return '平均被托起：' + out.join('、');
});

test('M13', '電用完：被托回上一次唱歌的地方，電夠用、附近沒有影；同一段越來越好過', () => {
  const m = map(7), w = Rules.create(m); w.z = 120; w.x = m.cx(120); w.y = m.fy(120) + 5; w.energy = .01; const log = go(w, 12); ok(has(log, 'empty') === 1 && has(log, 'carry') === 1 && has(log, 'rescued') === 1, '沒有走完被托起來的過程'); ok(w.state === 'run' && w.count.rescue === 1, `狀態 ${w.state}`); ok(w.z < 50 && w.energy > K.RESCUE - 3, `回到 z ${w.z.toFixed(0)}、電 ${w.energy.toFixed(0)}`); ok(w.shades.every(s => Math.hypot(s.x - w.x, s.z - w.z) > 60), '影就在旁邊'); ok(!w.whale.free, '鯨沒有回去帶路'); const z = w.z; go(w, 3); ok(w.z > z + 8, '回來之後開不動');
  const f = Rules.create(m, { from: 3 }), s2 = Rules.stage(m, 2), back = [], foes = []; ok(f.shades.length === 4, `開始有 ${f.shades.length} 隻影`); for (let i = 0; i < 4; i++) { f.z = 830; f.x = m.cx(830); f.y = m.fy(830) + 5; f.energy = .01; f.shades = []; go(f, 9.2); ok(f.state === 'run' && Math.abs(f.z - s2.z) < 12 && f.stage === 3, `第四段被托回 z ${f.z.toFixed(0)}，不是鯨落的深潭 ${s2.z.toFixed(0)}`); back.push(Math.round(f.energy)); foes.push(f.shades.length); } ok(back[0] < back[1] && back[1] < back[2] && foes.join() === '3,2,1,0', `電 ${back}、影 ${foes}`); return `同一段連續被托：電 ${back.join('、')}，影 ${foes.join('、')} 隻`;
});

test('M14', '鯨會等、會叫，永遠在聽得到的距離；只有影的地盤牠不在', () => {
  const m = map(5), far = {}; for (const [n, v] of [['停著', 0], ['慢', 2], ['正常', 5]]) { const w = Rules.create(m, { from: 1 }); w.passed = true; w.whale.s = 251; let max = 0, min = 99, sing = 0; for (let i = 0; i < 60 / K.STEP; i++) { w.energy = 100; w.shades = []; w.noise = 0; w.z = Math.min(m.stages[1].end - 5, 215 + v * i * K.STEP); w.stage = 1; w.x = m.cx(w.z); w.y = m.fy(w.z) + 5; Rules.tick(w, {}, K.STEP); w.state = 'run'; const h = w.whale, d = Math.hypot(h.x - w.x, h.y - w.y, h.z - w.z); if (i > 8 / K.STEP) { max = Math.max(max, d); min = Math.min(min, h.z - w.z); } sing += w.events.filter(e => e.name === 'sing').length; w.events.length = 0; ok(h.y - 3 > m.height(h.x, h.z), `鯨在 z ${h.z.toFixed(0)} 穿過岩壁`); } ok(max < 75, `${n}：最遠 ${max.toFixed(0)} 公尺`); ok(min > 8, `${n}：跑到後面去了`); ok(sing >= 3, `${n}：60 秒只叫 ${sing} 次`); far[n] = max; }
  const w = Rules.create(m, { from: 3 }); let sing = 0; for (let i = 0; i < 40 / K.STEP; i++) { w.energy = 100; w.shades = []; w.z = Math.min(m.stages[3].end - 5, 770 + 4 * i * K.STEP); w.x = m.cx(w.z); w.y = m.fy(w.z) + 5; Rules.tick(w, { sing: i % 400 < 10 }, K.STEP); if (i > 5 / K.STEP) sing += w.events.filter(e => e.name === 'sing' || e.name === 'answer').length; w.events.length = 0; } ok(w.whale.away === 1 && !sing, `影的地盤裡牠還在，叫了 ${sing} 次`); return Object.entries(far).map(q => q[0] + '最遠 ' + q[1].toFixed(0)).join('、');
});

test('M15', '30、60、144 fps 走到同一個地方', () => {
  const run = fps => { const w = make(); for (let i = 0; i < 12 * fps; i++) { const t = i / fps; Rules.advance(w, { turn: t >= 2 && t < 3 ? .3 : t >= 3 && t < 5 ? -.3 : 0, lift: t >= 4 && t < 5 ? -.5 : 0, sing: t >= 6 && t < 7 }, 1 / fps); w.events.length = 0; } return w; }, a = run(60); for (const f of [30, 144]) { const b = run(f); ok(near(a.x, b.x, .003) && near(a.y, b.y, .003) && near(a.z, b.z, K.SPEED * K.STEP * 1.1) && near(a.energy, b.energy, .02), `${f} fps 橫向差 ${(a.x - b.x).toFixed(3)}、往前差 ${(a.z - b.z).toFixed(3)} 公尺、電 ${(a.energy - b.energy).toFixed(3)}`); }      // 往前最多差一步，橫向和高低要一樣
});

/* 從頭到尾有沒有一條半徑 1.2 的路：把每一截切成格子，看能不能一路往前接 */
function passable(m) {
  const U = 25, V = 7, dz = 1.5; let open = null; for (let z = 10; z < m.end; z += dz) { const cur = new Uint8Array(U * V), w = m.hw(z); let any = false; for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const x = m.cx(z) + (i / (U - 1) * 2 - 1) * w, y = m.fy(z) + 2 + j * 1.2; if (m.hit(x, y, z, 1.2)) continue; if (open) { let from = false; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const p = i + a, q = j + b; if (p >= 0 && q >= 0 && p < U && q < V && open[p * V + q]) from = true; } if (!from) continue; } cur[i * V + j] = 1; any = true; } if (!any) return z; open = cur; } return 0;
}
test('M16', '同號碼一模一樣，不同號碼真的不同，每張從頭到尾都有路可以走', () => {
  const m0 = map(1);  const sig = m => m.rocks.map(q => q.a[0].toFixed(3)).join() + m.wisps.map(q => q.x.toFixed(3)).join() + m.cx(200).toFixed(4), a = Canyon.make(7, { res: .5 }); ok(sig(a) === sig(map(7)), '同一個號碼擺出兩種'); ok(m0.stages.length === 5 && m0.stages.map(q => q.name).join() === '微光,峽谷,鯨落,影的地盤,海溝底', '五段的順序不對'); const set = new Set(); for (let i = 1; i <= 30; i++) { const m = map(i); set.add(sig(m)); const z = passable(m); ok(!z, `圖 ${i} 在 z ${z} 被堵死`); ok(m.rocks.length > 45 && m.wisps.length > 50 && [0, 0, 1, 3, 0].every((n, k) => m.shades.filter(s => m.at(s.z).stage === k).length === n), `圖 ${i} 岩柱 ${m.rocks.length}、光絮 ${m.wisps.length}`); for (const q of m.wisps) ok(!m.hit(q.x, q.y, q.z, 1), `圖 ${i} 有光絮埋在岩石裡`); }
  ok(set.size === 30, `30 張只有 ${set.size} 種`); const xs = Array.from({ length: 30 }, (_, i) => map(i + 1).cx(200)); return `z 200 的中線散在 ${Math.min(...xs).toFixed(0)}～${Math.max(...xs).toFixed(0)} 公尺`;
});

/* 站在深潭口，照 tune 唱回去：每個數字是按住幾秒，負的是停幾秒 */
const duo = (tune, sec = 40, song = [false, true], stages) => { const w = make({ song, end: 120, stages }, { z: 119 }); w.energy = 50; const log = []; let k = 0, left = 0, idle = 0; for (let i = 0; i < sec / K.STEP; i++) { let sing = false; if (w.state === 'duet' && w.duet.phase === 'listen') { if (left <= 0 && idle <= 0 && k < tune.length) { if (tune[k] > 0) left = tune[k]; else idle = -tune[k]; k++; if (left > 0) idle = .3; } if (left > 0) { left -= K.STEP; sing = true; } else idle -= K.STEP; } Rules.tick(w, { sing }, K.STEP); log.push(...w.events); w.events.length = 0; if (w.duet && w.duet.phase === 'yes') break; } return { w, log, won: !!(w.duet && w.duet.won), tries: w.duet ? w.duet.tries : -1 }; };
test('M12', '對唱：對的才過，錯了可以重來、不扣電；只比長短，不比快慢', () => {
  const S = .08, L = .6; const right = duo([S, L]), slow = duo([.3, -2.5, 1.6]), swapped = duo([L, S], 14), same = duo([S, S], 14), half = duo([S], 14), silent = duo([], 26), retry = duo([L, S, S, L]);
  ok(right.won && slow.won, `唱對了沒過：一般 ${right.won}、很慢 ${slow.won}`); ok(!swapped.won && !same.won && !half.won && !silent.won, `唱錯的過了：反過來 ${swapped.won}、都短 ${same.won}、一半 ${half.won}、沒唱 ${silent.won}`); ok(retry.won && retry.tries === 1, '唱錯一次之後再唱對，沒有過');
  ok(near(swapped.w.energy, 50, .15) && swapped.tries >= 1 && right.w.count.short + right.w.count.long === 0 && right.w.noise === 0, '唱歌花了電、算進成績、或算成吵'); ok(has(half.log, 'no') >= 1, '唱一半停住，牠沒有再唱一次'); const again = silent.log.filter(e => e.name === 'note' && e.whale).length; ok(again >= 4 && silent.tries === 0, `一直不唱，牠只唱了 ${again} 個音`);
  const many = duo([S, S, S, S, S, S], 9); ok(many.w.duet.heard.length <= 2, '唱太多聲沒有在兩個音就判斷'); const go2 = duo([L, S, S, S], 30, [true, false, false]); ok(go2.won || duo([L, S, S], 30, [true, false, false]).won, '三個音的歌唱不過');
  const w = right.w; go(w, K.D_END + 1); ok(w.state === 'end' && w.energy > 50 + K.CHORUS - 1, `唱完狀態 ${w.state}、電 ${w.energy.toFixed(0)}`); return `唱對回 ${(w.energy - 50).toFixed(0)}% 電`;
});
test('M19', '每一段的深潭：船自己停到中間，影離開，鯨先轉過身等著，唱完牠帶頭離開', () => {
  let most = 0; const m = map(7); for (const g of m.stages) { const w = Rules.create(m, { energy: 80 }); w.stage = g.i; w.passed = true; if (g.solo) w.whale.away = 1; w.z = g.end - 40; w.x = m.cx(w.z); w.y = m.fy(w.z) + 5; w.v = 5; w.whale.s = w.z + 36; w.shades = g.i ? [] : m.shades.map(q => Rules.shade(q.x, q.y, q.z, true)); const rest = w.shades.length; const ai = Pilot.make('會玩', 1); let jump = 0, turn = 0, px = null, late = false, won = 0, off = 99, close = 99; const s = Rules.stage(m, g.i); for (let i = 0; i < 110 / K.STEP && !(won && (g.i === 4 ? w.state === 'end' : w.z > g.b + 6)); i++) { if (!late && w.z > g.end - .5) { late = true; const s = Rules.shade(w.x + 5, w.y, w.z + 12, true); s.hz = w.z + 12; w.shades.push(s); }      // 進潭前一刻冒出一隻
    Rules.tick(w, ai.drive(w, K.STEP), K.STEP); w.events.length = 0; w.energy = 80; if (w.duet && w.duet.won) { won = 1; if (w.duet.wt < 1) off = Math.hypot(w.x - s.x, w.y - s.y, w.z - s.z); } const h = w.whale; close = Math.min(close, h.away > .5 ? 99 : Math.hypot(h.x - w.x, h.y - w.y, h.z - w.z)); if (h.away > .9) px = null; else { if (px) { jump = Math.max(jump, Math.hypot(h.x - px[0], h.y - px[1], h.z - px[2]) / K.STEP); turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(h.yaw - px[3]), Math.cos(h.yaw - px[3]))) / K.STEP); } px = [h.x, h.y, h.z, h.yaw]; } ok(!m.hit(w.x, w.y, w.z, K.R * .8), '船停進岩石裡'); }
  ok(won, `${g.name}：自動駕駛沒有唱過`); ok(off < 1, `${g.name}：船離中間 ${off.toFixed(1)} 公尺`); ok(late && !w.shades.some(s => s.z < g.b) && !w.count.touch, `${g.name}：影還在，或在唱歌時碰到船`); ok(w.shades.length === rest, `${g.name}：唱一次歌，後面幾段的影從 ${rest} 隻變成 ${w.shades.length} 隻`); ok(jump < 16 && turn < 1.6, `${g.name}：鯨會瞬間移動，最快每秒 ${jump.toFixed(0)} 公尺、轉 ${turn.toFixed(1)} 弧度`); ok(close > 6, `${g.name}：鯨離船只有 ${close.toFixed(1)} 公尺，會穿過去`); ok(g.i === 4 ? w.state === 'end' && w.kin === 9 : w.state === 'run' && w.stage === g.i + 1 && w.whale.z > w.z, `${g.name}：唱完之後狀態 ${w.state}、第 ${w.stage + 1} 段、鯨在前面 ${(w.whale.z - w.z).toFixed(0)} 公尺`); most = Math.max(most, jump); } return `鯨最快每秒 ${most.toFixed(0)} 公尺`;
});
test('M21', '影的地盤出口沒有人：自己唱一句學過的才有回答；結局三句都要唱完', () => {
  const S = .08, L = .6, st = [{ a: 0, b: 60, end: 50, songs: [[1]] }, { a: 60, b: 100, end: 90, songs: [[1, 0, 0]] }, { a: 100, b: 4000, end: 120, solo: true, songs: [[0, 1]] }];
  const solo = (tune, sec = 30) => { const w = make({ stages: st }, { z: 119, stage: 2 }); w.energy = 50; let k = 0, left = 0, idle = 0; const log = []; for (let i = 0; i < sec / K.STEP && !(w.duet && w.duet.won); i++) { let sing = false; if (w.duet && w.duet.phase === 'listen') { if (left <= 0 && idle <= 0 && k < tune.length) { if (tune[k] > 0) { left = tune[k]; idle = .3; } else idle = -tune[k]; k++; } if (left > 0) { left -= K.STEP; sing = true; } else idle -= K.STEP; } Rules.tick(w, { sing }, K.STEP); log.push(...w.events); w.events.length = 0; } return { won: !!(w.duet && w.duet.won), log, w }; };
  ok(solo([L]).won, '唱「長」沒有回答'); ok(solo([L, S, S]).won, '唱「長短短」沒有回答'); ok(!solo([S, L], 14).won, '沒學過的也有回答'); ok(!solo([], 30).won && has(solo([], 30).log, 'no') === 0, '一直不唱也有回答，或說唱錯'); ok(solo([S, S, -2, L], 30).won, '唱錯之後再唱對，沒有回答'); ok(solo([L, S, S]).log.every(e => e.name !== 'note' || !e.whale), '沒有人在，卻有人領唱');
  const m = map(3), w = Rules.create(m, { from: 4 }); w.z = m.stages[4].end - 2; w.x = m.cx(w.z); w.y = m.fy(w.z) + 5; w.energy = 60; const ai = Pilot.make('會玩', 1), kin = [], sung = []; for (let i = 0; i < 90 / K.STEP && w.state !== 'end'; i++) { Rules.tick(w, ai.drive(w, K.STEP), K.STEP); for (const e of w.events) if (e.name === 'note' && !e.whale) sung.push(e.long ? '長' : '短'); w.events.length = 0; if (kin[kin.length - 1] !== w.kin) kin.push(w.kin); }
  ok(w.state === 'end' && sung.join('') === '長短長長短短', `結局唱了 ${sung.join('')}，狀態 ${w.state}`); ok(kin.join() === '0,3,6,9', `回應的鯨 ${kin}`); return `三句唱完，回應的鯨 ${kin.join('→')}`;
});
test('M22', '影第一次露臉只是經過：聽不到、碰不到；安靜的段落怎麼吵都不會招影', () => {
  const m = map(7), w = Rules.create(m, { from: 1 }); w.z = m.pass.z - 52; w.x = m.cx(w.z); w.y = m.fy(w.z) + 5; w.v = 5; let seen = 0, near0 = 99; const log = []; for (let i = 0; i < 16 / K.STEP; i++) { w.energy = 100; w.noise = 0; w.x = m.cx(w.z); w.y = m.fy(w.z) + 5.5; w.gap = Math.min(w.gap, .1); Rules.tick(w, { sing: i % 200 < 10 }, K.STEP); log.push(...w.events); w.events.length = 0; for (const s of w.shades) if (s.z < 500) { seen = Math.max(seen, s.rise); near0 = Math.min(near0, Math.hypot(s.x - w.x, s.y - w.y, s.z - w.z)); } } ok(seen > .9, '影沒有出現'); ok(!has(log, 'heard') && !w.count.touch, '牠聽到了，或碰到船'); ok(!w.shades.some(s => s.z < 500), '牠沒有離開');
  for (const z of [100, 1060]) { const q = Rules.create(m, { from: z > 900 ? 4 : 0 }); q.shades = []; for (let i = 0; i < 30 / K.STEP; i++) { q.z = z; q.x = m.cx(z); q.y = m.fy(z) + 5; q.energy = 100; q.noise = 9; Rules.tick(q, {}, K.STEP); q.events.length = 0; } ok(q.count.summon === 0, `${m.at(z).name}招來 ${q.count.summon} 隻影`); } return `最近 ${near0.toFixed(0)} 公尺`;
});

/* 照 inp 走，把教學說過的話依序記下來 */
const listen = (w, sec, inp, g = Guide.create()) => { const said = []; for (let i = 0; i < sec / K.STEP; i++) { const t = i * K.STEP; Rules.tick(w, typeof inp === 'function' ? inp(w, t, g) : inp, K.STEP); for (const e of w.events) Guide.tell(g, e.name, e); w.events.length = 0; const h = Guide.update(g, w, K.STEP); if (h && (!said.length || said[said.length - 1].key !== h.key)) said.push({ key: h.key, text: h.text, t }); } return { said, keys: said.map(q => q.key), g }; };
test('M17', '教學：一次教一件，做到了才換；不做就一直等', () => {
  const start = () => { const w = make({ wisps: Array.from({ length: 16 }, (_, i) => ({ x: 0, y: 6, z: 70 + i * 8 })) }, { z: 10 }); return w; }, idle = listen(start(), 28, {}); ok(idle.keys.join() === 'goal,steer,short', `什麼都不做，說了 ${idle.keys}`); ok(idle.g.show && idle.g.show.key === 'short', '還沒出聲，那句話就不見了');
  // 照著做的人：看到哪句就做哪件
  const good = listen(start(), 75, (w, t, g) => { const k = g.show && !g.show.done && g.t > .6 ? g.show.key : ''; w.energy = 100; return { turn: k === 'steer' ? .6 * Math.sign(Math.sin(t * 14)) : 0, sing: k === 'short' ? g.t % 1.5 < .7 && g.t % 1.5 > .62 : k === 'long' ? g.t < 1.5 : false, quiet: k === 'quiet' }; }); const want = ['goal', 'steer', 'short', 'cost', 'wisp', 'long', 'quiet']; ok(want.every((k, i) => good.keys.filter(q => want.includes(q))[i] === k), `順序是 ${good.keys}`); const gone = good.g.i; ok(gone >= 7, `做完還停在第 ${gone} 課`);
  const kb = Guide.create(); kb.kb = true; const k = listen(start(), 20, {}, kb).said.map(q => q.text).join(); ok(k.includes('空白鍵') && k.includes('W A S D') && !k.includes('左鍵'), '用鍵盤的人聽到滑鼠的說明'); const tc = Guide.create(); tc.touch = true; const f = listen(start(), 20, {}, tc).said.map(q => q.text).join(); ok(f.includes('左半邊') && f.includes('右半邊') && !/左鍵|滑鼠|空白鍵|W A S D/.test(f), `用手指的人聽到別的說明：${f}`); return `照著做 ${good.said[good.said.length - 1].t.toFixed(0)} 秒教完`;
});
test('M18', '發生事情會說為什麼：撞到、影聽到、撲空、碰到、太吵、沒電、被托回', () => {
  const hit = listen(make({ rocks: [[0, 112, 2]] }), 4, {}); ok(hit.keys.includes('hit'), `撞到只說了 ${hit.keys}`); const s = lure(9, true).log.map(e => e.name); ok(s.includes('heard') && s.includes('giveup'), '影聽到或撲空沒有通知');
  const g = Guide.create(), w = make(); for (const n of ['heard', 'giveup', 'touch', 'summon']) { const f = Guide.create(); Guide.tell(f, n, {}); const h = Guide.update(f, w, .01); ok(h && h.key === n, `${n} 沒有說`); } Guide.tell(g, 'heard', { engine: true }); ok(Guide.update(g, w, .01).text.includes('引擎'), '被聽到引擎時，沒說是引擎');
  const loud = listen(make({}, { z: 200 }), 14, tapAt(1.5, .06)); ok(loud.keys.includes('loud') && loud.keys.includes('summon') && loud.keys.indexOf('loud') < loud.keys.indexOf('summon'), `狂按時說了 ${loud.keys}，招來影之前要先警告`); const e = make({}, { z: 200 }); e.energy = .5; const out = listen(e, 13, {}); ok(['empty', 'carry', 'rescued'].every(q => out.keys.includes(q)), `沒電時說了 ${out.keys}`);
  const again = Guide.create(); let n = 0; for (let i = 0; i < 20; i++) { Guide.tell(again, 'hit'); for (let j = 0; j < 500; j++) { const h = Guide.update(again, w, .01); if (j === 0 && h && h.key === 'hit') n++; } } ok(n === Guide.SAY.hit.times, `撞 20 次說了 ${n} 次`);
});

test('M24', '聲波走到誰那裡誰才醒，同一隻只算一次；在哪裡出過聲都記得', () => {
  const m = map(7), at = z => { const w = Rules.create(m); w.shades = []; Object.assign(w, { x: m.cx(z), y: m.fy(z) + 6, z, v: 0, stage: 1 }); return w; }, w = at(300), all = m.lives.filter(q => Math.hypot(q.x - w.x, q.y - w.y, q.z - w.z) < K.SHORT.range * .9), size = () => w.woke.jelly.size + w.woke.weed.size + w.woke.fish.size;
  ok(all.length > 12, `附近只有 ${all.length} 隻，測不出來`); ok(['jelly', 'weed', 'fish', 'bone'].every(k => m.lives.some(q => q.k === k)), '有一種生物沒有列進去'); const hold = () => { const o = { x: w.x, y: w.y, z: w.z }; return () => Object.assign(w, o); }, back = hold(), seen = []; w.gap = 0; Rules.ping(w, false); const t0 = w.time; let half = -1; for (let i = 0; i < 2 / K.STEP; i++) { Rules.tick(w, { quiet: true }, K.STEP); back(); for (const e of w.events) if (e.name === 'wake') seen.push([e.d, w.time - t0]); w.events.length = 0; if (half < 0 && w.time - t0 > .6) half = size(); }
  ok(seen.length === all.length, `該醒 ${all.length} 隻，醒了 ${seen.length} 隻`); ok(seen.every(([d, t]) => near(t, d / K.WAVE, .03)), '有的在波走到之前就醒了，或晚了'); ok(half > 0 && half < size(), `走到一半時醒了 ${half} 隻，最後 ${size()} 隻`); const n = size(); w.gap = 0; w.quiet = false; Rules.ping(w, false); for (let i = 0; i < 2 / K.STEP; i++) { Rules.tick(w, { quiet: true }, K.STEP); back(); w.events.length = 0; } ok(size() === n, `同一批叫兩次，從 ${n} 變成 ${size()}`);
  const q = at(300); q.gap = 0; Rules.ping(q, true); q.z = 320; q.gap = 0; Rules.ping(q, false); q.gap = 0; Rules.ping(q, true, true); ok(q.log.map(e => e.k + e.z).join() === 'long300,short320', `記成 ${q.log.map(e => e.k + e.z)}，開始那一聲不該算`); q.energy = .001; Rules.tick(q, {}, K.STEP); ok(q.log[2] && q.log[2].k === 'empty', '電用完沒有記下來'); return `${all.length} 隻，走到一半醒了 ${half}`;
});
test('M25', '成績：越少聲越好，被托起先比；一趟的圖上每一聲都有', () => {
  const m = map(7), run = (n, rescue = 0) => { const w = Rules.create(m); for (let i = 0; i < n; i++) w.log.push({ k: i % 4 ? 'short' : 'long', z: 40 + i * 1100 / n }); w.count.short = w.log.filter(q => q.k === 'short').length; w.count.long = n - w.count.short; w.count.rescue = rescue; w.time = 397; w.kin = 9; return w; }, best = { sing: 30, rescue: 0, time: 300 };
  const s = Score.make(run(28), best), t = Score.make(run(31), best), u = Score.make(run(12, 1), best), v = Score.make(run(50), { sing: 20, rescue: 2 }); ok(s.better && s.note.includes('2 聲') && s.keep.sing === 28, `少兩聲：${s.note}`); ok(!t.better && t.note.includes('30 次'), `多一聲：${t.note}`); ok(!u.better, '被托起的反而比較好'); ok(v.better, '被托起比較少，卻沒有算進步'); ok(Score.make(run(9), null).better, '第一次沒有記成最好');
  const words = [12, 40, 60, 200].map(n => Score.make(run(n), null).word); ok(new Set(words).size === 4, `評語 ${words}`); ok(s.rows.some(q => q[1] === '6:37') && s.woke.find(q => q.k === 'whale').n === 10, '時間或鯨的數目不對');
  const w = run(28); w.log.push({ k: 'touch', z: 640 }, { k: 'empty', z: 860 }); const g = Score.chart(w), num = c => (g.match(new RegExp(`<(circle|rect|path) class="${c}"`, 'g')) || []).length, xs = [...g.matchAll(/class="s" cx="([\d.]+)" cy="([\d.]+)"/g)].map(q => [+q[1], +q[2]]); ok(num('s') === 21 && num('l') === 7 && num('t') === 1 && num('e') === 1 && num('p') === 5, `圖上短 ${num('s')}、長 ${num('l')}、影 ${num('t')}、托起 ${num('e')}、唱歌 ${num('p')}`); ok(xs.every((q, i) => !i || q[0] > xs[i - 1][0]) && xs[20][1] > xs[0][1] + 30, '沒有由左往右、越走越深'); ok(!/NaN|undefined/.test(g + Score.life(s)), '圖裡有壞掉的數字'); return s.note;
});

(async () => { for (const q of queue) await runTest(...q); console.log(bad ? `\n規則：${ran} 條，${bad} 條沒過` : `\n規則：${ran} 條全部通過`); process.exit(bad ? 1 : 0); })();
