// The Map studio (?edit): place works by hand, add/delete/connect, uploads and embeds, palette, room.
// Everything lands in a local draft (IndexedDB) with undo; Export makes the bundle that gets published.
import { saveDraft, clearDraft } from './store.js';
import { makeZip, readZip } from './zip.js';

export function init(app) {
  const { THREE, esc, hooks, sel, camera, controls, canvas, MED, KINDS, SHAPES, SHAPE_NAME, MED_SHAPE } = app;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const V = () => new THREE.Vector3();
  const D = () => app.D;
  const r2 = x => Math.round(x * 100) / 100;
  const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 40);
  const newKey = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const nodeD = id => D().nodes.find(x => x.id === id);
  const nodeOf = id => app.byId[id];
  const YEAR = new Date().getFullYear();
  let tool = 'move', carry = true, tab = 'map';

  document.body.classList.add('edit');
  $('.top').insertAdjacentHTML('beforeend', `<p class="stag mono">Studio · <span id="sState">Published map</span></p>`);
  $('.ctl').insertAdjacentHTML('beforeend', `<button class="btn hi" id="sExport" title="Download the bundle to publish">Export</button><a class="btn" id="sExit" href="${esc(location.pathname)}" title="Back to the published map; the draft stays">Exit studio</a>`);
  $('#hint').textContent = '';
  const kindOpts = cur => Object.entries(KINDS).map(([k, v]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${v}</option>`).join('');
  document.body.insertAdjacentHTML('beforeend', `
<div id="studio" role="toolbar" aria-label="Studio tools">
  <div class="seg" id="sTools"><button data-t="move" aria-pressed="true" title="Move works (V)">Move</button><button data-t="link" aria-pressed="false" title="Drag from one work to another to connect them (L)">Connect</button></div>
  <label class="sk"><span class="mono">as</span><select id="sKind" aria-label="Kind for new connections">${kindOpts('lineage')}</select></label>
  <span class="sep"></span>
  <button class="sbtn" id="sAdd" title="New work (N), or double-click empty space">New</button>
  <button class="sbtn" id="sDup" title="Duplicate (Ctrl D)">Copy</button>
  <button class="sbtn" id="sDel" title="Delete (Del)">Delete</button>
  <span class="sep"></span>
  <button class="sbtn ic" id="sUndo" title="Undo (Ctrl Z)" aria-label="Undo">↶</button>
  <button class="sbtn ic" id="sRedo" title="Redo (Ctrl Shift Z)" aria-label="Redo">↷</button>
  <span class="sep"></span>
  <select id="sPick" aria-label="Select a work"></select>
  <button class="sbtn" id="sCarry" aria-pressed="true" title="Moving a work carries the works it contains">Carry</button>
</div>
<aside id="insp" aria-label="Inspector"><div class="ih"><div class="seg" id="iTabs"><button data-tab="work" aria-pressed="false">Work</button><button data-tab="map" aria-pressed="true">Map</button></div><button class="ix" id="iHide" aria-label="Collapse inspector" title="Collapse">–</button></div><div id="ib"></div></aside>
<div id="toast" role="status" aria-live="polite"></div>
<div id="rbl" class="mono" aria-hidden="true"></div>
<button id="hdl" aria-label="Drag to another work to connect" title="Drag to another work to connect, or to empty space for a new linked work">+</button>
<input type="file" id="fCover" accept="image/*" hidden><input type="file" id="fMedia" hidden><input type="file" id="fImport" accept=".zip,.json,application/zip,application/json" hidden>`);
  $('#leader').insertAdjacentHTML('beforeend', '<line id="rb" x1="0" y1="0" x2="0" y2="0" stroke="#b8b8ff" stroke-width="1.5" stroke-dasharray="5 4" opacity="0"/>');

  /* ---------- history + draft ---------- */
  const past = [], future = []; let open = false;
  function snap() { return JSON.stringify(D()); }
  function begin() { if (open) return; open = true; const s = snap(); if (past[past.length - 1] !== s) { past.push(s); if (past.length > 150) past.shift(); future.length = 0; } syncUndo(); }
  function end() { open = false; }
  function restore(s) { app.D = JSON.parse(s); app.build(); app.syncScaleUI(); renderInspector(); save(); }
  function undo() { end(); if (!past.length) return toast('Nothing to undo'); future.push(snap()); restore(past.pop()); syncUndo(); }
  function redo() { end(); if (!future.length) return toast('Nothing to redo'); past.push(snap()); restore(future.pop()); syncUndo(); }
  function syncUndo() { $('#sUndo').disabled = !past.length; $('#sRedo').disabled = !future.length; }
  let saveT = 0, saving = false;
  function setState(t, warn) { $('#sState').textContent = t; $('#sState').classList.toggle('warn', !!warn); }
  function save(now = false) { clearTimeout(saveT); setState('Saving…'); saveT = setTimeout(flush, now ? 0 : 450); }
  async function flush() {
    if (saving) return save(); saving = true;
    try { await saveDraft({map: D(), files: app.FILES, base: app.BASE_HASH, saved: Date.now()});
      setState(`Draft saved ${new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}`); }
    catch (e) { setState('Draft not saved: export to keep this work', true); }
    saving = false;
  }
  if (app.draftInfo) setState(app.draftInfo.base !== app.BASE_HASH ? 'Draft (the published map has changed since)' : `Draft from ${new Date(app.draftInfo.saved).toLocaleString([], {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'})}`, app.draftInfo.base !== app.BASE_HASH);
  let rbQ = false;
  function commit(rebuild = true) { if (rebuild && !rbQ) { rbQ = true; requestAnimationFrame(() => { rbQ = false; app.build(); }); } save(); }
  addEventListener('pointerup', () => setTimeout(end, 0));

  let toastT = 0;
  function toast(msg, withUndo = false) {
    const t = $('#toast'); t.innerHTML = esc(msg) + (withUndo ? ' <button class="mono" id="tUndo">Undo</button>' : ''); t.classList.add('on');
    if (withUndo) $('#tUndo').onclick = () => { undo(); t.classList.remove('on'); };
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), withUndo ? 6000 : 2600);
  }

  /* ---------- placing by hand starts from where everything sits now ---------- */
  (function bake() { const sp = app.spacing(); let any = false;
    app.N.forEach(n => { if (!n.d.pos) { const p = app.LM[n.i]; n.d.pos = [r2(p.x / sp), r2(p.y / sp), r2(p.z / sp)]; any = true; } });
    if (any) app.relayout(); })();

  /* ---------- selection ---------- */
  function selected() { return [...sel].map(nodeOf).filter(Boolean); }
  function select(ids, add = false) { if (!add) sel.clear(); ids.forEach(id => sel.add(id)); selChanged(); }
  function selChanged() { tab = sel.size ? 'work' : 'map'; app.setHL(); renderInspector(); syncPick(); app.applyOffset(); app.hideTip(); }
  function syncPick() {
    const s = $('#sPick'), one = sel.size === 1 ? [...sel][0] : '';
    s.innerHTML = `<option value="">${sel.size > 1 ? sel.size + ' works selected' : 'Select a work…'}</option>` + Object.keys(D().imprints).map(k => {
      const list = app.N.filter(n => n.imprint === k).sort((a, b) => a.title.localeCompare(b.title)); if (!list.length) return '';
      return `<optgroup label="${esc(D().imprints[k].name)}">${list.map(n => `<option value="${esc(n.id)}"${n.id === one ? ' selected' : ''}>${esc(n.title)}</option>`).join('')}</optgroup>`; }).join('');
  }
  $('#sPick').onchange = e => { const id = e.target.value; if (!id) return select([]); select([id]); app.frameNodes([nodeOf(id)]); e.target.blur(); };

  /* ---------- tools ---------- */
  function setTool(t) { tool = t; $$('#sTools button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === t)); canvas.classList.toggle('linking', t === 'link'); }
  $('#sTools').onclick = e => { const b = e.target.closest('button[data-t]'); if (b) setTool(b.dataset.t); };
  $('#sCarry').onclick = () => { carry = !carry; $('#sCarry').setAttribute('aria-pressed', carry); };
  $('#sAdd').onclick = () => addNode();
  $('#sDup').onclick = () => duplicate();
  $('#sDel').onclick = () => del();
  $('#sUndo').onclick = undo; $('#sRedo').onclick = redo;
  $('#sExport').onclick = exportBundle;
  $('#iTabs').onclick = e => { const b = e.target.closest('button[data-tab]'); if (b) { tab = b.dataset.tab; renderInspector(); } };
  $('#iHide').onclick = () => { const c = $('#insp').classList.toggle('min'); $('#iHide').textContent = c ? '+' : '–'; $('#iHide').setAttribute('aria-label', c ? 'Expand inspector' : 'Collapse inspector'); };

  /* ---------- add / duplicate / delete / connect ---------- */
  function uniqueId(base) { base = slug(base) || 'work'; let id = base, k = 2; while (nodeD(id) || app.byId[id]) id = `${base}-${k++}`; return id; }
  function rightOf(p, dist) { const f = camera.getWorldDirection(V()), r = V().crossVectors(f, camera.up).normalize(); return p.clone().addScaledVector(r, dist); }
  function addNode(at = null, extra = {}) {
    begin();
    const one = selected()[0], sp = app.spacing();
    if (!at) at = one ? rightOf(app.P[one.i], one.size * 2.4) : controls.target.clone().add(V().set(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(12));
    const maxO = Math.max(0, ...D().nodes.filter(n => n.year === YEAR).map(n => n.order || 0));
    const d = {id: uniqueId('work-' + Date.now().toString(36).slice(-4)), title: 'Untitled work', imprint: extra.imprint || one?.imprint || app.byId[D().root]?.imprint || Object.keys(D().imprints)[0],
      medium: extra.medium || one?.medium || 'writing', status: 'in-progress', year: YEAR, order: maxO + 1, summary: '', tags: [], pos: [r2(at.x / sp), r2(at.y / sp), r2(at.z / sp)]};
    D().nodes.push(d);
    if (extra.from) D().edges.push({source: extra.from, target: d.id, kind: extra.kind || 'lineage'});
    app.build(); save(); end();
    select([d.id]);
    setTimeout(() => { const t = $('#ib .ttl'); if (t) { t.focus(); t.select(); } }, 30);
    toast(extra.from ? `New work linked from ${nodeOf(extra.from)?.title}` : 'New work added', true);
    return d;
  }
  function duplicate() {
    const list = selected(); if (!list.length) return toast('Select a work to duplicate');
    begin(); const sp = app.spacing(), ids = [];
    list.forEach(n => { const d = JSON.parse(JSON.stringify(n.d)); d.id = uniqueId(n.id + '-copy'); d.title = n.title + ' (copy)';
      const p = rightOf(app.P[n.i], n.size * 2); d.pos = [r2(p.x / sp), r2(p.y / sp), r2(p.z / sp)]; delete d.versions; D().nodes.push(d); ids.push(d.id); });
    app.build(); save(); end(); select(ids); toast(`Duplicated ${list.length > 1 ? list.length + ' works' : list[0].title}`, true);
  }
  function del(list = selected()) {
    if (!list.length) return toast('Select a work to delete');
    begin(); const ids = new Set(list.map(n => n.id));
    D().nodes = D().nodes.filter(n => !ids.has(n.id)); D().edges = D().edges.filter(e => !ids.has(e.source) && !ids.has(e.target));
    if (ids.has(D().root)) D().root = D().nodes[0]?.id;
    if (app.focus && ids.has(app.focus.id)) app.closePanel();
    sel.clear(); app.build(); save(); end(); selChanged();
    toast(`Deleted ${list.length > 1 ? list.length + ' works' : list[0].title}`, true);
  }
  function addEdge(a, b, kind = $('#sKind').value) {
    if (!a || !b || a === b) return;
    if (D().edges.some(e => e.kind === kind && ((e.source === a.id && e.target === b.id) || (e.source === b.id && e.target === a.id)))) return toast(`${a.title} and ${b.title} are already linked as ${KINDS[kind].toLowerCase()}`);
    begin(); D().edges.push({source: a.id, target: b.id, kind}); app.build(); save(); end(); renderInspector();
    toast(`${a.title} → ${b.title} · ${KINDS[kind]}`, true);
  }

  /* ---------- pointer: drag works, drag to connect ---------- */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(), hit = V();
  function cast(x, y, nrm, point) {
    const r = canvas.getBoundingClientRect(); ndc.set((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera); plane.setFromNormalAndCoplanarPoint(nrm, point);
    return ray.ray.intersectPlane(plane, hit) ? hit.clone() : null;
  }
  function descendants(n, out = new Set()) { n.nb.forEach(x => { if (x.out && x.e.kind === 'contains' && !out.has(x.n)) { out.add(x.n); descendants(x.n, out); } }); return out; }
  let drag = null, link = null;
  function startDrag(n, e) {
    const wasSel = sel.has(n.id);
    if (!wasSel) { if (e.shiftKey) sel.add(n.id); else { sel.clear(); sel.add(n.id); } selChanged(); }
    const base = sel.has(n.id) ? selected() : [n], group = new Set(base);
    if (carry) base.forEach(m => descendants(m, group));
    const nrm = camera.getWorldDirection(V()), g = [...group];
    drag = {n, g, start: g.map(m => app.P[m.i].clone()), nrm, depth: 0, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, wasSel, shift: e.shiftKey};
    drag.hit0 = cast(e.clientX, e.clientY, nrm, app.P[n.i]);
    app.setFollow(false); controls.enabled = false;
    addEventListener('pointermove', dragMove); addEventListener('pointerup', dragUp, {once: true}); addEventListener('pointercancel', dragUp, {once: true});
  }
  function dragApply() {
    const o = drag.start[drag.g.indexOf(drag.n)].clone().addScaledVector(drag.nrm, drag.depth);
    const h = cast(drag.x, drag.y, drag.nrm, o); if (!h || !drag.hit0) return;
    const delta = h.sub(drag.hit0);
    drag.g.forEach((m, j) => { app.P[m.i].copy(drag.start[j]).add(delta); app.LM[m.i].copy(app.P[m.i]); });
  }
  function dragMove(e) {
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.moved && Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 3) return;
    if (!drag.moved) { drag.moved = true; begin(); canvas.classList.add('dragging'); }
    dragApply();
  }
  function dragUp() {
    removeEventListener('pointermove', dragMove); controls.enabled = true; canvas.classList.remove('dragging');
    const dr = drag; drag = null; if (!dr) return;
    if (dr.moved) { const sp = app.spacing(); dr.g.forEach(m => { const p = app.P[m.i]; m.d.pos = [r2(p.x / sp), r2(p.y / sp), r2(p.z / sp)]; }); save(); renderPos(); end(); }
    else if (dr.shift && dr.wasSel) { sel.delete(dr.n.id); selChanged(); }
  }
  function startLink(n, x, y) {
    link = {from: n, x, y, x0: x, y0: y, target: null};
    app.setFollow(false); controls.enabled = false; $('#rb').setAttribute('opacity', 1);
    addEventListener('pointermove', linkMove); addEventListener('pointerup', linkUp, {once: true}); addEventListener('pointercancel', linkCancel, {once: true});
  }
  function linkMove(e) { link.x = e.clientX; link.y = e.clientY; link.target = app.pick(link.x, link.y, link.from); }
  function linkCancel() { removeEventListener('pointermove', linkMove); removeEventListener('pointerup', linkUp); link = null; controls.enabled = true; $('#rb').setAttribute('opacity', 0); $('#rbl').style.opacity = 0; }
  function linkUp(e) {
    const l = link; linkCancel(); if (!l) return;
    const t = app.pick(e.clientX, e.clientY, l.from), far = Math.hypot(e.clientX - l.x0, e.clientY - l.y0) > 30;
    if (t) addEdge(l.from, t);
    else if (far && app.layout === 'meaning') { const at = cast(e.clientX, e.clientY, camera.getWorldDirection(V()), app.P[l.from.i]); if (at) addNode(at, {from: l.from.id, kind: $('#sKind').value, imprint: l.from.imprint, medium: l.from.medium}); }
    else if (!sel.has(l.from.id)) select([l.from.id]);
  }
  hooks.pointerdown = e => {
    if (e.button !== 0 || app.flight) return false;
    const n = app.pick(e.clientX, e.clientY); if (!n) return false;
    if (tool === 'link' || e.altKey) { startLink(n, e.clientX, e.clientY); if (!sel.has(n.id)) select([n.id]); return true; }
    if (app.layout !== 'meaning') return false; // time is computed: taps still select
    startDrag(n, e); return true;
  };
  hooks.wheel = e => {
    if (!drag) return false;
    const dist = camera.position.distanceTo(app.P[drag.n.i]);
    drag.depth += -e.deltaY * Math.max(.02, dist * .0012); if (!drag.moved) { drag.moved = true; begin(); }
    dragApply(); return true;
  };
  hooks.tap = (n, d0) => { if (n) { if (d0.shift) { sel.has(n.id) ? sel.delete(n.id) : sel.add(n.id); selChanged(); } else select([n.id]); } else if (!d0.shift && sel.size) select([]); return true; };
  hooks.dblclick = e => {
    const n = app.pick(e.clientX, e.clientY);
    if (n) { app.dive(n); return true; }
    if (app.layout !== 'meaning') return false;
    const at = cast(e.clientX, e.clientY, camera.getWorldDirection(V()), controls.target); if (at) addNode(at); return true;
  };
  hooks.locked = () => !!(drag || link);
  hooks.indexPick = n => { select([n.id]); app.frameNodes([n]); return true; };
  hooks.layout = l => { if (l === 'time') toast('Time is set by year and order. Move works by hand in Meaning.'); };
  hooks.sheetOffset = () => app.sheet && sel.size > 0 && !$('#insp').classList.contains('min');
  hooks.checkpoint = () => begin();
  hooks.reserveRight = () => innerWidth > 1000 && !$('#insp').classList.contains('min') ? 372 : 0;
  hooks.changed = () => { save(); if (tab === 'map') syncMapSliders(); };
  hooks.built = () => { syncPick(); if (tab === 'work' && !sel.size) { tab = 'map'; renderInspector(); } };
  $('#hdl').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); const n = selected()[0]; if (n) startLink(n, e.clientX, e.clientY); });

  hooks.frame = () => {
    const h = $('#hdl'), one = sel.size === 1 && selected()[0];
    if (one && !drag && !link && app.layout === 'meaning') { const s = app.scr[one.i];
      if (s && s.z < 1) { h.style.opacity = 1; h.style.pointerEvents = 'auto'; h.style.transform = `translate(${(s.x + s.r * one.ax * .78 + 2).toFixed(1)}px,${(s.y + s.r * one.ay * .78 + 2).toFixed(1)}px)`; }
      else { h.style.opacity = 0; h.style.pointerEvents = 'none'; } }
    else { h.style.opacity = 0; h.style.pointerEvents = 'none'; }
    if (link) { const a = app.scr[link.from.i], t = link.target && app.scr[link.target.i], rb = $('#rb'), lb = $('#rbl');
      rb.setAttribute('x1', a.x); rb.setAttribute('y1', a.y); rb.setAttribute('x2', t ? t.x : link.x); rb.setAttribute('y2', t ? t.y : link.y);
      rb.setAttribute('stroke', link.from.impColor);
      lb.textContent = link.target ? `${KINDS[$('#sKind').value]} → ${link.target.title}` : Math.hypot(link.x - link.x0, link.y - link.y0) > 30 ? 'Release for a new linked work' : 'Drag to a work';
      lb.style.opacity = 1; lb.style.transform = `translate(${link.x + 14}px,${link.y + 10}px)`; }
  };

  /* ---------- keyboard ---------- */
  hooks.keydown = e => {
    const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey, typing = e.target.matches('input,textarea,select,[contenteditable]');
    const textual = e.target.matches('textarea,input:not([type]),input[type=text],input[type=url],input[type=number],input[type=search]');
    if (mod && (k === 'z' || k === 'y')) { if (textual) return false; e.preventDefault(); (k === 'y' || e.shiftKey) ? redo() : undo(); return true; }
    if (mod && k === 's') { e.preventDefault(); save(true); return true; }
    if (typing) { if (e.key === 'Escape') { e.target.blur(); return true; } return false; }
    if (mod && k === 'd') { e.preventDefault(); duplicate(); return true; }
    if (mod && k === 'a') { e.preventDefault(); select(app.N.map(n => n.id)); return true; }
    if (mod || e.altKey) return false;
    if (k === 'v') setTool('move'); else if (k === 'l') setTool('link'); else if (k === 'n') addNode();
    else if (k === 'p') { const n = selected()[0]; if (n) app.dive(n); }
    else if (k === 'f' && sel.size) app.frameNodes(selected());
    else if (e.key === 'Delete' || e.key === 'Backspace') { if (!sel.size) return false; e.preventDefault(); del(); }
    else if (e.key === 'Escape') { if (link) linkCancel(); else if (app.focus) app.closePanel(); else if (sel.size) select([]); else return false; }
    else return false;
    return true;
  };

  /* ---------- uploads ---------- */
  function addFile(file) {
    const key = newKey(); app.FILES[key] = {blob: file, name: file.name || 'file', type: file.type || ''};
    if (file.size > 95e6) toast(`${file.name} is ${(file.size / 1e6).toFixed(0)}MB. Trim it under 100MB before publishing.`);
    return 'upload:' + key;
  }
  const fileOf = src => src?.startsWith('upload:') ? app.FILES[src.slice(7)] : null;
  function grabFrame(blob) {
    return new Promise(done => { const v = document.createElement('video'), u = URL.createObjectURL(blob); let fin = false;
      const out = b => { if (fin) return; fin = true; URL.revokeObjectURL(u); done(b); };
      Object.assign(v, {muted: true, preload: 'auto', playsInline: true, src: u});
      v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 3) / 3); };
      v.onseeked = () => { const s = Math.min(1, 1280 / v.videoWidth), c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); c.toBlob(b => out(b), 'image/jpeg', .86); };
      v.onerror = () => out(null); setTimeout(() => out(null), 9000); });
  }
  let uploadFor = null;
  $('#fCover').onchange = e => { const f = e.target.files[0], id = uploadFor; e.target.value = ''; if (!f || !nodeD(id)) return;
    begin(); nodeD(id).cover = addFile(f); end(); commit(); renderInspector(); };
  $('#fMedia').onchange = async e => { const f = e.target.files[0], id = uploadFor; e.target.value = ''; const d = nodeD(id); if (!f || !d) return;
    const type = f.type.startsWith('video') ? 'video' : f.type.startsWith('audio') ? 'audio' : f.type.startsWith('image') ? 'image' : d.media?.type || 'video';
    begin(); d.media = {...(d.media || {}), type, src: addFile(f)}; delete d.media.url; end(); commit(); renderInspector();
    if (type === 'video' && !d.cover) { toast('Taking a cover from the video…'); const b = await grabFrame(f);
      if (b && nodeD(id) && !nodeD(id).cover) { nodeD(id).cover = addFile(new File([b], f.name.replace(/\.\w+$/, '') + '-cover.jpg', {type: 'image/jpeg'})); commit(); renderInspector(); toast('Cover taken from the video'); } } };

  /* ---------- inspector ---------- */
  const opt = (v, label, cur) => `<option value="${esc(v)}"${String(cur ?? '') === String(v) ? ' selected' : ''}>${esc(label)}</option>`;
  const impOpts = (cur, mixed) => (mixed ? opt('', 'Mixed', '') : '') + Object.entries(D().imprints).map(([k, v]) => opt(k, v.name, cur)).join('') + opt('__new', '+ New imprint…', '');
  const medOpts = (cur, mixed) => (mixed ? opt('', 'Mixed', '') : '') + Object.entries(MED).map(([k, v]) => opt(k, v, cur)).join('');
  const shapeOpts = (cur, med, mixed) => (mixed ? opt('~', 'Mixed', '~') : '') + opt('', `By type (${SHAPE_NAME[SHAPES[MED_SHAPE[med] ?? 4]] || 'Panel'})`, cur) + SHAPES.map(s => opt(s, SHAPE_NAME[s], cur)).join('');
  const statOf = d => d.possible ? 'possible' : d.status || 'finished';
  const statOpts = (cur, mixed) => (mixed ? opt('', 'Mixed', '') : '') + [['finished', 'Finished'], ['in-progress', 'In progress'], ['perpetual', 'Perpetual'], ['possible', 'Possible']].map(([k, v]) => opt(k, v, cur)).join('');
  const hex = c => { const x = new THREE.Color(c); return '#' + x.getHexString(); };
  const same = (arr, f) => { const v = arr.map(f); return v.every(x => x === v[0]) ? v[0] : null; };
  const srcMode = {};
  function renderInspector() {
    $$('#iTabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === tab));
    $('#iTabs button[data-tab=work]').disabled = !sel.size;
    const b = $('#ib');
    if (tab === 'map' || !sel.size) { b.innerHTML = mapHTML(); syncMapSliders(); return; }
    const list = selected(); if (!list.length) { tab = 'map'; return renderInspector(); }
    b.innerHTML = list.length === 1 ? workHTML(list[0]) : multiHTML(list);
  }
  function workHTML(n) {
    const d = n.d, kids = app.serialKids(n), m = d.media || {}, mt = ['video', 'audio', 'image', 'embed'].includes(m.type) ? m.type : '';
    const mode = srcMode[d.id] || (m.src && !m.src.startsWith('upload:') ? 'url' : 'upload'), mf = fileOf(m.src), cf = fileOf(d.cover);
    const cov = app.res(app.coverSrc(d)) || app.thumbFor(n), em = mt === 'embed' && app.embedInfo(m.url);
    const doors = n.nb.slice().sort((a, b) => a.n.title.localeCompare(b.n.title));
    const others = app.N.filter(x => x !== n).sort((a, b) => a.title.localeCompare(b.title));
    return `
    <div class="ihd"><i class="dot" style="--c:${esc(n.impColor)}"></i><input class="ttl" data-f="title" value="${esc(d.title)}" aria-label="Title" spellcheck="false"></div>
    <div class="row2"><label>Imprint<select data-f="imprint">${impOpts(d.imprint)}</select></label><label>Type<select data-f="medium">${medOpts(d.medium)}</select></label></div>
    <div class="newimp" hidden><input id="niName" placeholder="Imprint name" aria-label="New imprint name"><input type="color" id="niCol" value="#9fd4c7" aria-label="New imprint colour"><button class="mini" data-act="impAdd">Add</button></div>
    <div class="row2"><label>Shape<select data-f="shape">${shapeOpts(d.shape || '', d.medium)}</select></label><label>Status<select data-f="status">${statOpts(statOf(d))}</select></label></div>
    <div class="row3"><label>Colour<span class="colr"><input type="color" data-f="color" value="${esc(hex(d.color || n.impColor))}"><button class="mini" data-act="colorAuto"${d.color ? '' : ' disabled'} title="Use the imprint colour">Auto</button></span></label>
      <label>Year<input type="number" data-f="year" value="${esc(d.year ?? '')}"></label><label>Order<input type="number" data-f="order" value="${esc(d.order ?? '')}"></label></div>
    <label>Summary<textarea data-f="summary" rows="3">${esc(d.summary || '')}</textarea></label>
    <label>Tags<input data-f="tags" value="${esc((d.tags || []).join(', '))}" placeholder="comma separated"></label>
    <label class="rng"><span>Size <output>${d.weight || 0}</output></span><input type="range" data-f="weight" min="-4" max="16" step="1" value="${d.weight || 0}"></label>

    <h4>Cover</h4>
    <div class="cover"><div class="cv" style="${cov ? `background-image:url('${esc(cov)}')` : ''}">${cov ? '' : '<span class="mono">No cover</span>'}</div>
      <div class="cvb"><button class="mini" data-act="coverUp">Upload image</button>
      <input type="url" data-f="cover" value="${esc(d.cover && !cf ? d.cover : '')}" placeholder="${cf ? esc(cf.name) : 'or an image URL'}" aria-label="Cover image URL">
      <button class="mini" data-act="coverClear"${d.cover ? '' : ' disabled'}>Clear</button></div></div>

    <h4>Media</h4>
    <div class="seg mk">${[['', 'None'], ['video', 'Video'], ['audio', 'Audio'], ['image', 'Image'], ['embed', 'Embed']].map(([k, v]) => `<button data-act="mtype" data-v="${k}" aria-pressed="${mt === k}">${v}</button>`).join('')}</div>
    ${mt && mt !== 'embed' ? `<div class="seg mk sm"><button data-act="msrc" data-v="upload" aria-pressed="${mode === 'upload'}">Upload</button><button data-act="msrc" data-v="url" aria-pressed="${mode === 'url'}">Link to a file</button></div>
      ${mode === 'upload' ? `<div class="file"><span class="mono">${mf ? esc(mf.name) + ' · ' + (mf.blob.size / 1e6).toFixed(1) + 'MB' : m.src && !m.src.startsWith('upload:') ? 'Using ' + esc(m.src) : 'No file yet'}</span><button class="mini" data-act="mUp">${mf ? 'Replace' : 'Choose file'}</button></div>`
        : `<input type="url" data-f="media.src" value="${esc(m.src && !m.src.startsWith('upload:') ? m.src : '')}" placeholder="https://… or media/…" aria-label="Media file address">`}
      ${mt !== 'image' ? `<label>Version label<input data-f="media.version" value="${esc(m.version || '')}" placeholder="optional"></label>` : ''}` : ''}
    ${mt === 'embed' ? `<textarea data-f="media.url" rows="2" placeholder="YouTube, Vimeo, Spotify, SoundCloud or Suno link, or an iframe embed code">${esc(m.url || '')}</textarea>
      <p class="note mono" id="emNote">${m.url ? em ? 'Embeds as ' + esc(em.label) : 'Needs an https address' : 'Plays in the panel when someone dives in'}</p>` : ''}
    ${(d.versions || []).length ? `<p class="note mono">${d.versions.length} versions on file: edit them in map.json</p>` : ''}

    <h4>Links</h4>
    ${(d.links || []).map((l, i) => `<div class="lrow"><input data-li="${i}" data-lk="label" value="${esc(l.label || '')}" placeholder="Label"><input type="url" data-li="${i}" data-lk="url" value="${esc(l.url || '')}" placeholder="https://"><button class="mini x" data-act="linkDel" data-i="${i}" aria-label="Remove link">×</button></div>`).join('')}
    <button class="mini" data-act="linkAdd">Add link</button>

    <h4>Connections <span class="mono cnt">${doors.length}</span></h4>
    ${doors.map(x => `<div class="crow"><button class="cn" data-act="selNode" data-id="${esc(x.n.id)}" title="${x.out ? 'This work → ' : '→ this work from '}${esc(x.n.title)}"><i style="--c:${esc(x.n.impColor)}"></i><span>${x.out ? '' : '← '}${esc(x.n.title)}${x.out ? ' →' : ''}</span></button>
      <select data-ek="kind" data-e="${x.e.k}" aria-label="Kind">${kindOpts(x.e.kind)}</select><button class="mini" data-act="eFlip" data-e="${x.e.k}" title="Swap direction" aria-label="Swap direction">⇄</button><button class="mini x" data-act="eDel" data-e="${x.e.k}" aria-label="Remove connection">×</button>
      <input data-ek="note" data-e="${x.e.k}" value="${esc(x.e.note || '')}" placeholder="Note"><input type="number" data-ek="length" data-e="${x.e.k}" value="${esc(x.e.d.length ?? '')}" placeholder="Length: auto" title="Length Relax aims for"></div>`).join('')}
    <div class="cadd"><select id="cTo" aria-label="Connect to">${opt('', 'Connect to…', '')}${others.map(x => opt(x.id, x.title, '')).join('')}</select><select id="cKind" aria-label="Kind">${kindOpts($('#sKind').value)}</select><button class="mini" data-act="eAdd">Connect</button></div>

    <h4>Place</h4>
    <div class="row3 pos">${['X', 'Y', 'Z'].map((a, i) => `<label>${a}<input type="number" step="1" data-p="${i}" value="${r2((d.pos || [0, 0, 0])[i])}"></label>`).join('')}</div>
    <label class="chk"><input type="checkbox" data-f="locked"${d.locked ? ' checked' : ''}> Locked: Relax leaves it where it is</label>
    ${kids.length ? `<details class="ser"${d.serial ? ' open' : ''}><summary>Spiral its ${kids.length} contents in order</summary>
      <label class="chk"><input type="checkbox" data-f="serialOn"${d.serial ? ' checked' : ''}> Use the spiral when the map is computed</label>
      <div class="row3">${[['first', 'First step', 18], ['step', 'Step', 5], ['turn', 'Turn°', 137.508]].map(([k, l, dv]) => `<label>${l}<input type="number" step="any" data-s="${k}" value="${esc(d.serial?.[k] ?? dv)}"></label>`).join('')}</div>
      <button class="mini" data-act="respiral">Spiral them now</button></details>` : ''}
    <details class="adv"><summary>Advanced</summary>
      <label>ID<input data-act="rename" value="${esc(d.id)}" spellcheck="false"></label><p class="note mono">The ID names its image files. Renaming drops a published image until media is rebuilt.</p>
      <label class="chk"><input type="checkbox" data-act="root"${D().root === d.id ? ' checked' : ''}> Centre of the map</label></details>
    <div class="acts"><button class="mini" data-act="preview" title="P">Preview</button><button class="mini" data-act="frame" title="F">Frame</button><button class="mini" data-act="dup">Duplicate</button><button class="mini danger" data-act="del">Delete</button></div>`;
  }
  function multiHTML(list) {
    const ds = list.map(n => n.d), imp = same(ds, d => d.imprint), med = same(ds, d => d.medium), shp = same(ds, d => d.shape || ''), st = same(ds, statOf);
    return `<div class="ihd"><b>${list.length} works selected</b></div>
    <div class="row2"><label>Imprint<select data-b="imprint">${impOpts(imp ?? '', imp == null)}</select></label><label>Type<select data-b="medium">${medOpts(med ?? '', med == null)}</select></label></div>
    <div class="newimp" hidden><input id="niName" placeholder="Imprint name"><input type="color" id="niCol" value="#9fd4c7"><button class="mini" data-act="impAdd">Add</button></div>
    <div class="row2"><label>Shape<select data-b="shape">${shapeOpts(shp ?? '~', med || 'visual', shp == null)}</select></label><label>Status<select data-b="status">${statOpts(st ?? '', st == null)}</select></label></div>
    <label>Colour<span class="colr"><input type="color" data-b="color" value="${esc(hex(list[0].impColor))}"><button class="mini" data-act="bColorAuto">Auto</button></span></label>
    <h4>Room</h4>
    <div class="acts"><button class="mini" data-act="pull">Pull together</button><button class="mini" data-act="spread">Spread apart</button><button class="mini" data-act="relaxSel">Relax these</button></div>
    <div class="acts"><button class="mini" data-act="lockAll">Lock all</button><button class="mini" data-act="unlockAll">Unlock all</button></div>
    <h4>Connect</h4>
    <div class="acts"><button class="mini" data-act="chain">Chain in order selected</button><button class="mini" data-act="hub">Link all to the first</button></div>
    <div class="acts"><button class="mini" data-act="frame">Frame</button><button class="mini" data-act="dup">Duplicate</button><button class="mini danger" data-act="del">Delete ${list.length}</button></div>`;
  }
  function mapHTML() {
    const L = app.Lay(), counts = {}; app.N.forEach(n => counts[n.imprint] = (counts[n.imprint] || 0) + 1);
    return `
    <h4 class="first">Room</h4>
    <label class="rng"><span>Spacing <output id="mSpO"></output></span><input type="range" id="mSp" min="40" max="300" step="5"></label>
    <label class="rng"><span>Work size <output id="mSzO"></output></span><input type="range" id="mSz" min="40" max="250" step="5"></label>
    <label class="rng"><span>Link length <output id="mLkO">${Math.round(L.linkScale * 100)}%</output></span><input type="range" id="mLk" min="40" max="250" step="5" value="${Math.round(L.linkScale * 100)}"></label>
    <div class="acts"><button class="mini" data-act="relax">Relax the map</button><button class="mini" data-act="frameAll">Frame all</button></div>
    <p class="note mono">Relax spreads works that overlap and settles links toward their length. Locked works stay put.</p>

    <h4>Imprints</h4>
    ${Object.entries(D().imprints).map(([k, v]) => `<div class="irow"><input type="color" data-imp="${esc(k)}" data-ik="color" value="${esc(hex(v.color))}" aria-label="${esc(v.name)} colour"><input data-imp="${esc(k)}" data-ik="name" value="${esc(v.name)}" aria-label="Imprint name"><input type="color" data-imp="${esc(k)}" data-ik="rim" value="${esc(hex(v.rim || v.color))}" aria-label="${esc(v.name)} rim colour" title="Rim colour"><span class="mono cnt">${counts[k] || 0}</span><button class="mini x" data-act="impDel" data-imp="${esc(k)}"${counts[k] || k === 'unfiled' ? ' disabled' : ''} aria-label="Remove imprint">×</button></div>`).join('')}
    <div class="irow add"><input type="color" id="niCol" value="#9fd4c7" aria-label="New imprint colour"><input id="niName" placeholder="New imprint"><button class="mini" data-act="impAdd">Add</button></div>

    <h4>Start view</h4>
    <div class="acts"><button class="mini" data-act="home">Use this view</button><button class="mini" data-act="homeClear"${L.home ? '' : ' disabled'}>Back to default</button></div>
    <p class="note mono">${L.home ? 'Visitors arrive at a view you set.' : 'Visitors arrive at the default view.'}</p>
    <label>Centre of the map<select data-act="rootSel">${app.N.slice().sort((a, b) => a.title.localeCompare(b.title)).map(n => opt(n.id, n.title, D().root)).join('')}</select></label>

    <h4>Draft</h4>
    <p class="note mono">${app.N.length} works · ${app.E.length} links · ${Object.keys(app.FILES).length} uploads. The draft lives in this browser until you export it.</p>
    <div class="acts"><button class="mini hi" data-act="export">Export bundle</button><button class="mini" data-act="import">Import</button><button class="mini" data-act="copy">Copy map JSON</button></div>
    <div class="acts"><button class="mini danger" data-act="discard">Discard draft</button></div>

    <h4>Hands</h4>
    <p class="keys mono">Drag a work to move it · <kbd>Shift</kbd>-click to add to a selection · scroll while dragging to push it nearer or further · drag the <b>+</b> handle, <kbd>Alt</kbd>-drag, or use Connect to link works · drop on empty space for a new linked work · double-click empty space for a new work<br>
    <kbd>V</kbd> move <kbd>L</kbd> connect <kbd>N</kbd> new <kbd>Del</kbd> delete <kbd>P</kbd> preview <kbd>F</kbd> frame <kbd>Ctrl Z</kbd> undo<br>
    <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly · <kbd>Q</kbd><kbd>E</kbd> down, up · <kbd>Shift</kbd> faster · right-drag to pan</p>`;
  }
  function syncMapSliders() {
    if (!$('#mSp')) return; const s = app.spacing(), z = app.nodeScale();
    $('#mSp').value = Math.round(s * 100); $('#mSpO').textContent = Math.round(s * 100) + '%';
    $('#mSz').value = Math.round(z * 100); $('#mSzO').textContent = Math.round(z * 100) + '%';
  }
  function renderPos() { const n = selected()[0]; if (sel.size !== 1 || !n) return; $$('#ib [data-p]').forEach(el => { if (document.activeElement !== el) el.value = r2(n.d.pos[+el.dataset.p]); }); }

  // field edits
  const one = () => sel.size === 1 ? nodeD([...sel][0]) : null;
  function setF(d, f, el) {
    const v = el.type === 'checkbox' ? el.checked : el.value;
    const put = (k, x) => { if (x === '' || x == null || (Array.isArray(x) && !x.length)) delete d[k]; else d[k] = x; };
    if (f === 'title') { d.title = v || 'Untitled work'; }
    else if (f === 'imprint') { if (v === '__new') { el.closest('#ib').querySelector('.newimp').hidden = false; el.value = d.imprint; return false; } d.imprint = v; }
    else if (f === 'medium') d.medium = v;
    else if (f === 'shape') put('shape', v);
    else if (f === 'status') { if (v === 'possible') d.possible = true; else { delete d.possible; d.status = v; } }
    else if (f === 'color') d.color = v;
    else if (f === 'year' || f === 'order') put(f, v === '' ? '' : Number(v));
    else if (f === 'summary') d.summary = v;
    else if (f === 'tags') put('tags', v.split(',').map(t => t.trim()).filter(Boolean));
    else if (f === 'weight') { put('weight', +v || ''); const o = el.closest('label')?.querySelector('output'); if (o) o.textContent = +v; }
    else if (f === 'cover') put('cover', v.trim());
    else if (f === 'locked') put('locked', v || '');
    else if (f === 'serialOn') { if (v) d.serial = {first: 18, step: 5, turn: 137.508}; else delete d.serial; }
    else if (f.startsWith('media.')) { d.media = {...(d.media || {})}; const k = f.slice(6); if (v.trim()) d.media[k] = v.trim(); else delete d.media[k];
      if (k === 'url') { const em = app.embedInfo(v), nt = $('#emNote'); if (nt) nt.textContent = v.trim() ? em ? 'Embeds as ' + em.label : 'Needs an https address' : 'Plays in the panel when someone dives in'; } }
    return true;
  }
  const ib = $('#ib');
  ib.addEventListener('input', e => {
    const el = e.target, d = one();
    if (el.id === 'mSp') { begin(); app.setSpacing(+el.value / 100); return; }
    if (el.id === 'mSz') { begin(); app.setNodeScale(+el.value / 100); return; }
    if (el.id === 'mLk') { begin(); D().layout = {...(D().layout || {}), linkScale: +el.value / 100}; $('#mLkO').textContent = el.value + '%'; save(); return; }
    if (el.dataset.imp) { begin(); const im = D().imprints[el.dataset.imp]; im[el.dataset.ik] = el.value; commit(); return; }
    if (el.dataset.b) return; // bulk fields apply on change
    if (!d) return;
    if (el.dataset.f) { if (el.tagName === 'SELECT' || el.type === 'checkbox') return; begin(); if (setF(d, el.dataset.f, el)) commit(el.dataset.f !== 'summary');
      if (el.dataset.f === 'color') { const b = ib.querySelector('[data-act=colorAuto]'); if (b) b.disabled = false; ib.querySelector('.ihd .dot').style.setProperty('--c', el.value); } return; }
    if (el.dataset.li) { begin(); d.links ||= []; d.links[+el.dataset.li][el.dataset.lk] = el.value.trim(); save(); return; }
    if (el.dataset.ek) { const ed = D().edges[+el.dataset.e]; if (!ed || el.tagName === 'SELECT') return; begin(); const v = el.value.trim();
      if (el.dataset.ek === 'length') { if (v === '') delete ed.length; else ed.length = Math.max(1, +v); } else { if (v) ed.note = v; else delete ed.note; } commit(); return; }
    if (el.dataset.p) { begin(); const i = +el.dataset.p; if (el.value === '' || isNaN(+el.value)) return; d.pos[i] = +el.value; app.relayout(); save(); return; }
    if (el.dataset.s) { begin(); d.serial = {...(d.serial || {first: 18, step: 5, turn: 137.508}), [el.dataset.s]: +el.value}; save(); return; }
  });
  ib.addEventListener('change', e => {
    const el = e.target, d = one();
    if (el.dataset.b) return bulk(el);
    if (el.dataset.act === 'rootSel') { begin(); D().root = el.value; commit(); end(); return; }
    if (el.dataset.act === 'rename') return rename(d, el);
    if (el.dataset.act === 'root') { begin(); if (el.checked) D().root = d.id; commit(); end(); return; }
    if (el.dataset.ek === 'kind') { begin(); D().edges[+el.dataset.e].kind = el.value; commit(); end(); return; }
    if (!d || !el.dataset.f) return;
    if (el.tagName === 'SELECT' || el.type === 'checkbox') { begin(); if (setF(d, el.dataset.f, el)) { commit(); if (['imprint', 'medium', 'serialOn'].includes(el.dataset.f)) requestAnimationFrame(() => requestAnimationFrame(renderInspector)); } end(); }
  });
  ib.addEventListener('focusout', () => end());
  function bulk(el) {
    const f = el.dataset.b, v = el.value, list = selected().map(n => n.d);
    if (f === 'imprint' && v === '__new') { ib.querySelector('.newimp').hidden = false; el.value = ''; return; }
    if (v === '' && f !== 'shape') return; if (v === '~') return;
    begin();
    list.forEach(d => { if (f === 'imprint') d.imprint = v; else if (f === 'medium') d.medium = v; else if (f === 'shape') { if (v) d.shape = v; else delete d.shape; }
      else if (f === 'status') { if (v === 'possible') d.possible = true; else { delete d.possible; d.status = v; } } else if (f === 'color') d.color = v; });
    commit(); end();
  }
  function rename(d, el) {
    const id = slug(el.value); if (!d || !id || id === d.id) { el.value = d?.id || ''; return; }
    if (nodeD(id)) { toast(`${id} is taken`); el.value = d.id; return; }
    begin(); const old = d.id; d.id = id;
    D().edges.forEach(e => { if (e.source === old) e.source = id; if (e.target === old) e.target = id; });
    if (D().root === old) D().root = id; sel.delete(old); sel.add(id); app.build(); save(); end(); renderInspector(); toast(`Renamed to ${id}`);
  }
  function addImprint() {
    const name = $('#niName')?.value.trim(); if (!name) { $('#niName')?.focus(); return toast('Name the imprint first'); }
    const base = slug(name) || 'imprint'; let k = base, j = 2; while (D().imprints[k]) k = `${base}-${j++}`;
    const col = $('#niCol').value, c = new THREE.Color(col), h = c.getHSL({}), rim = '#' + new THREE.Color().setHSL(h.h, h.s, Math.min(.9, h.l + .2)).getHexString();
    begin(); D().imprints[k] = {name, color: col, rim};
    if (tab === 'work') selected().forEach(n => n.d.imprint = k);
    app.build(); save(); end(); renderInspector(); toast(`Imprint ${name} added`);
  }
  function scaleSel(k) {
    const list = selected(); if (list.length < 2) return; begin();
    const c = list.reduce((a, n) => a.add(app.P[n.i]), V()).multiplyScalar(1 / list.length), sp = app.spacing();
    list.forEach(n => { const p = app.P[n.i].clone().sub(c).multiplyScalar(k).add(c); n.d.pos = [r2(p.x / sp), r2(p.y / sp), r2(p.z / sp)]; });
    app.relayout(true); save(); end();
  }
  function doRelax(only) {
    begin(); const p = app.relax(320, only);
    app.N.forEach(n => { if (!only || only.has(n.id)) n.d.pos = [r2(p[n.i].x), r2(p[n.i].y), r2(p[n.i].z)]; });
    app.relayout(true); save(); end(); toast(only ? 'Relaxed the selection' : 'Relaxed', true);
  }
  ib.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'INPUT' || b.tagName === 'SELECT') return;
    const a = b.dataset.act, d = one(), n = d && nodeOf(d.id);
    const act = {
      impAdd: addImprint,
      colorAuto: () => { begin(); delete d.color; commit(); end(); requestAnimationFrame(() => requestAnimationFrame(renderInspector)); },
      bColorAuto: () => { begin(); selected().forEach(x => delete x.d.color); commit(); end(); },
      coverUp: () => { uploadFor = d.id; $('#fCover').click(); },
      coverClear: () => { begin(); delete d.cover; commit(); end(); renderInspector(); },
      mtype: () => { begin(); const v = b.dataset.v, m = d.media || {};
        if (!v) delete d.media; else if (v === 'embed') d.media = {type: 'embed', ...(m.url ? {url: m.url} : {})};
        else { d.media = {type: v}; if (m.src && m.type !== 'embed') d.media.src = m.src; if (m.version) d.media.version = m.version; }
        commit(); end(); renderInspector(); },
      msrc: () => { srcMode[d.id] = b.dataset.v; renderInspector(); },
      mUp: () => { uploadFor = d.id; $('#fMedia').accept = {video: 'video/*', audio: 'audio/*', image: 'image/*'}[d.media?.type] || ''; $('#fMedia').click(); },
      linkAdd: () => { begin(); (d.links ||= []).push({label: '', url: ''}); save(); end(); renderInspector(); setTimeout(() => $$('#ib .lrow input')[($$('#ib .lrow input').length - 2)]?.focus(), 20); },
      linkDel: () => { begin(); d.links.splice(+b.dataset.i, 1); if (!d.links.length) delete d.links; save(); end(); renderInspector(); },
      selNode: () => { select([b.dataset.id]); app.frameNodes([nodeOf(b.dataset.id)]); },
      eFlip: () => { begin(); const ed = D().edges[+b.dataset.e]; [ed.source, ed.target] = [ed.target, ed.source]; commit(); end(); requestAnimationFrame(() => requestAnimationFrame(renderInspector)); },
      eDel: () => { begin(); D().edges.splice(+b.dataset.e, 1); commit(); end(); requestAnimationFrame(() => requestAnimationFrame(renderInspector)); toast('Connection removed', true); },
      eAdd: () => { const t = nodeOf($('#cTo').value); if (!t) return toast('Pick a work to connect to'); addEdge(n, t, $('#cKind').value); },
      respiral: () => { begin(); const kids = app.serialKids(n), sp = app.spacing(); d.serial ||= {first: 18, step: 5, turn: 137.508};
        app.serialPoints(app.P[n.i].clone().multiplyScalar(1 / sp), d, kids).forEach((q, j) => kids[j].d.pos = [r2(q.x), r2(q.y), r2(q.z)]);
        app.relayout(true); save(); end(); toast('Spiralled', true); },
      preview: () => app.dive(n), frame: () => app.frameNodes(selected()), dup: duplicate, del: () => del(),
      pull: () => scaleSel(.82), spread: () => scaleSel(1.22), relaxSel: () => doRelax(new Set(sel)),
      lockAll: () => { begin(); selected().forEach(x => x.d.locked = true); save(); end(); toast('Locked'); },
      unlockAll: () => { begin(); selected().forEach(x => delete x.d.locked); save(); end(); toast('Unlocked'); },
      chain: () => { const l = [...sel].map(nodeOf); begin(); const k = $('#sKind').value; for (let j = 1; j < l.length; j++) if (!D().edges.some(e => e.source === l[j - 1].id && e.target === l[j].id)) D().edges.push({source: l[j - 1].id, target: l[j].id, kind: k}); commit(); end(); toast(`Chained ${l.length} works`, true); },
      hub: () => { const l = [...sel].map(nodeOf); begin(); const k = $('#sKind').value; l.slice(1).forEach(x => { if (!D().edges.some(e => e.source === l[0].id && e.target === x.id)) D().edges.push({source: l[0].id, target: x.id, kind: k}); }); commit(); end(); toast(`Linked ${l.length - 1} works to ${l[0].title}`, true); },
      relax: () => doRelax(null), frameAll: () => app.frameNodes(app.N),
      impDel: () => { begin(); delete D().imprints[b.dataset.imp]; commit(); end(); requestAnimationFrame(() => requestAnimationFrame(renderInspector)); },
      home: () => { begin(); const s = app.spacing(); D().layout = {...(D().layout || {}), home: {c: camera.position.toArray().map(x => r2(x / s)), t: controls.target.toArray().map(x => r2(x / s)), aspect: r2(camera.aspect)}}; save(); end(); renderInspector(); toast('Visitors will arrive at this view'); },
      homeClear: () => { begin(); const L = {...(D().layout || {})}; delete L.home; D().layout = L; save(); end(); renderInspector(); },
      export: exportBundle, import: () => $('#fImport').click(),
      copy: async () => { try { await navigator.clipboard.writeText(JSON.stringify(D(), null, 1)); toast('Map JSON copied'); } catch (err) { toast('Copy was blocked by the browser'); } },
      discard: () => { if (b.dataset.armed) { clearDraft().then(() => location.reload()); return; } b.dataset.armed = 1; b.textContent = 'Click again to discard'; setTimeout(() => { delete b.dataset.armed; b.textContent = 'Discard draft'; }, 3500); },
    }[a];
    if (act) act();
  });

  /* ---------- export / import ---------- */
  const safe = s => String(s).replace(/[^\w.-]+/g, '-').slice(-60);
  async function exportBundle() {
    const json = JSON.stringify(D(), null, 1), F = app.FILES;
    const keys = [...new Set([...json.matchAll(/upload:([a-z0-9]+)/g)].map(m => m[1]))].filter(k => F[k]);
    const path = k => `media/uploads/${k}-${safe(F[k].name)}`;
    const out = json.replace(/upload:([a-z0-9]+)/g, (m, k) => F[k] ? path(k) : m);
    toast('Packing the bundle…');
    const readme = `The Map, studio bundle, ${new Date().toISOString()}\n\ndata/map.json       the whole map\nmedia/uploads/      files uploaded in the studio (${keys.length})\n\nTo publish: hand this zip over, or from the repo run\n  python3 tools/import_bundle.py <this zip>\n  python3 tools/build_media.py\n`;
    try {
      const zip = await makeZip([{name: 'data/map.json', data: out}, ...keys.map(k => ({name: path(k), data: F[k].blob})), {name: 'BUNDLE.txt', data: readme}]);
      const a = document.createElement('a'), u = URL.createObjectURL(zip), t = new Date();
      a.href = u; a.download = `the-map-bundle-${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}${String(t.getDate()).padStart(2, '0')}-${String(t.getHours()).padStart(2, '0')}${String(t.getMinutes()).padStart(2, '0')}.zip`;
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
      toast(`Exported ${app.N.length} works and ${keys.length} uploads (${(zip.size / 1e6).toFixed(1)}MB)`);
    } catch (err) { toast('Export failed: ' + err.message); }
  }
  $('#fImport').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      let map, files = {};
      if (/\.zip$/i.test(f.name) || /zip/.test(f.type)) {
        const ents = await readZip(f), mj = ents.find(x => /(^|\/)map\.json$/.test(x.name)); if (!mj) throw new Error('no map.json in the zip');
        let text = await mj.data.text();
        ents.filter(x => /(^|\/)media\/uploads\/[^/]+$/.test(x.name)).forEach(x => { const rel = x.name.slice(x.name.indexOf('media/uploads/')), fname = rel.split('/').pop().replace(/^[a-z0-9]+-/, ''), key = newKey();
          const type = /\.(mp4|m4v|webm|mov)$/i.test(fname) ? 'video/' + fname.split('.').pop().toLowerCase().replace('mov', 'quicktime').replace('m4v', 'mp4') : /\.(mp3|m4a|wav|ogg|flac)$/i.test(fname) ? 'audio/' + fname.split('.').pop().toLowerCase().replace('mp3', 'mpeg') : /\.(png|jpe?g|webp|gif|avif)$/i.test(fname) ? 'image/' + fname.split('.').pop().toLowerCase().replace('jpg', 'jpeg') : '';
          files[key] = {blob: new Blob([x.data], {type}), name: fname, type}; text = text.split(rel).join('upload:' + key); });
        map = JSON.parse(text);
      } else map = JSON.parse(await f.text());
      if (!Array.isArray(map.nodes) || !map.imprints) throw new Error('that file is not a map');
      map.edges ||= [];
      begin(); app.D = map; app.FILES = {...app.FILES, ...files}; sel.clear(); app.build(); end();
      app.N.forEach(n => { if (!n.d.pos) { const p = app.LM[n.i], s = app.spacing(); n.d.pos = [r2(p.x / s), r2(p.y / s), r2(p.z / s)]; } });
      app.syncScaleUI(); save(); selChanged(); toast(`Imported ${map.nodes.length} works`, true);
    } catch (err) { toast('Import failed: ' + err.message); }
  };

  syncUndo(); syncPick(); renderInspector(); setTool('move');
  window.__studio = {select, addNode, addEdge, del, undo, redo, exportBundle, get past() { return past.length; }, setTool, doRelax, flush};
}
