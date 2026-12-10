import { prisma } from '$lib/server/prisma';
import { deleteFiles, BUCKET_CONTENT } from '$lib/server/s3';
import { authenticateRequest } from '$lib/server/auth';
import {
	applyImages,
	badRequest,
	errorResponse,
	mergeSchedule,
	parseId,
	planImages,
	readDto,
	scheduleData,
	toDto,
	uploadedImages,
	validate,
	withImages,
	type ContentRow
} from '$lib/server/contents';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// PUT /api/contents/:id (butuh token admin). Field yang tidak dikirim tidak berubah.
export const PUT: RequestHandler = async ({ params, request }) => {
	try {
		await authenticateRequest(request);
		const id = parseId(params.id);
		if (id === null) return json({ message: 'Content not found' }, { status: 404 });
		const existing = (await prisma.content.findUnique({
			where: { id },
			include: withImages
		})) as ContentRow | null;
		if (!existing) return json({ message: 'Content not found' }, { status: 404 });

		const formData = await request.formData();
		const dto = await readDto(formData);
		const merged = mergeSchedule(dto, existing);
		const errors = validate(dto, merged, false);

		const upload = uploadedImages(formData);
		const plan = planImages(dto, upload.files, upload.legacy, existing.images ?? []);
		if (upload.error || plan.error) errors.images = (upload.error || plan.error)!;
		else if (plan.slots.length === 0) errors.images = 'Minimal satu gambar.';
		if (Object.keys(errors).length) return badRequest(errors);

		const reactivated = merged.active && !existing.active;
		await prisma.content.update({
			where: { id },
			data: {
				title: typeof dto.title === 'string' ? dto.title.trim() : existing.title,
				active: merged.active,
				...scheduleData(merged),
				...(reactivated ? { auto_disabled_at: null } : {})
			}
		});

		if (Array.isArray(dto.images) || upload.files.length > 0) {
			await applyImages(id, plan.slots, existing.images ?? []);
		}

		const item = (await prisma.content.findUnique({
			where: { id },
			include: withImages
		})) as ContentRow;
		return json(toDto(item));
	} catch (err) {
		return errorResponse(err, 'updating content');
	}
};

// DELETE /api/contents/:id (butuh token admin) — hapus konten dan semua gambar grup di S3.
export const DELETE: RequestHandler = async ({ params, request }) => {
	try {
		await authenticateRequest(request);
		const id = parseId(params.id);
		if (id === null) return json({ message: 'Content not found' }, { status: 404 });
		const existing = await prisma.content.findUnique({ where: { id }, include: withImages });
		if (!existing) return json({ message: 'Content not found' }, { status: 404 });

		await prisma.content.delete({ where: { id } });
		await deleteFiles(
			BUCKET_CONTENT,
			existing.images.map((img) => img.file_key)
		);
		return new Response(null, { status: 204 });
	} catch (err) {
		return errorResponse(err, 'deleting content');
	}
};
