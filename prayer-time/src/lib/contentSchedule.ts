/**
 * Tipe dan teks bantu untuk jadwal tayang konten (M1).
 * Logika "tayang atau tidak" ada di backend-js (services/schedule.ts);
 * di sini hanya ringkasan, label, dan validasi form.
 */

export type ScheduleMode = 'always' | 'fixed_time' | 'prayer_relative';
export type PrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
export type ContentStatus = 'live' | 'scheduled' | 'off_hours' | 'ended' | 'inactive';

export interface ContentImage {
	id: number;
	order_index: number;
	url: string;
}

export interface ContentSchedule {
	start_date: string | null;
	end_date: string | null;
	days_of_week: number[];
	schedule_mode: ScheduleMode;
	start_time: string | null;
	end_time: string | null;
	prayers: PrayerKey[];
	minutes_before: number;
	minutes_after: number;
	duration_seconds: number;
}

export interface Content extends ContentSchedule {
	id: number;
	title: string;
	active: boolean;
	url: string;
	images: ContentImage[];
	auto_disabled_at: string | null;
	status?: ContentStatus;
	/** M3: selama jendela tayangnya, konten biasa ditahan. */
	is_priority?: boolean;
}

/**
 * Warna latar per konten (palet prototipe), dipilih dari id konten.
 * [latar, tinta ikon di kartu, tinta teks di batang timeline]
 */
export const TILES: [string, string, string][] = [
	['#ded9d1', '#4a4643', '#3a3533'],
	['#e2dbd1', '#5e564d', '#3a3533'],
	['#c4b9af', '#3a3533', '#3a3533'],
	['#797166', '#f7f6f3', '#ffffff'],
	['#4a4643', '#ded9d1', '#ffffff'],
	['#d1c7bd', '#4a433d', '#3a3533']
];
export const tileFor = (id: number) =>
	TILES[(((id - 1) % TILES.length) + TILES.length) % TILES.length];

/**
 * Peringatan saklar prioritas (prototipe admin): prioritas yang jendelanya panjang
 * menahan konten biasa terlalu lama. Hanya peringatan, simpan tetap boleh.
 */
export function priorityWarning(
	isPriority: boolean,
	scheduled: boolean,
	s: Pick<
		ContentSchedule,
		'schedule_mode' | 'start_time' | 'end_time' | 'minutes_before' | 'minutes_after'
	>
): string {
	if (!isPriority) return '';
	if (!scheduled || s.schedule_mode === 'always')
		return 'Konten ini tampil sepanjang hari. Kalau dijadikan prioritas, semua konten biasa tidak akan pernah tampil. Atur jam tayang atau pilih relatif waktu sholat.';
	if (s.schedule_mode === 'fixed_time' && s.start_time && s.end_time) {
		const [ah, am] = s.start_time.split(':').map(Number);
		const [bh, bm] = s.end_time.split(':').map(Number);
		const w = bh * 60 + bm - (ah * 60 + am);
		if (w >= 180)
			return `Jendela tayangnya ${Math.round(w / 60)} jam. Selama itu konten biasa tertahan. Prioritas paling pas untuk jendela pendek.`;
	}
	if (
		s.schedule_mode === 'prayer_relative' &&
		(Number(s.minutes_before) || 0) + (Number(s.minutes_after) || 0) >= 180
	)
		return 'Jendela sekitar sholat ini panjang. Konten biasa akan lama tertahan.';
	return '';
}

export const DURATION_MIN = 3;
export const DURATION_MAX = 60;
export const DURATION_DEFAULT = 6;
export const OFFSET_MAX = 180;

export const DAYS = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
export const DAYS_SHORT = ['Ahd', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export const PRAYERS: { key: PrayerKey; label: string }[] = [
	{ key: 'fajr', label: 'Subuh' },
	{ key: 'dhuhr', label: 'Dzuhur' },
	{ key: 'asr', label: 'Ashar' },
	{ key: 'maghrib', label: 'Maghrib' },
	{ key: 'isha', label: 'Isya' }
];

/** Warna status mengikuti prototipe admin (Admin.dc.html). */
export const STATUS_META: Record<
	ContentStatus,
	{ label: string; className: string; bg: string; fg: string; dot: string }
> = {
	live: {
		label: 'Sedang tayang',
		className: 'bg-[#dcfce7] text-[#166534]',
		bg: '#dcfce7',
		fg: '#166534',
		dot: '#16a34a'
	},
	scheduled: {
		label: 'Terjadwal',
		className: 'bg-[#e0ecfb] text-[#1e4f8a]',
		bg: '#e0ecfb',
		fg: '#1e4f8a',
		dot: '#2563eb'
	},
	off_hours: {
		label: 'Di luar jam tayang',
		className: 'bg-[#fff7ed] text-[#9a3412]',
		bg: '#fff7ed',
		fg: '#9a3412',
		dot: '#ea580c'
	},
	ended: {
		label: 'Berakhir',
		className: 'bg-[#ede9e4] text-[#4a4643]',
		bg: '#ede9e4',
		fg: '#4a4643',
		dot: '#8e8378'
	},
	inactive: {
		label: 'Non-aktif',
		className: 'bg-[#fbebeb] text-[#9b2c2c]',
		bg: '#fbebeb',
		fg: '#9b2c2c',
		dot: '#b33d3d'
	}
};

/** Kartu ringkasan di atas daftar. "Terjadwal" mencakup yang di luar jam tayang. */
export type SummaryFilter = 'live' | 'scheduled' | 'ended' | 'inactive';
export const SUMMARY_TILES: { key: SummaryFilter; label: string; statuses: ContentStatus[] }[] = [
	{ key: 'live', label: 'Sedang tayang', statuses: ['live'] },
	{ key: 'scheduled', label: 'Terjadwal', statuses: ['scheduled', 'off_hours'] },
	{ key: 'ended', label: 'Berakhir', statuses: ['ended'] },
	{ key: 'inactive', label: 'Non-aktif', statuses: ['inactive'] }
];

export const STATUS_ORDER: ContentStatus[] = [
	'live',
	'scheduled',
	'off_hours',
	'ended',
	'inactive'
];

export function emptySchedule(): ContentSchedule {
	return {
		start_date: null,
		end_date: null,
		days_of_week: [],
		schedule_mode: 'always',
		start_time: null,
		end_time: null,
		prayers: [],
		minutes_before: 30,
		minutes_after: 15,
		duration_seconds: DURATION_DEFAULT
	};
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** "2027-06-01" -> "1 Jun 2027" */
export function formatDate(value: string | null | undefined, withYear = true): string {
	if (!value) return '';
	const [y, m, d] = value.substring(0, 10).split('-').map(Number);
	return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ''}`;
}

function joinIndo(items: string[]): string {
	if (items.length <= 1) return items.join('');
	return `${items.slice(0, -1).join(', ')} dan ${items[items.length - 1]}`;
}

function daysText(days: number[]): string {
	if (days.length === 0 || days.length === 7) return 'Setiap hari';
	const sorted = [...days].sort();
	if (sorted.join() === '1,2,3,4,5') return 'Senin sampai Jumat';
	if (sorted.join() === '0,6') return 'Tiap akhir pekan';
	return `Tiap ${joinIndo(sorted.map((d) => DAYS[d]))}`;
}

function prayersText(prayers: PrayerKey[]): string {
	if (prayers.length === 5) return 'setiap sholat';
	return joinIndo(PRAYERS.filter((p) => prayers.includes(p.key)).map((p) => p.label));
}

function timeText(s: ContentSchedule): string {
	if (s.schedule_mode === 'fixed_time') {
		return `jam ${s.start_time || '--:--'} sampai ${s.end_time || '--:--'} WIB`;
	}
	if (s.schedule_mode === 'prayer_relative') {
		const target = s.prayers.length ? prayersText(s.prayers) : '(pilih sholat)';
		const before = Number(s.minutes_before) || 0;
		const after = Number(s.minutes_after) || 0;
		const from = before > 0 ? `${before} menit sebelum` : 'saat';
		const to = after > 0 ? `${after} menit sesudah` : 'tepat';
		return `${from} sampai ${to} ${target}`;
	}
	return 'sepanjang hari';
}

function dateText(s: ContentSchedule): string {
	if (s.start_date && s.end_date)
		return `${formatDate(s.start_date)} sampai ${formatDate(s.end_date)}`;
	if (s.start_date) return `mulai ${formatDate(s.start_date)}`;
	if (s.end_date) return `sampai ${formatDate(s.end_date)}`;
	return '';
}

/** Kalimat ringkasan, mis. "Tiap Jumat, 30 menit sebelum sampai 15 menit sesudah Dzuhur, 10 dtk". */
export function scheduleSummary(s: ContentSchedule): string {
	const parts: string[] = [];
	const hasDays = s.days_of_week.length > 0 && s.days_of_week.length < 7;
	const isAlways = s.schedule_mode === 'always' && !hasDays && !s.start_date && !s.end_date;
	if (isAlways) {
		parts.push('Selalu tayang');
	} else {
		parts.push(daysText(s.days_of_week));
		if (s.schedule_mode !== 'always') parts.push(timeText(s));
		const dates = dateText(s);
		if (dates) parts.push(dates);
	}
	parts.push(`${s.duration_seconds} dtk`);
	return parts.join(', ');
}

/** Apakah jadwal punya aturan (bukan "Selalu"). */
export function isScheduled(s: ContentSchedule): boolean {
	return (
		s.schedule_mode !== 'always' ||
		!!s.start_date ||
		!!s.end_date ||
		(s.days_of_week.length > 0 && s.days_of_week.length < 7)
	);
}

/**
 * Kalimat jadwal di kartu daftar, format prototipe admin, mis.
 * "Tiap Jumat · 30 mnt sebelum sampai 15 mnt sesudah Dzuhur."
 */
export function cardSchedule(item: Content): string {
	if (item.status === 'ended' && item.end_date)
		return `Berakhir ${formatDate(item.end_date)}, dinonaktifkan otomatis.`;
	if (!isScheduled(item)) return 'Selalu tayang selama aktif.';
	const parts: string[] = [];
	const days = item.days_of_week;
	parts.push(
		days.length === 0 || days.length === 7
			? 'Setiap hari'
			: `Tiap ${[...days]
					.sort()
					.map((d) => DAYS[d])
					.join(', ')}`
	);
	if (item.schedule_mode === 'fixed_time')
		parts.push(`${item.start_time || '--:--'} sampai ${item.end_time || '--:--'} WIB`);
	if (item.schedule_mode === 'prayer_relative') {
		const names = PRAYERS.filter((p) => item.prayers.includes(p.key)).map((p) => p.label);
		parts.push(
			names.length
				? `${item.minutes_before} mnt sebelum sampai ${item.minutes_after} mnt sesudah ${names.length === 5 ? 'setiap sholat' : names.join(', ')}`
				: 'belum ada sholat acuan'
		);
	}
	if (item.start_date && item.end_date)
		parts.push(`${formatDate(item.start_date)} sampai ${formatDate(item.end_date)}`);
	else if (item.start_date) parts.push(`mulai ${formatDate(item.start_date)}`);
	else if (item.end_date) parts.push(`sampai ${formatDate(item.end_date)}`);
	return parts.join(' · ') + '.';
}

/** Teks tambahan di samping label status. */
export function statusNote(item: Content): string {
	if (item.status === 'scheduled' && item.start_date)
		return `Mulai ${formatDate(item.start_date, false)}`;
	if (item.status === 'ended') {
		const end = item.end_date ? `Berakhir ${formatDate(item.end_date, false)}` : 'Berakhir';
		return item.auto_disabled_at ? `${end}, dinonaktifkan otomatis` : end;
	}
	return '';
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Validasi form, sama dengan aturan di backend. Kunci = nama field API. */
export function validateForm(
	s: ContentSchedule & { title: string; active: boolean },
	imageCount: number
): Record<string, string> {
	const e: Record<string, string> = {};
	if (!s.title.trim()) e.title = 'Judul wajib diisi.';
	if (imageCount < 1) e.images = 'Minimal satu gambar.';
	const d = Number(s.duration_seconds);
	if (!Number.isInteger(d) || d < DURATION_MIN || d > DURATION_MAX)
		e.duration_seconds = `Durasi ${DURATION_MIN} sampai ${DURATION_MAX} detik.`;
	if (s.start_date && s.end_date && s.end_date < s.start_date)
		e.end_date = 'Tanggal selesai tidak boleh sebelum tanggal mulai.';
	if (s.schedule_mode === 'fixed_time') {
		if (!s.start_time || !TIME_RE.test(s.start_time)) e.start_time = 'Jam mulai wajib diisi.';
		if (!s.end_time || !TIME_RE.test(s.end_time)) e.end_time = 'Jam selesai wajib diisi.';
		if (!e.start_time && !e.end_time && s.end_time! <= s.start_time!)
			e.end_time = 'Jam selesai harus setelah jam mulai.';
	}
	if (s.schedule_mode === 'prayer_relative') {
		if (s.prayers.length === 0) e.prayers = 'Pilih minimal satu waktu sholat.';
		for (const f of ['minutes_before', 'minutes_after'] as const) {
			const v = Number(s[f]);
			if (!Number.isInteger(v) || v < 0 || v > OFFSET_MAX) e[f] = `Menit 0 sampai ${OFFSET_MAX}.`;
		}
	}
	return e;
}
