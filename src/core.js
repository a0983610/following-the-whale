/* ============================================================
   core.js — 最底層的數學、有種子的亂數、接得起來的雜訊。不碰 three，node 也能載
   座標：前進 +Z、上 +Y、畫面的右邊是 -X；單位公尺
   ============================================================ */
(function (root, make) {
  const api = make();
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Core = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
'use strict';
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

/* 同一個種子，同一串數字 */
const rng = s => () => {
  s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296;
};

/* 四邊接得起來的雜訊（0～255）：R 大團、G 中、B 細、A 白雜訊。做法同樣張，方向改成查表，快三倍 */
function noiseData(N, seed) {
  const rnd = rng(seed), C = new Float32Array(65536), S = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) { const a = rnd() * Math.PI * 2; C[i] = Math.cos(a); S[i] = Math.sin(a); }
  const n2 = (x, y, p, s) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const x0 = ix % p * 7, x1 = (ix + 1) % p * 7, y0 = iy % p * 251 + s * 1031, y1 = (iy + 1) % p * 251 + s * 1031;
    const a = x0 + y0 & 65535, b = x1 + y0 & 65535, c = x0 + y1 & 65535, d = x1 + y1 & 65535;
    const A = C[a] * fx + S[a] * fy, B = C[b] * (fx - 1) + S[b] * fy, E = C[c] * fx + S[c] * (fy - 1), F = C[d] * (fx - 1) + S[d] * (fy - 1);
    return (A + (B - A) * u) * (1 - v) + (E + (F - E) * u) * v;
  };
  const fbm = (x, y, p, oct, s) => { let a = 1, r = 0, t = 0; for (let o = 0; o < oct; o++) { r += a * n2(x * p, y * p, p, s + o); t += a; a *= .5; p *= 2; } return r / t; };
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = (y * N + x) * 4, u = x / N, v = y / N;
    d[i] = 255 * clamp(.5 + fbm(u, v, 4, 5, 1) * 1.15); d[i + 1] = 255 * clamp(.5 + fbm(u, v, 13, 4, 11) * 1.15); d[i + 2] = 255 * clamp(.5 + fbm(u, v, 41, 2, 23) * 1.05); d[i + 3] = 255 * rnd();
  }
  return d;
}
/* 雜訊只算一次，遊戲的貼圖和地形共用 */
const NOISE = 512; let shared = null;
const noise = () => shared || (shared = noiseData(NOISE, 23));
/* 讀雜訊（0～1，雙線性，跟顯卡讀出來的一樣）；c 是第幾層 */
function tap(d, u, v, c) {
  const N = NOISE; u = (u - Math.floor(u)) * N - .5; v = (v - Math.floor(v)) * N - .5;
  const ix = Math.floor(u), iy = Math.floor(v), fx = u - ix, fy = v - iy, x0 = ix & N - 1, x1 = ix + 1 & N - 1, y0 = (iy & N - 1) * N, y1 = (iy + 1 & N - 1) * N;
  const a = d[(y0 + x0) * 4 + c], b = d[(y0 + x1) * 4 + c], e = d[(y1 + x0) * 4 + c], f = d[(y1 + x1) * 4 + c];
  return ((a + (b - a) * fx) * (1 - fy) + (e + (f - e) * fx) * fy) / 255;
}
return { clamp, mix, smooth, damp, rng, noise, tap, NOISE };
});
