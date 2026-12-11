/**
 * Logika kajian rutin (M4 Kajian Rutin dan Non-rutin).
 *
 * Modul murni (tanpa DB / HTTP) supaya bisa di-unit-test: validasi input kajian,
 * dan ekspansi kajian rutin mingguan menjadi sesi bertanggal (melewati tanggal libur).
 * Tanggal dan jam dibaca sebagai waktu lokal masjid (Asia/Jakarta).
 */
import { isValidDate, parseTime } from './schedule';

export const SESSION_TYPES = ['once', 'weekly'] as const;
export type SessionType = (typeof SESSION_TYPES)[number];

/** Batas rentang untuk GET /api/study-sessions, supaya ekspansi tidak tak terbatas. */
export const MAX_RANGE_DAYS = 400;
/** Rentang ke depan untuk layar utama dan daftar admin bila tanpa from/to. */
export const ACTIVE_HORIZON_DAYS = 42;

export interface SessionSlot {
	day_of_week: number; // 0 = Ahad ... 6 = Sabtu
	time: string; // HH:MM
}

export interface SessionRule {
	id: number;
	title: string;
	place: string | null;
	type: SessionType;
	date: string; // kajian sekali: tanggalnya; rutin: sama dengan start_date
	time: string; // HH:MM atau HH:MM:SS
	start_date: string | null;
	end_date: string | null;
	slots: SessionSlot[];
	holidays: string[]; // YYYY-MM-DD
	url: string | null;
}

export interface SessionOccurrence extends SessionRule {
	/** Tanggal dan jam sesi ini (untuk kajian sekali sama dengan date/time kajian). */
	date: string;
	time: string; // HH:MM:SS
	is_holiday: boolean;
}

/** Tambah n hari ke tanggal YYYY-MM-DD. */
export function addDays(date: string, n: number): string {
	const d = new Date(`${date}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
}

export function dayOfWeek(date: string): number {
	return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** Selisih hari (b - a). */
export function diffDays(a: string, b: string): number {
	return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

const withSeconds = (t: string) => (t.length === 5 ? `${t}:00` : t.substring(0, 8));

/**
 * Ubah satu kajian menjadi sesi bertanggal dalam rentang [from, to] (inklusif).
 * Kajian sekali: satu sesi bila tanggalnya dalam rentang.
 * Kajian rutin: tiap tanggal yang harinya cocok dengan salah satu slot, dalam
 * [start_date, end_date]; tanggal di `holidays` ditandai `is_holiday`.
 */
export function expandSession(rule: SessionRule, from: string, to: string): SessionOccurrence[] {
	if (rule.type === 'once') {
		if (rule.date < from || rule.date > to) return [];
		return [{ ...rule, time: withSeconds(rule.time), is_holiday: false }];
	}

	const start = rule.start_date ?? rule.date;
	const first = start > from ? start : from;
	const last = rule.end_date && rule.end_date < to ? rule.end_date : to;
	const holidays = new Set(rule.holidays);
	const out: SessionOccurrence[] = [];
	for (let d = first; d <= last; d = addDays(d, 1)) {
		const dow = dayOfWeek(d);
		for (const slot of rule.slots) {
			if (slot.day_of_week !== dow) continue;
			out.push({ ...rule, date: d, time: withSeconds(slot.time), is_holiday: holidays.has(d) });
		}
	}
	return out;
}

/** Ekspansi banyak kajian, terurut waktu (tanggal lalu jam). */
export function expandSessions(
	rules: SessionRule[],
	from: string,
	to: string
): SessionOccurrence[] {
	return rules
		.flatMap((r) => expandSession(r, from, to))
		.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time) || a.id - b.id);
}

/** Teks ringkas sesi rutin: "Rabu 18:30, Sabtu 18:30". */
const DAY_NAMES = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
export function slotsText(slots: SessionSlot[]): string {
	return [...slots]
		.sort((a, b) => a.day_of_week - b.day_of_week || a.time.localeCompare(b.time))
		.map((s) => `${DAY_NAMES[s.day_of_week]} ${s.time.substring(0, 5)}`)
		.join(', ');
}

export interface SessionInput {
	title: string;
	place: string | null;
	type: SessionType;
	date: string;
	time: string; // HH:MM
	start_date: string | null;
	end_date: string | null;
	slots: SessionSlot[];
	holidays: string[];
}

export interface RawSessionInput {
	title?: unknown;
	place?: unknown;
	type?: unknown;
	date?: unknown;
	time?: unknown;
	start_date?: unknown;
	end_date?: unknown;
	slots?: unknown;
	holidays?: unknown;
}

/**
 * Validasi dan rapikan input kajian (sudah digabung dengan data lama pada PUT).
 * Mengembalikan galat pertama dalam bahasa Indonesia, atau data yang sudah dinormalkan.
 */
export function normalizeSessionInput(
	raw: RawSessionInput
): { ok: true; value: SessionInput } | { ok: false; error: string } {
	const title = typeof raw.title === 'string' ? raw.title.trim() : '';
	if (!title) return { ok: false, error: 'Judul kajian wajib diisi.' };
	if (title.length > 255) return { ok: false, error: 'Judul kajian maksimal 255 karakter.' };

	const place = typeof raw.place === 'string' && raw.place.trim() ? raw.place.trim() : null;
	if (place && place.length > 255) return { ok: false, error: 'Tempat maksimal 255 karakter.' };

	const type = raw.type === undefined || raw.type === null || raw.type === '' ? 'once' : raw.type;
	if (type !== 'once' && type !== 'weekly') {
		return { ok: false, error: 'Jenis kajian harus once atau weekly.' };
	}

	if (type === 'once') {
		if (!isValidDate(raw.date)) return { ok: false, error: 'Tanggal kajian wajib diisi.' };
		const minutes = parseTime(typeof raw.time === 'string' ? raw.time : null);
		if (minutes === null) return { ok: false, error: 'Waktu kajian wajib diisi.' };
		return {
			ok: true,
			value: {
				title,
				place,
				type,
				date: raw.date,
				time: (raw.time as string).substring(0, 5),
				start_date: null,
				end_date: null,
				slots: [],
				holidays: []
			}
		};
	}

	// Rutin mingguan
	if (!isValidDate(raw.start_date)) {
		return { ok: false, error: 'Isi tanggal mulai kajian rutin.' };
	}
	const end =
		raw.end_date === undefined || raw.end_date === null || raw.end_date === ''
			? null
			: raw.end_date;
	if (end !== null) {
		if (!isValidDate(end)) return { ok: false, error: 'Tanggal selesai tidak valid.' };
		if (end < raw.start_date) {
			return { ok: false, error: 'Tanggal selesai tidak boleh sebelum tanggal mulai.' };
		}
	}

	if (!Array.isArray(raw.slots) || raw.slots.length === 0) {
		return { ok: false, error: 'Kajian rutin wajib punya minimal satu sesi.' };
	}
	const seen = new Set<string>();
	const slots: SessionSlot[] = [];
	for (const s of raw.slots as Record<string, unknown>[]) {
		const day = s?.day_of_week;
		if (typeof day !== 'number' || !Number.isInteger(day) || day < 0 || day > 6) {
			return { ok: false, error: 'Hari sesi harus 0 (Ahad) sampai 6 (Sabtu).' };
		}
		const t = typeof s.time === 'string' ? s.time : '';
		if (parseTime(t) === null) return { ok: false, error: 'Jam sesi tidak valid.' };
		const key = `${day}-${t.substring(0, 5)}`;
		if (seen.has(key)) continue;
		seen.add(key);
		slots.push({ day_of_week: day, time: t.substring(0, 5) });
	}
	slots.sort((a, b) => a.day_of_week - b.day_of_week || a.time.localeCompare(b.time));

	const holidaysRaw = raw.holidays === undefined || raw.holidays === null ? [] : raw.holidays;
	if (!Array.isArray(holidaysRaw) || !holidaysRaw.every(isValidDate)) {
		return { ok: false, error: 'Tanggal libur tidak valid.' };
	}
	const holidays = [...new Set(holidaysRaw as string[])].sort();

	return {
		ok: true,
		value: {
			title,
			place,
			type,
			// Kolom date/time tetap terisi (tanggal mulai dan jam sesi pertama) supaya kompatibel dengan kode lama.
			date: raw.start_date,
			time: slots[0].time,
			start_date: raw.start_date,
			end_date: end,
			slots,
			holidays
		}
	};
}

/** Tanggal salinan "ke minggu depan": +7 hari; kajian yang sudah lewat dipindah ke hari yang sama pekan ini/depan. */
export function nextWeekDate(date: string, today: string): string {
	if (date >= today) return addDays(date, 7);
	const ahead = (dayOfWeek(date) - dayOfWeek(today) + 7) % 7;
	return addDays(today, ahead === 0 ? 7 : ahead);
}
