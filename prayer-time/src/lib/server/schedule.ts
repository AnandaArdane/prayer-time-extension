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
	const day = checkDay(rule, local.date, local.dayOfWeek);
	if (day) return day;
	if (!inWindows(local.minutes, dailyWindows(rule, prayerTimes))) return 'off_hours';
	return 'live';
}

/** Cek tanggal dan hari (tanpa jam). Null = tanggal itu termasuk masa dan hari tayang. */
function checkDay(
	rule: ScheduleRule,
	date: string,
	dayOfWeek: number
): Exclude<ContentStatus, 'live' | 'inactive'> | null {
	if (rule.end_date && date > rule.end_date) return 'ended';
	if (rule.start_date && date < rule.start_date) return 'scheduled';
	if (rule.days_of_week.length > 0 && !rule.days_of_week.includes(dayOfWeek)) return 'off_hours';
	return null;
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

// ---------------------------------------------------------------------------
// Prioritas (M3)
// ---------------------------------------------------------------------------

/**
 * Aturan konten prioritas: bila ada ≥1 konten prioritas yang sedang tayang,
 * hanya konten prioritas yang diputar (semuanya, kalau bersinggungan).
 * Tanpa konten prioritas, daftar dikembalikan apa adanya.
 */
export function applyPriority<T extends { is_priority: boolean }>(live: T[]): T[] {
	const priority = live.filter((item) => item.is_priority);
	return priority.length > 0 ? priority : live;
}

// ---------------------------------------------------------------------------
// Timeline harian (M3)
// ---------------------------------------------------------------------------

/** Layar Adzan tampil 5 menit sejak waktu sholat; slide berhenti selama itu. */
export const ADZAN_MINUTES = 5;
/** Rentang tampilan timeline: 04:00–22:00 WIB. */
export const TIMELINE_START = 4 * 60;
export const TIMELINE_END = 22 * 60;
/** Celah kosong baru dihitung bila layar kosong minimal sekian menit. */
export const GAP_MIN_MINUTES = 10;

const DAY_NAMES = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const PRAYER_LABELS: Record<Prayer, string> = {
	fajr: 'Subuh',
	dhuhr: 'Dzuhur',
	asr: 'Ashar',
	maghrib: 'Maghrib',
	isha: 'Isya'
};

function formatDateId(value: string): string {
	const [y, m, d] = value.split('-').map(Number);
	return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Hari dalam minggu (0 = Ahad) untuk tanggal YYYY-MM-DD. */
export function dayOfWeek(date: string): number {
	return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** Tanggal YYYY-MM-DD digeser n hari. */
export function addDays(date: string, n: number): string {
	const d = new Date(`${date}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().substring(0, 10);
}

export interface TimelineInput {
	id: number;
	title: string;
	rule: ScheduleRule;
	is_priority: boolean;
	duration_seconds: number;
	image_count: number;
}

/**
 * Alasan konten tidak tayang di tanggal itu ('' = tayang).
 * Memakai aturan yang sama dengan computeStatus (tanggal, hari, aktif, gambar).
 */
export function offReason(
	input: Pick<TimelineInput, 'rule' | 'image_count'>,
	date: string,
	prayerTimes?: PrayerTimes | null
): string {
	const { rule } = input;
	// Konten yang dimatikan otomatis tetap punya riwayat tayang sampai tanggal selesainya.
	if (!rule.active && !rule.auto_disabled_at) return 'Dinonaktifkan';
	const dow = dayOfWeek(date);
	if (rule.days_of_week.length > 0 && !rule.days_of_week.includes(dow)) {
		const days = [...rule.days_of_week].sort().map((d) => DAY_NAMES[d]);
		return `Hanya ${days.join(', ')}`;
	}
	if (rule.start_date && date < rule.start_date)
		return `Mulai tayang ${formatDateId(rule.start_date)}`;
	if (rule.end_date && date > rule.end_date)
		return `Berakhir ${formatDateId(rule.end_date)}, sudah dimatikan otomatis`;
	if (!rule.active) return 'Dinonaktifkan';
	if (input.image_count < 1) return 'Belum ada gambar';
	if (rule.schedule_mode === 'prayer_relative' && dailyWindows(rule, prayerTimes).length === 0)
		return 'Waktu sholat belum tersedia';
	return '';
}

export interface TimelineWindow {
	start: number; // menit sejak 00:00 WIB
	end: number;
	held: boolean; // ditahan konten prioritas
	prayer?: Prayer; // untuk jendela relatif sholat
}

export interface TimelineContent {
	id: number;
	title: string;
	is_priority: boolean;
	duration_seconds: number;
	windows: TimelineWindow[];
	reason: string;
	airtime_minutes: number; // perkiraan menit benar-benar di layar
	held_minutes: number;
}

export interface Timeline {
	date: string;
	day_of_week: number;
	range: { start: number; end: number };
	prayers: Array<{ key: Prayer; label: string; time: string; minutes: number }>;
	adzan_blocks: Array<{ prayer: Prayer; start: number; end: number }>;
	priority_zones: Array<{ start: number; end: number }>;
	gaps: Array<{ start: number; end: number }>;
	contents: TimelineContent[];
}

const DAY_MINUTES = 24 * 60;

function mergeSpans(spans: Array<[number, number]>): Array<[number, number]> {
	const sorted = spans.map((s) => [...s] as [number, number]).sort((a, b) => a[0] - b[0]);
	const out: Array<[number, number]> = [];
	for (const s of sorted) {
		const last = out[out.length - 1];
		if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
		else out.push(s);
	}
	return out;
}

/** Potong jendela menjadi bagian tayang dan bagian yang ditahan zona prioritas. */
function splitByZones(
	start: number,
	end: number,
	zones: Array<[number, number]>
): Array<[number, number, boolean]> {
	const out: Array<[number, number, boolean]> = [];
	let cur = start;
	for (const [zs, ze] of zones) {
		if (ze <= cur || zs >= end) continue;
		if (zs > cur) out.push([cur, zs, false]);
		out.push([Math.max(cur, zs), Math.min(end, ze), true]);
		cur = Math.min(end, ze);
	}
	if (cur < end) out.push([cur, end, false]);
	return out;
}

/**
 * Rencana tayang satu hari: jendela per konten (dengan bagian yang ditahan prioritas),
 * waktu sholat, blok Adzan, zona prioritas, dan celah kosong di rentang 04:00–22:00.
 * Murni: waktu sholat diberikan dari luar.
 */
export function buildTimeline(
	items: TimelineInput[],
	date: string,
	prayerTimes?: PrayerTimes | null
): Timeline {
	const prayers = PRAYERS.flatMap((key) => {
		const minutes = parseTime(prayerTimes?.[key]);
		return minutes === null
			? []
			: [{ key, label: PRAYER_LABELS[key], time: prayerTimes![key]!.substring(0, 5), minutes }];
	});
	const adzan = prayers.map((p) => ({
		prayer: p.key,
		start: p.minutes,
		end: p.minutes + ADZAN_MINUTES
	}));

	const planned = items.map((item) => {
		const reason = offReason(item, date, prayerTimes);
		const raw: Array<[number, number, Prayer | undefined]> = [];
		if (!reason) {
			const rule = item.rule;
			if (rule.schedule_mode === 'prayer_relative') {
				for (const prayer of rule.prayers as Prayer[]) {
					const w = dailyWindows({ ...rule, prayers: [prayer] }, prayerTimes);
					for (const [s, e] of w) raw.push([Math.max(0, s), Math.min(DAY_MINUTES, e), prayer]);
				}
			} else {
				for (const [s, e] of dailyWindows(rule, prayerTimes)) raw.push([s, e, undefined]);
			}
		}
		return { item, reason, raw: raw.filter(([s, e]) => e > s) };
	});

	const zones = mergeSpans(
		planned
			.filter((p) => p.item.is_priority)
			.flatMap((p) => p.raw.map(([s, e]): [number, number] => [s, e]))
	);

	const contents: TimelineContent[] = planned.map(({ item, reason, raw }) => ({
		id: item.id,
		title: item.title,
		is_priority: item.is_priority,
		duration_seconds: item.duration_seconds,
		reason,
		windows: raw.flatMap(([s, e, prayer]) =>
			(item.is_priority
				? [[s, e, false] as [number, number, boolean]]
				: splitByZones(s, e, zones)
			).map(([ws, we, held]) => ({ start: ws, end: we, held, ...(prayer ? { prayer } : {}) }))
		),
		airtime_minutes: 0,
		held_minutes: 0
	}));

	// Simulasi per menit: siapa di layar, siapa ditahan, kapan kosong.
	const inAdzan = (t: number) => adzan.some((a) => t >= a.start && t < a.end);
	const covers = (c: TimelineContent, t: number, held: boolean) =>
		c.windows.some((w) => w.held === held && t >= w.start && t < w.end);
	// Lama satu giliran per konten: durasi × jumlah gambar dalam grup.
	const turn = new Map(items.map((i) => [i.id, i.duration_seconds * Math.max(1, i.image_count)]));
	const airtime = new Map<number, number>();
	const gaps: Array<{ start: number; end: number }> = [];
	let gapStart: number | null = null;
	for (let t = 0; t < DAY_MINUTES; t++) {
		const adz = inAdzan(t);
		const onScreen = adz ? [] : contents.filter((c) => covers(c, t, false));
		const loop = onScreen.reduce((sum, c) => sum + turn.get(c.id)!, 0);
		for (const c of onScreen) airtime.set(c.id, (airtime.get(c.id) ?? 0) + turn.get(c.id)! / loop);
		if (!adz) for (const c of contents) if (covers(c, t, true)) c.held_minutes++;
		const empty = !adz && onScreen.length === 0 && t >= TIMELINE_START && t < TIMELINE_END;
		if (empty && gapStart === null) gapStart = t;
		if (!empty && gapStart !== null) {
			if (t - gapStart >= GAP_MIN_MINUTES) gaps.push({ start: gapStart, end: t });
			gapStart = null;
		}
	}
	if (gapStart !== null && TIMELINE_END - gapStart >= GAP_MIN_MINUTES)
		gaps.push({ start: gapStart, end: TIMELINE_END });
	for (const c of contents) c.airtime_minutes = Math.round(airtime.get(c.id) ?? 0);

	return {
		date,
		day_of_week: dayOfWeek(date),
		range: { start: TIMELINE_START, end: TIMELINE_END },
		prayers,
		adzan_blocks: adzan,
		priority_zones: zones.map(([start, end]) => ({ start, end })),
		gaps,
		contents
	};
}
