/**
 * Helper kajian di sisi admin (M4): tipe, tanggal WIB, pengelompokan daftar, ringkasan form.
 * Mengikuti prototipe Admin.dc.html (tab Jadwal Kajian).
 */
import { DAYS, DAYS_SHORT, formatDate } from '$lib/contentSchedule';

/** Libur satu sesi (tanggal + jam). Sesi lain di tanggal yang sama tidak ikut libur. */
export interface Holiday {
	date: string;
	time: string;
}

export interface SessionSlot {
	day_of_week: number; // 0 = Ahad ... 6 = Sabtu
	time: string; // HH:MM
}

/** Satu sesi bertanggal dari GET /api/study-sessions, plus data kajiannya. */
export interface StudySessionItem {
	id: number;
	title: string;
	place: string | null;
	type: 'once' | 'weekly';
	date: string;
	time: string;
	start_date: string | null;
	end_date: string | null;
	slots: SessionSlot[];
	holidays: Holiday[];
	url: string | null;
	is_holiday: boolean;
}

export interface SessionDraft {
	id: number | null;
	title: string;
	place: string;
	type: 'once' | 'weekly';
	date: string;
	time: string;
	start_date: string;
	end_date: string;
	slots: SessionSlot[];
	holidays: Holiday[];
	url: string | null;
}

export { DAYS, DAYS_SHORT, formatDate };

/** Tanggal hari ini (WIB) dalam format YYYY-MM-DD. */
export function todayWib(): string {
	return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

const dnum = (v: string) => Date.parse(`${v}T00:00:00Z`) / 86_400_000;

export const addDays = (v: string, n: number) =>
	new Date((dnum(v) + n) * 86_400_000).toISOString().slice(0, 10);
export const wday = (v: string) => new Date(`${v}T00:00:00Z`).getUTCDay();
export const longDate = (v: string) => `${DAYS[wday(v)]}, ${formatDate(v)}`;

export function relDay(v: string, today: string): string {
	const d = dnum(v) - dnum(today);
	if (d === 0) return 'Hari ini';
	if (d === 1) return 'Besok';
	if (d === -1) return 'Kemarin';
	return d > 0 ? `${d} hari lagi` : `${-d} hari lalu`;
}

export const GROUP_ORDER = ['Hari ini', 'Minggu ini', 'Minggu depan', 'Selanjutnya'] as const;

/** Kelompok daftar: pekan berakhir hari Sabtu. */
export function groupOf(v: string, today: string): string {
	const d = dnum(v) - dnum(today);
	const toSat = 6 - wday(today);
	if (d < 0) return 'Sudah lewat';
	if (d === 0) return 'Hari ini';
	if (d <= toSat) return 'Minggu ini';
	if (d <= toSat + 7) return 'Minggu depan';
	return 'Selanjutnya';
}

export const slotsText = (slots: SessionSlot[]) =>
	[...slots]
		.sort((a, b) => a.day_of_week - b.day_of_week || a.time.localeCompare(b.time))
		.map((s) => `${DAYS[s.day_of_week]} ${s.time}`)
		.join(', ');

export function blankDraft(today: string): SessionDraft {
	return {
		id: null,
		title: '',
		place: '',
		type: 'once',
		date: '',
		time: '13:00',
		start_date: today,
		end_date: '',
		slots: [{ day_of_week: 0, time: '13:00' }],
		holidays: [],
		url: null
	};
}

export function draftFromItem(item: StudySessionItem, today: string): SessionDraft {
	return {
		id: item.id,
		title: item.title,
		place: item.place ?? '',
		type: item.type,
		date: item.type === 'once' ? item.date : '',
		time: item.type === 'once' ? item.time.substring(0, 5) : '13:00',
		start_date: item.start_date ?? today,
		end_date: item.end_date ?? '',
		slots: item.slots.length
			? item.slots.map((s) => ({ ...s }))
			: [{ day_of_week: 0, time: '13:00' }],
		holidays: item.holidays.map((h) => ({ ...h })),
		url: item.url
	};
}

/** Tanggal sesi rutin dalam [from, to], tiap elemen { date, time, holiday }. */
export function expandDraft(d: SessionDraft, from: string, to: string) {
	const out: { date: string; time: string; holiday: boolean }[] = [];
	if (d.type !== 'weekly' || !d.start_date) return out;
	const first = d.start_date > from ? d.start_date : from;
	const last = d.end_date && d.end_date < to ? d.end_date : to;
	for (let v = first; v <= last; v = addDays(v, 1)) {
		for (const s of d.slots) {
			if (s.day_of_week === wday(v)) {
				out.push({
					date: v,
					time: s.time,
					holiday: d.holidays.some((h) => h.date === v && h.time === s.time)
				});
			}
		}
	}
	return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

export function rutinSummary(d: SessionDraft, today: string): string {
	const occ = expandDraft(d, today, addDays(today, 27));
	const libur = occ.filter((o) => o.holiday).length;
	return (
		`Setiap ${slotsText(d.slots)} WIB` +
		(d.end_date ? `, sampai ${formatDate(d.end_date)}` : ', tanpa tanggal selesai') +
		`. Dalam 4 minggu ke depan: ${occ.length - libur} sesi` +
		(libur ? `, ${libur} libur` : '') +
		'.'
	);
}

/** Galat form dalam bahasa Indonesia; string kosong bila valid. */
export function validateDraft(d: SessionDraft, today: string): string {
	if (!d.title.trim()) return 'Judul kajian wajib diisi.';
	if (d.type === 'weekly') {
		if (d.slots.length === 0) return 'Kajian rutin wajib punya minimal satu sesi.';
		if (d.slots.some((s) => !s.time)) return 'Isi jam untuk setiap sesi.';
		if (!d.start_date) return 'Isi tanggal mulai kajian rutin.';
		if (d.end_date && d.end_date < d.start_date) {
			return 'Tanggal selesai tidak boleh sebelum tanggal mulai.';
		}
		return '';
	}
	if (!d.date || !d.time) return 'Tanggal dan waktu wajib diisi.';
	if (d.date < today) return 'Tanggal sudah lewat, kajian ini tidak akan tampil di layar.';
	return '';
}
