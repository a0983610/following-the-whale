/* ============================================================
   score.js — 成績：最安靜的一次、這一趟在哪裡出過聲、叫醒過誰
   不碰 three，node 能直接測。畫面只管把 html 放上去（D026）。
   ============================================================ */
(function (root, make) { const api = make(); if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Score = api; })(typeof window !== 'undefined' ? window : globalThis, function () {
'use strict';
/* 出聲幾次以內說哪一句。自動駕駛：會玩的約 30 次、新手約 37 次 */
const WORDS = [[30, '你知道什麼時候該安靜。'], [45, '你走得很輕，牠們還是聽見了。'], [75, '一路上，整座海溝都聽得到你。'], [1e9, '連最深的地方，都被你叫醒了。']];
const KINDS = [['jelly', '水母'], ['weed', '海葵'], ['fish', '魚群'], ['wisp', '光絮'], ['whale', '鯨']];
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/* best 是以前最好的一次。先比被托起幾次、再比出聲幾次 */
function make(w, best) {
  const sing = w.count.short + w.count.long, rescue = w.count.rescue, better = !best || rescue < best.rescue || (rescue === best.rescue && sing < best.sing), diff = best ? best.sing - sing : 0;
  const note = !best ? '第一次潛到底，這就是目前最安靜的一次' : better ? (rescue === best.rescue ? `比上次最安靜的還少 ${diff} 聲，這是新的紀錄` : `被托起得比以前少，這是新的紀錄`) : `最安靜的一次：出聲 ${best.sing} 次` + (best.rescue ? `、被托起 ${best.rescue} 次` : '');
  return { sing, rescue, better, note, word: WORDS.find(q => sing <= q[0])[1], keep: { sing, rescue, time: w.time }, rows: [['出聲', sing + ' 次'], ['被托起', rescue + ' 次'], ['碰到影', w.count.touch + ' 次'], ['時間', clock(w.time)]], woke: KINDS.map(([k, name]) => ({ k, name, n: k === 'whale' ? 1 + w.kin : w.woke[k].size })) };
}

/* 這一趟的路：從左上往右下潛，照真的谷底高低畫。點是短聲、條是長聲（跟對唱的記號一樣），圓圈是一起唱歌的地方 */
function chart(w, W = 620, H = 128) {
  const m = w.map, end = m.end, y0 = m.fy(0), y1 = m.fy(end), X = z => 10 + Math.max(0, Math.min(1, z / end)) * (W - 20), Y = z => 14 + (m.fy(z) - y0) / (y1 - y0) * (H - 56), f = v => v.toFixed(1); let line = ''; for (let z = 0; z <= end; z += 8) line += (z ? 'L' : 'M') + f(X(z)) + ' ' + f(Y(z)); line += 'L' + f(X(end)) + ' ' + f(Y(end));
  const names = m.stages.map((s, i) => { const a = X(s.a), b = X(Math.min(s.b, end)); return `<text x="${f((a + b) / 2)}" y="${H - 4}">${s.name}</text>` + (i ? `<line x1="${f(a)}" x2="${f(a)}" y1="${f(Y(s.a) + 8)}" y2="${H - 20}"/>` : ''); }).join('');
  const marks = w.log.map(q => { const x = X(q.z), y = Y(q.z); return q.k === 'short' ? `<circle class="s" cx="${f(x)}" cy="${f(y - 9)}" r="2.6"/>` : q.k === 'long' ? `<rect class="l" x="${f(x - 2.4)}" y="${f(y - 22)}" width="4.8" height="16" rx="2.4"/>` : q.k === 'touch' ? `<circle class="t" cx="${f(x)}" cy="${f(y + 11)}" r="5"/>` : `<path class="e" d="M${f(x - 5)} ${f(y + 15)}L${f(x)} ${f(y + 8)}L${f(x + 5)} ${f(y + 15)}"/>`; }).join('');
  const has = k => w.log.some(q => q.k === k), pools = m.stages.map(s => `<circle class="p" cx="${f(X(s.end))}" cy="${f(Y(s.end))}" r="5"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="這一趟在哪裡出過聲"><path class="way" d="${line}"/>${names}${pools}${marks}</svg><div class="key"><i class="s"></i>短聲<i class="l"></i>長聲<i class="p"></i>一起唱歌${has('touch') ? '<i class="t"></i>碰到影' : ''}${has('empty') ? '<i class="e"></i>被托起' : ''}</div>`;
}

const ICON = {
  jelly: '<path d="M4 12a8 7.5 0 0 1 16 0q-2 1.6-4 0q-2 1.6-4 0q-2 1.6-4 0q-2 1.6-4 0z"/><path d="M7 14.500q-1.500 3 0 7M12 14.500q1.500 4 0 8M17 14.500q1.500 3 0 7"/>',
  weed: '<path d="M12 22q-1-7 0-14M7 22q0-5-3-10M17 22q0-5 3-10"/><circle cx="12" cy="6" r="2"/><circle cx="4" cy="10" r="1.700"/><circle cx="20" cy="10" r="1.700"/>',
  fish: '<path d="M3 8q4-3.500 8 0l2.500-2v4l-2.500-2q-4 3.500-8 0zM10 16q4-3.500 8 0l2.500-2v4l-2.500-2q-4 3.500-8 0z"/>',
  wisp: '<circle cx="12" cy="12" r="3"/><circle cx="5" cy="8" r="1.200"/><circle cx="19" cy="9" r="1.400"/><circle cx="8" cy="19" r="1.300"/><circle cx="17" cy="18" r="1"/><circle cx="12" cy="4" r="1"/>',
  whale: '<path d="M1.500 13q4-5.500 11.500-5q5 .5 7 3.500l3-2.500q-.5 3-2 4.500q-4 4-10 4q-7 0-9.500-4.500zM9 16.500l1.500 4l2-3.600"/>' };
const life = s => s.woke.map(q => `<div class="${q.n ? 'on' : ''}"><svg viewBox="0 0 24 24">${ICON[q.k]}</svg><b>${q.n}</b><span>${q.name}</span></div>`).join('');
return { make, chart, life, clock, WORDS };
});
