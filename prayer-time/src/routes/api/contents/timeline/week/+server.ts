import { prisma } from '$lib/server/prisma';
import { authenticateRequest } from '$lib/server/auth';
import {
	addDays,
	buildTimeline,
	dayOfWeek,
	isValidDate,
	toLocalMoment
} from '$lib/server/schedule';
import {
	errorResponse,
	prayerTimesOn,
	toTimelineInput,
	withImages,
	type ContentRow
} from '$lib/server/contents';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// GET /api/contents/timeline/week?date=YYYY-MM-DD (butuh token admin)
// Ringkasan Ahad–Sabtu di minggu tanggal itu: jumlah konten tayang dan ada tidaknya celah kosong.
// Memakai buildTimeline yang sama dengan timeline harian.
export const GET: RequestHandler = async ({ url, request }) => {
	try {
		await authenticateRequest(request);
		const date = url.searchParams.get('date') || toLocalMoment(new Date()).date;
		if (!isValidDate(date))
			return json({ message: 'Tanggal tidak valid (format YYYY-MM-DD).' }, { status: 400 });

		const items = (
			(await prisma.content.findMany({
				orderBy: { id: 'asc' },
				include: withImages
			})) as ContentRow[]
		).map(toTimelineInput);
		const start = addDays(date, -dayOfWeek(date));
		const days = await Promise.all(
			Array.from({ length: 7 }, async (_, i) => {
				const day = addDays(start, i);
				const timeline = buildTimeline(items, day, await prayerTimesOn(day, url));
				return {
					date: day,
					day_of_week: i,
					content_count: timeline.contents.filter((c) => c.windows.length > 0).length,
					has_gap: timeline.gaps.length > 0
				};
			})
		);
		return json({ start, days });
	} catch (err) {
		return errorResponse(err, 'building week timeline');
	}
};
