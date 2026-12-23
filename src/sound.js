/* ============================================================
   sound.js — 聲音：全部用 Web Audio 現場合成，不用音檔（底座的寫法參考《逐日》）
   短聲和長聲是同一種樂器的兩個音；回聲照真的岩壁距離回來；影靠近時不加聲音，是別的聲音一層一層不見。
   瀏覽器要使用者按過一次才肯出聲：載入時先備好（prepare），第一次按下去放行（unlock）。
   ============================================================ */
(function () {
'use strict';
const KEY = 'xunjing.mute', VOL = .8; let ac = null, master, bus, wet, dry, broken = false, muted = false, allowed = false, noiseBuf, meter = null; const played = {}, L = {};
try { muted = localStorage.getItem(KEY) === '1'; } catch (e) { /* 不能存就算了 */ }
const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
const filt = (type, f, q = .7) => { const x = ac.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
const pan = (p, to) => { const x = ac.createStereoPanner(); x.pan.value = Math.max(-1, Math.min(1, p || 0)); x.connect(to); return x; };
function impulse(sec) { const n = ac.sampleRate * sec | 0, b = ac.createBuffer(2, n, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n, k = .38 - .33 * t; lp += ((Math.random() * 2 - 1) - lp) * k; d[i] = lp * (1 - t) ** 2.2 * Math.min(1, i / 2400); } } return b; }
function loop(type, f, q, to) { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const x = filt(type, f, q), g = gain(0, to || dry); s.connect(x); x.connect(g); s.start(0, Math.random() * 3); return { f: x.frequency, g: g.gain }; }
/* 一個音：f 從哪到哪（可以給一串），a 漸強、d 漸弱 */
function tone(t, o) {
  const s = ac.createOscillator(), g = gain(0), p = o.live ? L.whale : pan(o.pan, dry); s.type = o.wave || 'sine'; if (Array.isArray(o.f)) s.frequency.setValueCurveAtTime(new Float32Array(o.f), t, o.a + o.d); else { s.frequency.setValueAtTime(o.f, t); if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + (o.slide || o.d)); }
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(o.g, .0002), t + o.a); g.gain.exponentialRampToValueAtTime(.0001, t + o.a + o.d); let end = s; if (o.lp) { const x = filt('lowpass', o.lp); s.connect(x); end = x; } end.connect(g); g.connect(p); if (o.wet) g.connect(gain(o.wet, wet)); s.start(t); s.stop(t + o.a + o.d + .05);
}
function burst(t, o) { const s = ac.createBufferSource(), x = filt(o.type || 'bandpass', o.f, o.q), g = gain(0), p = pan(o.pan, dry); s.buffer = noiseBuf; s.loop = true; if (o.f1) { x.frequency.setValueAtTime(o.f, t); x.frequency.exponentialRampToValueAtTime(o.f1, t + o.a + o.d); } g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(o.g, t + o.a); g.gain.exponentialRampToValueAtTime(.0001, t + o.a + o.d); s.connect(x); x.connect(g); g.connect(p); if (o.wet) g.connect(gain(o.wet, wet)); s.start(t, Math.random() * 3); s.stop(t + o.a + o.d + .05); }

const SCALE = [233, 262, 294, 349, 392, 466, 523, 587];
const VOICE = {
  /* 聲波：一下往外推的低音，加上一個會記得住的音；echo 是各方向岩壁多遠 */
  ping(t, o) {
    const lg = o.long, f = lg ? 233 : 349, d = lg ? 2.6 : 1.05; tone(t, { f: lg ? 105 : 130, f1: 38, g: lg ? .55 : .40, a: .008, d: lg ? .9 : .5 }); burst(t, { type: 'lowpass', f: lg ? 900 : 1300, f1: 120, g: lg ? .22 : .14, a: .006, d: lg ? .7 : .35, wet: .5 });
    tone(t, { f, f1: f * .985, g: .17, a: lg ? .05 : .012, d, wet: 1 }); tone(t, { f: f * 2.01, g: .045, a: .01, d: d * .55, wet: .9 }); tone(t, { f: f * .5, g: .09, a: .03, d: d * .9, wet: .5 });
    for (const e of o.echo || []) tone(t + e.delay, { f: f * .992, g: .06 * e.gain, a: .02, d: d * .5, pan: e.pan, wet: .7, lp: 900 - 500 * (1 - e.gain) });
  },
  /* 鯨歌：長長的滑音；遠的比較悶 */
  sing(t, o) { const n = o.near, c = [147, 156, 175, 208, 262, 294, 277, 233, 185, 165], k = .16 + .20 * n, lp = 350 + 900 * n; tone(t, { f: c, g: k, a: .9, d: 2.7, pan: o.pan, live: o.live, wet: 1.4, lp }); tone(t, { f: c.map(x => x * 2.005), g: k * .22, a: 1.1, d: 2.2, pan: o.pan, live: o.live, wet: 1.2, lp: lp * 1.6 }); tone(t + .1, { f: c.map(x => x * .5), g: k * .5, a: .8, d: 3, pan: o.pan, live: o.live, wet: .9, lp }); },
  answer(t, o) { const n = o.near, c = [196, 220, 262, 330, 349, 349, 330, 294], k = .20 + .22 * n, lp = 450 + 1100 * n; tone(t, { f: c, g: k, a: .4, d: 2.4, pan: o.pan, live: o.live, wet: 1.4, lp }); tone(t, { f: c.map(x => x * 1.5), g: k * .20, a: .6, d: 2, pan: o.pan, live: o.live, wet: 1.3, lp: lp * 1.6 }); tone(t, { f: c.map(x => x * .5), g: k * .55, a: .4, d: 2.7, pan: o.pan, live: o.live, wet: .9, lp }); },
  /* 對唱的兩個音：你的是船的聲音，牠的低八度、像用身體在唱 */
  note(t, o) {
    if (!o.whale) return VOICE.ping(t, { long: o.long }); const f = o.long ? 116.5 : 174.6, d = o.long ? 1.7 : .55, a = o.long ? .22 : .06, c = o.long ? [.94, 1, 1, 1.01, 1, .985] : [.9, 1, 1, .97];
    for (const [r, g, lp] of [[1, .34, 900], [2, .15, 1400], [3, .055, 2200], [.5, .16, 400]]) tone(t, { f: c.map(x => x * f * r), g, a, d, live: o.live, wet: 1.1, lp }); },
  no(t) { tone(t, { f: [147, 156, 139, 131], g: .16, a: .15, d: .9, wet: 1.1, lp: 700 }); tone(t, { f: [294, 312, 278, 262], g: .04, a: .15, d: .8, wet: 1, lp: 1200 }); },
  duet(t, o) { if (!o.solo) VOICE.answer(t, { near: .9, pan: .2 }); },
  /* 進到新的一段：很低的一口氣；海溝底遠遠的別的鯨；結局每唱完一句，多幾頭回應 */
  enter(t) { tone(t, { f: 58.3, f1: 49, g: .16, a: 1.4, d: 3.4, wet: 1 }); tone(t + .5, { f: 233, g: .03, a: 1, d: 3, wet: 1.3 }); }, far(t, o) { VOICE.sing(t, { near: .02, pan: o.side * .9 }); },
  part(t, o) { tone(t, { f: 58, f1: 32, g: .4, a: .03, d: 2 }); [[-.7, 1], [.6, 1.26], [-.2, .75]].forEach(([p, r], i) => { const c = [196, 233, 262, 294, 294, 277, 262].map(x => x * r * (1 + .12 * o.n)), T0 = t + .25 + i * .6; tone(T0, { f: c, g: .15, a: .5, d: 2.6, pan: p, wet: 1.4, lp: 900 }); tone(T0, { f: c.map(x => x * .5), g: .10, a: .4, d: 2.8, pan: p, wet: 1, lp: 500 }); }); },
  /* 唱對了：兩個音疊成一個和弦，從低到高一層一層打開 */
  yes(t, o) {
    if (o.solo) VOICE.answer(t, { near: .35, pan: .1 }); if (o.last) for (let i = 0; i < 8; i++) VOICE[i % 2 ? 'answer' : 'sing'](t + 1.2 + i * 1.5, { near: .2 + .5 * Math.random(), pan: Math.random() * 1.8 - .9 });
    tone(t, { f: 52, f1: 29, g: .55, a: .03, d: 2.6 }); burst(t, { type: 'lowpass', f: 240, f1: 1800, g: .10, a: 1.6, d: 3.4, wet: 1 });
    [[0, .35], [.42, 2.8]].forEach(([w, d], i) => { for (const [r, g] of [[1, .22], [2, .09], [.5, .15]]) tone(t + w, { f: [.96, 1, 1, 1].map(x => x * (i ? 233 : 349) * r), g, a: i ? .2 : .05, d, wet: 1.3, lp: 1700, pan: -.2 }); });
    [[58.3, .20], [87.3, .12], [116.5, .12], [146.8, .09], [174.6, .085], [233.1, .075], [293.7, .06], [349.2, .05], [440, .032], [587.3, .02]].forEach(([f, g], i) => { tone(t + .9 + i * .34, { f, g, a: 1.9, d: 7.5 - i * .25, wet: 1.2, pan: (i % 2 ? 1 : -1) * i * .07 }); tone(t + .9 + i * .34, { f: f * 1.004, g: g * .6, a: 2.2, d: 7, wet: 1.2, pan: (i % 2 ? -1 : 1) * i * .06 }); });
    const S = [932, 1047, 1175, 1397, 1568, 1865]; for (let i = 0; i < 22; i++) tone(t + 1.6 + i * .42 + Math.random() * .2, { f: S[Math.random() * 6 | 0], g: .016 + Math.random() * .016, a: .008, d: 1.1 + Math.random(), wet: 1.2, pan: Math.random() * 1.6 - .8 });
    VOICE.answer(t + 3.4, { near: .9, pan: .5 }); VOICE.sing(t + 6.6, { near: .8, pan: -.5 }); },
  /* 被聲波叫醒的生物回一聲。音都落在同一個五聲音階（跟短聲、長聲合得起來），疊在一起也不會吵 */
  wake(t, o) {
    const n = SCALE.length, q = SCALE[Math.min(n - 1, (o.tone || 0) * n | 0)], g = o.g;
    if (o.k === 'jelly') { tone(t, { f: q * 2, f1: q * 1.992, g: .12 * g, a: .012, d: 1.7, pan: o.pan, wet: 1.3 }); tone(t, { f: q * 5.52, g: .018 * g, a: .004, d: .5, pan: o.pan, wet: 1 }); }                  // 水母：玻璃杯
    else if (o.k === 'weed') tone(t, { f: q, f1: q * 1.02, g: .040 * g, a: .005, d: .32, pan: o.pan, wet: .8, wave: 'triangle', lp: 1400 });                                                    // 海葵：很小聲地撥一下
    else if (o.k === 'fish') { burst(t, { f: 2600, f1: 1500, q: 1.1, g: .10 * g, a: .05, d: .55, pan: o.pan, wet: .5 }); for (let i = 0; i < 6; i++) burst(t + .04 + i * .05 + Math.random() * .03, { f: 3200 + Math.random() * 1500, q: 5, g: .06 * g, a: .004, d: .05, pan: (o.pan || 0) + Math.random() * .5 - .25 }); }      // 魚群：一陣翻動
    else for (let i = 0; i < 4; i++) tone(t + i * .055 + Math.random() * .04, { f: SCALE[(Math.random() * n) | 0] * 4, g: .034 * g, a: .004, d: 1 + Math.random(), pan: (o.pan || 0) + Math.random() * .6 - .3, wet: 1.4 });      // 骨頭上的細絲：一串風鈴
  },
  bubble(t, o) { const f = 240 + Math.random() * 380; tone(t, { f, f1: f * 2.1, slide: .07, g: .075 * o.g, a: .006, d: .08, pan: o.pan, wet: .3 }); },
  shutter(t) { burst(t, { f: 2400, q: .8, g: .16, a: .002, d: .035 }); burst(t + .075, { f: 1500, q: .9, g: .12, a: .002, d: .05 }); },
  wisp(t, o) { const f = [523, 587, 698, 784, 880, 1047][o.n % 6]; tone(t, { f, g: .055, a: .006, d: .6, wet: .9 }); tone(t, { f: f * 2.76, g: .012, a: .004, d: .25, wet: .7 }); },
  hit(t, o) { const h = .5 + .5 * o.hard; tone(t, { f: 95, f1: 34, g: .6 * h, a: .004, d: .4 }); burst(t, { type: 'lowpass', f: 1500, f1: 160, g: .45 * h, a: .004, d: .4, wet: .6 }); for (const [r, g] of [[1, .10], [1.58, .07], [2.24, .05], [3.1, .025]]) tone(t, { f: 168 * r, g: g * h, a: .003, d: 1.1 / r, wet: .7 }); },
  /* 被碰到：不是尖叫，是一瞬間什麼聲音都被吸走 */
  touch(t) { tone(t, { f: 58, f1: 24, g: .7, a: .05, d: 2.2 }); bus.frequency.cancelScheduledValues(t); bus.frequency.setTargetAtTime(110, t, .06); bus.frequency.setTargetAtTime(16000, t + 2.1, .7); },
  quiet(t) { tone(t, { f: 92, f1: 30, g: .16, a: .02, d: 1.1 }); }, wake(t) { tone(t, { f: 34, f1: 82, slide: .6, g: .13, a: .1, d: .8 }); },
  empty(t) { tone(t, { f: 180, f1: 26, slide: 2.2, g: .20, a: .02, d: 2.4, wet: .5 }); },
  carry(t) { VOICE.answer(t, { near: 1, pan: 0 }); [98, 147, 196, 247].forEach((f, i) => tone(t + .8 + i * .5, { f, g: .06, a: 1.6, d: 4.5, wet: 1.2 })); },
  end(t) { VOICE.sing(t, { near: .7, pan: -.4 }); [98, 147, 196, 233, 294, 392].forEach((f, i) => tone(t + .6 + i * .45, { f, g: .055, a: 1.8, d: 6, wet: 1.2 })); },
  creak(t, o) { const f = 70 + Math.random() * 90; tone(t, { f: [f, f * 1.08, f * .94, f * 1.12, f * .9], g: .05 + .06 * o.deep, a: .06, d: .5 + Math.random() * .8, pan: Math.random() * 1.6 - .8, wet: 1.2, wave: 'triangle', lp: 700 }); },
  heart(t, o) { tone(t, { f: 56, f1: 36, g: .22 * o.g, a: .012, d: .16 }); tone(t + .23, { f: 48, f1: 32, g: .15 * o.g, a: .012, d: .18 }); },
  breath(t, o) { burst(t, { f: 520, f1: 760, q: .8, g: .020 * o.g, a: .9, d: .5 }); burst(t + 1.9, { f: 620, f1: 330, q: .7, g: .026 * o.g, a: .5, d: 1.3 }); },
};

function prepare() {
  if (ac || broken) return;
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)(); noiseBuf = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate); { const d = noiseBuf.getChannelData(0); let s = 7; for (let i = 0; i < d.length; i++) { s = s * 16807 % 2147483647; d[i] = s / 1073741823.5 - 1; } }
    master = gain(muted ? 0 : VOL); const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; bus = filt('lowpass', 16000, .5); bus.connect(comp); comp.connect(master); master.connect(ac.destination); bus = Object.assign(bus, {});
    dry = gain(1, bus); wet = gain(1); const cv = ac.createConvolver(); cv.buffer = impulse(5); wet.connect(cv); cv.connect(gain(.9, bus));
    L.sea = loop('lowpass', 150, .5); L.swirl = loop('bandpass', 380, .9); L.hiss = loop('bandpass', 1900, .6); L.pad = []; for (const [f, g] of [[49, .10], [73.6, .06], [98.3, .035], [146.6, .016]]) { const o = ac.createOscillator(), v = gain(0, dry), w = gain(.5, wet); v.connect(w); o.frequency.value = f; o.connect(v); o.start(); L.pad.push([v.gain, g]); }
    { const o = ac.createOscillator(), p = ac.createOscillator(), x = filt('lowpass', 210, 1.2), g = gain(0, dry); o.type = 'sawtooth'; o.frequency.value = 41; p.type = 'triangle'; p.frequency.value = 82.6; o.connect(x); p.connect(x); x.connect(g); o.start(); p.start(); L.engine = { g: g.gain, f: o.frequency, f2: p.frequency, c: x.frequency }; }
    L.whale = pan(0, dry);      // 鯨歌都從這裡出去：牠的左右每一格更新，唱到一半你轉頭，聲音也跟著轉
    // 每一段自己的底：微光頭頂的水面、鯨骨裡的合唱、熱泉的悶滾
    L.air = loop('bandpass', 2600, .5); L.sun = [698, 1047].map(f => { const o = ac.createOscillator(), v = gain(0, wet); o.frequency.value = f; o.connect(v); o.start(); return v.gain; });
    { const x = filt('bandpass', 520, .8), g = gain(0, wet); L.nave = g.gain; x.connect(g); for (const f of [116.5, 174.6, 233, 293.7]) for (const k of [.997, 1.004]) { const o = ac.createOscillator(); o.type = 'triangle'; o.frequency.value = f * k; o.connect(x); o.start(); } }
    L.ventPan = pan(0, dry); L.vent = loop('lowpass', 95, .8, L.ventPan); L.boil = loop('bandpass', 260, 1.4, L.ventPan);
    { const o = ac.createOscillator(), g = gain(0, dry); o.frequency.value = 175; o.connect(g); g.connect(gain(.6, wet)); o.start(); L.charge = { g: g.gain, f: o.frequency }; } L.grind = loop('bandpass', 260, 2.2);
  } catch (e) { broken = true; ac = null; }
}
let nextBeat = 0, nextBreath = 0, nextCreak = 4, nextBubble = 0, still = false;
const HERE = { sky: 0, bones: 0, solo: 0, vent: 0, pan: 0 };
window.Sound = {
  prepare, unlock() { allowed = true; prepare(); if (ac && ac.state !== 'running') ac.resume(); },
  play(name, o = {}) { played[name] = (played[name] || 0) + 1; if (!ac || !allowed || !VOICE[name]) return; try { VOICE[name](ac.currentTime + .005, o); } catch (e) { /* 一個聲音壞掉不影響玩 */ } },
  /* 每格：s = { speed 0～1、quiet、dread 0～1、charge 0～1、deep 0～1、hush 整體安靜多少、alive 船有沒有電 } */
  update(s) {
    if (!ac || ac.state !== 'running') return; const t = ac.currentTime, set = (p, x, k = .25) => p.setTargetAtTime(x, t, k), h = 1 - (s.hush || 0), k = n => h * Core.smooth(1, .5, s.dread + n * .22), sw = .5 + .5 * Math.sin(t * .23), run = s.quiet || !s.alive ? 0 : 1, q = s.place || HERE, low = 1 - .82 * q.solo;      // low：影的地盤什麼都沒有，只剩自己的引擎和船殼
    set(L.sea.g, .24 * k(0) * (run ? 1 : .55) * low, .5); set(L.sea.f, 130 + 60 * sw); set(L.swirl.g, .060 * low * k(1) * (.4 + .6 * sw), .6); set(L.swirl.f, 330 + 160 * Math.sin(t * .17)); set(L.hiss.g, .010 * low * k(2) * run, .6); L.pad.forEach(([g, v], i) => set(g, v * low * k(i > 1 ? 2 : 1) * (.6 + .4 * Math.sin(t * (.11 + i * .037) + i * 2)), .8));
    set(L.whale.pan, s.whale || 0, .15); set(L.air.g, .030 * q.sky * h * (.55 + .45 * Math.sin(t * .41)), .6); L.sun.forEach((g, i) => set(g, .016 * q.sky * k(1) * (.5 + .5 * Math.sin(t * (.19 + i * .07) + i * 2)), .8)); set(L.nave, .13 * q.bones * k(1) * (.7 + .3 * Math.sin(t * .29)), .9);
    set(L.ventPan.pan, q.pan * .8, .3); set(L.vent.g, .55 * q.vent * h, .5); set(L.boil.g, .10 * q.vent * h * (.6 + .4 * Math.sin(t * 3.1) * Math.sin(t * 1.7)), .15); if (q.vent * h > .12 && t > nextBubble) { VOICE.bubble(t, { g: q.vent * h, pan: q.pan * .8 }); nextBubble = t + .08 + Math.random() * .5; }
    set(L.engine.g, run * h * (.016 + .056 * s.speed), run ? .3 : .12); set(L.engine.f, 30 + 13 * s.speed); set(L.engine.f2, 61 + 25 * s.speed); set(L.engine.c, 120 + 130 * s.speed); set(L.grind.g, s.scrape ? .30 * h : 0, .04); set(L.grind.f, 210 + 90 * Math.sin(t * 13)); set(L.charge.g, s.charge > 0 ? .02 + .05 * s.charge : 0, .05); set(L.charge.f, 150 + 85 * s.charge, .08);
    const tense = Math.max(s.quiet ? .75 : 0, s.dread * .9) * h; if (tense > .15 && t > nextBeat) { VOICE.heart(t + .02, { g: tense }); nextBeat = t + 1.15 - .5 * s.dread; } if (s.quiet && h > .5 && t > nextBreath) { VOICE.breath(t + .3, { g: 1 }); nextBreath = t + 4.3; }
    if (t > nextCreak && h > .5) { if (s.dread < .4) VOICE.creak(t, { deep: s.deep }); nextCreak = t + (4 + 9 * Math.random()) * (1.7 - 1.1 * s.deep); }      // 越深，船殼越常響
  },
  get muted() { return muted; }, setMuted(m) { muted = !!m; try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (e) { /* 不能存就算了 */ } if (master) master.gain.setTargetAtTime(muted ? 0 : VOL, ac.currentTime, .05); },
  /* 拍照：時間停住，聲音像隔著一層水 */
  still(on) { still = on; if (ac) bus.frequency.setTargetAtTime(on ? 900 : 16000, ac.currentTime, on ? .12 : .3); }, get stillness() { return still; },
  suspend(on) { if (ac && allowed) { if (on) ac.suspend(); else ac.resume(); } },
  /* 給測試用 */
  get played() { return played; }, get state() { return ac ? ac.state : broken ? 'broken' : 'off'; },
  get mix() { return ac ? { whale: L.whale.pan.value, air: L.air.g.value, nave: L.nave.value, vent: L.vent.g.value, sea: L.sea.g.value, cut: bus.frequency.value } : null; },
  tap() { return ac ? { ac, out: master } : null; },
  rms() { if (!ac) return 0; if (!meter) { meter = ac.createAnalyser(); meter.fftSize = 8192; master.connect(meter); } const d = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(d); let s = 0; for (const x of d) s += x * x; return Math.sqrt(s / d.length); },
};
})();
