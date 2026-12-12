import { describe, expect, it } from 'vitest';
import { sessionAfterPrayer, upcomingEvents, whenLabel } from './kajian';
import type { SidebarEvent } from './services/prayerService';

const ev = (id: number, date: string, time: string): SidebarEvent => ({
	id,
	dayTime: '',
	title: `K${id}`,
	date,
	time
});
const now = new Date('2026-12-05T19:02:00'); // Sabtu

describe('kajian layar V2', () => {
	const list = [
		ev(3, '2026-12-13', '05:30'),
		ev(1, '2026-12-05', '19:30'),
		ev(0, '2026-12-05', '13:00'),
		ev(2, '2026-12-06', '13:00')
	];
	it('membuang yang sudah lewat dan mengurutkan', () => {
		expect(upcomingEvents(list, now).map((e) => e.id)).toEqual([1, 2, 3]);
	});
	it('label waktu', () => {
		expect(whenLabel(ev(1, '2026-12-05', '19:30'), now)).toBe('Malam ini, 19:30');
		expect(whenLabel(ev(1, '2026-12-05', '20:00'), new Date('2026-12-05T09:00:00'))).toBe(
			'Malam ini, 20:00'
		);
		expect(whenLabel(ev(1, '2026-12-05', '13:00'), new Date('2026-12-05T09:00:00'))).toBe(
			'Hari ini, 13:00'
		);
		expect(whenLabel(ev(2, '2026-12-06', '13:00'), now)).toBe('Besok, 13:00');
		expect(whenLabel(ev(4, '2026-12-09', '18:30'), now)).toBe('Rabu, 18:30');
		expect(whenLabel(ev(3, '2026-12-13', '05:30'), now)).toBe('Ahad 13 Des, 05:30');
	});
	it('kajian setelah sholat hari ini', () => {
		expect(sessionAfterPrayer(list, now, '19:15')?.id).toBe(1);
		expect(sessionAfterPrayer(list, now, '19:45')).toBeNull();
	});
});
