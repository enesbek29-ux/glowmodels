// GLOW MODELS — Cloudflare Worker
// Siteyi (statik dosyalar) yayınlar ve yönetim paneli girişini (GitHub OAuth) yönetir:
//   /api/auth      → kullanıcıyı GitHub giriş sayfasına yönlendirir
//   /api/callback  → GitHub'dan dönen kodu erişim anahtarına çevirip /admin paneline iletir
// Cloudflare > Workers & Pages > glowmodels > Settings > Variables and Secrets:
//   GITHUB_CLIENT_ID ve GITHUB_CLIENT_SECRET (GitHub OAuth App)

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method === 'GET' && pathname === '/api/auth') return handleAuth({ request, env });
    if (request.method === 'GET' && pathname === '/api/callback') return handleCallback({ request, env });
    if (pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    return env.ASSETS.fetch(request);
  },
};

async function handleAuth({ request, env }) {
  const url = new URL(request.url);
  if (url.searchParams.get('provider') !== 'github') {
    return page(url.origin, { error: 'Desteklenmeyen giriş yöntemi.' });
  }
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    return page(url.origin, { error: 'GitHub giriş anahtarları Cloudflare ayarlarına eklenmemiş.', errorCode: 'MISCONFIGURED_CLIENT' });
  }
  const requested = (url.searchParams.get('scope') || '').split(/[\s,]+/).filter(Boolean);
  const scope = requested.length && requested.every(s => ['repo', 'public_repo', 'user', 'read:user'].includes(s)) ? requested.join(',') : 'repo,user';
  const state = crypto.randomUUID().replaceAll('-', '');
  const auth = new URL('https://github.com/login/oauth/authorize');
  auth.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  auth.searchParams.set('scope', scope);
  auth.searchParams.set('state', state);
  auth.searchParams.set('redirect_uri', `${url.origin}/api/callback`);
  return new Response(null, {
    status: 302,
    headers: {
      Location: auth.toString(),
      'Cache-Control': 'no-store',
      'Set-Cookie': `glow-oauth-state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/api; Max-Age=600`,
    },
  });
}

async function handleCallback({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const cookie = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)glow-oauth-state=([0-9a-f]{32})/);
  if (!code || !state) return page(url.origin, { error: 'GitHub girişi tamamlanmadı. Tekrar deneyin.', errorCode: 'AUTH_CODE_REQUEST_FAILED' });
  if (!cookie || cookie[1] !== state) return page(url.origin, { error: 'Güvenlik kontrolü başarısız. Tekrar deneyin.', errorCode: 'CSRF_DETECTED' });

  let data = null;
  try {
    const res = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${url.origin}/api/callback` }),
    });
    data = await res.json();
  } catch (e) { /* aşağıda hata olarak döner */ }
  if (!data || !data.access_token) {
    return page(url.origin, { error: (data && (data.error_description || data.error)) || 'GitHub erişim anahtarı alınamadı.', errorCode: 'TOKEN_REQUEST_FAILED' });
  }
  return page(url.origin, { token: data.access_token });
}

// Giriş penceresinin paneli (aynı alan adındaki /admin) bilgilendirdiği küçük sayfa.
// Mesaj yalnızca sitenin kendi adresine (origin) gönderilir; başka siteler anahtarı alamaz.
function page(origin, { token, error, errorCode }) {
  const provider = 'github';
  const content = error ? { provider, error, errorCode } : { provider, token };
  const message = `authorization:${provider}:${error ? 'error' : 'success'}:${JSON.stringify(content)}`;
  const js = v => JSON.stringify(v).replaceAll('<', '\\u003c');
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Giriş</title></head>
<body style="font:15px system-ui;padding:24px">${error ? 'Giriş yapılamadı: ' + String(error).replace(/[<>&]/g, '') : 'Giriş yapılıyor…'}
<script>
(() => {
  const origin = ${js(origin)}, handshake = ${js('authorizing:' + provider)}, message = ${js(message)};
  window.addEventListener('message', e => {
    if (e.origin !== origin || e.data !== handshake) return;
    window.opener && window.opener.postMessage(message, origin);
  });
  window.opener && window.opener.postMessage(handshake, origin);
})();
</script></body></html>`;
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html;charset=UTF-8',
      'Cache-Control': 'no-store',
      'Set-Cookie': 'glow-oauth-state=; HttpOnly; Secure; SameSite=Lax; Path=/api; Max-Age=0',
    },
  });
}
