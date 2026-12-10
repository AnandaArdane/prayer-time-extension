import { prisma } from '$lib/server/prisma';
import { authenticateRequest } from '$lib/server/auth';
import { computeStatus, CONTENT_STATUSES, type ContentStatus } from '$lib/server/schedule';
import {
	applyImages,
	autoDisableExpired,
	badRequest,
	errorResponse,
	mergeSchedule,
	planImages,
	prayerTimesFor,
	readDto,
	referenceTime,
	scheduleData,
	toDto,
	toRule,
	uploadedImages,
	validate,
	withImages,
	type ContentRow
} from '$lib/server/contents';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// GET /api/contents — daftar admin dengan status terhitung. `?status=` untuk filter.
// Query opsional: latitude, longitude, time (sama seperti /api/contents/active).
export const GET: RequestHandler = async ({ url }) => {
	try {
		const now = referenceTime(url);
		await autoDisableExpired(now);
		const items = (await prisma.content.findMany({
			orderBy: { id: 'desc' },
			include: withImages
		})) as ContentRow[];
		const prayerTimes = await prayerTimesFor(items, now, url);

		let result = items.map((item) => toDto(item, computeStatus(toRule(item), now, prayerTimes)));
		const filter = url.searchParams.get('status');
		if (filter && CONTENT_STATUSES.includes(filter as ContentStatus)) {
			result = result.filter((item) => item.status === filter);
		}
		return json(result);
	} catch (err) {
		return errorResponse(err, 'fetching contents');
	}
};

// POST /api/contents (butuh token admin)
export const POST: RequestHandler = async ({ request }) => {
	try {
		await authenticateRequest(request);
		const formData = await request.formData();
		const dto = await readDto(formData);
		const merged = mergeSchedule(dto);
		const errors = validate(dto, merged, true);

		const upload = uploadedImages(formData);
		const plan = planImages(dto, upload.files, upload.legacy, []);
		if (upload.error || plan.error) errors.images = (upload.error || plan.error)!;
		else if (plan.slots.length === 0) errors.images = 'Minimal satu gambar.';
		if (Object.keys(errors).length) return badRequest(errors);

		const created = await prisma.content.create({
			data: { title: dto.title.trim(), active: merged.active, ...scheduleData(merged) }
		});
		try {
			await applyImages(created.id, plan.slots, []);
		} catch (error) {
			await prisma.content.delete({ where: { id: created.id } });
			throw error;
		}

		const item = (await prisma.content.findUnique({
			where: { id: created.id },
			include: withImages
		})) as ContentRow;
		return json(toDto(item));
	} catch (err) {
		return errorResponse(err, 'creating content');
	}
};
