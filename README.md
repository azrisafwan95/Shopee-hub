# RacunHub

Katalog barang viral Shopee untuk pasaran Malaysia. Mobile-first, dua bahasa (BM/EN), data dari Supabase, tapi satu fail statik yang boleh di-deploy ke mana-mana hosting.

> Demo live: buka `index.html` terus dalam browser (perlu internet untuk Supabase & Tailwind CDN).
> **Live site:** https://racunhub.vercel.app

---

## ✨ Fitur

- **Landing page** dengan pilihan Bahasa Melayu / English (disimpan dalam `localStorage`, jadiofeedback kali seterusnya terus masuk app)
- **Katalog produk** 2 kolum dengan badge diskaun automatik, rating, jumlah terjual, dan review
- **Slider/swipe gambar** multiple untuk satu produk
- **Search** dengan debounce (nama, kategori & review)
- **Filter kategori** dalam sidebar
- **Deep link produk** — `?id=123` terus buka satu produk (sesuai untuk link WhatsApp)
- **Share ke WhatsApp** / native share sheet phone
- **Panel admin** — tambah, edit, padam produk, upload gambar (JPG/PNG/WEBP, max 5MB)
- **Bilingual penuh** — label UI ikut bahasa yang dipilih
- **Tracking klik affiliate** ke Google Analytics (`click_affiliate`)

---

## 🔐 Setup Supabase (WAJIB — 10 minit)

Katalog ni guna Supabase. Sebelum guna, ikut langkah ni **sekali** sahaja.

### Step 1 — Dapatkan kunci Supabase

Supabase Dashboard → **Project Settings → API**

- `Project URL` → masuk dalam `config.js` → `supabaseUrl`
- `Publishable key` (huruf `sb_publishable_...`) → masuk dalam `config.js` → `supabaseKey`

> Key ini **sengaja** untuk guna di browser. Yang melindungi data ialah **Row Level Security**, bukan menyembunyikan key.

### Step 2 — Jana table + policies

Supabase Dashboard → **SQL Editor → New query** → salin semua kandungan `supabase/schema.sql` → **Run**.

Skrip ni akan:

1. Jana table `products` (dan tambah column yang hilang kalau table lama dah wujud)
2. **Hidupkan RLS** — public boleh baca, hanya admin boleh tulis
3. Jana table `admins` (senarai admin yang dibenarkan tulis) + helper `is_admin()`
4. Jana storage bucket `product-image` untuk gambar
5. (Pilihan) Cipta satu akaun admin

### Step 3 — Cipta akaun admin

**Cara A (terbaik):** Dashboard → **Authentication → Users → Add user**
→ masukkan email + password → tick **Auto Confirm User**.

**Cara B:** Comment bahagian 4 dalam `supabase/schema.sql`, edit email & password, baru run.

### Step 3b — Daftar akaun tu sebagai admin ⚠️ WAJIB

Policy write guna `public.is_admin()`, jadi admin mesti ada dalam table `admins`.
Run SQL ni dalam SQL Editor (ganti email):

```sql
insert into public.admins (user_id, email)
select id, email from auth.users where email = 'email@awak.my'
on conflict (user_id) do update set email = excluded.email;
```

Tanpa langkah ni, admin boleh login tapi **tak boleh** tambah/edit/delete produk
(policy return `false`). Alternatif: set `app_metadata.role = "admin"` untuk user
tersebut dari dashboard.

> 💡 **Tutup pendaftaran awam** — Dashboard → **Authentication → Sign In / Providers**
> → matikan *Email signup*. Dengan `is_admin()`, akaun orang lain tetap tak boleh
> tulis, tapi menutup signup dibuat lebih lazim.

> ⚠️ **Jangan skip Step 2.** Tanpa RLS, sesiapa boleh bypass login admin dan tulis terus ke table guna API — EPOCH.

### Step 4 — Tambah produk pertama

Login melalui gear ⚙️ (atau "Login as Admin" kat landing page), isi borang, **Publish**.

---

## 🧪 Test

Test suite guna JSDOM (tanpa browser sebenar) — cover rendering, escaping XSS, auth, CRUD, i18n, search, deep link dan error handling.

```bash
cd tests
npm install
npm test
```

```
  PASS: 83   FAIL: 0
```

---

## 🚀 Run & deploy

### Local

```bash
# mana-mana static server
python3 -m http.server 8000
# buka http://localhost:8000
```

### Vercel

Repo ni statik — deploy terus:

```bash
npm i -g vercel
vercel --prod
```

Atau sambungkan repo ini di Vercel Dashboard (**Framework Preset: Other**, tiada build command).

#### 🌐 Live site

| | |
|---|---|
| **Live URL** | **https://racunhub.vercel.app** |
| Project | `racunhub` (team `aryproject`) |
| Source | branch `arena/91b4264e-shopee-hub` |

Static host — tiada build step (`install: echo 'No install step required'`,
`build: echo 'Static site - no build step required'`, `outputDirectory: .`).
Header keselamatan & cache dikawal oleh `vercel.json`.

> Alias automatik team (`racunhub-aryproject.vercel.app`) dilindungi login Vercel
> (deployment protection)._DOMAIN awam `racunhub.vercel.app` yang dikongsi ke pengguna.
>
> Repo belum dipaut automatik ke project Vercel (akun Vercel tiada akses admin ke
> repo GitHub). Untuk auto-deploy bila push: Vercel Dashboard → Project Settings →
> Git → Connect repository, kemudian set Production Branch kepada `main`.

### Hosting lain

Upload semua fail (`index.html`, `style.css`, `script.js`, `config.js`, `favicon.svg`) ke host statik — Netlify, GitHub Pages, Cloudflare Pages. Tak perlu backend.

---

## 📁 Struktur fail

```
.
├── index.html        # Struktur + markup sahaja (tiada inline JS)
├── style.css         # Custom CSS (selain Tailwind)
├── script.js         # Semua logic aplikasi — single source of truth
├── config.js         # Supabase URL/key + pageSize
├── favicon.svg       # Icon
├── vercel.json       # Static hosting + header keselamatan & cache
├── .vercelignore     # Fail tak perlu deploy (tests/, node_modules, .git)
├── supabase/
│   └── schema.sql    # DDL, RLS policies, storage, seed admin
├── tests/
│   ├── app.test.js   # 83 test (JSDOM)
│   └── package.json
└── .gitignore
```

---

## ⚙️ Konfigurasi (`config.js`)

```js
window.RACUNHUB_CONFIG = {
    supabaseUrl: 'https://xxxx.supabase.co',
    supabaseKey: 'sb_publishable_xxx',
    pageSize: 24        // berapa kad satu masa sebelum "Muat lagi"
};
```

Nak tukar key tanpa sentuh kod? Tambah `config.local.js` dan load ia sebelum `script.js` — atau override terus dalam browser devtools.

---

## 🔐 Nota keselamatan

| interwoven | Status |
|---|---|
| Password admin dalam frontend | ❌ dibuang — guna Supabase Auth |
| RLS pada table `products` | ✅ `supabase/schema.sql` |
| Tulis produk oleh sesiapa yang login | ✅ hanya admin dalam table `admins` (`is_admin()`) |
| RLS pada storage `product-image` | ✅ `supabase/schema.sql` |
| XSS daripada data user | ✅ semua nilai di-escape sebelum render |
| Upload tanpa validasi | ✅ jenis fail + saiz + semak error upload |
| `javascript:` URL | ✅ hanya `http(s)` dibenarkan |
| Header HTTP asas | ✅ `vercel.json` (nosniff, frame-options, referrer-policy, HSTS) |

---

## 🗺️ Road map

- [x] Auth + RLS (ganti password hardcoded)
- [x] Escape semua data dari DB (tutup XSS)
- [x] Single source of truth (`script.js`)
- [x] Error handling + retry, tanpa `location.reload()`
- [x] localStorage bahasa, deep link `?id=`, search debounce, lazy-load image
- [x] Test suite (83 test) + README setup
- [x] Deploy ke Vercel → https://racunhub.vercel.app
- [ ] RLS admin allowlist di DBA (`is_admin()`) — run `supabase/schema.sql` dalam Supabase Dashboard
- [ ] Tailwind CDN → build step (Vite + Tailwind) untuk produksi
- [ ] Pagination server-side bila produk > 500
- [ ] Muat naik imej automatik (kompres + resize sebelum upload)
- [ ] Halaman detail produk + related items
- [ ] Affiliate disclosure (TCPD / garis panduan Shopee)
- [ ] PWA + manifest supaya boleh install sebagai app
- [ ] CI (GitHub Actions) yang run `npm test`

---

## 📄 License

MIT — lihat [`LICENSE.txt`](LICENSE.txt).

Credit: [CodePen — ARYNATION-GAMING](https://codepen.io/ARYNATION-GAMING/pen/myRELWL) (asal repo ini).
