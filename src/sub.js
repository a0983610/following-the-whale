/* ============================================================
   sub.js — 潛水艇：全畫面唯一的暖色。電力就是那團暖光，滿的時候又大又亮，越少越小、越紅（遊戲設計〈電力〉）
   平常看到的是船尾，所以螺旋槳、尾翼、塔上的燈籠做得比船頭細。船頭朝 +Z。
   ============================================================ */
(function () {
'use strict';
const T = THREE, { mix, smooth, damp, clamp } = Core, U = G.U, V3 = T.Vector3, props = [], LAN = { value: new V3() };
const sub = G.sub = new T.Group(), SCALE = .8; let cone, halo, roll = 0, power = 0, spin = 0;
const VS = 'uniform mat4 modelMatrix; in vec3 position, normal, color; in float glow; out vec3 w, n, o, tint; out float em; void main(){ vec4 p=modelMatrix*vec4(position,1.); o=position; tint=color; em=glow; w=p.xyz; n=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*p; }';
/* em：0 漆過的鋼板（接縫、鉚釘、銹水、磨掉漆的邊），1 會發光的東西（跟著電力）
   船身主要被塔上的燈籠照亮：離燈籠近的亮、底下和背面是暗的，才有份量；冷光（聲波、鯨）只描邊 */
const bins = new Map();
function part(name, geo, tint, em = 0, to = sub) { if (!bins.has(to)) bins.set(to, []); bins.get(to).push([geo, tint, em]); }
/* 一百多個零件合成一個網格再畫，不然光是一件一件交給顯卡就要 2 毫秒 */
function weld() {
  const m = new T.RawShaderMaterial({ glslVersion: T.GLSL3, side: T.DoubleSide, uniforms: Object.assign({}, U, { lan: LAN }), vertexShader: G.VH() + VS, fragmentShader: G.FH() + `uniform vec3 lan; in vec3 w, n, o, tint; in float em; void main(){ vec3 V=normalize(eye-w), m=normalize(n); if(dot(m,V)<0.) m=-m; float f=pow(1.-max(dot(m,V),0.),6.), gr=texture(N,o.xy*.31+o.z*.23).g, fine=texture(N,o.yz*1.7+o.x*1.3).b, drip=texture(N,vec2(o.z*1.1+o.x*.6,o.y*.10)).g;
      float wear=smoothstep(.56,.70,texture(N,o.yz*.47+o.x*.3).r), rust=smoothstep(.50,.72,drip)*(.35+.65*smoothstep(.3,-.5,o.y)); vec3 K=tint*(.62+.55*gr+.25*(fine-.5)); K=mix(K,vec3(.20,.085,.035)*(.6+.8*fine),clamp(rust*.75+wear*.35,0.,.85)); float dirt=smoothstep(.1,-.75,o.y); K*=1.-.45*dirt;
      float on=lampK.y*lampK.z; vec3 L=lan-w; float ll=dot(L,L); L/=sqrt(ll); float nl=dot(m,L); vec3 H=normalize(L+V); float sp=pow(max(dot(m,H),0.),46.)*(.4+fine);
      vec3 c=K*(.006+.020*max(m.y,0.)); c+=lampC*on*(K*(max(nl,0.)*1.05+.14*max(nl+.5,0.))+sp*.11)/(.28+ll*.95);                                                        // 燈籠
      c+=K*lampC*on*(.11+.06*max(-m.y,0.));                                                                                                       // 水裡散回來的一點光
      vec2 s=sonar(w); c+=vec3(.05,.30,.40)*f*(.05+.34*s.y+.75*s.x)+K*vec3(.55,.62,.60)*(s.x*.30+s.y*.10)*max(m.y*.5+.5,0.)+whaleLight(w,m)*(K*.7+f*.25); c+=vec3(.02,.07,.09)*night*(.04+f*.8)+vec3(.010,.055,.11)*sky*zone(w.z).x*(f*.8+K*.6*max(m.y,0.));
      vec3 e=lampC*tint*3.2*(.12+.88*pow(max(dot(m,V),0.),2.2))*lampK.y*mix(.35,1.,lampK.z); O=vec4(mix(c,e+K*.004,em),1.); }` });
  for (const [to, list] of bins) {
    const P = [], N = [], C = [], E = [], I = []; for (const [g, tint, em] of list) { const base = P.length / 3, p = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(...tint); E.push(em); } if (g.index) for (const k of g.index.array) I.push(base + k); else for (let i = 0; i < p.count; i++) I.push(base + i); g.dispose(); }
    const g = new T.BufferGeometry(); G.buf(g, 'position', P, 3); G.buf(g, 'normal', N, 3); G.buf(g, 'color', C, 3); G.buf(g, 'glow', E, 1); g.setIndex(new T.BufferAttribute(new Uint32Array(I), 1)); const x = new T.Mesh(g, m); x.frustumCulled = false; to.add(x); (G.parts.sub = G.parts.sub || []).push(x);
  }
}
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); g.translate(x, y, z); return g; };

G.buildSub = () => {
  const Y = [.92, .46, .085], K = [.13, .15, .17], D = [.42, .21, .06], C = [.50, .27, .11], P = Math.PI;      // 漆、鐵、暗漆、銅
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
  // 船尾看得到的機件：舵的鉸鏈和拉桿、排氣格柵、兩根管線、塔的扶手和梯子、固定莢艙的斜撐
  for (const y of [.16, .40, .60]) part('hinge', at(new T.CylinderGeometry(.034, .034, .09, 8), 0, y, -1.86), K); part('rod', at(new T.CylinderGeometry(.012, .012, .62, 6), .10, .34, -1.72, 1.15), C); part('rod', at(new T.CylinderGeometry(.012, .012, .62, 6), -.10, .34, -1.72, 1.15), C);
  for (let i = -2; i <= 2; i++) part('grill', at(new T.BoxGeometry(.30 - Math.abs(i) * .05, .014, .05), 0, .36 + i * .042, -1.60 + i * .045, -.42), K);
  for (const s of [-1, 1]) { const pipe = new T.CatmullRomCurve3([[.24, .66, -.60], [.36, .60, -1.05], [.30, .44, -1.50], [.20, .30, -1.92]].map(p => new V3(p[0] * s, p[1], p[2]))); part('pipe', new T.TubeGeometry(pipe, 26, .026, 7), C); for (const z of [-.85, -1.28]) part('pipe', at(new T.TorusGeometry(.036, .012, 6, 12), s * (z < -1 ? .345 : .33), z < -1 ? .535 : .635, z), K);
    part('strut', at(new T.CylinderGeometry(.022, .022, .56, 8), s * .70, -.17, -1.02, 0, 0, s * 1.12), K); part('strut', at(new T.CylinderGeometry(.022, .022, .50, 8), s * .70, .17, -1.02, 0, 0, s * -1.22), K);
    for (const z of [-1.38, -.66]) part('band', at(new T.TorusGeometry(.158, .014, 6, 24), s * .92, .02, z), D); part('tailcap', at(new T.ConeGeometry(.09, .16, 14), s * .92, .02, -1.62, -P / 2), C);
    part('rail', at(new T.TorusGeometry(.27, .011, 6, 26, P * .8), 0, 1.02, -.42, P / 2, 0, s > 0 ? 0 : P), C); part('chain', at(new T.TorusGeometry(.30, .010, 5, 22, P), s * .52, -.52, -.25, 0, P / 2), K); }
  for (let i = 0; i < 5; i++) part('rung', at(new T.BoxGeometry(.15, .014, .02), 0, .62 + i * .085, -.70 + i * .006), C); for (const x of [-.08, .08]) part('rung', at(new T.CylinderGeometry(.010, .010, .42, 6), x, .80, -.69, -.07), C);
  part('hatch', at(new T.TorusGeometry(.13, .020, 8, 26), 0, .60, -1.12, 1.35), K); part('hatch', at(new T.SphereGeometry(.12, 18, 8).scale(1, .28, 1), 0, .585, -1.12, -.22), D); for (let i = 0; i < 3; i++) part('hatch', at(new T.CylinderGeometry(.009, .009, .20, 6), 0, .655, -1.12, 0, i * P / 3).rotateZ(0), K);
  weld(); sub.scale.setScalar(SCALE); G.scene.add(sub);

  // 船頭燈的光柱：長度跟著規則的燈走，照不到遠的地方
  { const g = new T.CylinderGeometry(.10, .42, 1, 40, 16, true); g.translate(0, -.5, 0); g.rotateX(-P / 2); cone = G.add('cone', g, G.mat('uniform mat4 modelMatrix; in vec3 position, normal; out vec3 w, n; out float l; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; n=normalize(mat3(modelMatrix)*normal); l=position.z; gl_Position=projectionMatrix*viewMatrix*p; }', 'in vec3 w, n; in float l; void main(){ vec3 V=normalize(eye-w); float f=pow(abs(dot(normalize(n),V)),1.8), m=texture(N,w.xy*.05+time*.004).r*.8+texture(N,w.zy*.16-time*.006).g*.5; O=vec4(lampC*f*pow(max(1.-l,0.),2.2)*(.10+.12*exp(-l*5.))*(.25+1.1*m*m)*lampK.y,1.); }', Object.assign({ side: T.DoubleSide }, G.ADD)), T.Mesh, 6); }
  // 暖光團：電力有多少，它就有多大
  const HV = 'uniform vec3 C; in vec3 position; out vec2 q; void main(){ q=position.xy; vec4 v=viewMatrix*vec4(C,1.); v.xy+=position.xy*(1.9+4.4*lampK.z)*(1.+.45*lampK.w); v.z-=1.1; gl_Position=projectionMatrix*v; }', HF = 'uniform float part; in vec2 q; void main(){ float r=length(q), e=max(1.-r,0.), a=e*e*(.030/(r*r+.040)+.10)*(part<.5?smoothstep(.12,.34,r):1.); vec2 p=q*.21+vec2(time*.006,-time*.009); float m=texture(N,p).r*.75+texture(N,p*2.7+.3).g*.6; O=vec4(mix(lampC,lampC*lampC,min(r*1.3,1.))*a*(.45+.85*m)*(.13+.20*lampK.z)*lampK.y*(1.+.9*lampK.w)*part,1.); }';
  // 分兩層：一層會被岩石擋住，一層不會。只有前者的話，旁邊的岩石會把光切出一塊硬邊；影要擋得住光，所以不能全部都不擋；不擋的那層中間挖空，不然船身會被自己的光洗白
  const HC = { value: new V3() }; halo = [[.62, true], [.38, false]].map(([k, depthTest]) => G.add('halo', new T.PlaneGeometry(2, 2), G.mat(HV, HF, Object.assign({ depthTest }, G.ADD), { C: HC, part: { value: k } }), T.Mesh, 10))[0];      // 畫在影的外殼（9）後面：遠處的影不能把船的暖光挖掉
};
const f = new V3(), up = new V3(0, 1, 0), M = new T.Matrix4(), RED = new V3(1, .20, .07), WARM = new V3(1, .64, .30);
/* 每格：位置、傾斜、燈。off 是燈被關掉（靜默、被影碰到、沒電） */
G.updateSub = (w, t, dt) => {
  const e = clamp(w.energy / 100), on = Rules.lamp(w) > 0 ? 1 : 0; power = damp(power, on, on ? 5 : 9, dt); roll = damp(roll, w.turn * .38, 4, dt);
  sub.position.set(w.x, w.y + Math.sin(t * .8) * .05, w.z); sub.rotation.set(-w.pitch + Math.sin(t * .5) * .02, w.yaw, roll + Math.sin(t * .6) * .025, 'YXZ'); sub.updateMatrixWorld();
  spin += dt * (2 + 5 * w.v) * (w.quiet || w.state === 'empty' ? .15 : 1); for (const [g, s] of props) { g.rotation.z = spin * s; g.updateMatrixWorld(); }
  // 快沒電會一閃一閃；影靠近時暗一點
  const low = smooth(.20, .05, e), fl = 1 - low * (.35 + .35 * Math.sin(t * 9) * Math.sin(t * 5.3)) - (low > .3 && Math.sin(t * 23) > .86 ? .4 : 0), dim = 1 - .45 * w.dread;
  f.set(0, -.12, 1).normalize().applyMatrix4(M.extractRotation(sub.matrixWorld)); U.lampD.value.copy(f); U.lampP.value.copy(sub.position).addScaledVector(f, .75); U.subP.value.copy(sub.position); LAN.value.set(0, 1.12, -.42).applyMatrix4(sub.matrixWorld);
  const r = Rules.K.LAMP * mix(Rules.K.LAMP_MIN, 1, clamp((e - Rules.K.LAMP_MIN) / (1 - Rules.K.LAMP_MIN))); U.lampK.value.set(r, power * fl * dim, e, G.flash); U.lampC.value.copy(RED).lerp(WARM, smooth(.06, .42, e));
  cone.position.copy(U.lampP.value); cone.quaternion.setFromUnitVectors(new V3(0, 0, 1), f); cone.scale.setScalar(r * 1.75); cone.updateMatrixWorld(); halo.material.uniforms.C.value.copy(sub.position).addScaledVector(f, .45);
};
})();
