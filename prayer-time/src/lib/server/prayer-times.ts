import { env } from '$env/dynamic/private';
import { getTimingsByCoordinate } from './aladhan';
import type { PrayerTimes } from './schedule';

/** Lokasi default bila layar tidak mengirim koordinat (sama dengan default layar: Jakarta). */
export const DEFAULT_LATITUDE = Number(env.DEFAULT_LATITUDE || -6.1751);
export const DEFAULT_LONGITUDE = Number(env.DEFAULT_LONGITUDE || 106.865);

const cache = new Map<string, { value: PrayerTimes; expires: number }>();
const TTL_MS = 6 * 60 * 60 * 1000;

const hhmm = (t: string) => t.substring(0, 5);

/**
 * Waktu sholat (HH:MM) untuk satu tanggal dan lokasi, di-cache di memori
 * supaya endpoint konten aktif tidak memanggil Aladhan tiap menit.
 * Null bila Aladhan gagal; konten relatif sholat lalu dianggap di luar jam tayang.
 */
export async function getPrayerTimes(
	dateStr: string,
	latitude = DEFAULT_LATITUDE,
	longitude = DEFAULT_LONGITUDE
): Promise<PrayerTimes | null> {
	const key = `${dateStr}:${latitude.toFixed(2)}:${longitude.toFixed(2)}`;
	const hit = cache.get(key);
	if (hit && hit.expires > Date.now()) return hit.value;

	try {
		const t = await getTimingsByCoordinate(latitude, longitude, dateStr);
		const value: PrayerTimes = {
			fajr: hhmm(t.Fajr),
			dhuhr: hhmm(t.Dhuhr),
			asr: hhmm(t.Asr),
			maghrib: hhmm(t.Maghrib),
			isha: hhmm(t.Isha)
		};
		if (cache.size > 500) cache.clear();
		cache.set(key, { value, expires: Date.now() + TTL_MS });
		return value;
	} catch (error) {
		console.error('Failed to load prayer times for schedule:', error);
		return null;
	}
}
