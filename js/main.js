// The Map — AntiNoise Netwerx. Static web app: data/map.json + media tiers + three.js.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

THREE.ColorManagement.enabled = false; // colours and textures stay as authored (sRGB in, sRGB out)

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = t => t < .5 ? 4*t*t*t : 1 - ((-2*t + 2)**3)/2;
const MED = {music:'Music', writing:'Writing', visual:'Visual system', system:'System', tool:'Tool', video:'Video', story:'Story'};
const STAT = {finished:'Finished', 'in-progress':'In progress', perpetual:'Perpetual'};
const SHAPE = {music: 0, writing: 1, story: 1, tool: 2, video: 3, visual: 4, system: 5}; // record, page, app tile, screen, panel, hexagon
const KIND_ORDER = {lineage:0, contains:1, theme:2, collaborator:3, remix:4};
const thumb = (id, size) => `media/n/${encodeURIComponent(id)}-${size}.webp?v=${M.nodes[id]?.v || ''}`;

const [D, M] = await Promise.all([fetch('data/map.json').then(r => r.json()), fetch('data/media.json').then(r => r.json())]);

/* ---------- data model ---------- */
const N = D.nodes.map((n, i) => ({...n, i, nb: []}));
const byId = Object.fromEntries(N.map(n => [n.id, n]));
const E = D.edges.filter(e => byId[e.source] && byId[e.target]).map((e, i) => ({...e, i, a: byId[e.source], b: byId[e.target]}));
E.forEach(e => { e.a.nb.push({n: e.b, e, out: true}); e.b.nb.push({n: e.a, e, out: false}); });
const parentOf = n => E.find(e => e.kind === 'contains' && e.b === n)?.a;
N.forEach(n => { let d = 0, p = n; while ((p = parentOf(p)) && d < 9) d++; n.depth = n.id === D.root ? 0 : Math.max(d, 1); });
const desc = n => E.filter(e => e.kind === 'contains' && e.a === n).reduce((s, e) => s + 1 + desc(e.b), 0);
N.forEach(n => {
  n.w = 1 + desc(n) + (n.weight || 0);
  n.size = 6.5 + 4.4 * Math.log2(1 + n.w);
  const imp = D.imprints[n.imprint] || D.imprints.unfiled, tone = n.tone && D.tones[n.tone];
  n.col = new THREE.Color((tone || imp).color); n.rim = new THREE.Color((tone || imp).rim);
  n.impName = imp.name; n.impColor = imp.color;
  n.edgeCol = n.col.getHSL({}).l < .2 ? n.rim : n.col;
  n.stat = n.possible ? 3 : ({finished: 0, 'in-progress': 1, perpetual: 2}[n.status] ?? 0);
  n.seed = Math.abs(Math.sin(n.i * 12.9898) * 43758.5453) % 1;
  const m = M.nodes[n.id]; n.tile = m?.tile || [0, 0, 0, 0]; n.aspect = m?.aspect || [1, 1]; n.hasImg = !!m;
  const am = Math.max(...n.aspect); n.ax = n.aspect[0] / am; n.ay = n.aspect[1] / am;
});
const yearTxt = n => n.year + ((n.confirm || []).includes('year') ? '?' : '');
$('#count').textContent = `AntiNoise Netwerx · ${N.length} works · ${E.length} links`;

/* ---------- 2D index (also the no-WebGL fallback) ---------- */
const impOrder = Object.keys(D.imprints);
function buildIndex(f = '') {
  f = f.trim().toLowerCase();
  $('#idx').innerHTML = impOrder.map(k => {
    const list = N.filter(n => n.imprint === k && (!f || (n.title + ' ' + n.summary + ' ' + n.medium).toLowerCase().includes(f)))
      .sort((a, b) => a.depth - b.depth || a.year - b.year || a.order - b.order);
    if (!list.length) return '';
    return `<h3 style="--c:${esc(D.imprints[k].color)}">${esc(D.imprints[k].name)}</h3>` + list.map(n =>
      `<button data-id="${esc(n.id)}"><img src="${thumb(n.id, 256)}" alt="" loading="lazy" decoding="async"><b>${esc(n.title)}</b><span class="mono">${esc(MED[n.medium] || n.medium)} · ${esc(yearTxt(n))} · ${esc(n.possible ? 'Possible' : STAT[n.status])}</span></button>`).join('');
  }).join('') || '<p class="mono" style="padding:8px;color:var(--mute);font-size:12px">Nothing matches.</p>';
}
buildIndex();
$('#q').addEventListener('input', e => buildIndex(e.target.value));
function setDrawer(on) {
  $('#drawer').classList.toggle('on', on); $('#drawer').setAttribute('aria-hidden', !on);
  $('#bIndex').setAttribute('aria-expanded', on);
  if (on) setTimeout(() => $('#q').focus(), 50); else $('#bIndex').focus({preventScroll: true});
}
$('#bIndex').onclick = () => setDrawer(!$('#drawer').classList.contains('on'));
$('#bClose').onclick = () => setDrawer(false);
$('#keylist').innerHTML = impOrder.map(k => `<li><i class="sw" style="background:${esc(D.imprints[k].color)}"></i>${esc(D.imprints[k].name)}</li>`).join('') +
  '<li><i class="sw" style="background:var(--ink)"></i>Finished</li><li><i class="sw grain"></i>In progress</li><li><i class="sw ring"></i>Perpetual</li><li><i class="sw hollow"></i>Possible</li>';
if (innerWidth > 700) $('#key').open = true;

const hasGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();
if (!hasGL) {
  $('#status').textContent = 'This device can’t draw the 3D map. The Index lists every work.';
  setDrawer(true);
  throw new Error('no webgl');
}

/* ---------- layouts ---------- */
let rs = 7; const rnd = () => (rs = rs * 16807 % 2147483647) / 2147483647;
function meaningLayout() {
  const imps = impOrder.filter(k => k !== byId[D.root].imprint);
  const anchor = {[byId[D.root].imprint]: new THREE.Vector3()};
  imps.forEach((k, j) => { const y = 1 - (j + .5) / imps.length * 2, r = Math.sqrt(1 - y*y), th = j * 2.39996;
    anchor[k] = new THREE.Vector3(Math.cos(th) * r, y * .7, Math.sin(th) * r).multiplyScalar(90); });
  const p = N.map(() => new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).multiplyScalar(140));
  const v = N.map(() => new THREE.Vector3()), f = N.map(() => new THREE.Vector3()), d = new THREE.Vector3();
  const pairs = [];
  for (let a = 0; a < N.length; a++) for (let b = a + 1; b < N.length; b++) {
    const s = (N[a].tags || []).filter(t => (N[b].tags || []).includes(t)).length; if (s) pairs.push([a, b, s]); }
  const rest = {contains: 24, lineage: 42, theme: 50, collaborator: 44, remix: 38};
  // serial preset: a parent with `serial` spirals its children out in order, each a fixed turn and a fixed step further out
  const serials = N.filter(n => n.serial).map(n => ({n, kids: E.filter(e => e.kind === 'contains' && e.a === n).map(e => e.b).sort((a, b) => (a.track ?? 99) - (b.track ?? 99))}));
  const pinned = new Set(serials.flatMap(s => s.kids.map(k => k.i)));
  const placeSerials = () => serials.forEach(({n, kids}) => {
    const o = p[n.i], u = o.clone().normalize(); if (u.lengthSq() < .5) u.set(0, 1, 0);
    const e1 = new THREE.Vector3().crossVectors(u, Math.abs(u.y) > .9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), e2 = new THREE.Vector3().crossVectors(u, e1);
    const {first = 18, step = 5, turn = 137.508} = n.serial;
    // sprout points spread evenly over the whole sphere around the parent: each child turns a fixed angle (golden angle by default),
    // steps from the outward pole to the inward one in equal-area bands, and sits a fixed step further out than the last
    kids.forEach((k, j) => { const az = j * turn * Math.PI / 180, cp = 1 - 2 * (j + .5) / kids.length, sp = Math.sqrt(1 - cp * cp), r = first + j * step;
      p[k.i].copy(o).addScaledVector(u, cp * r).addScaledVector(e1, Math.cos(az) * sp * r).addScaledVector(e2, Math.sin(az) * sp * r); v[k.i].set(0, 0, 0); });
  });
  for (let it = 0; it < 700; it++) {
    const cool = 1 - Math.min(it, 520) / 520;
    if (it >= 420) placeSerials();
    f.forEach(x => x.set(0, 0, 0));
    for (let a = 0; a < N.length; a++) for (let b = a + 1; b < N.length; b++) {
      d.subVectors(p[a], p[b]); const q = Math.max(d.lengthSq(), 4), k = 3000 / q;
      d.normalize().multiplyScalar(k); f[a].add(d); f[b].sub(d); }
    E.forEach(e => { if (it >= 420 && (pinned.has(e.b.i) || pinned.has(e.a.i)) && e.kind === 'contains') return;
      d.subVectors(p[e.b.i], p[e.a.i]); const L = d.length() || 1, k = (L - rest[e.kind]) * (e.kind === 'contains' ? .07 : .03);
      d.multiplyScalar(k / L); f[e.a.i].add(d); f[e.b.i].sub(d); });
    pairs.forEach(([a, b, s]) => { d.subVectors(p[b], p[a]); const L = d.length() || 1, k = (L - 46) * .004 * s;
      d.multiplyScalar(k / L); f[a].add(d); f[b].sub(d); });
    N.forEach(n => { const A = anchor[n.imprint] || anchor.unfiled, k = n.id === D.root ? .2 : n.possible ? .05 : .014;
      d.copy(n.possible ? A.clone().multiplyScalar(1.3) : A).sub(p[n.i]).multiplyScalar(k); f[n.i].add(d); });
    N.forEach((n, i) => { if (it >= 420 && pinned.has(i)) return; v[i].add(f[i]).multiplyScalar(.55); p[i].addScaledVector(v[i], .5 + cool * (it < 520 ? 1 : .3)); });
  }
  placeSerials();
  const real = p.filter((x, i) => !N[i].possible), c = real.reduce((a, x) => a.add(x), new THREE.Vector3()).multiplyScalar(1 / real.length);
  p.forEach(x => x.sub(c));
  const m = Math.max(...real.map(x => x.length())); p.forEach(x => x.multiplyScalar(128 / m));
  return p;
}
const timeOrder = [...N].sort((a, b) => a.year - b.year || (a.order || 0) - (b.order || 0) || a.i - b.i);
function timeLayout() {
  const p = N.map(() => new THREE.Vector3()), L = timeOrder.length - 1;
  let th = 0; const pts = timeOrder.map((n, j) => { const r = 16 + 7.5 * th, q = [Math.cos(th) * r, Math.sin(th) * r];
    th += (n.year !== timeOrder[j + 1]?.year ? 30 : 15) / r; n.ti = j; return q; });
  const m = Math.max(...pts.map(q => Math.hypot(q[0], q[1])));
  timeOrder.forEach((n, j) => { const q = pts[j]; p[n.i].set(q[0] * 118 / m, -36 + 72 * j / L, q[1] * 118 / m); });
  return p;
}
const LM = meaningLayout(), LT = timeLayout();
const P = LM.map(v => v.clone()), FROM = P.map(v => v.clone());
let layout = 'meaning', morphT0 = -1, timeMix = 0, timeMixFrom = 0;

/* ---------- three ---------- */
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const DPR = Math.min(devicePixelRatio || 1, 2); renderer.setPixelRatio(DPR); renderer.setClearColor(0x0a0a0a, 1);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 1, 3000);
const HOME = {t: new THREE.Vector3(), c: new THREE.Vector3(0, 46, 250)}, TIMEV = new THREE.Vector3(0, 205, 150);
camera.position.copy(HOME.c);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, {enableDamping: true, dampingFactor: .08, autoRotate: !RM, autoRotateSpeed: .35, minDistance: 8, maxDistance: 700, enablePan: false, rotateSpeed: .7, zoomSpeed: .9});
const loader = new THREE.TextureLoader();
const prepTex = t => { t.colorSpace = THREE.NoColorSpace; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); return t; };
const atlas = prepTex(await loader.loadAsync(M.atlas));
const BLANK = new THREE.DataTexture(new Uint8Array([10, 10, 10, 255]), 1, 1); BLANK.needsUpdate = true;

/* nodes: one billboard per work, shaped by medium, image streamed by distance */
const shared = {uTime: {value: 0}, uFade: {value: 0}, uAtlas: {value: atlas}, uFogNear: {value: 0}, uFogRange: {value: 1e5}};
const NODE_VS = `uniform float uSize;uniform vec2 uAsp;varying vec2 vUv;varying float vDepth;
void main(){vUv=uv;vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);vDepth=-mv.z;mv.xy+=position.xy*uAsp*uSize*1.45;gl_Position=projectionMatrix*mv;}`;
const NODE_FS = `precision highp float;
uniform sampler2D uAtlas,uHi;uniform vec4 uTile;uniform vec2 uAsp;uniform vec3 uCol,uRim;
uniform float uShape,uStat,uSeed,uHL,uFade,uTime,uPx,uHiMix,uFogNear,uFogRange,uAge;varying vec2 vUv;varying float vDepth;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float hex(vec2 p,float r){p=abs(p);return max(dot(p,vec2(.8660254,.5)),p.y)-r;}
void main(){
  if(uHL<.05)discard;
  vec2 q=(vUv*2.-1.)*1.45;            // shape space: the shape fills -1..1, the margin holds rings and glow
  vec2 p=q*uAsp;                       // true-aspect space for the SDF
  float d;
  if(uShape<.5) d=length(q)-1.;
  else if(uShape<1.5) d=box(p,uAsp,.05);
  else if(uShape<2.5) d=box(p,uAsp,.24);
  else if(uShape<3.5) d=box(p,uAsp,.07);
  else if(uShape<4.5) d=box(p,uAsp,.02);
  else d=hex(q.yx,.93);
  float aa=fwidth(d)*1.2,inside=1.-smoothstep(-aa,aa,d);
  vec2 iu=clamp(q*.5+.5,0.,1.);
  vec3 lo=texture2D(uAtlas,vec2(mix(uTile.x,uTile.z,iu.x),1.-mix(uTile.w,uTile.y,iu.y))).rgb;
  vec3 hi=texture2D(uHi,iu).rgb;
  vec3 c=mix(lo,hi,uHiMix);
  if(uShape<.5){float rr=length(q);c*=1.-.25*smoothstep(.16,.13,rr)*step(.06,rr);if(rr<.05)inside=0.;}
  // noise to signal: far and small reads as grain in the work's own colour; close resolves to the image
  float far=1.-smoothstep(26.,170.,uPx);
  float m=.5+.5*sin(uTime*1.3+uSeed*30.);
  float g=max(far*.55,uStat>.5&&uStat<1.5?(.14+.3*far)*smoothstep(.2,.8,m):0.);
  float n=h(floor(gl_FragCoord.xy/1.6)+floor(uTime*11.)+uSeed*91.);
  g=max(g,uAge*.6);c=mix(vec3(dot(c,vec3(.33))),c,1.-uAge*.45);
  c=mix(c,mix(uCol*.55,uCol*1.15,n),g*.7);
  c=mix(c,uCol,(1.-smoothstep(8.,40.,uPx))*.35);
  if(uStat>2.5){c=mix(vec3(dot(c,vec3(.33))),c,.25)*.6;}
  float rimW=max(aa*2.,.045),rim=smoothstep(-rimW-aa,-rimW,d)*inside;
  c=mix(c,uCol*1.1,rim*(uHL>1.5?1.:.7));
  float a=inside;
  float halo=(1.-smoothstep(0.,.32,d))*step(0.,d)*(uHL>1.5?.55:uHL>1.1?.3:.12);
  vec3 col=mix(uCol,c,inside);a=max(a,halo);
  if(uStat>1.5&&uStat<2.5){float ph=fract(uTime*.3+uSeed);float rg=smoothstep(.04,0.,abs(d-ph*.38))*(1.-ph)*.8*step(0.,d);col=mix(col,uRim,rg/(max(a,rg)+1e-4));a=max(a,rg);}
  if(uStat>2.5){a*=.45;}
  if(uHL<.5){col*=.4;a*=.45;}
  float fog=clamp((vDepth-uFogNear)/uFogRange,0.,1.);col*=1.-fog*.75;a*=1.-fog*.85;
  a*=uFade;if(a<.01)discard;
  gl_FragColor=vec4(col,a);
}`;
const quad = new THREE.PlaneGeometry(1, 1);
const nodeMat = (n, o = {}) => new THREE.ShaderMaterial({
  uniforms: {uAtlas: shared.uAtlas, uTime: shared.uTime, uFade: o.fade || shared.uFade, uFogNear: shared.uFogNear, uFogRange: shared.uFogRange, uHi: {value: BLANK}, uHiMix: {value: 0},
    uTile: {value: new THREE.Vector4(...(o.tile || n.tile))}, uAsp: {value: new THREE.Vector2(o.ax ?? n.ax, o.ay ?? n.ay)}, uCol: {value: n.col}, uRim: {value: n.rim},
    uShape: {value: SHAPE[n.medium] ?? 4}, uStat: {value: o.stat ?? n.stat}, uSeed: {value: n.seed}, uHL: {value: o.hl ?? 1}, uPx: {value: 0}, uSize: {value: (o.size ?? n.size) / 2}, uAge: {value: o.age ?? 0}},
  vertexShader: NODE_VS, fragmentShader: NODE_FS, transparent: true, depthWrite: false, extensions: {derivatives: true}
});
const norm = a => { const m = Math.max(...a); return [a[0] / m, a[1] / m]; };
N.forEach(n => {
  n.mat = nodeMat(n);
  n.mesh = new THREE.Mesh(quad, n.mat); n.mesh.frustumCulled = false; n.mesh.renderOrder = 2; scene.add(n.mesh);
  n.tax = n.ax; n.tay = n.ay;
  // earlier versions trail behind the work when you dive in: older ones carry more grain
  const vs = n.versions || [];
  n.sel = vs.length - 1;
  n.ghosts = vs.slice(0, -1).map((v, k) => {
    const key = `${n.id}~${k}`, m = M.nodes[key], [ax, ay] = norm(v.aspect || n.aspect), fade = {value: 0};
    const mat = nodeMat(n, {tile: m?.tile, ax, ay, stat: 0, hl: 0, size: n.size * .72, age: .25 + .6 * (vs.length - 2 - k) / Math.max(1, vs.length - 2), fade});
    const mesh = new THREE.Mesh(quad, mat); mesh.frustumCulled = false; mesh.renderOrder = 1; scene.add(mesh);
    return {n, k, v, key, mat, mesh, fade, vis: 0, ax, s: {x: 0, y: 0, r: 0, z: 2}};
  });
});
const GHOSTS = N.flatMap(n => n.ghosts);

/* edges */
const eg = new THREE.BufferGeometry();
eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(E.length * 6), 3));
eg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(E.length * 6), 3));
eg.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(E.length * 2), 1));
eg.setAttribute('dist', new THREE.BufferAttribute(new Float32Array(E.length * 2), 1));
eg.setAttribute('dash', new THREE.BufferAttribute(new Float32Array(E.length * 2), 1));
const BASE = {contains: .2, lineage: .55, theme: .4, collaborator: .4, remix: .4};
E.forEach(e => { eg.attributes.color.setXYZ(e.i*2, e.a.edgeCol.r, e.a.edgeCol.g, e.a.edgeCol.b); eg.attributes.color.setXYZ(e.i*2+1, e.b.edgeCol.r, e.b.edgeCol.g, e.b.edgeCol.b);
  const dsh = e.kind === 'theme' || e.kind === 'remix' ? 1 : 0; eg.attributes.dash.setX(e.i*2, dsh); eg.attributes.dash.setX(e.i*2+1, dsh); });
const edgeMat = new THREE.ShaderMaterial({uniforms: {uFade: {value: 0}, uFogNear: shared.uFogNear, uFogRange: shared.uFogRange}, transparent: true, depthWrite: false, vertexColors: true,
  vertexShader: `attribute float alpha,dist,dash;varying vec3 vC;varying float vA,vD,vDash,vDepth;void main(){vC=color;vA=alpha;vD=dist;vDash=dash;vec4 mv=modelViewMatrix*vec4(position,1.);vDepth=-mv.z;gl_Position=projectionMatrix*mv;}`,
  fragmentShader: `uniform float uFade,uFogNear,uFogRange;varying vec3 vC;varying float vA,vD,vDash,vDepth;void main(){if(vDash>.5&&fract(vD/3.6)>.55)discard;float fog=clamp((vDepth-uFogNear)/uFogRange,0.,1.);gl_FragColor=vec4(vC,vA*uFade*(1.-fog*.9));}`});
const edges = new THREE.LineSegments(eg, edgeMat); edges.frustumCulled = false; scene.add(edges);

function mkLine(n, color) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const m = new THREE.LineBasicMaterial({color, transparent: true, opacity: 0, depthWrite: false}); const l = new THREE.Line(g, m); l.frustumCulled = false; scene.add(l); return l; }
const spine = mkLine(timeOrder.length, 0xb8b8ff);
const trail = mkLine(64, 0xb8b8ff); trail.geometry.setDrawRange(0, 0);

/* arrival: static that resolves into the constellation */
const PC = innerWidth < 700 ? 1100 : 2000;
const pg = new THREE.BufferGeometry(), pS = new Float32Array(PC * 3), pE = new Float32Array(PC * 3), pC = new Float32Array(PC * 3), pK = new Float32Array(PC);
const wsum = N.reduce((s, n) => s + n.size, 0);
for (let j = 0; j < PC; j++) {
  let r = rnd() * wsum, n = N[0]; for (const m of N) { r -= m.size; if (r <= 0) { n = m; break; } }
  const u = new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).normalize();
  const s = u.clone().multiplyScalar(70 + rnd() * 220); s.y *= .7;
  const e = LM[n.i].clone().addScaledVector(u, n.size * (.1 + rnd() * .35));
  pS.set([s.x, s.y, s.z], j*3); pE.set([e.x, e.y, e.z], j*3); pC.set([n.col.r, n.col.g, n.col.b], j*3); pK[j] = rnd();
}
pg.setAttribute('position', new THREE.BufferAttribute(pE, 3)); pg.setAttribute('aStart', new THREE.BufferAttribute(pS, 3));
pg.setAttribute('aCol', new THREE.BufferAttribute(pC, 3)); pg.setAttribute('aSeed', new THREE.BufferAttribute(pK, 1));
const partMat = new THREE.ShaderMaterial({uniforms: {uP: {value: 0}, uA: {value: 1}, uTime: shared.uTime, uPx: {value: 1.7 * DPR}}, transparent: true, depthWrite: false,
  vertexShader: `attribute vec3 aStart,aCol;attribute float aSeed;uniform float uP,uTime,uPx;varying vec3 vC;varying float vK,vSeed;
  void main(){float k=clamp((uP-aSeed*.4)/.6,0.,1.);k=k*k*(3.-2.*k);vec3 p=mix(aStart,position,k);
  p+=(1.-k)*vec3(sin(uTime*9.+aSeed*61.),cos(uTime*7.+aSeed*37.),sin(uTime*8.+aSeed*13.))*.7;
  vC=mix(vec3(.72,.72,.78),aCol,k);vK=k;vSeed=aSeed;gl_PointSize=uPx;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
  fragmentShader: `uniform float uA,uTime;varying vec3 vC;varying float vK,vSeed;
  void main(){if(length(gl_PointCoord-.5)>.5)discard;float tw=step(.4,fract(sin(vSeed*91.7+floor(uTime*13.))*43758.5));
  gl_FragColor=vec4(vC,uA*mix(.25+.75*tw,.9,vK)*.85);}`});
const parts = new THREE.Points(pg, partMat); parts.frustumCulled = false; scene.add(parts);

/* ---------- streaming: near works load sharper images, far ones fall back to the atlas ---------- */
const texCache = new Map(); // key -> {tex, state, last}
const BUDGET = {1024: 8, 256: 28};
function want(key) {
  let e = texCache.get(key);
  if (!e) { e = {tex: null, state: 'loading', last: performance.now()}; texCache.set(key, e);
    loader.load(key, t => { e.tex = prepTex(t); e.state = 'ready'; }, undefined, () => { e.state = 'error'; }); }
  e.last = performance.now(); return e;
}
let lodT = 0;
function streamLOD(now) {
  if (now - lodT < 180) return; lodT = now;
  const ranked = N.filter(n => n.hasImg && scr[n.i].z < 1).sort((a, b) => scr[b.i].r - scr[a.i].r);
  const c = {1024: 0, 256: 0};
  N.forEach(n => n.wantHi = null);
  ranked.forEach(n => { const px = scr[n.i].r * 2 * DPR;
    const tier = px > 300 && c[1024] < BUDGET[1024] ? 1024 : px > 70 && c[256] < BUDGET[256] ? 256 : 0;
    if (tier) { c[tier]++; n.wantHi = tier; } });
  N.forEach(n => {
    if (!n.wantHi || n.video) return;
    const big = want(thumb(n.id, n.wantHi)), mid = n.wantHi === 1024 ? want(thumb(n.id, 256)) : big;
    const use = big.state === 'ready' ? big : mid.state === 'ready' ? mid : null;
    if (use && n.mat.uniforms.uHi.value !== use.tex) { n.mat.uniforms.uHi.value = use.tex; if (n.mat.uniforms.uHiMix.value > .5 && use === big) n.hiSwap = true; }
  });
  for (const [k, e] of texCache) if (e.tex && now - e.last > 9000) {
    if (N.some(n => n.mat.uniforms.uHi.value === e.tex)) continue;
    e.tex.dispose(); texCache.delete(k);
  }
}

/* ---------- labels ---------- */
const labels = N.map(n => { const el = document.createElement('div'); el.className = 'lbl' + (n.depth > 2 ? ' minor' : ''); el.textContent = n.title; $('#labels').append(el); return el; });
const years = [...new Set(timeOrder.map(n => n.year))].map(y => { const n = timeOrder.find(m => m.year === y); const el = document.createElement('div');
  el.className = 'yr'; el.textContent = y + (timeOrder.filter(m => m.year === y).every(m => (m.confirm || []).includes('year')) ? '?' : ''); $('#labels').append(el); return {n, el}; });

/* ---------- state ---------- */
let W = 1, H = 1, scale = 1, sheet = false;
let focus = null, hover = null, flight = null, idleT = 0, walkEdge = null;
const view = {falloff: 0, links: 'all', isolate: false}; // falloff 0..100, links all|focus|off
const path = [];
const scr = N.map(() => ({x: 0, y: 0, r: 0, z: 2}));
const v3 = new THREE.Vector3(), tmp = new THREE.Vector3();
const T0 = performance.now();

function resize() {
  W = innerWidth; H = innerHeight; sheet = W <= 700;
  renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
  scale = H / (2 * Math.tan(camera.fov * Math.PI / 360));
  const hf = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect), d = Math.max(300, 150 / Math.tan(Math.min(hf, camera.fov * Math.PI / 360)));
  HOME.c.set(0, 46, 250).setLength(d); TIMEV.set(0, 205, 150).setLength(d * 1.02);
  if (!flight && !focus && performance.now() - T0 < 4000) camera.position.copy(layout === 'time' ? TIMEV : HOME.c);
  applyOffset();
}
function applyOffset() { if (sheet && focus) camera.setViewOffset(W, H, 0, H * .22, W, H); else camera.clearViewOffset(); }
addEventListener('resize', resize); resize();

function setHL() {
  const f = hover || focus, set = f && new Set([f.id, ...f.nb.map(x => x.n.id)]);
  const iso = view.isolate && focus, fset = iso && new Set([focus.id, ...focus.nb.map(x => x.n.id)]);
  N.forEach(n => { n.hidden = iso && !fset.has(n.id); n.mat.uniforms.uHL.value = n.hidden ? 0 : !set ? 1 : n === f || n === focus ? 2 : set.has(n.id) ? 1.2 : .2; });
  E.forEach(e => { const touches = f && (e.a === f || e.b === f);
    let a = !f ? BASE[e.kind] : (e === walkEdge ? 1 : touches ? .95 : .04) * (e.confirm ? .7 : 1);
    if (view.links === 'off' && e !== walkEdge) a = 0; else if (view.links === 'focus' && !touches && e !== walkEdge) a = 0;
    if (e.a.hidden || e.b.hidden) a = 0;
    eg.attributes.alpha.setX(e.i*2, a); eg.attributes.alpha.setX(e.i*2+1, a); });
  eg.attributes.alpha.needsUpdate = true;
}

/* ---------- camera flights ---------- */
function fly(getT, getC, dur = 1100, arc = 0) {
  flight = {t0: performance.now(), dur: RM ? 1 : dur, tf: controls.target.clone(), cf: camera.position.clone(), getT, getC, arc};
  controls.enabled = false; controls.autoRotate = false;
}
function diveDist(n) { const v = n.media?.type === 'video' && n.media.src; return Math.max(10, n.size * (v ? (sheet ? 1.7 : 1.25) : (sheet ? 2.5 : 1.95))); }
function flyToNode(n, arc = 0) {
  const dir = camera.position.clone().sub(controls.target).normalize(), d = diveDist(n);
  if (Math.abs(dir.y) > .6) { dir.y = Math.sign(dir.y) * .35; dir.normalize(); }
  const fwd = dir.clone().negate(), right = new THREE.Vector3().crossVectors(fwd, camera.up).normalize(), up = new THREE.Vector3().crossVectors(right, fwd);
  n.trail = fwd.multiplyScalar(1.15).addScaledVector(right, sheet ? -.3 : -.62).addScaledVector(up, sheet ? .1 : -.12);
  fly(() => P[n.i], () => tmp.copy(P[n.i]).addScaledVector(dir, d), arc ? 1500 : 1100, arc);
}

/* ---------- media: a video plays inside its own node ---------- */
let playing = null; // node whose video is live
const curSrc = n => n.versions?.length ? n.versions[n.sel].src : n.media?.src;
function startVideo(n) {
  if (n.media?.type !== 'video' || !curSrc(n)) return;
  if (n.video && n.video.el.getAttribute('src') !== curSrc(n)) { n.video.el.src = curSrc(n); }
  if (!n.video) {
    const el = document.createElement('video');
    Object.assign(el, {src: curSrc(n), playsInline: true, loop: true, preload: 'auto', poster: thumb(n.id, 1024)});
    el.setAttribute('playsinline', '');
    const tex = new THREE.VideoTexture(el); tex.colorSpace = THREE.NoColorSpace;
    n.video = {el, tex};
    el.addEventListener('timeupdate', () => playing === n && updateMediaUI(n));
    el.addEventListener('play', () => updateMediaUI(n)); el.addEventListener('pause', () => updateMediaUI(n));
  }
  playing = n; n.mat.uniforms.uHi.value = n.video.tex; n.mat.uniforms.uStat.value = 0;
  n.video.el.play().catch(() => updateMediaUI(n)); // blocked autoplay just leaves the play button showing
}
function stopVideo() {
  const n = playing; if (!n) return; playing = null;
  n.video.el.pause(); n.mat.uniforms.uStat.value = n.stat;
  n.video.tex.dispose(); n.video.el.removeAttribute('src'); n.video.el.load(); n.video = null;
  if (n.versions?.length) selectVersion(n, n.versions.length - 1, false);
  n.mat.uniforms.uHi.value = BLANK; n.mat.uniforms.uHiMix.value = 0;
}
const fmt = t => isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '0:00';
function selectVersion(n, k, play = true) {
  n.sel = k; const v = n.versions[k]; [n.tax, n.tay] = norm(v.aspect || n.aspect);
  if (play) startVideo(n);
  const ver = $('#panel .ver'); if (ver && focus === n) ver.textContent = verLine(n);
  document.querySelectorAll('#panel .vers button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.k === k));
}
const verLine = n => { const v = n.versions?.[n.sel]; return v ? `${v.label} · ${v.date}${v.note ? ' · ' + v.note : ''}` : n.media?.version ? `Version ${n.media.version}` : ''; };
function updateMediaUI(n) {
  const box = $('#panel .player'); if (!box || !n.video) return; const el = n.video.el;
  box.querySelector('.pp').textContent = el.paused ? 'Play' : 'Pause';
  box.querySelector('.mu').textContent = el.muted ? 'Unmute' : 'Mute';
  box.querySelector('.bar i').style.width = (el.duration ? el.currentTime / el.duration * 100 : 0) + '%';
  box.querySelector('.tm').textContent = `${fmt(el.currentTime)} / ${fmt(el.duration)}`;
}

/* ---------- dive, follow, close ---------- */
function dive(n, edge = null) {
  if (!n) return;
  if (playing && playing !== n) stopVideo();
  walkEdge = edge; focus = n; hover = null; hideTip();
  if (path[path.length - 1] !== n) { path.push(n); if (path.length > 64) path.shift(); }
  flyToNode(n, edge ? 14 : 0); openPanel(n); renderPath(); setHL(); applyOffset(); startVideo(n);
  try { history.replaceState(null, '', '#' + n.id); } catch (e) {}
}
function closePanel() {
  stopVideo(); focus = null; walkEdge = null; $('#panel').classList.remove('on'); $('#ld').setAttribute('opacity', 0);
  applyOffset(); setHL(); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
}
function reset() { closePanel(); fly(() => HOME.t, () => (layout === 'time' ? TIMEV : HOME.c), 1200); }
function openPanel(n) {
  const p = $('#panel'), doors = [...n.nb].sort((a, b) => KIND_ORDER[a.e.kind] - KIND_ORDER[b.e.kind] || a.n.title.localeCompare(b.n.title));
  const rel = x => ({contains: x.out ? 'Contains' : 'Part of', lineage: x.out ? 'Leads to' : 'Comes from', theme: 'Theme', collaborator: 'Made with', remix: x.out ? 'Remixed into' : 'Remix of'}[x.e.kind]);
  const links = (n.links || []).filter(l => /^https:\/\//.test(l.url));
  p.style.setProperty('--c', n.impColor);
  p.innerHTML = `<div class="hd"><span class="imp mono">${esc(n.impName)}</span><button class="x" aria-label="Close">×</button></div>
    <h2 id="ph">${esc(n.title)}</h2>
    <div class="meta mono">${esc(MED[n.medium] || n.medium)} · ${esc(n.possible ? 'Possible' : STAT[n.status])} · ${esc(yearTxt(n))}</div>
    <p class="sum">${esc(n.summary)}</p>
    ${n.media?.type === 'video' && n.media.src ? `<div class="player"><button class="pp">Play</button><div class="bar" role="slider" aria-label="Seek" tabindex="0"><i></i></div><span class="tm mono">0:00</span><button class="mu">Mute</button></div><div class="ver mono">${esc(verLine(n))}</div>` : ''}
    ${n.versions?.length > 1 ? `<h3>Versions</h3><div class="vers">${n.versions.map((v, k) => `<button data-k="${k}" aria-pressed="${k === n.sel}"><b>${esc(v.label)}</b><span class="mono">${esc(v.date)}</span></button>`).join('')}</div>` : ''}
    ${links.length ? `<div class="links">${links.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)} ↗</a>`).join('')}</div>` : ''}
    ${(n.confirm || []).length ? `<p class="conf mono">To confirm: ${esc(n.confirm.join(', '))}</p>` : ''}
    <h3>${doors.length ? 'Doorways' : 'No doorways yet'}</h3>
    ${doors.map(x => `<button class="door" data-id="${esc(x.n.id)}" data-e="${x.e.i}" style="--dc:${esc(x.n.impColor)}"><i></i><b>${esc(x.n.title)}</b><span class="mono">${esc(rel(x))}${x.e.note ? ' · ' + esc(x.e.note) : ''}${x.e.confirm ? ' · to confirm' : ''}</span></button>`).join('')}`;
  p.classList.add('on'); p.scrollTop = 0;
  p.querySelector('.x').onclick = closePanel;
  p.querySelectorAll('.door').forEach(b => b.onclick = () => dive(byId[b.dataset.id], E[+b.dataset.e]));
  p.querySelectorAll('.vers button').forEach(b => b.onclick = () => selectVersion(n, +b.dataset.k));
  const pl = p.querySelector('.player');
  if (pl) {
    pl.querySelector('.pp').onclick = () => { const el = n.video?.el; if (!el) return startVideo(n); el.paused ? el.play() : el.pause(); };
    pl.querySelector('.mu').onclick = () => { const el = n.video?.el; if (el) { el.muted = !el.muted; updateMediaUI(n); } };
    const seek = e => { const el = n.video?.el, r = pl.querySelector('.bar').getBoundingClientRect(); if (el?.duration) el.currentTime = clamp((e.clientX - r.left) / r.width) * el.duration; };
    pl.querySelector('.bar').onclick = seek;
    pl.querySelector('.bar').onkeydown = e => { const el = n.video?.el; if (!el) return; if (e.key === 'ArrowRight') el.currentTime += 5; if (e.key === 'ArrowLeft') el.currentTime -= 5; };
  }
  if (matchMedia('(hover:hover)').matches) p.focus({preventScroll: true});
}
function renderPath() {
  $('#path').classList.toggle('on', path.length > 0);
  $('#crumbs').innerHTML = path.map((n, j) => (j ? '<em>›</em>' : '') + `<button data-j="${j}" class="${n === focus ? 'cur' : ''}">${esc(n.title)}</button>`).join('');
  const c = $('#crumbs'); c.scrollLeft = c.scrollWidth;
  c.querySelectorAll('button').forEach(b => b.onclick = () => dive(path[+b.dataset.j]));
}
$('#bClear').onclick = () => { path.length = 0; renderPath(); };
$('#idx').onclick = e => { const b = e.target.closest('button[data-id]'); if (!b) return; dive(byId[b.dataset.id]); if (sheet) setDrawer(false); };

/* ---------- layout toggle ---------- */
function setLayout(l) {
  if (l === layout) return; layout = l;
  N.forEach(n => FROM[n.i].copy(P[n.i])); timeMixFrom = timeMix; morphT0 = performance.now();
  $('#bMeaning').setAttribute('aria-pressed', l === 'meaning'); $('#bTime').setAttribute('aria-pressed', l === 'time');
  if (!focus) fly(() => HOME.t, () => (l === 'time' ? TIMEV : HOME.c), 1600);
}
$('#bMeaning').onclick = () => setLayout('meaning');
$('#bTime').onclick = () => setLayout('time');
$('#bReset').onclick = reset;
function setView(patch) {
  Object.assign(view, patch);
  $('#vFall').value = view.falloff; $('#vFallOut').textContent = view.falloff ? view.falloff : 'Off';
  document.querySelectorAll('#vLinks button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === view.links));
  $('#vIso').setAttribute('aria-pressed', view.isolate);
  setHL();
}
$('#bView').onclick = () => { const on = !$('#view').classList.contains('on'); $('#view').classList.toggle('on', on); $('#bView').setAttribute('aria-expanded', on); };
$('#vFall').oninput = e => setView({falloff: +e.target.value});
$('#vLinks').onclick = e => { const b = e.target.closest('button[data-v]'); if (b) setView({links: b.dataset.v}); };
$('#vIso').onclick = () => setView({isolate: !view.isolate});

/* ---------- pointer ---------- */
let down = null;
function pickGhost(x, y) { let best = null, bd = 1e9;
  GHOSTS.forEach(g => { if (g.vis < .5 || g.s.z > 1) return; const d = Math.hypot(g.s.x - x, g.s.y - y), lim = Math.max(12, g.s.r); if (d < lim && d / lim < bd) { bd = d / lim; best = g; } });
  return best; }
function pick(x, y) { let best = null, bd = 1e9;
  N.forEach(n => { const s = scr[n.i]; if (s.z > 1 || n.hidden) return; const d = Math.hypot(s.x - x, s.y - y), lim = Math.max(14, s.r + 4); if (d < lim && d / lim + s.z * .01 < bd) { bd = d / lim + s.z * .01; best = n; } });
  return best; }
function showTip(n) {
  const t = $('#tip'); t.style.setProperty('--c', n.impColor);
  t.innerHTML = `<b>${esc(n.title)}</b><span class="mono">${esc(MED[n.medium] || n.medium)} · ${esc(yearTxt(n))}${n.possible ? ' · possible' : n.status !== 'finished' ? ' · ' + esc(STAT[n.status].toLowerCase()) : ''}</span>`;
  t.style.opacity = 1; posTip(n);
}
function posTip(n) { const t = $('#tip'), s = scr[n.i]; let x = s.x + s.r + 12, y = s.y - 18; if (x + 260 > W) x = s.x - s.r - 12 - t.offsetWidth; t.style.transform = `translate(${x}px,${y}px)`; }
function hideTip() { $('#tip').style.opacity = 0; }
function interact() { idleT = performance.now(); controls.autoRotate = false; $('#hint').style.opacity = 0; }
canvas.addEventListener('pointerdown', e => { down = {x: e.clientX, y: e.clientY, t: performance.now()}; interact(); });
canvas.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || flight) return;
  const g = pickGhost(e.clientX, e.clientY);
  if (g) { if (hover) { hover = null; setHL(); } canvas.classList.add('pt'); const t = $('#tip'); t.style.setProperty('--c', g.n.impColor);
    t.innerHTML = `<b>${esc(g.v.label)}</b><span class="mono">${esc(g.v.date)}${g.v.note ? ' · ' + esc(g.v.note) : ''}</span>`; t.style.opacity = 1;
    t.style.transform = `translate(${g.s.x + g.s.r * g.ax + 10}px,${g.s.y - 18}px)`; return; }
  const n = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4 ? null : pick(e.clientX, e.clientY);
  if (n !== hover) { hover = n; setHL(); canvas.classList.toggle('pt', !!n); n ? showTip(n) : hideTip(); }
});
canvas.addEventListener('pointerleave', () => { if (hover) { hover = null; setHL(); hideTip(); } });
canvas.addEventListener('pointerup', e => {
  if (!down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null;
  if (moved > 6 || dt > 600 || flight) return;
  const g = pickGhost(e.clientX, e.clientY);
  if (g) return selectVersion(g.n, g.k);
  const n = pick(e.clientX, e.clientY);
  if (n) dive(n); else if (focus) closePanel();
});
controls.addEventListener('start', interact);

/* ---------- keyboard ---------- */
function orbit(dt, dp) { tmp.copy(camera.position).sub(controls.target); const s = new THREE.Spherical().setFromVector3(tmp);
  s.theta += dt; s.phi = clamp(s.phi + dp, .15, Math.PI - .15); tmp.setFromSpherical(s); camera.position.copy(controls.target).add(tmp); interact(); }
function zoom(f) { tmp.copy(camera.position).sub(controls.target); tmp.setLength(clamp(tmp.length() * f, 8, 700)); camera.position.copy(controls.target).add(tmp); interact(); }
addEventListener('keydown', e => {
  if (e.target.matches('input,textarea') || e.metaKey || e.ctrlKey || e.altKey) { if (e.key === 'Escape') setDrawer(false); return; }
  const k = e.key;
  if (k === 'Escape') { if ($('#drawer').classList.contains('on')) setDrawer(false); else if (focus) closePanel(); else reset(); }
  else if (k === 't' || k === 'T') setLayout(layout === 'time' ? 'meaning' : 'time');
  else if (k === 'r' || k === 'R') reset();
  else if (k === 'i' || k === 'I') setDrawer(!$('#drawer').classList.contains('on'));
  else if (k === 'c' || k === 'C') setView({links: {all: 'focus', focus: 'off', off: 'all'}[view.links]});
  else if (k === 'o' || k === 'O') setView({isolate: !view.isolate});
  else if (k === 'ArrowLeft') orbit(-.12, 0); else if (k === 'ArrowRight') orbit(.12, 0);
  else if (k === 'ArrowUp') orbit(0, -.1); else if (k === 'ArrowDown') orbit(0, .1);
  else if (k === '+' || k === '=') zoom(.85); else if (k === '-' || k === '_') zoom(1.18);
  else if (/^[np]$/i.test(k)) { const j = focus ? focus.ti : -1, s = /n/i.test(k) ? 1 : -1; dive(timeOrder[(j + s + timeOrder.length) % timeOrder.length]); }
  else return;
  if (k.startsWith('Arrow')) e.preventDefault();
});

/* ---------- frame ---------- */
let arrived = RM;
function frame(now) {
  requestAnimationFrame(frame);
  const t = now / 1000, tA = RM ? 10 : (now - T0) / 1000;
  shared.uTime.value = t;

  if (!arrived) {
    partMat.uniforms.uP.value = clamp((tA - .5) / 2.3);
    partMat.uniforms.uA.value = 1 - clamp((tA - 2.7) / 1);
    shared.uFade.value = clamp((tA - 2.1) / 1);
    edgeMat.uniforms.uFade.value = clamp((tA - 2.9) / 1);
    if (tA > 1) $('#status').style.opacity = 0;
    if (tA > 3.9) { parts.visible = false; arrived = true; shared.uFade.value = 1;
      const h = decodeURIComponent(location.hash.slice(1)); if (h && byId[h] && !focus) dive(byId[h]); }
  } else edgeMat.uniforms.uFade.value = 1 - .7 * timeMix;

  const target = layout === 'time' ? LT : LM, goal = layout === 'time' ? 1 : 0;
  if (morphT0 >= 0) {
    const el = now - morphT0, dur = RM ? 1 : 1700; let done = true;
    N.forEach(n => { const del = RM ? 0 : (layout === 'time' ? n.ti : timeOrder.length - n.ti) * 14;
      const k = ease(clamp((el - del) / dur)); if (k < 1) done = false; P[n.i].lerpVectors(FROM[n.i], target[n.i], k); });
    timeMix = timeMixFrom + (goal - timeMixFrom) * ease(clamp(el / (dur + timeOrder.length * 14)));
    if (done) { morphT0 = -1; timeMix = goal; }
  }

  if (flight) {
    const k = ease(clamp((now - flight.t0) / flight.dur));
    controls.target.lerpVectors(flight.tf, flight.getT(), k);
    camera.position.lerpVectors(flight.cf, flight.getC(), k);
    if (flight.arc) camera.position.y += Math.sin(Math.PI * k) * flight.arc;
    if (k >= 1) { flight = null; controls.enabled = true; if (walkEdge) { walkEdge = null; setHL(); } }
  } else if (focus) {
    tmp.subVectors(P[focus.i], controls.target); controls.target.add(tmp); camera.position.add(tmp);
  }
  if (!flight && !focus && !RM && now - idleT > 7000) controls.autoRotate = true;
  controls.update();

  N.forEach(n => { if (Math.abs(n.ax - n.tax) + Math.abs(n.ay - n.tay) > .002) { n.ax += (n.tax - n.ax) * .14; n.ay += (n.tay - n.ay) * .14; n.mat.uniforms.uAsp.value.set(n.ax, n.ay); } });
  GHOSTS.forEach(g => { const n = g.n, on = focus === n && n.trail; g.vis += ((on ? 1 : 0) - g.vis) * .09;
    const j = n.ghosts.length - g.k, e = ease(clamp(g.vis));
    if (n.trail) g.mesh.position.copy(P[n.i]).addScaledVector(n.trail, n.size * j * e); else g.mesh.position.copy(P[n.i]);
    g.fade.value = g.vis * shared.uFade.value; g.mat.uniforms.uHL.value = g.vis < .02 ? 0 : n.sel === g.k ? 2 : 1;
    if (g.vis > .5) { const t = want(thumb(g.key, 256)); if (t.state === 'ready' && g.mat.uniforms.uHi.value !== t.tex) g.mat.uniforms.uHi.value = t.tex; }
    g.mat.uniforms.uHiMix.value = g.mat.uniforms.uHi.value !== BLANK ? Math.min(1, g.mat.uniforms.uHiMix.value + .06) : 0; });
  N.forEach(n => { n.mesh.position.copy(P[n.i]);
    const u = n.mat.uniforms.uHiMix, has = n.mat.uniforms.uHi.value !== BLANK && (n.wantHi || n.video);
    u.value = has ? Math.min(1, u.value + .06) : Math.max(0, u.value - .03); });
  const ep = eg.attributes.position, ed = eg.attributes.dist;
  E.forEach(e => { const a = P[e.a.i], b = P[e.b.i]; ep.setXYZ(e.i*2, a.x, a.y, a.z); ep.setXYZ(e.i*2+1, b.x, b.y, b.z); ed.setX(e.i*2, 0); ed.setX(e.i*2+1, a.distanceTo(b)); });
  ep.needsUpdate = true; ed.needsUpdate = true;
  const sp = spine.geometry.attributes.position; timeOrder.forEach((n, j) => sp.setXYZ(j, P[n.i].x, P[n.i].y, P[n.i].z)); sp.needsUpdate = true;
  spine.material.opacity = .6 * timeMix * shared.uFade.value;
  const tp = trail.geometry.attributes.position; path.forEach((n, j) => tp.setXYZ(j, P[n.i].x, P[n.i].y, P[n.i].z)); tp.needsUpdate = true;
  trail.geometry.setDrawRange(0, path.length); trail.material.opacity = path.length > 1 ? .55 : 0;

  /* screen-space pass: size on screen drives grain, streaming, labels and picking */
  const fade = shared.uFade.value, f = hover || focus, set = f && new Set([f.id, ...f.nb.map(x => x.n.id)]);
  N.forEach(n => {
    v3.copy(P[n.i]); const dist = v3.distanceTo(camera.position); v3.project(camera);
    const s = scr[n.i]; s.x = (v3.x + 1) / 2 * W; s.y = (1 - v3.y) / 2 * H; s.z = v3.z;
    s.r = .5 * n.size * scale / Math.max(dist, 1);
    n.mat.uniforms.uPx.value = s.r * 2;
    const near = dist < 90 + n.size * 3;
    s.show = fade > .5 && s.z < 1 && !n.hidden && n !== hover && n !== focus && (set ? set.has(n.id) : (n.depth <= (sheet ? 1 : 2) || near));
  });
  const td = camera.position.distanceTo(controls.target);
  shared.uFogNear.value = td * .85; shared.uFogRange.value = view.falloff ? 30 + (100 - view.falloff) * 4 : 1e5;
  GHOSTS.forEach(g => { if (g.vis < .02) { g.s.z = 2; return; } v3.copy(g.mesh.position); const dist = v3.distanceTo(camera.position); v3.project(camera);
    g.s.x = (v3.x + 1) / 2 * W; g.s.y = (1 - v3.y) / 2 * H; g.s.z = v3.z; g.s.r = .5 * g.n.size * .72 * scale / Math.max(dist, 1); g.mat.uniforms.uPx.value = g.s.r * 2; });
  streamLOD(now);
  renderer.render(scene, camera);

  const placed = [];
  years.forEach(y => { const s = scr[y.n.i], on = timeMix > .6 && !focus && s.z < 1;
    if (!y.w) y.w = y.el.offsetWidth || 40;
    const x = s.x - s.r - 8 - y.w, yy = s.y - 9; y.el.style.opacity = on ? timeMix : 0;
    if (on) { placed.push([x - 2, yy, x + y.w + 2, yy + 17]); y.el.style.transform = `translate(${x.toFixed(1)}px,${yy.toFixed(1)}px)`; } });
  const pr = n => (n === focus || n === hover ? 1e4 : set && set.has(n.id) ? 1e3 : 0) + n.size - n.depth;
  [...N].sort((a, b) => pr(b) - pr(a)).forEach(n => {
    const s = scr[n.i], el = labels[n.i];
    if (s.show) { if (!n.lw) n.lw = el.offsetWidth || 80;
      const x = s.x + s.r * n.ax * 1.02 + 7, y = s.y - 9, r = [x - 2, y, x + n.lw + 2, y + 17];
      if (placed.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) s.show = false;
      else { placed.push(r); el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; } }
    el.style.opacity = s.show ? (n.possible ? .5 : 1) : 0;
  });
  if (hover) posTip(hover);
  if (focus && $('#panel').classList.contains('on')) {
    const s = scr[focus.i], p = $('#panel'), ld = $('#ld'), hw = s.r * focus.ax;
    if (!sheet) {
      const pw = p.offsetWidth, ph = p.offsetHeight, right = s.x < W * .58;
      let x = right ? s.x + hw + 48 : s.x - hw - 48 - pw; x = clamp(x, 16, W - pw - 16);
      const y = clamp(s.y - 60, 76, Math.max(76, H - ph - 70));
      p.style.left = x + 'px'; p.style.top = y + 'px';
      const ex = right ? x : x + pw, ey = clamp(s.y, y + 14, y + ph - 14), sx = s.x + (right ? hw + 4 : -hw - 4);
      ld.setAttribute('x1', sx); ld.setAttribute('y1', s.y); ld.setAttribute('x2', ex); ld.setAttribute('y2', ey);
      ld.setAttribute('stroke', focus.impColor); ld.setAttribute('opacity', s.z < 1 && Math.abs(ex - sx) > 8 ? .7 : 0);
    } else ld.setAttribute('opacity', 0);
  }
}
requestAnimationFrame(frame);
setHL();
document.fonts?.ready.then(() => N.forEach(n => n.lw = 0));
if (matchMedia('(hover: none)').matches) $('#hint').textContent = 'Drag to orbit · pinch to zoom · tap a work';
window.__map = {get playing() { return playing; }, N, E, P, setLayout, dive, reset, texCache, get focus() { return focus; }};
