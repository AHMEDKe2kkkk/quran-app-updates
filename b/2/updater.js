/* Over-the-air page updates from GitHub Pages (same method as the Ramadan app).
   Separate file, so a bug in app.js can never stop it. Silent when offline.
   The Quran text in data/ is never part of an update: it only ever comes from inside the APK. */
(() => {
const UPD = 'https://ahmedke2kkkk.github.io/quran-app-updates/', BUILD = '1.0';
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const getR = async u => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw 0; return r; };
const sw = navigator.serviceWorker;
const tell = async m => { try { const reg = await sw.ready; reg.active && reg.active.postMessage(m); } catch (e) {} };
async function state() { try { const r = await (await caches.open('upd-meta')).match('/state'); return r ? await r.json() : {}; } catch (e) { return {}; } }
async function bundle(m) {
  const s = await state(), known = Math.max(+s.pending || 0, +s.trial || 0, +s.good || 0);
  if (!(m.version > known) || m.build !== BUILD) return;
  const name = 'upd-' + m.version;
  try {
    await caches.delete(name); const c = await caches.open(name);
    for (const f of m.files) {
      if (f.path.startsWith('data/') || f.path === 'sw.js') throw 0;
      const buf = await (await getR(UPD + 'b/' + m.version + '/' + f.path)).arrayBuffer();
      if (buf.byteLength !== f.size || hex(await crypto.subtle.digest('SHA-256', buf)) !== f.sha256) throw 0;
      await c.put('/' + f.path, new Response(buf, { headers: { 'content-type': f.type } }));
    }
    if (!(await c.match('/index.html'))) throw 0;
    await tell({ t: 'pending', v: String(m.version) });   // applied the next time the app opens
  } catch (e) { try { await caches.delete(name); } catch (_) {} }
}
async function run() {
  if (!navigator.onLine || !sw) return;
  try { await bundle(await (await getR(UPD + 'manifest.json?t=' + Date.now())).json()); } catch (e) {}
}
/* an updated page that lost the native bridge or failed to start is rolled back */
const healthy = () => !!window.__ok && (!/; wv\)/.test(navigator.userAgent) || !!window.Capacitor);
window.addEventListener('load', () => {
  if (sw) sw.register('sw.js').catch(() => {});
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
  setTimeout(() => tell({ t: healthy() ? 'ready' : 'bad' }), 6000);
  setTimeout(() => { if (!healthy() && sw && !sessionStorage.getItem('rb')) { sessionStorage.setItem('rb', '1'); location.reload(); } }, 6300);
  setTimeout(run, 2500);
});
})();
