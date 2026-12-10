import { describe, expect, it } from 'vitest';
import {
	computeStatus,
	isExpired,
	toLocalMoment,
	validateSchedule,
	type ScheduleRule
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

// Jumat 11 Des 2026, 11:40 WIB = 04:40 UTC
const fridayAt = (hhmm: string) => new Date(`2026-12-11T${hhmm}:00+07:00`);
const prayerTimes = {
	fajr: '04:05',
	dhuhr: '11:55',
	asr: '15:20',
	maghrib: '18:10',
	isha: '19:25'
};

const jumat: ScheduleRule = {
	...base,
	days_of_week: [5],
	schedule_mode: 'prayer_relative',
	prayers: ['dhuhr'],
	minutes_before: 30,
	minutes_after: 15
};

describe('toLocalMoment', () => {
	it('membaca waktu di Asia/Jakarta, bukan UTC', () => {
		const m = toLocalMoment(new Date('2026-12-10T18:30:00Z')); // 01:30 WIB tgl 11
		expect(m).toEqual({ date: '2026-12-11', dayOfWeek: 5, minutes: 90 });
	});
});

describe('computeStatus', () => {
	it("konten 'Selalu' tayang kapan pun", () => {
		expect(computeStatus(base, fridayAt('03:00'))).toBe('live');
	});

	it('skenario Jumat 11:40: pengumuman Jumat tayang, konten Sabtu tidak', () => {
		const now = fridayAt('11:40');
		expect(computeStatus(jumat, now, prayerTimes)).toBe('live');
		expect(computeStatus({ ...base, days_of_week: [6] }, now, prayerTimes)).toBe('off_hours');
	});

	it('jendela relatif sholat: 11:25 sampai 12:10', () => {
		expect(computeStatus(jumat, fridayAt('11:24'), prayerTimes)).toBe('off_hours');
		expect(computeStatus(jumat, fridayAt('11:25'), prayerTimes)).toBe('live');
		expect(computeStatus(jumat, fridayAt('12:09'), prayerTimes)).toBe('live');
		expect(computeStatus(jumat, fridayAt('12:10'), prayerTimes)).toBe('off_hours');
	});

	it('beberapa sholat: tayang di jendela salah satunya', () => {
		const rule = { ...jumat, days_of_week: [], prayers: ['dhuhr', 'asr'] };
		expect(computeStatus(rule, fridayAt('15:10'), prayerTimes)).toBe('live');
		expect(computeStatus(rule, fridayAt('14:00'), prayerTimes)).toBe('off_hours');
	});

	it('relatif sholat tanpa data waktu sholat dianggap di luar jam tayang', () => {
		expect(computeStatus(jumat, fridayAt('11:40'), null)).toBe('off_hours');
	});

	it('jam tetap memakai WIB', () => {
		const rule: ScheduleRule = {
			...base,
			schedule_mode: 'fixed_time',
			start_time: '10:00',
			end_time: '13:00'
		};
		expect(computeStatus(rule, fridayAt('09:59'))).toBe('off_hours');
		expect(computeStatus(rule, fridayAt('10:00'))).toBe('live');
		expect(computeStatus(rule, fridayAt('12:59'))).toBe('live');
		expect(computeStatus(rule, fridayAt('13:00'))).toBe('off_hours');
	});

	it('rentang tanggal: terjadwal, berlaku sampai akhir hari selesai, lalu berakhir', () => {
		const rule = { ...base, start_date: '2026-12-11', end_date: '2026-12-12' };
		expect(computeStatus(rule, new Date('2026-12-10T23:59:00+07:00'))).toBe('scheduled');
		expect(computeStatus(rule, new Date('2026-12-12T23:59:00+07:00'))).toBe('live');
		expect(computeStatus(rule, new Date('2026-12-13T00:00:00+07:00'))).toBe('ended');
	});

	it('non-aktif manual vs dinonaktifkan otomatis', () => {
		expect(computeStatus({ ...base, active: false }, fridayAt('10:00'))).toBe('inactive');
		expect(
			computeStatus({ ...base, active: false, auto_disabled_at: new Date() }, fridayAt('10:00'))
		).toBe('ended');
	});
});

describe('isExpired', () => {
	it('true hanya setelah tanggal selesai lewat (WIB)', () => {
		const rule = { ...base, end_date: '2026-12-11' };
		expect(isExpired(rule, fridayAt('23:59'))).toBe(false);
		expect(isExpired(rule, new Date('2026-12-12T00:01:00+07:00'))).toBe(true);
		expect(isExpired(base, fridayAt('10:00'))).toBe(false);
	});
});

describe('validateSchedule', () => {
	const valid = { ...base, duration_seconds: 6 };

	it('menerima konten lama (always, 6 dtk)', () => {
		expect(validateSchedule(valid)).toEqual({});
	});

	it('relatif sholat tanpa sholat ditolak', () => {
		expect(validateSchedule({ ...valid, schedule_mode: 'prayer_relative' })).toHaveProperty(
			'prayers'
		);
	});

	it('end_date < start_date ditolak', () => {
		const e = validateSchedule({ ...valid, start_date: '2026-12-10', end_date: '2026-12-09' });
		expect(e).toHaveProperty('end_date');
	});

	it('end_time <= start_time ditolak', () => {
		const e = validateSchedule({
			...valid,
			schedule_mode: 'fixed_time',
			start_time: '13:00',
			end_time: '13:00'
		});
		expect(e).toHaveProperty('end_time');
	});

	it('durasi di luar 3 sampai 60 ditolak', () => {
		expect(validateSchedule({ ...valid, duration_seconds: 2 })).toHaveProperty('duration_seconds');
		expect(validateSchedule({ ...valid, duration_seconds: 61 })).toHaveProperty('duration_seconds');
		expect(validateSchedule({ ...valid, duration_seconds: 60 })).toEqual({});
	});

	it('hari dan tanggal tidak valid ditolak', () => {
		expect(validateSchedule({ ...valid, days_of_week: [7] })).toHaveProperty('days_of_week');
		expect(validateSchedule({ ...valid, start_date: '2026-02-30' })).toHaveProperty('start_date');
	});
});
