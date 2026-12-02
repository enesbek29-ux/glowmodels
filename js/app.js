(async () => {
// Google'dan gelen model adresi (/m/<id>) sitedeki model sayfasına (#m-<id>) çevrilir.
{ const pm = location.pathname.match(/^\/m\/([a-z0-9-]+)\/?$/); if (pm) history.replaceState(null, '', '/' + (location.hash || '#m-' + pm[1])); }
// Site content lives in data/settings.json and data/models.json (edited from /admin).
const getJSON = u => fetch(u, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
const [S0, M0] = await Promise.all([getJSON('data/settings.json'), getJSON('data/models.json')]);
const S = S0 || {};
const slugify = s => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const src = p => encodeURI(String(p || '').replace(/^\/+/, ''));
const list = v => (Array.isArray(v) ? v : v ? [v] : []).filter(Boolean);
const seen = new Set();
const M = (Array.isArray(M0) ? M0 : []).filter(m => m && m.name && !m.hidden).map(m => {
  let id = slugify(m.id) || slugify(m.name) || 'model';
  while (seen.has(id)) id += '-2';
  seen.add(id);
  return { ...m, id, photos: list(m.photos), polaroids: list(m.polaroids), videos: list(m.videos).filter(v => v && v.file) };
});
const view = document.getElementById('view');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const igUrl = h => 'https://www.instagram.com/' + encodeURIComponent(String(h || '').replace(/^@/, '')) + '/';

const T = {
  tr: {
    'nav.mainboard':'Mainboard','nav.women':'Kadın','nav.men':'Erkek','nav.insta':'Instagram','nav.about':'Hakkımızda','nav.contact':'İletişim',
    top:'↑ Yukarı', latest:'Instagram’dan son paylaşımlar', viewPost:'Gönderiyi aç', followBtn:'Instagram’da takip et', follow:'Bizi Instagram’da takip edin', empty:'Bu kategoride henüz model yok.',
    sample:'Görseller ve model bilgileri örnektir.',
    height:'Boy', bust:'Göğüs', chest:'Göğüs', waist:'Bel', hips:'Kalça', shoes:'Ayakkabı', hair:'Saç', eyes:'Göz',
    back:'← Tüm modeller', prev:'Önceki', next:'Sonraki', book:'Bu modeli rezerve edin', portfolio:'Portfolyo', polaroids:'Polaroidler', videos:'Videolar', dress:'Beden', cup:'Kupa', measurements:'Ölçüler', close:'Kapat', dlAll:'Tüm fotoğrafları indir', dlPrep:'Hazırlanıyor', dlFail:'İndirilemedi, tekrar deneyin',
    'intro.women':'Kadın modellerimiz', 'intro.men':'Erkek modellerimiz', 'intro.insta':'Instagram’daki son paylaşımlarımız', igEmpty:'Henüz gönderi eklenmedi.',
    'about.title':'Hakkımızda',
    'about.body':`<p>Glow Models Management, İstanbul merkezli bir model ajansıdır. Moda, reklam, katalog ve dijital projeler için kadın ve erkek modelleri temsil eder; markalarla doğru yüzleri bir araya getirir.</p>
      <h2>Ne yapıyoruz</h2><ul><li>Moda çekimleri, defileler ve kampanyalar için model temini</li><li>Reklam, katalog ve e-ticaret prodüksiyonları</li><li>Yeni yüzlerin keşfi ve kariyer gelişimi</li></ul>
      <h2>Yaklaşımımız</h2><p>Her modelimizle birebir çalışır, kariyerini uzun vadeli planlarız. Müşterilerimize hızlı, şeffaf ve profesyonel bir süreç sunarız.</p>`,
    'contact.title':'İletişim', 'contact.intro':'Rezervasyon, iş birliği ve model başvuruları için bize ulaşın.',
    email:'E-posta', phone:'Telefon', address:'Adres', whatsapp:'WhatsApp ile yazın', bookers:'Booker’larımız', 'intro.apply':'Model ol', 'intro.scroll':'Keşfet'
  },
  en: {
    'nav.mainboard':'Mainboard','nav.women':'Women','nav.men':'Men','nav.insta':'Instagram','nav.about':'About','nav.contact':'Contact',
    top:'↑ Back to top', latest:'Latest on Instagram', viewPost:'View post', followBtn:'Follow on Instagram', follow:'Follow us on Instagram', empty:'No models in this category yet.',
    sample:'Images and model details are samples.',
    height:'Height', bust:'Bust', chest:'Chest', waist:'Waist', hips:'Hips', shoes:'Shoes', hair:'Hair', eyes:'Eyes',
    back:'← All models', prev:'Previous', next:'Next', book:'Book this model', portfolio:'Portfolio', polaroids:'Polaroids', videos:'Videos', dress:'Dress', cup:'Cup', measurements:'Measurements', close:'Close', dlAll:'Download all photos', dlPrep:'Preparing', dlFail:'Download failed, try again',
    'intro.women':'Our women', 'intro.men':'Our men', 'intro.insta':'Our latest posts on Instagram', igEmpty:'No posts added yet.',
    'about.title':'About',
    'about.body':`<p>Glow Models Management is a model agency based in Istanbul. We represent women and men for fashion, advertising, catalogue and digital work, matching brands with the right faces.</p>
      <h2>What we do</h2><ul><li>Models for editorials, runway and campaigns</li><li>Advertising, catalogue and e-commerce productions</li><li>Scouting and developing new faces</li></ul>
      <h2>Our approach</h2><p>We work one-to-one with every model and plan careers for the long term. Clients get a fast, transparent and professional process.</p>`,
    'contact.title':'Contact', 'contact.intro':'Get in touch for bookings, collaborations and model applications.',
    email:'Email', phone:'Phone', address:'Address', whatsapp:'Message on WhatsApp', bookers:'Our bookers', 'intro.apply':'Become a model', 'intro.scroll':'Discover'
  }
};
// hair/eye colour translations for EN
const VAL_EN = {'Koyu sarı':'Dark blonde','Kahverengi':'Brown','Siyah':'Black','Sarı':'Blonde','Kızıl':'Red','Ela':'Hazel','Kahve':'Brown','Yeşil':'Green','Mavi':'Blue','Gri':'Grey','Kumral':'Light brown','Açık sarı':'Light blonde','Koyu kahverengi':'Dark brown','Koyu kahve':'Dark brown','Mavi-yeşil':'Blue-green','Yeşil-kahve':'Green-brown'};

let lang = 'en';
try { lang = localStorage.getItem('glow-lang') || 'en'; } catch (e) {}
const t = k => (T[lang] && T[lang][k]) ?? T.en[k] ?? k;
const val = v => lang === 'en' ? (VAL_EN[v] || v) : v;

const CATS = { women: 'intro.women', men: 'intro.men' };
const NAV = { women: 'nav.women', men: 'nav.men' };
const ig = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>';
const photo = (m, n) => src(m.photos[n - 1]);
const pola = (m, n) => src(m.polaroids[n - 1]);
const nPhotos = m => m.photos.length;
const nPolas = m => m.polaroids.length;
const nVids = m => m.videos.length;
const vid = (m, n, ext) => src(ext === 'mp4' ? m.videos[n - 1].file : m.videos[n - 1].poster);
// cm → inches (nearest ½), height → feet'inches"
const inch = cm => Math.round(cm / 2.54 * 2) / 2 + '"';
const feet = cm => { const i = Math.round(cm / 2.54 * 2) / 2; return `${Math.floor(i / 12)}'${i % 12}"`; };

function card(m) {
  const second = nPhotos(m) > 1 ? `<img src="${photo(m, 2)}" alt="" loading="lazy">` : '';
  return `<li class="card"><a href="#m-${esc(m.id)}">
    <div class="ph">${nPhotos(m) ? `<img src="${photo(m, 1)}" alt="${esc(m.name)}" loading="lazy">` : ''}${second}
      <div class="tag" lang="en"><span>${esc(m.name)}</span><small>${esc(m.height)}</small></div></div></a></li>`;
}

function board(cat) {
  const list = cat ? M.filter(m => m.category === cat) : M;
  const title = cat ? t(NAV[cat]) : 'Mainboard';
  const sub = cat ? `<p>${esc(t(CATS[cat]))}</p>` : '';
  return `<section class="band"><div class="head"><h1${cat ? '' : ' lang="en"'}>${esc(title)}</h1>${sub}
    <a class="ig-line" href="${igUrl(S.instagram)}" target="_blank" rel="noopener">${ig}@${esc(S.instagram)}</a></div>
    ${list.length ? `<ul class="board">${list.map(card).join('')}</ul>` : `<p class="empty">${esc(t('empty'))}</p>`}</section>`;
}

function modelPage(m) {
  const female = !(m.category === 'men' || m.chest);
  const rows = [
    ['height', m.height, v => `${v} cm`, feet],
    [female ? 'bust' : 'chest', female ? m.bust : m.chest, v => `${v} cm`, inch],
    ['waist', m.waist, v => `${v} cm`, inch],
    ['hips', m.hips, v => `${v} cm`, inch],
    ['cup', m.cup, v => v, null],
    ['dress', m.dress, v => v, null],
    ['shoes', m.shoes, v => `${v} EU`, null],
    ['hair', m.hair, v => val(v), null],
    ['eyes', m.eyes, v => val(v), null]
  ].filter(r => r[1] != null && r[1] !== '');
  const line = rows.map(([k, v, f, conv]) => `<div><dt>${esc(t(k))}</dt><dd>${esc(f(v))}${conv && typeof v === 'number' ? `<small>${esc(conv(v))}</small>` : ''}</dd></div>`).join('');
  const handle = String(m.instagram || '').replace(/^@/, '').trim();
  const mail = `mailto:${S.email}?subject=${encodeURIComponent('Booking: ' + m.name)}`;
  const nP = nPhotos(m), nQ = nPolas(m), nV = nVids(m);
  const vids = Array.from({ length: nV }, (_, i) => `<figure class="vid"><video src="${vid(m, i + 1, 'mp4')}"${m.videos[i].poster ? ` poster="${vid(m, i + 1, 'jpg')}"` : ''} controls playsinline preload="none"></video></figure>`).join('');
  const port = Array.from({ length: nP }, (_, i) => `<button type="button" class="pf" data-lb="p" data-i="${i}" aria-label="${esc(m.name)} ${i + 1}"><img src="${photo(m, i + 1)}" alt="${esc(m.name)} ${i + 1}" ${i > 2 ? 'loading="lazy"' : ''}></button>`).join('');
  const polas = Array.from({ length: nQ }, (_, i) => `<button type="button" class="pola" data-lb="q" data-i="${i}" aria-label="Polaroid ${i + 1}"><img src="${pola(m, i + 1)}" alt="${esc(m.name)} polaroid ${i + 1}" loading="lazy"><span lang="en">${esc(m.name)} · Nº${i + 1}</span></button>`).join('');
  const links = [
    `<button type="button" role="tab" aria-selected="true" data-tab="p">${esc(t('portfolio'))}</button>`,
    nQ ? `<button type="button" role="tab" aria-selected="false" data-tab="q">${esc(t('polaroids'))}</button>` : '',
    nV ? `<button type="button" role="tab" aria-selected="false" data-tab="v">${esc(t('videos'))}</button>` : '',
    handle ? `<a href="${igUrl(handle)}" target="_blank" rel="noopener" class="mi">${ig}@${esc(handle)}</a>` : '',
    `<a href="${esc(mail)}">${esc(t('book'))}</a>`,
    `<button type="button" class="dl" data-dl="${esc(m.id)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg><span>${esc(t('dlAll'))}</span></button>`
  ].filter(Boolean).join('<span class="dot" aria-hidden="true">·</span>');
  const peers = M.filter(x => x.category === m.category);
  const i = peers.indexOf(m);
  const prev = peers[(i - 1 + peers.length) % peers.length], next = peers[(i + 1) % peers.length];
  const catLabel = NAV[m.category] ? t(NAV[m.category]) : '';
  return `<section class="band model">
    <nav class="crumb"><a href="#${esc(m.category)}">${esc(catLabel)}</a><span>/</span><span lang="en">${esc(m.name)}</span></nav>
    <header class="mhero">
      <h1 lang="en">${esc(m.name)}</h1>
      ${rows.length ? `<dl class="mline">${line}</dl>` : ''}
      <div class="mlinks" role="tablist">${links}</div>
    </header>
    <div class="pane" data-pane="p"><div class="pgrid${nP < 3 ? ' few' : ''}">${port}</div></div>
    ${nQ ? `<div class="pane" data-pane="q" hidden><div class="qgrid">${polas}</div></div>` : ''}
    ${nV ? `<div class="pane" data-pane="v" hidden><div class="vgrid">${vids}</div></div>` : ''}
    <div class="mnav"><a href="#m-${esc(prev.id)}"><small>${esc(t('prev'))}</small><span lang="en">${esc(prev.name)}</span></a>
      <a href="#${esc(m.category)}" class="mall">${esc(t('back'))}</a>
      <a href="#m-${esc(next.id)}" class="r"><small>${esc(t('next'))}</small><span lang="en">${esc(next.name)}</span></a></div>
  </section>`;
}

// Instagram: official embeds (free, no login). Inside a sandboxed preview frame they can't load, so show link tiles instead.
const framed = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
function igSection(page) {
  const posts = (S.instagramPosts || []).map(u => String(u).match(/instagram\.com\/(?:[^/]+\/)?(p|reel)\/([A-Za-z0-9_-]+)/)).filter(Boolean).slice(0, page ? 9 : 6);
  if (!posts.length && !page) return '';
  const tile = ([, kind, code]) => {
    const url = `https://www.instagram.com/${kind}/${code}/`;
    return framed
      ? `<li><a class="igtile" href="${url}" target="_blank" rel="noopener">${ig}<span>${esc(t('viewPost'))}</span><small>${kind === 'reel' ? 'Reel' : 'Post'}</small></a></li>`
      : `<li><iframe class="igframe" src="${url}embed/" loading="lazy" title="Instagram ${kind}" scrolling="no" allowtransparency="true"></iframe></li>`;
  };
  return `<section class="band igsec${page ? ' igpage' : ''}"><div class="head">${page ? `<h1 lang="en">Instagram</h1><p>${esc(t('intro.insta'))}</p>` : `<h2>${esc(t('latest'))}</h2>`}
    <a class="ig-line" href="${igUrl(S.instagram)}" target="_blank" rel="noopener">${ig}@${esc(S.instagram)}</a></div>
    ${posts.length ? `<ul class="igs">${posts.map(tile).join('')}</ul>` : `<p class="empty">${esc(t('igEmpty'))}</p>`}
    <p style="text-align:center"><a class="btn" href="${igUrl(S.instagram)}" target="_blank" rel="noopener">${esc(t('followBtn'))}</a></p></section>`;
}

function textPage(title, body, extra = '') {
  return `<section class="band"><div class="head"><h1>${esc(t(title))}</h1></div><div class="prose">${t(body)}${extra}</div></section>`;
}

function bookersBlock() {
  const list = (Array.isArray(S.bookers) ? S.bookers : []).filter(b => b && (b.name || b.phone || b.email || b.whatsapp));
  if (!list.length) return '';
  const card = b => {
    const wa = String(b.whatsapp || '').replace(/\D/g, '');
    return `<div>${b.section ? `<p class="sec" lang="en">${esc(b.section)}</p>` : ''}${b.name ? `<h2 lang="en">${esc(b.name)}</h2>` : ''}${b.title ? `<p class="role">${esc(b.title)}</p>` : ''}
      ${b.phone ? `<a href="tel:${esc(String(b.phone).replace(/\s/g, ''))}">${esc(b.phone)}</a>` : ''}
      ${b.email ? `<a href="mailto:${esc(b.email)}">${esc(b.email)}</a>` : ''}
      ${wa ? `<a class="wa" href="https://wa.me/${wa}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</div>`;
  };
  return `${list.some(b => b.section) ? '' : `<h2 class="bk-title">${esc(t('bookers'))}</h2>`}<div class="contact bookers">${list.map(card).join('')}</div>`;
}

function contactPage() {
  const wa = S.whatsapp ? `<a class="btn" href="https://wa.me/${encodeURIComponent(S.whatsapp)}" target="_blank" rel="noopener">${esc(t('whatsapp'))}</a>` : '';
  return `<section class="band"><div class="head"><h1>${esc(t('contact.title'))}</h1><p>${esc(t('contact.intro'))}</p></div>
    <div class="contact">
      <div><h2>${esc(t('email'))}</h2><a href="mailto:${esc(S.email)}">${esc(S.email)}</a></div>
      <div><h2>${esc(t('phone'))}</h2><a href="tel:${esc(String(S.phone).replace(/\s/g, ''))}">${esc(S.phone)}</a></div>
      <div><h2>Instagram</h2><a href="${igUrl(S.instagram)}" target="_blank" rel="noopener">@${esc(S.instagram)}</a></div>
    </div>
    ${bookersBlock()}
    <div class="prose" style="text-align:center;margin-top:24px">${S.address ? `<h2 style="font-size:13px;letter-spacing:.24em;color:var(--mute);font-weight:400">${esc(t('address'))}</h2><p>${esc(S.address)}</p>` : ''}${wa}</div></section>`;
}

function render() {
  const raw = decodeURIComponent(location.hash.slice(1));
  const h = raw === 'mainboard' ? '' : raw;
  document.body.classList.toggle('home', !raw);
  let html, route = h || 'mainboard';
  if (!h) html = board(null) + igSection();
  else if (CATS[h]) html = board(h);
  else if (h === 'instagram') html = igSection(true);
  else if (h === 'about') html = textPage('about.title', 'about.body');
  else if (h === 'contact') html = contactPage();
  else if (h.startsWith('m-') && M.find(m => m.id === h.slice(2))) { const m = M.find(m => m.id === h.slice(2)); html = modelPage(m); route = m.category; }
  else { html = board(null); route = 'mainboard'; }
  view.innerHTML = html;
  document.querySelectorAll('nav.menu a').forEach(a => a.dataset.route === route ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  menu.classList.remove('open'); burger.setAttribute('aria-expanded', 'false');
  const named = h.startsWith('m-') ? M.find(m => m.id === h.slice(2))?.name : null;
  document.title = (named ? named + ' — ' : '') + 'Glow Models Management';
}

function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-t]').forEach(el => el.textContent = t(el.dataset.t));
  document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  render();
}

const menu = document.getElementById('menu'), burger = document.querySelector('.burger');
burger.addEventListener('click', () => { const o = menu.classList.toggle('open'); burger.setAttribute('aria-expanded', String(o)); });
document.querySelectorAll('.lang button').forEach(b => b.addEventListener('click', () => { lang = b.dataset.lang; try { localStorage.setItem('glow-lang', lang); } catch (e) {} applyLang(); }));
document.querySelector('.totop').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
view.addEventListener('click', e => {
  const tab = e.target.closest('[data-tab]');
  if (tab) {
    view.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b === tab)));
    view.querySelectorAll('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== tab.dataset.tab);
    view.querySelectorAll('video').forEach(v => v.pause());
    return;
  }
  const dl = e.target.closest('[data-dl]');
  if (dl) { downloadAll(dl); return; }
  const im = e.target.closest('[data-lb]');
  if (im) openLb(im.dataset.lb, Number(im.dataset.i));
});

// "Download all photos": builds a ZIP (no compression — JPEG/WebP are already compressed) in the browser.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, 0, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true);
    h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(h, name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, 0, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true);
    c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(c, name);
    off += 30 + name.length + size;
  }
  const cSize = central.reduce((a, x) => a + x.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cSize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e], { type: 'application/zip' });
}
async function downloadAll(btn) {
  const m = M.find(x => x.id === btn.dataset.dl); if (!m || btn.disabled) return;
  const label = btn.querySelector('span'), pad = (i, n) => String(i + 1).padStart(String(n).length < 2 ? 2 : String(n).length, '0');
  const ext = p => (String(p).match(/\.(\w{2,5})(?:[?#]|$)/) || [, 'jpg'])[1].toLowerCase();
  const jobs = [
    ...m.photos.map((p, i) => ({ url: src(p), name: `${pad(i, m.photos.length)}.${ext(p)}` })),
    ...m.polaroids.map((p, i) => ({ url: src(p), name: `polaroids/${pad(i, m.polaroids.length)}.${ext(p)}` }))
  ];
  btn.disabled = true; let done = 0;
  try {
    const files = new Array(jobs.length); let next = 0;
    const worker = async () => { while (next < jobs.length) { const j = next++; const r = await fetch(jobs[j].url); if (!r.ok) throw new Error(r.status); files[j] = { name: jobs[j].name, data: new Uint8Array(await r.arrayBuffer()) }; label.textContent = `${t('dlPrep')} ${++done}/${jobs.length}`; } };
    await Promise.all(Array.from({ length: Math.min(6, jobs.length) }, worker));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(makeZip(files));
    a.download = `${m.name.replace(/[\\/:*?"<>|]+/g, '').trim() || m.id} - Glow Models.zip`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    label.textContent = t('dlAll');
  } catch (err) {
    label.textContent = t('dlFail');
  } finally { btn.disabled = false; }
}

// lightbox
const lb = document.createElement('div');
lb.className = 'lb'; lb.hidden = true; lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true');
lb.innerHTML = '<button type="button" class="lbx" data-x aria-label="Close">×</button><button type="button" class="lbn l" data-d="-1" aria-label="Previous">←</button><figure><img alt=""><figcaption></figcaption></figure><button type="button" class="lbn r" data-d="1" aria-label="Next">→</button>';
document.body.appendChild(lb);
let lbSet = [], lbI = 0;
function showLb() { const img = lbSet[lbI]; lb.querySelector('img').src = img.src; lb.querySelector('img').alt = img.alt; lb.querySelector('figcaption').textContent = `${lbI + 1} / ${lbSet.length}`; }
function openLb(kind, i) { lbSet = [...view.querySelectorAll(`[data-lb="${kind}"] img`)]; if (!lbSet.length) return; lbI = i; showLb(); lb.hidden = false; document.body.style.overflow = 'hidden'; lb.querySelector('[data-x]').focus(); }
function closeLb() { lb.hidden = true; document.body.style.overflow = ''; }
function stepLb(d) { lbI = (lbI + d + lbSet.length) % lbSet.length; showLb(); }
lb.addEventListener('click', e => { if (e.target.closest('[data-x]') || e.target === lb) closeLb(); const d = e.target.closest('[data-d]'); if (d) stepLb(Number(d.dataset.d)); });
document.addEventListener('keydown', e => {
  if (lb.hidden) return;
  if (e.key === 'Escape') closeLb(); else if (e.key === 'ArrowRight') stepLb(1); else if (e.key === 'ArrowLeft') stepLb(-1);
});
window.addEventListener('hashchange', () => {
  closeLb(); render();
  // "Mainboard" from the intro: jump straight past the cover to the board
  if (location.hash === '#mainboard') document.querySelector('.top').scrollIntoView(); else window.scrollTo(0, 0);
});
// intro (cover): background is editable from the panel (Ajans bilgileri → Açılış görseli)
if (S.heroImage) document.getElementById('introBg').src = src(S.heroImage);
document.getElementById('introIg').href = igUrl(S.instagram);
document.getElementById('introApply').href = 'mailto:' + (S.email || '') + '?subject=' + encodeURIComponent('Model application');
document.querySelector('.intro-down').addEventListener('click', () => document.querySelector('.top').scrollIntoView({ behavior: 'smooth' }));

document.getElementById('igTop').href = igUrl(S.instagram);
document.getElementById('igFoot').href = igUrl(S.instagram);
const mf = document.getElementById('mailFoot'); mf.href = 'mailto:' + (S.email || ''); mf.textContent = S.email || '';
document.getElementById('year').textContent = new Date().getFullYear();
applyLang();

})();
