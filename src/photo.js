/* ============================================================
   photo.js — 拍照模式：時間停住，鏡頭自由，點哪裡就從哪裡放一圈聲波，存成圖（D026）
   海裡的東西一動也不動（time、world 都不走），只有自己放的聲波會散開，散到夠亮就停住，用拉桿再推前推後。
   ============================================================ */
(function () {
'use strict';
const T = THREE, { clamp, damp } = Core, K = Rules.K, U = G.U, cam = G.cam, $ = id => document.getElementById(id), V3 = T.Vector3;
const GOAL = 44, FAR = 95, REACH = 48, keys = {}, dir = new V3(), side = new V3(), go = new V3(), vel = new V3(), at = new V3(), v = new V3(), home = new V3();
let map, world, hooks, yaw = 0, pitch = 0, fov = 60, drag = null, room = REACH, lockWas = false, busy = false;

const aim = () => { dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)); side.set(-Math.cos(yaw), 0, Math.sin(yaw)); };
const slide = () => { const p = Photo.waves[Photo.waves.length - 1], e = $('wave'); e.disabled = !p; if (p) e.value = p.R; };
const half = () => Math.tan(fov * Math.PI / 360) / cam.zoom;      // 畫面上下一半有多寬（離鏡頭 1 公尺處）。直著拿手機時 zoom 小於 1
/* 挪鏡頭：碰到岩石就滑開，不會鑽進牆裡；也不會離船太遠 */
const nudge = (x, y, z) => { v.set(at.x + x, at.y + y, at.z + z); for (let i = 0; i < 24; i++) { const n = map.hit(v.x, v.y, v.z, .8); if (!n) break; v.x += n.nx * .08; v.y += n.ny * .08; v.z += n.nz * .08; } if (!map.hit(v.x, v.y, v.z, .7)) at.copy(v); go.subVectors(at, home); if (go.length() > room) at.copy(home).addScaledVector(go.normalize(), room); };
const Photo = window.Photo = {
  on: false, waves: [], dark: false,
  enter(m, w, h) {
    map = m; world = w; hooks = h; Photo.on = true; Photo.waves = []; Photo.dark = false; for (const k in keys) keys[k] = false; drag = null; vel.set(0, 0, 0); cam.getWorldDirection(dir); yaw = Math.atan2(dir.x, dir.z); pitch = Math.asin(clamp(dir.y, -1, 1)); fov = cam.fov; at.copy(cam.position); home.set(w.x, w.y, w.z); room = Math.max(REACH, at.distanceTo(home) + 12);
    U.fwd.value = 0; lockWas = G.quality.lock; G.quality.lock = true; $('photo').classList.add('on'); document.body.classList.add('shooting'); $('saved').textContent = ''; slide();
  },
  leave() { Photo.on = false; Photo.waves = []; Photo.dark = false; U.fwd.value = 1; G.quality.lock = lockWas; $('photo').classList.remove('on'); document.body.classList.remove('shooting'); },
  /* 每格：移動鏡頭、把自己放的聲波往外推 */
  step(dt) {
    aim(); go.set(0, 0, 0); const k = (a, b) => (keys[a] || (b && keys[b]) ? 1 : 0); go.addScaledVector(dir, k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown')).addScaledVector(side, k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft')); go.y += k('KeyE') - k('KeyQ'); if (go.lengthSq() > 1) go.normalize(); const S = 9 * clamp(fov / 60, .35, 1); for (const a of ['x', 'y', 'z']) vel[a] = damp(vel[a], go[a] * S, 6, dt);
    nudge(vel.x * dt, vel.y * dt, vel.z * dt);
    for (const p of Photo.waves) if (!p.held && p.R < GOAL - .05) { p.R += Math.min(K.WAVE, (GOAL - p.R) * 2.4 + .4) * dt; if (p === Photo.waves[Photo.waves.length - 1]) $('wave').value = p.R; }
    Photo.look();
  },
  look() { aim(); cam.position.copy(at); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(v.copy(at).add(dir)); cam.updateMatrixWorld(); U.res.value = G.quality.h / (2 * half()); },
  /* 從畫面上的一點放一圈聲波：那個方向最近的岩石前面；沒有岩石就放在水中間 */
  place(x, y) {
    Photo.look(); v.set(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2, .5).unproject(cam).sub(at).normalize(); const d = map.ray(at.x, at.y, at.z, v.x, v.y, v.z, 60), D = d < 60 ? Math.max(.5, d - 1.2) : 24; Photo.dark = false; Photo.waves.push({ x: at.x + v.x * D, y: at.y + v.y * D, z: at.z + v.z * D, R: .2, range: FAR, power: 1, long: true }); if (Photo.waves.length > 3) Photo.waves.shift(); slide(); hooks.sound('ping', { long: true, pan: 0 });
  },
  clear() { Photo.waves = []; Photo.dark = true; slide(); },      // 連遊戲裡剛才那幾圈也先收起來，離開拍照就會回來
  async save() {
    if (busy) return null; busy = true; const Q = G.quality, k = Math.max(1, 2560 / Math.max(innerWidth, innerHeight)), W = Math.round(innerWidth * k), H = Math.round(innerHeight * k), name = `尋鯨-${map.stages[world.stage].name}-${$('depth').textContent}公尺.png`;
    try { hooks.sound('shutter'); $('flash').classList.remove('go'); void $('flash').offsetWidth; $('flash').classList.add('go'); const blob = await G.shoot(W, H, () => { Photo.look(); hooks.draw(); }); const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 20000); $('saved').textContent = `存好了：${name}（${W}×${H}）`; return { name, W, H, size: blob.size }; }
    catch (e) { $('saved').textContent = '存不下來，再試一次看看'; return null; } finally { busy = false; }
  },
  down(e) { if (e.button === 0) { drag = { x: e.clientX, y: e.clientY, far: 0, slop: e.pointerType === 'touch' ? 14 : 5 }; } },      // slop：動不到這麼多像素就算點一下，手指比滑鼠會抖
  move(e) { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y, s = 2 * Math.atan(half()) / innerHeight; drag.x = e.clientX; drag.y = e.clientY; drag.far += Math.abs(dx) + Math.abs(dy); if (drag.far > drag.slop) { yaw += dx * s; pitch = clamp(pitch + dy * s, -1.45, 1.45); } },      // 抓著畫面拖：往右拖，景就往右走
  up(e) { if (drag && drag.far <= drag.slop && e.button === 0) Photo.place(e.clientX, e.clientY); drag = null; },
  wheel(e) { Photo.zoom(Math.exp(e.deltaY * .0011)); },
  zoom(k) { fov = clamp(fov * k, 16, 85); },
  /* 兩根手指（D029）：第二根放下來就不是在點、也不是在轉；放開一根，剩下那根接著轉 */
  grip(f) { drag = f ? { x: f.x, y: f.y, far: 99, slop: 14 } : null; },
  /* 兩指一起滑：抓著 14 公尺外的景物拖，往右拖就往右走。滑很快時分幾小步走，才不會跳過岩柱 */
  pan(dx, dy) { const s = 28 * half() / innerHeight, m = cam.matrixWorld.elements, x = -dx * s, y = dy * s, n = Math.ceil(Math.hypot(x, y) / .5); for (let i = 0; i < n; i++) nudge((m[0] * x + m[4] * y) / n, (m[1] * x + m[5] * y) / n, (m[2] * x + m[6] * y) / n); },
  key(code, on) { keys[code] = on; }, get keys() { return keys; },
  get view() { return { x: at.x, y: at.y, z: at.z, yaw, pitch, fov }; }, turn(y, p) { yaw = y; if (p !== undefined) pitch = p; },
};
$('wave').addEventListener('input', e => { const p = Photo.waves[Photo.waves.length - 1]; if (p) { p.R = +e.target.value; p.held = true; } });
})();
