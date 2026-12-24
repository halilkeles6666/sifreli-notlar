# 🔐 Şifreli Notlar: İstemci Tarafı Uçtan Uca Şifreli Bulut Not Uygulaması

**Bulut Bilişim Dersi · Proje 22: Şifreli bulut not uygulaması**

> Notlar tarayıcıda **Web Crypto API (AES-GCM-256)** ile şifrelenir. Buluta (Supabase) yalnızca şifreli hali gönderilir. Sunucu, veritabanı yöneticisi, bulut sağlayıcısı ya da ağı dinleyen biri notların başlığını, içeriğini veya etiketlerini göremez.

| Teslim kalemi | Nerede |
|---|---|
| Kaynak kod | `src/`, `supabase/`, `scripts/` |
| Kurulum adımları | [5. Kurulum](#5-kurulum) |
| Mimari diyagram | [2. Mimari](#2-mimari) |
| Ölçüm sonuçları | [6. Sonuçlar ve ölçümler](#6-sonuçlar-ve-ölçümler), `docs/results/` |
| Maliyet ve harcama özeti | [7. Maliyet](#7-maliyet) |
| Bulut konsolu ekran görüntüleri | [Ek A](#ek-a--bulut-konsolu-ekran-görüntüleri) |
| Yapay zekâ kullanım beyanı | [10. Yapay zekâ kullanım beyanı](#10-yapay-zekâ-kullanım-beyanı) |
| Demo videosu | [YouTube (liste dışı)](https://youtu.be/gXajCsuZogg) |
| Canlı link (isteğe bağlı) | _[canlı link buraya]_ |

---

## 1. Amaç ve tehdit modeli

### 1.1 Amaç
Klasik bulut not uygulamalarında veriler sunucuda okunabilir haldedir. Bu yüzden hizmet sağlayıcıya, veritabanı yöneticisine ve olası bir veri sızıntısına güvenmek gerekir. Bu projenin amacı, **bulutu yalnızca şifreli veriyi saklayan "güvenilmeyen bir depo"** olarak kullanan bir not uygulaması geliştirmektir. Şifreleme ve şifre çözme yalnızca kullanıcının tarayıcısında yapılır, anahtar hiçbir zaman cihazdan çıkmaz.

Proje şartnamesindeki beklenen çıktılar:
1. **Çalışan uygulama:** kayıt/giriş, kasa oluşturma, not ekleme, düzenleme, silme ve arama.
2. **Veritabanında yalnızca şifreli verinin durduğunun gösterimi:** uygulama içindeki *Sunucu görünümü* paneli, `admin:dump` script'i, RLS izolasyon testi ve konsol ekran görüntüleri.

### 1.2 Tehdit modeli

| Saldırgan / senaryo | Erişebildiği | Sonuç |
|---|---|---|
| Veritabanı dökümü sızdı | Tüm tablolar | ✅ Yalnızca şifreli bloklar; anahtar yok, içerik okunamaz |
| Bulut sağlayıcısı / DB yöneticisi (service_role) | RLS'yi atlayarak her satır | ✅ İçerik okunamaz (`npm run admin:dump` ile gösterilir) |
| Ağı dinleyen saldırgan | HTTPS trafiği | ✅ TLS'e ek olarak gövde zaten şifreli |
| Başka bir kayıtlı kullanıcı | Kendi oturumu + anon anahtar | ✅ RLS başka kullanıcıların satırlarını göstermez (12/12 test) |
| Kötü niyetli yönetici veriyi değiştirir | Şifreli metni değiştirebilir | ✅ AES-GCM etiketi değişikliği yakalar, not "bozuk" işaretlenir |
| Yönetici bir notu başka satıra/kullanıcıya kopyalar | Satırları taşıyabilir | ✅ AAD (kullanıcı + not kimliği) uyuşmaz, çözülmez |
| Hesap parolası çalındı | Supabase oturumu | ✅ Kasa parolası olmadan notlar açılmaz |
| Kasa parolası zayıf ve DB sızdı | Salt + sarmalanmış DEK | ⚠️ Çevrimdışı kaba kuvvet mümkün; 600.000 tur PBKDF2 ve en az 12 karakter kuralı bunu yavaşlatır |
| Tarayıcıda zararlı kod (XSS / zararlı eklenti) | Açık oturumdaki bellek | ⚠️ Kapsam dışı. Önlem: `innerHTML` ve `dangerouslySetInnerHTML` kullanılmaz |
| Üstveri analizi | Satır sayısı, boyut, zaman damgaları | ⚠️ Not sayısı, yaklaşık uzunluk ve tarihler gizlenmez |

---

## 2. Mimari

### 2.1 Bileşen diyagramı

```mermaid
flowchart LR
  subgraph Tarayici["🖥️ Tarayıcı — güvenilir bölge"]
    UI["React arayüzü<br/>(Vite + TypeScript)"]
    CR["crypto.ts<br/>Web Crypto API<br/>PBKDF2 · AES-GCM-256"]
    MEM[("Bellekte DEK<br/>dışa aktarılamaz")]
    UI --> CR
    CR <--> MEM
  end

  subgraph Supabase["☁️ Supabase — güvenilmeyen bölge (eu-west-1, İrlanda)"]
    AUTH["Supabase Auth<br/>e-posta + parola, JWT"]
    API["PostgREST API<br/>(HTTPS)"]
    subgraph PG["PostgreSQL + Row Level Security"]
      V[("vaults<br/>salt · tur sayısı<br/>wrapped_dek · wrap_iv")]
      N[("notes<br/>id · user_id<br/>ciphertext · iv · tarihler")]
    end
    API --> V
    API --> N
  end

  UI -- "giriş / kayıt" --> AUTH
  CR -- "yalnızca şifreli bloklar + JWT" --> API
  API -- "şifreli satırlar" --> CR

  GH["GitHub Actions CI<br/>lint · test · build"] -.-> UI
```

### 2.2 Not kaydetme ve okuma akışı

```mermaid
sequenceDiagram
  autonumber
  actor K as Kullanıcı
  participant T as Tarayıcı (crypto.ts)
  participant S as Supabase (PostgREST + RLS)
  participant D as PostgreSQL

  K->>T: Kasa parolası
  T->>S: vaults satırını iste (JWT)
  S->>D: SELECT … WHERE auth.uid() = user_id
  D-->>T: salt, iterations, wrapped_dek, wrap_iv
  T->>T: KEK = PBKDF2-SHA256(parola, salt, 600.000)
  T->>T: DEK = AES-GCM-unwrap(KEK, wrapped_dek)
  Note over T: DEK yalnızca bellekte, dışa aktarılamaz

  K->>T: Not yazar (başlık, içerik, etiketler)
  T->>T: iv = rastgele 12 bayt<br/>ciphertext = AES-GCM(DEK, iv, JSON, AAD = note:v1:kullanıcı:not)
  T->>S: upsert {id, user_id, ciphertext, iv}
  S->>D: RLS kontrolü + INSERT/UPDATE
  Note over D: Düz metin sütunu yok

  T->>S: notları listele
  S-->>T: şifreli satırlar
  T->>T: AES-GCM çöz + etiket doğrula
  T-->>K: Okunabilir notlar
```

### 2.3 Kod yapısı

```
sifreli-notlar/
├── src/
│   ├── lib/
│   │   ├── crypto.ts        # PBKDF2, zarf şifreleme (KEK/DEK), AES-GCM, AAD
│   │   ├── noteCodec.ts     # not ↔ şifreli satır dönüşümü, arama, etiketler
│   │   ├── notesApi.ts      # Supabase CRUD, ham satır okuma, kurcalama demosu
│   │   ├── vault.ts         # kasa kaydı okuma/yazma
│   │   ├── backup.ts        # şifreli yedek dışa/içe aktarma
│   │   ├── markdown.ts      # innerHTML kullanmayan Markdown ayrıştırıcı
│   │   └── passphrase.ts    # parola gücü tahmini, en az 12 karakter
│   ├── components/          # AuthScreen, VaultSetup, VaultUnlock, Workspace,
│   │                        # NoteEditor, ServerView, SettingsDialog, …
│   └── hooks/useIdleTimer.ts  # 5 dk hareketsizlikte otomatik kilit
├── supabase/migrations/     # 001_init.sql (tablolar, CHECK, RLS), 002_grants.sql
├── scripts/
│   ├── rls-test.mjs         # iki kullanıcıyla RLS izolasyon testi
│   ├── admin-dump.mjs       # service_role ile "yöneticinin gördüğü" döküm
│   └── bench.mjs            # performans ve depolama ek yükü ölçümü
├── docs/results/            # test ve ölçüm çıktıları
└── .github/workflows/ci.yml # her push'ta lint + test + build
```

---

## 3. Kriptografik tasarım

### 3.1 Anahtar hiyerarşisi (zarf şifreleme)

```
kasa parolası ──PBKDF2-SHA256 (16 bayt salt, 600.000 tur)──► KEK  (hiç saklanmaz)
rastgele DEK (AES-GCM-256) ──KEK ile AES-GCM sarmalama──► wrapped_dek  (vaults tablosunda)
not {başlık, içerik, etiketler} ──DEK + 12 bayt rastgele IV + AAD──► ciphertext  (notes tablosunda)
```

| Karar | Gerekçe |
|---|---|
| **İki ayrı parola** (hesap + kasa) | Supabase hesap parolası sunucuya gider. Kasa parolası hiç gitmez. Hesap ele geçirilse bile notlar açılamaz. |
| **PBKDF2-SHA256, 600.000 tur** | Web Crypto'da yerleşik bulunan, OWASP 2023 önerisine uyan KDF. Kaba kuvvet denemelerini pahalılaştırır. |
| **Zarf şifreleme (KEK → DEK)** | Kasa parolası değişince notların yeniden şifrelenmesi gerekmez. Yalnızca DEK yeni KEK ile yeniden sarmalanır. |
| **DEK dışa aktarılamaz** (`extractable: false`) | Oturumdaki anahtarın ham baytları JavaScript ile bile okunamaz. |
| **AES-GCM-256, her kayıtta yeni 96 bit IV** | Kimlik doğrulamalı şifreleme. Aynı not iki kez kaydedilse bile farklı şifreli metin oluşur. |
| **AAD = `note:v1:<kullanıcı>:<not id>`** | Şifreli blok başka bir satıra ya da kullanıcıya kopyalanırsa çözülmez. Not kimliği istemcide üretildiği için şifrelemeden önce bilinir. |
| **Başlık ve etiketler de şifreli** | Tablolarda hiçbir düz metin sütunu yoktur. Arama, çözülmüş notlar üzerinde tarayıcıda yapılır. |
| **Parola doğrulama = DEK sarmasını açmak** | Parolanın kendisi ya da özeti saklanmaz. Yanlış parolada GCM etiketi doğrulanamaz. |

### 3.2 Veritabanı güvenceleri (`supabase/migrations/001_init.sql`)
- **Row Level Security:** `vaults` ve `notes` tablolarında her işlem `(select auth.uid()) = user_id` koşuluna bağlıdır. `vaults` tablosunda silme politikası yoktur; kayıt, hesap silinince `on delete cascade` ile gider.
- **Rol yetkileri:** `anon` rolünün tablolara hiçbir erişimi yoktur (`revoke all`). `authenticated` rolüne yalnızca gereken yetkiler verilir (`002_grants.sql`).
- **CHECK kısıtları:** IV tam 16 base64 karakter (12 bayt), salt 24 karakter (16 bayt), `wrapped_dek` 64 karakter (32 bayt anahtar + 16 bayt etiket), KDF yalnızca `PBKDF2-SHA256` ve en az 100.000 tur.
- `touch_updated_at` trigger'ı `search_path = ''` ile tanımlanır (Supabase güvenlik önerisi).

### 3.3 İstemci güvenceleri
- **Otomatik kilit:** 5 dakika hareketsizlikte DEK bellekten silinir.
- **Otomatik kayıt:** Yazmayı bıraktıktan 1 saniye sonra not şifrelenip gönderilir.
- **XSS'e kapalı Markdown önizleme:** Markdown React öğeleriyle çizilir, `innerHTML` kullanılmaz.
- **Kasa parolası alanı:** tarayıcının otomatik doldurması kapalı, göster/gizle butonu ve güç göstergesi var.
- **Şifreli yedek:** Dışa aktarılan JSON sunucudaki satırların birebir kopyasıdır ve hâlâ şifrelidir. Başka hesaptan alınan yedek geri yüklenirken yeni DEK ve AAD ile yeniden şifrelenir.

---

## 4. Kullanılan bulut servisleri

| Servis | Sağlayıcı | Kullanım | Model |
|---|---|---|---|
| **PostgreSQL** | Supabase (AWS eu-west-1, İrlanda), Nano compute | `vaults` ve `notes` tabloları, RLS, CHECK kısıtları, trigger | DBaaS / BaaS (PaaS) |
| **Supabase Auth** | Supabase | E-posta + parola ile kayıt/giriş, JWT üretimi | Kimlik hizmeti (IDaaS) |
| **PostgREST API** | Supabase | Tablolara HTTPS üzerinden REST erişimi, JWT ile RLS | Otomatik üretilen API (PaaS) |
| **GitHub** | GitHub | Kaynak kod deposu, sürüm geçmişi | SaaS |
| **GitHub Actions** | GitHub | Her push'ta lint, test ve build | CI/CD (SaaS) |
| _Statik barındırma (isteğe bağlı)_ | _Netlify / Vercel_ | _`dist/` klasörünün canlı yayını_ | _PaaS_ |

Uygulamanın kendine ait bir sunucusu yoktur. İstemci, Supabase'in yönetilen servisleriyle doğrudan konuşur (serverless / BaaS mimarisi). Tüm iş mantığı ve şifreleme tarayıcıdadır. Bulut yalnızca kimlik doğrulama, yetkilendirme (RLS) ve şifreli verinin kalıcı saklanmasından sorumludur.

---

## 5. Kurulum

### 5.1 Gereksinimler
- Node.js 22 veya üstü
- Ücretsiz bir [Supabase](https://supabase.com) hesabı

### 5.2 Supabase projesi
1. Supabase panelinde **New project** ile proje oluşturun.
2. **SQL Editor → New query** ekranında sırayla `supabase/migrations/001_init.sql` ve `002_grants.sql` dosyalarını çalıştırın.
3. **Authentication → Sign In / Providers → Email** sayfasında **Confirm email** seçeneğini kapatın (demo ve RLS testi için).
4. **Project Settings → API Keys** sayfasından proje URL'sini ve **publishable (anon)** anahtarı kopyalayın.

### 5.3 Uygulama
```bash
git clone https://github.com/halilkeles6666/sifreli-notlar.git
cd sifreli-notlar
npm install
cp .env.example .env        # VITE_SUPABASE_URL ve VITE_SUPABASE_ANON_KEY değerlerini doldurun
npm run dev                 # http://localhost:5173
```

### 5.4 Testler ve kanıt script'leri

| Komut | Ne yapar |
|---|---|
| `npm test` | 35 birim testi (Vitest): kripto, not kodlama, yedek, Markdown |
| `npm run lint` | ESLint |
| `npm run build` | TypeScript kontrolü + üretim derlemesi (`dist/`) |
| `npm run test:rls` | Supabase'e karşı iki geçici kullanıcıyla RLS izolasyon testi → `docs/results/rls-test.json` |
| `npm run admin:dump -- <kelime>` | `service_role` ile tüm veritabanını döker, entropi ölçer, kelime arar → `docs/results/admin-dump.md` |
| `npm run bench` | Kasa açma ve not şifreleme süreleri, depolama ek yükü → `docs/results/bench.md` |

> `SUPABASE_SERVICE_ROLE_KEY` yalnızca `admin:dump` için `.env` dosyasına yazılır. `.env` git'e girmez (`.gitignore`) ve bu anahtar tarayıcıya asla verilmez.

### 5.5 Canlı yayın (isteğe bağlı)
`npm run build` komutundan sonra `dist/` klasörü Netlify Drop'a sürüklenebilir ya da Vercel'e bağlanabilir. Ortam değişkenleri (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) barındırma panelinde tanımlanmalıdır. Publishable anahtarın tarayıcıda görünmesi normaldir; erişimi RLS korur.

---

## 6. Sonuçlar ve ölçümler

### 6.1 Uygulama özellikleri
- Kayıt / giriş (Supabase Auth)
- Kasa oluşturma, açma, parola değiştirme (notlar yeniden şifrelenmeden)
- Not ekleme, düzenleme, silme; otomatik kayıt; etiketler; istemci tarafı arama
- Markdown önizleme (XSS'e kapalı)
- **Sunucu görünümü:** Açık notun Supabase'teki ham satırı o anda çekilip gösterilir. Uygulamanın kendisi bu satırı çözmez.
- **Kurcalama testi:** Sunucudaki şifreli metnin tek bir biti değiştirilir. GCM bütünlük kontrolü notu "bozuk" olarak işaretler; orijinal geri yüklenebilir.
- Şifreli yedek dışa ve içe aktarma
- 5 dakika hareketsizlikte otomatik kilit

### 6.2 Birim testleri: 35/35 geçti

| Test dosyası | Test | Doğrulananlar |
|---|---:|---|
| `crypto.test.ts` | 16 | Doğru/yanlış parola, DEK'in dışa aktarılamaması, kasa parametrelerinde parola izi olmaması, parola değiştirme, şifreli metinde düz metin parçası olmaması, benzersiz IV, tek bayt değişikliğinin yakalanması, IV değişikliği, AAD ile taşıma koruması, 1 MB not |
| `noteCodec.test.ts` | 6 | Not ↔ satır dönüşümü, etiket normalizasyonu, arama, bozuk satır işaretleme |
| `backup.test.ts` | 7 | Yedek biçimi doğrulama, aynı/başka hesaba geri yükleme, yanlış parola |
| `markdown.test.ts` | 6 | Markdown çizimi, HTML/script enjeksiyonunun metin olarak kalması |

Aynı testler her push'ta GitHub Actions üzerinde de çalışır (`.github/workflows/ci.yml`).

### 6.3 RLS izolasyon testi: 12/12 geçti (`docs/results/rls-test.json`)
Script yalnızca tarayıcıdaki bir saldırganın sahip olduğu publishable anahtarla çalışır ve iki geçici kullanıcı (Alice, Bob) oluşturur.

| # | Senaryo | Sonuç |
|---:|---|---|
| 1 | Alice kendi notunu ekleyebilir | ✅ |
| 2 | Bob, Alice'in notunu okuyamaz | ✅ 0 satır |
| 3 | Bob tüm tabloyu çekince yalnızca kendi satırlarını görür | ✅ 0 satır |
| 4 | Bob, Alice'in notunu değiştiremez | ✅ 0 satır etkilendi |
| 5 | Bob, Alice'in notunu silemez | ✅ 0 satır silindi |
| 6 | Bob, Alice adına not ekleyemez | ✅ hata 42501 |
| 7 | Bob, Alice'in notlarını kendine aktaramaz | ✅ 0 satır etkilendi |
| 8 | Bob, Alice'in kasa kaydını okuyamaz | ✅ 0 satır |
| 9 | Giriş yapmamış istemci `notes` tablosuna erişemez | ✅ hata 42501 |
| 10 | Giriş yapmamış istemci `vaults` tablosuna erişemez | ✅ hata 42501 |
| 11 | Alice'in notu bozulmadan duruyor | ✅ ciphertext, iv ve sahip aynı |
| 12 | Veritabanı biçimsiz IV'yi reddeder (CHECK kısıtı) | ✅ hata 23514 |

### 6.4 "Veritabanında yalnızca şifreli veri var" gösterimi
1. **Uygulama içinde:** Bir not açıldığında *Sunucu görünümü* paneli Supabase'teki ham satırı gösterir: yalnızca `ciphertext`, `iv`, kimlikler ve tarihler.
2. **Bulut konsolunda:** Supabase **Table Editor → notes** ekranında başlık, içerik ya da etiket sütunu yoktur; sadece base64 şifreli metin görünür ([Ek A](#ek-a--bulut-konsolu-ekran-görüntüleri)).
3. **Yönetici yetkisiyle:** `npm run admin:dump -- <notta geçen kelime>` RLS'yi atlayıp tüm satırları çeker. Aranan kelime ham veride bulunmaz. Şifreli baytların entropisi 8 bit/bayta yakındır, yani veri rastgeleden ayırt edilemez. Çıktı: `docs/results/admin-dump.md`.
4. **Ağda:** Tarayıcı geliştirici araçlarında (Network) `notes` isteğinin gövdesinde yalnızca `ciphertext` ve `iv` bulunur.

### 6.5 Performans ve depolama ölçümleri (`npm run bench`)
Ortam: Windows, Node.js v22.14.0, Intel Core i7-11800H. Tarayıcıda süreler aynı mertebededir.

| İşlem | Süre (medyan) |
|---|---:|
| Kasa oluşturma (salt + PBKDF2 600.000 tur + DEK üretip sarmalama) | 226,1 ms |
| Kasa açma (PBKDF2 + DEK çözme) | 220,4 ms |

| Not (JSON, bayt) | Şifreli (+16 bayt GCM etiketi) | Veritabanında (base64) | Ek yük | Şifreleme | Çözme |
|---:|---:|---:|---:|---:|---:|
| 1.076 | 1.092 | 1.472 | %36,8 | 0,11 ms | 0,07 ms |
| 10.292 | 10.308 | 13.760 | %33,7 | 0,34 ms | 0,12 ms |
| 102.452 | 102.468 | 136.640 | %33,4 | 3,64 ms | 0,71 ms |

**Yorum:**
- Kasa açma yaklaşık 0,2 saniye sürer. Kullanıcı bunu fark etmez, ama tek bir parola denemesini de bu kadar pahalı hale getirir. Bir saldırganın 1 milyon parola denemesi tek çekirdekte yaklaşık 61 saat sürer.
- Normal boyutlu bir notu şifrelemek 1 ms'nin altında sürer, 100 KB'lık çok büyük bir notta bile 4 ms'yi geçmez. Şifrelemenin uygulamanın hızına etkisi yoktur.
- Depolama ek yükünün neredeyse tamamı base64 kodlamasından gelir (%33). AES-GCM yalnızca 16 baytlık etiket ekler. Veriyi `bytea` sütununda saklamak bu ek yükü kaldırır (bkz. 8. bölüm).

---

## 7. Maliyet

### 7.1 Gerçekleşen harcama
Proje Supabase **Free** planında çalışır. **Toplam harcama: 0 ₺ / 0 $.** Ek A.8'deki *Usage* ekran görüntüsü harcama özetini gösterir: fatura döneminde (23 Aralık 2026 – 23 Ocak 2027) ücretsiz plan kotası aşılmamıştır.

| Kalem | Free plan kotası | Bu projede kullanım | Ücret |
|---|---|---|---:|
| Veritabanı boyutu | 500 MB | 0,027 GB ≈ 27 MB (%5) | 0 $ |
| Aylık aktif kullanıcı | 50.000 MAU | 0 MAU (fatura dönemi 23 Aralık'ta başladı) | 0 $ |
| Egress (veri çıkışı) | 5 GB | ≈ 0 GB (%1'in altında) | 0 $ |
| API istekleri | Sınırsız | Son 60 dakikada 127 istek (proje özeti) | 0 $ |
| GitHub deposu + Actions | Ücretsiz (genel depo) | — | 0 $ |
| **Toplam** | | | **0 $** |

### 7.2 Ölçeklenme tahmini
- Ortalama 1 KB'lık bir not veritabanında yaklaşık 1,5 KB yer kaplar (6.5). Satır başlıkları ve indeks payıyla kabaca 2 KB alınırsa, ücretsiz 500 MB yaklaşık **250.000 nota** yeter.
- Free planda proje **1 hafta kullanılmazsa otomatik duraklatılır** ve panelden yeniden başlatmak gerekir. Değerlendirme haftasında canlı tutmak için proje birkaç günde bir açılmalıdır.
- Gerçek kullanım için **Pro plan aylık 25 $'dan başlar**: 8 GB disk, 100.000 MAU, 250 GB egress dahildir ve proje duraklatılmaz. Kota aşımında disk GB başına 0,125 $, egress GB başına 0,09 $ ücretlendirilir.
- Şifreleme sunucuda değil istemcide yapıldığı için şifrelemenin bulut tarafında **ek işlem maliyeti yoktur**.

---

## 8. Sınırlamalar ve gelecek çalışmalar

| Sınırlama | Olası geliştirme |
|---|---|
| Kasa parolası unutulursa notlar kurtarılamaz (sıfır bilgi tasarımı) | Kullanıcıya özel kurtarma anahtarı (DEK'in ikinci bir sarması) |
| PBKDF2, GPU ile kaba kuvvete karşı bellek-zor değil | Argon2id (WebAssembly) ile KDF |
| Üstveri (not sayısı, boyut, tarih) gizli değil | Notları sabit boyut bloklarına doldurma (padding) |
| Base64 depolama %33 ek yük getirir | `bytea` sütun tipi |
| Arama tüm notları çözerek tarayıcıda yapılır | Şifreli arama indeksi (blind index) |
| Not paylaşımı yok | ECDH ile kullanıcılar arası anahtar değişimi |
| Çevrimdışı çalışmıyor | PWA + IndexedDB'de şifreli önbellek |
| Free plan 1 hafta kullanılmazsa duraklatılıyor | Pro plan ya da düzenli kullanım |

---

## 9. Sonuç
Proje, şartnamede istenen iki çıktıyı karşılar. Birincisi, notları tarayıcıda AES-GCM-256 ile şifreleyen **çalışan bir uygulamadır**. İkincisi, **veritabanında yalnızca şifreli verinin durduğu** dört farklı yoldan gösterilir: uygulama içi sunucu görünümü, Supabase konsolu, `service_role` dökümü ve ağ trafiği. Zarf şifreleme ve AAD ile tasarım yalnızca gizliliği değil bütünlüğü de korur: kurcalanmış ya da taşınmış veri tespit edilir. RLS testi kullanıcılar arası izolasyonu doğrular. Ölçümler, şifrelemenin kullanıcı deneyimine etkisinin ihmal edilebilir olduğunu, ücretsiz bulut kotasının ise bu ölçekte bir uygulama için fazlasıyla yeterli olduğunu gösterir.

---

## 10. Yapay zekâ kullanım beyanı

| Araç | Kullanıldığı kısım |
|---|---|
| _[Araç adı — örn. Claude (Anthropic)]_ | _[Geliştirme sürecinde hangi kısımlarda kullanıldığını yazın: ör. kripto modülü tasarımı, React bileşenleri, testler, hata ayıklama]_ |
| Claude (Anthropic) | Aralık 2026: Projenin doğrulanması (test, lint ve derlemenin yeniden çalıştırılması), `scripts/bench.mjs` ölçüm script'inin yazılması, bu README raporunun ve mimari diyagramların hazırlanması |

Yapay zekâ çıktıları tarafımızdan okunmuş, çalıştırılmış ve testlerle doğrulanmıştır. Mimari kararlar, bulut kurulumu ve demo videosundaki anlatım öğrenciye aittir.

---

## Ek A — Bulut konsolu ekran görüntüleri

> Ekran görüntülerini `docs/screenshots/` klasörüne aşağıdaki adlarla kaydedin; README'de otomatik görünürler.

**A.1 Supabase proje özeti** (bölge, compute boyutu)
![Proje özeti](docs/screenshots/01-proje-ozeti.png)

**A.2 Table Editor → notes:** yalnızca şifreli veri
![notes tablosu](docs/screenshots/02-notes-tablosu.png)

**A.3 Table Editor → vaults:** salt ve sarmalanmış anahtar, parola yok
![vaults tablosu](docs/screenshots/03-vaults-tablosu.png)

**A.4 Authentication → Policies:** RLS politikaları
![RLS politikaları](docs/screenshots/04-rls-politikalari.png)

**A.5 Authentication → Users**
![Kullanıcılar](docs/screenshots/05-kullanicilar.png)

**A.6 Uygulama: Sunucu görünümü paneli**
![Sunucu görünümü](docs/screenshots/06-sunucu-gorunumu.png)

**A.7 Tarayıcı Network sekmesi:** giden istek gövdesi
![Network](docs/screenshots/07-network.png)

**A.8 Organization → Usage:** harcama özeti (0 $, kota aşılmadı)
![Harcama özeti](docs/screenshots/08-harcama-ozeti.png)

**A.9 GitHub Actions:** başarılı CI çalışması
![CI](docs/screenshots/09-github-actions.png)
