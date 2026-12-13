# Migrasi database (Prisma Migrate)

Skema database dikelola dengan `prisma migrate`. File migrasi ada di `prisma/migrations/`.

## DB yang sudah ada (produksi)

Tabel lama dibuat oleh Liquibase (backend Spring). Sebelum migrasi pertama, tandai baseline
sebagai sudah diterapkan, **sekali saja**:

```sh
DATABASE_URL=... npm run migrate:baseline   # prisma migrate resolve --applied 0_init
```

Lalu jalankan migrasi yang belum diterapkan:

```sh
DATABASE_URL=... npm run migrate:deploy     # prisma migrate deploy
DATABASE_URL=... npm run migrate:status     # cek status
```

Backup database dulu sebelum menjalankan di produksi.

## Migrasi otomatis saat deploy (Vercel)

Setiap deploy **Production** di Vercel menjalankan `prisma migrate deploy` lewat
`scripts/migrate-on-build.js` (bagian dari `npm run build`), sebelum `vite build`.

- Preview deploy dan build lokal **tidak** menjalankan migrasi.
- Koneksi harus langsung (bukan `-pooler`). Skrip memakai env `DIRECT_URL` bila ada;
  bila tidak, ia membuang `-pooler` dari `DATABASE_URL` secara otomatis.
- Bila migrasi gagal, build gagal dan deploy lama tetap aktif.
- Lewati sementara dengan env `SKIP_MIGRATE=1`.
- Migrasi dijalankan sebelum kode baru aktif, jadi migrasi harus aditif (hanya menambah
  kolom/tabel) agar kode lama tetap jalan selama build.

## DB baru (lokal)

`npm run migrate:deploy` langsung membuat semua tabel dari nol.

## Daftar migrasi

| Migrasi                                  | Isi                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0_init`                                 | Baseline: `admin_user`, `content`, `study_session` seperti di produksi.                                                                                                                                                                                                                                                                                                 |
| `20261210000000_content_schedule`        | M1 Waktu Tayang Konten: 11 kolom jadwal di `content`, tabel `content_image` (grup gambar). Konten lama otomatis `schedule_mode = always`, `duration_seconds = 6`, dan file lamanya (key = id konten) jadi satu baris `content_image`.                                                                                                                                   |
| `20261211000000_content_priority`        | M3 Prioritas: kolom `is_priority` (boolean, default `false`) di `content`. Konten lama otomatis bukan prioritas.                                                                                                                                                                                                                                                        |
| `20261212000000_study_session_recurring` | M4 Kajian rutin: kolom `type` (`once`/`weekly`, default `once`), `start_date`, `end_date` di `study_session`; tabel `study_session_slot` (hari + jam per sesi) dan `study_session_holiday` (libur per sesi, unik per kajian+tanggal+jam). Kajian lama otomatis `type = once`, datanya tidak berubah. Hanya menambah kolom/tabel, aman dijalankan sebelum kode baru dideploy. |
| `20261213000000_display_settings` | M5 Layar V2: tabel `display_setting` (satu baris, id = 1) berisi jeda iqamah per sholat (default Subuh 15, Dzuhur 10, Ashar 10, Maghrib 5, Isya 10 menit) dan batas menjelang sholat (default 10 menit). Baris default ikut dibuat oleh migrasi. Hanya menambah tabel, aman dijalankan sebelum kode baru dideploy. |

## Menambah migrasi baru

Ubah `prisma/schema.prisma`, lalu `npx prisma migrate dev --name <nama>` terhadap DB lokal,
dan commit folder migrasi yang dihasilkan.
