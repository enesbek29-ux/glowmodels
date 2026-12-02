// GLOW MODELS — Yönetim paneli (sade, şifreli giriş).
// Veriler data/models.json ve data/settings.json dosyalarındadır; kaydet'e basınca sunucu (worker.js)
// değişikliği GitHub deposuna yazar ve site 1–2 dakika içinde güncellenir.
'use strict';

const HAIR = ['Sarı', 'Açık sarı', 'Koyu sarı', 'Kumral', 'Kahverengi', 'Koyu kahverengi', 'Siyah', 'Kızıl', 'Gri'];
const EYES = ['Mavi', 'Yeşil', 'Ela', 'Kahve', 'Koyu kahve', 'Gri', 'Siyah', 'Mavi-yeşil', 'Yeşil-kahve'];
const MAX_FILE = 25 * 1024 * 1024;
const IG_RE = /instagram\.com\/(?:[^/]+\/)?(p|reel)\/([A-Za-z0-9_-]+)/;

const app = document.getElementById('app');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));

let D = null;          // { models, modelsSha, settings, settingsSha }
let user = '';
let dirty = false;
let draft = null;      // düzenlenen model / ayarlar
let filter = { q: '', cat: 'all' };
let sorting = null;    // sıralama modunda geçici liste
let sortables = [];

// ---------- yardımcılar ----------

async function api(path, { method = 'GET', body, raw } = {}) {
  const init = { method, credentials: 'same-origin', headers: { 'X-Glow-Admin': '1' } };
  if (raw) init.body = raw;
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['Content-Type'] = 'application/json'; }
  let res;
  try { res = await fetch(path, init); } catch { throw new Error('Bağlantı kurulamadı. İnternetinizi kontrol edip tekrar deneyin.'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/api/login') { user = ''; renderLogin('Oturum süresi doldu, tekrar giriş yapın.'); throw new Error('Oturum süresi doldu.'); }
  if (!res.ok) throw new Error(data.error || `Hata (${res.status})`);
  return data;
}

function toast(msg, bad = false) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = bad ? 'bad' : ''; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, bad ? 7000 : 4000);
}

function progress(title) {
  const el = document.createElement('div');
  el.className = 'overlay';
  el.innerHTML = `<div class="box"><b>${esc(title)}</b><div class="hint" data-s>Hazırlanıyor…</div><div class="bar"><i></i></div></div>`;
  document.body.appendChild(el);
  return {
    set(text, frac) { $('[data-s]', el).textContent = text; if (frac != null) $('i', el).style.width = Math.round(frac * 100) + '%'; },
    done() { el.remove(); },
  };
}

// Dosya yolu → görüntülenecek adres. Yeni yüklenmiş dosyalar site yeniden yayınlanana kadar /api/file üzerinden gösterilir.
const pathUrl = p => '/' + String(p).replace(/^\//, '');
window.fb = img => { if (img.dataset.fb) return; img.dataset.fb = 1; img.src = '/api/file?path=' + encodeURIComponent(String(img.dataset.p).replace(/^\//, '')); };
const imgTag = (item, alt = '', lazy = true) => typeof item === 'string'
  ? `<img src="${esc(pathUrl(item))}" data-p="${esc(item)}" onerror="fb(this)" alt="${esc(alt)}"${lazy ? ' loading="lazy"' : ''}>`
  : `<img src="${esc(item.url)}" alt="${esc(alt)}">`;

// Sitedeki (js/app.js) ile aynı kural: model sayfa adresleri değişmesin.
const slugify = s => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Adresi (id) eksik veya hatalı modellere, sitenin kullandığı adresi verir.
function normalizeIds(models) {
  const seen = new Set();
  const fix = m => { let id = slugify(m.id) || slugify(m.name) || 'model'; while (seen.has(id)) id += '-2'; seen.add(id); m.id = id; };
  models.filter(m => m.name && !m.hidden).forEach(fix);
  models.filter(m => !(m.name && !m.hidden)).forEach(fix);
}

function uniqueId(base, models) {
  const ids = new Set(models.map(m => m.id));
  let id = base, n = 2;
  while (ids.has(id)) id = `${base}-${n++}`;
  return id;
}

const stamp = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function setDirty(v = true) {
  dirty = v;
  const bar = $('.savebar .msg');
  if (bar) bar.textContent = v ? 'Kaydedilmemiş değişiklikler var.' : 'Tüm değişiklikler kaydedildi.';
}
window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

// Fotoğrafı tarayıcıda küçültüp sıkıştırır (en fazla 1600×2400, WebP).
function loadImage(file) {
  return new Promise((ok, fail) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => ok({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error(`"${file.name}" açılamadı. JPG, PNG veya WebP bir fotoğraf seçin.`)); };
    img.src = url;
  });
}
const toBlob = (canvas, type, q) => new Promise(r => canvas.toBlob(r, type, q));

async function prepImage(file, maxW = 1600, maxH = 2400) {
  if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) throw new Error(`"${file.name}" bir fotoğraf değil.`);
  const { img, url } = await loadImage(file);
  URL.revokeObjectURL(url);
  const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  let blob = await toBlob(c, 'image/webp', 0.85), ext = 'webp';
  if (!blob || blob.type !== 'image/webp') { blob = await toBlob(c, 'image/jpeg', 0.88); ext = 'jpg'; }
  if (!blob) throw new Error(`"${file.name}" işlenemedi.`);
  return { blob, ext, url: URL.createObjectURL(blob) };
}

// Videodan kapak görseli çıkarır (olmazsa kapaksız devam eder).
function videoPoster(file) {
  return new Promise(resolve => {
    const v = document.createElement('video'), url = URL.createObjectURL(file);
    const end = r => { clearTimeout(timer); URL.revokeObjectURL(url); resolve(r); };
    const timer = setTimeout(() => end(null), 8000);
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 3); };
    v.onseeked = async () => {
      try {
        const scale = Math.min(1, 1200 / v.videoWidth);
        const c = document.createElement('canvas');
        c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        const blob = await toBlob(c, 'image/jpeg', 0.85);
        end(blob ? { blob, ext: 'jpg', url: URL.createObjectURL(blob) } : null);
      } catch { end(null); }
    };
    v.onerror = () => end(null);
  });
}

function prepVideo(file) {
  if (!/^video\/(mp4|webm|quicktime)$/.test(file.type) && !/\.(mp4|webm|mov)$/i.test(file.name)) throw new Error(`"${file.name}" bir video değil. MP4 yükleyin.`);
  if (file.size > MAX_FILE) throw new Error(`"${file.name}" ${(file.size / 1048576).toFixed(0)} MB. Videolar en fazla 25 MB olabilir.`);
  const ext = (file.name.match(/\.(mp4|webm|mov)$/i) || [, file.type === 'video/webm' ? 'webm' : file.type === 'video/quicktime' ? 'mov' : 'mp4'])[1].toLowerCase();
  return { blob: file, ext, url: URL.createObjectURL(file) };
}

// Bekleyen (yüklenmemiş) dosyaları GitHub'a gönderir, yerlerine kalıcı yolları koyar.
async function uploadPending(items, prog) {
  const files = [];
  const todo = items.filter(x => x.item && typeof x.item === 'object');
  let i = 0;
  for (const x of todo) {
    prog.set(`Dosya yükleniyor ${++i} / ${todo.length}`, (i - 1) / (todo.length + 1));
    const { sha } = await api('/api/upload', { method: 'POST', raw: x.item.blob });
    files.push({ path: x.path, sha });
    x.set('/' + x.path);
  }
  prog.set('Kaydediliyor…', todo.length / (todo.length + 1));
  return files;
}

// ---------- giriş ----------

function renderLogin(error = '') {
  dirty = false;
  app.innerHTML = `<div class="login"><form>
    <img src="../images/logo.png" alt="Glow Models">
    <h1>YÖNETİM PANELİ</h1>
    <label class="f">Kullanıcı adı<input name="user" autocomplete="username" autocapitalize="none" required></label>
    <label class="f">Şifre<input name="password" type="password" autocomplete="current-password" required></label>
    <p class="err" ${error ? '' : 'hidden'}>${esc(error)}</p>
    <button class="btn" type="submit">Giriş yap</button>
  </form></div>`;
  const form = $('form', app);
  form.user.focus();
  form.onsubmit = async e => {
    e.preventDefault();
    const btn = $('button', form); btn.disabled = true; btn.textContent = 'Giriş yapılıyor…';
    try {
      const r = await api('/api/login', { method: 'POST', body: { user: form.user.value, password: form.password.value } });
      user = r.user;
      await loadData();
    } catch (err) {
      const p = $('.err', form); p.hidden = false; p.textContent = err.message;
      btn.disabled = false; btn.textContent = 'Giriş yap';
    }
  };
}

async function loadData() {
  app.innerHTML = '<p class="boot">Veriler yükleniyor…</p>';
  try {
    D = await api('/api/data');
    D.models = D.models.map(m => ({ ...m, photos: m.photos || [], polaroids: m.polaroids || [], videos: m.videos || [] }));
    normalizeIds(D.models);
    D.settings.bookers ||= []; D.settings.instagramPosts ||= [];
    route();
  } catch (err) {
    app.innerHTML = `<div class="login"><form><img src="../images/logo.png" alt=""><p class="err">${esc(err.message)}</p><button class="btn" type="button" onclick="location.reload()">Tekrar dene</button></form></div>`;
  }
}

async function logout() {
  if (dirty && !confirm('Kaydedilmemiş değişiklikler kaybolacak. Çıkılsın mı?')) return;
  await api('/api/logout', { method: 'POST' }).catch(() => {});
  dirty = false; user = ''; D = null; location.hash = '';
  renderLogin();
}

// ---------- sayfa iskeleti ve yönlendirme ----------

function shell(active, inner, saveBar = '') {
  sortables.forEach(s => s.destroy()); sortables = [];
  app.innerHTML = `<header class="top"><div class="top-in">
      <a href="#/"><img src="../images/logo.png" alt="Glow Models"></a>
      <nav class="tabs">
        <button data-go="#/" aria-current="${active === 'models'}">Modeller</button>
        <button data-go="#/settings" aria-current="${active === 'settings'}">Ajans bilgileri</button>
      </nav>
      <div class="right"><a href="/" target="_blank" rel="noopener">Siteyi aç ↗</a><button data-logout>Çıkış</button></div>
    </div></header>
    <main>${inner}</main>
    ${saveBar ? `<div class="savebar"><div class="savebar-in">${saveBar}</div></div>` : ''}`;
  $$('[data-go]').forEach(b => b.onclick = () => { location.hash = b.dataset.go; });
  $('[data-logout]').onclick = logout;
  window.scrollTo(0, 0);
}

let lastHash = location.hash;
window.addEventListener('hashchange', () => {
  if (!D) return;
  if (dirty && !confirm('Kaydedilmemiş değişiklikler var. Kaydetmeden çıkılsın mı?')) {
    history.replaceState(null, '', lastHash || '#/');
    return;
  }
  dirty = false; route();
});

function route() {
  lastHash = location.hash;
  const h = location.hash.replace(/^#\/?/, '');
  sorting = null;
  if (h === 'settings') return renderSettings();
  if (h === 'new') return renderModel(null);
  if (h.startsWith('model/')) {
    const m = D.models.find(x => x.id === decodeURIComponent(h.slice(6)));
    if (m) return renderModel(m);
  }
  renderList();
}

// ---------- model listesi ----------

function visibleModels() {
  if (sorting) return sorting;
  const q = filter.q.trim().toLocaleLowerCase('tr');
  return D.models.filter(m =>
    (filter.cat === 'all' || (filter.cat === 'hidden' ? m.hidden : m.category === filter.cat && !m.hidden)) &&
    (!q || m.name.toLocaleLowerCase('tr').includes(q)));
}

function cardHtml(m) {
  const cat = m.category === 'men' ? 'Erkek' : 'Kadın';
  return `<button class="card${m.hidden ? ' is-hidden' : ''}" data-id="${esc(m.id)}">
    ${m.hidden ? '<span class="badge">GİZLİ</span>' : ''}
    <div class="ph">${m.photos[0] ? imgTag(m.photos[0], m.name) : ''}</div>
    <div class="meta"><div class="nm">${esc(m.name)}</div><div class="sub">${cat}${m.height ? ' · ' + m.height + ' cm' : ''} · ${m.photos.length} foto</div></div>
  </button>`;
}

function renderList() {
  const counts = { all: D.models.length, women: D.models.filter(m => m.category === 'women' && !m.hidden).length, men: D.models.filter(m => m.category === 'men' && !m.hidden).length, hidden: D.models.filter(m => m.hidden).length };
  const seg = [['all', 'Tümü'], ['women', 'Kadın'], ['men', 'Erkek'], ['hidden', 'Gizli']]
    .map(([k, l]) => `<button data-cat="${k}" aria-pressed="${filter.cat === k}">${l} <small>${counts[k]}</small></button>`).join('');
  const bar = sorting
    ? `<span class="msg">Modelleri sürükleyip bırakarak sıralayın. Sıra, sitedeki sıradır.</span><button class="btn ghost" data-sort-cancel>Vazgeç</button><button class="btn" data-sort-save>Sıralamayı kaydet</button>`
    : '';
  shell('models', `
    <div class="toolbar">
      ${sorting ? '<b style="font-size:18px;font-weight:500">Sıralama</b>' : `<input type="search" placeholder="Model ara…" value="${esc(filter.q)}" data-q aria-label="Model ara">
      <div class="seg" role="group" aria-label="Kategori">${seg}</div>`}
      <span style="flex:1"></span>
      ${sorting ? '' : '<button class="btn ghost" data-sort>Sırala</button><button class="btn" data-new>+ Yeni model</button>'}
    </div>
    <p class="count" data-count></p>
    <div class="grid${sorting ? ' sorting' : ''}" data-grid></div>`, bar);

  const fill = () => {
    const list = visibleModels();
    $('[data-grid]').innerHTML = list.map(cardHtml).join('') || '<p class="hint">Bu filtrede model yok.</p>';
    $('[data-count]').textContent = sorting ? `${list.length} model` : `${list.length} model gösteriliyor`;
  };
  fill();

  $('[data-grid]').onclick = e => {
    const c = e.target.closest('.card');
    if (c && !sorting) location.hash = '#/model/' + encodeURIComponent(c.dataset.id);
  };
  if (sorting) {
    sortables.push(Sortable.create($('[data-grid]'), {
      animation: 150, delay: 120, delayOnTouchOnly: true,
      onEnd: e => { const [x] = sorting.splice(e.oldIndex, 1); sorting.splice(e.newIndex, 0, x); setDirty(); },
    }));
    $('[data-sort-cancel]').onclick = () => { sorting = null; dirty = false; renderList(); };
    $('[data-sort-save]').onclick = async () => {
      const prog = progress('Sıralama kaydediliyor');
      try {
        const models = sorting.slice();
        const r = await api('/api/save', { method: 'POST', body: { models, modelsSha: D.modelsSha, message: 'model sıralaması değişti' } });
        D.models = models; D.modelsSha = r.modelsSha; sorting = null; dirty = false;
        renderList(); toast('Sıralama kaydedildi. Site 1–2 dakika içinde güncellenir.');
      } catch (err) { toast(err.message, true); } finally { prog.done(); }
    };
    return;
  }
  $('[data-q]').oninput = e => { filter.q = e.target.value; fill(); };
  $$('[data-cat]').forEach(b => b.onclick = () => { filter.cat = b.dataset.cat; $$('[data-cat]').forEach(x => x.setAttribute('aria-pressed', x === b)); fill(); });
  $('[data-new]').onclick = () => { location.hash = '#/new'; };
  $('[data-sort]').onclick = () => { sorting = D.models.slice(); renderList(); };
}

// ---------- model düzenleme ----------

const num = (k, label, extra = '') => `<label class="f" data-wrap="${k}">${label}<input type="number" inputmode="decimal" data-k="${k}" value="${esc(draft[k] ?? '')}" ${extra}></label>`;
const txt = (k, label, ph = '') => `<label class="f" data-wrap="${k}">${label}<input data-k="${k}" value="${esc(draft[k] ?? '')}" placeholder="${esc(ph)}"></label>`;
const sel = (k, label, opts) => {
  const v = draft[k] || '';
  const all = v && !opts.includes(v) ? [...opts, v] : opts;
  return `<label class="f">${label}<select data-k="${k}"><option value="">—</option>${all.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
};

function renderModel(m) {
  const isNew = !m;
  draft = m ? clone(m) : { name: '', category: 'women', hidden: false, hair: '', eyes: '', instagram: '', photos: [], polaroids: [], videos: [] };
  draft._orig = m ? m.id : null;

  shell('models', `
    <button class="back" data-back>← Tüm modeller</button>
    <div class="ed-head">
      <h1>${isNew ? 'Yeni model' : esc(m.name)}</h1>
      ${isNew ? '' : `<a class="btn ghost small" href="/#m-${esc(m.id)}" target="_blank" rel="noopener">Sitede gör ↗</a>`}
    </div>

    <section class="section">
      <h2>Genel bilgiler</h2>
      <div class="fields wide" style="margin-top:12px">
        <label class="f">Ad Soyad<input data-k="name" value="${esc(draft.name)}" required placeholder="Örn. Anna M."></label>
        <label class="f">Kategori<select data-k="category">
          <option value="women"${draft.category !== 'men' ? ' selected' : ''}>Kadın (Women)</option>
          <option value="men"${draft.category === 'men' ? ' selected' : ''}>Erkek (Men)</option></select></label>
        ${txt('instagram', 'Instagram kullanıcı adı', '@ olmadan, boş bırakılabilir')}
      </div>
      <label class="switch" style="margin-top:12px"><input type="checkbox" data-k="hidden"${draft.hidden ? ' checked' : ''}> Sitede gizle <span class="hint" style="margin:0">(silmeden saklamak için)</span></label>
      ${isNew ? '' : `<p class="hint">Sayfa adresi: ${esc(location.origin)}/#m-${esc(m.id)}</p>`}
    </section>

    <section class="section">
      <h2>Ölçüler</h2>
      <p class="hint">Boş bırakılan alanlar sitede gösterilmez.</p>
      <div class="fields">
        ${num('height', 'Boy (cm)')}${num('bust', 'Göğüs (cm)')}${num('chest', 'Göğüs (cm)')}${num('waist', 'Bel (cm)')}${num('hips', 'Kalça (cm)')}
        ${txt('dress', 'Beden', 'Örn. 36 veya S')}${txt('cup', 'Kupa', 'Örn. B')}${num('shoes', 'Ayakkabı (EU)', 'step="0.5"')}
        ${sel('hair', 'Saç', HAIR)}${sel('eyes', 'Göz', EYES)}
      </div>
    </section>

    <section class="section dropzone" data-zone="photos">
      <h2>Portfolyo fotoğrafları</h2>
      <p class="hint">İlk fotoğraf kapak olur, fareyle üzerine gelince ikincisi görünür. Sürükleyerek sıralayın. Birden fazla fotoğrafı aynı anda seçebilir veya buraya sürükleyip bırakabilirsiniz.</p>
      <div class="media" data-media="photos"></div>
    </section>

    <section class="section dropzone" data-zone="polaroids">
      <h2>Polaroidler</h2>
      <p class="hint">Makyajsız, sade çekimler. İsteğe bağlı.</p>
      <div class="media" data-media="polaroids"></div>
    </section>

    <section class="section dropzone" data-zone="videos">
      <h2>Videolar</h2>
      <p class="hint">MP4, en fazla 25 MB. Kapak görseli videodan otomatik alınır, isterseniz değiştirebilirsiniz.</p>
      <div class="videos" data-videos></div>
      <button class="btn ghost small" style="margin-top:12px" data-add-video>+ Video ekle</button>
    </section>

    ${isNew ? '' : `<section class="section danger-zone">
      <div><h2>Modeli sil</h2><p class="hint" style="margin:0">Model ve tüm fotoğrafları siteden kalıcı olarak kaldırılır. Geçici olarak kaldırmak için "Sitede gizle"yi kullanın.</p></div>
      <button class="btn danger" data-delete>Modeli sil</button></section>`}
    <input type="file" accept="image/*" multiple hidden data-file="image">
    <input type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm" multiple hidden data-file="video">
    <input type="file" accept="image/*" hidden data-file="poster">`,
  `<span class="msg">${isNew ? 'Bilgileri doldurup en az bir fotoğraf ekleyin.' : 'Tüm değişiklikler kaydedildi.'}</span>
   <button class="btn ghost" data-back>Vazgeç</button><button class="btn" data-save>Kaydet</button>`);

  const main = $('main');
  main.addEventListener('input', () => setDirty());
  main.addEventListener('change', () => setDirty());
  $$('[data-back]').forEach(b => b.onclick = () => { location.hash = '#/'; });
  $('[data-k=category]').onchange = updateMeasureFields;
  updateMeasureFields();
  renderMedia('photos'); renderMedia('polaroids'); renderVideos();

  // dosya seçiciler
  let target = 'photos', posterIdx = -1;
  const imgInput = $('[data-file=image]'), vidInput = $('[data-file=video]'), posterInput = $('[data-file=poster]');
  main.addEventListener('click', e => {
    const add = e.target.closest('[data-add]');
    if (add) { target = add.dataset.add; imgInput.click(); }
    if (e.target.closest('[data-add-video]')) vidInput.click();
    const p = e.target.closest('[data-poster]');
    if (p) { posterIdx = +p.dataset.poster; posterInput.click(); }
  });
  imgInput.onchange = () => { addImages(target, [...imgInput.files]); imgInput.value = ''; };
  vidInput.onchange = () => { addVideos([...vidInput.files]); vidInput.value = ''; };
  posterInput.onchange = async () => {
    const f = posterInput.files[0]; posterInput.value = '';
    if (!f || posterIdx < 0) return;
    try { draft.videos[posterIdx].poster = await prepImage(f, 1600, 1600); renderVideos(); setDirty(); } catch (err) { toast(err.message, true); }
  };

  // sürükle-bırak ile dosya ekleme
  $$('[data-zone]').forEach(z => {
    z.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); z.classList.add('over'); } });
    z.addEventListener('dragleave', e => { if (!z.contains(e.relatedTarget)) z.classList.remove('over'); });
    z.addEventListener('drop', e => {
      if (!e.dataTransfer.files.length) return;
      e.preventDefault(); z.classList.remove('over');
      const files = [...e.dataTransfer.files];
      if (z.dataset.zone === 'videos') addVideos(files); else addImages(z.dataset.zone, files);
    });
  });

  $('[data-save]').onclick = saveModel;
  const del = $('[data-delete]');
  if (del) del.onclick = deleteModel;
}

function updateMeasureFields() {
  const men = $('[data-k=category]').value === 'men';
  $('[data-wrap=bust]').hidden = men; $('[data-wrap=cup]').hidden = men; $('[data-wrap=chest]').hidden = !men;
}

function renderMedia(kind) {
  const box = $(`[data-media=${kind}]`);
  const list = draft[kind];
  box.innerHTML = list.map((it, i) => `<div class="tile" data-i="${i}">${imgTag(it)}
      ${kind === 'photos' && i === 0 ? '<span class="cover">KAPAK</span>' : ''}
      ${typeof it === 'object' ? '<span class="new">YENİ</span>' : ''}
      <span class="no">${i + 1}</span>
      <button type="button" class="x" data-rm="${i}" aria-label="Kaldır" title="Kaldır">×</button></div>`).join('')
    + `<button type="button" class="drop" data-add="${kind}"><b>+</b>Fotoğraf ekle</button>`;
  box.onclick = e => {
    const rm = e.target.closest('[data-rm]');
    if (!rm) return;
    list.splice(+rm.dataset.rm, 1); renderMedia(kind); setDirty();
  };
  const old = sortables.find(s => s.el === box);
  if (old) { old.destroy(); sortables = sortables.filter(s => s !== old); }
  sortables.push(Sortable.create(box, {
    animation: 150, draggable: '.tile', filter: '.x', preventOnFilter: false, delay: 150, delayOnTouchOnly: true,
    onEnd: e => {
      if (e.oldDraggableIndex === e.newDraggableIndex) return;
      const [x] = list.splice(e.oldDraggableIndex, 1); list.splice(e.newDraggableIndex, 0, x);
      renderMedia(kind); setDirty();
    },
  }));
}

async function addImages(kind, files) {
  files = files.filter(f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
  if (!files.length) return toast('Lütfen fotoğraf dosyası seçin.', true);
  const prog = files.length > 2 ? progress('Fotoğraflar hazırlanıyor') : null;
  let i = 0;
  for (const f of files) {
    prog?.set(`${++i} / ${files.length}`, i / files.length);
    try { draft[kind].push(await prepImage(f)); } catch (err) { toast(err.message, true); }
  }
  prog?.done();
  renderMedia(kind); setDirty();
}

function renderVideos() {
  const box = $('[data-videos]');
  box.innerHTML = draft.videos.map((v, i) => {
    const src = typeof v.file === 'string' ? pathUrl(v.file) : v.file.url;
    const poster = v.poster ? (typeof v.poster === 'string' ? pathUrl(v.poster) : v.poster.url) : '';
    return `<div class="vrow">
      <video src="${esc(src)}"${poster ? ` poster="${esc(poster)}"` : ''} controls playsinline preload="none"></video>
      <div class="vmeta"><b style="color:var(--ink);font-weight:500">Video ${i + 1}${typeof v.file === 'object' ? ' <span class="hint">(yeni)</span>' : ''}</b>
        <div class="poster">${v.poster ? imgTag(v.poster) : '<span>Kapak yok</span>'}<button type="button" class="btn ghost small" data-poster="${i}">Kapağı değiştir</button></div></div>
      <div style="display:grid;gap:6px">
        <button type="button" class="icon-btn" data-vmove="${i}:-1" ${i === 0 ? 'disabled' : ''} aria-label="Yukarı">↑</button>
        <button type="button" class="icon-btn" data-vmove="${i}:1" ${i === draft.videos.length - 1 ? 'disabled' : ''} aria-label="Aşağı">↓</button>
        <button type="button" class="icon-btn" data-vrm="${i}" aria-label="Videoyu kaldır" title="Kaldır">×</button>
      </div></div>`;
  }).join('') || '<p class="hint" style="margin:0">Henüz video yok.</p>';
  $$('video', box).forEach(v => v.addEventListener('error', () => {
    if (v.dataset.fb || !v.src.includes('/images/')) return;
    v.dataset.fb = 1; v.src = '/api/file?path=' + encodeURIComponent(new URL(v.src).pathname.slice(1));
  }));
  box.onclick = e => {
    const rm = e.target.closest('[data-vrm]'), mv = e.target.closest('[data-vmove]');
    if (rm) { draft.videos.splice(+rm.dataset.vrm, 1); renderVideos(); setDirty(); }
    if (mv) {
      const [i, d] = mv.dataset.vmove.split(':').map(Number);
      [draft.videos[i], draft.videos[i + d]] = [draft.videos[i + d], draft.videos[i]];
      renderVideos(); setDirty();
    }
  };
}

async function addVideos(files) {
  const prog = progress('Video hazırlanıyor');
  let i = 0;
  for (const f of files) {
    prog.set(`${++i} / ${files.length}`, i / files.length);
    try {
      const file = prepVideo(f);
      draft.videos.push({ file, poster: await videoPoster(f) || '' });
    } catch (err) { toast(err.message, true); }
  }
  prog.done();
  renderVideos(); setDirty();
}

function collectModel() {
  const m = { ...draft };
  delete m._orig;
  for (const el of $$('main [data-k]')) {
    const k = el.dataset.k;
    if (el.type === 'checkbox') m[k] = el.checked;
    else if (el.type === 'number') { const v = el.value.trim(); if (v === '') delete m[k]; else m[k] = k === 'shoes' ? parseFloat(v.replace(',', '.')) : parseInt(v, 10); }
    else m[k] = el.value.trim();
  }
  m.instagram = (m.instagram || '').replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '');
  if (m.category === 'men') { delete m.bust; delete m.cup; } else delete m.chest;
  for (const k of ['dress', 'cup']) if (!m[k]) delete m[k];
  return m;
}

async function saveModel() {
  const m = collectModel();
  if (!m.name) { toast('Lütfen modelin adını yazın.', true); $('[data-k=name]').focus(); return; }
  if (!m.photos.length) { toast('En az bir portfolyo fotoğrafı ekleyin.', true); return; }
  const isNew = !draft._orig;
  m.id = isNew ? uniqueId(slugify(m.name) || 'model', D.models) : draft._orig;

  // bekleyen dosyalara kalıcı yol ver
  const dir = `images/models/${m.id}`, s = stamp();
  const pending = [];
  m.photos = m.photos.slice(); m.polaroids = m.polaroids.slice(); m.videos = m.videos.map(v => ({ ...v }));
  m.photos.forEach((it, i) => pending.push({ item: it, path: `${dir}/${s}-${i + 1}.${it.ext}`, set: p => { m.photos[i] = p; } }));
  m.polaroids.forEach((it, i) => pending.push({ item: it, path: `${dir}/polaroid-${s}-${i + 1}.${it.ext}`, set: p => { m.polaroids[i] = p; } }));
  m.videos.forEach((v, i) => {
    pending.push({ item: v.file, path: `${dir}/video-${s}-${i + 1}.${v.file.ext}`, set: p => { v.file = p; } });
    if (v.poster) pending.push({ item: v.poster, path: `${dir}/video-${s}-${i + 1}-kapak.${v.poster.ext}`, set: p => { v.poster = p; } });
  });

  const prog = progress('Kaydediliyor');
  try {
    const files = await uploadPending(pending, prog);
    const models = D.models.slice();
    const idx = models.findIndex(x => x.id === m.id);
    if (idx >= 0) models[idx] = m; else models.unshift(m);
    const r = await api('/api/save', { method: 'POST', body: { models, modelsSha: D.modelsSha, files, message: `${m.name} ${isNew ? 'eklendi' : 'güncellendi'}` } });
    D.models = models; D.modelsSha = r.modelsSha; dirty = false;
    toast(`${m.name} kaydedildi. Site 1–2 dakika içinde güncellenir.`);
    if (isNew) { lastHash = '#/model/' + m.id; history.replaceState(null, '', lastHash); }
    renderModel(m);
  } catch (err) {
    toast(err.message, true);
  } finally { prog.done(); }
}

async function deleteModel() {
  const m = D.models.find(x => x.id === draft._orig);
  if (!m || !confirm(`"${m.name}" ve tüm fotoğrafları kalıcı olarak silinsin mi?`)) return;
  const prog = progress('Siliniyor');
  try {
    const models = D.models.filter(x => x !== m);
    const r = await api('/api/save', { method: 'POST', body: { models, modelsSha: D.modelsSha, message: `${m.name} silindi` } });
    D.models = models; D.modelsSha = r.modelsSha; dirty = false;
    toast(`${m.name} silindi.`);
    location.hash = '#/';
  } catch (err) { toast(err.message, true); } finally { prog.done(); }
}

// ---------- ajans bilgileri ----------

function renderSettings() {
  draft = clone(D.settings);
  const f = (k, label, ph = '', hint = '') => `<label class="f">${label}<input data-s="${k}" value="${esc(draft[k] ?? '')}" placeholder="${esc(ph)}">${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
  shell('settings', `
    <div class="ed-head"><h1>Ajans bilgileri</h1></div>
    <section class="section">
      <h2>İletişim</h2>
      <div class="fields wide" style="margin-top:12px">
        ${f('agencyName', 'Ajans adı')}
        ${f('instagram', 'Instagram kullanıcı adı', 'glowmodels.mgmt', '@ olmadan')}
        ${f('email', 'E-posta')}
        ${f('phone', 'Telefon', '+90 532 123 45 67')}
        ${f('whatsapp', 'WhatsApp numarası', '905321234567', 'Ülke koduyla, boşluksuz')}
        ${f('address', 'Adres', '', 'Boş bırakılırsa gösterilmez')}
      </div>
    </section>

    <section class="section">
      <h2>Açılış görseli</h2>
      <p class="hint">Site açılınca tam ekran görünen fotoğraf. Yatay ve en az 2000 px genişlikte bir fotoğraf en iyi sonucu verir.</p>
      <div data-hero></div>
      <button class="btn ghost small" style="margin-top:10px" data-hero-btn>Görseli değiştir</button>
      <input type="file" accept="image/*" hidden data-hero-file>
    </section>

    <section class="section">
      <h2>Booker'lar</h2>
      <p class="hint">İletişim sayfasında gösterilir. Boş bırakılan alanlar gösterilmez.</p>
      <div class="rows" data-bookers></div>
      <button class="btn ghost small" style="margin-top:12px" data-add-booker>+ Booker ekle</button>
    </section>

    <section class="section">
      <h2>Instagram gönderileri</h2>
      <p class="hint">Instagram'da gönderiyi açın → ⋯ → Bağlantıyı kopyala, buraya yapıştırın. En yeni en üstte olsun. Instagram sayfasında ilk 9, ana sayfada ilk 6 gösterilir. Sürükleyerek sıralayabilirsiniz.</p>
      <div class="links" data-posts></div>
      <button class="btn ghost small" style="margin-top:12px" data-add-post>+ Gönderi ekle (en üste)</button>
    </section>`,
  `<span class="msg">Tüm değişiklikler kaydedildi.</span><button class="btn" data-save>Kaydet</button>`);

  const main = $('main');
  main.addEventListener('input', e => {
    setDirty();
    const s = e.target.dataset.s; if (s) draft[s] = e.target.value;
    const b = e.target.dataset.b; if (b) { const [i, k] = b.split(':'); draft.bookers[+i][k] = e.target.value; }
    const p = e.target.dataset.p; if (p != null && e.target.closest('[data-posts]')) { draft.instagramPosts[+p] = e.target.value; e.target.classList.toggle('bad', !!e.target.value.trim() && !IG_RE.test(e.target.value)); }
  });

  const renderHero = () => { $('[data-hero]').innerHTML = draft.heroImage ? imgTag(draft.heroImage, 'Açılış görseli', false).replace('<img', '<img class="hero-prev"') : '<p class="hint">Görsel yok.</p>'; };
  renderHero();
  const heroFile = $('[data-hero-file]');
  $('[data-hero-btn]').onclick = () => heroFile.click();
  heroFile.onchange = async () => {
    const file = heroFile.files[0]; heroFile.value = '';
    if (!file) return;
    try { draft.heroImage = await prepImage(file, 2560, 1800); renderHero(); setDirty(); } catch (err) { toast(err.message, true); }
  };

  const renderBookers = () => {
    const bf = (i, k, label, ph = '') => `<label class="f">${label}<input data-b="${i}:${k}" value="${esc(draft.bookers[i][k] || '')}" placeholder="${esc(ph)}"></label>`;
    $('[data-bookers]').innerHTML = draft.bookers.map((b, i) => `<div class="row">
      <div class="row-head"><b>${esc(b.name || 'Yeni booker')}</b><div class="acts">
        <button type="button" class="icon-btn" data-bmove="${i}:-1" ${i === 0 ? 'disabled' : ''} aria-label="Yukarı">↑</button>
        <button type="button" class="icon-btn" data-bmove="${i}:1" ${i === draft.bookers.length - 1 ? 'disabled' : ''} aria-label="Aşağı">↓</button>
        <button type="button" class="icon-btn" data-brm="${i}" aria-label="Kaldır" title="Kaldır">×</button></div></div>
      <div class="fields wide">${bf(i, 'section', 'Başlık (isteğe bağlı)', 'For booking')}${bf(i, 'name', 'Ad Soyad')}${bf(i, 'title', 'Unvan', 'Booker')}
        ${bf(i, 'phone', 'Telefon', '+90 532 123 45 67')}${bf(i, 'whatsapp', 'WhatsApp', '905321234567')}${bf(i, 'email', 'E-posta')}</div></div>`).join('')
      || '<p class="hint" style="margin:0">Henüz booker yok.</p>';
  };
  renderBookers();
  $('[data-bookers]').onclick = e => {
    const rm = e.target.closest('[data-brm]'), mv = e.target.closest('[data-bmove]');
    if (rm) { if (!confirm('Bu booker kaldırılsın mı?')) return; draft.bookers.splice(+rm.dataset.brm, 1); }
    else if (mv) { const [i, d] = mv.dataset.bmove.split(':').map(Number); [draft.bookers[i], draft.bookers[i + d]] = [draft.bookers[i + d], draft.bookers[i]]; }
    else return;
    renderBookers(); setDirty();
  };
  $('[data-add-booker]').onclick = () => { draft.bookers.push({ section: '', name: '', title: '', phone: '', whatsapp: '', email: '' }); renderBookers(); setDirty(); $$('[data-bookers] .row').pop().querySelector('input').focus(); };

  const postsBox = $('[data-posts]');
  const renderPosts = () => {
    postsBox.innerHTML = draft.instagramPosts.map((u, i) => `<div class="link"><span class="handle" title="Sürükleyin">⋮⋮</span><span class="n">${i + 1}</span>
      <input data-p="${i}" value="${esc(u)}" placeholder="https://www.instagram.com/p/…" class="${u && !IG_RE.test(u) ? 'bad' : ''}">
      <button type="button" class="icon-btn" data-prm="${i}" aria-label="Kaldır" title="Kaldır">×</button></div>`).join('')
      || '<p class="hint" style="margin:0">Henüz gönderi yok.</p>';
  };
  renderPosts();
  postsBox.onclick = e => { const rm = e.target.closest('[data-prm]'); if (rm) { draft.instagramPosts.splice(+rm.dataset.prm, 1); renderPosts(); setDirty(); } };
  sortables.push(Sortable.create(postsBox, {
    handle: '.handle', animation: 150,
    onEnd: e => { if (e.oldIndex === e.newIndex) return; const [x] = draft.instagramPosts.splice(e.oldIndex, 1); draft.instagramPosts.splice(e.newIndex, 0, x); renderPosts(); setDirty(); },
  }));
  $('[data-add-post]').onclick = () => { draft.instagramPosts.unshift(''); renderPosts(); setDirty(); postsBox.querySelector('input').focus(); };

  $('[data-save]').onclick = saveSettings;
}

async function saveSettings() {
  const s = clone({ ...draft, heroImage: typeof draft.heroImage === 'object' ? '' : draft.heroImage });
  for (const k of ['agencyName', 'instagram', 'email', 'phone', 'whatsapp', 'address']) s[k] = String(s[k] || '').trim();
  s.instagram = s.instagram.replace(/^@/, '');
  s.whatsapp = s.whatsapp.replace(/[^\d]/g, '');
  s.bookers = s.bookers.map(b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, k === 'whatsapp' ? String(v || '').replace(/[^\d]/g, '') : String(v || '').trim()]))).filter(b => b.name);
  s.instagramPosts = s.instagramPosts.map(u => u.trim()).filter(Boolean);
  const bad = s.instagramPosts.filter(u => !IG_RE.test(u));
  if (bad.length) { toast(`${bad.length} Instagram linki tanınmadı (kırmızı olanlar). Gönderi linkini Instagram'dan kopyalayın.`, true); return; }

  const pending = [];
  if (typeof draft.heroImage === 'object' && draft.heroImage) pending.push({ item: draft.heroImage, path: `images/hero-${stamp()}.${draft.heroImage.ext}`, set: p => { s.heroImage = p.replace(/^\//, ''); } });
  const prog = progress('Kaydediliyor');
  try {
    const files = await uploadPending(pending, prog);
    const r = await api('/api/save', { method: 'POST', body: { settings: s, settingsSha: D.settingsSha, files, message: 'ajans bilgileri güncellendi' } });
    D.settings = s; D.settingsSha = r.settingsSha; dirty = false;
    toast('Kaydedildi. Site 1–2 dakika içinde güncellenir.');
    renderSettings();
  } catch (err) { toast(err.message, true); } finally { prog.done(); }
}

// ---------- başlangıç ----------

(async () => {
  try {
    const r = await api('/api/me');
    if (r.user) { user = r.user; await loadData(); } else renderLogin();
  } catch { renderLogin(); }
})();
