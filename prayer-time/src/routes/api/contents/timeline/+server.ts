import { prisma } from '$lib/server/prisma';
import { authenticateRequest } from '$lib/server/auth';
import { buildTimeline, isValidDate, toLocalMoment } from '$lib/server/schedule';
import {
	errorResponse,
	prayerTimesOn,
	toTimelineInput,
	withImages,
	type ContentRow
} from '$lib/server/contents';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// GET /api/contents/timeline?date=YYYY-MM-DD (butuh token admin)
// Rencana tayang satu hari: per konten jendela tayang (menit sejak 00:00 WIB, `held` = ditahan
// konten prioritas) atau `reason` bila tidak tayang, plus waktu sholat, blok Adzan, zona prioritas,
// dan celah kosong (04:00–22:00). Query opsional: latitude, longitude.
export const GET: RequestHandler = async ({ url, request }) => {
	try {
		await authenticateRequest(request);
		const date = url.searchParams.get('date') || toLocalMoment(new Date()).date;
		if (!isValidDate(date))
			return json({ message: 'Tanggal tidak valid (format YYYY-MM-DD).' }, { status: 400 });

		const items = (await prisma.content.findMany({
			orderBy: { id: 'asc' },
			include: withImages
		})) as ContentRow[];
		const prayerTimes = await prayerTimesOn(date, url);
		return json(buildTimeline(items.map(toTimelineInput), date, prayerTimes));
	} catch (err) {
		return errorResponse(err, 'building timeline');
	}
};
