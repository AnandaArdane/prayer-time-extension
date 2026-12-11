import { describe, expect, it } from 'vitest';
import {
	expandSession,
	expandSessions,
	nextWeekDate,
	normalizeSessionInput,
	slotsText,
	type SessionRule
} from './studySessions';

const base: SessionRule = {
	id: 1,
	title: 'Tafsir Juz Amma',
	place: 'Ruang Utama',
	type: 'weekly',
	date: '2027-01-01',
	time: '18:30',
	start_date: '2027-01-01',
	end_date: null,
	slots: [
		{ day_of_week: 3, time: '18:30' }, // Rabu
		{ day_of_week: 6, time: '18:30' } // Sabtu
	],
	holidays: [],
	url: null
};

describe('expandSession', () => {
	it('mengekspansi kajian rutin per hari sesi, terurut', () => {
		// 1 Jan 2027 = Jumat. Rentang 1-14 Jan: Rab 6, Sab 2, Sab 9, Rab 13
		const out = expandSession(base, '2027-01-01', '2027-01-14');
		expect(out.map((o) => o.date).sort()).toEqual([
			'2027-01-02',
			'2027-01-06',
			'2027-01-09',
			'2027-01-13'
		]);
		expect(out.every((o) => o.time === '18:30:00' && !o.is_holiday)).toBe(true);
	});

	it('memulai dari start_date dan berhenti di end_date', () => {
		const rule = { ...base, start_date: '2027-01-06', end_date: '2027-01-09' };
		const out = expandSession(rule, '2026-12-01', '2027-02-01');
		expect(out.map((o) => o.date)).toEqual(['2027-01-06', '2027-01-09']);
	});

	it('menandai tanggal libur dengan is_holiday, sesi lain tetap jalan', () => {
		const rule = { ...base, holidays: [{ date: '2027-01-09', time: '18:30' }] };
		const out = expandSessions([rule], '2027-01-01', '2027-01-14');
		expect(out.map((o) => [o.date, o.is_holiday])).toEqual([
			['2027-01-02', false],
			['2027-01-06', false],
			['2027-01-09', true],
			['2027-01-13', false]
		]);
	});

	it('libur hanya berlaku untuk sesinya: sesi lain di tanggal sama tetap jalan', () => {
		const rule: SessionRule = {
			...base,
			slots: [
				{ day_of_week: 6, time: '09:00' },
				{ day_of_week: 6, time: '18:30' }
			],
			holidays: [{ date: '2027-01-02', time: '18:30' }]
		};
		const out = expandSessions([rule], '2027-01-02', '2027-01-02');
		expect(out.map((o) => [o.time, o.is_holiday])).toEqual([
			['09:00:00', false],
			['18:30:00', true]
		]);
	});

	it('libur satu kajian tidak meliburkan kajian lain di tanggal dan jam yang sama', () => {
		const other: SessionRule = { ...base, id: 2, title: 'Kajian lain', holidays: [] };
		const libur: SessionRule = { ...base, holidays: [{ date: '2027-01-02', time: '18:30' }] };
		const out = expandSessions([libur, other], '2027-01-02', '2027-01-02');
		expect(out.map((o) => [o.id, o.is_holiday])).toEqual([
			[1, true],
			[2, false]
		]);
	});

	it('dua sesi di hari yang sama terurut jam', () => {
		const rule: SessionRule = {
			...base,
			slots: [
				{ day_of_week: 6, time: '18:30' },
				{ day_of_week: 6, time: '09:00' }
			]
		};
		const out = expandSessions([rule], '2027-01-02', '2027-01-02');
		expect(out.map((o) => o.time)).toEqual(['09:00:00', '18:30:00']);
	});

	it('kajian sekali: satu sesi bila dalam rentang, tidak pernah libur', () => {
		const once: SessionRule = {
			...base,
			id: 2,
			type: 'once',
			date: '2027-01-05',
			time: '09:00:00',
			slots: []
		};
		expect(expandSession(once, '2027-01-01', '2027-01-31')).toHaveLength(1);
		expect(expandSession(once, '2027-01-06', '2027-01-31')).toHaveLength(0);
		expect(expandSession(once, '2027-01-01', '2027-01-31')[0].is_holiday).toBe(false);
	});

	it('menggabungkan kajian sekali dan rutin berurutan waktu', () => {
		const once: SessionRule = {
			...base,
			id: 2,
			type: 'once',
			date: '2027-01-02',
			time: '09:00:00',
			slots: []
		};
		const out = expandSessions([base, once], '2027-01-02', '2027-01-02');
		expect(out.map((o) => [o.id, o.time])).toEqual([
			[2, '09:00:00'],
			[1, '18:30:00']
		]);
	});
});

describe('normalizeSessionInput', () => {
	it('menerima kajian sekali', () => {
		const r = normalizeSessionInput({ title: ' Kajian ', date: '2027-01-05', time: '09:00:00' });
		expect(r).toMatchObject({ ok: true, value: { type: 'once', title: 'Kajian', time: '09:00' } });
	});

	it('menolak judul kosong dan kajian sekali tanpa tanggal/jam', () => {
		expect(normalizeSessionInput({ title: '  ', date: '2027-01-05', time: '09:00' })).toMatchObject(
			{ ok: false }
		);
		expect(normalizeSessionInput({ title: 'A', time: '09:00' })).toMatchObject({ ok: false });
		expect(normalizeSessionInput({ title: 'A', date: '2027-01-05' })).toMatchObject({ ok: false });
	});

	it('kajian rutin wajib minimal satu sesi dan tanggal mulai', () => {
		const slots = [{ day_of_week: 3, time: '18:30' }];
		expect(
			normalizeSessionInput({ title: 'A', type: 'weekly', start_date: '2027-01-01', slots: [] })
		).toMatchObject({
			ok: false,
			error: 'Kajian rutin wajib punya minimal satu sesi.'
		});
		expect(normalizeSessionInput({ title: 'A', type: 'weekly', slots })).toMatchObject({
			ok: false
		});
		expect(
			normalizeSessionInput({ title: 'A', type: 'weekly', start_date: '2027-01-01', slots })
		).toMatchObject({
			ok: true
		});
	});

	it('menolak hari/jam tidak valid dan tanggal selesai sebelum mulai', () => {
		const t = { title: 'A', type: 'weekly', start_date: '2027-01-10' };
		expect(
			normalizeSessionInput({ ...t, slots: [{ day_of_week: 7, time: '18:30' }] })
		).toMatchObject({ ok: false });
		expect(
			normalizeSessionInput({ ...t, slots: [{ day_of_week: 1, time: '25:00' }] })
		).toMatchObject({ ok: false });
		expect(
			normalizeSessionInput({
				...t,
				end_date: '2027-01-01',
				slots: [{ day_of_week: 1, time: '18:30' }]
			})
		).toMatchObject({ ok: false });
	});

	it('merapikan sesi dobel dan tanggal libur, mengisi date/time dari sesi pertama', () => {
		const r = normalizeSessionInput({
			title: 'A',
			type: 'weekly',
			start_date: '2027-01-01',
			slots: [
				{ day_of_week: 6, time: '18:30' },
				{ day_of_week: 3, time: '18:30' },
				{ day_of_week: 3, time: '18:30' }
			],
			holidays: [
				{ date: '2027-01-18', time: '18:30' },
				'2027-01-09',
				{ date: '2027-01-18', time: '18:30:00' },
				'2027-01-12' // Selasa, bukan hari sesi: diabaikan
			]
		});
		expect(r).toMatchObject({
			ok: true,
			value: {
				date: '2027-01-01',
				time: '18:30',
				slots: [
					{ day_of_week: 3, time: '18:30' },
					{ day_of_week: 6, time: '18:30' }
				],
				holidays: [
					{ date: '2027-01-09', time: '18:30' },
					{ date: '2027-01-18', time: '18:30' }
				]
			}
		});
	});
});

describe('slotsText dan nextWeekDate', () => {
	it('menulis sesi rutin', () => {
		expect(slotsText(base.slots)).toBe('Rabu 18:30, Sabtu 18:30');
	});
	it('salin ke minggu depan: +7 hari, atau hari yang sama berikutnya bila sudah lewat', () => {
		expect(nextWeekDate('2027-01-05', '2027-01-01')).toBe('2027-01-12');
		// Selasa 22 Des 2026 sudah lewat; hari ini Jumat 1 Jan 2027 -> Selasa 5 Jan
		expect(nextWeekDate('2026-12-22', '2027-01-01')).toBe('2027-01-05');
		// hari yang sama dengan hari ini tapi tanggal lewat -> +7
		expect(nextWeekDate('2026-12-25', '2027-01-01')).toBe('2027-01-08');
	});
});
