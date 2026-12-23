// e2e 測試：Playwright 用 file:// 開 index.html，按真的鍵盤滑鼠。跑法：node tests/e2e.cjs [E3 E9 …]，全部約 70 秒
// 全部通過 exit 0、有失敗 exit 1、測試自己壞掉 exit 2。案例說明見 e2e測試.md
// 八頁同時跑；速度不在這裡量（那是 perf.cjs，要單獨跑）
'use strict';
const path = require('path'), HTML = 'file:///' + (process.env.GAME || path.join(__dirname, '../index.html')).replace(/\\/g, '/') + '?map=7&scale=.6', only = process.argv.slice(2).map(s => s.toUpperCase());      // 固定同一張圖、鎖住解析度，才能重現
/* Playwright 不另外裝，用這台電腦上已經有的（D010） */
function loadPlaywright() {
  const a = process.env.APPDATA || '', tried = []; for (const t of ['playwright', path.join(a, 'npm/node_modules/@playwright/mcp/node_modules/playwright'), path.join(a, 'npm/node_modules/@playwright/cli/node_modules/playwright'), path.join(a, 'npm/node_modules/playwright')]) { try { return require(t); } catch (e) { tried.push(t); } }
  console.error('找不到 Playwright，找過：\n  ' + tried.join('\n  ')); process.exit(2);
}
const results = [], problems = [];
async function test(id, name, fn) {
  if (only.length && !only.includes(id)) return; const t0 = Date.now(), sec = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';
  try { const note = await fn(); results.push(true); console.log(`✔ ${id} ${name}（${sec()}）${note ? '　' + note : ''}`); } catch (e) { if (!e.expected && e.name !== 'TimeoutError') { e.message = `${id}：${e.message}`; throw e; } results.push(false); console.log(`✘ ${id} ${name}（${sec()}）\n    ${e.message.split('\n')[0]}`); }
}
const ok = (c, m) => { if (!c) { const e = new Error(m); e.expected = true; throw e; } }, until = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms || 8000 });
async function open(b, tag) {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage(); p.on('pageerror', e => problems.push(`${tag} 錯誤：${e.message}`)); p.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && /THREE|WebGL|shader/i.test(m.text()))) problems.push(`${tag} 主控台：${m.text().slice(0, 300)}`); }); p.on('request', r => { if (!/^(file|data|blob):/.test(r.url())) problems.push(`${tag} 對外連線：${r.url()}`); });
  await p.goto(HTML); await until(p, () => window.ready, null, 60000); await p.evaluate(teach => { __game.keepOnBlur = true; if (!teach) __game.hush(); }, tag === '教學頁'); return p;      // 教學會讓暖光一脹一縮，量亮度的頁先關掉
}
/* 讓遊戲時間（不是牆上的時間）走 sec 秒 */
const play = async (p, sec) => { const t = await p.evaluate(() => __game.world.time); await until(p, t => __game.world.time >= t, t + sec, 20000); };
/* 停在某一刻讀畫面：b 是整張圖平均多亮 */
const still = (p, o, hide) => p.evaluate(([o, hide]) => { const g = __game; g.manual = true; g.jump(o); G.U.self.value = 1; for (const k in g.hidden) delete g.hidden[k]; if (hide) for (const n in G.parts) g.hidden[n] = !hide.includes(n); const q = g.read(); for (const k in g.hidden) delete g.hidden[k]; return q.r + q.g + q.b; }, [o, hide]);
const live = p => p.evaluate(() => { __game.manual = false; });

/* ---------- 第一頁：真的鍵盤滑鼠、真的時間 ---------- */
async function controls(p) {
  await test('E2', '標題按一下就是第一聲：鯨亮起來，開始下潛', async () => {
    ok(await p.evaluate(() => __game.mode === 'title' && document.getElementById('title').classList.contains('on')), '沒有停在標題'); await until(p, () => { const q = __game.read(.4, .3, .2, .3); return q.r > 12; });      // 開場淡入完
    const whale = () => p.evaluate(() => { const q = __game.read(0, .45, .45, .35); return q.g + q.b; }), before = await whale(), z0 = await p.evaluate(() => __game.world.z); await p.mouse.click(700, 300); await until(p, () => __game.mode === 'run' && __game.world.pulses.length === 1, null, 3000); await play(p, 1); const after = await whale(); ok(after > before + 25, `鯨那一帶從 ${before.toFixed(0)} 只變成 ${after.toFixed(0)}`);
    await play(p, 2); const r = await p.evaluate(() => ({ z: __game.world.z, hud: document.getElementById('hud').classList.contains('on'), s: __game.world.count.short + __game.world.count.long, sound: Sound.played.answer })); ok(r.z - z0 > 8, `3 秒只前進 ${(r.z - z0).toFixed(1)} 公尺`); ok(r.hud, '深度沒出現'); ok(r.s === 0, '開始那一聲不該算進成績'); ok(r.sound === 1, '鯨沒有回一聲'); return `亮度 ${before.toFixed(0)}→${after.toFixed(0)}`;
  });
  await test('E3', '上下左右沒有接反：WASD、方向鍵、滑鼠', async () => {
    const go = async (down, up) => { await p.evaluate(() => { __game.manual = true; __game.jump({ z: 34, h: 6, shade: null }); __game.draw(); const e = __game.camera.matrixWorld.elements, w = __game.world; window.__a = { x: w.x, y: w.y, z: w.z, r: [e[0], e[2]], s: __game.map.dropAt(w.z) }; }); await down(); await live(p); await play(p, 1); const r = await p.evaluate(() => { const w = __game.world, a = __a; __game.manual = true; return [(w.x - a.x) * a.r[0] + (w.z - a.z) * a.r[1], w.y - a.y]; }); await up(); return r; };
    const key = k => go(() => p.keyboard.down(k), () => p.keyboard.up(k)), ms = (x, y) => go(async () => { await p.mouse.move(640, 360); await p.mouse.move(x, y, { steps: 5 }); }, async () => { await p.mouse.move(640, 360); await p.keyboard.press('KeyA'); }); const n = await go(async () => { }, async () => { }), out = [];
    for (const [name, r, ax, sg] of [['A', await key('KeyA'), 0, -1], ['D', await key('KeyD'), 0, 1], ['←', await key('ArrowLeft'), 0, -1], ['→', await key('ArrowRight'), 0, 1], ['W', await key('KeyW'), 1, 1], ['S', await key('KeyS'), 1, -1], ['↑', await key('ArrowUp'), 1, 1], ['↓', await key('ArrowDown'), 1, -1], ['滑鼠左', await ms(300, 360), 0, -1], ['滑鼠右', await ms(980, 360), 0, 1], ['滑鼠上', await ms(640, 160), 1, 1], ['滑鼠下', await ms(640, 560), 1, -1]]) { const d = r[ax] - n[ax]; ok(d * sg > .4, `${name} 偏了 ${d.toFixed(1)} 公尺`); out.push(`${name}${d.toFixed(1)}`); } return out.join(' ');
  });
}
/* ---------- 第二頁：動作和視窗 ---------- */
async function actions(p) {
  await test('E4', '左鍵、空白鍵：點一下短聲、按住長聲', async () => {
    for (const [n, down, up] of [['左鍵', () => p.mouse.down(), () => p.mouse.up()], ['空白鍵', () => p.keyboard.down('Space'), () => p.keyboard.up('Space')]]) { await p.evaluate(() => { __game.jump({ z: 60, shade: null }); __game.manual = false; }); await down(); await play(p, .1); await up(); await until(p, () => __game.world.count.short === 1, null, 3000); await play(p, 1.4); await down(); await play(p, .7); const ring = await p.evaluate(() => document.getElementById('aim').classList.contains('full')); await up(); await until(p, () => __game.world.count.long === 1, null, 3000); ok(ring, `${n}：按住時看不出已經夠長了`); ok(await p.evaluate(() => __game.world.count.short) === 1, `${n}：多發了短聲`); }
  });
  await test('E6', '靜默：暖光消失、放開回來；過一下看得到身邊的輪廓', async () => {
    const warm = () => p.evaluate(() => { const q = __game.read(.42, .2, .16, .22); return q.r; }), menu = await p.evaluate(() => { let n = 0; addEventListener('contextmenu', e => { n += e.defaultPrevented ? 0 : 1; }); window.__menu = () => n; }), out = [];
    for (const [n, down, up] of [['右鍵', () => p.mouse.down({ button: 'right' }), () => p.mouse.up({ button: 'right' })], ['Shift', () => p.keyboard.down('Shift'), () => p.keyboard.up('Shift')]]) { await p.evaluate(() => { __game.jump({ z: 60, shade: null }); __game.world.wisps = []; __game.manual = false; }); await play(p, .8); const a = await warm(); await down(); await play(p, 1.2); const b = await warm(); ok(await p.evaluate(() => __game.world.quiet), `${n} 沒有進入靜默`); await up(); await play(p, 1.4); const c = await warm(); ok(b < a * .5 && c > a * .75, `${n}：暖光 ${a.toFixed(0)}→${b.toFixed(0)}→${c.toFixed(0)}`); out.push(`${n} ${a.toFixed(0)}→${b.toFixed(0)}→${c.toFixed(0)}`); }
    ok(await p.evaluate(() => __menu()) === 0, '右鍵跳出瀏覽器選單'); const early = await still(p, { z: 310, u: 5, quiet: .3, shade: null }, ['water', 'rock']), late = await still(p, { z: 310, u: 5, quiet: 4, shade: null }, ['water', 'rock']); ok(late > early * 1.15, `身邊的岩壁 ${early.toFixed(1)}→${late.toFixed(1)}，看不出輪廓`); return out.join('、') + `；輪廓 ${early.toFixed(1)}→${late.toFixed(1)}`;
  });
  await test('E11', '暫停和切走都停住，回來不會跳一大段', async () => {
    const at = () => p.evaluate(() => { const w = __game.world; return [w.x, w.z, w.energy, w.time].join(); }), ways = { Esc: [() => p.keyboard.press('Escape'), () => p.keyboard.press('Escape')], 失焦: [() => p.evaluate(() => dispatchEvent(new Event('blur'))), () => p.click('#resume')] };
    for (const n in ways) { await p.evaluate(() => { __game.keepOnBlur = false; __game.jump({ z: 60, shade: null, wave: .2 }); __game.manual = false; }); await play(p, .3); await ways[n][0](); await until(p, () => __game.mode === 'pause' && document.getElementById('pause').classList.contains('on'), null, 3000); const a = await at(); await p.waitForTimeout(500); ok(a === await at(), `${n}：暫停中還在動`); await p.evaluate(() => { let last = __game.world.time; window.__max = 0; window.__n = 0; __game.onFrame = () => { const t = __game.world.time; __max = Math.max(__max, t - last); __n++; last = t; }; }); await ways[n][1](); await until(p, () => __n > 10 && __game.mode === 'run'); const m = await p.evaluate(() => { __game.onFrame = null; __game.keepOnBlur = true; return __max; }); ok(m <= .11, `${n}：回來後一格走了 ${m.toFixed(2)} 秒`); }
  });
  await test('E13', '靜音真的沒聲音，打開真的回來；鯨在哪一側看得出來', async () => {
    await p.evaluate(() => { __game.jump({ z: 60, shade: null }); __game.manual = false; if (Sound.muted) Sound.setMuted(false); }); await p.keyboard.press('KeyH'); await p.keyboard.press('KeyH'); await until(p, () => Sound.state === 'running' && Sound.rms() > .003); const a = await p.evaluate(() => Sound.rms()); await p.keyboard.press('KeyM'); await until(p, () => Sound.rms() < .0002); ok(await p.evaluate(() => Sound.muted), '沒記成靜音'); await p.keyboard.press('KeyM'); await until(p, () => Sound.rms() > .003);
    for (const [side, id] of [[1, 'left'], [-1, 'rightG']]) { await p.evaluate(s => { __game.manual = true; __game.jump({ z: 60, shade: null }); __game.draw(); for (const e of ['left', 'rightG']) document.getElementById(e).classList.remove('go'); const w = __game.world; w.whale.free = true; w.whale.x = w.x + s * 30; w.whale.z = w.z + 12; w.events.push({ name: 'sing' }); }, side); await until(p, id => document.getElementById(id).classList.contains('go'), id, 3000); ok(await p.evaluate(id => !document.getElementById(id === 'left' ? 'rightG' : 'left').classList.contains('go'), id), '另一側也亮了'); } return `平常音量 ${a.toFixed(3)}`;
  });
  await test('E14', '玩到一半改視窗大小，畫面跟著填滿', async () => {
    for (const [w, h] of [[900, 700], [1500, 600], [1280, 720]]) { await p.setViewportSize({ width: w, height: h }); await until(p, ([w, h]) => __game.quality.W === w && __game.quality.H === h && Math.abs(__game.camera.aspect - w / h) < .01, [w, h], 3000); const r = await p.evaluate(() => { const b = document.getElementById('view').getBoundingClientRect(); return [b.width, b.height]; }); ok(r[0] === w && r[1] === h, `${w}x${h} 時畫布是 ${r}`); }
  });
}

/* ---------- 第三頁：停在某一刻讀畫面 ---------- */
async function pictures(p) {
  await test('E5', '每一樣東西都會被聲波點亮，再暗回去', async () => {
    const out = [], fail = [], C = { rock: [300, .7], dust: [300, .7], weed: [300, .7], jelly: [300, 1.0], fish: null, whale: [300, 1.3], wisp: null, snow: [300, .5], shell: [300, .15], bone: [556, .7], hang: [560, .7] }; const at = await p.evaluate(() => { const m = __game.map, mid = q => q.z > 230 && q.z < 400, q = m.wisps.find(mid); return { fish: m.schools.find(mid).z - 14, wisp: { z: q.z - 9, u: q.x - m.cx(q.z), h: q.y - m.fy(q.z) } }; }); C.fish = [at.fish, .7]; C.wisp = [at.wisp.z, .5, at.wisp];      // 對著一群魚、一團光絮拍
    for (const n in C) { const [z, t, more] = C[n], q = o => still(p, Object.assign({ z, shade: null, energy: 1 }, more, o), [n]), off = await q({}), on = await q({ wave: t }), gone = await q({ wave: 9 }); if (!(on > off + .25 && on > off * 1.3)) fail.push(`${n} 沒亮：${off.toFixed(2)}→${on.toFixed(2)}`); if (gone > off + (on - off) * .15) fail.push(`${n} 沒暗回去：${gone.toFixed(2)}`); out.push(`${n} ${off.toFixed(1)}→${on.toFixed(1)}`); } ok(!fail.length, fail.join('；')); return out.join('、');
  });
  await test('E5B', '近的先亮、遠的後亮；亮的範圍跟規則算的一致', async () => {
    const r = await p.evaluate(() => { const g = __game, v = new THREE.Vector3(); g.manual = true; const m = g.map, z0 = m.stages[1].body + 6;      // 站在深潭口：前面寬、沒有岩柱擋
      const probe = (t, D) => { g.jump({ z: z0, h: 6, wave: t, long: true, shade: null, energy: 1 }); for (const n in G.parts) g.hidden[n] = !['water', 'rock'].includes(n); g.draw(); const w = g.world, z = z0 + D; let u = 0; while (m.height(m.cx(z) + u, z) < m.fy(z) + 5 && u < 34) u += .25; const x = m.cx(z) + u, y = m.height(x, z), d = Math.hypot(x - w.x, y - w.y, z - w.z); v.set(x, y, z).project(g.camera); const q = g.read(v.x * .5 + .5 - .02, v.y * .5 + .5 - .02, .04, .04); for (const k in g.hidden) delete g.hidden[k]; return { d, lum: q.g + q.b, rule: Rules.lit(w, x, y, z), on: Math.abs(v.x) < .95 && Math.abs(v.y) < .9 }; };
      const near = 24, far = 44, a = probe(9, near), b = probe(9, far), t1 = (a.d + b.d) / 2 / Rules.K.WAVE, t2 = b.d / Rules.K.WAVE + .5; return { early: [probe(t1, near), probe(t1, far)], late: [probe(t2, near), probe(t2, far)], none: [a, b] }; });
    const L = q => q.lum.toFixed(0); ok(r.early[0].on && r.early[1].on, '要看的點不在畫面裡'); ok(r.early[0].rule > .5 && r.early[1].rule === 0 && r.late[1].rule > .5, '規則算的先後不對'); ok(r.early[0].lum > r.none[0].lum + 15, `近處沒有先亮：${L(r.none[0])}→${L(r.early[0])}`); ok(r.early[1].lum < r.none[1].lum + 6, `遠處太早亮：${L(r.none[1])}→${L(r.early[1])}`); ok(r.late[1].lum > r.none[1].lum + 15, `遠處後來沒亮：${L(r.none[1])}→${L(r.late[1])}`); return `近 ${L(r.early[0])}、遠 ${L(r.early[1])}→${L(r.late[1])}`;
  });
  await test('E7', '影在的地方不會亮，移開後同一塊會亮', async () => {
    const at = await p.evaluate(() => { const m = __game.map; let best = 230, top = -1; for (let z = 212; z < 400; z += 2) { const x = m.cx(z) - 3, y = m.fy(z) + 6; let free = 99; for (let d = -9; d < 20; d += 1.5) for (const u of [0, 3, 6]) free = Math.min(free, m.clear(x + u * Math.max(0, d) / 14, y + d * .07 - Math.max(0, d) * .17 + 1, z + d)); for (const q of m.jellies) if (q.z > z - 4 && q.z < z + 26 && Math.abs(q.u) < 9 && q.h < 17) free -= 3; if (free > top) { top = free; best = z; } } return best; });      // 找一個前面最空的地方；魚群要影靠近一陣子才會散，直接跳過來的先藏起來；船的暖光在影的前面，也先藏起來
    const spot = o => p.evaluate(o => { const g = __game; g.manual = true; g.jump(o); g.hidden.fish = g.hidden.halo = true; g.draw(); const m = g.map, z = o.z + 14, v = new THREE.Vector3(m.cx(z) + 3, m.fy(z) + 7, z).project(g.camera), q = g.read(v.x * .5 + .5 - .035, v.y * .5 + .5 - .05, .07, .10), r = g.read(v.x * .5 + .5 + .22, v.y * .5 + .5 - .05, .07, .10); delete g.hidden.fish; delete g.hidden.halo; return [q.r + q.g + q.b, r.r + r.g + r.b]; }, o), base = { z: at, h: 6, u: -3, wave: 1.6, energy: 45 };
    const on = await spot(Object.assign({ shade: { dz: 14, du: 3, dh: 7 } }, base)), off = await spot(Object.assign({ shade: null }, base)); ok(on[0] < 20, `影那一塊有 ${on[0].toFixed(0)}，影沒有把光擋住`); ok(off[0] > on[0] * 5, `影移開後只有 ${off[0].toFixed(0)}`); ok(on[1] > 40, `旁邊沒有亮：${on[1].toFixed(0)}`); return `影 ${on[0].toFixed(0)}、移開 ${off[0].toFixed(0)}、旁邊 ${on[1].toFixed(0)}`;
  });
  await test('E17', '影要去哪看得到：聽到聲音才有亮點，平常沒有', async () => {
    const see = state => p.evaluate(state => { const g = __game; g.manual = true; g.jump({ z: 262, h: 6, u: -3, shade: { dz: 14, du: 3, dh: 7, state } }); for (const n in G.parts) g.hidden[n] = !['water', 'trail'].includes(n); g.draw(2); const q = g.read(); for (const k in g.hidden) delete g.hidden[k]; return q.r + q.g + q.b; }, state), idle = await see('idle'), go = await see('go'), again = await see('idle'); ok(go > idle * 1.02 && go - idle > .15, `${idle.toFixed(2)}→${go.toFixed(2)}`); ok(again < idle + (go - idle) * .3, `牠不找了亮點還在：${again.toFixed(2)}`); return `${idle.toFixed(2)}→${go.toFixed(2)}`;
  });
  await test('E8', '畫面上的岩石就在碰撞算的位置', async () => {
    // 用畫面的深度反推每個點在哪，再問規則那裡是不是岩石表面
    const r = await p.evaluate(() => {
      const g = __game, T = THREE, cam = g.camera, m = g.map, R = g.renderer, W = 160, H = 90, rt = new T.WebGLRenderTarget(W, H, { type: T.FloatType, minFilter: T.NearestFilter, magFilter: T.NearestFilter, depthBuffer: true }), out = []; let low = 0, lowAll = 0; g.manual = true;
      const swap = G.parts.rock.map(o => { const a = o.material, b = a.clone(); b.uniforms = a.uniforms; b.fragmentShader = a.fragmentShader.replace(/void main\(\)\{[\s\S]*$/, 'void main(){ O=vec4(w,1.); }'); return [o, a, b]; });
      for (const z of [60, 110, 230, 300, 380, 560, 640, 800, 1000, 1090]) { g.jump({ z, shade: null }); g.draw(); for (const n in G.parts) for (const o of G.parts[n]) o.visible = n === 'rock'; for (const [o, , b] of swap) o.material = b; R.setRenderTarget(rt); R.setClearColor(0, 0); R.clear(); R.render(G.scene, cam); for (const [o, a] of swap) o.material = a; const d = new Float32Array(W * H * 4); R.readRenderTargetPixels(rt, 0, 0, W, H, d);
        for (let i = 0; i < W * H / 3; i++) { lowAll++; if (d[i * 4 + 3] > 0) low++; }
        for (let i = 0; i < W * H; i += 7) if (d[i * 4 + 3] > 0) { const x = d[i * 4], y = d[i * 4 + 1], Z = d[i * 4 + 2]; if (Z > z + 60 || Math.abs(x - m.cx(Z)) > 18) continue; const e = 1, k = 1 / Math.sqrt(1 + ((m.height(x + e, Z) - m.height(x - e, Z)) / 2) ** 2 + ((m.height(x, Z + e) - m.height(x, Z - e)) / 2) ** 2), ground = Math.abs(y - m.height(x, Z)) * k; out.push(Math.min(ground, Math.abs(m.clear(x, y, Z)))); } }
      rt.dispose(); out.sort((a, b) => a - b); return { low: low / lowAll, n: out.length, mid: out[out.length >> 1], p95: out[Math.floor(out.length * .95)], max: out[out.length - 1] };
    }); ok(r.low > .97, `畫面下面三分之一只有 ${(r.low * 100).toFixed(0)}% 看得到岩石，谷底沒畫出來`); ok(r.n > 3000, `只比到 ${r.n} 點`); ok(r.mid < .06 && r.p95 < .45, `中位差 ${r.mid.toFixed(2)}、95% 差 ${r.p95.toFixed(2)} 公尺`); return `${r.n} 點，中位差 ${r.mid.toFixed(2)}、95% 在 ${r.p95.toFixed(2)}、最多 ${r.max.toFixed(2)} 公尺`;
  });
  await test('E15', '每個時刻都沒有壞點、沒有一整片死白；電多電少的暖光真的不同', async () => {
    const r = await p.evaluate(() => { const g = __game, out = []; g.manual = true; g.raw = true; for (const [n, o] of [['微光', { z: 90 }], ['全黑', { z: 300 }], ['剛發出', { z: 300, wave: .1 }], ['掃到一半', { z: 300, wave: .8 }], ['長聲', { z: 350, wave: 2, long: true }], ['鯨回應', { z: 320, glow: 1 }], ['鯨骨', { z: 560, wave: .8 }], ['影經過', { z: 252, wave: 1.4, quiet: 3, shade: { dz: 4, du: 3, dh: 6 } }], ['影的地盤', { z: 830, wave: .8 }], ['熱泉', { z: 1050, wave: .8 }], ['結局', 6], ['快沒電', { z: 240, energy: 6 }]]) { if (o > 0) { g.sing({ stage: 4, wt: o }); for (let i = 0; i < 40; i++) g.draw(.1); } else g.jump(o); const q = g.read(), d = q.d; let white = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 250 && d[i + 1] > 250 && d[i + 2] > 250) white++; out.push([n, white / (d.length / 4), q.r + q.g + q.b]); } g.raw = false; const size = e => { g.jump({ z: 240, energy: e, shade: null }); const q = g.read(.35, .1, .3, .45); return q.r; }; return { out, full: size(100), half: size(50), low: size(8) }; });
    let most = 0; for (const [n, w, l] of r.out) { ok(w < .005, `${n}有 ${(w * 100).toFixed(1)}% 是死白`); most = Math.max(most, w); ok(l > .3, `${n}整張是 0`); } ok(r.full > r.half * 1.25 && r.half > r.low * 1.5, `暖光 滿 ${r.full.toFixed(1)}、一半 ${r.half.toFixed(1)}、快沒 ${r.low.toFixed(1)}`); return `最多 ${(most * 100).toFixed(2)}% 是白的；暖光 ${r.full.toFixed(1)}／${r.half.toFixed(1)}／${r.low.toFixed(1)}`;
  });
  await test('E19', '五段各有各的樣子：不出聲也認得出來在哪一段', async () => {
    const r = await p.evaluate(() => { const g = __game, out = {}; g.manual = true; for (const [n, z] of [['微光', 90], ['峽谷', 300], ['鯨落', g.map.bones.z0 + 34], ['影的地盤', 830], ['海溝底', 1050]]) { g.jump({ z, shade: null, energy: 1 }); G.U.self.value = 1; g.hidden.sub = g.hidden.cone = g.hidden.halo = g.hidden.whale = true; const q = g.read(); out[n] = [q.r, q.g, q.b]; for (const k in g.hidden) delete g.hidden[k]; } return out; }), sum = n => r[n][0] + r[n][1] + r[n][2];
    ok(r.微光[2] > r.峽谷[2] * 3 && r.微光[2] > r.微光[0] * 3, `微光不夠藍：${r.微光.map(v => v.toFixed(0))}`); ok(sum('鯨落') > sum('峽谷') * 1.4 && r.鯨落[1] > r.鯨落[0] * 2, `鯨骨沒有自己亮：${r.鯨落.map(v => v.toFixed(0))}，峽谷 ${r.峽谷.map(v => v.toFixed(0))}`); ok(['微光', '峽谷', '鯨落', '海溝底'].every(n => sum('影的地盤') <= sum(n)), `影的地盤不是最黑的：${sum('影的地盤').toFixed(0)}`); const pale = await p.evaluate(() => [300, 830].map(z => { const g = __game; g.jump({ z, shade: null, energy: 1, wave: 1 }); for (const n in G.parts) g.hidden[n] = !['water', 'rock'].includes(n); const q = g.read(); for (const k in g.hidden) delete g.hidden[k]; return q.b / q.r; })); ok(pale[1] < pale[0] * .75, `影的地盤的岩石沒有變慘白：藍比紅 ${pale.map(v => v.toFixed(1))}`); ok(r.海溝底[0] > r.影的地盤[0] * 2 && r.海溝底[0] < 40, `熱泉的紅光 ${r.海溝底[0].toFixed(0)}（太亮會搶走船的暖色）`); return Object.entries(r).map(([n, v]) => n + ' ' + v.map(x => x.toFixed(0)).join('/')).join('、');
  });
}

/* ---------- 第五頁：第一次玩的人 ---------- */
async function lessons(p) {
  await test('E16', '教學：真的滑鼠照著做，做到才換下一句；字有墊底、看得清楚', async () => {
    const has = (t, ms) => until(p, t => document.getElementById('hint').classList.contains('on') && document.getElementById('hint').textContent.includes(t), t, ms || 9000); await p.evaluate(() => __game.toTitle()); await p.mouse.click(640, 300);      // 不等淡入完就按，也要算數
     await has('最底'); ok(await p.evaluate(() => +document.getElementById('left2').textContent > 300), '沒有寫離底還有多遠');
    await has('轉方向'); await p.mouse.move(640, 360); await p.mouse.move(860, 360, { steps: 6 }); await until(p, () => document.getElementById('hint').classList.contains('done'), null, 6000); await p.mouse.move(640, 360); await has('左鍵'); await play(p, 2.5); await has('左鍵', 500);      // 不按就一直等
    const box = await p.evaluate(() => { const s = document.querySelector('#hint span'), c = getComputedStyle(s); return { size: parseFloat(c.fontSize), bg: c.backgroundImage }; }); ok(box.size >= 20 && /gradient/.test(box.bg), `字 ${box.size}px、墊底 ${box.bg.slice(0, 20)}`); await p.mouse.down(); await play(p, .08); await p.mouse.up(); await has('暖光'); return `字 ${box.size.toFixed(0)}px`;
  });
}
/* ---------- 第六頁：對唱 ---------- */
async function song(p) {
  await test('E18', '對唱：真的滑鼠唱，唱錯可以再來，唱對整座深潭亮起來', async () => {
    const at = (ph, ms) => until(p, ph => __game.world.duet && __game.world.duet.phase === ph, ph, ms || 20000), rate = r => p.evaluate(r => { __game.rate = r; }, r), hold = async s => { await p.mouse.down(); await play(p, s); await p.mouse.up(); await play(p, .35); }, lum = () => p.evaluate(() => { const q = __game.read(); return q.r + q.g + q.b; }), marks = c => p.evaluate(c => [...document.querySelectorAll(`#duet .${c} i.on`)].map(e => e.className[0]).join(''), c);
    await p.evaluate(() => { __game.jump({ z: __game.map.stages[1].end - 4, energy: 50, shade: null }); __game.manual = false; }); await p.mouse.move(640, 360); await rate(3); await at('come'); const dark = await lum(); await at('sing'); await until(p, () => document.querySelectorAll('#duet .his i.on').length === 2, null, 12000); ok(await marks('his') === 'sl', `牠唱的記號是 ${await marks('his')}`); await at('listen'); await rate(1);
    const e0 = await p.evaluate(() => __game.world.energy); await hold(.7); ok(await marks('mine') === 'l', '按住唱的沒有變成長的記號'); await hold(.07); await at('no', 4000); ok(await p.evaluate(e => __game.world.energy === e && __game.world.count.short + __game.world.count.long === 0, e0), '唱錯扣了電，或算進成績'); await rate(3); await at('sing'); await at('listen'); await rate(1); await hold(.07); await hold(.7); await at('yes', 4000); await rate(2); await until(p, () => __game.world.duet.wt > 4.5, null, 8000); await rate(1);
    const r = await p.evaluate(() => ({ e: __game.world.energy, snd: Sound.played.yes })), light = await lum(), glow = await p.evaluate(() => { const w = __game.world, P = w.pulses, g = w.whale.glow; w.pulses = []; w.whale.glow = 0; const q = __game.read(0, 0, 1, .3); w.pulses = P; w.whale.glow = g; return q.g + q.b; }); ok(glow > 60, `拿掉聲波之後潭底只有 ${glow.toFixed(0)}，深潭自己沒有亮`); ok(light > dark * 2.2, `深潭只從 ${dark.toFixed(0)} 亮到 ${light.toFixed(0)}`); ok(r.e > e0 + 14 && r.snd === 1, `電 ${e0.toFixed(0)}→${r.e.toFixed(0)}`); return `亮度 ${dark.toFixed(0)}→${light.toFixed(0)}、潭底自己亮 ${glow.toFixed(0)}、電 ${e0.toFixed(0)}→${r.e.toFixed(0)}`;
  });
}
/* ---------- 第七頁：沒有人領唱、結局三句 ---------- */
async function finale(p) {
  const at = (ph, ms) => until(p, ph => __game.world.duet && __game.world.duet.phase === ph, ph, ms || 20000), rate = r => p.evaluate(r => { __game.rate = r; }, r), hold = async s => { await p.mouse.down(); await play(p, s); await p.mouse.up(); await play(p, .35); };
  await test('E20', '影的地盤出口：沒有人在，自己唱一句，牠從黑暗裡回答', async () => {
    await p.mouse.move(640, 360); await p.evaluate(() => { __game.sing({ stage: 3, energy: 50 }); __game.manual = false; }); const see = () => p.evaluate(() => G.parts.whale[0].visible); await rate(3); await at('listen'); await rate(1); ok(!await see(), '牠還沒回答就看得到'); ok(!await p.evaluate(() => document.querySelector('#duet .his i.on')), '還沒唱錯就給了提示'); await hold(.07); await hold(.7); await at('yes', 9000); await rate(2); await until(p, () => __game.world.duet.wt > 5, null, 9000); ok(await see(), '唱對了牠沒有出現'); await until(p, () => __game.world.state === 'run' && __game.world.stage === 4, null, 12000); ok(await p.evaluate(() => document.getElementById('chapter').textContent.includes('海溝底')), '沒有寫出進到海溝底'); const z = await p.evaluate(() => __game.world.z); await play(p, 3); ok(await p.evaluate(() => __game.world.z) > z + 7, '唱完之後開不動');
  });
  await test('E21', '結局：三句都用真的滑鼠唱完，一句比一句多鯨亮起來，最後出現成績', async () => {
    await p.evaluate(() => { __game.sing({ stage: 4, energy: 50 }); }); const seen = []; for (const song of [[1], [0, 1], [1, 0, 0]]) { await rate(3); await at('listen'); await rate(1); for (const q of song) await hold(q ? .7 : .07); await until(p, () => /part|yes/.test(__game.world.duet.phase), null, 5000); await play(p, 2.4); seen.push(await p.evaluate(() => { __game.draw(); return G.parts.pod.filter(m => m.visible).length / 2; })); } ok(seen[0] >= 2 && seen[1] > seen[0] && seen[2] === 9, `亮起來的鯨 ${seen}`);
    await rate(3); await until(p, () => __game.world.state === 'end', null, 15000); await until(p, () => document.getElementById('end').classList.contains('on'), null, 6000); await rate(1); return `亮起來的鯨 ${seen.join('→')}`;
  });
}
/* ---------- 第四頁：整趟 ---------- */
async function journey(p) {
  await test('E10', '電用完：全黑、被鯨托起來、回到起點可以繼續玩', async () => {
    await p.evaluate(() => { __game.jump({ z: 120, energy: .2, shade: null }); __game.manual = false; __game.rate = 2; }); await until(p, () => __game.world.state === 'empty', null, 5000); await until(p, () => __game.world.whale.free && __game.world.whale.glow > .9, null, 6000); ok(await p.evaluate(() => Math.abs(__game.world.whale.y - __game.world.y) < 26), '鯨不在下面'); await until(p, () => __game.world.state === 'run' && __game.world.count.rescue === 1, null, 9000); const z = await p.evaluate(() => __game.world.z); ok(z < 40, `回到 z ${z.toFixed(0)}`); await play(p, 3); ok(await p.evaluate(() => __game.world.z) > z + 7, '回來之後開不動'); const lum = await p.evaluate(() => { const q = __game.read(.4, .2, .2, .3); return q.r; }); ok(lum > 8, `畫面沒有亮回來：${lum.toFixed(1)}`);
  });
}
async function whole(p) {
  await test('E9', '從標題走完五段、唱完每一句到結局，出現成績，可以再潛一次', async () => {
    await p.evaluate(() => { __game.rate = 1; __game.toTitle(); }); await p.waitForTimeout(400); await p.mouse.click(640, 300); await until(p, () => __game.mode === 'run', null, 4000); await p.evaluate(() => { __game.auto = true; __game.pilot = Pilot.make('會玩', 1); __game.rate = 16; window.__names = []; const c = document.getElementById('chapter'); __game.onFrame = () => { const t = c.textContent; if (t && __names[__names.length - 1] !== t) __names.push(t); }; }); await until(p, () => __game.world.state === 'end', null, 100000); const names = await p.evaluate(() => { __game.onFrame = null; return __names.join(); }); ok(names === '一微光,二峽谷,三鯨落,四影的地盤,五海溝底', `段名出現過 ${names}`); await until(p, () => document.getElementById('end').classList.contains('on'), null, 15000);
    const r = await p.evaluate(() => ({ t: [...document.querySelectorAll('#stats dt, #stats dd')].map(e => e.textContent).join(' '), c: __game.world.count })); ok(r.t.includes(`${r.c.short + r.c.long} 次`), `成績寫 ${r.t}`); await p.evaluate(() => { __game.auto = false; __game.rate = 1; }); await p.click('#again'); await until(p, () => __game.mode === 'title' && __game.world.state === 'wait', null, 15000); await p.waitForTimeout(500); await p.mouse.click(640, 300); await until(p, () => __game.mode === 'run', null, 6000); return r.t;
  });
}

(async () => {
  const b = await loadPlaywright().chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), t0 = Date.now();      // 真顯卡；headless 預設是軟體算圖
  try { await Promise.all([[controls, '方向頁', 'E2 E3'], [actions, '動作頁', 'E4 E6 E11 E13 E14'], [pictures, '畫面頁', 'E5 E5B E7 E8 E15 E17 E19'], [lessons, '教學頁', 'E16'], [song, '對唱頁', 'E18'], [finale, '結局頁', 'E20 E21'], [journey, '救援頁', 'E10'], [whole, '整趟頁', 'E9']].filter(q => !only.length || q[2].split(' ').some(id => only.includes(id))).map(async ([f, tag]) => f(await open(b, tag)))); await test('E1', '雙擊打得開，沒有錯誤、沒有對外連網', async () => { ok(!problems.length, problems.slice(0, 5).join('\n')); }); } finally { await b.close(); }
  const bad = results.filter(r => !r).length; console.log(`\ne2e：${results.length} 條，${bad ? bad + ' 條沒過' : '全部通過'}（${((Date.now() - t0) / 1000).toFixed(0)} 秒）`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('測試自己壞了：', e); process.exit(2); });
