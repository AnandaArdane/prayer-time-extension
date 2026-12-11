import { describe, expect, it } from 'vitest';
import {
	applyPriority,
	buildTimeline,
	computeStatus,
	offReason,
	type ScheduleRule,
	type TimelineInput
} from './schedule';

const base: ScheduleRule = {
	active: true,
	start_date: null,
	end_date: null,
	days_of_week: [],
	schedule_mode: 'always',
	start_time: null,
	end_time: null,
	prayers: [],
	minutes_before: 0,
	minutes_after: 0,
	auto_disabled_at: null
};

// Waktu sholat di-mock (tidak memanggil Aladhan). Jumat 11 Des 2026.
const prayerTimes = {
	fajr: '04:05',
	dhuhr: '11:45',
	asr: '15:10',
	maghrib: '18:00',
	isha: '19:15'
};
const fridayAt = (hhmm: string) => new Date(`2026-12-11T${hhmm}:00+07:00`);

const item = (
	id: number,
	title: string,
	rule: Partial<ScheduleRule>,
	is_priority = false,
	duration_seconds = 6
): TimelineInput => ({
	id,
	title,
	rule: { ...base, ...rule },
	is_priority,
	duration_seconds,
	image_count: 1
});

const matikanHp = item(
	1,
	'Pengingat Matikan HP',
	{
		schedule_mode: 'prayer_relative',
		prayers: ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'],
		minutes_before: 15,
		minutes_after: 10
	},
	true
);
const jumat = item(
	2,
	'Pengumuman Sholat Jumat',
	{
		days_of_week: [5],
		schedule_mode: 'prayer_relative',
		prayers: ['dhuhr'],
		minutes_before: 30,
		minutes_after: 15
	},
	true,
	10
);
const infaq = item(3, 'Info Infaq', {
	schedule_mode: 'fixed_time',
	start_time: '05:00',
	end_time: '21:00'
});
const poster = item(4, 'Poster Kajian', {});
const all = [matikanHp, jumat, infaq, poster];

/** Logika yang sama dengan GET /api/contents/active. */
const activeAt = (items: TimelineInput[], now: Date) =>
	applyPriority(
		items.filter((i) => computeStatus(i.rule, now, prayerTimes) === 'live').map((i) => ({ ...i }))
	).map((i) => i.title);

describe('aturan prioritas (konten aktif)', () => {
	it('satu konten prioritas aktif: hanya itu yang diputar', () => {
		expect(activeAt(all, fridayAt('11:20'))).toEqual(['Pengumuman Sholat Jumat']);
	});

	it('prioritas bersinggungan: semuanya dikembalikan bersama (skenario Jumat 11:30)', () => {
		expect(activeAt(all, fridayAt('11:30'))).toEqual([
			'Pengingat Matikan HP',
			'Pengumuman Sholat Jumat'
		]);
	});

	it('tanpa prioritas aktif: perilaku sama seperti sebelumnya', () => {
		expect(activeAt(all, fridayAt('12:30'))).toEqual(['Info Infaq', 'Poster Kajian']);
		expect(applyPriority([])).toEqual([]);
	});

	it('konten prioritas di luar jendelanya tidak menahan konten biasa', () => {
		// Sabtu: pengumuman Jumat tidak tayang, Matikan HP hanya di sekitar sholat.
		const saturday = new Date('2026-12-12T13:00:00+07:00');
		expect(activeAt(all, saturday)).toEqual(['Info Infaq', 'Poster Kajian']);
	});
});

describe('buildTimeline', () => {
	const t = buildTimeline(all, '2026-12-11', prayerTimes);
	const byId = (id: number) => t.contents.find((c) => c.id === id)!;

	it('waktu sholat dan blok Adzan 5 menit', () => {
		expect(t.prayers.map((p) => p.label)).toEqual(['Subuh', 'Dzuhur', 'Ashar', 'Maghrib', 'Isya']);
		expect(t.adzan_blocks[1]).toEqual({ prayer: 'dhuhr', start: 705, end: 710 });
	});

	it('zona prioritas = gabungan jendela konten prioritas', () => {
		expect(t.priority_zones).toContainEqual({ start: 675, end: 720 }); // 11:15–12:00
		expect(t.priority_zones[0]).toEqual({ start: 230, end: 255 }); // Subuh 03:50–04:15
	});

	it('jendela konten biasa dipotong dan bagian di zona prioritas ditandai held', () => {
		const w = byId(3).windows;
		expect(w[0]).toEqual({ start: 300, end: 675, held: false });
		expect(w[1]).toEqual({ start: 675, end: 720, held: true });
		expect(byId(3).held_minutes).toBeGreaterThan(0);
		// konten prioritas tidak pernah ditahan
		expect(byId(2).windows).toEqual([{ start: 675, end: 720, held: false, prayer: 'dhuhr' }]);
	});

	it('konten yang tidak tayang di tanggal itu: windows kosong dan alasan', () => {
		const sat = buildTimeline(all, '2026-12-12', prayerTimes);
		const j = sat.contents.find((c) => c.id === 2)!;
		expect(j.windows).toEqual([]);
		expect(j.reason).toBe('Hanya Jumat');
		expect(
			offReason({ rule: { ...base, end_date: '2026-12-10' }, image_count: 1 }, '2026-12-11')
		).toBe('Berakhir 10 Des 2026, sudah dimatikan otomatis');
		expect(
			offReason({ rule: { ...base, start_date: '2026-12-14' }, image_count: 1 }, '2026-12-11')
		).toBe('Mulai tayang 14 Des 2026');
		expect(offReason({ rule: { ...base, active: false }, image_count: 1 }, '2026-12-11')).toBe(
			'Dinonaktifkan'
		);
	});

	it('celah kosong (≥ 10 menit, di luar Adzan) di rentang 04:00–22:00', () => {
		const onlyInfaq = buildTimeline([infaq], '2026-12-11', prayerTimes);
		// 04:00–05:00 kosong kecuali Adzan Subuh 04:05–04:10; 21:00–22:00 kosong.
		expect(onlyInfaq.gaps).toEqual([
			{ start: 250, end: 300 },
			{ start: 1260, end: 1320 }
		]);
		expect(t.gaps).toEqual([]);
	});

	it('perkiraan menit tayang membagi waktu sesuai durasi slide', () => {
		const two = buildTimeline([infaq, poster], '2026-12-11', null);
		// 05:00–21:00 berbagi rata (6 + 6 dtk), sisanya poster sendiri.
		expect(two.contents[0].airtime_minutes).toBe(480);
		expect(two.contents[1].airtime_minutes).toBe(1440 - 480);
	});
});
