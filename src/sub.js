/* ============================================================
   sub.js — 潛水艇：全畫面唯一的暖色。電力就是那團暖光，滿的時候又大又亮，越少越小、越紅（遊戲設計〈電力〉）
   平常看到的是船尾，所以螺旋槳、尾翼、塔上的燈籠做得比船頭細。船頭朝 +Z。
   ============================================================ */
(function () {
'use strict';
const T = THREE, { mix, smooth, damp, clamp } = Core, U = G.U, V3 = T.Vector3, props = [];
const sub = G.sub = new T.Group(), SCALE = .8; let cone, halo, roll = 0, power = 0, spin = 0;
const VS = 'uniform mat4 modelMatrix; in vec3 position, normal; out vec3 w, n, o; void main(){ vec4 p=modelMatrix*vec4(position,1.); o=position; w=p.xyz; n=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*p; }';
/* kind：0 漆過的鋼板（有鉚釘和銹痕）、1 會發光的東西（跟著電力） */
function part(name, geo, tint, em = 0, to = sub) {
  const m = new T.RawShaderMaterial({ glslVersion: T.GLSL3, side: T.DoubleSide, uniforms: Object.assign({}, U, { tint: { value: new V3(...tint) }, em: { value: em } }), vertexShader: G.VH() + VS,
    fragmentShader: G.FH() + `uniform vec3 tint; uniform float em; in vec3 w, n, o; void main(){ vec3 V=normalize(eye-w), m=normalize(n); if(dot(m,V)<0.) m=-m; float f=pow(1.-max(dot(m,V),0.),5.), gr=texture(N,o.xy*.21+o.z*.17).g, wear=smoothstep(.52,.70,texture(N,o.yz*.33+o.x*.2).r);
      vec3 K=tint*(.55+.7*gr)*mix(vec3(1.),vec3(.52,.34,.24),wear*.6); float on=lampK.y*lampK.z;
      vec3 c=K*(.010+.030*max(m.y,0.)); c+=K*lampC*on*(.20*max(dot(m,normalize(vec3(0.,.75,-.6))),0.)+.10*max(m.y,0.)+.06); vec2 s=sonar(w); c+=vec3(.05,.22,.30)*f*(.08+.5*s.y+.8*s.x)+whaleLight(w,m)*(K*.5+f*.25); c+=vec3(.02,.07,.09)*night*(.04+f*.8);
      vec3 e=lampC*tint*3.2*(.12+.88*pow(max(dot(m,V),0.),2.2))*lampK.y*mix(.35,1.,lampK.z); O=vec4(mix(c,e+K*.004,em),1.); }` });
  const x = new T.Mesh(geo, m); x.frustumCulled = false; to.add(x); (G.parts.sub = G.parts.sub || []).push(x); return x;
}
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); g.translate(x, y, z); return g; };

G.buildSub = () => {
  const Y = [.95, .50, .10], K = [.15, .17, .19], D = [.52, .28, .08], P = Math.PI;
  part('dome', at(new T.SphereGeometry(.76, 32, 20), 0, 0, .55), [1., .62, .30], .55);                                                  // 玻璃艙，裡面亮著
  for (const a of [0, P / 2]) part('rib', at(new T.TorusGeometry(.79, .045, 8, 40), 0, 0, .55, 0, a), K); part('rib', at(new T.TorusGeometry(.80, .06, 8, 40), 0, .02, .10), K);
  const hull = new T.LatheGeometry([[.02, -2.35], [.16, -2.32], [.27, -2.0], [.42, -1.55], [.56, -1.05], [.655, -.45], [.67, .05], [.64, .32]].map(p => new T.Vector2(p[0], p[1])), 36); hull.rotateX(P / 2); hull.scale(1, .95, 1); part('hull', hull, Y);
  for (const z of [-1.5, -.95, -.38]) { const r = z < -1.2 ? .445 : z < -.6 ? .59 : .672; part('seam', at(new T.TorusGeometry(r, .022, 6, 40), 0, 0, z), D); }       // 船殼的接縫
  for (const z of [-1.22, -.66, -.1]) for (let i = 0; i < 14; i++) { const a = i / 14 * 2 * P, r = z < -1.1 ? .535 : z < -.5 ? .645 : .675; part('rivet', at(new T.SphereGeometry(.022, 6, 4), Math.cos(a) * r, Math.sin(a) * r * .95, z), D); }
  part('tower', at(new T.CylinderGeometry(.23, .30, .46, 24), 0, .80, -.42), Y); part('tower', at(new T.TorusGeometry(.235, .035, 8, 28), 0, 1.03, -.42, P / 2), K); part('mast', at(new T.CylinderGeometry(.018, .022, .55, 8), .09, 1.28, -.52), K);
  part('lantern', at(new T.SphereGeometry(.115, 18, 12), 0, 1.12, -.42), [1., .74, .42], 1); part('lantern', at(new T.TorusGeometry(.12, .012, 6, 24), 0, 1.12, -.42), K); part('lantern', at(new T.TorusGeometry(.12, .012, 6, 24), 0, 1.12, -.42, 0, P / 2), K);
  for (const s of [-1, 1]) {
    part('skid', at(new T.CapsuleGeometry(.10, 1.9, 4, 14), s * .52, -.72, -.25, P / 2), K); for (const z of [.35, -.85]) part('skid', at(new T.CylinderGeometry(.03, .03, .34, 8), s * .47, -.56, z, 0, 0, s * -.35), K);
    part('pod', at(new T.CapsuleGeometry(.15, .62, 4, 16), s * .92, .02, -1.02, P / 2), Y); part('pod', at(new T.BoxGeometry(.42, .05, .34), s * .72, .02, -.95), D); part('pod', at(new T.TorusGeometry(.235, .035, 8, 28), s * .92, .02, -1.52), K);
    const g = new T.Group(); g.position.set(s * .92, .02, -1.5); sub.add(g); props.push([g, s]); for (let i = 0; i < 4; i++) part('prop', at(new T.BoxGeometry(.075, .21, .018), 0, .11, 0, 0, .5).rotateZ(i * P / 2), [.55, .38, .18], 0, g); part('prop', at(new T.SphereGeometry(.05, 10, 8), 0, 0, 0), K, 0, g);
    part('lamp', at(new T.CylinderGeometry(.12, .09, .16, 16), s * .46, .60, .62, P / 2), K); part('lamp', at(new T.SphereGeometry(.095, 14, 10), s * .46, .60, .70), [1., .82, .55], 1); part('port', at(new T.SphereGeometry(.10, 14, 10).scale(.35, 1, 1), s * .645, .10, -.42), [1., .66, .34], .9); part('port', at(new T.TorusGeometry(.115, .022, 8, 22), s * .655, .10, -.42, 0, P / 2), K);
    part('fin', at(new T.BoxGeometry(.62, .035, .34), s * .42, 0, -2.02), Y);
  }
  part('fin', at(new T.BoxGeometry(.035, .60, .36), 0, .38, -2.02), Y); part('fin', at(new T.BoxGeometry(.035, .36, .30), 0, -.30, -2.02), Y); part('tail', at(new T.SphereGeometry(.05, 10, 8), 0, .70, -2.10), [1., .30, .12], 1);
  sub.scale.setScalar(SCALE); G.scene.add(sub);

  // 船頭燈的光柱：長度跟著規則的燈走，照不到遠的地方
  { const g = new T.CylinderGeometry(.10, .42, 1, 40, 16, true); g.translate(0, -.5, 0); g.rotateX(-P / 2); cone = G.add('cone', g, G.mat('uniform mat4 modelMatrix; in vec3 position, normal; out vec3 w, n; out float l; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; n=normalize(mat3(modelMatrix)*normal); l=position.z; gl_Position=projectionMatrix*viewMatrix*p; }', 'in vec3 w, n; in float l; void main(){ vec3 V=normalize(eye-w); float f=pow(abs(dot(normalize(n),V)),1.8), m=texture(N,w.xy*.05+time*.004).r*.8+texture(N,w.zy*.16-time*.006).g*.5; O=vec4(lampC*f*pow(max(1.-l,0.),1.8)*.17*(.4+m)*lampK.y,1.); }', Object.assign({ side: T.DoubleSide }, G.ADD)), T.Mesh, 6); }
  // 暖光團：電力有多少，它就有多大
  halo = G.add('halo', new T.PlaneGeometry(2, 2), G.mat('uniform vec3 C; in vec3 position; out vec2 q; void main(){ q=position.xy; vec4 v=viewMatrix*vec4(C,1.); v.xy+=position.xy*(1.2+2.6*lampK.z)*(1.+.45*lampK.w); v.z-=1.1; gl_Position=projectionMatrix*v; }', 'in vec2 q; void main(){ float r=dot(q,q), a=max(exp(-r*5.5)-.0041,0.); O=vec4(lampC*a*(.07+.11*lampK.z)*lampK.y*(1.+.9*lampK.w),1.); }', Object.assign({}, G.ADD), { C: { value: new V3() } }), T.Mesh, 10);      // 畫在影的外殼（9）後面：遠處的影不能把船的暖光挖掉
};
const f = new V3(), up = new V3(0, 1, 0), M = new T.Matrix4(), RED = new V3(1, .20, .07), WARM = new V3(1, .64, .30);
/* 每格：位置、傾斜、燈。off 是燈被關掉（靜默、被影碰到、沒電） */
G.updateSub = (w, t, dt) => {
  const e = clamp(w.energy / 100), on = Rules.lamp(w) > 0 ? 1 : 0; power = damp(power, on, on ? 5 : 9, dt); roll = damp(roll, w.turn * .38, 4, dt);
  sub.position.set(w.x, w.y + Math.sin(t * .8) * .05, w.z); sub.rotation.set(-w.pitch + Math.sin(t * .5) * .02, w.yaw, roll + Math.sin(t * .6) * .025, 'YXZ'); sub.updateMatrixWorld();
  spin += dt * (2 + 5 * w.v) * (w.quiet || w.state === 'empty' ? .15 : 1); for (const [g, s] of props) { g.rotation.z = spin * s; g.updateMatrixWorld(); }
  // 快沒電會一閃一閃；影靠近時暗一點
  const low = smooth(.20, .05, e), fl = 1 - low * (.35 + .35 * Math.sin(t * 9) * Math.sin(t * 5.3)) - (low > .3 && Math.sin(t * 23) > .86 ? .4 : 0), dim = 1 - .45 * w.dread;
  f.set(0, -.12, 1).normalize().applyMatrix4(M.extractRotation(sub.matrixWorld)); U.lampD.value.copy(f); U.lampP.value.copy(sub.position).addScaledVector(f, .75); U.subP.value.copy(sub.position);
  const r = Rules.K.LAMP * mix(Rules.K.LAMP_MIN, 1, clamp((e - Rules.K.LAMP_MIN) / (1 - Rules.K.LAMP_MIN))); U.lampK.value.set(r, power * fl * dim, e, G.flash); U.lampC.value.copy(RED).lerp(WARM, smooth(.06, .42, e));
  cone.position.copy(U.lampP.value); cone.quaternion.setFromUnitVectors(new V3(0, 0, 1), f); cone.scale.setScalar(r * 1.75); cone.updateMatrixWorld(); halo.material.uniforms.C.value.copy(sub.position).addScaledVector(f, .45);
};
})();
