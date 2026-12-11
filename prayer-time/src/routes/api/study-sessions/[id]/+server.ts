import { prisma } from '$lib/server/prisma';
import { storeFile, deleteFile, BUCKET_STUDY_SESSION } from '$lib/server/s3';
import { authenticateRequest } from '$lib/server/auth';
import { normalizeSessionInput } from '$lib/server/studySessions';
import {
	loadRule,
	readDto,
	ruleDto,
	toDate,
	toTime,
	writeChildren
} from '$lib/server/studySessionStore';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

function isFileUploaded(entry: FormDataEntryValue | null): entry is File {
	return entry instanceof File && entry.size > 0 && entry.name !== '';
}

function validateFile(file: File): string | null {
	if (!ALLOWED_TYPES.includes(file.type)) {
		return 'File type not allowed. Only PNG, JPEG, JPG, and WEBP are permitted.';
	}
	if (file.size > MAX_FILE_SIZE) {
		return 'File size exceeds 10MB limit';
	}
	return null;
}

function parseId(raw: string): bigint | null {
	try {
		return BigInt(raw);
	} catch {
		return null;
	}
}

export const PUT: RequestHandler = async ({ params, request }) => {
	try {
		await authenticateRequest(request);

		const id = parseId(params.id);
		const existing = id === null ? null : await loadRule(id);
		if (id === null || !existing) {
			return json({ message: 'Study session not found' }, { status: 404 });
		}

		const formData = await request.formData();
		const parsed = await readDto(formData);
		if (!parsed.ok) return json({ message: parsed.message }, { status: 400 });
		const dto = parsed.dto;

		// Field yang tidak dikirim memakai data lama (PUT parsial seperti sebelumnya).
		const result = normalizeSessionInput({
			title: dto.title ?? existing.title,
			place: dto.place !== undefined ? dto.place : existing.place,
			type: dto.type ?? existing.type,
			date: dto.date ?? existing.date,
			time: dto.time ?? existing.time,
			start_date: dto.start_date !== undefined ? dto.start_date : existing.start_date,
			end_date: dto.end_date !== undefined ? dto.end_date : existing.end_date,
			slots: dto.slots !== undefined ? dto.slots : existing.slots,
			holidays: dto.holidays !== undefined ? dto.holidays : existing.holidays
		});
		if (!result.ok) return json({ message: result.error }, { status: 400 });
		const value = result.value;

		const file = formData.get('file');
		const hasNewFile = isFileUploaded(file);
		if (hasNewFile) {
			const fileError = validateFile(file);
			if (fileError) return json({ message: fileError }, { status: 400 });
		}
		const removeImage = dto.remove_image === true && !hasNewFile;
		const hasImage = hasNewFile ? true : removeImage ? false : existing.url !== null;

		await prisma.$transaction(async (tx) => {
			await tx.study_session.update({
				where: { id },
				data: {
					title: value.title,
					place: value.place,
					date: toDate(value.date),
					time: toTime(value.time),
					has_image: hasImage,
					type: value.type,
					start_date: value.start_date ? toDate(value.start_date) : null,
					end_date: value.end_date ? toDate(value.end_date) : null
				}
			});
			await writeChildren(tx, id, value);
		});

		if (hasNewFile) {
			const buffer = Buffer.from(await file.arrayBuffer());
			await storeFile(BUCKET_STUDY_SESSION, id.toString(), buffer, file.name, file.type);
		} else if (removeImage && existing.url) {
			await deleteFile(BUCKET_STUDY_SESSION, id.toString());
		}

		const updated = await loadRule(id);
		return json(updated ? ruleDto(updated) : { id: Number(id) });
	} catch (err: any) {
		if (err?.status) {
			return json({ message: err.body?.message || err.message }, { status: err.status });
		}
		console.error('Error updating study session:', err);
		return json({ message: 'Internal server error' }, { status: 500 });
	}
};

export const DELETE: RequestHandler = async ({ params, request }) => {
	try {
		await authenticateRequest(request);

		const id = parseId(params.id);
		const existing = id === null ? null : await prisma.study_session.findUnique({ where: { id } });
		if (id === null || !existing) {
			return json({ message: 'Study session not found' }, { status: 404 });
		}

		// Sesi dan tanggal libur ikut terhapus (ON DELETE CASCADE).
		await prisma.study_session.delete({ where: { id } });
		if (existing.has_image) {
			await deleteFile(BUCKET_STUDY_SESSION, id.toString());
		}

		return new Response(null, { status: 204 });
	} catch (err: any) {
		if (err?.status) {
			return json({ message: err.body?.message || err.message }, { status: err.status });
		}
		console.error('Error deleting study session:', err);
		return json({ message: 'Internal server error' }, { status: 500 });
	}
};
