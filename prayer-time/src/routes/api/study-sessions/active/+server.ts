import { json } from '@sveltejs/kit';
import { toLocalMoment } from '$lib/server/schedule';
import { ACTIVE_HORIZON_DAYS, addDays, expandSessions } from '$lib/server/studySessions';
import { loadRules } from '$lib/server/studySessionStore';
import type { RequestHandler } from './$types';

/**
 * Sesi kajian untuk layar utama: hari ini sampai 42 hari ke depan (WIB),
 * kajian rutin sudah diekspansi, tanggal libur tidak disertakan.
 * Bentuk tiap item sama seperti sebelumnya (id, place, date, time, title, url).
 */
export const GET: RequestHandler = async () => {
	try {
		const today = toLocalMoment(new Date()).date;
		const rules = await loadRules();
		const items = expandSessions(rules, today, addDays(today, ACTIVE_HORIZON_DAYS))
			.filter((o) => !o.is_holiday)
			.map((o) => ({
				id: o.id,
				place: o.place,
				date: o.date,
				time: o.time,
				title: o.title,
				url: o.url
			}));
		return json(items);
	} catch (err) {
		console.error('Error fetching active study sessions:', err);
		return json({ message: 'Internal server error' }, { status: 500 });
	}
};
