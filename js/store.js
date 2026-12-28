/* Storage: IndexedDB in this browser. Falls back to memory (with a visible warning) when it is blocked.
   Real records and demonstration records live in two separate databases, so they can never mix. */
(function () {
  'use strict';
  const C = window.Core;
  let db = null, mem = null, mode = 'real';
  const channel = 'BroadcastChannel' in window ? (() => { try { return new BroadcastChannel('countersign'); } catch (e) { return null; } })() : null;
  const Store = window.Store = { persistent: true, onExternal: null };
  if (channel) channel.onmessage = e => { if (e.data === mode && Store.onExternal) Store.onExternal(); };
  const tell = () => { if (channel) channel.postMessage(mode); };

  const openDb = name => new Promise((ok, no) => {
    let done = false; const t = setTimeout(() => { if (!done) no(new Error('Storage did not answer')); }, 6000);
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('activities', { keyPath: 'id' }); d.createObjectStore('files', { keyPath: 'id' }); d.createObjectStore('meta', { keyPath: 'k' }); };
    r.onsuccess = () => { done = true; clearTimeout(t); r.result.onversionchange = () => r.result.close(); ok(r.result); };
    r.onerror = () => { done = true; clearTimeout(t); no(r.error); };
  });
  Store.open = async m => {
    mode = m; if (db) { db.close(); db = null; }
    try { db = await openDb(m === 'demo' ? 'countersign-demo' : 'countersign'); mem = null; Store.persistent = true; }
    catch (e) { Store.persistent = false; mem = Store._mem = Store._mem || { real: {}, demo: {} }; mem = mem[m]; for (const s of ['activities', 'files', 'meta']) mem[s] = mem[s] || new Map(); }
  };
  /* Run fn(put, del, clear) inside one transaction: all of it is saved, or none of it. */
  const write = (stores, fn) => {
    if (!db) { fn((s, v) => mem[s].set(v.id || v.k, v), (s, k) => mem[s].delete(k), s => mem[s].clear()); return Promise.resolve(); }
    return new Promise((ok, no) => {
      const tx = db.transaction(stores, 'readwrite');
      tx.oncomplete = () => { tell(); ok(); };
      tx.onabort = tx.onerror = () => no(tx.error || new Error('Saving was interrupted'));
      try { fn((s, v) => tx.objectStore(s).put(v), (s, k) => tx.objectStore(s).delete(k), s => tx.objectStore(s).clear()); } catch (e) { try { tx.abort(); } catch (x) { /* already ended */ } no(e); }
    });
  };
  const read = (s, k) => {
    if (!db) return Promise.resolve(k === undefined ? [...mem[s].values()] : mem[s].get(k));
    return new Promise((ok, no) => { const o = db.transaction(s).objectStore(s), r = k === undefined ? o.getAll() : o.get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  };
  Store.all = () => read('activities');
  Store.get = id => read('activities', id);
  Store.file = id => read('files', id);
  Store.meta = async (k, d) => { const r = await read('meta', k); return r ? r.v : d; };
  Store.setMeta = (k, v) => write(['meta'], put => put('meta', { k, v }));
  Store.save = (a, add, remove) => write(['activities', 'files'], (put, del) => { (add || []).forEach(f => put('files', f)); (remove || []).forEach(id => del('files', id)); put('activities', a); });
  Store.saveMany = list => write(['activities'], put => list.forEach(a => put('activities', a)));
  Store.remove = a => write(['activities', 'files'], (put, del) => { del('activities', a.id); a.files.forEach(f => del('files', f.id)); });
  Store.clear = () => write(['activities', 'files', 'meta'], (put, del, clear) => { clear('activities'); clear('files'); clear('meta'); });
  Store.apply = (replace, acts, files, team, dropFiles) => write(['activities', 'files', 'meta'], (put, del, clear) => {
    if (replace) { clear('activities'); clear('files'); }
    (dropFiles || []).forEach(id => del('files', id)); files.forEach(f => put('files', f)); acts.forEach(a => put('activities', a)); if (team) put('meta', { k: 'team', v: team });
  });
  Store.usage = async () => { try { const e = await navigator.storage.estimate(); return e.usage; } catch (e) { return null; } };
  Store.askPersist = () => { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* optional */ } };

  /* ---------- evidence files ---------- */
  const MAX = 10 * 1024 * 1024;
  const sniff = b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47 ? 'image/png' : b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF ? 'image/jpeg' : b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 ? 'image/webp' : b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 ? 'application/pdf' : '';
  Store.sniff = sniff;
  /* Some Safari versions refuse createImageBitmap options, so a normal image element is the second way. */
  const openImage = async file => {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* try the other way */ }
    const u = URL.createObjectURL(file), i = new Image(); i.src = u; try { await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
  };
  /* The type comes from the file's content, not its name. Images are redrawn, which removes GPS and camera data. */
  Store.readFile = async file => {
    if (!file.size) throw new Error('\u201C' + file.name + '\u201D is empty');
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer()), mime = sniff(head), name = C.clean(file.name, 120).replace(/[\\/]/g, '_') || 'file';
    if (!mime) throw new Error('\u201C' + name + '\u201D is not a JPG, PNG, WebP or PDF file' + (/\.hei[cf]$/i.test(name) ? '. iPhone HEIC photos need to be saved as JPG first' : ''));
    if (mime === 'application/pdf') {
      if (file.size > MAX) throw new Error('\u201C' + name + '\u201D is larger than 10 MB');
      return { meta: { id: C.uid(), name, kind: 'doc', mime, size: file.size, w: 0, h: 0, caption: '', ok: false }, data: await file.arrayBuffer() };
    }
    if (file.size > 40 * 1024 * 1024) throw new Error('\u201C' + name + '\u201D is larger than 40 MB');
    let bmp; try { bmp = await openImage(file); } catch (e) { throw new Error('\u201C' + name + '\u201D could not be opened as an image'); }
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); if (bmp.close) bmp.close();
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.84)); if (!blob) throw new Error('\u201C' + name + '\u201D could not be processed');
    return { meta: { id: C.uid(), name, kind: 'photo', mime: 'image/jpeg', size: blob.size, w: c.width, h: c.height, caption: '', ok: false }, data: await blob.arrayBuffer() };
  };

  /* ---------- backup ---------- */
  const toB64 = buf => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); };
  const fromB64 = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a.buffer; };
  Store.backup = async () => {
    const acts = await Store.all(), team = await Store.meta('team', {}), parts = ['{"app":"countersign","format":1,"mode":' + JSON.stringify(mode) + ',"savedAt":' + JSON.stringify(new Date().toISOString()) + ',"team":' + JSON.stringify(team) + ',"activities":' + JSON.stringify(acts) + ',"files":['];
    let n = 0; for (const a of acts) for (const f of a.files) { const r = await Store.file(f.id); if (r) parts.push((n++ ? ',' : '') + JSON.stringify({ id: r.id, data: toB64(r.data) })); }
    parts.push(']}'); return new Blob(parts, { type: 'application/json' });
  };
  /* Every record is validated again: a backup file is treated as untrusted input. */
  Store.parseBackup = text => {
    let j; try { j = JSON.parse(text); } catch (e) { throw new Error('This file is not a Countersign backup'); }
    if (!j || j.app !== 'countersign' || !Array.isArray(j.activities)) throw new Error('This file is not a Countersign backup');
    if (j.format !== 1) throw new Error('This backup was made by a newer version of Countersign');
    if (j.activities.length > C.LIMITS.activities) throw new Error('This backup has too many activities');
    const blobs = new Map(); for (const f of Array.isArray(j.files) ? j.files : []) { if (!f || !/^[0-9a-f]{24}$/.test(f.id) || typeof f.data !== 'string') continue; try { blobs.set(f.id, fromB64(f.data)); } catch (e) { /* skipped and reported below */ } }
    const acts = [], files = [], ids = new Set(), fids = new Set(); let skipped = 0, lost = 0;
    for (const r of j.activities) {
      const { value, ok } = C.validate(r); if (!ok || !/^[0-9a-f]{24}$/.test(r.id) || ids.has(r.id)) { skipped++; continue; }
      ids.add(r.id); value.id = r.id; value.createdAt = +r.createdAt || Date.now(); value.updatedAt = Math.min(+r.updatedAt || 0, Date.now()); value.files = [];
      for (const f of Array.isArray(r.files) ? r.files : []) {
        const data = f && blobs.get(f.id), mime = data && sniff(new Uint8Array(data, 0, Math.min(16, data.byteLength)));
        if (!mime || fids.has(f.id) || data.byteLength > MAX) { lost++; continue; }
        fids.add(f.id); const photo = mime !== 'application/pdf';
        value.files.push({ id: f.id, name: C.clean(f.name, 120) || 'file', kind: photo ? 'photo' : 'doc', mime, size: data.byteLength, w: +f.w || 0, h: +f.h || 0, caption: photo ? C.clean(f.caption, C.LIMITS.caption) : '', ok: photo && f.ok === true });
        files.push({ id: f.id, data });
      }
      acts.push(value);
    }
    return { acts, files, skipped, lost, demo: j.mode === 'demo', savedAt: C.clean(j.savedAt, 40), team: Store.cleanTeam(j.team) };
  };
  Store.cleanTeam = t => { t = t || {}; return { name: C.clean(t.name, 80), number: /^\d{1,6}$/.test(C.clean(t.number)) ? C.clean(t.number) : '', season: C.clean(t.season, 40) }; };
})();
