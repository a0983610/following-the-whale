/* ============================================================
   guide.js — 邊玩邊教：現在該跟玩家說哪一句（見 開發筆記 D021）
   兩種話：「課」一次只教一件事，玩家做到了才換下一句；「插話」是剛剛發生了什麼、為什麼。插話優先。
   只決定說什麼，不碰畫面，node 能直接測。kb：玩家用鍵盤，就講鍵盤的鍵；touch：用手指，就講畫面的哪一邊。
   ============================================================ */
(function (root, make) {
  const node = typeof module !== 'undefined' && module.exports, api = make(node ? require('./rules.js') : root.Rules);
  if (node) module.exports = api; else root.Guide = api;
})(typeof window !== 'undefined' ? window : globalThis, function (Rules) {
'use strict';
const { K } = Rules, { abs, hypot } = Math;
const TAP = g => g.touch ? '<b>右半邊</b>' : g.kb ? '<b>空白鍵</b>' : '<b>左鍵</b>', HUSH = g => g.touch ? '<b>靜默</b>' : g.kb ? '<b>Shift</b>' : '<b>右鍵</b>', sung = w => w.count.short + w.count.long;
const ahead = (w, d) => w.wisps.some(q => q.on && q.z > w.z + 3 && hypot(q.x - w.x, q.y - w.y, q.z - w.z) < d), dark = w => Rules.lit(w, w.x + Math.sin(w.yaw) * 12, w.y, w.z + Math.cos(w.yaw) * 12) < .3;
const hunting = w => w.shades.some(s => s.state !== 'leave');

/* 課：when 時機到了才說、done 做到了就換下一句、max 最多說幾秒、skip 已經用不上就跳過、once 被打斷就不再說 */
const LESSONS = [
  { key: 'goal', text: () => '跟著那頭鯨，潛到海的<b>最底</b>', max: 4 },
  { key: 'steer', text: g => g.touch ? '按住<b>左半邊</b>，往想去的方向滑' : g.kb ? '按 <b>W A S D</b> 轉方向' : '移動<b>滑鼠</b>轉方向', done: (w, g) => g.steer > .7, max: 9 },
  { key: 'short', when: dark, text: (g, w) => Rules.dim(w) > 6 ? `點一下${TAP(g)}，出一聲　聽聽看遠處有什麼` : `看不到路了　點一下${TAP(g)}，出一聲`, start: (w, g) => { g.n = sung(w); }, done: (w, g) => sung(w) > g.n, max: 1e9 },
  { key: 'cost', text: () => '每出一聲，船的<b>暖光</b>就小一點。暖光就是你的電', max: 5 },
  { key: 'wisp', when: w => ahead(w, 24), text: () => '綠色的小光團是電，開過去撿', start: (w, g) => { g.n = w.count.wisp; }, done: (w, g) => w.count.wisp > g.n, max: 9, skip: w => w.stage > 0 },
  { key: 'long', when: dark, text: g => `按住${TAP(g)}，圈圈滿了再放開　看得更遠`, start: (w, g) => { g.n = w.count.long; }, done: (w, g) => w.count.long > g.n, max: 9, skip: w => w.count.long > 0 || w.stage > 1 },
  { key: 'quiet', when: w => !hunting(w) || w.nearShade > 48, text: g => `按住${HUSH(g)}，關燈躲起來　誰都聽不到你`, done: w => w.quietT > 1.1, max: 12, skip: w => w.quietT > 1.1 },
  { key: 'shade', when: w => w.nearShade < 46, text: () => '前面有<b>影</b>：不會亮的那一塊。牠看不見，只聽得到', max: 6, once: true },
];
/* 插話：剛剛發生了什麼。times 最多說幾次、now 立刻蓋過正在說的 */
const SAY = {
  heard: { text: (g, e) => e.engine ? `太近了，牠聽到引擎　按住${HUSH(g)}躲起來` : '牠聽到了！會順著亮點，去你剛才<b>出聲的地方</b>　快離開那裡', sec: 5.5, times: 3 },
  giveup: { text: () => '牠撲了空，沉下去了', sec: 3.2, times: 2 },
  touch: { text: () => '被影碰到：燈滅兩秒，電少一大截', sec: 4.2, times: 3, now: true },
  hit: { text: () => '撞到岩壁　電會變少', sec: 3, times: 2 },
  loud: { text: () => '聲音太密了　再吵下去會把影引來', sec: 4, times: 2 },
  summon: { text: () => '太吵了！前面有一隻影醒過來，往你這裡來', sec: 5, times: 3, now: true },
  low: { text: () => '快沒電了　撿綠色光團補一點', sec: 4.5, times: 2 },
  enter: { text: (g, e) => e.stage === 3 ? '鯨不唱了　這一段只能靠自己' : e.stage === 4 ? '這裡沒有影了　慢慢游到最深處' : '', sec: 5, times: 9 },      // 進到新的一段
  empty: { text: () => '沒電了', sec: 2.2, times: 99, now: true }, carry: { text: () => '那頭鯨來接你了', sec: 4.4, times: 99, now: true }, rescued: { text: (g, e) => `牠把你帶回${e.stage ? '上次唱歌的地方' : '起點'}　電補回來了，再試一次`, sec: 5, times: 99, now: true },
};

/* 對唱：每個階段說一句。第三次還沒對，就照著記號唱 */
const DUET = {
  come: (g, d) => d.solo ? '這裡沒有人等你' : d.songs.length > 1 ? '黑暗裡，還有別的鯨在聽' : '牠停下來等你了', sing: (g, d) => d.songs.length > 1 ? (d.part ? '' : '學過的三句，一句一句唱給牠們聽') : '牠在唱歌，先聽牠唱完',
  listen: (g, d) => d.solo ? (d.tries >= 2 ? '唱唱看：<b>短、長</b>' : '唱一句你學過的　看牠聽不聽得到') : d.tries >= 2 ? `照著上面的記號唱：<b>${d.song.map(q => q ? '長' : '短').join('、')}</b>` : d.part ? '換你唱' : `換你唱回去　點一下${TAP(g)}是<b>短</b>，按住再放開是<b>長</b>`, no: (g, d) => d.solo ? '沒有回應　再唱一次' : '不太一樣，牠再唱一次',
};

const create = () => ({ i: 0, on: false, t: 0, rest: .9, steer: 0, n: 0, say: null, queue: [], said: {}, kb: false, touch: false, off: false, cheer: 0, show: null });
/* 發生事情時叫一次 */
function tell(g, name, e = {}) {
  const s = SAY[name]; if (!s || g.off || (g.said[name] || 0) >= s.times) return; if (!s.now && (g.queue.some(q => q.name === name) || (g.say && g.say.name === name))) return;
  const q = { name, text: s.text(g, e), t: s.sec }; if (!q.text) return; g.said[name] = (g.said[name] || 0) + 1; if (s.now) { g.queue = []; g.say = q; } else g.queue.push(q);
}
/* 每格叫一次，回傳現在該顯示的 { key, text, done }，沒有就是 null */
function update(g, w, dt) {
  if (g.off) return g.show = null; g.steer += (abs(w.turn) + abs(w.lift)) * dt; g.cheer -= dt;
  if (w.state === 'run') { if (w.noise > K.N_MAX * .8 && w.summon <= 0 && !w.map.at(w.z).calm) { if (!g.loud) tell(g, 'loud'); g.loud = true; } else if (w.noise < K.N_MAX * .5) g.loud = false; if (w.energy < 16) { if (!g.low) tell(g, 'low'); g.low = true; } else if (w.energy > 26) g.low = false; }
  if (w.state === 'duet') { g.say = null; g.queue = []; g.on = false; const f = DUET[w.duet.phase], t = f ? f(g, w.duet) : ''; return g.show = t ? { key: 'duet-' + w.duet.phase, text: t, done: false } : null; }
  if (g.say && (g.say.t -= dt) <= 0) { g.say = null; g.rest = .5; } if (!g.say && g.queue.length) g.say = g.queue.shift();
  if (g.say && g.on && LESSONS[g.i].once) { g.i++; g.on = false; }
  if (g.say) return g.show = { key: g.say.name, text: g.say.text, done: false };
  if (w.state !== 'run') { g.on = false; return g.show = null; }
  if ((g.rest -= dt) > 0) return g.show = g.cheer > 0 ? { key: g.last.key, text: g.last.text, done: true } : null;      // 做到了，讓那句話亮一下再收
  while (!g.on && g.i < LESSONS.length && LESSONS[g.i].skip && LESSONS[g.i].skip(w)) g.i++;
  const L = LESSONS[g.i]; if (!L) return g.show = null;
  if (!g.on) { if (L.when && !L.when(w)) return g.show = null; g.on = true; g.t = 0; if (L.start) L.start(w, g); }
  g.t += dt; g.last = { key: L.key, text: L.text(g, w) }; const did = L.done && g.t > .5 && L.done(w, g); if (did || g.t > L.max) { g.i++; g.on = false; g.cheer = did ? .8 : 0; g.rest = did ? 1.1 : .8; }
  return g.show = { key: L.key, text: g.last.text, done: !!did };
}
return { create, tell, update, LESSONS, SAY };
});
