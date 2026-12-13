// Menjalankan `prisma migrate deploy` saat build di Vercel (hanya produksi).
//
// - Preview deploy dan build lokal dilewati, supaya DB produksi tidak berubah
//   dari branch yang belum di-merge.
// - Migrasi butuh koneksi langsung ke Neon (advisory lock gagal lewat pooler).
//   Pakai DIRECT_URL bila ada; kalau tidak, turunkan dari DATABASE_URL dengan
//   membuang "-pooler" dari host dan parameter pgbouncer.
// - Bila migrasi gagal, build ikut gagal: deploy lama tetap aktif.
import { spawnSync } from 'node:child_process';

if (process.env.SKIP_MIGRATE === '1') {
  console.log('[migrate] SKIP_MIGRATE=1, dilewati.');
  process.exit(0);
}

if (process.env.VERCEL_ENV !== 'production') {
  console.log(
    `[migrate] VERCEL_ENV=${process.env.VERCEL_ENV ?? '(kosong)'}, bukan production. Dilewati.`
  );
  process.exit(0);
}

/** @param {string} url */
function toDirectUrl(url) {
  const u = new URL(url);
  u.hostname = u.hostname.replace(/-pooler(?=\.)/, '');
  u.searchParams.delete('pgbouncer');
  u.searchParams.delete('connection_limit');
  return u.toString();
}

const source = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!source) {
  console.error('[migrate] DIRECT_URL / DATABASE_URL belum diatur di Vercel.');
  process.exit(1);
}

const directUrl = process.env.DIRECT_URL ? source : toDirectUrl(source);
console.log(`[migrate] Menjalankan migrate deploy ke host ${new URL(directUrl).hostname}`);

const result = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: directUrl }
});
process.exit(result.status ?? 1);
