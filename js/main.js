// The Map — AntiNoise Netwerx. Static web app: data/map.json + media tiers + three.js.
// ?edit opens the studio (js/editor.js): hand placement, add/delete/connect, uploads, kept as a local draft.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';

THREE.ColorManagement.enabled = false; // colours and textures stay as authored (sRGB in, sRGB out)

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const EDIT = new URLSearchParams(location.search).has('edit');
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const QUICK = RM || EDIT;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = t => t < .5 ? 4*t*t*t : 1 - ((-2*t + 2)**3)/2;
const MED = {music:'Music', writing:'Writing', story:'Story', video:'Video', visual:'Visual system', system:'System', tool:'Tool', profile:'Profile'};
const STAT = {finished:'Finished', 'in-progress':'In progress', perpetual:'Perpetual'};
const SHAPES = ['record', 'page', 'tile', 'screen', 'panel', 'hexagon', 'circle', 'diamond'];
const SHAPE_NAME = {record:'Record', page:'Page', tile:'App tile', screen:'Screen', panel:'Panel', hexagon:'Hexagon', circle:'Circle', diamond:'Diamond'};
const MED_SHAPE = {music: 0, writing: 1, story: 1, tool: 2, video: 3, visual: 4, system: 5, profile: 6};
const ROUND = new Set([0, 5, 6, 7]); // shapes drawn in a square
const KINDS = {lineage:'Lineage', contains:'Contains', theme:'Theme', collaborator:'Collaborator', remix:'Remix'};
const KIND_ORDER = {lineage:0, contains:1, theme:2, collaborator:3, remix:4};
const REST = {contains: 24, lineage: 42, theme: 50, collaborator: 44, remix: 38};
const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };

const [mapText, M] = await Promise.all([fetch('data/map.json').then(r => r.text()), fetch('data/media.json').then(r => r.json())]);
let D = JSON.parse(mapText);
const BASE_HASH = hashStr(mapText);
let FILES = {}, draftInfo = null; // studio uploads: key -> {blob, name, type}
if (EDIT) {
  const { loadDraft } = await import('./store.js');
  const dr = await loadDraft();
  if (dr?.map) { D = dr.map; FILES = dr.files || {}; draftInfo = dr; }
}
const blobUrls = new Map();
function res(src) { // uploads live in the draft as blobs; everything else is a path or URL
  if (!src || !src.startsWith('upload:')) return src || '';
  const k = src.slice(7), f = FILES[k]; if (!f) return '';
  if (!blobUrls.has(k)) blobUrls.set(k, URL.createObjectURL(f.blob));
  return blobUrls.get(k);
}
const thumb = (id, size) => M.nodes[id] ? `media/n/${encodeURIComponent(id)}-${size}.webp?v=${M.nodes[id].v || ''}` : '';
const Lay = () => ({spacing: 1, nodeScale: 1, linkScale: 1, ...(D.layout || {})});
const viewLocal = {spacing: null, nodeScale: null}; // viewer-only overrides from the View panel
const spacing = () => viewLocal.spacing ?? Lay().spacing, nodeScale = () => viewLocal.nodeScale ?? Lay().nodeScale;
const coverSrc = n => n.cover || (n.media?.type === 'image' ? n.media.src : '');
const thumbFor = n => n.hasImg ? thumb(n.id, 256) : res(n.cov ?? coverSrc(n));
const yearTxt = n => (n.year ?? '') + ((n.confirm || []).includes('year') ? '?' : '');
const statTxt = n => n.possible ? 'Possible' : STAT[n.status] || '';

/* ---------- 2D index (also the no-WebGL fallback) ---------- */
let N = [], E = [], byId = {}, impOrder = [], timeOrder = [];
const hooks = {}; // the studio plugs in here
function buildIndex(f = $('#q').value) {
  f = f.trim().toLowerCase();
  $('#idx').innerHTML = impOrder.map(k => {
    const list = N.filter(n => n.imprint === k && (!f || (n.title + ' ' + (n.summary || '') + ' ' + n.medium).toLowerCase().includes(f)))
      .sort((a, b) => a.depth - b.depth || (a.year || 0) - (b.year || 0) || (a.order || 0) - (b.order || 0));
    if (!list.length) return '';
    return `<h3 style="--c:${esc(D.imprints[k].color)}">${esc(D.imprints[k].name)}</h3>` + list.map(n => { const t = thumbFor(n);
      return `<button data-id="${esc(n.id)}">${t ? `<img src="${esc(t)}" alt="" loading="lazy" decoding="async">` : `<i class="ph" style="--c:${esc(n.impColor)}"></i>`}<b>${esc(n.title)}</b><span class="mono">${esc(MED[n.medium] || n.medium)} · ${esc(yearTxt(n))} · ${esc(statTxt(n))}</span></button>`; }).join('');
  }).join('') || '<p class="mono" style="padding:8px;color:var(--mute);font-size:12px">Nothing matches.</p>';
}
$('#q').addEventListener('input', () => buildIndex());
function setDrawer(on) {
  $('#drawer').classList.toggle('on', on); $('#drawer').setAttribute('aria-hidden', !on);
  $('#bIndex').setAttribute('aria-expanded', on);
  if (on) setTimeout(() => $('#q').focus(), 50); else $('#bIndex').focus({preventScroll: true});
}
$('#bIndex').onclick = () => setDrawer(!$('#drawer').classList.contains('on'));
$('#bClose').onclick = () => setDrawer(false);
if (innerWidth > 700 && !EDIT) $('#key').open = true;

const hasGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();

/* ---------- data model ---------- */
function model() {
  D.imprints ||= {}; D.imprints.unfiled ||= {name: 'Unfiled', color: '#8d899c', rim: '#c9c6d4'};
  impOrder = Object.keys(D.imprints);
  N = D.nodes.map((d, i) => ({...d, d, i, nb: []}));
  byId = Object.fromEntries(N.map(n => [n.id, n]));
  E = (D.edges || []).map((d, k) => ({...d, d, k})).filter(e => byId[e.source] && byId[e.target] && e.source !== e.target)
    .map((e, i) => ({...e, i, a: byId[e.source], b: byId[e.target]}));
  E.forEach(e => { e.a.nb.push({n: e.b, e, out: true}); e.b.nb.push({n: e.a, e, out: false}); });
  const parentOf = n => E.find(e => e.kind === 'contains' && e.b === n)?.a;
  N.forEach(n => { let d = 0, p = n; while ((p = parentOf(p)) && d < 9) d++; n.depth = n.id === D.root ? 0 : Math.max(d, 1); });
  const desc = (n, seen = new Set()) => { if (seen.has(n)) return 0; seen.add(n); return E.filter(e => e.kind === 'contains' && e.a === n).reduce((s, e) => s + 1 + desc(e.b, seen), 0); };
  const ns = nodeScale();
  N.forEach(n => {
    n.w = 1 + desc(n) + (n.weight || 0);
    n.base = 6.5 + 4.4 * Math.log2(1 + Math.max(0, n.w)); n.size = n.base * ns;
    const imp = D.imprints[n.imprint] || D.imprints.unfiled, tone = n.tone && D.tones?.[n.tone];
    n.col = new THREE.Color(n.color || (tone || imp).color);
    if (n.color) { const h = n.col.getHSL({}); n.rim = new THREE.Color().setHSL(h.h, h.s, Math.min(.92, h.l + .22)); } else n.rim = new THREE.Color((tone || imp).rim || (tone || imp).color);
    n.impName = imp.name; n.impColor = n.color || imp.color;
    n.edgeCol = n.col.getHSL({}).l < .2 ? n.rim : n.col;
    n.stat = n.possible ? 3 : ({finished: 0, 'in-progress': 1, perpetual: 2}[n.status] ?? 0);
    n.seed = Math.abs(Math.sin((n.i + 1) * 12.9898 + n.id.length) * 43758.5453) % 1;
    const c = coverSrc(n), mm = M.nodes[n.id], m = mm && (!c || mm.src === c) ? mm : null; // built tiers stand in for a cover once it is published
    n.cov = m ? '' : c; n.tile = m ? m.tile : [-1, 0, 0, 0]; n.hasImg = !!m;
    n.shapeI = n.shape && SHAPES.includes(n.shape) ? SHAPES.indexOf(n.shape) : MED_SHAPE[n.medium] ?? 4;
    n.aspect = n.aspect || (m && m.aspect) || [1, 1];
    if (ROUND.has(n.shapeI)) n.aspect = [1, 1];
    const am = Math.max(...n.aspect); n.ax = n.aspect[0] / am; n.ay = n.aspect[1] / am;
  });
  timeOrder = [...N].sort((a, b) => (a.year || 0) - (b.year || 0) || (a.order || 0) - (b.order || 0) || a.i - b.i);
  timeOrder.forEach((n, j) => n.ti = j);
  $('#count').textContent = `AntiNoise Netwerx · ${N.length} works · ${E.length} links`;
  $('#keylist').innerHTML = impOrder.filter(k => k !== 'unfiled' || N.some(n => n.imprint === 'unfiled')).map(k => `<li><i class="sw" style="background:${esc(D.imprints[k].color)}"></i>${esc(D.imprints[k].name)}</li>`).join('') +
    '<li><i class="sw" style="background:var(--ink)"></i>Finished</li><li><i class="sw grain"></i>In progress</li><li><i class="sw ring"></i>Perpetual</li><li><i class="sw hollow"></i>Possible</li>';
}
model(); buildIndex();
if (!hasGL) {
  $('#status').textContent = 'This device can’t draw the 3D map. The Index lists every work.';
  setDrawer(true);
  throw new Error('no webgl');
}

/* ---------- layouts ---------- */
let rs = 7; const rnd = () => (rs = rs * 16807 % 2147483647) / 2147483647;
function serialPoints(o, n, kids) { // a parent's children spread over a sphere around it, in order: fixed turn, fixed step outward
  const u = o.clone().normalize(); if (u.lengthSq() < .5) u.set(0, 1, 0);
  const e1 = new THREE.Vector3().crossVectors(u, Math.abs(u.y) > .9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), e2 = new THREE.Vector3().crossVectors(u, e1);
  const {first = 18, step = 5, turn = 137.508} = n.serial || {};
  return kids.map((k, j) => { const az = j * turn * Math.PI / 180, cp = 1 - 2 * (j + .5) / kids.length, sp = Math.sqrt(1 - cp * cp), r = first + j * step;
    return o.clone().addScaledVector(u, cp * r).addScaledVector(e1, Math.cos(az) * sp * r).addScaledVector(e2, Math.sin(az) * sp * r); });
}
const serialKids = n => E.filter(e => e.kind === 'contains' && e.a === n).map(e => e.b).sort((a, b) => (a.track ?? 99) - (b.track ?? 99));
function simLayout() { // the computed layout, used until a work has been placed by hand
  rs = 7;
  const anchor = {[byId[D.root]?.imprint]: new THREE.Vector3()};
  const imps = impOrder.filter(k => k !== byId[D.root]?.imprint);
  imps.forEach((k, j) => { const y = 1 - (j + .5) / imps.length * 2, r = Math.sqrt(1 - y*y), th = j * 2.39996;
    anchor[k] = new THREE.Vector3(Math.cos(th) * r, y * .7, Math.sin(th) * r).multiplyScalar(90); });
  const p = N.map(() => new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).multiplyScalar(140));
  const v = N.map(() => new THREE.Vector3()), f = N.map(() => new THREE.Vector3()), d = new THREE.Vector3();
  const pairs = [];
  for (let a = 0; a < N.length; a++) for (let b = a + 1; b < N.length; b++) {
    const s = (N[a].tags || []).filter(t => (N[b].tags || []).includes(t)).length; if (s) pairs.push([a, b, s]); }
  const ls = Lay().linkScale;
  const serials = N.filter(n => n.serial).map(n => ({n, kids: serialKids(n)}));
  const pinned = new Set(serials.flatMap(s => s.kids.map(k => k.i)));
  const placeSerials = () => serials.forEach(({n, kids}) => serialPoints(p[n.i], n, kids).forEach((q, j) => { p[kids[j].i].copy(q); v[kids[j].i].set(0, 0, 0); }));
  for (let it = 0; it < 700; it++) {
    const cool = 1 - Math.min(it, 520) / 520;
    if (it >= 420) placeSerials();
    f.forEach(x => x.set(0, 0, 0));
    for (let a = 0; a < N.length; a++) for (let b = a + 1; b < N.length; b++) {
      d.subVectors(p[a], p[b]); const q = Math.max(d.lengthSq(), 4), k = 3000 / q;
      d.normalize().multiplyScalar(k); f[a].add(d); f[b].sub(d); }
    E.forEach(e => { if (it >= 420 && (pinned.has(e.b.i) || pinned.has(e.a.i)) && e.kind === 'contains') return;
      d.subVectors(p[e.b.i], p[e.a.i]); const L = d.length() || 1, k = (L - (e.length || REST[e.kind] || 40) * ls) * (e.kind === 'contains' ? .07 : .03);
      d.multiplyScalar(k / L); f[e.a.i].add(d); f[e.b.i].sub(d); });
    pairs.forEach(([a, b, s]) => { d.subVectors(p[b], p[a]); const L = d.length() || 1, k = (L - 46) * .004 * s;
      d.multiplyScalar(k / L); f[a].add(d); f[b].sub(d); });
    N.forEach(n => { const A = anchor[n.imprint] || anchor.unfiled || new THREE.Vector3(), k = n.id === D.root ? .2 : n.possible ? .05 : .014;
      d.copy(n.possible ? A.clone().multiplyScalar(1.3) : A).sub(p[n.i]).multiplyScalar(k); f[n.i].add(d); });
    N.forEach((n, i) => { if (it >= 420 && pinned.has(i)) return; v[i].add(f[i]).multiplyScalar(.55); p[i].addScaledVector(v[i], .5 + cool * (it < 520 ? 1 : .3)); });
  }
  placeSerials();
  const real = p.filter((x, i) => !N[i].possible), c = real.reduce((a, x) => a.add(x), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, real.length));
  p.forEach(x => x.sub(c));
  const m = Math.max(1, ...real.map(x => x.length())); p.forEach(x => x.multiplyScalar(128 / m));
  return p;
}
function basePositions() { // unscaled positions: hand-placed where set, computed otherwise
  if (!N.some(n => n.d.pos)) return simLayout();
  const p = N.map(n => n.d.pos ? new THREE.Vector3(...n.d.pos) : null);
  N.forEach(n => { if (p[n.i]) return; // unplaced work in a placed map: sit beside what it links to
    const ref = n.nb.map(x => p[x.n.i]).filter(Boolean); rs = 7 + n.i;
    const c = ref.length ? ref.reduce((a, x) => a.add(x), new THREE.Vector3()).multiplyScalar(1 / ref.length) : new THREE.Vector3();
    p[n.i] = c.add(new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).multiplyScalar(40)); });
  return p;
}
function meaningLayout() { const s = spacing(); return basePositions().map(v => v.multiplyScalar(s)); }
function timeLayout() {
  const p = N.map(() => new THREE.Vector3()), L = Math.max(1, timeOrder.length - 1), s = spacing();
  let th = 0; const pts = timeOrder.map((n, j) => { const r = 16 + 7.5 * th, q = [Math.cos(th) * r, Math.sin(th) * r];
    th += (n.year !== timeOrder[j + 1]?.year ? 30 : 15) / r; return q; });
  const m = Math.max(1, ...pts.map(q => Math.hypot(q[0], q[1])));
  timeOrder.forEach((n, j) => { const q = pts[j]; p[n.i].set(q[0] * 118 / m * s, (-36 + 72 * j / L) * s, q[1] * 118 / m * s); });
  return p;
}
// Relax: spread overlaps and settle links toward their length, starting from where works are now. Locked works stay put.
function relax(iters = 260, only = null) {
  const ls = Lay().linkScale, sp = spacing();
  const p = P.map(v => v.clone().multiplyScalar(1 / sp)), v = N.map(() => new THREE.Vector3()), f = N.map(() => new THREE.Vector3()), d = new THREE.Vector3();
  const free = N.map(n => !n.d.locked && (!only || only.has(n.id)));
  for (let it = 0; it < iters; it++) {
    const cool = 1 - it / iters;
    f.forEach(x => x.set(0, 0, 0));
    for (let a = 0; a < N.length; a++) for (let b = a + 1; b < N.length; b++) {
      d.subVectors(p[a], p[b]); const L = Math.max(d.length(), .5), min = (N[a].size + N[b].size) * .75 / sp;
      const k = 900 / (L * L) + (L < min ? (min - L) * .6 : 0); d.multiplyScalar(k / L); f[a].add(d); f[b].sub(d); }
    E.forEach(e => { d.subVectors(p[e.b.i], p[e.a.i]); const L = d.length() || 1, k = (L - (e.d.length || REST[e.kind] || 40) * ls) * (e.kind === 'contains' ? .05 : .025);
      d.multiplyScalar(k / L); f[e.a.i].add(d); f[e.b.i].sub(d); });
    N.forEach((n, i) => { if (!free[i]) return; f[i].clampLength(0, 6); v[i].add(f[i]).multiplyScalar(.6); p[i].addScaledVector(v[i], .3 + .7 * cool); });
  }
  return p;
}

/* ---------- three ---------- */
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
const DPR = Math.min(devicePixelRatio || 1, 2); renderer.setPixelRatio(DPR); renderer.setClearColor(0x0a0a0a, 1);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, .5, 6000);
const HOME = {t: new THREE.Vector3(), c: new THREE.Vector3(0, 46, 250)}, TIMEV = new THREE.Vector3(0, 205, 150);
camera.position.copy(HOME.c);
const controls = new OrbitControls(camera, canvas);
Object.assign(controls, {enableDamping: true, dampingFactor: .08, autoRotate: !QUICK, autoRotateSpeed: .35, minDistance: 4, maxDistance: 1600,
  enablePan: true, screenSpacePanning: true, zoomToCursor: true, rotateSpeed: .7, zoomSpeed: .9, panSpeed: .9});
const loader = new THREE.TextureLoader();
const prepTex = t => { t.colorSpace = THREE.NoColorSpace; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); return t; };
const atlas = prepTex(await loader.loadAsync(M.atlas));
const BLANK = new THREE.DataTexture(new Uint8Array([10, 10, 10, 255]), 1, 1); BLANK.needsUpdate = true;

/* nodes: one billboard per work, shaped by type, image streamed by distance */
const shared = {uTime: {value: 0}, uFade: {value: 0}, uAtlas: {value: atlas}, uFogNear: {value: 0}, uFogRange: {value: 1e5}};
const NODE_VS = `uniform float uSize;uniform vec2 uAsp;varying vec2 vUv;varying float vDepth;
void main(){vUv=uv;vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);vDepth=-mv.z;mv.xy+=position.xy*uAsp*uSize*1.45;gl_Position=projectionMatrix*mv;}`;
const NODE_FS = `precision highp float;
uniform sampler2D uAtlas,uHi;uniform vec4 uTile,uCrop;uniform vec2 uAsp;uniform vec3 uCol,uRim;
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
  else if(uShape<5.5) d=hex(q.yx,.93);
  else if(uShape<6.5) d=length(q)-1.;
  else d=(abs(q.x)+abs(q.y)-1.)*.7071;
  float aa=fwidth(d)*1.2,inside=1.-smoothstep(-aa,aa,d);
  vec2 iu=clamp(q*.5+.5,0.,1.);
  vec3 lo=uTile.x<-.5?mix(uCol*.14,uCol*.3,iu.y):texture2D(uAtlas,vec2(mix(uTile.x,uTile.z,iu.x),1.-mix(uTile.w,uTile.y,iu.y))).rgb;
  vec3 hi=texture2D(uHi,uCrop.xy+iu*uCrop.zw).rgb;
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
  c=mix(c,uHL>2.5?vec3(.95,.95,1.)*(.8+.2*sin(uTime*4.)):uCol*1.1,rim*(uHL>1.5?1.:.7));
  float a=inside;
  float halo=(1.-smoothstep(0.,.32,d))*step(0.,d)*(uHL>2.5?.8:uHL>1.5?.55:uHL>1.1?.3:.12);
  vec3 col=mix(uHL>2.5?vec3(1.):uCol,c,inside);a=max(a,halo);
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
    uTile: {value: new THREE.Vector4(...(o.tile || n.tile))}, uCrop: {value: new THREE.Vector4(0, 0, 1, 1)}, uAsp: {value: new THREE.Vector2(o.ax ?? n.ax, o.ay ?? n.ay)}, uCol: {value: n.col}, uRim: {value: n.rim},
    uShape: {value: n.shapeI}, uStat: {value: o.stat ?? n.stat}, uSeed: {value: n.seed}, uHL: {value: o.hl ?? 1}, uPx: {value: 0}, uSize: {value: (o.size ?? n.size) / 2}, uAge: {value: o.age ?? 0}},
  vertexShader: NODE_VS, fragmentShader: NODE_FS, transparent: true, depthWrite: false, extensions: {derivatives: true}
});
const norm = a => { const m = Math.max(...a); return [a[0] / m, a[1] / m]; };
// fit a free texture (cover, uploaded video) into the node: adopt its aspect unless the shape or the data fixes one, else crop to fill
function fitTex(n, w, h) {
  if (!w || !h) return;
  if (!ROUND.has(n.shapeI) && !n.d.aspect) { [n.tax, n.tay] = norm([w, h]); n.aspect = [w, h]; }
  const sa = n.tax / n.tay, ia = w / h, c = n.mat.uniforms.uCrop.value;
  if (ia > sa) { const s = sa / ia; c.set((1 - s) / 2, 0, s, 1); } else { const s = ia / sa; c.set(0, (1 - s) / 2, 1, s); }
}
const coverCache = new Map(); // url -> {tex, w, h, state}
function applyCover(n) {
  const url = res(n.cov); if (!url) return;
  let e = coverCache.get(url);
  if (!e) { e = {state: 'loading', wait: []}; coverCache.set(url, e);
    loader.load(url, t => { e.tex = prepTex(t); e.w = t.image.width; e.h = t.image.height; e.state = 'ready'; e.wait.forEach(f => f()); e.wait = []; }, undefined, () => { e.state = 'error'; }); }
  const set = () => { if (byId[n.id] !== n) return; n.coverTex = e.tex; fitTex(n, e.w, e.h); if (!n.video) n.mat.uniforms.uHi.value = e.tex; };
  e.state === 'ready' ? set() : e.wait.push(set);
}

/* scene objects that depend on the data: rebuilt by build() */
let LM = [], LT = [], P = [], FROM = [], GHOSTS = [], scr = [], labels = [], years = [];
let eg = null, edges = null, spine = null;
const edgeMat = new THREE.ShaderMaterial({uniforms: {uFade: {value: 0}, uFogNear: shared.uFogNear, uFogRange: shared.uFogRange}, transparent: true, depthWrite: false, vertexColors: true,
  vertexShader: `attribute float alpha,dist,dash;varying vec3 vC;varying float vA,vD,vDash,vDepth;void main(){vC=color;vA=alpha;vD=dist;vDash=dash;vec4 mv=modelViewMatrix*vec4(position,1.);vDepth=-mv.z;gl_Position=projectionMatrix*mv;}`,
  fragmentShader: `uniform float uFade,uFogNear,uFogRange;varying vec3 vC;varying float vA,vD,vDash,vDepth;void main(){if(vDash>.5&&fract(vD/3.6)>.55)discard;float fog=clamp((vDepth-uFogNear)/uFogRange,0.,1.);gl_FragColor=vec4(vC,vA*uFade*(1.-fog*.9));}`});
const BASE = {contains: .2, lineage: .55, theme: .4, collaborator: .4, remix: .4};
function mkLine(n, color) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(1, n) * 3), 3));
  const m = new THREE.LineBasicMaterial({color, transparent: true, opacity: 0, depthWrite: false}); const l = new THREE.Line(g, m); l.frustumCulled = false; scene.add(l); return l; }
const trail = mkLine(64, 0xb8b8ff); trail.geometry.setDrawRange(0, 0);
let layout = 'meaning', morphT0 = -1, morphStag = true, timeMix = 0, timeMixFrom = 0;
let focus = null, hover = null, flight = null, follow = false, idleT = 0, walkEdge = null, playing = null;
const sel = new Set(); // studio selection (ids)
const path = [];

function build() {
  const old = Object.fromEntries(N.filter(n => n.mesh).map(n => [n.id, n]));
  N.forEach(n => { if (!n.mesh) return; scene.remove(n.mesh); n.mat.dispose(); n.ghosts.forEach(g => { scene.remove(g.mesh); g.mat.dispose(); }); });
  if (edges) { scene.remove(edges); eg.dispose(); }
  if (spine) { scene.remove(spine); spine.geometry.dispose(); spine.material.dispose(); }
  $('#labels').innerHTML = '';
  model();
  N.forEach(n => {
    n.mat = nodeMat(n);
    n.mesh = new THREE.Mesh(quad, n.mat); n.mesh.frustumCulled = false; n.mesh.renderOrder = 2; scene.add(n.mesh);
    n.tax = n.ax; n.tay = n.ay;
    const o = old[n.id];
    const vs = (n.versions || []).filter(v => v && v.src);
    n.sel = o && o.versions === n.versions ? o.sel : vs.length - 1;
    if (o) { // keep what was already loaded so edits don't flash
      if (o.cov === n.cov && !o.video && o.mat.uniforms.uHi.value !== BLANK) { n.mat.uniforms.uHi.value = o.mat.uniforms.uHi.value; n.mat.uniforms.uHiMix.value = o.mat.uniforms.uHiMix.value; n.mat.uniforms.uCrop.value.copy(o.mat.uniforms.uCrop.value); n.wantHi = o.wantHi; }
      if (o.cov === n.cov && o.coverTex && !ROUND.has(n.shapeI) && !n.d.aspect) { n.tax = o.tax; n.tay = o.tay; n.ax = o.ax; n.ay = o.ay; n.mat.uniforms.uAsp.value.set(n.ax, n.ay); }
      n.trail = o.trail;
      if (o.video && playing === o && n.media?.type === o.media?.type && curSrc(n) === o.video.src) { n.video = o.video; playing = n; if (n.video.tex) n.mat.uniforms.uHi.value = n.video.tex; n.mat.uniforms.uHiMix.value = 1; }
    }
    if (n.cov) applyCover(n);
    n.ghosts = vs.slice(0, -1).map((v, k) => {
      const key = `${n.id}~${k}`, m = M.nodes[key], [ax, ay] = norm(v.aspect || n.aspect), fade = {value: 0};
      const mat = nodeMat(n, {tile: m?.tile || [-1, 0, 0, 0], ax, ay, stat: 0, hl: 0, size: n.size * .72, age: .25 + .6 * (vs.length - 2 - k) / Math.max(1, vs.length - 2), fade});
      const mesh = new THREE.Mesh(quad, mat); mesh.frustumCulled = false; mesh.renderOrder = 1; scene.add(mesh);
      return {n, k, v, key, mat, mesh, fade, vis: 0, ax, s: {x: 0, y: 0, r: 0, z: 2}};
    });
  });
  if (playing && byId[playing.id] !== playing) { const o = playing; playing = null; o.video?.el.pause(); }
  GHOSTS = N.flatMap(n => n.ghosts);

  eg = new THREE.BufferGeometry();
  const ne = Math.max(1, E.length);
  eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ne * 6), 3));
  eg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(ne * 6), 3));
  eg.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(ne * 2), 1));
  eg.setAttribute('dist', new THREE.BufferAttribute(new Float32Array(ne * 2), 1));
  eg.setAttribute('dash', new THREE.BufferAttribute(new Float32Array(ne * 2), 1));
  E.forEach(e => { eg.attributes.color.setXYZ(e.i*2, e.a.edgeCol.r, e.a.edgeCol.g, e.a.edgeCol.b); eg.attributes.color.setXYZ(e.i*2+1, e.b.edgeCol.r, e.b.edgeCol.g, e.b.edgeCol.b);
    const dsh = e.kind === 'theme' || e.kind === 'remix' ? 1 : 0; eg.attributes.dash.setX(e.i*2, dsh); eg.attributes.dash.setX(e.i*2+1, dsh); });
  eg.setDrawRange(0, E.length * 2);
  edges = new THREE.LineSegments(eg, edgeMat); edges.frustumCulled = false; scene.add(edges);
  spine = mkLine(timeOrder.length, 0xb8b8ff);

  LM = meaningLayout(); LT = timeLayout();
  P = (layout === 'time' ? LT : LM).map(v => v.clone()); FROM = P.map(v => v.clone()); morphT0 = -1; timeMix = layout === 'time' ? 1 : 0;
  scr = N.map(() => ({x: 0, y: 0, r: 0, z: 2}));
  labels = N.map(n => { const el = document.createElement('div'); el.className = 'lbl' + (n.depth > 2 ? ' minor' : ''); el.textContent = n.title; $('#labels').append(el); return el; });
  years = [...new Set(timeOrder.map(n => n.year))].map(y => { const n = timeOrder.find(m => m.year === y); const el = document.createElement('div');
    el.className = 'yr'; el.textContent = (y ?? '') + (timeOrder.filter(m => m.year === y).every(m => (m.confirm || []).includes('year')) ? '?' : ''); $('#labels').append(el); return {n, el}; });

  focus = focus && byId[focus.id] || null; hover = null; walkEdge = null;
  if (!focus && $('#panel').classList.contains('on')) closePanel();
  for (let j = path.length - 1; j >= 0; j--) { const m = byId[path[j].id]; if (m) path[j] = m; else path.splice(j, 1); }
  [...sel].forEach(id => byId[id] || sel.delete(id));
  buildIndex(); renderPath(); setHL();
  hooks.built?.();
}
// positions only (spacing, hand moves): no new meshes
function relayout(animate = false) {
  LM = meaningLayout(); LT = timeLayout();
  if (animate) { N.forEach(n => FROM[n.i].copy(P[n.i])); morphStag = false; morphT0 = performance.now(); }
  else if (morphT0 < 0) N.forEach(n => P[n.i].copy(layout === 'time' ? LT[n.i] : LM[n.i]));
}
function resize_nodes() { const ns = nodeScale(); N.forEach(n => { n.size = n.base * ns; n.mat.uniforms.uSize.value = n.size / 2; n.ghosts.forEach(g => g.mat.uniforms.uSize.value = n.size * .72 / 2); n.lw = 0; }); }

/* arrival: static that resolves into the constellation */
let parts = null, partMat = null;
function makeParticles() {
  const PC = innerWidth < 700 ? 1100 : 2000;
  const pg = new THREE.BufferGeometry(), pS = new Float32Array(PC * 3), pE = new Float32Array(PC * 3), pC = new Float32Array(PC * 3), pK = new Float32Array(PC);
  const wsum = N.reduce((s, n) => s + n.size, 0) || 1;
  for (let j = 0; j < PC; j++) {
    let r = rnd() * wsum, n = N[0]; for (const m of N) { r -= m.size; if (r <= 0) { n = m; break; } }
    const u = new THREE.Vector3(rnd() - .5, rnd() - .5, rnd() - .5).normalize();
    const s = u.clone().multiplyScalar(70 + rnd() * 220); s.y *= .7;
    const e = n ? LM[n.i].clone().addScaledVector(u, n.size * (.1 + rnd() * .35)) : s.clone();
    const c = n ? n.col : new THREE.Color(.7, .7, .8);
    pS.set([s.x, s.y, s.z], j*3); pE.set([e.x, e.y, e.z], j*3); pC.set([c.r, c.g, c.b], j*3); pK[j] = rnd();
  }
  pg.setAttribute('position', new THREE.BufferAttribute(pE, 3)); pg.setAttribute('aStart', new THREE.BufferAttribute(pS, 3));
  pg.setAttribute('aCol', new THREE.BufferAttribute(pC, 3)); pg.setAttribute('aSeed', new THREE.BufferAttribute(pK, 1));
  partMat = new THREE.ShaderMaterial({uniforms: {uP: {value: 0}, uA: {value: 1}, uTime: shared.uTime, uPx: {value: 1.7 * DPR}}, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 aStart,aCol;attribute float aSeed;uniform float uP,uTime,uPx;varying vec3 vC;varying float vK,vSeed;
    void main(){float k=clamp((uP-aSeed*.4)/.6,0.,1.);k=k*k*(3.-2.*k);vec3 p=mix(aStart,position,k);
    p+=(1.-k)*vec3(sin(uTime*9.+aSeed*61.),cos(uTime*7.+aSeed*37.),sin(uTime*8.+aSeed*13.))*.7;
    vC=mix(vec3(.72,.72,.78),aCol,k);vK=k;vSeed=aSeed;gl_PointSize=uPx;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float uA,uTime;varying vec3 vC;varying float vK,vSeed;
    void main(){if(length(gl_PointCoord-.5)>.5)discard;float tw=step(.4,fract(sin(vSeed*91.7+floor(uTime*13.))*43758.5));
    gl_FragColor=vec4(vC,uA*mix(.25+.75*tw,.9,vK)*.85);}`});
  parts = new THREE.Points(pg, partMat); parts.frustumCulled = false; scene.add(parts);
}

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
    if (use && n.mat.uniforms.uHi.value !== use.tex) { n.mat.uniforms.uHi.value = use.tex; n.mat.uniforms.uCrop.value.set(0, 0, 1, 1); }
  });
  for (const [k, e] of texCache) if (e.tex && now - e.last > 9000) {
    if (N.some(n => n.mat.uniforms.uHi.value === e.tex) || GHOSTS.some(g => g.mat.uniforms.uHi.value === e.tex)) continue;
    e.tex.dispose(); texCache.delete(k);
  }
}

/* ---------- state ---------- */
let W = 1, H = 1, scale = 1, sheet = false;
const view = {falloff: 0, links: 'all', isolate: false}; // falloff 0..100, links all|focus|off
const v3 = new THREE.Vector3(), tmp = new THREE.Vector3();
const T0 = performance.now();

function fitDist(aspect) { const hf = Math.atan(Math.tan(camera.fov * Math.PI / 360) * aspect); return Math.max(300, 150 / Math.tan(Math.min(hf, camera.fov * Math.PI / 360))); }
function homeView() {
  const h = D.layout?.home, d = fitDist(camera.aspect);
  if (h?.c && h?.t) { const s = spacing(); HOME.t.set(...h.t).multiplyScalar(s); const k = Math.max(1, d / fitDist(h.aspect || 1.6)); HOME.c.set(...h.c).multiplyScalar(s).sub(HOME.t).multiplyScalar(k).add(HOME.t); }
  else { HOME.t.set(0, 0, 0); HOME.c.set(0, 46, 250).setLength(d * Math.max(.6, spacing())); }
  TIMEV.set(0, 205, 150).setLength(d * 1.02 * Math.max(.6, spacing()));
}
function resize() {
  W = innerWidth; H = innerHeight; sheet = W <= 700;
  renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
  scale = H / (2 * Math.tan(camera.fov * Math.PI / 360));
  homeView();
  if (!flight && !focus && performance.now() - T0 < 4000) { camera.position.copy(layout === 'time' ? TIMEV : HOME.c); controls.target.copy(HOME.t); }
  applyOffset();
}
function applyOffset() { if (sheet && (focus || hooks.sheetOffset?.())) camera.setViewOffset(W, H, 0, H * .22, W, H); else camera.clearViewOffset(); }

function setHL() {
  if (!N.length || !eg) return;
  const f = hover || focus, set = f && new Set([f.id, ...f.nb.map(x => x.n.id)]);
  const iso = view.isolate && focus, fset = iso && new Set([focus.id, ...focus.nb.map(x => x.n.id)]);
  const ed = EDIT && sel.size > 0, sset = ed && new Set([...sel].flatMap(id => [id, ...(byId[id]?.nb.map(x => x.n.id) || [])]));
  N.forEach(n => { n.hidden = iso && !fset.has(n.id);
    n.mat.uniforms.uHL.value = n.hidden ? 0 : sel.has(n.id) ? 3 : EDIT ? (n === hover ? 2 : sset && sset.has(n.id) ? 1.2 : 1) : !set ? 1 : n === f || n === focus ? 2 : set.has(n.id) ? 1.2 : .2; });
  E.forEach(e => { const touches = f && (e.a === f || e.b === f), st = ed && (sel.has(e.a.id) || sel.has(e.b.id));
    let a = EDIT ? (st ? .95 : touches ? .8 : BASE[e.kind] + .1) : !f ? BASE[e.kind] : (e === walkEdge ? 1 : touches ? .95 : .04) * (e.confirm ? .7 : 1);
    if (view.links === 'off' && e !== walkEdge) a = 0; else if (view.links === 'focus' && !touches && !st && e !== walkEdge) a = 0;
    if (e.a.hidden || e.b.hidden) a = 0;
    eg.attributes.alpha.setX(e.i*2, a); eg.attributes.alpha.setX(e.i*2+1, a); });
  eg.attributes.alpha.needsUpdate = true;
}

/* ---------- camera flights ---------- */
function fly(getT, getC, dur = 1100, arc = 0) {
  flight = {t0: performance.now(), dur: RM ? 1 : dur, tf: controls.target.clone(), cf: camera.position.clone(), getT, getC, arc};
  controls.enabled = false; controls.autoRotate = false;
}
function diveDist(n) { const v = (n.media?.type === 'video' && n.media.src) || (n.versions || []).length; return Math.max(10, n.size * (v ? (sheet ? 1.7 : 1.25) : (sheet ? 2.5 : 1.95))); }
function flyToNode(n, arc = 0) {
  const dir = camera.position.clone().sub(controls.target).normalize(), d = diveDist(n);
  if (Math.abs(dir.y) > .6) { dir.y = Math.sign(dir.y) * .35; dir.normalize(); }
  const fwd = dir.clone().negate(), right = new THREE.Vector3().crossVectors(fwd, camera.up).normalize(), up = new THREE.Vector3().crossVectors(right, fwd);
  n.trail = fwd.multiplyScalar(1.15).addScaledVector(right, sheet ? -.3 : -.62).addScaledVector(up, sheet ? .1 : -.12);
  follow = true;
  fly(() => P[n.i], () => tmp.copy(P[n.i]).addScaledVector(dir, d), arc ? 1500 : 1100, arc);
}
// frame without diving: one work or a group
function frameNodes(list) {
  list = list.filter(Boolean); if (!list.length) return;
  const c = list.reduce((a, n) => a.add(P[n.i]), new THREE.Vector3()).multiplyScalar(1 / list.length);
  const r = Math.max(...list.map(n => P[n.i].distanceTo(c) + n.size * .8));
  const dir = camera.position.clone().sub(controls.target).normalize(), d = Math.max(18, r / Math.tan(camera.fov * Math.PI / 360) * 1.25);
  follow = false; fly(() => c, () => c.clone().addScaledVector(dir, d), 900);
}

/* ---------- media: video plays inside its node, audio plays under it, embeds open in the panel ---------- */
const curSrc = n => { const vs = (n.versions || []).filter(v => v && v.src); return vs.length ? vs[Math.min(n.sel, vs.length - 1)].src : n.media?.src; };
const playable = n => (n.media?.type === 'video' || n.media?.type === 'audio') && !!curSrc(n);
function startVideo(n) {
  if (!playable(n)) return;
  const src = curSrc(n), url = res(src), isV = n.media.type === 'video';
  if (n.video && n.video.src !== src) { n.video.el.src = url; n.video.src = src; }
  if (!n.video) {
    const el = document.createElement(isV ? 'video' : 'audio');
    Object.assign(el, {src: url, loop: true, preload: 'auto'});
    if (isV) { el.playsInline = true; el.setAttribute('playsinline', ''); const p = n.hasImg ? thumb(n.id, 1024) : res(n.cov); if (p) el.poster = p; }
    const tex = isV ? new THREE.VideoTexture(el) : null; if (tex) tex.colorSpace = THREE.NoColorSpace;
    n.video = {el, tex, src};
    el.addEventListener('timeupdate', () => playing === n && updateMediaUI(n));
    el.addEventListener('play', () => updateMediaUI(n)); el.addEventListener('pause', () => updateMediaUI(n));
    if (isV) el.addEventListener('loadedmetadata', () => { if (byId[n.id] === n && n.video?.el === el && !n.hasImg) fitTex(n, el.videoWidth, el.videoHeight); });
  }
  playing = n;
  if (n.video.tex) { n.mat.uniforms.uHi.value = n.video.tex; n.mat.uniforms.uStat.value = 0; if (n.hasImg) n.mat.uniforms.uCrop.value.set(0, 0, 1, 1); }
  n.video.el.play().catch(() => updateMediaUI(n)); // blocked autoplay just leaves the play button showing
}
function stopVideo() {
  const n = playing; if (!n) return; playing = null;
  n.video.el.pause(); n.mat.uniforms.uStat.value = n.stat;
  n.video.tex?.dispose(); n.video.el.removeAttribute('src'); n.video.el.load(); n.video = null;
  const vs = (n.versions || []).filter(v => v && v.src); if (vs.length) selectVersion(n, vs.length - 1, false);
  if (n.coverTex) { n.mat.uniforms.uHi.value = n.coverTex; } else { n.mat.uniforms.uHi.value = BLANK; n.mat.uniforms.uHiMix.value = 0; }
}
const fmt = t => isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '0:00';
function selectVersion(n, k, play = true) {
  const vs = (n.versions || []).filter(v => v && v.src); if (!vs[k]) return;
  n.sel = k; const v = vs[k]; [n.tax, n.tay] = norm(v.aspect || n.aspect);
  if (play) startVideo(n);
  const ver = $('#panel .ver'); if (ver && focus === n) ver.textContent = verLine(n);
  document.querySelectorAll('#panel .vers button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.k === k));
}
const verLine = n => { const v = (n.versions || []).filter(v => v && v.src)[n.sel]; return v ? `${v.label} · ${v.date}${v.note ? ' · ' + v.note : ''}` : n.media?.version ? `Version ${n.media.version}` : ''; };
function updateMediaUI(n) {
  const box = $('#panel .player'); if (!box || !n.video) return; const el = n.video.el;
  box.querySelector('.pp').textContent = el.paused ? 'Play' : 'Pause';
  box.querySelector('.mu').textContent = el.muted ? 'Unmute' : 'Mute';
  box.querySelector('.bar i').style.width = (el.duration ? el.currentTime / el.duration * 100 : 0) + '%';
  box.querySelector('.tm').textContent = `${fmt(el.currentTime)} / ${fmt(el.duration)}`;
}
// embeds: known players get their embed address; anything else must already be an https embed address
function embedInfo(raw) {
  let u = String(raw || '').trim(); const m = u.match(/<iframe[^>]+src=["']([^"']+)["']/i); if (m) u = m[1];
  let url; try { url = new URL(u); } catch (e) { return null; } if (url.protocol !== 'https:') return null;
  const h = url.hostname.replace(/^www\.|^m\./, ''), seg = url.pathname.split('/').filter(Boolean);
  if (h === 'youtube.com' || h === 'youtu.be' || h === 'youtube-nocookie.com') {
    const id = h === 'youtu.be' ? seg[0] : url.searchParams.get('v') || (['shorts', 'embed', 'live'].includes(seg[0]) ? seg[1] : null);
    return id ? {src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`, aspect: seg[0] === 'shorts' ? 9 / 16 : 16 / 9, label: 'YouTube'} : null; }
  if (h === 'vimeo.com' && /^\d+$/.test(seg[0] || '')) return {src: `https://player.vimeo.com/video/${seg[0]}`, aspect: 16 / 9, label: 'Vimeo'};
  if (h === 'player.vimeo.com') return {src: url.href, aspect: 16 / 9, label: 'Vimeo'};
  if (h === 'open.spotify.com') return {src: `https://open.spotify.com/embed/${seg.filter(s => s !== 'embed').join('/')}`, height: seg.includes('track') ? 152 : 352, label: 'Spotify'};
  if (h === 'soundcloud.com') return {src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(url.href)}&visual=false`, height: 166, label: 'SoundCloud'};
  if (h === 'suno.com' && (seg[0] === 'song' || seg[0] === 's' || seg[0] === 'embed')) return {src: `https://suno.com/embed/${seg[1]}`, height: 160, label: 'Suno'};
  return {src: url.href, aspect: 16 / 9, label: h};
}

/* ---------- dive, follow, close ---------- */
function dive(n, edge = null) {
  if (!n) return;
  if (playing && playing !== n) stopVideo();
  walkEdge = edge; focus = n; hover = null; hideTip();
  if (path[path.length - 1] !== n) { path.push(n); if (path.length > 64) path.shift(); }
  flyToNode(n, edge ? 14 : 0); openPanel(n); renderPath(); setHL(); applyOffset(); startVideo(n);
  if (!EDIT) try { history.replaceState(null, '', '#' + n.id); } catch (e) {}
}
function closePanel() {
  stopVideo(); focus = null; walkEdge = null; follow = false; $('#panel').classList.remove('on'); $('#panel').innerHTML = ''; $('#ld').setAttribute('opacity', 0);
  applyOffset(); setHL(); if (!EDIT) try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
}
function reset() { closePanel(); homeView(); follow = false; fly(() => HOME.t, () => (layout === 'time' ? TIMEV : HOME.c), 1200); }
function openPanel(n) {
  const p = $('#panel'), doors = [...n.nb].sort((a, b) => (KIND_ORDER[a.e.kind] ?? 9) - (KIND_ORDER[b.e.kind] ?? 9) || a.n.title.localeCompare(b.n.title));
  const rel = x => ({contains: x.out ? 'Contains' : 'Part of', lineage: x.out ? 'Leads to' : 'Comes from', theme: 'Theme', collaborator: 'Made with', remix: x.out ? 'Remixed into' : 'Remix of'}[x.e.kind] || x.e.kind);
  const links = (n.links || []).filter(l => /^https:\/\//.test(l.url || ''));
  const vs = (n.versions || []).filter(v => v && v.src);
  const em = n.media?.type === 'embed' && embedInfo(n.media.url);
  p.style.setProperty('--c', n.impColor);
  p.innerHTML = `<div class="hd"><span class="imp mono">${esc(n.impName)}</span><button class="x" aria-label="Close">×</button></div>
    <h2 id="ph">${esc(n.title)}</h2>
    <div class="meta mono">${esc(MED[n.medium] || n.medium)} · ${esc(statTxt(n))} · ${esc(yearTxt(n))}</div>
    ${n.summary ? `<p class="sum">${esc(n.summary)}</p>` : ''}
    ${playable(n) ? `<div class="player"><button class="pp">Play</button><div class="bar" role="slider" aria-label="Seek" tabindex="0"><i></i></div><span class="tm mono">0:00</span><button class="mu">Mute</button></div><div class="ver mono">${esc(verLine(n))}</div>` : ''}
    ${em ? `<div class="embed" style="${em.height ? `height:${em.height}px` : `aspect-ratio:${em.aspect}`}"><iframe src="${esc(em.src)}" title="${esc(n.title)} · ${esc(em.label)}" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>` : ''}
    ${vs.length > 1 ? `<h3>Versions</h3><div class="vers">${vs.map((v, k) => `<button data-k="${k}" aria-pressed="${k === n.sel}"><b>${esc(v.label)}</b><span class="mono">${esc(v.date)}</span></button>`).join('')}</div>` : ''}
    ${links.length ? `<div class="links">${links.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label || new URL(l.url).hostname)} ↗</a>`).join('')}</div>` : ''}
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
  $('#path').classList.toggle('on', path.length > 0 && !EDIT);
  $('#crumbs').innerHTML = path.map((n, j) => (j ? '<em>›</em>' : '') + `<button data-j="${j}" class="${n === focus ? 'cur' : ''}">${esc(n.title)}</button>`).join('');
  const c = $('#crumbs'); c.scrollLeft = c.scrollWidth;
  c.querySelectorAll('button').forEach(b => b.onclick = () => dive(path[+b.dataset.j]));
}
$('#bClear').onclick = () => { path.length = 0; renderPath(); };
$('#idx').onclick = e => { const b = e.target.closest('button[data-id]'); if (!b) return; const n = byId[b.dataset.id];
  if (!hooks.indexPick?.(n)) dive(n); if (sheet) setDrawer(false); };

/* ---------- layout toggle ---------- */
function setLayout(l) {
  if (l === layout) return; layout = l;
  N.forEach(n => FROM[n.i].copy(P[n.i])); timeMixFrom = timeMix; morphStag = true; morphT0 = performance.now();
  $('#bMeaning').setAttribute('aria-pressed', l === 'meaning'); $('#bTime').setAttribute('aria-pressed', l === 'time');
  if (!focus) { homeView(); fly(() => HOME.t, () => (l === 'time' ? TIMEV : HOME.c), 1600); }
  hooks.layout?.(l);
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
function syncScaleUI() { const s = spacing(), z = nodeScale();
  $('#vSpace').value = Math.round(s * 100); $('#vSpaceOut').textContent = Math.round(s * 100) + '%';
  $('#vSize').value = Math.round(z * 100); $('#vSizeOut').textContent = Math.round(z * 100) + '%'; }
// spacing and size: in the studio they are saved with the map, for visitors they only change their own view
function setSpacing(s, save = EDIT) { const ratio = s / spacing(); if (save) { D.layout = {...(D.layout || {}), spacing: s}; viewLocal.spacing = null; } else viewLocal.spacing = s;
  relayout(); if (!follow && !flight && isFinite(ratio)) { controls.target.multiplyScalar(ratio); camera.position.multiplyScalar(ratio); } // the view scales with the map
  syncScaleUI(); if (save) hooks.changed?.('spacing'); }
function setNodeScale(z, save = EDIT) { if (save) { D.layout = {...(D.layout || {}), nodeScale: z}; viewLocal.nodeScale = null; } else viewLocal.nodeScale = z;
  resize_nodes(); syncScaleUI(); if (save) hooks.changed?.('nodeScale'); }
$('#bView').onclick = () => { const on = !$('#view').classList.contains('on'); $('#view').classList.toggle('on', on); $('#bView').setAttribute('aria-expanded', on); };
$('#vFall').oninput = e => setView({falloff: +e.target.value});
$('#vLinks').onclick = e => { const b = e.target.closest('button[data-v]'); if (b) setView({links: b.dataset.v}); };
$('#vIso').onclick = () => setView({isolate: !view.isolate});
$('#vSpace').addEventListener('pointerdown', () => hooks.checkpoint?.());
$('#vSize').addEventListener('pointerdown', () => hooks.checkpoint?.());
$('#vSpace').oninput = e => setSpacing(+e.target.value / 100);
$('#vSize').oninput = e => setNodeScale(+e.target.value / 100);
$('#vScaleReset').onclick = () => { hooks.checkpoint?.(); setSpacing(1); setNodeScale(1); };

/* ---------- pointer ---------- */
let down = null;
function pickGhost(x, y) { let best = null, bd = 1e9;
  GHOSTS.forEach(g => { if (g.vis < .5 || g.s.z > 1) return; const d = Math.hypot(g.s.x - x, g.s.y - y), lim = Math.max(12, g.s.r); if (d < lim && d / lim < bd) { bd = d / lim; best = g; } });
  return best; }
function pick(x, y, skip) { let best = null, bd = 1e9;
  N.forEach(n => { const s = scr[n.i]; if (!s || s.z > 1 || n.hidden || n === skip) return; const d = Math.hypot(s.x - x, s.y - y), lim = Math.max(14, s.r * Math.max(n.ax, n.ay) + 4); if (d < lim && d / lim + s.z * .01 < bd) { bd = d / lim + s.z * .01; best = n; } });
  return best; }
function showTip(n) {
  const t = $('#tip'); t.style.setProperty('--c', n.impColor);
  t.innerHTML = `<b>${esc(n.title)}</b><span class="mono">${esc(MED[n.medium] || n.medium)} · ${esc(yearTxt(n))}${n.possible ? ' · possible' : n.status && n.status !== 'finished' ? ' · ' + esc((STAT[n.status] || n.status).toLowerCase()) : ''}</span>`;
  t.style.opacity = 1; posTip(n);
}
function posTip(n) { const t = $('#tip'), s = scr[n.i]; let x = s.x + s.r + 12, y = s.y - 18; if (x + 260 > W) x = s.x - s.r - 12 - t.offsetWidth; t.style.transform = `translate(${x}px,${y}px)`; }
function hideTip() { $('#tip').style.opacity = 0; }
function interact() { idleT = performance.now(); controls.autoRotate = false; $('#hint').style.opacity = 0; }
// the studio gets first look at pointer events; when it takes one, orbiting never sees it
for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'dblclick']) canvas.addEventListener(t, e => {
  const h = hooks[t]; if (h && h(e)) { e.stopImmediatePropagation(); if (t === 'wheel') e.preventDefault(); }
}, {capture: true, passive: false});
canvas.addEventListener('pointerdown', e => { down = {x: e.clientX, y: e.clientY, t: performance.now(), shift: e.shiftKey, meta: e.metaKey || e.ctrlKey}; interact(); });
canvas.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || flight || hooks.locked?.()) return;
  const g = pickGhost(e.clientX, e.clientY);
  if (g) { if (hover) { hover = null; setHL(); } canvas.classList.add('pt'); const t = $('#tip'); t.style.setProperty('--c', g.n.impColor);
    t.innerHTML = `<b>${esc(g.v.label)}</b><span class="mono">${esc(g.v.date)}${g.v.note ? ' · ' + esc(g.v.note) : ''}</span>`; t.style.opacity = 1;
    t.style.transform = `translate(${g.s.x + g.s.r * g.ax + 10}px,${g.s.y - 18}px)`; return; }
  const n = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4 ? null : pick(e.clientX, e.clientY);
  if (n !== hover) { hover = n; setHL(); canvas.classList.toggle('pt', !!n); n ? showTip(n) : hideTip(); }
});
canvas.addEventListener('pointerleave', () => { if (hover) { hover = null; setHL(); hideTip(); } });
canvas.addEventListener('pointerup', e => {
  if (!down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t, d0 = down; down = null;
  if (moved > 6 || dt > 600 || flight) return;
  const g = pickGhost(e.clientX, e.clientY);
  if (g) return selectVersion(g.n, g.k);
  const n = pick(e.clientX, e.clientY);
  if (hooks.tap?.(n, d0)) return;
  if (n) dive(n); else if (focus) closePanel();
});
controls.addEventListener('start', () => { interact(); if (!flight) follow = false; });

/* ---------- keyboard: orbit, zoom, and free flight (WASD / QE, Shift for speed) ---------- */
function orbit(dt, dp) { tmp.copy(camera.position).sub(controls.target); const s = new THREE.Spherical().setFromVector3(tmp);
  s.theta += dt; s.phi = clamp(s.phi + dp, .15, Math.PI - .15); tmp.setFromSpherical(s); camera.position.copy(controls.target).add(tmp); interact(); }
function zoom(f) { tmp.copy(camera.position).sub(controls.target); tmp.setLength(clamp(tmp.length() * f, controls.minDistance, controls.maxDistance)); camera.position.copy(controls.target).add(tmp); interact(); }
const held = new Set(), FLYKEYS = {w: 1, a: 1, s: 1, d: 1, q: 1, e: 1};
const typing = e => e.target.matches('input,textarea,select,[contenteditable]');
addEventListener('keydown', e => {
  if (hooks.keydown?.(e)) return;
  if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) { if (e.key === 'Escape') setDrawer(false); return; }
  const k = e.key, lk = k.toLowerCase();
  if (FLYKEYS[lk]) { held.add(lk); if (e.shiftKey) held.add('fast'); interact(); if (flight) { flight = null; controls.enabled = true; } follow = false; e.preventDefault(); return; }
  if (k === 'Escape') { if ($('#drawer').classList.contains('on')) setDrawer(false); else if (focus) closePanel(); else reset(); }
  else if (lk === 't') setLayout(layout === 'time' ? 'meaning' : 'time');
  else if (lk === 'r') reset();
  else if (lk === 'i') setDrawer(!$('#drawer').classList.contains('on'));
  else if (lk === 'c') setView({links: {all: 'focus', focus: 'off', off: 'all'}[view.links]});
  else if (lk === 'o') setView({isolate: !view.isolate});
  else if (lk === 'f') { if (focus) dive(focus); else frameNodes(N); }
  else if (k === 'ArrowLeft') orbit(-.12, 0); else if (k === 'ArrowRight') orbit(.12, 0);
  else if (k === 'ArrowUp') orbit(0, -.1); else if (k === 'ArrowDown') orbit(0, .1);
  else if (k === '+' || k === '=') zoom(.85); else if (k === '-' || k === '_') zoom(1.18);
  else if (/^[np]$/.test(lk) && timeOrder.length) { const j = focus ? focus.ti : -1, s = lk === 'n' ? 1 : -1; dive(timeOrder[(j + s + timeOrder.length) % timeOrder.length]); }
  else return;
  if (k.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => { held.delete(e.key.toLowerCase()); if (e.key === 'Shift') held.delete('fast'); });
addEventListener('blur', () => held.clear());
const fwd = new THREE.Vector3(), rgt = new THREE.Vector3(), mv = new THREE.Vector3();
function flyKeys(dt) {
  if (!held.size || (held.size === 1 && held.has('fast'))) return;
  camera.getWorldDirection(fwd); rgt.crossVectors(fwd, camera.up).normalize();
  mv.set(0, 0, 0);
  if (held.has('w')) mv.add(fwd); if (held.has('s')) mv.sub(fwd);
  if (held.has('d')) mv.add(rgt); if (held.has('a')) mv.sub(rgt);
  if (held.has('e')) mv.y += 1; if (held.has('q')) mv.y -= 1;
  if (mv.lengthSq() < 1e-6) return;
  const dist = camera.position.distanceTo(controls.target), sp = Math.max(25, dist * .8) * (held.has('fast') ? 3 : 1);
  mv.normalize().multiplyScalar(sp * dt); camera.position.add(mv); controls.target.add(mv); idleT = performance.now();
}

/* ---------- frame ---------- */
let arrived = false, lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const t = now / 1000, tA = QUICK ? 10 : (now - T0) / 1000, dt = Math.min(.05, (now - lastT) / 1000); lastT = now;
  shared.uTime.value = t;

  if (!arrived) {
    partMat.uniforms.uP.value = clamp((tA - .5) / 2.3);
    partMat.uniforms.uA.value = 1 - clamp((tA - 2.7) / 1);
    shared.uFade.value = clamp((tA - 2.1) / 1);
    edgeMat.uniforms.uFade.value = clamp((tA - 2.9) / 1);
    if (tA > 1) $('#status').style.opacity = 0;
    if (tA > 3.9) { parts.visible = false; arrived = true; shared.uFade.value = 1;
      const h = decodeURIComponent(location.hash.slice(1)); if (!EDIT && h && byId[h] && !focus) dive(byId[h]); }
  } else edgeMat.uniforms.uFade.value = 1 - .7 * timeMix;

  const target = layout === 'time' ? LT : LM, goal = layout === 'time' ? 1 : 0;
  if (morphT0 >= 0) {
    const el = now - morphT0, dur = RM ? 1 : morphStag ? 1700 : 700; let done = true;
    N.forEach(n => { const del = RM || !morphStag ? 0 : (layout === 'time' ? n.ti : timeOrder.length - n.ti) * 14;
      const k = ease(clamp((el - del) / dur)); if (k < 1) done = false; P[n.i].lerpVectors(FROM[n.i], target[n.i], k); });
    timeMix = timeMixFrom + (goal - timeMixFrom) * ease(clamp(el / (dur + (morphStag ? timeOrder.length * 14 : 0))));
    if (done) { morphT0 = -1; timeMix = goal; timeMixFrom = goal; }
  }

  flyKeys(dt);
  if (flight) {
    const k = ease(clamp((now - flight.t0) / flight.dur));
    controls.target.lerpVectors(flight.tf, flight.getT(), k);
    camera.position.lerpVectors(flight.cf, flight.getC(), k);
    if (flight.arc) camera.position.y += Math.sin(Math.PI * k) * flight.arc;
    if (k >= 1) { flight = null; controls.enabled = !hooks.locked?.(); if (walkEdge) { walkEdge = null; setHL(); } }
  } else if (focus && follow) {
    tmp.subVectors(P[focus.i], controls.target); controls.target.add(tmp); camera.position.add(tmp);
  }
  if (!flight && !focus && !QUICK && now - idleT > 7000) controls.autoRotate = true;
  controls.update();

  N.forEach(n => { if (Math.abs(n.ax - n.tax) + Math.abs(n.ay - n.tay) > .002) { n.ax += (n.tax - n.ax) * .14; n.ay += (n.tay - n.ay) * .14; n.mat.uniforms.uAsp.value.set(n.ax, n.ay); } });
  GHOSTS.forEach(g => { const n = g.n, on = focus === n && n.trail; g.vis += ((on ? 1 : 0) - g.vis) * .09;
    const j = n.ghosts.length - g.k, e = ease(clamp(g.vis));
    if (n.trail) g.mesh.position.copy(P[n.i]).addScaledVector(n.trail, n.size * j * e); else g.mesh.position.copy(P[n.i]);
    g.fade.value = g.vis * shared.uFade.value; g.mat.uniforms.uHL.value = g.vis < .02 ? 0 : n.sel === g.k ? 2 : 1;
    if (g.vis > .5 && M.nodes[g.key]) { const t = want(thumb(g.key, 256)); if (t.state === 'ready' && g.mat.uniforms.uHi.value !== t.tex) g.mat.uniforms.uHi.value = t.tex; }
    g.mat.uniforms.uHiMix.value = g.mat.uniforms.uHi.value !== BLANK ? Math.min(1, g.mat.uniforms.uHiMix.value + .06) : 0; });
  N.forEach(n => { n.mesh.position.copy(P[n.i]);
    const u = n.mat.uniforms.uHiMix, has = n.mat.uniforms.uHi.value !== BLANK && (n.wantHi || n.video || n.coverTex);
    u.value = has ? Math.min(1, u.value + .06) : Math.max(0, u.value - .03); });
  const ep = eg.attributes.position, ed = eg.attributes.dist;
  E.forEach(e => { const a = P[e.a.i], b = P[e.b.i]; ep.setXYZ(e.i*2, a.x, a.y, a.z); ep.setXYZ(e.i*2+1, b.x, b.y, b.z); ed.setX(e.i*2, 0); ed.setX(e.i*2+1, a.distanceTo(b)); });
  ep.needsUpdate = true; ed.needsUpdate = true;
  const sp = spine.geometry.attributes.position; timeOrder.forEach((n, j) => sp.setXYZ(j, P[n.i].x, P[n.i].y, P[n.i].z)); sp.needsUpdate = true;
  spine.material.opacity = .6 * timeMix * shared.uFade.value;
  const tp = trail.geometry.attributes.position; path.forEach((n, j) => tp.setXYZ(j, P[n.i].x, P[n.i].y, P[n.i].z)); tp.needsUpdate = true;
  trail.geometry.setDrawRange(0, EDIT ? 0 : path.length); trail.material.opacity = path.length > 1 ? .55 : 0;

  /* screen-space pass: size on screen drives grain, streaming, labels and picking */
  const fade = shared.uFade.value, f = hover || focus, set = f && new Set([f.id, ...f.nb.map(x => x.n.id)]);
  N.forEach(n => {
    v3.copy(P[n.i]); const dist = v3.distanceTo(camera.position); v3.project(camera);
    const s = scr[n.i]; s.x = (v3.x + 1) / 2 * W; s.y = (1 - v3.y) / 2 * H; s.z = v3.z;
    s.r = .5 * n.size * scale / Math.max(dist, 1);
    n.mat.uniforms.uPx.value = s.r * 2;
    const near = dist < 90 + n.size * 3;
    s.show = fade > .5 && s.z < 1 && !n.hidden && n !== hover && n !== focus && (EDIT || (set ? set.has(n.id) : (n.depth <= (sheet ? 1 : 2) || near)));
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
  const pr = n => (sel.has(n.id) ? 2e4 : 0) + (n === focus || n === hover ? 1e4 : set && set.has(n.id) ? 1e3 : 0) + n.size - n.depth;
  [...N].sort((a, b) => pr(b) - pr(a)).forEach(n => {
    const s = scr[n.i], el = labels[n.i];
    if (s.show) { if (!n.lw) n.lw = el.offsetWidth || 80;
      const x = s.x + s.r * n.ax * 1.02 + 7, y = s.y - 9, r = [x - 2, y, x + n.lw + 2, y + 17];
      if (!sel.has(n.id) && placed.some(q => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) s.show = false;
      else { placed.push(r); el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; } }
    el.style.opacity = s.show ? (n.possible ? .5 : 1) : 0;
    el.classList.toggle('sel', sel.has(n.id));
  });
  if (hover) posTip(hover);
  if (focus && $('#panel').classList.contains('on')) {
    const s = scr[focus.i], p = $('#panel'), ld = $('#ld'), hw = s.r * focus.ax;
    if (!sheet) {
      const RW = W - (hooks.reserveRight?.() || 0), pw = p.offsetWidth, ph = p.offsetHeight, right = s.x < RW * .58;
      let x = right ? s.x + hw + 48 : s.x - hw - 48 - pw; x = clamp(x, 16, RW - pw - 16);
      const y = clamp(s.y - 60, 76, Math.max(76, H - ph - 70));
      p.style.left = x + 'px'; p.style.top = y + 'px';
      const ex = right ? x : x + pw, ey = clamp(s.y, y + 14, y + ph - 14), sx = s.x + (right ? hw + 4 : -hw - 4);
      ld.setAttribute('x1', sx); ld.setAttribute('y1', s.y); ld.setAttribute('x2', ex); ld.setAttribute('y2', ey);
      ld.setAttribute('stroke', focus.impColor); ld.setAttribute('opacity', s.z < 1 && Math.abs(ex - sx) > 8 ? .7 : 0);
    } else ld.setAttribute('opacity', 0);
  }
  hooks.frame?.(now);
}

/* ---------- start ---------- */
build(); makeParticles();
if (EDIT) { parts.visible = false; }
addEventListener('resize', resize); resize();
syncScaleUI();
requestAnimationFrame(frame);
document.fonts?.ready.then(() => N.forEach(n => n.lw = 0));
if (matchMedia('(hover: none)').matches) $('#hint').textContent = 'Drag to orbit · pinch to zoom · tap a work';

const app = {
  THREE, EDIT, MED, STAT, SHAPES, SHAPE_NAME, MED_SHAPE, KINDS, REST, esc, clamp, BASE_HASH, draftInfo, hooks, sel, view,
  get D() { return D; }, set D(v) { D = v; }, get FILES() { return FILES; }, set FILES(v) { FILES = v; blobUrls.forEach(u => URL.revokeObjectURL(u)); blobUrls.clear(); },
  get N() { return N; }, get E() { return E; }, get byId() { return byId; }, get P() { return P; }, get LM() { return LM; }, get scr() { return scr; },
  get layout() { return layout; }, get focus() { return focus; }, get hover() { return hover; }, get sheet() { return sheet; }, get W() { return W; }, get H() { return H; },
  camera, controls, scene, renderer, canvas, HOME, Lay, spacing, nodeScale, res, thumbFor, embedInfo, coverSrc,
  build, relayout, relax, serialPoints, serialKids, fitTex, ROUND, setHL, dive, closePanel, frameNodes, pick, setLayout, setView, setSpacing, setNodeScale, syncScaleUI, buildIndex, setDrawer, applyOffset, hideTip,
  stopVideo, get flight() { return flight; }, setFollow(v) { follow = v; }, interact,
};
window.__map = {get playing() { return playing; }, get N() { return N; }, get E() { return E; }, get P() { return P; }, setLayout, dive, reset, texCache, get focus() { return focus; }, app};
if (EDIT) (await import('./editor.js')).init(app);
