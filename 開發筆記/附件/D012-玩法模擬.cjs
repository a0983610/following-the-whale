// 《尋鯨》玩法的紙上模擬：不管畫面，只看規則會不會被偷懶的玩法打穿。跑法：node D012-玩法模擬.cjs [幾張圖，預設 60，約半分鐘]
// 簡化：峽谷當成從上往下看的一條彎路，只有前後左右，沒有上下。真的遊戲多一個方向，會比這裡難一點
'use strict';
const K = {
  速度: 5, 靜默速度: 2, 滑行: 1.6, 轉向: 1.5,                        // 公尺/秒、關引擎後幾秒慢下來、弧度/秒
  平常耗電: .32, 靜默耗電: .3,                                      // 每秒掉幾 %
  短波: { 遠: 42, 電: 1.4, 吵: 45 }, 長波: { 遠: 80, 電: 3.2, 吵: 100 }, 間隔: 1.2, 餘光: 3.5,
  燈: 4.5, 夜眼: 6, 引擎吵: 9,                                                  // 船頭燈照多遠（滿電時）、不出聲時多近會被聽到
  光絮: 1.5, 撞牆: 6, 撞後暈: .7, 影碰到: 20, 和鳴: 22,               // 撿一團、撞一次、被影碰到、跟鯨唱完一句，各加減幾 %
  影遲疑: 3, 影速度: 3.5, 影半徑: 3, 影放棄: 4, 影退開: 14, 吵退: 12, 招影: 3, 招影間隔: 18, 鯨叫: 13, 鯨前方: 48, 鯨亮: 6
};
if (process.env.K) Object.assign(K, JSON.parse(process.env.K));      // 試別的數字：K='{"燈":7}' node …
// 五段：長度、半寬、彎的程度、天然亮度（不用出聲看得到多遠）、幾隻影、光絮多密、擋路的岩柱多密（每公尺）
const SEG = [['微光', 220, 13, .5, 30, 0, .10, .03], ['峽谷', 300, 8, 1, 0, 0, .11, .07], ['鯨落', 260, 9, .9, 10, 1, .10, .07], ['影的地盤', 200, 8.5, .8, 0, 3, .03, .05], ['海溝底', 240, 10, .9, 12, 0, .10, .06]];
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

function world(seed) {
  const r = rng(seed), p = [r() * 9, r() * 9, r() * 9], seg = []; let a = 0; for (const q of SEG) { seg.push({ 名: q[0], a, b: a + q[1], hw: q[2], 彎: q[3], 亮: q[4] }); a += q[1]; } const L = a;
  const at = s => seg.find(q => s < q.b) || seg[seg.length - 1], 彎 = s => { let i = seg.indexOf(at(s)); const q = seg[i], n = seg[i + 1] || q, t = Math.min(1, Math.max(0, (s - q.b + 40) / 40)); return q.彎 + (n.彎 - q.彎) * t; };
  const N = Math.ceil(L) + 200, C = new Float64Array(N); let x = 0; for (let i = 0; i < N; i++) { x += 彎(i) * (.62 * Math.sin(i / 17 + p[0]) + .38 * Math.sin(i / 9.3 + p[1]) + .25 * Math.sin(i / 41 + p[2])) * .62; C[i] = x; }
  const c = s => { const i = Math.max(0, Math.min(N - 2, Math.floor(s))); return C[i] + (C[i + 1] - C[i]) * (s - i); };
  const 影 = [], 光 = [], 柱 = []; SEG.forEach((q, i) => { const g = seg[i]; for (let k = 0; k < q[5]; k++) 影.push({ s: g.a + (k + .55 + r() * .3) / q[5] * (g.b - g.a), 家: 0, x: 0, 聽: null, 等: 0, 退: 0, ph: r() * 9 }); for (let s = g.a; s < g.b; s += 1 / q[6]) 光.push({ s: s + r() * 6, x: (r() * 2 - 1) * g.hw * .75, 有: true }); for (let s = g.a + 14; s < g.b; s += 1 / q[7]) { const R = 1.6 + r() * 1.8; 柱.push({ s: s + r() * 5, x: (r() * 2 - 1) * (g.hw - R), R, 中: false }); } }); for (const y of 影) y.家 = y.s;
  return { L, seg, at, c, 影, 光, 柱, r };
}

// 玩家只知道「照到過、還記得」的路；其他的憑感覺直直開
function play(kind, seed) {
  const w = world(seed), r = rng(seed * 7 + 3), dt = 1 / 30; const 哪 = {}; let s = 0, x = w.c(0), th = 0, e = 100, t = 0, cd = 0, 知 = 0, 知到 = 0, 暈 = 0, 靜 = false, 靜了 = 0, 聲 = 0, 撞 = 0, 碰 = 0, 和 = 0, 段 = 0, 鯨 = 5, 吵 = 0, 招 = 0, 招來 = 0, 黑 = 0, 看 = 0, 誘 = 0, V = K.速度, 邊 = 1, 誘影 = null; const 記 = { 會玩: 4, 新手: 2, 狂按: 4, 不按: 4, 靜默: 4, 跟鯨: 3, 數拍子: 4 }[kind];
  const 視線 = d => { let k = 2; for (; k < d; k += 2) { const hw = w.at(s + k).hw; let ok = true; for (let j = 2; j < k; j += 3) { const X = x + (w.c(s + k) - x) * j / k; if (Math.abs(X - w.c(s + j)) > hw) { ok = false; break; } } if (!ok) break; } return k; };
  const 聽到 = (y, S, X) => { if (!y.聽) y.愣 = K.影遲疑; y.聽 = { s: S, x: X }; };                       // 先愣一下、轉過來，才動身
  const 發 = q => { if (cd > 0 || 靜) return; cd = K.間隔; e -= q.電; 聲++; 吵 += q === K.長波 ? 2 : 1; 知到 = Math.max(知到, s + 視線(q.遠)); 知 = t + K.餘光 + 記; for (const y of w.影) if (y.退 <= 0 && Math.hypot(y.s - s, y.x - (x - w.c(s))) < q.吵) 聽到(y, s, x - w.c(s)); };
  let 步 = 0, 附柱 = [], 附光 = [];
  while (t < 900) {
    if (步++ % 30 === 0) { 附柱 = w.柱.filter(z => z.s > s - 8 && z.s < s + 34); 附光 = w.光.filter(o => o.有 && o.s > s - 5 && o.s < s + 26); }
    t += dt; cd -= dt; 暈 -= dt; 靜了 = 靜 ? 靜了 + dt : 0; const g = w.at(s), 亮 = Math.max(g.亮, 靜 ? (靜了 > 1.5 ? K.夜眼 : 2) : K.燈 * Math.max(.35, e / 100)), 遠 = Math.max(亮, t < 知 ? 知到 - s : 0), off = x - w.c(s);
    if (遠 < 9) 黑 += dt; if (遠 > 20) 看 += dt;
    // 吵會累積，太吵就從前方的黑暗裡招來一隻（微光和海溝底不會）
    吵 *= Math.exp(-dt / K.吵退); 招 -= dt; if (吵 > K.招影 && 招 <= 0 && g.亮 < 12) { 招 = K.招影間隔; 招來++; w.影.push({ s: s + 42, 家: s + 42, x: 0, 聽: { s, x: off }, 愣: K.影遲疑, 等: 0, 退: 0, ph: r() * 9 }); }
    // 影：只知道「剛才聲音從哪來」
    let 近 = null; for (const y of w.影) { y.退 -= dt; const d = Math.hypot(y.s - s, y.x - off); if (y.退 <= 0) { if (!靜 && d < K.引擎吵) 聽到(y, s, off); if (y.聽 && (y.愣 -= dt) > 0) { } else if (y.聽) { const D = Math.hypot(y.聽.s - y.s, y.聽.x - y.x); if (D > .5) { y.s += (y.聽.s - y.s) / D * K.影速度 * dt; y.x += (y.聽.x - y.x) / D * K.影速度 * dt; y.等 = 0; } else if ((y.等 += dt) > K.影放棄) { y.聽 = null; y.退 = 1e9; } } else { y.s += (y.家 + 10 * Math.sin(t * .3 + y.ph) - y.s) * dt * .4; y.x += (Math.sin(t * .23 + y.ph) * 4 - y.x) * dt * .4; } if (d < K.影半徑) { e -= K.影碰到; 碰++; { const k = '影' + (誘 ? (誘 === 1 ? '靠邊時' : 靜 ? '關燈等' : '換邊時') : 靜 ? '關燈' : '沒防備'); 哪[k] = (哪[k] || 0) + 1; } y.退 = K.影退開; y.聽 = null; y.s -= 45; y.家 = y.s; } } if (y.退 <= 0 && d < 48 && y.s > s - 11 && (!近 || d < 近.d)) 近 = { y, d }; }
    鯨 -= dt; let 叫 = false; if (鯨 <= 0) { 鯨 = K.鯨叫; 叫 = g.名 !== '影的地盤'; }
    const 答 = () => { if (叫 && s + K.鯨前方 < w.L) { 知到 = Math.max(知到, s + 視線(K.鯨前方)); 知 = t + K.鯨亮 + 記; } };   // 鯨回應時自己發亮，照出牠身邊的路
    // ---- 各種玩法怎麼按 ----
    靜 = false; let 偏 = 0; const 剩 = t < 知 ? 知到 - s : 0, 夠 = Math.max(剩, g.亮);
    if (kind === '狂按') 發(K.短波); if (kind === '數拍子') { if (cd <= -2.8) 發(K.短波); } if (kind === '靜默') 靜 = true; if (kind === '跟鯨') { if (叫) { 發(K.短波); 答(); } }
    if (kind === '會玩' || kind === '新手') {
      if (kind === '會玩') { // 誘餌：在這裡出一聲，趁牠還沒來換到另一邊，關燈等牠過去
        if (!誘 && 近 && 近.d < 46 && 近.d > 16 && 近.y.s > s + 6) { 誘 = 1; 誘影 = 近.y; 邊 = off >= 0 ? 1 : -1; } if (誘 && (誘影.退 > 0 || 誘影.s < s - 11 || t > (誘 === 1 ? 1e9 : 誘 + 22))) 誘 = 0;
if (誘) { const D = Math.hypot(誘影.s - s, 誘影.x - off); if (誘 === 1) { if (D < 40) { 邊 = Math.abs(off) < 1 ? (誘影.x > 0 ? 1 : -1) : Math.sign(off); 發(K.短波); 誘 = t; } } else { 偏 = -邊 * g.hw * .66; if (Math.abs(off - 偏) < 1.5 || D < 14 || t > 誘 + 6) 靜 = true; } } else if (近 && 近.d < 13) { 靜 = true; 偏 = (近.y.x > off ? -1 : 1) * g.hw * .62; }
      } else if (近 && 近.d < 12 && 近.y.s > s - 5) { 靜 = true; 偏 = (近.y.x > off ? -1 : 1) * g.hw * .5; }
      const 門檻 = kind === '會玩' ? 13 : 17; if (!靜 && !誘 && 夠 < (kind === '會玩' && 吵 > 1.9 ? 6 : 門檻) && !(kind === '會玩' && 近 && 近.d < 24)) 發(kind === '會玩' && e > 70 && !近 && 吵 < .9 ? K.長波 : K.短波); if (叫 && !靜 && !誘 && (kind !== '會玩' || 吵 < 1.9) && !(近 && 近.d < 40)) { 發(K.短波); 答(); }
    }
    // ---- 開船 ----
    V += ((靜 ? K.靜默速度 : K.速度) - V) * dt / (靜 ? K.滑行 : .6); const v = V * (暈 > 0 ? .35 : 1); let 要 = th;
    if (遠 > 3 || 靜 && t < 知 + 4) { const la = Math.min(靜 || 偏 ? 6 : 9, Math.max(3, 遠)), h = w.at(s + la).hw - 1.8; let 想 = 偏; if (!偏 && 遠 > 8 && kind !== '狂按') { let 好 = null; for (const o of 附光) if (o.有 && o.s > s + 2 && o.s < s + Math.min(遠, 16) && (!好 || o.s < 好.s)) 好 = o; if (好) 想 = 好.x; }
      let 最 = 1e9, 去 = 想; for (let i = -10; i <= 10; i++) { const o = i / 10 * h; let q = Math.abs(o - 想) * .5 + Math.abs(o - off) * .15; for (const z of 附柱) { const d = z.s - s; if (d < -z.R || d > Math.min(遠, 22)) continue; const X = d < la ? off + (o - off) * Math.max(0, d) / la : o, 差 = z.R + 1.9 - Math.abs(X - z.x); if (差 > 0) q += (12 + 差 * 6) * (1.3 - d / 24); } if (q < 最) { 最 = q; 去 = o; } } 要 = Math.atan2(w.c(s + la) + 去 - x, la); }
    if (kind === '新手') 要 += .12 * Math.sin(t * 1.7 + seed); th += Math.max(-K.轉向 * dt, Math.min(K.轉向 * dt, 要 - th)); th = Math.max(-1.3, Math.min(1.3, th)); s += Math.cos(th) * v * dt; x += Math.sin(th) * v * dt;
    { const o = x - w.c(s), h = w.at(s).hw - 1; if (Math.abs(o) > h) { x = w.c(s) + Math.sign(o) * (h - .8); th = Math.atan2(w.c(s + 4) - w.c(s), 4); if (暈 <= 0) { e -= K.撞牆; 撞++; 哪[w.at(s).名] = (哪[w.at(s).名] || 0) + 1; 暈 = K.撞後暈; } } }
    for (const z of 附柱) if (!z.中 && Math.hypot(z.s - s, z.x - (x - w.c(s))) < z.R + .9) { z.中 = true; if (暈 <= 0) { e -= K.撞牆; 撞++; 哪[w.at(s).名] = (哪[w.at(s).名] || 0) + 1; 暈 = K.撞後暈; } }
    for (const o of 附光) if (o.有 && Math.abs(o.s - s) < 2 && Math.abs(o.x - (x - w.c(s))) < 2.2) { o.有 = false; e = Math.min(100, e + K.光絮); }
    e -= (靜 ? K.靜默耗電 : K.平常耗電) * dt; const n = w.seg.indexOf(w.at(s)); if (n > 段) { 段 = n; if (kind !== '靜默' && kind !== '不按') { e = Math.min(100, e + K.和鳴); 和++; 聲 += 2; } }   // 每段尾巴跟鯨唱一句；影的地盤是出口才等到牠
    if (e <= 0) return { 哪, ok: false, t, s, 聲, 撞, 碰, 招來, e: 0, 黑: 黑 / t, 看: 看 / t, 段: w.at(s).名 }; if (s >= w.L) return { 哪, ok: true, t, s, 聲, 撞, 碰, 招來, e, 黑: 黑 / t, 看: 看 / t, 段: '到了' };
  } return { 哪, ok: false, t, s, 聲, 撞, 碰, 招來, e, 黑: 黑 / t, 看: 看 / t, 段: '太久' };
}
const M = +(process.argv[2] || 60), avg = (a, f) => a.reduce((x, y) => x + f(y), 0) / (a.length || 1);
console.log(`每種玩法各跑 ${M} 張圖，全長 ${SEG.reduce((a, q) => a + q[1], 0)} 公尺\n玩法　　抵達　 時間(抵達的)　聲波　撞牆　被影碰　招來影　剩電　一片黑的時間　倒在哪`);
for (const k of ['會玩', '新手', '數拍子', '狂按', '不按', '靜默', '跟鯨']) { const a = Array.from({ length: M }, (_, i) => play(k, i + 1)), ok = a.filter(q => q.ok), d = {}; for (const q of a) if (!q.ok) d[q.段] = (d[q.段] || 0) + 1; console.log(`${k.padEnd(3, '　')}　${(100 * ok.length / M).toFixed(0).padStart(3)}%　${ok.length ? avg(ok, q => q.t).toFixed(0).padStart(4) + ' 秒' : '   —  '}　　${avg(a, q => q.聲).toFixed(0).padStart(4)}　${avg(a, q => q.撞).toFixed(1).padStart(5)}　${avg(a, q => q.碰).toFixed(1).padStart(5)}　${avg(a, q => q.招來).toFixed(1).padStart(5)}　${(ok.length ? avg(ok, q => q.e) : 0).toFixed(0).padStart(4)}%　${(100 * avg(a, q => q.黑)).toFixed(0).padStart(5)}%　　${Object.entries(d).map(q => q.join(' ')).join('、') || '—'}`); }
if (process.env.DETAIL) for (const k of ['會玩', '新手']) { const h = {}; for (let i = 1; i <= M; i++) { const q = play(k, i).哪; for (const n in q) h[n] = (h[n] || 0) + q[n] / M; } console.log(k, '每趟撞牆分布', Object.entries(h).map(q => q[0] + ' ' + q[1].toFixed(1)).join('、')); }
