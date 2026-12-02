var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker.js
var SESSION_HOURS = 24 * 14;
var MAX_UPLOAD = 25 * 1024 * 1024;
var FILE_RE = /^images\/[a-z0-9][a-z0-9/_-]*\.(webp|jpe?g|png|mp4|webm|mov)$/;
var COOKIE = "glow-admin";
var worker_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return seo(request, env, url);
    try {
      return await api(request, env, url);
    } catch (e) {
      const status = e.status || 500;
      return json({ error: e.expose ? e.message : "Sunucu hatas\u0131. Biraz sonra tekrar deneyin." }, status);
    }
  }
};
async function api(request, env, url) {
  const p = url.pathname, m = request.method;
  if (p === "/api/login" && m === "POST") return login(request, env);
  if (p === "/api/logout" && m === "POST") return json({ ok: true }, 200, { "Set-Cookie": cookie("", 0) });
  if (p === "/api/me" && m === "GET") return json({ user: await session(request, env) });
  const user = await session(request, env);
  if (!user) return json({ error: "Oturum s\xFCresi doldu, tekrar giri\u015F yap\u0131n." }, 401);
  if (m !== "GET" && request.headers.get("X-Glow-Admin") !== "1") return json({ error: "Ge\xE7ersiz istek." }, 403);
  if (!env.GITHUB_TOKEN) return json({ error: "GITHUB_TOKEN Cloudflare ayarlar\u0131na eklenmemi\u015F." }, 500);
  if (p === "/api/data" && m === "GET") return getData(env);
  if (p === "/api/file" && m === "GET") return getFile(env, url.searchParams.get("path") || "");
  if (p === "/api/upload" && m === "POST") return upload(request, env);
  if (p === "/api/save" && m === "POST") return save(request, env, user);
  return json({ error: "Bulunamad\u0131" }, 404);
}
__name(api, "api");
var SITE_NAME = "Glow Models Management";
async function seo(request, env, url) {
  const p = url.pathname;
  if (p === "/sitemap.xml") return sitemap(env, url);
  if (p === "/" || p === "/index.html") return page(request, env, url, null);
  const m = p.match(/^\/m\/([a-z0-9-]+)\/?$/);
  if (m) return page(request, env, url, m[1]);
  return env.ASSETS.fetch(request);
}
__name(seo, "seo");
async function assetJson(env, url, path) {
  const res = await env.ASSETS.fetch(new Request(new URL(path, url.origin)));
  return res.ok ? res.json().catch(() => null) : null;
}
__name(assetJson, "assetJson");
async function visibleModels(env, url) {
  const list = await assetJson(env, url, "/data/models.json");
  return (Array.isArray(list) ? list : []).filter((m) => m && m.name && m.id && !m.hidden);
}
__name(visibleModels, "visibleModels");
var xmlEsc = /* @__PURE__ */ __name((v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]), "xmlEsc");
var abs = /* @__PURE__ */ __name((url, path) => new URL(encodeURI(String(path || "").replace(/^\/*/, "/")), url.origin).href, "abs");
async function sitemap(env, url) {
  const models = await visibleModels(env, url);
  const entry = /* @__PURE__ */ __name((loc, img) => `  <url><loc>${xmlEsc(loc)}</loc>${img ? `<image:image><image:loc>${xmlEsc(img)}</image:loc></image:image>` : ""}</url>`, "entry");
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    entry(`${url.origin}/`),
    ...models.map((m) => entry(`${url.origin}/m/${m.id}`, m.photos && m.photos[0] ? abs(url, m.photos[0]) : "")),
    "</urlset>"
  ].join("\n");
  return new Response(body + "\n", { headers: { "Content-Type": "application/xml;charset=UTF-8", "Cache-Control": "public, max-age=3600" } });
}
__name(sitemap, "sitemap");
function modelDescription(m) {
  const cat = m.category === "men" ? "Male model" : "Model";
  const parts = [];
  if (m.height) parts.push(`height ${m.height} cm`);
  const meas = [m.bust || m.chest, m.waist, m.hips].filter(Boolean);
  if (meas.length === 3) parts.push(`measurements ${meas.join("-")}`);
  return `${m.name}. ${cat} represented by ${SITE_NAME}, Istanbul.${parts.length ? " " + parts.join(", ").replace(/^./, (c) => c.toUpperCase()) + "." : ""} Portfolio, polaroids and booking.`;
}
__name(modelDescription, "modelDescription");
async function page(request, env, url, id) {
  const res = await env.ASSETS.fetch(new Request(new URL("/", url.origin)));
  if (!res.ok || !(res.headers.get("Content-Type") || "").includes("text/html")) return res;
  let html = await res.text();
  const head = [];
  let title = SITE_NAME, desc = null, image = null, canonical = `${url.origin}/`;
  if (id) {
    const m = (await visibleModels(env, url)).find((x) => x.id === id);
    if (!m) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain;charset=UTF-8" } });
    title = `${m.name} \u2014 ${SITE_NAME}`;
    desc = modelDescription(m);
    image = m.photos && m.photos[0] ? abs(url, m.photos[0]) : null;
    canonical = `${url.origin}/m/${m.id}`;
    head.push('<base href="/">');
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${xmlEsc(title)}</title>`).replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${xmlEsc(desc)}">`);
  } else {
    const s = await assetJson(env, url, "/data/settings.json") || {};
    image = abs(url, s.heroImage || "images/hero.jpg");
    const org = {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: s.agencyName || SITE_NAME,
      url: `${url.origin}/`,
      logo: abs(url, "images/logo.png"),
      ...s.email ? { email: s.email } : {},
      ...s.phone ? { telephone: s.phone } : {},
      ...s.address ? { address: { "@type": "PostalAddress", streetAddress: s.address, addressLocality: "\u0130stanbul", addressCountry: "TR" } } : {},
      ...s.instagram ? { sameAs: [`https://www.instagram.com/${String(s.instagram).replace(/^@/, "")}/`] } : {}
    };
    head.push(`<script type="application/ld+json">${JSON.stringify(org).replace(/</g, "\\u003c")}<\/script>`);
  }
  if (!desc) desc = (html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || "";
  else desc = xmlEsc(desc);
  head.push(
    `<link rel="canonical" href="${xmlEsc(canonical)}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    `<meta property="og:title" content="${xmlEsc(title)}">`,
    `<meta property="og:description" content="${desc}">`,
    `<meta property="og:url" content="${xmlEsc(canonical)}">`,
    ...image ? [`<meta property="og:image" content="${xmlEsc(image)}">`, '<meta name="twitter:card" content="summary_large_image">'] : []
  );
  html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + head.join("\n"));
  const headers = new Headers(res.headers);
  headers.delete("Content-Length");
  headers.delete("ETag");
  return new Response(html, { status: 200, headers });
}
__name(page, "page");
async function login(request, env) {
  if (!env.ADMIN_PASSWORD) return json({ error: "Panel \u015Fifresi (ADMIN_PASSWORD) Cloudflare ayarlar\u0131na eklenmemi\u015F." }, 500);
  const body = await request.json().catch(() => ({}));
  const user = String(body.user || "").trim().toLowerCase();
  const okUser = await safeEqual(user, String(env.ADMIN_USER || "admin").trim().toLowerCase());
  const okPass = await safeEqual(String(body.password || ""), String(env.ADMIN_PASSWORD));
  if (!okUser || !okPass) {
    await new Promise((r) => setTimeout(r, 1200));
    return json({ error: "Kullan\u0131c\u0131 ad\u0131 veya \u015Fifre hatal\u0131." }, 401);
  }
  const exp = Date.now() + SESSION_HOURS * 36e5;
  const payload = `${b64url(user)}.${exp}`;
  const token = `${payload}.${await sign(env, payload)}`;
  return json({ user }, 200, { "Set-Cookie": cookie(token, SESSION_HOURS * 3600) });
}
__name(login, "login");
async function session(request, env) {
  if (!env.ADMIN_PASSWORD) return null;
  const c = (request.headers.get("Cookie") || "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!c) return null;
  const [u, exp, sig] = c[1].split(".");
  if (!u || !exp || !sig || Number(exp) < Date.now()) return null;
  if (!await safeEqual(sig, await sign(env, `${u}.${exp}`))) return null;
  try {
    return atob(u.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return null;
  }
}
__name(session, "session");
async function sign(env, data) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`glow|${env.ADMIN_PASSWORD}|${env.GITHUB_TOKEN || ""}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return b64url(String.fromCharCode(...new Uint8Array(sig)));
}
__name(sign, "sign");
async function safeEqual(a, b) {
  const h = /* @__PURE__ */ __name(async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), "h");
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
__name(safeEqual, "safeEqual");
var b64url = /* @__PURE__ */ __name((s) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), "b64url");
var cookie = /* @__PURE__ */ __name((v, age) => `${COOKIE}=${v}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=${age}`, "cookie");
var repo = /* @__PURE__ */ __name((env) => env.GITHUB_REPO || "enesbek29-ux/glowmodels", "repo");
var branch = /* @__PURE__ */ __name((env) => env.GITHUB_BRANCH || "main", "branch");
async function gh(env, path, init = {}) {
  const res = await fetch(`https://api.github.com/repos/${repo(env)}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "glowmodels-admin",
      "X-GitHub-Api-Version": "2022-11-28",
      ...init.body ? { "Content-Type": "application/json" } : {},
      ...init.headers || {}
    }
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(res.status === 401 || res.status === 403 ? "GitHub anahtar\u0131 ge\xE7ersiz, s\xFCresi dolmu\u015F veya yetkisi yok (GITHUB_TOKEN)." : `GitHub hatas\u0131 (${res.status}). ${text.slice(0, 200)}`);
    err.status = 502;
    err.expose = true;
    err.ghStatus = res.status;
    throw err;
  }
  return res;
}
__name(gh, "gh");
async function readJsonFile(env, path, ref) {
  const r = await (await gh(env, `/contents/${path}?ref=${encodeURIComponent(ref)}`)).json();
  const bytes = Uint8Array.from(atob(r.content.replace(/\n/g, "")), (c) => c.charCodeAt(0));
  return { sha: r.sha, data: JSON.parse(new TextDecoder().decode(bytes)) };
}
__name(readJsonFile, "readJsonFile");
async function headCommit(env) {
  const ref = await (await gh(env, `/git/ref/heads/${branch(env)}`)).json();
  return ref.object.sha;
}
__name(headCommit, "headCommit");
async function getData(env) {
  const head = await headCommit(env);
  const [models, settings] = await Promise.all([
    readJsonFile(env, "data/models.json", head),
    readJsonFile(env, "data/settings.json", head)
  ]);
  return json({ models: models.data, modelsSha: models.sha, settings: settings.data, settingsSha: settings.sha }, 200, { "Cache-Control": "no-store" });
}
__name(getData, "getData");
async function getFile(env, path) {
  path = path.replace(/^\//, "");
  if (!FILE_RE.test(path) || path.includes("..")) return json({ error: "Ge\xE7ersiz dosya" }, 400);
  const res = await gh(env, `/contents/${path}?ref=${branch(env)}`, { headers: { Accept: "application/vnd.github.raw" } });
  const type = { webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime" }[path.split(".").pop()];
  return new Response(res.body, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=600" } });
}
__name(getFile, "getFile");
async function upload(request, env) {
  const len = Number(request.headers.get("Content-Length") || 0);
  if (len > MAX_UPLOAD) return json({ error: "Dosya 25 MB s\u0131n\u0131r\u0131n\u0131 a\u015F\u0131yor." }, 413);
  const buf = new Uint8Array(await request.arrayBuffer());
  if (!buf.length) return json({ error: "Bo\u015F dosya." }, 400);
  if (buf.length > MAX_UPLOAD) return json({ error: "Dosya 25 MB s\u0131n\u0131r\u0131n\u0131 a\u015F\u0131yor." }, 413);
  let bin = "";
  for (let i = 0; i < buf.length; i += 32768) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 32768));
  const blob = await (await gh(env, "/git/blobs", { method: "POST", body: JSON.stringify({ content: btoa(bin), encoding: "base64" }) })).json();
  return json({ sha: blob.sha });
}
__name(upload, "upload");
async function save(request, env, user) {
  const body = await request.json().catch(() => null);
  if (!body) return json({ error: "Ge\xE7ersiz istek." }, 400);
  const { models, modelsSha, settings, settingsSha, files = [], message } = body;
  if (models !== void 0 && !validModels(models)) return json({ error: "Model listesi ge\xE7ersiz." }, 400);
  if (settings !== void 0 && (typeof settings !== "object" || Array.isArray(settings) || !settings)) return json({ error: "Ajans bilgileri ge\xE7ersiz." }, 400);
  for (const f of files) {
    if (!f || !FILE_RE.test(f.path) || f.path.includes("..") || !/^[0-9a-f]{40}$/.test(f.sha)) return json({ error: "Ge\xE7ersiz dosya: " + (f && f.path) }, 400);
  }
  const head = await headCommit(env);
  const commit = await (await gh(env, `/git/commits/${head}`)).json();
  const tree = [];
  const current = {};
  if (models !== void 0) {
    current.models = await readJsonFile(env, "data/models.json", head);
    if (modelsSha && current.models.sha !== modelsSha) return conflict();
    tree.push({ path: "data/models.json", mode: "100644", type: "blob", content: JSON.stringify(models, null, 2) + "\n" });
  }
  if (settings !== void 0) {
    current.settings = await readJsonFile(env, "data/settings.json", head);
    if (settingsSha && current.settings.sha !== settingsSha) return conflict();
    tree.push({ path: "data/settings.json", mode: "100644", type: "blob", content: JSON.stringify(settings, null, 2) + "\n" });
  }
  for (const f of files) tree.push({ path: f.path, mode: "100644", type: "blob", sha: f.sha });
  const before = JSON.stringify([current.models?.data, current.settings?.data]);
  const after = JSON.stringify([models ?? current.models?.data, settings ?? current.settings?.data]);
  const othersRaw = JSON.stringify(models === void 0 ? (await readJsonFile(env, "data/models.json", head)).data : settings === void 0 ? (await readJsonFile(env, "data/settings.json", head)).data : null);
  const added = new Set(files.map((f) => f.path));
  const refs = /* @__PURE__ */ __name((s) => new Set(s.match(/images\/[a-z0-9][a-z0-9/_-]*\.(?:webp|jpe?g|png|mp4|webm|mov)/g) || []), "refs");
  const stillUsed = /* @__PURE__ */ new Set([...refs(after), ...refs(othersRaw), "images/logo.png", "images/favicon.png"]);
  for (const path of refs(before)) {
    if (!stillUsed.has(path) && !added.has(path) && path.startsWith("images/models/")) tree.push({ path, mode: "100644", type: "blob", sha: null });
  }
  const newTree = await (await gh(env, "/git/trees", { method: "POST", body: JSON.stringify({ base_tree: commit.tree.sha, tree }) })).json().catch(() => null);
  if (!newTree) throw Object.assign(new Error("Kaydedilemedi."), { status: 502, expose: true });
  const msg = `Panel: ${String(message || "g\xFCncelleme").slice(0, 120)}`;
  const newCommit = await (await gh(env, "/git/commits", {
    method: "POST",
    body: JSON.stringify({ message: `${msg}

Panel kullan\u0131c\u0131s\u0131: ${user}`, tree: newTree.sha, parents: [head] })
  })).json();
  try {
    await gh(env, `/git/refs/heads/${branch(env)}`, { method: "PATCH", body: JSON.stringify({ sha: newCommit.sha, force: false }) });
  } catch (e) {
    if (e.ghStatus === 422) return conflict();
    throw e;
  }
  const fresh = await Promise.all([
    models !== void 0 ? readJsonFile(env, "data/models.json", newCommit.sha) : null,
    settings !== void 0 ? readJsonFile(env, "data/settings.json", newCommit.sha) : null
  ]);
  return json({ ok: true, modelsSha: fresh[0]?.sha, settingsSha: fresh[1]?.sha });
}
__name(save, "save");
function conflict() {
  return json({ error: "Bu s\u0131rada ba\u015Fka bir de\u011Fi\u015Fiklik kaydedilmi\u015F. Sayfay\u0131 yenileyip tekrar deneyin." }, 409);
}
__name(conflict, "conflict");
function validModels(list) {
  if (!Array.isArray(list)) return false;
  const ids = /* @__PURE__ */ new Set();
  for (const m of list) {
    if (!m || typeof m !== "object" || typeof m.name !== "string" || !m.name.trim()) return false;
    if (typeof m.id !== "string" || !/^[a-z0-9-]+$/.test(m.id) || ids.has(m.id)) return false;
    ids.add(m.id);
    if (!Array.isArray(m.photos) || !Array.isArray(m.polaroids) || !Array.isArray(m.videos)) return false;
  }
  return true;
}
__name(validModels, "validModels");
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json;charset=UTF-8", "Cache-Control": "no-store", ...headers }
  });
}
__name(json, "json");

// ../../../root/.npm/_npx/c943b712072b77c4/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../../root/.npm/_npx/c943b712072b77c4/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-17XUNS/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = worker_default;

// ../../../root/.npm/_npx/c943b712072b77c4/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-17XUNS/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=worker.js.map
