/**
 * Pengaturan layar (M5): jeda adzan ke iqamah per sholat dan batas "menjelang sholat".
 * Modul murni (tanpa DB / HTTP) yang dipakai server (validasi) dan klien (default, label).
 */
export const PRAYER_KEYS = ['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya'] as const;
export type PrayerKey = (typeof PRAYER_KEYS)[number];

export const PRAYER_LABELS: Record<PrayerKey, string> = {
	subuh: 'Subuh',
	dzuhur: 'Dzuhur',
	ashar: 'Ashar',
	maghrib: 'Maghrib',
	isya: 'Isya'
};

/** Bentuk body GET/PUT /api/settings/iqamah (menit). */
export interface DisplaySettings extends Record<PrayerKey, number> {
	pre_prayer_minutes: number;
}

export const MIN_MINUTES = 0;
export const MAX_MINUTES = 60;

export const DEFAULT_SETTINGS: DisplaySettings = {
	subuh: 15,
	dzuhur: 10,
	ashar: 10,
	maghrib: 5,
	isya: 10,
	pre_prayer_minutes: 10
};

const FIELDS = [...PRAYER_KEYS, 'pre_prayer_minutes'] as const;

/**
 * Validasi body PUT: semua nilai wajib bilangan bulat 0–60.
 * Mengembalikan `settings` bila valid, atau `errors` per kolom.
 */
export function validateSettings(
	body: unknown
):
	| { settings: DisplaySettings; errors?: undefined }
	| { settings?: undefined; errors: Record<string, string> } {
	const errors: Record<string, string> = {};
	const dto = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
	const out = { ...DEFAULT_SETTINGS };
	for (const field of FIELDS) {
		const value = dto[field];
		const name =
			field === 'pre_prayer_minutes' ? 'Batas menjelang sholat' : `Jeda ${PRAYER_LABELS[field]}`;
		if (typeof value !== 'number' || !Number.isInteger(value)) {
			errors[field] = `${name} harus bilangan bulat (menit).`;
		} else if (value < MIN_MINUTES || value > MAX_MINUTES) {
			errors[field] = `${name} harus antara ${MIN_MINUTES} dan ${MAX_MINUTES} menit.`;
		} else {
			out[field] = value;
		}
	}
	return Object.keys(errors).length ? { errors } : { settings: out };
}
