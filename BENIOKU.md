# Glow Models Management — Web Sitesi

Sade, hızlı bir statik site. Modeller ve ajans bilgileri **yönetim panelinden** (`siteniz.com/admin`) düzenlenir; dosyalara dokunmanız gerekmez.

## Yönetim paneli (siteniz.com/admin)
1. `siteniz.com/admin` adresini açın → **GitHub ile giriş yap**.
2. **Modeller** bölümünde:
   - **Yeni** ile model ekleyin: ad, kategori, ölçüler, fotoğraflar.
   - Fotoğrafları sürükleyip bırakabilir, birden fazlasını aynı anda seçebilirsiniz. Büyük fotoğraflar otomatik küçültülüp sıkıştırılır.
   - İlk fotoğraf listede kapak olur, fareyle üzerine gelince ikincisi görünür. Fotoğrafların sırasını sürükleyerek değiştirebilirsiniz.
   - **Sırala** ile modellerin sitedeki sırasını değiştirebilirsiniz.
   - **Instagram sayfasında da görünsün** açıksa model Instagram sayfasında da görünür.
   - **Sitede gizle** açıksa model sitede görünmez (silmeden saklamak için).
3. **Ajans bilgileri** bölümünde Instagram, e-posta, telefon, WhatsApp, adres ve ana sayfadaki Instagram gönderileri düzenlenir.
4. **Kaydet**'e basınca site 1–2 dakika içinde kendiliğinden güncellenir.

Videolar MP4 olmalı ve en fazla 25 MB olabilir.

## Klasörler (teknik)
- `index.html` — sitenin tek sayfası (menü, logo, alt bilgi)
- `data/models.json` — model listesi (panel burayı düzenler; sıra = sitedeki sıra)
- `data/settings.json` — ajans bilgileri (panel burayı düzenler)
- `images/models/` — model fotoğraf ve videoları (panelden yüklenenler de buraya gelir)
- `images/logo.png`, `images/favicon.png` — logo
- `admin/` — yönetim paneli (Sveltia CMS) ve ayarları (`admin/config.yml`)
- `worker.js`, `wrangler.jsonc` — Cloudflare Worker: siteyi yayınlar ve panel girişini (GitHub) yönetir
- `css/style.css`, `js/app.js` — tasarım ve çalışma kodu

## Yayın düzeni
Site GitHub deposunda durur, Cloudflare Workers her değişiklikte otomatik yayınlar (`npx wrangler deploy`).
Panel girişi için Cloudflare Worker ayarlarında (Settings > Variables and Secrets) iki gizli değişken gerekir: `GITHUB_CLIENT_ID` ve `GITHUB_CLIENT_SECRET`
(GitHub > Settings > Developer settings > OAuth Apps; geri dönüş adresi: `https://<alan-adı>/api/callback`).
Alan adı değişirse OAuth uygulamasındaki iki adresi yeni alan adıyla güncelleyin.

Not: Site verileri `fetch` ile yüklendiği için `index.html` dosyasına bilgisayardan çift tıklayarak açıldığında modeller görünmez; sitede (veya yerel bir sunucuda) normal çalışır.

## Sayfalar
Mainboard (tüm modeller) · Kadın · Erkek · Instagram · Hakkımızda · İletişim · her model için ayrı sayfa (`#m-<id>`). Türkçe / İngilizce dil seçeneği vardır.
