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

/* 段落：長度、半寬、彎的程度、光絮多密、岩柱多密（每公尺）、固定幾隻影。數字從 D012 來；之後五段都加在這裡 */
const SEG = [
  { name: '起點', len: 50, hw: 15, bend: .35, wisp: .02, rock: 0, shade: 0 },
  { name: '峽谷', len: 300, hw: 8.5, bend: 1, wisp: .11, rock: .09, shade: 1 },
  { name: '深潭', len: 90, hw: 22, bend: .25, wisp: 0, rock: 0, shade: 0, song: [false, true] },      // 路變寬，鯨停下來等你唱一句：false 短、true 長
];
const CEIL = 10.5;                    // 潛水艇最高只能離谷底這麼高：岩壁比這高，翻不出去
const HU = 60, BACK = 40, AHEAD = 90; // 格子左右多寬、起點往後和終點往前多做幾公尺
const GAP = 4;                         // 岩柱離岩壁至少這麼寬才留著當路
const RING = 14;                      // 岩柱從頭到尾記幾圈半徑

function make(seed, o = {}) {
  const r = rng(seed * 7919 + 11), N = noise(), res = o.res || .25;
  const p = [r() * 9, r() * 9, r() * 9, r() * 9], ox = r(), oz = r();
  const seg = []; let L = 0; for (const q of SEG) { seg.push(Object.assign({ a: L, b: L + q.len }, q)); L += q.len; }
  const at = z => seg.find(q => z < q.b) || seg[seg.length - 1];
  /* 段落交接的地方慢慢換，不會突然變寬 */
  const blend = (z, k) => { const i = seg.indexOf(at(z)), q = seg[i], n = seg[i + 1], b = seg[i - 1]; let v = q[k]; if (n) v = mix(v, (q[k] + n[k]) / 2, smooth(q.b - 18, q.b, z)); if (b) v = mix((q[k] + b[k]) / 2, v, smooth(q.a, q.a + 18, z)); return v; };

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

  const map = { seed, L, seg, at, cx, fy, hw, bendAt, dropAt, height, CEIL, HU, res, nu, nz, z0, H, CX, FY, HW, rocks: [], wisps: [], shades: [], schools: [], jellies: [], start: { z: 8, h: 6 }, end: L - 56, song: SEG[SEG.length - 1].song };

  /* ---------- 岩柱：一根線段加一圈一圈的半徑。直的、斜的、橫跨兩壁的都是同一種東西 ---------- */
  /* 潛水艇高度的岩壁真正在哪 */
  const wallAt = (z, s) => { let u = 0; while (u < 24 && height(cx(z) + s * u, z) - fy(z) < 4.5) u += .25; return u; };
  const W3 = (u, h, z) => [cx(z) + u, fy(z) + h, z];
  function rocks() {
    for (const g of seg) for (let s = g.a + 14; g.rock && s < g.b - 6; s += 1 / g.rock) {
      const z = s + r() * 5, kind = r(), w = hw(z), R = 1.35 + r() * 1.35; let A, B, prof = [];
      if (kind < .74) {                                   // 柱子：從谷底長到比潛水艇能去的還高
        const lean = kind < .46 ? .25 : 1, du = (r() - .5) * 9 * lean, dz = (r() - .5) * 6 * lean; let u = (r() * 2 - 1) * (w - R);
        // 岩柱和岩壁之間要嘛過得去，要嘛靠死在牆上：窄縫會把船夾住（D018）
        for (const s of [-1, 1]) { const wall = wallAt(z, s), far = max(s * (u - du * .3), s * (u + du * .2)), close = min(s * (u - du * .3), s * (u + du * .2)); if (wall - far - R * 1.1 < GAP) { u += s * (wall + .4 - close); break; } }
        A = W3(u, -2.5, z - dz / 2); B = W3(u + du, 14 + r() * 7, z + dz / 2);
        for (let i = 0; i <= RING; i++) { const t = i / RING; prof.push(R * (.86 + .34 * r() + .95 * Math.exp(-t * 9)) * mix(1, .72, t)); }
      } else {                                            // 橫的：架在兩壁之間，低的躺在谷底、從上面過，高的從下面過
        const high = r() < .5, h = high ? 7.4 + r() * 1.8 : .2 + r() * 1.3, dh = (r() - .5) * (high ? 2.4 : 1.2), dz = (r() - .5) * 9; A = W3(-w - 3, h - dh, z - dz / 2); B = W3(w + 3, h + dh, z + dz / 2);
        for (let i = 0; i <= RING; i++) { const t = i / RING * 2 - 1; prof.push(R * (high ? .62 : .95) * (.84 + .36 * r() + 1.1 * abs(t) ** 5)); }
      }
      map.rocks.push({ a: A, b: B, prof, z, beam: kind >= .74, seed: r() * 99 });
    }
    const n = Math.ceil((L + BACK + AHEAD) / 8); map.near = Array.from({ length: n }, (_, i) => { const a = z0 + i * 8; return map.rocks.filter(q => max(q.a[2], q.b[2]) > a - 7 && min(q.a[2], q.b[2]) < a + 15); });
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
      if (g.rock) for (let s = g.a + 30; s < g.b; s += 62) { const z = s + r() * 20, q = free(z, 0, 7.5, 2.6, .5); if (q) map.schools.push(q); }
    }
    for (let z = 4; z < L + 40; z += 11 + r() * 13) map.jellies.push({ u: (r() * 2 - 1) * hw(z) * 1.1, h: 9 + r() * 11, z, s: .55 + r() * 1.1, hue: r(), k: r() });
  }
  /* 深潭：水母在後面和兩側圍半圈，不擋在鏡頭、船和鯨中間；上面一群魚 */
  function pool() { const z = map.end + 8; map.jellies = map.jellies.filter(q => q.z < map.end - 34 || q.z > z + 46); for (let i = 0; i < 15; i++) { const a = -.25 + i / 14 * (PI + .5) + (r() - .5) * .2, d = 24 + r() * 9, Z = z + sin(a) * d * 1.15, u = cos(a) * d; map.jellies.push({ u: cx(z) + u - cx(Z), h: (abs(u) > 17 ? 21 : 9) + r() * 9, z: Z, s: .5 + r() * .9, hue: r(), k: r() }); } map.schools.push({ x: cx(z), y: fy(z) + 15, z: z + 4 }); }
  /* 分段算，載入時才有進度；node 直接一次做完 */
  map.steps = []; for (let j = 0; j < nz; j += 200) map.steps.push(() => { for (let k = j; k < min(nz, j + 200); k++) row(k); });
  map.steps.push(rocks, things, pool);
  if (!o.lazy) { for (const f of map.steps) f(); map.steps = null; }
  return map;
}
return { make, SEG, CEIL, RING };
});
