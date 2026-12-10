import { prisma } from '$lib/server/prisma';
import { applyPriority, computeStatus } from '$lib/server/schedule';
import {
	autoDisableExpired,
	errorResponse,
	prayerTimesFor,
	referenceTime,
	toDto,
	toRule,
	withImages,
	type ContentRow
} from '$lib/server/contents';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// GET /api/contents/active — konten yang sedang dijadwalkan tayang (untuk layar).
// Query opsional: latitude, longitude (lokasi layar), time (ISO, Time Machine).
// Aturan prioritas (M3): bila ada konten prioritas yang sedang tayang, hanya konten prioritas
// yang dikembalikan.
export const GET: RequestHandler = async ({ url }) => {
	try {
		const now = referenceTime(url);
		await autoDisableExpired(now);
		const items = (await prisma.content.findMany({
			where: { active: true },
			orderBy: { id: 'desc' },
			include: withImages
		})) as ContentRow[];
		const prayerTimes = await prayerTimesFor(items, now, url);

		const live = applyPriority(
			items
				.filter((item) => (item.images?.length ?? 0) > 0)
				.filter((item) => computeStatus(toRule(item), now, prayerTimes) === 'live')
		).map((item) => toDto(item, 'live'));
		return json(live);
	} catch (err) {
		return errorResponse(err, 'fetching active contents');
	}
};
