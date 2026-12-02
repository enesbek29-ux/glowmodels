// GLOW MODELS — Cloudflare Worker
// Siteyi (statik dosyalar) yayınlar ve yönetim panelinin (/admin) sunucu tarafını çalıştırır.
//
// Panel, kullanıcı adı + şifre ile girilir. Kaydedilen her değişiklik, sunucuda saklanan
// GitHub anahtarıyla bu depoya tek bir commit olarak yazılır; Cloudflare siteyi 1–2 dakikada yeniden yayınlar.
//
// Cloudflare > Workers & Pages > glowmodels > Settings > Variables and Secrets (hepsi "Secret"):
//   ADMIN_PASSWORD   panel şifresi (en az 10 karakter)
//   GITHUB_TOKEN     yalnızca bu depoya "Contents: Read and write" izni olan GitHub anahtarı
//   ADMIN_USER       (isteğe bağlı) panel kullanıcı adı, varsayılan: admin
//   GITHUB_REPO      (isteğe bağlı) varsayılan: enesbek29-ux/glowmodels
//   GITHUB_BRANCH    (isteğe bağlı) varsayılan: main

const SESSION_HOURS = 24 * 14;
const MAX_UPLOAD = 25 * 1024 * 1024; // Cloudflare tek dosya sınırı
const FILE_RE = /^images\/[a-z0-9][a-z0-9/_-]*\.(webp|jpe?g|png|mp4|webm|mov)$/;
const COOKIE = 'glow-admin';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return seo(request, env, url);
    try {
      return await api(request, env, url);
    } catch (e) {
      const status = e.status || 500;
      return json({ error: e.expose ? e.message : 'Sunucu hatası. Biraz sonra tekrar deneyin.' }, status);
    }
  },
};

async function api(request, env, url) {
  const p = url.pathname, m = request.method;
  if (p === '/api/login' && m === 'POST') return login(request, env);
  if (p === '/api/logout' && m === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
  if (p === '/api/me' && m === 'GET') return json({ user: await session(request, env) });

  // Bundan sonrası giriş ister
  const user = await session(request, env);
  if (!user) return json({ error: 'Oturum süresi doldu, tekrar giriş yapın.' }, 401);
  if (m !== 'GET' && request.headers.get('X-Glow-Admin') !== '1') return json({ error: 'Geçersiz istek.' }, 403);
  if (!env.GITHUB_TOKEN) return json({ error: 'GITHUB_TOKEN Cloudflare ayarlarına eklenmemiş.' }, 500);

  if (p === '/api/data' && m === 'GET') return getData(env);
  if (p === '/api/file' && m === 'GET') return getFile(env, url.searchParams.get('path') || '');
  if (p === '/api/upload' && m === 'POST') return upload(request, env);
  if (p === '/api/save' && m === 'POST') return save(request, env, user);
  return json({ error: 'Bulunamadı' }, 404);
}

// ---------- Google / arama motorları ----------
// /sitemap.xml   site haritası: ana sayfa + gizli olmayan her model, models.json'dan her istekte üretilir
// /m/<id>        her modelin Google'ın okuyabileceği kendi adresi (başlık, açıklama, paylaşım görseli)
// /              ana sayfaya ajans bilgileri (yapılandırılmış veri) eklenir

const SITE_NAME = 'Glow Models Management';

async function seo(request, env, url) {
  const p = url.pathname;
  // www.glowmodelsmgmt.com ile glowmodelsmgmt.com aynı siteyi gösteriyor; Google tek adres görsün diye www'den yönlendir.
  if (url.hostname.startsWith('www.')) {
    url.hostname = url.hostname.slice(4);
    return Response.redirect(url.href, 301);
  }
  if (p === '/sitemap.xml') return sitemap(env, url);
  if (p === '/' || p === '/index.html') return page(request, env, url, null);
  const m = p.match(/^\/m\/([a-z0-9-]+)\/?$/);
  if (m) return page(request, env, url, m[1]);
  return env.ASSETS.fetch(request);
}

async function assetJson(env, url, path) {
  const res = await env.ASSETS.fetch(new Request(new URL(path, url.origin)));
  return res.ok ? res.json().catch(() => null) : null;
}

async function visibleModels(env, url) {
  const list = await assetJson(env, url, '/data/models.json');
  return (Array.isArray(list) ? list : []).filter(m => m && m.name && m.id && !m.hidden);
}

const xmlEsc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const abs = (url, path) => new URL(encodeURI(String(path || '').replace(/^\/*/, '/')), url.origin).href;

async function sitemap(env, url) {
  const models = await visibleModels(env, url);
  const entry = (loc, img) => `  <url><loc>${xmlEsc(loc)}</loc>${img ? `<image:image><image:loc>${xmlEsc(img)}</image:loc></image:image>` : ''}</url>`;
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    entry(`${url.origin}/`),
    ...models.map(m => entry(`${url.origin}/m/${m.id}`, m.photos && m.photos[0] ? abs(url, m.photos[0]) : '')),
    '</urlset>',
  ].join('\n');
  return new Response(body + '\n', { headers: { 'Content-Type': 'application/xml;charset=UTF-8', 'Cache-Control': 'public, max-age=3600' } });
}

function modelDescription(m) {
  const cat = m.category === 'men' ? 'Male model' : 'Model';
  const parts = [];
  if (m.height) parts.push(`height ${m.height} cm`);
  const meas = [m.bust || m.chest, m.waist, m.hips].filter(Boolean);
  if (meas.length === 3) parts.push(`measurements ${meas.join('-')}`);
  return `${m.name}. ${cat} represented by ${SITE_NAME}, Istanbul.${parts.length ? ' ' + parts.join(', ').replace(/^./, c => c.toUpperCase()) + '.' : ''} Portfolio, polaroids and booking.`;
}

async function page(request, env, url, id) {
  const res = await env.ASSETS.fetch(new Request(new URL('/', url.origin))); // koşulsuz istek: 304 dönmesin
  if (!res.ok || !(res.headers.get('Content-Type') || '').includes('text/html')) return res;
  let html = await res.text();
  const head = [];
  let title = SITE_NAME, desc = null, image = null, canonical = `${url.origin}/`;

  if (id) {
    const m = (await visibleModels(env, url)).find(x => x.id === id);
    if (!m) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain;charset=UTF-8' } });
    title = `${m.name} — ${SITE_NAME}`;
    desc = modelDescription(m);
    image = m.photos && m.photos[0] ? abs(url, m.photos[0]) : null;
    canonical = `${url.origin}/m/${m.id}`;
    head.push('<base href="/">');
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${xmlEsc(title)}</title>`)
               .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${xmlEsc(desc)}">`);
  } else {
    const s = (await assetJson(env, url, '/data/settings.json')) || {};
    image = abs(url, s.heroImage || 'images/hero.jpg');
    const org = {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: s.agencyName || SITE_NAME,
      url: `${url.origin}/`,
      logo: abs(url, 'images/logo.png'),
      ...(s.email ? { email: s.email } : {}),
      ...(s.phone ? { telephone: s.phone } : {}),
      ...(s.address ? { address: { '@type': 'PostalAddress', streetAddress: s.address, addressLocality: 'İstanbul', addressCountry: 'TR' } } : {}),
      ...(s.instagram ? { sameAs: [`https://www.instagram.com/${String(s.instagram).replace(/^@/, '')}/`] } : {}),
    };
    head.push(`<script type="application/ld+json">${JSON.stringify(org).replace(/</g, '\\u003c')}</script>`);
  }
  if (!desc) desc = (html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || '';
  else desc = xmlEsc(desc);

  head.push(
    `<link rel="canonical" href="${xmlEsc(canonical)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:title" content="${xmlEsc(title)}">`,
    `<meta property="og:description" content="${desc}">`,
    `<meta property="og:url" content="${xmlEsc(canonical)}">`,
    ...(image ? [`<meta property="og:image" content="${xmlEsc(image)}">`, '<meta name="twitter:card" content="summary_large_image">'] : []),
  );
  html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + head.join('\n'));
  const headers = new Headers(res.headers);
  headers.delete('Content-Length'); headers.delete('ETag');
  return new Response(html, { status: 200, headers });
}

// ---------- giriş ----------

async function login(request, env) {
  if (!env.ADMIN_PASSWORD) return json({ error: 'Panel şifresi (ADMIN_PASSWORD) Cloudflare ayarlarına eklenmemiş.' }, 500);
  const body = await request.json().catch(() => ({}));
  const user = String(body.user || '').trim().toLowerCase();
  const okUser = await safeEqual(user, String(env.ADMIN_USER || 'admin').trim().toLowerCase());
  const okPass = await safeEqual(String(body.password || ''), String(env.ADMIN_PASSWORD));
  if (!okUser || !okPass) {
    await new Promise(r => setTimeout(r, 1200)); // tahmin denemelerini yavaşlatır
    return json({ error: 'Kullanıcı adı veya şifre hatalı.' }, 401);
  }
  const exp = Date.now() + SESSION_HOURS * 3600e3;
  const payload = `${b64url(user)}.${exp}`;
  const token = `${payload}.${await sign(env, payload)}`;
  return json({ user }, 200, { 'Set-Cookie': cookie(token, SESSION_HOURS * 3600) });
}

async function session(request, env) {
  if (!env.ADMIN_PASSWORD) return null;
  const c = (request.headers.get('Cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!c) return null;
  const [u, exp, sig] = c[1].split('.');
  if (!u || !exp || !sig || Number(exp) < Date.now()) return null;
  if (!(await safeEqual(sig, await sign(env, `${u}.${exp}`)))) return null;
  try { return atob(u.replace(/-/g, '+').replace(/_/g, '/')); } catch { return null; }
}

// Şifre veya GitHub anahtarı değişince tüm açık oturumlar geçersiz olur.
async function sign(env, data) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(`glow|${env.ADMIN_PASSWORD}|${env.GITHUB_TOKEN || ''}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return b64url(String.fromCharCode(...new Uint8Array(sig)));
}

async function safeEqual(a, b) {
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

const b64url = s => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const cookie = (v, age) => `${COOKIE}=${v}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=${age}`;

// ---------- GitHub ----------

const repo = env => env.GITHUB_REPO || 'enesbek29-ux/glowmodels';
const branch = env => env.GITHUB_BRANCH || 'main';

async function gh(env, path, init = {}) {
  const res = await fetch(`https://api.github.com/repos/${repo(env)}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'glowmodels-admin',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(res.status === 401 || res.status === 403
      ? 'GitHub anahtarı geçersiz, süresi dolmuş veya yetkisi yok (GITHUB_TOKEN).'
      : `GitHub hatası (${res.status}). ${text.slice(0, 200)}`);
    err.status = 502; err.expose = true; err.ghStatus = res.status;
    throw err;
  }
  return res;
}

async function readJsonFile(env, path, ref) {
  const r = await (await gh(env, `/contents/${path}?ref=${encodeURIComponent(ref)}`)).json();
  const bytes = Uint8Array.from(atob(r.content.replace(/\n/g, '')), c => c.charCodeAt(0));
  return { sha: r.sha, data: JSON.parse(new TextDecoder().decode(bytes)) };
}

async function headCommit(env) {
  const ref = await (await gh(env, `/git/ref/heads/${branch(env)}`)).json();
  return ref.object.sha;
}

async function getData(env) {
  const head = await headCommit(env);
  const [models, settings] = await Promise.all([
    readJsonFile(env, 'data/models.json', head),
    readJsonFile(env, 'data/settings.json', head),
  ]);
  return json({ models: models.data, modelsSha: models.sha, settings: settings.data, settingsSha: settings.sha }, 200, { 'Cache-Control': 'no-store' });
}

// Yeni yüklenmiş ama site henüz yeniden yayınlanmamışken panelde önizleme için.
async function getFile(env, path) {
  path = path.replace(/^\//, '');
  if (!FILE_RE.test(path) || path.includes('..')) return json({ error: 'Geçersiz dosya' }, 400);
  const res = await gh(env, `/contents/${path}?ref=${branch(env)}`, { headers: { Accept: 'application/vnd.github.raw' } });
  const type = { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' }[path.split('.').pop()];
  return new Response(res.body, { headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=600' } });
}

// Dosya önce GitHub'a "blob" olarak yüklenir; kaydet'e basılınca commit'e eklenir.
async function upload(request, env) {
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > MAX_UPLOAD) return json({ error: 'Dosya 25 MB sınırını aşıyor.' }, 413);
  const buf = new Uint8Array(await request.arrayBuffer());
  if (!buf.length) return json({ error: 'Boş dosya.' }, 400);
  if (buf.length > MAX_UPLOAD) return json({ error: 'Dosya 25 MB sınırını aşıyor.' }, 413);
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  const blob = await (await gh(env, '/git/blobs', { method: 'POST', body: JSON.stringify({ content: btoa(bin), encoding: 'base64' }) })).json();
  return json({ sha: blob.sha });
}

async function save(request, env, user) {
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: 'Geçersiz istek.' }, 400);
  const { models, modelsSha, settings, settingsSha, files = [], message } = body;

  if (models !== undefined && !validModels(models)) return json({ error: 'Model listesi geçersiz.' }, 400);
  if (settings !== undefined && (typeof settings !== 'object' || Array.isArray(settings) || !settings)) return json({ error: 'Ajans bilgileri geçersiz.' }, 400);
  for (const f of files) {
    if (!f || !FILE_RE.test(f.path) || f.path.includes('..') || !/^[0-9a-f]{40}$/.test(f.sha)) return json({ error: 'Geçersiz dosya: ' + (f && f.path) }, 400);
  }

  const head = await headCommit(env);
  const commit = await (await gh(env, `/git/commits/${head}`)).json();

  const tree = [];
  const current = {};
  if (models !== undefined) {
    current.models = await readJsonFile(env, 'data/models.json', head);
    if (modelsSha && current.models.sha !== modelsSha) return conflict();
    tree.push({ path: 'data/models.json', mode: '100644', type: 'blob', content: JSON.stringify(models, null, 2) + '\n' });
  }
  if (settings !== undefined) {
    current.settings = await readJsonFile(env, 'data/settings.json', head);
    if (settingsSha && current.settings.sha !== settingsSha) return conflict();
    tree.push({ path: 'data/settings.json', mode: '100644', type: 'blob', content: JSON.stringify(settings, null, 2) + '\n' });
  }
  for (const f of files) tree.push({ path: f.path, mode: '100644', type: 'blob', sha: f.sha });

  // Artık hiçbir yerde kullanılmayan, panelden kaldırılmış dosyaları depodan sil.
  const before = JSON.stringify([current.models?.data, current.settings?.data]);
  const after = JSON.stringify([models ?? current.models?.data, settings ?? current.settings?.data]);
  const othersRaw = JSON.stringify(models === undefined ? (await readJsonFile(env, 'data/models.json', head)).data
    : settings === undefined ? (await readJsonFile(env, 'data/settings.json', head)).data : null);
  const added = new Set(files.map(f => f.path));
  const refs = s => new Set((s.match(/images\/[a-z0-9][a-z0-9/_-]*\.(?:webp|jpe?g|png|mp4|webm|mov)/g) || []));
  const stillUsed = new Set([...refs(after), ...refs(othersRaw), 'images/logo.png', 'images/favicon.png']);
  for (const path of refs(before)) {
    if (!stillUsed.has(path) && !added.has(path) && path.startsWith('images/models/')) tree.push({ path, mode: '100644', type: 'blob', sha: null });
  }

  const newTree = await (await gh(env, '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: commit.tree.sha, tree }) })).json().catch(() => null);
  if (!newTree) throw Object.assign(new Error('Kaydedilemedi.'), { status: 502, expose: true });
  const msg = `Panel: ${String(message || 'güncelleme').slice(0, 120)}`;
  const newCommit = await (await gh(env, '/git/commits', {
    method: 'POST',
    body: JSON.stringify({ message: `${msg}\n\nPanel kullanıcısı: ${user}`, tree: newTree.sha, parents: [head] }),
  })).json();
  try {
    await gh(env, `/git/refs/heads/${branch(env)}`, { method: 'PATCH', body: JSON.stringify({ sha: newCommit.sha, force: false }) });
  } catch (e) {
    if (e.ghStatus === 422) return conflict();
    throw e;
  }

  const fresh = await Promise.all([
    models !== undefined ? readJsonFile(env, 'data/models.json', newCommit.sha) : null,
    settings !== undefined ? readJsonFile(env, 'data/settings.json', newCommit.sha) : null,
  ]);
  return json({ ok: true, modelsSha: fresh[0]?.sha, settingsSha: fresh[1]?.sha });
}

function conflict() {
  return json({ error: 'Bu sırada başka bir değişiklik kaydedilmiş. Sayfayı yenileyip tekrar deneyin.' }, 409);
}

function validModels(list) {
  if (!Array.isArray(list)) return false;
  const ids = new Set();
  for (const m of list) {
    if (!m || typeof m !== 'object' || typeof m.name !== 'string' || !m.name.trim()) return false;
    if (typeof m.id !== 'string' || !/^[a-z0-9-]+$/.test(m.id) || ids.has(m.id)) return false;
    ids.add(m.id);
    if (!Array.isArray(m.photos) || !Array.isArray(m.polaroids) || !Array.isArray(m.videos)) return false;
  }
  return true;
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json;charset=UTF-8', 'Cache-Control': 'no-store', ...headers },
  });
}
