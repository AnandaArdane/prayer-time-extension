/**
 * Logika jadwal tayang konten (M1 Waktu Tayang Konten).
 *
 * Modul ini murni (tanpa DB / HTTP) supaya bisa di-unit-test dan dipakai ulang
 * oleh endpoint konten aktif, status di daftar admin, dan timeline (M3).
 * Semua tanggal dan jam dibaca sebagai waktu lokal masjid (Asia/Jakarta).
 */

export const TIME_ZONE = 'Asia/Jakarta';

export const SCHEDULE_MODES = ['always', 'fixed_time', 'prayer_relative'] as const;
export type ScheduleMode = (typeof SCHEDULE_MODES)[number];

export const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export type Prayer = (typeof PRAYERS)[number];

export const CONTENT_STATUSES = ['live', 'scheduled', 'off_hours', 'ended', 'inactive'] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

export const DURATION_MIN = 3;
export const DURATION_MAX = 60;
export const DURATION_DEFAULT = 6;
export const OFFSET_MAX_MINUTES = 180;

/** Waktu sholat hari itu dalam format "HH:MM" (WIB). */
export type PrayerTimes = Partial<Record<Prayer, string>>;

export interface ScheduleRule {
	active: boolean;
	start_date: string | null; // YYYY-MM-DD
	end_date: string | null; // YYYY-MM-DD
	days_of_week: number[]; // 0 = Ahad ... 6 = Sabtu; kosong = setiap hari
	schedule_mode: ScheduleMode;
	start_time: string | null; // HH:MM
	end_time: string | null; // HH:MM
	prayers: string[];
	minutes_before: number;
	minutes_after: number;
	auto_disabled_at?: Date | string | null;
}

export interface LocalMoment {
	date: string; // YYYY-MM-DD
	dayOfWeek: number; // 0 = Ahad
	minutes: number; // menit sejak 00:00
}

const dtf = new Intl.DateTimeFormat('en-CA', {
	timeZone: TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	weekday: 'short',
	hourCycle: 'h23'
});

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Ubah instant menjadi tanggal, hari, dan menit lokal Asia/Jakarta. */
export function toLocalMoment(now: Date): LocalMoment {
	const parts: Record<string, string> = {};
	for (const p of dtf.formatToParts(now)) parts[p.type] = p.value;
	return {
		date: `${parts.year}-${parts.month}-${parts.day}`,
		dayOfWeek: WEEKDAYS[parts.weekday],
		minutes: Number(parts.hour) * 60 + Number(parts.minute)
	};
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseTime(value: string | null | undefined): number | null {
	if (!value) return null;
	const m = TIME_RE.exec(value.substring(0, 5));
	if (!m) return null;
	return Number(m[1]) * 60 + Number(m[2]);
}

export function isValidDate(value: unknown): value is string {
	if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
	const d = new Date(`${value}T00:00:00Z`);
	return !isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

/** Jendela tayang (menit sejak 00:00) untuk hari ini. */
export function dailyWindows(
	rule: ScheduleRule,
	prayerTimes?: PrayerTimes | null
): Array<[number, number]> {
	if (rule.schedule_mode === 'fixed_time') {
		const start = parseTime(rule.start_time);
		const end = parseTime(rule.end_time);
		if (start === null || end === null) return [];
		return [[start, end]];
	}
	if (rule.schedule_mode === 'prayer_relative') {
		if (!prayerTimes) return [];
		const windows: Array<[number, number]> = [];
		for (const prayer of rule.prayers) {
			const t = parseTime(prayerTimes[prayer as Prayer]);
			if (t === null) continue;
			windows.push([t - (rule.minutes_before || 0), t + (rule.minutes_after || 0)]);
		}
		return windows;
	}
	return [[0, 24 * 60]];
}

function inWindows(minutes: number, windows: Array<[number, number]>): boolean {
	return windows.some(([start, end]) => minutes >= start && minutes < end);
}

/** Konten aktif tapi tanggal selesai sudah lewat: perlu dinonaktifkan otomatis (K4). */
export function isExpired(rule: ScheduleRule, now: Date): boolean {
	if (!rule.end_date) return false;
	return toLocalMoment(now).date > rule.end_date;
}

/**
 * Status konten di daftar admin:
 * - inactive: dimatikan manual
 * - ended: dimatikan otomatis karena tanggal selesai lewat (atau sudah lewat dan menunggu dimatikan)
 * - scheduled: tanggal mulai belum tiba
 * - off_hours: di luar hari atau jam tayang
 * - live: sedang tayang
 */
export function computeStatus(
	rule: ScheduleRule,
	now: Date,
	prayerTimes?: PrayerTimes | null
): ContentStatus {
	const local = toLocalMoment(now);
	if (!rule.active) return rule.auto_disabled_at ? 'ended' : 'inactive';
	if (rule.end_date && local.date > rule.end_date) return 'ended';
	if (rule.start_date && local.date < rule.start_date) return 'scheduled';
	if (rule.days_of_week.length > 0 && !rule.days_of_week.includes(local.dayOfWeek))
		return 'off_hours';
	if (!inWindows(local.minutes, dailyWindows(rule, prayerTimes))) return 'off_hours';
	return 'live';
}

export function isLive(rule: ScheduleRule, now: Date, prayerTimes?: PrayerTimes | null): boolean {
	return computeStatus(rule, now, prayerTimes) === 'live';
}

export type ScheduleErrors = Record<string, string>;

/** Validasi aturan jadwal. Mengembalikan pesan error per field (kosong = valid). */
export function validateSchedule(
	input: ScheduleRule & { duration_seconds: number }
): ScheduleErrors {
	const errors: ScheduleErrors = {};

	if (!SCHEDULE_MODES.includes(input.schedule_mode)) {
		errors.schedule_mode = 'Mode jadwal harus always, fixed_time, atau prayer_relative.';
	}

	if (
		!Number.isInteger(input.duration_seconds) ||
		input.duration_seconds < DURATION_MIN ||
		input.duration_seconds > DURATION_MAX
	) {
		errors.duration_seconds = `Durasi harus bilangan bulat ${DURATION_MIN} sampai ${DURATION_MAX} detik.`;
	}

	if (input.start_date !== null && !isValidDate(input.start_date)) {
		errors.start_date = 'Tanggal mulai tidak valid (format YYYY-MM-DD).';
	}
	if (input.end_date !== null && !isValidDate(input.end_date)) {
		errors.end_date = 'Tanggal selesai tidak valid (format YYYY-MM-DD).';
	}
	if (
		!errors.start_date &&
		!errors.end_date &&
		input.start_date &&
		input.end_date &&
		input.end_date < input.start_date
	) {
		errors.end_date = 'Tanggal selesai tidak boleh sebelum tanggal mulai.';
	}

	if (
		!Array.isArray(input.days_of_week) ||
		input.days_of_week.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
	) {
		errors.days_of_week = 'Hari tayang harus berisi angka 0 (Ahad) sampai 6 (Sabtu).';
	}

	if (input.schedule_mode === 'fixed_time') {
		const start = parseTime(input.start_time);
		const end = parseTime(input.end_time);
		if (start === null) errors.start_time = 'Jam mulai wajib diisi (HH:MM).';
		if (end === null) errors.end_time = 'Jam selesai wajib diisi (HH:MM).';
		if (start !== null && end !== null && end <= start) {
			errors.end_time = 'Jam selesai harus setelah jam mulai.';
		}
	}

	if (input.schedule_mode === 'prayer_relative') {
		if (!Array.isArray(input.prayers) || input.prayers.length === 0) {
			errors.prayers = 'Pilih minimal satu waktu sholat.';
		} else if (input.prayers.some((p) => !PRAYERS.includes(p as Prayer))) {
			errors.prayers = 'Waktu sholat tidak dikenal.';
		}
		for (const field of ['minutes_before', 'minutes_after'] as const) {
			const v = input[field];
			if (!Number.isInteger(v) || v < 0 || v > OFFSET_MAX_MINUTES) {
				errors[field] = `Menit harus 0 sampai ${OFFSET_MAX_MINUTES}.`;
			}
		}
	}

	return errors;
}
