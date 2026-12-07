/* القرآن الكريم — Bird Eyes. Reading and search are fully local.
   The Quran text is read straight from the untouched Tanzil files in data/ and is never edited here. */
'use strict';
(() => {
const $ = id => document.getElementById(id);
const view = $('view');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const store = {
  get: (k, d) => { try { const v = JSON.parse(localStorage.getItem('q.' + k)); return v ?? d; } catch (_) { return d; } },
  set: (k, v) => { try { localStorage.setItem('q.' + k, JSON.stringify(v)); } catch (_) {} }
};
const Cap = window.Capacitor;
const native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
const FS = native ? Cap.Plugins.Filesystem : null;
const FT = native ? Cap.Plugins.FileTransfer : null;

let surahs = [], juzs = [], text = [], plain = [], license = '', audioCfg = { voices: [], radio: null };

/* ---------- data ---------- */
async function getText(u) { const r = await fetch(u); if (!r.ok) throw new Error(u); return r.text(); }
function parseTanzil(raw) {
  const out = [];
  for (const line of raw.split('\n')) {
    const m = /^(\d+)\|(\d+)\|([^\r]*)/.exec(line);
    if (m) (out[+m[1] - 1] || (out[+m[1] - 1] = [])).push(m[3]);
  }
  return out;
}
/* Display only: keeps a pause / sajdah sign next to its word (no character is added, removed or changed). */
const qhtml = t => esc(t).replace(/[^ ]+(?: [ۖ-ۜ۩]+(?= |$))+/g, m => `<span class="nw">${m}</span>`);
/* In Tanzil files ayah 1 starts with the Basmala (except surahs 1 and 9). It is shown on its own line. */
function splitBasmala(s, a, t) {
  if (a !== 1 || s === 1 || s === 9) return ['', t];
  const w = t.split(' ');
  return [w.slice(0, 4).join(' '), w.slice(4).join(' ')];
}
const norm = s => s
  .replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ]/g, '')
  .replace(/[آأإٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
  .replace(/\s+/g, ' ').trim();

async function loadData() {
  const [meta, uth, clean] = await Promise.all(['data/quran-data.xml', 'data/quran-uthmani.txt', 'data/quran-simple-clean.txt'].map(getText));
  const xml = new DOMParser().parseFromString(meta, 'text/xml');
  surahs = [...xml.querySelectorAll('suras > sura')].map(e => ({
    n: +e.getAttribute('index'), name: e.getAttribute('name'), count: +e.getAttribute('ayas'),
    type: e.getAttribute('type') === 'Meccan' ? 'مكية' : 'مدنية'
  }));
  juzs = [...xml.querySelectorAll('juzs > juz')].map(e => ({ n: +e.getAttribute('index'), s: +e.getAttribute('sura'), a: +e.getAttribute('aya') }));
  text = parseTanzil(uth);
  license = uth.split('\n').filter(l => l.startsWith('#')).map(l => l.replace(/^# ?/, '').trimEnd()).join('\n');
  const total = text.reduce((x, s) => x + s.length, 0);
  if (surahs.length !== 114 || text.length !== 114 || total !== 6236) throw new Error('text check failed');
  plain = parseTanzil(clean).map((list, i) => list.map((t, j) => norm(splitBasmala(i + 1, j + 1, t)[1])));
}

/* ---------- settings ---------- */
let fontSize = store.get('fs', 28);
function applyFont() { document.documentElement.style.setProperty('--fs', fontSize + 'px'); }
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  $('themeIcon').textContent = t === 'dark' ? '☀︎' : '☾';
}
let theme = store.get('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
$('theme').onclick = () => { theme = theme === 'dark' ? 'light' : 'dark'; store.set('theme', theme); applyTheme(theme); };
function changeFont(d) {
  const keep = topAyah();
  fontSize = Math.min(52, Math.max(20, fontSize + d)); store.set('fs', fontSize); applyFont();
  if (keep) scrollToAyah(keep, false);
}
$('bigger').onclick = () => changeFont(3);
$('smaller').onclick = () => changeFont(-3);
$('about').onclick = () => { location.hash = '#/about'; };
$('back').onclick = () => { if (history.length > 1) history.back(); else location.replace('#/surahs'); };

/* tab links replace the history entry, so Android "back" does not walk through every tab */
$('tabs').onclick = e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); location.replace(a.getAttribute('href')); } };

/* ---------- bookmarks & last position ---------- */
let marks = store.get('marks', []);
const isMarked = (s, a) => marks.some(m => m.s === s && m.a === a);
const ref = (s, a) => `سورة ${surahs[s - 1].name} — آية ${num(a)}`;
let reading = 0;   // surah on screen, 0 = not reading
let selected = 0;

function topAyah() {
  if (!reading) return 0;
  const els = view.querySelectorAll('.ayah');
  const line = $('top').offsetHeight + 24;
  let lo = 0, hi = els.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1, rects = els[mid].getClientRects();
    if (rects.length && rects[rects.length - 1].bottom > line) hi = mid; else lo = mid + 1;
  }
  return els.length ? +els[lo].dataset.a : 0;
}
function savePosition() { const a = topAyah(); if (a) store.set('last', { s: reading, a }); }
let scrollTimer = 0, restoring = false;
addEventListener('scroll', () => {
  if (!reading || restoring) return;
  clearTimeout(scrollTimer); scrollTimer = setTimeout(savePosition, 250);
}, { passive: true });
addEventListener('pagehide', () => { if (!restoring) savePosition(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && !restoring) savePosition(); });

function scrollToAyah(a, flash) {
  const el = view.querySelector(`.ayah[data-a="${a}"]`);
  if (!el) return;
  if (a === 1) window.scrollTo(0, 0);
  else window.scrollTo(0, el.getClientRects()[0].top + window.scrollY - $('top').offsetHeight - 12);
  if (flash) { el.classList.add('target'); setTimeout(() => el.classList.remove('target'), 2500); }
}

function closeAyahBar() {
  $('ayahBar').hidden = true;
  const el = view.querySelector('.ayah.sel'); if (el) el.classList.remove('sel');
  selected = 0; pad();
}
$('ayahClose').onclick = closeAyahBar;
$('mark').onclick = () => {
  if (!selected) return;
  const s = reading, a = selected;
  if (isMarked(s, a)) marks = marks.filter(m => !(m.s === s && m.a === a));
  else marks.unshift({ s, a, d: Date.now() });
  store.set('marks', marks);
  view.querySelector(`.ayah[data-a="${a}"]`).classList.toggle('marked', isMarked(s, a));
  closeAyahBar();
};

/* ---------- screens ---------- */
const surahItem = (s, extra) => `<li><a class="item" href="#/s/${s.n}${extra ? '/' + extra.a : ''}"><span class="n">${num(extra ? extra.n : s.n)}</span><span class="t"><b>${extra ? 'الجزء ' + num(extra.n) : 'سورة ' + esc(s.name)}</b><small>${extra ? 'يبدأ من ' + esc(ref(s.n, extra.a)) : s.type + ' • آياتها ' + num(s.count)}</small></span></a></li>`;
const footer = '<footer id="foot"><span>صدقة جارية</span><span dir="ltr">Bird Eyes Digital AI Agency</span></footer>';

const screens = {
  surahs() {
    const last = store.get('last', null);
    view.innerHTML = (last ? `<a class="item resume" href="#/s/${last.s}/${last.a}"><span class="t"><b>أكمل القراءة</b><small>${esc(ref(last.s, last.a))}</small></span><span aria-hidden="true">←</span></a>` : '') +
      `<ul class="list">${surahs.map(s => surahItem(s)).join('')}</ul>${footer}`;
  },
  juz() {
    view.innerHTML = `<ul class="list">${juzs.map(j => surahItem(surahs[j.s - 1], j)).join('')}</ul>`;
  },
  marks() {
    view.innerHTML = marks.length
      ? `<ul class="list">${marks.map((m, i) => `<li style="display:flex;gap:6px"><a class="item" href="#/s/${m.s}/${m.a}"><span class="t"><b>${esc(ref(m.s, m.a))}</b></span></a><button class="btn danger" data-del="${i}">حذف</button></li>`).join('')}</ul>`
      : '<p class="note">لا توجد علامات بعد. افتح أي سورة والمس الآية ثم اختر «ضع علامة».</p>';
    view.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { marks.splice(+b.dataset.del, 1); store.set('marks', marks); screens.marks(); });
  },
  search() {
    view.innerHTML = `<input id="q" class="searchbox" type="search" placeholder="اكتب كلمة أو جزءًا من كلمة" aria-label="بحث في القرآن" enterkeyhint="search" value="${esc(sessionStorage.getItem('q') || '')}"><p class="note" id="count" role="status"></p><ul class="list" id="hits"></ul><button class="btn" id="more" hidden style="width:100%;margin-top:10px">عرض المزيد</button>`;
    let found = [], shown = 0, timer = 0;
    const page = () => {
      $('hits').insertAdjacentHTML('beforeend', found.slice(shown, shown + 50).map(([s, a]) =>
        `<li><a class="item hit" href="#/s/${s}/${a}"><small>${esc(ref(s, a))}</small><span class="q">${qhtml(splitBasmala(s, a, text[s - 1][a - 1])[1])}</span></a></li>`).join(''));
      shown = Math.min(found.length, shown + 50);
      $('more').hidden = shown >= found.length;
    };
    const run = () => {
      const raw = $('q').value; sessionStorage.setItem('q', raw);
      const q = norm(raw);
      found = []; shown = 0; $('hits').innerHTML = ''; $('more').hidden = true;
      if (q.length < 2) { $('count').textContent = 'اكتب حرفين على الأقل.'; return; }
      plain.forEach((list, i) => list.forEach((t, j) => { if (t.includes(q)) found.push([i + 1, j + 1]); }));
      $('count').textContent = found.length ? `عدد الآيات: ${num(found.length)}` : 'لا توجد نتائج.';
      page();
    };
    $('q').oninput = () => { clearTimeout(timer); timer = setTimeout(run, 250); };
    $('more').onclick = page;
    run();
  },
  surah(n, a) {
    const s = surahs[n - 1];
    let bas = '';
    const body = text[n - 1].map((t, i) => {
      const [b, rest] = splitBasmala(n, i + 1, t);
      if (b) bas = b;
      return `<span class="ayah${isMarked(n, i + 1) ? ' marked' : ''}" data-a="${i + 1}">${qhtml(rest)} <span class="end">۝${num(i + 1)}</span></span> `;
    }).join('');
    view.innerHTML = `<div class="surahHead"><b>سورة ${esc(s.name)}</b><small>${s.type} • آياتها ${num(s.count)}</small></div>
      <article class="page">${bas ? `<span class="bas">${esc(bas)}</span>` : ''}<p class="mushaf">${body}</p></article>
      <div class="pager">${n > 1 ? `<a class="btn" href="#/s/${n - 1}" data-replace>السورة السابقة</a>` : ''}${n < 114 ? `<a class="btn" href="#/s/${n + 1}" data-replace>السورة التالية</a>` : ''}</div>`;
    view.querySelectorAll('[data-replace]').forEach(l => l.onclick = e => { e.preventDefault(); location.replace(l.getAttribute('href')); });
    view.querySelector('.mushaf').onclick = e => {
      const el = e.target.closest('.ayah'); if (!el) return;
      const again = +el.dataset.a === selected;
      closeAyahBar();
      if (again) return;
      selected = +el.dataset.a; el.classList.add('sel');
      $('ayahName').textContent = ref(n, selected);
      $('mark').textContent = isMarked(n, selected) ? 'إزالة العلامة' : 'ضع علامة';
      $('ayahBar').hidden = false; pad();
    };
    restoring = true;
    const target = Math.min(s.count, Math.max(1, a || 1));
    store.set('last', { s: n, a: target });
    document.fonts.load('28px AmiriQuran').catch(() => {}).then(() => setTimeout(() => {
      if (reading !== n) return;
      scrollToAyah(target, !!a && a > 1);
      setTimeout(() => { restoring = false; }, 300);
    }, 30));
  },
  radio() {
    const r = audioCfg.radio;
    view.innerHTML = r ? `<div class="card center"><h2>${esc(r.name)}</h2><button class="radioBtn" id="radioBtn" aria-label="تشغيل الراديو">▶︎</button><p id="radioMsg" class="note" role="status">البث المباشر يحتاج إلى إنترنت ولا يمكن تحميله.</p></div>` : '<p class="note">الراديو غير متاح.</p>';
    if (r) { $('radioBtn').onclick = toggleRadio; radioUI(); }
  },
  about() {
    const names = [...new Set(audioCfg.voices.map(v => v.name))];
    view.innerHTML = `<div class="card center"><h2>صدقة جارية — Bird Eyes Digital AI Agency</h2><p>تطبيق مجاني، بدون إعلانات وبدون تتبّع وبدون تسجيل دخول.</p></div>
      <div class="card"><h2>نص القرآن الكريم</h2><p>من مشروع تنزيل (Tanzil Project) — الرسم العثماني، رواية حفص عن عاصم. النص منقول كما هو دون أي تغيير.</p><a href="https://tanzil.net" target="_blank" rel="noopener">tanzil.net</a>
        <details><summary>ترخيص النص (CC BY 3.0)</summary><pre>${esc(license)}</pre></details></div>
      <div class="card"><h2>الخط</h2><p dir="auto">Amiri Quran — © 2010-2022 The Amiri Project Authors — SIL Open Font License 1.1</p><a href="https://github.com/aliftype/amiri" target="_blank" rel="noopener">github.com/aliftype/amiri</a><br><a href="fonts/OFL.txt" id="ofl">نص رخصة الخط</a><pre id="oflText" hidden></pre></div>
      <div class="card"><h2>التلاوات</h2><p>التلاوات من مكتبة mp3quran.net</p><a href="https://mp3quran.net" target="_blank" rel="noopener">mp3quran.net</a><p>القرّاء: ${names.map(esc).join('، ')}</p>${audioCfg.radio ? `<p>الراديو: ${esc(audioCfg.radio.name)}</p>` : ''}</div>
      <div class="card"><h2>التحميلات</h2><p id="dlSize">${native ? 'جارٍ الحساب…' : 'التحميل متاح داخل التطبيق فقط.'}</p><button class="btn danger" id="delAll" ${native ? '' : 'hidden'}>حذف التحميلات</button></div>${footer}`;
    $('ofl').onclick = async e => { e.preventDefault(); const p = $('oflText'); if (!p.textContent) p.textContent = await getText('fonts/OFL.txt'); p.hidden = !p.hidden; };
    if (native) {
      showSize();
      $('delAll').onclick = async () => {
        if (!confirm('هل تريد حذف كل التلاوات المحمّلة؟')) return;
        stopAudio();
        try { await FS.rmdir({ path: 'audio', directory: 'DATA', recursive: true }); } catch (_) {}
        await scanDownloads(); showSize(); playerUI();
      };
    }
  }
};

function route() {
  if (reading && !restoring) savePosition();
  closeAyahBar();
  const p = location.hash.slice(2).split('/');
  let tab = p[0] || 'surahs', title = 'القرآن الكريم';
  reading = 0; restoring = false;
  if (tab === 's') {
    const n = Math.min(114, Math.max(1, +p[1] || 1));
    reading = n; title = 'سورة ' + surahs[n - 1].name;
  } else if (!screens[tab] || tab === 'surah') tab = 'surahs';
  if (tab === 'about') title = 'عن التطبيق';
  $('title').textContent = title;
  $('back').hidden = !(reading || tab === 'about');
  $('about').hidden = !!reading || tab === 'about';
  $('readTools').hidden = !reading;
  $('logo').hidden = !!reading;
  $('tabs').hidden = !!reading;
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
  window.scrollTo(0, 0);
  if (reading) screens.surah(reading, +p[2] || 0); else screens[tab]();
  playerUI();
}

/* keep the page content clear of the fixed bottom bars */
function pad() { view.style.paddingBottom = $('dock').offsetHeight + 24 + 'px'; }
new ResizeObserver(pad).observe($('dock'));

/* ---------- audio: surah recitations and radio (official mp3quran.net links only) ---------- */
const audio = new Audio(); audio.preload = 'none';
const radio = new Audio(); radio.preload = 'none';
let voiceId = store.get('voice', '');
let loaded = null;              // { s, v, local } currently in the audio element
let downloads = {};             // "voiceId/001.mp3" -> size
let busy = null;                // { key, pct }
const voice = () => audioCfg.voices.find(v => v.id === voiceId) || audioCfg.voices[0];
const file = n => String(n).padStart(3, '0') + '.mp3';
const keyOf = (v, n) => v.id + '/' + file(n);
const current = () => reading || (loaded && loaded.s) || 0;
const mb = b => num((b / 1048576).toFixed(1)) + ' م.ب';
const say = m => { $('audioMsg').textContent = m || ''; };

async function scanDownloads() {
  downloads = {};
  if (!native) return;
  for (const v of audioCfg.voices) {
    try {
      const r = await FS.readdir({ path: 'audio/' + v.id, directory: 'DATA' });
      for (const f of r.files) if (f.name.endsWith('.mp3')) downloads[v.id + '/' + f.name] = f.size;
    } catch (_) {}
  }
}
function showSize() {
  const el = $('dlSize'); if (!el) return;
  const list = Object.values(downloads);
  el.textContent = list.length ? `السور المحمّلة: ${num(list.length)} — الحجم ${mb(list.reduce((a, b) => a + b, 0))}` : 'لا توجد تلاوات محمّلة.';
}

function playerUI() {
  const playing = loaded && !audio.paused;
  const show = !!audioCfg.voices.length && (!!reading || !!playing);
  $('player').hidden = !show;
  if (!show) { pad(); return; }
  const v = voice(), n = current(), key = keyOf(v, n);
  const same = loaded && loaded.s === n && loaded.v === v.id;
  $('play').textContent = same && !audio.paused ? '⏸︎' : '▶︎';
  $('play').setAttribute('aria-label', same && !audio.paused ? 'إيقاف مؤقت' : 'تشغيل');
  $('now').textContent = `سورة ${surahs[n - 1].name}`;
  if (!same) $('seek').value = 0;
  const dl = $('dl');
  dl.hidden = !native;
  dl.disabled = !!busy;
  if (busy) dl.textContent = busy.key === key ? `جارٍ التحميل ${num(busy.pct)}٪` : 'يوجد تحميل جارٍ…';
  else if (key in downloads) dl.textContent = `محمّلة (${mb(downloads[key])}) — حذف`;
  else dl.textContent = 'تحميل للاستماع بدون نت';
  pad();
}

async function playSurah(n) {
  const v = voice();
  if (!v.surahs.includes(n)) { say('هذه السورة غير متاحة لهذا القارئ.'); return; }
  radio.pause(); say('');
  const key = keyOf(v, n);
  let src = v.server + file(n), local = false;
  if (native && key in downloads) {
    const u = await FS.getUri({ path: 'audio/' + key, directory: 'DATA' });
    src = Cap.convertFileSrc(u.uri); local = true;
  }
  loaded = { s: n, v: v.id, local };
  audio.src = src;
  playerUI();
  audio.play().catch(e => { if (e.name !== 'AbortError') audioError(); });
}
function audioError() {
  say(loaded && loaded.local ? 'تعذّر تشغيل الملف المحمّل. احذفه وحمّله من جديد.' : 'تعذّر التشغيل. تأكد من الاتصال بالإنترنت.');
  loaded = null; playerUI();
}
function stopAudio() { audio.pause(); audio.removeAttribute('src'); audio.load(); loaded = null; say(''); }

$('play').onclick = () => {
  const v = voice(), n = current();
  if (loaded && loaded.s === n && loaded.v === v.id) { if (audio.paused) { radio.pause(); audio.play().catch(() => {}); } else audio.pause(); }
  else playSurah(n);
};
function step(d) {
  const n = current() + d;
  if (n < 1 || n > 114) return;
  const wasPlaying = loaded && !audio.paused;
  if (!wasPlaying) stopAudio();
  if (reading) location.replace('#/s/' + n);
  if (wasPlaying) playSurah(n);
}
$('prevS').onclick = () => step(-1);
$('nextS').onclick = () => step(1);
$('voice').onchange = () => {
  const wasPlaying = loaded && !audio.paused, n = current();
  voiceId = $('voice').value; store.set('voice', voiceId);
  stopAudio();
  if (wasPlaying) playSurah(n); else playerUI();
};
audio.onplay = audio.onpause = () => playerUI();
audio.onplaying = () => say('');
audio.onwaiting = () => say('جارٍ التحميل…');
audio.onerror = () => { if (loaded && audio.getAttribute('src')) audioError(); };
audio.ontimeupdate = () => { if (loaded && audio.duration && loaded.s === current()) $('seek').value = Math.round(audio.currentTime / audio.duration * 1000); };
audio.onended = () => {
  const n = loaded && loaded.s;
  if (!n || n >= 114) { playerUI(); return; }
  const follow = reading === n;
  if (follow) location.replace('#/s/' + (n + 1));
  playSurah(n + 1);
};
$('seek').oninput = () => { if (loaded && audio.duration) audio.currentTime = $('seek').value / 1000 * audio.duration; };

$('dl').onclick = async () => {
  const v = voice(), n = current(), key = keyOf(v, n), path = 'audio/' + key;
  if (key in downloads) {
    if (!confirm('حذف هذه السورة من التحميلات؟')) return;
    if (loaded && loaded.local && loaded.s === n && loaded.v === v.id) stopAudio();
    try { await FS.deleteFile({ path, directory: 'DATA' }); } catch (_) {}
    delete downloads[key]; playerUI(); return;
  }
  if (!v.surahs.includes(n)) { say('هذه السورة غير متاحة لهذا القارئ.'); return; }
  busy = { key, pct: 0 }; say(''); playerUI();
  let listener = null;
  const part = path + '.part', url = v.server + file(n);
  try {
    try { await FS.mkdir({ path: 'audio/' + v.id, directory: 'DATA', recursive: true }); } catch (_) {}
    const { uri } = await FS.getUri({ path: part, directory: 'DATA' });
    listener = await FT.addListener('progress', p => {
      if (!busy || p.url !== url || !p.contentLength) return;
      const pct = Math.floor(p.bytes / p.contentLength * 100);
      if (pct !== busy.pct) { busy.pct = pct; playerUI(); }
    });
    await FT.downloadFile({ url, path: uri, progress: true, connectTimeout: 30000, readTimeout: 60000 });
    const st = await FS.stat({ path: part, directory: 'DATA' });
    if (st.size < 10000) throw new Error('short file');
    await FS.rename({ from: part, to: path, directory: 'DATA', toDirectory: 'DATA' });
    downloads[key] = st.size;
    say('تم التحميل. يمكنك الاستماع الآن بدون نت.');
  } catch (_) {
    try { await FS.deleteFile({ path: part, directory: 'DATA' }); } catch (__) {}
    say('لم يكتمل التحميل. تأكد من الإنترنت ومساحة الهاتف ثم أعد المحاولة.');
  } finally {
    if (listener) listener.remove();
    busy = null; playerUI();
  }
};

function radioUI(msg) {
  const b = $('radioBtn'); if (!b) return;
  const on = !radio.paused;
  b.textContent = on ? '⏸︎' : '▶︎';
  b.setAttribute('aria-label', on ? 'إيقاف الراديو' : 'تشغيل الراديو');
  if (msg !== undefined) $('radioMsg').textContent = msg;
}
function toggleRadio() {
  if (!radio.paused) { radio.pause(); radio.removeAttribute('src'); radio.load(); radioUI('البث متوقف.'); return; }
  audio.pause();
  radio.src = audioCfg.radio.url;
  radioUI('جارٍ الاتصال بالبث…');
  radio.play().then(() => radioUI()).catch(e => { if (e.name !== 'AbortError') radioUI('تعذّر تشغيل البث. تأكد من الاتصال بالإنترنت.'); });
  radioUI();
}
radio.onplaying = () => radioUI('البث المباشر يعمل الآن.');
radio.onpause = () => radioUI();
radio.onerror = () => { if (radio.getAttribute('src')) radioUI('تعذّر تشغيل البث. تأكد من الاتصال بالإنترنت.'); };

/* ---------- start ---------- */
async function start() {
  applyTheme(theme); applyFont();
  await loadData();
  addEventListener('hashchange', route);
  history.scrollRestoration = 'manual';
  route();
  window.__ok = 1;
  /* audio is optional: reading and search work even if anything here fails */
  try {
    audioCfg = JSON.parse(await getText('audio.json'));
    $('voice').innerHTML = audioCfg.voices.map(v => `<option value="${esc(v.id)}">${esc(v.name)} — ${esc(v.style)}</option>`).join('');
    $('voice').value = voice().id; voiceId = voice().id;
    await scanDownloads();
    if (!reading) route(); else playerUI();
  } catch (e) { console.warn('audio unavailable', e); }
}
start().catch(e => {
  console.error(e);
  view.innerHTML = '<p class="note err">تعذّر تحميل نص القرآن. من فضلك أعد تثبيت التطبيق.</p>';
});
})();
