import { prisma } from '$lib/server/prisma';
import { authenticateRequest } from '$lib/server/auth';
import { getFileObject, storeFile, BUCKET_STUDY_SESSION } from '$lib/server/s3';
import { toLocalMoment } from '$lib/server/schedule';
import { nextWeekDate } from '$lib/server/studySessions';
import { loadRule, ruleDto, toDate } from '$lib/server/studySessionStore';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/**
 * Salin kajian sekali ke minggu depan: tanggal +7 hari (kajian yang sudah lewat
 * dipindah ke hari yang sama berikutnya), data lain dan poster sama. Kajian rutin tidak disalin.
 */
export const POST: RequestHandler = async ({ params, request }) => {
	try {
		await authenticateRequest(request);

		let id: bigint;
		try {
			id = BigInt(params.id);
		} catch {
			return json({ message: 'Study session not found' }, { status: 404 });
		}
		const source = await prisma.study_session.findUnique({ where: { id } });
		if (!source) return json({ message: 'Study session not found' }, { status: 404 });
		if (source.type !== 'once') {
			return json({ message: 'Hanya kajian sekali yang bisa disalin.' }, { status: 400 });
		}

		const today = toLocalMoment(new Date()).date;
		const date = nextWeekDate(source.date.toISOString().slice(0, 10), today);
		const copy = await prisma.study_session.create({
			data: {
				title: source.title,
				place: source.place,
				date: toDate(date),
				time: source.time,
				has_image: source.has_image,
				type: 'once'
			}
		});

		if (source.has_image) {
			try {
				const { body, contentType } = await getFileObject(BUCKET_STUDY_SESSION, id.toString());
				const bytes = await (
					body as { transformToByteArray(): Promise<Uint8Array> }
				).transformToByteArray();
				await storeFile(
					BUCKET_STUDY_SESSION,
					copy.id.toString(),
					Buffer.from(bytes),
					'poster',
					contentType || 'image/jpeg'
				);
			} catch (e) {
				// Poster gagal tersalin: kajian salinan tidak boleh menunjuk ke berkas yang tidak ada.
				console.error('Error copying study session poster:', e);
				await prisma.study_session.update({ where: { id: copy.id }, data: { has_image: false } });
			}
		}

		const created = await loadRule(copy.id);
		return json(created ? ruleDto(created) : { id: Number(copy.id) }, { status: 201 });
	} catch (err: any) {
		if (err?.status) {
			return json({ message: err.body?.message || err.message }, { status: err.status });
		}
		console.error('Error duplicating study session:', err);
		return json({ message: 'Internal server error' }, { status: 500 });
	}
};
