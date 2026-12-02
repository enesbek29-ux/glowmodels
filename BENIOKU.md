# Glow Models Management — Web Sitesi

Sade, hızlı bir statik site. Modeller ve ajans bilgileri **yönetim panelinden** (`siteniz.com/admin`) düzenlenir; dosyalara dokunmanız gerekmez.

## Yönetim paneli (siteniz.com/admin)
1. `siteniz.com/admin` adresini açın, **kullanıcı adı ve şifre** ile giriş yapın (GitHub hesabı gerekmez).
2. **Modeller** sekmesinde:
   - **+ Yeni model** ile model ekleyin: ad, kategori, ölçüler, fotoğraflar, polaroidler, videolar.
   - Fotoğrafları seçebilir veya sürükleyip bırakabilirsiniz, birden fazlası aynı anda eklenebilir. Fotoğraflar otomatik küçültülüp sıkıştırılır.
   - İlk fotoğraf kapak olur. Fotoğrafların sırasını sürükleyerek değiştirebilirsiniz, × ile kaldırabilirsiniz.
   - **Sırala** ile modellerin sitedeki sırasını sürükleyerek değiştirebilirsiniz.
   - **Sitede gizle** açıksa model sitede görünmez (silmeden saklamak için). **Modeli sil** kalıcı olarak kaldırır.
3. **Ajans bilgileri** sekmesinde Instagram, e-posta, telefon, WhatsApp, adres, açılış görseli, booker'lar ve Instagram gönderi linkleri (Instagram sayfasında ilk 9, ana sayfada ilk 6) düzenlenir.
4. **Kaydet**'e basınca site 1–2 dakika içinde kendiliğinden güncellenir.

Videolar MP4 olmalı ve en fazla 25 MB olabilir.

### Panel kurulumu (bir kez)
Cloudflare > Workers & Pages > glowmodels > Settings > Variables and Secrets bölümüne **Secret** olarak ekleyin:
- `ADMIN_PASSWORD`: panel şifresi (en az 10 karakter, tahmin edilmesi zor bir şifre)
- `ADMIN_USER`: (isteğe bağlı) kullanıcı adı, eklenmezse `admin`
- `GITHUB_TOKEN`: GitHub > Settings > Developer settings > Personal access tokens > **Fine-grained tokens** > Generate new token.
  Repository access: **Only select repositories** → bu depo. Permissions → **Contents: Read and write**. Süre dolunca yenisini oluşturup buraya yapıştırın.

Şifreyi değiştirmek için `ADMIN_PASSWORD` değerini güncellemeniz yeterli; açık oturumlar kapanır.

## Klasörler (teknik)
- `index.html` — sitenin tek sayfası (menü, logo, alt bilgi)
- `data/models.json` — model listesi (panel burayı düzenler; sıra = sitedeki sıra)
- `data/settings.json` — ajans bilgileri (panel burayı düzenler)
- `images/models/` — model fotoğraf ve videoları (panelden yüklenenler de buraya gelir)
- `images/logo.png`, `images/favicon.png` — logo
- `admin/` — yönetim paneli (`index.html`, `admin.js`, `admin.css`)
- `worker.js`, `wrangler.jsonc` — Cloudflare Worker: siteyi yayınlar, panel girişini ve kaydetmeyi yönetir
- `css/style.css`, `js/app.js` — tasarım ve çalışma kodu

## Yayın düzeni
Site GitHub deposunda durur, Cloudflare Workers her değişiklikte otomatik yayınlar (`npx wrangler deploy`).
Panelin çalışması için yukarıdaki "Panel kurulumu" adımındaki gizli değişkenler gerekir. Eski `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` değişkenleri ve GitHub OAuth uygulaması artık kullanılmıyor, silinebilir.

Not: Site verileri `fetch` ile yüklendiği için `index.html` dosyasına bilgisayardan çift tıklayarak açıldığında modeller görünmez; sitede (veya yerel bir sunucuda) normal çalışır.

## Sayfalar
Mainboard (tüm modeller) · Kadın · Erkek · Instagram · Hakkımızda · İletişim · her model için ayrı sayfa (`#m-<id>`). Türkçe / İngilizce dil seçeneği vardır.

## Google (arama motorları)
- `siteniz.com/sitemap.xml` — site haritası. Ana sayfa ve gizli olmayan her model otomatik listelenir; panelden model eklenince kendiliğinden güncellenir.
- `siteniz.com/m/<model-id>` — her modelin Google'da görünecek kendi adresi (ör. `/m/kinga-rajman`). Açılınca sitedeki model sayfasına geçer.
- `robots.txt` — Google'a `/admin` ve `/api` bölümlerini taramamasını söyler.
- Site haritası Google Search Console'a bir kez gönderilir (Dizine ekleme > Site haritaları > `sitemap.xml`).
