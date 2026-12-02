// Studio draft storage: one working draft per browser, kept in IndexedDB (map JSON + uploaded files as Blobs).
// It never leaves the device on its own. Export bundle is how a draft gets published.
const DB = 'the-map-studio', STORE = 'draft', KEY = 'current';

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function loadDraft() {
  try {
    const db = await open();
    return await new Promise(res => { const q = db.transaction(STORE).objectStore(STORE).get(KEY); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
  } catch (e) { return null; }
}
export async function saveDraft(value) {
  const db = await open();
  return new Promise((res, rej) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(value, KEY); t.oncomplete = () => res(true); t.onerror = () => rej(t.error); });
}
export async function clearDraft() {
  try { const db = await open(); await new Promise(res => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(KEY); t.oncomplete = res; t.onerror = res; }); } catch (e) {}
}
