// 效能測試（P1～P6）：真顯卡、1920×1080。跑法：node tests/perf.cjs，約 80 秒；後面加 P6 只跑手機那條，約 25 秒
// 一定要單獨跑，跑的時候電腦不要做別的事（D007）。exit 0 通過、1 沒過、2 測試自己壞掉
'use strict';
const path = require('path'), HTML = 'file:///' + path.join(__dirname, '../index.html').replace(/\\/g, '/') + '?map=7';      // 固定同一張圖，前後兩次才能比
function loadPlaywright() {
  const a = process.env.APPDATA || '', tried = []; for (const t of ['playwright', path.join(a, 'npm/node_modules/@playwright/mcp/node_modules/playwright'), path.join(a, 'npm/node_modules/@playwright/cli/node_modules/playwright'), path.join(a, 'npm/node_modules/playwright')]) { try { return require(t); } catch (e) { tried.push(t); } }
  console.error('找不到 Playwright，找過：\n  ' + tried.join('\n  ')); process.exit(2);
}
const FPS = 55, BOOT = 6000, HITCH = 100;                // 及格線：平均至少幾 fps、開場最多幾毫秒、發出聲波時最久那格幾毫秒
const SEG = [['標題', '__game.toTitle()'], ['微光', '__game.jump({z:__game.z(0,.4)})'], ['峽谷', '__game.jump({z:__game.z(1,.4)})'], ['鯨落', '__game.jump({z:__game.map.bones.z0+14})'], ['影地盤', '__game.jump({z:__game.z(3,.25)})'], ['海溝底', '__game.jump({z:__game.z(4,.3)})'], ['唱對了', '__game.sing({wt:1})'], ['結局', '__game.sing({stage:4,wt:2})']];
let bad = 0; const say = (id, good, t) => { if (!good) bad++; console.log(`${good ? '✔' : '✘'} ${id} ${t}`); };
const flips = a => { let n = 0, d = 0; for (let i = 1; i < a.length; i++) { const s = Math.sign(a[i] - a[i - 1]); if (d && s !== d) n++; d = s; } return n; }, end = a => a[a.length - 1];

async function desktop(b) {
    const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 } })).newPage(); p.on('pageerror', e => say('錯誤', false, e.message)); await p.goto(HTML); await p.waitForFunction(() => window.ready, null, { timeout: 60000 });
    const boot = await p.evaluate(() => { const g = __game.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return { ms: __game.bootMs, bar: __game.bar, gpu: e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '' }; }); console.log(boot.gpu); if (/SwiftShader|Basic Render/i.test(boot.gpu)) { console.error('這是軟體算圖，數字沒有意義'); process.exit(2); }
    await p.evaluate(() => { __game.auto = true; __game.keepOnBlur = true; }); const seg = [];
    for (const [n, js] of SEG) {
      const r = await p.evaluate(async js => { eval(js); await new Promise(r => setTimeout(r, 1500)); const a = []; __game.onFrame = d => a.push(d * 1000); await new Promise(r => setTimeout(r, 3500)); __game.onFrame = null; a.sort((x, y) => x - y); const q = __game.quality; return { fps: 1000 * a.length / a.reduce((x, y) => x + y, 0), p95: a[Math.floor(a.length * .95)], max: a[a.length - 1], gpu: q.gpu, cpu: __game.cpu, scale: q.scale }; }, js); seg.push([n, r]);
      console.log(`    ${n.padEnd(4, '　')} ${r.fps.toFixed(1)} fps　95% 在 ${r.p95.toFixed(1)}ms 內、最久 ${r.max.toFixed(0)}　顯卡 ${r.gpu.toFixed(1)}ms　CPU ${r.cpu.toFixed(1)}ms　內部解析度 ${r.scale}`);
    }
    const slow = seg.reduce((a, c) => c[1].fps < a[1].fps ? c : a), g = Math.max(...seg.map(s => s[1].gpu)), heavy = seg.reduce((a, c) => c[1].scale < a[1].scale ? c : a); say('P1', slow[1].fps >= FPS, `每一段都在 ${FPS} fps 以上，最慢的是${slow[0]} ${slow[1].fps.toFixed(1)} fps`); say('P2', g > 0 && g < 16.7, `顯卡最多花 ${g.toFixed(1)}ms，離 16.7ms 還剩 ${(16.7 - g).toFixed(1)}ms；最重的是${heavy[0]}（內部解析度 ${heavy[1].scale}）`);
    // P3：把視窗放大成 2560×1440 加重負擔，再變回來
    const watch = async (w, h) => { await p.setViewportSize({ width: w, height: h }); return p.evaluate(async () => { const q = __game.quality, a = [q.scale]; __game.jump({ z: 300 }); __game.onFrame = () => { if (q.scale !== a[a.length - 1]) a.push(q.scale); }; await new Promise(r => setTimeout(r, 5000)); __game.onFrame = null; return a; }); };
    const up = await watch(2560, 1440), back = await watch(1920, 1080); say('P3', end(up) < up[0] - .03 && end(back) > back[0] + .03 && flips(up) < 3 && flips(back) < 3, `加重 ${up.join('→')}；變回來 ${back.join('→')}`);
    say('P4', boot.ms < BOOT && boot.bar.every((v, i) => !i || v >= boot.bar[i - 1]) && boot.bar.length > 8, `載入 ${(boot.ms / 1000).toFixed(1)} 秒，進度更新 ${boot.bar.length} 次`);
    // P5：連續發聲，圈數疊到最多的時候，有沒有哪一格卡住
    const hitch = await p.evaluate(async () => { __game.auto = false; const pings = []; __game.input = { turn: 0, lift: 0, sing: false, quiet: false }; __game.jump({ z: 230, energy: 100 }); await new Promise(r => setTimeout(r, 600)); const a = []; let since = 9; __game.onFrame = d => { since += d; a.push([d * 1000, since]); __game.input.sing = performance.now() % 1300 < 60; const n = __game.world.count.short; if (n !== pings.length) { pings.push(1); since = 0; } }; await new Promise(r => setTimeout(r, 6500)); __game.onFrame = null; __game.input = null; return { n: pings.length, near: Math.max(...a.filter(q => q[1] < .3).map(q => q[0])), max: Math.max(...a.map(q => q[0])), waves: __game.world.pulses.length }; });
    say('P5', hitch.n >= 4 && hitch.near < HITCH, `連發 ${hitch.n} 聲、同時 ${hitch.waves} 圈，發聲後 0.3 秒內最久一格 ${hitch.near.toFixed(0)}ms`); await p.close();
}
/* P6：手機模式不看顯卡計時，只看每幀間隔。先開一個撐不住的大畫布，再縮回手機大小。真手機跑多快這裡量不到
   沒有視窗的瀏覽器不等顯卡，會先連送一百多格、再一口氣卡住好幾秒，真的螢幕不會這樣；所以每格讀一個點，逼它等顯卡做完，間隔才是真的 */
async function mobile(b) {
    const m = await (await b.newContext({ viewport: { width: 2560, height: 1440 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).newPage(); m.on('pageerror', e => say('錯誤', false, e.message)); await m.goto(HTML); await m.waitForFunction(() => window.ready, null, { timeout: 60000 });
    const phone = async (w, h, sec) => { await m.setViewportSize({ width: w, height: h }); return m.evaluate(async sec => { const q = __game.quality, a = [q.scale], gl = __game.renderer.getContext(), dot = new Uint8Array(4); __game.auto = true; __game.keepOnBlur = true; __game.jump({ z: 300 }); __game.onFrame = () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); if (q.scale !== a[a.length - 1]) a.push(q.scale); }; await new Promise(r => setTimeout(r, sec * 1000)); __game.onFrame = null; return a; }, sec); };
    const big = await phone(2560, 1440, 8), small = await phone(844, 390, 12), kind = await m.evaluate(() => ({ touch: G.touch, gpu: __game.quality.gpu, lo: __game.quality.lo })); say('P6', kind.touch && !kind.gpu && end(big) < big[0] - .03 && end(big) >= kind.lo && flips(big) < 2 && end(small) > small[0] + .03 && !flips(small), `手機模式：太重時 ${big.join('→')}（最低 ${kind.lo}）；變輕後 ${small.join('→')}`);
}

(async () => {
  const b = await loadPlaywright().chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  try { if (process.argv[2] !== 'P6') await desktop(b); await mobile(b); } finally { await b.close(); }
  console.log(bad ? `\n效能：${bad} 條沒過` : '\n效能：全部通過'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('測試自己壞了：', e); process.exit(2); });
