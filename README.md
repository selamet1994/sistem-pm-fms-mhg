# Sistem PM FMS MHG

Web **preventive maintenance (PM) FMS rumah sakit** untuk MHG (Mayapada Healthcare Group), tahap 1. Sistem menjalankan jadwal PM dari SOP FMS secara otomatis, mencatat hasilnya terpusat, dan menampilkan kinerjanya di dashboard.

> © 2026 Selamet Efendi MHKN. Lihat [LICENSE](LICENSE).
>
> Versi **2026.12.17-6** — rombakan visual menyeluruh: rel ikon navigasi, header bar tipis, hero editorial terang dengan angka serif + strip 8 RS, kategori strip segmen, KPI grid metrik ber-sekat, tabel header navy, form isian penuh, dialog pita navy, tombol pil, dan dock HP kaca putih, mode terang & gelap; lulus audit visual tiap menu di desktop & HP. Seluruh perbaikan audit total v2026.12.17-5 dipertahankan: peran IT (total 7 peran), data bootstrap dibatasi per peran/RS, menu Pelapor/Pemantau/Teknisi dibatasi, Kadep tidak bisa membuat akun corporate atau mengubah pengaturan global, notifikasi penugasan ringkas, usulan sistem terkirim otomatis melewati batas Kanit, pekerjaan overdue bisa dibagi ulang, konfirmasi QR wajib, tanda tangan, antrean kirim offline, alasan N/A, kepatuhan hanya menghitung form terverifikasi, grup redundan tidak tabrakan minggu, impor dengan tahun/kapasitas/redundan, serta pengguna CONTOH lengkap 8 RS (Kadep, Kanit, dan teknisi 4 grup keahlian per RS) lewat migrasi `drizzle/0004_audit_total_peran_it_dan_pengguna_8_rs_v2026_12_17_5.sql`. Perbaikan v2026.12.17-2/-4 juga dipertahankan: penanda versi terlihat, peran teknisi dibatasi RS sendiri dan tugasnya, penugasan lintas RS ditolak, status Belum dibagi tanpa teknisi/hari, filter teknisi konsisten di seluruh KPI dashboard, pencarian global dropdown hasil, dropdown peralatan menampilkan nama, label MTTR per alat, badge status tidak meregang, label QR gambar asli, dan tampilan navy-putih-abu lembut aksen cyan/emas sangat tipis tanpa aurora/glow/grid berlebihan.

## Fitur

Delapan modul tahap 1:

1. **Master SOP & form** — SOP per kategori (HVAC, Electrical, MEP, Sipil), frekuensi PM, nomor/revisi form, dan item pemeriksaan (Ya/Tidak, angka dengan batas normal, foto wajib).
2. **Inventaris peralatan 8 RS** — MHJS, MHTG, MHKN, MHBG, MHBD, MHSB, MHJT, MHNS; lokasi gedung/lantai/ruang, risiko, grup redundan, status aktif/suspend, impor massal, label QR.
3. **Jadwal PM 12 bulan** — pembangkitan jadwal tahunan merata per minggu, aturan frekuensi yang lebih besar mencakup yang lebih kecil, blackout ruang kritis, persetujuan rencana tahunan.
4. **Penugasan mingguan Kanit** — Kanit FMS membagi PM minggu berjalan ke teknisi dan hari (manual maupun otomatis), dengan batas penetapan dan penjadwalan ulang beralasan.
5. **Form PM dari HP** — teknisi mengisi form sesuai SOP, konfirmasi QR peralatan, foto bukti, tanda tangan, dan validasi nilai di luar batas normal.
6. **Verifikasi terkunci** — hasil PM diverifikasi Kanit/Kadep; form terverifikasi terkunci dan tidak dapat diubah/dibatalkan.
7. **Portal korektif otomatis** — jawaban **No** atau nilai abnormal otomatis membuka tiket portal korektif; status, downtime, dan sinkronisasi tercatat.
8. **Riwayat & dashboard KPI** — riwayat PM/perbaikan per peralatan (termasuk MTBF/MTTR), KPI kepatuhan per rumah sakit, kategori, dan teknisi, tren bulanan, laporan Excel/PDF, ekspor CSV/JSON, serta audit trail.

Tampilan rombakan v2026.12.17-6: rel ikon navigasi, hero editorial terang angka serif + strip 8 RS, KPI grid metrik ber-sekat, tabel header navy, navy-putih-abu aksen cyan/emas sangat tipis, mode terang/gelap, pencarian global **Ctrl+K**, tabel sortir/filter/pagination, dan aksesibilitas mengikuti WCAG 2.2 AA.

## Data contoh

Seluruh data awal berlabel **CONTOH** (pengguna, peralatan, jadwal, hasil PM) dan hanya untuk uji alur. Ganti dengan data master resmi FMS Corporate & Kadep unit sebelum dipakai operasional, termasuk alamat email pengguna contohnya.

Catatan integrasi tahap 1:

- Notifikasi email masih **simulasi tercatat** di log notifikasi, belum terhubung ke server email produksi.
- Pengiriman ke aplikasi Portal produksi masih **simulasi tercatat**; hubungkan API Portal melalui IT sebelum go-live.
- Login produksi (SSO/akun resmi) belum terhubung; peran pengguna dipilih di dalam aplikasi untuk uji alur.

## Struktur proyek

```text
client/
  index.html            Halaman masuk
  build.mjs             Bundling client (diatur SDK)
  src/
    App.tsx             Seluruh antarmuka (menu, form, dashboard)
    api.ts              Klien RPC bertipe ke server actions
    reporting.ts        Pembuatan laporan Excel/PDF/CSV/JSON & label QR
    theme.css           Design token & gaya v2026.12.17-6 (rombakan visual: rel ikon, hero editorial, KPI ber-sekat, terang/gelap)
    main.tsx            Titik masuk React
server/
  src/
    actions.ts          Seluruh server actions & aturan bisnis PM
    schema.ts           Skema database (Drizzle ORM, SQLite)
drizzle/                Migrasi SQL database
space.json              Metadata aplikasi
DATA-PLAN.md            Catatan sumber data & pola desain
```

## Cara menjalankan

Aplikasi ini dibangun sebagai **Muse web artifact (TypeScript space)**. Paket `@hatch/space-sdk` disediakan oleh runtime Muse dan **tidak diterbitkan di npm publik**, sehingga `bun install` di mesin biasa akan gagal pada paket tersebut. Ada dua jalur:

### Jalur A — Runtime Muse (sesuai aslinya)

Impor folder ini sebagai TypeScript space di Muse. Runtime menyediakan `@hatch/space-sdk`, database SQLite per aplikasi (`app.db`), penyimpanan blob foto, dan hosting client + server actions. Migrasi di `drizzle/` diterapkan otomatis oleh runtime.

### Jalur B — Server sendiri (adaptasi IT)

Untuk deploy mandiri di server RS/IT, ganti lapisan SDK dengan server sendiri:

1. Ganti `defineAction`/`ActionsModule` di `server/src/actions.ts` dengan endpoint HTTP (mis. Hono/Express di Bun) yang memvalidasi request memakai skema Zod yang sama.
2. Sediakan `ctx.db` berupa Drizzle ORM di atas SQLite (atau PostgreSQL dengan penyesuaian skema di `server/src/schema.ts`), `ctx.blobs` untuk foto bukti, dan `ctx.invalidateQueries` sebagai invalidasi cache client.
3. Ganti `createActionClient` di `client/src/api.ts` dengan pemanggilan `fetch` ke endpoint tersebut, dan `spaceQueryClient` di `client/src/main.tsx` dengan `QueryClient` TanStack Query biasa.
4. Bundling client dapat memakai Vite atau `Bun.build` dengan plugin Tailwind CSS v4.

Setelah lapisan SDK diganti, perintah standarnya:

```bash
bun install
bun run typecheck   # pemeriksaan TypeScript client + server
bun run build       # build server actions + client
```

## Teknologi

React 19, TypeScript, Tailwind CSS v4, TanStack Query, Drizzle ORM (SQLite), Zod, Lucide icons, Recharts, QRCode, Bun.

Pola desain diadaptasi dari ekosistem open-source (diimplementasikan ulang, tanpa menyalin kode): design token ala shadcn/ui (MIT), pola aksesibilitas dialog/menu Radix UI (MIT), dashboard KPI/chart ala Tremor (MIT), tabel sortir/filter/pagination ala TanStack Table (MIT), ikon Lucide (ISC/MIT), dan panduan WCAG 2.2 AA (W3C).

## Keamanan

Paket ini tidak memuat kredensial, token, kunci API, atau URL privat. Jangan pernah commit file `.env`, database `app.db`, atau data operasional asli ke repo publik — semuanya sudah masuk `.gitignore`.

## Hak cipta

© 2026 Selamet Efendi MHKN. Seluruh hak dilindungi. Lihat [LICENSE](LICENSE).
