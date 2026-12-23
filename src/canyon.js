/* ============================================================
   canyon.js — 峽谷長什麼樣：路線、岩壁、岩柱、光絮、影和魚群擺哪。不碰 three，node 也能載
   畫面和碰撞讀同一份（見 開發筆記 D016）：高度先算成一張格子，遊戲拿去當貼圖，規則直接查。
   峽谷座標：z 往前、u 是離中線多遠、h 是離谷底多高。世界座標 x = cx(z)+u、y = fy(z)+h。
   ============================================================ */
(function (root, make) {
  const node = typeof module !== 'undefined' && module.exports, api = make(node ? require('./core.js') : root.Core);
  if (node) module.exports = api; else root.Canyon = api;
})(typeof window !== 'undefined' ? window : globalThis, function (Core) {
'use strict';
const { clamp, mix, smooth, rng, noise, tap } = Core, { sin, cos, abs, hypot, max, min, floor, sqrt, PI } = Math;

/* 五段（D012、D023）。len 含段尾的深潭；hw 半寬、bend 彎的程度；wisp、rock、jelly、fish、weed 每公尺多密；shade 固定幾隻影；see 不出聲也看得到多遠；
   calm 怎麼吵都不會招來影；songs 潭裡唱的歌（0 短、1 長），solo 是沒有人在等、自己唱一句學過的 */
const S1 = [1], S2 = [0, 1], S3 = [1, 0, 0];
const STAGE = [
  { name: '微光', len: 200, hw: 13, bend: .5, wisp: .10, rock: .03, shade: 0, jelly: .11, fish: .012, weed: .3, see: 30, sky: 1, calm: true, songs: [S1] },
  { name: '峽谷', len: 300, hw: 8.5, bend: 1, wisp: .11, rock: .14, shade: 0, jelly: .055, fish: .016, weed: .3, see: 0, pass: .72, songs: [S2] },      // pass：遠遠看到一隻影經過
  { name: '鯨落', len: 260, hw: 14, bend: .7, wisp: .10, rock: .18, shade: 1, jelly: .03, fish: .012, weed: .4, see: 10, bones: 28, songs: [S3] },       // bones：進來幾公尺開始是鯨骨
  { name: '影的地盤', len: 200, hw: 8.5, bend: 1, wisp: .05, rock: .14, shade: 3, jelly: 0, fish: 0, weed: 0, see: 0, solo: true, songs: [S2] },
  { name: '海溝底', len: 260, hw: 10, bend: .9, wisp: .10, rock: .08, shade: 0, jelly: .02, fish: .008, weed: .15, see: 12, vent: 16, calm: true, wide: 34, songs: [S1, S2, S3] },      // vent：隔幾公尺一座熱泉
];
const POOL = 76, LIP = 32, OPEN = 40;      // 深潭多長、游進去幾公尺開始對唱、最前面幾公尺空曠（標題畫面在這裡）
const CEIL = 10.5;                    // 潛水艇最高只能離谷底這麼高：岩壁比這高，翻不出去
const HU = 60, BACK = 40, AHEAD = 90; // 格子左右多寬、起點往後和終點往前多做幾公尺
const GAP = 4;                         // 岩柱離岩壁至少這麼寬才留著當路
const RING = 14;                      // 岩柱從頭到尾記幾圈半徑

function make(seed, o = {}) {
  const r = rng(seed * 7919 + 11), N = noise(), res = o.res || .25;
  const p = [r() * 9, r() * 9, r() * 9, r() * 9], ox = r(), oz = r();
  const seg = [], stages = []; let L = 0; const put = (len, q) => { seg.push(Object.assign({}, q, { a: L, b: L + len, len })); L += len; };
  STAGE.forEach((q, i) => { const a = L; if (!i) put(OPEN, Object.assign({}, q, { hw: 15, bend: .35, wisp: .02, rock: 0, stage: 0 })); put(q.len - POOL - (i ? 0 : OPEN), Object.assign({}, q, { stage: i })); const p = L; put(POOL, { name: q.name, stage: i, pool: true, hw: q.wide || 22, bend: .25, wisp: 0, rock: 0, shade: 0, jelly: 0, fish: 0, weed: q.weed, see: q.see, sky: q.sky, calm: true }); stages.push(Object.assign({}, q, { i, a, b: L, body: p, end: p + LIP })); });
  const at = z => seg.find(q => z < q.b) || seg[seg.length - 1];
  /* 段落交接的地方慢慢換，不會突然變寬 */
  const blend = (z, k) => { const i = seg.indexOf(at(z)), q = seg[i], n = seg[i + 1], b = seg[i - 1]; const g = o => o[k] || 0; let v = g(q); if (n) v = mix(v, (g(q) + g(n)) / 2, smooth(q.b - 18, q.b, z)); if (b) v = mix((g(q) + g(b)) / 2, v, smooth(q.a, q.a + 18, z)); return v; };

  /* ---------- 路線：先每 0.25 公尺累加好 ---------- */
  const z0 = -BACK, nz = Math.round((L + BACK + AHEAD) / res) + 1, CX = new Float32Array(nz), FY = new Float32Array(nz), HW = new Float32Array(nz);
  { let x = 0; const i0 = Math.round(BACK / res), slope = z => blend(clamp(z, 0, L), 'bend') * (.62 * sin(z / 17 + p[0]) + .38 * sin(z / 9.3 + p[1]) + .25 * sin(z / 41 + p[2])) * .62;
    for (let i = i0; i < nz; i++) { CX[i] = x; x += slope(z0 + i * res) * res; } x = 0; for (let i = i0; i >= 0; i--) { CX[i] = x; x -= slope(z0 + i * res) * res; }
    for (let i = 0; i < nz; i++) { const z = z0 + i * res; FY[i] = -(z * .17 + 3 * (sin(z / 31 + p[3]) - sin(p[3]))); HW[i] = blend(clamp(z, 0, L - .01), 'hw'); } }
  const line = A => z => { const t = clamp((z - z0) / res, 0, nz - 1.001), i = floor(t); return A[i] + (A[i + 1] - A[i]) * (t - i); };
  const cx = line(CX), fy = line(FY), hw = line(HW), bendAt = z => (cx(z + .5) - cx(z - .5)), dropAt = z => (fy(z + 1.5) - fy(z - 1.5)) / 3;

  /* ---------- 岩壁和谷底：離谷底多高 ---------- */
  const nu = Math.round(2 * HU / res) + 1, H = new Float32Array(nu * nz);
  const row = j => {
    const z = z0 + j * res, c = CX[j], w = HW[j];
    for (let i = 0; i < nu; i++) {
      const u = -HU + i * res, X = u + c, a = (X * .92 + z * .39) / 170 + ox, b = (z * .92 - X * .39) / 170 + oz;
      const n1 = tap(N, a, b, 0), n2 = tap(N, a * 2 + .13, b * 2, 0), n3 = tap(N, a * 3 + .7, b * 3, 1), n4 = tap(N, a * 5, b * 5, 2), au = abs(u);
      const half = max(w * .82, w + (tap(N, (u < 0 ? .3 : .8) + z / 150, .37 + ox, 0) - .5) * 5 + (n3 - .5) * 2.4), e = au - half;     // 左右岩壁各自凹凸
      let h = (n2 - .5) * 2.6 + (n3 - .5) * 1.3 + (au / half < 1 ? (au / half) ** 3 * 1.5 : 1.5);
      const W = 16 + (n1 - .5) * 9, t = smooth(-2.2, 3.4, e); h += W * t + max(e - 3, 0) * .10 + smooth(6, 34, e) * (4 + (n1 - .3) * 26) * n2;
      const st = 2.1, q = h / st + (n3 - .5) * .8, k = floor(q); h = mix(h, (k + smooth(.35, .95, q - k)) * st, .5 * smooth(1.5, 5, h));      // 一層一層的岩階
      H[j * nu + i] = h + (n4 - .5) * .4;
    }
  };
  const height = (x, z) => {                              // 世界座標的地面高度（雙線性，跟顯卡讀的一樣）
    const u = clamp((x - cx(z) + HU) / res, 0, nu - 1.001), v = clamp((z - z0) / res, 0, nz - 1.001), i = floor(u), j = floor(v), f = u - i, g = v - j, k = j * nu + i;
    return fy(z) + (H[k] + (H[k + 1] - H[k]) * f) * (1 - g) + (H[k + nu] + (H[k + nu + 1] - H[k + nu]) * f) * g;
  };

  const map = { seed, L, seg, at, cx, fy, hw, bendAt, dropAt, height, CEIL, HU, res, nu, nz, z0, H, CX, FY, HW, rocks: [], bones: [], bows: [], vents: [], lights: [], wisps: [], shades: [], schools: [], jellies: [], weeds: [], lives: [], start: { z: 8, h: 6 }, stages, end: stages[stages.length - 1].end, pass: null,
    see: z => blend(clamp(z, 0, L - .01), 'see'), zone: (z, k) => blend(clamp(z, 0, L - .01), k) };

  /* 兩根岩柱中間的縫：碰在一起可以、寬得過去也可以，剛好比船窄一點就會夾住船（D023） */
  function pinch(o, q) {
    if (abs(o.z - q.z) > 14) return false; for (let h = 2; h <= 11; h += 1.5) for (const [s, t] of [[o, q], [q, o]]) { const dy = s.b[1] - s.a[1]; if (abs(dy) < 6) { for (let k = 0; k <= 1; k += .1) { const d = rockDist(t, mix(s.a[0], s.b[0], k), mix(s.a[1], s.b[1], k), mix(s.a[2], s.b[2], k)) - rad(s, k); if (d > -.3 && d < 2.6) return true; } } else { const k = (fy(s.z) + h - s.a[1]) / dy; if (k < 0 || k > 1) continue; const d = rockDist(t, mix(s.a[0], s.b[0], k), mix(s.a[1], s.b[1], k), mix(s.a[2], s.b[2], k)) - rad(s, k); if (d > -.3 && d < 2.6) return true; } }
    return false;
  }
  /* ---------- 岩柱：一根線段加一圈一圈的半徑。直的、斜的、橫跨兩壁的都是同一種東西 ---------- */
  /* 潛水艇高度的岩壁真正在哪 */
  const wallAt = (z, s, h = 4.5) => { let u = 0; while (u < 48 && height(cx(z) + s * u, z) - fy(z) < h) u += .25; return u; };
  const W3 = (u, h, z) => [cx(z) + u, fy(z) + h, z];
  function rocks() {
    skeleton(); vents();
    for (const g of seg) for (let s = g.a + 14; g.rock && s < g.b - 6; s += 1 / g.rock) {
      const z = s + r() * 5; if (map.bows.length && z > map.bones.z0 - 24 && z < map.bones.z1 + 5) continue; const kind = r(), w = hw(z), R = 1.35 + r() * 1.35; let A, B, prof = [];
      if (kind < .74) {                                   // 柱子：從谷底長到比潛水艇能去的還高
        const lean = kind < .46 ? .25 : 1, du = (r() - .5) * 9 * lean, dz = (r() - .5) * 6 * lean; let u = (r() * 2 - 1) * (w - R);
        // 岩柱和岩壁之間要嘛過得去，要嘛靠死在牆上：窄縫會把船夾住（D018）
        for (const s of [-1, 1]) { const wall = wallAt(z, s), far = max(s * (u - du * .3), s * (u + du * .2)), close = min(s * (u - du * .3), s * (u + du * .2)); if (wall - far - R * 1.1 < GAP) { u += s * (wall + .4 - close); break; } }
        A = W3(u, -2.5, z - dz / 2); B = W3(u + du, 14 + r() * 7, z + dz / 2);
        for (let i = 0; i <= RING; i++) { const t = i / RING; prof.push(R * (.86 + .34 * r() + .95 * Math.exp(-t * 9)) * mix(1, .72, t)); }
      } else {                                            // 橫的：架在兩壁之間，低的躺在谷底、從上面過，高的從下面過
        const high = r() < .5, h = high ? 7.4 + r() * 1.8 : .2 + r() * 1.3, dh = (r() - .5) * (high ? 2.4 : 1.2), dz = (r() - .5) * 9; A = W3(-max(w, wallAt(z - dz / 2, -1, h + 2.5)) - 2.5, h - dh, z - dz / 2); B = W3(max(w, wallAt(z + dz / 2, 1, h + 2.5)) + 2.5, h + dh, z + dz / 2);      // 兩頭一定要插進岩壁裡
         
        for (let i = 0; i <= RING; i++) { const t = i / RING * 2 - 1; prof.push(R * (high ? .62 : .95) * (.84 + .36 * r() + 1.7 * abs(t) ** 3.4)); }
      }
      const q = { a: A, b: B, prof, z, beam: kind >= .74, seed: r() * 99 }; if (!map.rocks.some(o => pinch(o, q))) map.rocks.push(q);
    }
    const n = Math.ceil((L + BACK + AHEAD) / 8); map.near = Array.from({ length: n }, (_, i) => { const a = z0 + i * 8; return map.rocks.concat(map.bones).filter(q => max(q.a[2], q.b[2]) > a - 7 && min(q.a[2], q.b[2]) < a + 15); });
  }
  /* ---------- 鯨落：尾椎從谷底升起來變成屋脊，肋骨往兩邊落到地上，前面是頭骨。船從底下穿過去 ----------
     bows 是一條一條彎的骨頭（畫面用：點和粗細），bones 是拆成一節一節的直線（碰撞用，跟岩柱同一種東西） */
  function skeleton() {
    const g = stages.find(q => q.bones); if (!g) return; const z0 = g.a + g.bones, TAIL = 26, N = 13, D = 4.1, rib = z0 + TAIL, z1 = rib + N * D + 20; map.bones.z0 = z0; map.bones.z1 = z1;
    const bow = (kind, pts, R) => { map.bows.push({ kind, pts, R, seed: r() * 99 }); for (let i = 1; i < pts.length; i++) map.bones.push({ a: pts[i - 1], b: pts[i], prof: Array.from({ length: RING + 1 }, (_, k) => mix(R[i - 1], R[i], k / RING)) }); };
    const run = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
    bow('spine', run(24, t => { const z = mix(z0, z1 - 14, t), k = smooth(0, TAIL * .95, z - z0); return W3(mix(5.5, 0, k), mix(.4, 15.4, k) + .5 * sin(t * 9), z); }), run(24, t => mix(.35, 1.15, smooth(0, .42, t))));
    for (let i = 0; i < N; i++) for (const s of [-1, 1]) {
      const z = rib + i * D, big = mix(.80, 1, sin(clamp((i + 1) / N) * PI) ** .7), cut = r() < .13 ? .45 + r() * .25 : 1, lean = (r() - .5) * 1.1, wide = 7.7 * mix(.93, 1.04, r()) * big;      // 有幾根斷了，只剩上半截
      bow('rib', run(9, t => { const a = t * cut * 1.72; return W3(s * (wide * sin(a) + .3), 15.2 - (1 - Math.cos(a)) * 12.9 * mix(1, big, .3), z + 3.2 * t * t * cut + lean * t); }), run(9, t => mix(.60, .36, t) * (.9 + .2 * sin(t * 7 + i))));
    }
    const q = rib + N * D; bow('skull', run(8, t => W3(0, 16.4 - .9 * t, q - 2 + 21 * t)), run(8, t => mix(2.9, .7, t ** .8) * (t < .1 ? .7 : 1)));                                                         // 上顎：越往前越尖
    for (const s of [-1, 1]) bow('jaw', run(9, t => W3(s * (7.4 * sin(.55 + t * 2.1)), 9.5 * (1 - t) ** 3 + .5, q - 1 + 21 * t)), run(9, t => mix(.42, .95, smooth(0, .22, t)) * mix(1, .42, t)));
    for (let z = z0 + 10, i = 0; z < z1; z += 14, i++) map.lights.push({ x: cx(z), y: fy(z) + 9.5, z, c: i % 2 ? [.055, .075, .26] : [.018, .20, .19], k: .024 });      // 青、藍紫輪流，裡面才有層次
  }
  /* ---------- 熱泉：貼著岩壁長的矮煙囪，頂上冒暗紅的光 ---------- */
  function vents() {
    const g = stages.find(q => q.vent); if (!g) return; let s = r() < .5 ? -1 : 1; for (let z = g.a + 12; z < g.b - 6; z += g.vent) { const Z = z + (r() - .5) * 4;
      // 一座大的，旁邊兩座小的，從牆腳斜斜靠著岩壁長上去：露在前面看得到，後面又沒有縫會夾住船
      for (let i = 0; i < 3; i++) { const zz = Z + (i ? (i > 1 ? 1 : -1) * (1.7 + r() * .9) : 0), h = i ? 1.8 + r() * 2 : 4.4 + r() * 2.6, A = W3(s * (wallAt(zz, s, .9) - (i ? .5 : 1.1)), -1.6, zz), B = W3(s * (wallAt(zz, s, h) - (i ? .7 : 1.3)), h, zz + (r() - .5) * .8), R = i ? .55 + r() * .3 : 1.05 + r() * .4;
        map.rocks.push({ a: A, b: B, prof: Array.from({ length: RING + 1 }, (_, k) => R * mix(1.75, .62, (k / RING) ** .6) * (.86 + .28 * r())), z: zz, beam: false, seed: r() * 99 }); map.vents.push({ x: B[0], y: B[1] + .35, z: B[2], s: i ? .5 : 1 }); if (!i) map.lights.push({ x: B[0] - s * .9, y: B[1] + 1.2, z: B[2], c: [.46, .034, .022], k: .10 }); }
      s = -s; }
  }
  const NONE = [], near = z => map.near[floor((z - z0) / 8)] || NONE;
  const rad = (q, t) => { const k = clamp(t) * RING, i = min(RING - 1, floor(k)); return q.prof[i] + (q.prof[i + 1] - q.prof[i]) * (k - i); };
  /* 離這根柱子的表面多遠（裡面是負的），順便把最近的方向放進 V */
  const V = [0, 0, 0];
  function rockDist(q, x, y, z) {
    const [ax, ay, az] = q.a, bx = q.b[0] - ax, by = q.b[1] - ay, bz = q.b[2] - az, t = clamp(((x - ax) * bx + (y - ay) * by + (z - az) * bz) / (bx * bx + by * by + bz * bz)), dx = x - ax - bx * t, dy = y - ay - by * t, dz = z - az - bz * t, d = hypot(dx, dy, dz) || 1e-6;
    V[0] = dx / d; V[1] = dy / d; V[2] = dz / d; return d - rad(q, t);
  }
  /* 離最近的岩柱多遠，給自動駕駛和擺東西用 */
  const clear = (x, y, z) => { let m = 99; for (const q of near(z)) m = min(m, rockDist(q, x, y, z)); return m; };
  /* 一顆半徑 rr 的球有沒有碰到岩石；碰到就回傳該往哪個方向推開 */
  const DIR = Array.from({ length: 8 }, (_, i) => [cos(i * PI / 4), sin(i * PI / 4)]);
  function hit(x, y, z, rr) {
    let nx = 0, ny = 0, nz = 0, on = false; const c = height(x, z);
    if (y - c < rr) { on = true; ny += 1; }
    for (const [a, b] of DIR) if (height(x + a * rr, z + b * rr) > y - rr * .25) { on = true; nx -= a; nz -= b; }
    for (const q of near(z)) if (rockDist(q, x, y, z) < rr) { on = true; nx += V[0] * 1.5; ny += V[1] * 1.5; nz += V[2] * 1.5; }
    if (!on) return null; const l = hypot(nx, ny, nz); return l < .01 ? { nx: 0, ny: 1, nz: 0 } : { nx: nx / l, ny: ny / l, nz: nz / l };
  }
  /* 往一個方向看，多遠會碰到岩石 */
  function ray(x, y, z, dx, dy, dz, far) { for (let d = .5; d < far; d += .5) { const X = x + dx * d, Y = y + dy * d, Z = z + dz * d; if (Y < height(X, Z)) return d; for (const q of near(Z)) if (rockDist(q, X, Y, Z) < 0) return d; } return far; }
  Object.assign(map, { near: [], rockNear: near, clear, hit, ray, rockDist, rad });

  function things() {
    const free = (z, u, h, rr, spread) => { for (let i = 0; i < 14; i++) { const U = i ? (r() * 2 - 1) * hw(z) * spread : u, x = cx(z) + U, y = fy(z) + h; if (!hit(x, y, z, rr)) return { x, y, z }; } return null; };
    for (const g of seg) {
      for (let s = g.a + (g.a ? 0 : 26); g.wisp && s < g.b; s += 1 / g.wisp) { const z = s + r() * 6, q = free(z, (r() * 2 - 1) * hw(z) * .68, 3 + r() * 4.6, 1.3, .68); if (q) map.wisps.push(q); }
      for (let k = 0; k < g.shade; k++) { const z = g.a + (k + .60 + r() * .14) / g.shade * g.len; map.shades.push({ x: cx(z), y: fy(z) + 5.5, z }); }
      if (g.fish) for (let s = g.a + 24; s < g.b - 8; s += 1 / g.fish) { const z = s + r() * 20, q = free(z, 0, 7.5, 2.6, .5); if (q) map.schools.push(q); }
    }
    for (const g of seg) if (g.jelly) for (let z = g.a + 4; z < g.b; z += (.6 + r() * .8) / g.jelly) map.jellies.push({ u: (r() * 2 - 1) * hw(z) * 1.1, h: 9 + r() * 11, z, s: .55 + r() * 1.1, hue: r(), k: r() });
    { const g = stages.find(q => q.pass); if (g) map.pass = { z: mix(g.a, g.body, g.pass) + 50 }; }      // 影第一次露臉：只是經過，不會來找你
  }
  /* 深潭：水母在後面和兩側圍半圈，不擋在鏡頭、船和鯨中間；上面一群魚 */
  function pools() {
    for (const g of stages) { const z = g.end + 8, far = (g.wide || 22) + 2; if (g.solo) continue;      // 影的地盤出口什麼都沒有
      for (let i = 0; i < 15; i++) { const a = -.25 + i / 14 * (PI + .5) + (r() - .5) * .2, d = far + r() * 9, Z = z + sin(a) * d * 1.15, u = cos(a) * d; map.jellies.push({ u: cx(z) + u - cx(Z), h: (abs(u) > far - 5 ? 21 : 9) + r() * 9, z: Z, s: .5 + r() * .9, hue: r(), k: r() }); }
      map.schools.push({ x: cx(z), y: fy(z) + 15, z: z + 4 }); }
    map.jellies.sort((a, b) => a.z - b.z); map.lights.sort((a, b) => a.z - b.z); lives(); }
  /* 海葵一叢一叢長在哪（自己一組亂數，不動到上面的順序，地圖才不會變），再把聽得到聲波的生物列成一張表給規則用 */
  function lives() {
    const q = rng(seed * 31 + 5), add = (k, x, y, z, tone) => map.lives.push({ k, x, y, z, tone, id: map.lives.length }); for (let z = 6; z < L + 30; z += 1) if (q() < map.zone(z, 'weed')) { const Z = z + q(); map.weeds.push({ z: Z, u: (q() < .5 ? -1 : 1) * hw(Z) * (.35 + .6 * sqrt(q())) }); }
    for (const g of stages) for (let i = 0; i < (g.solo ? 0 : 46); i++) { const an = q() * 6.28, d = 6 + q() * (g.wide ? 24 : 13); map.weeds.push({ z: g.end + 8 + sin(an) * d, u: cos(an) * d }); }      // 深潭裡多種幾叢
    for (const w of map.weeds) { w.tone = q(); const x = cx(w.z) + w.u, y = height(x, w.z); if (y - fy(w.z) < 4) add('weed', x, y + .5, w.z, w.tone); }
    for (const j of map.jellies) add('jelly', cx(j.z) + j.u, fy(j.z) + j.h, j.z, j.k); for (const s of map.schools) add('fish', s.x, s.y, s.z, .5); if (map.bows.length) for (let z = map.bones.z0 + 26, i = 0; z < map.bones.z1; z += 3.5, i++) add('bone', cx(z), fy(z) + 13, z, i * .618 % 1);
  }
  /* 分段算，載入時才有進度；node 直接一次做完 */
  map.steps = []; for (let j = 0; j < nz; j += 200) map.steps.push(() => { for (let k = j; k < min(nz, j + 200); k++) row(k); });
  map.steps.push(rocks, things, pools);
  if (!o.lazy) { for (const f of map.steps) f(); map.steps = null; }
  return map;
}
return { make, STAGE, CEIL, RING };
});
