import { prisma } from '$lib/server/prisma';
import { authenticateRequest } from '$lib/server/auth';
import { isValidDate, parseTime } from '$lib/server/schedule';
import { toDate, toTime } from '$lib/server/studySessionStore';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

async function findSession(rawId: string) {
	let id: bigint;
	try {
		id = BigInt(rawId);
	} catch {
		return null;
	}
	const item = await prisma.study_session.findUnique({
		where: { id },
		include: { slots: true }
	});
	return item ? { id, type: item.type, slots: item.slots } : null;
}

async function holidayList(id: bigint) {
	const rows = await prisma.study_session_holiday.findMany({
		where: { study_session_id: id },
		orderBy: [{ date: 'asc' }, { time: 'asc' }]
	});
	return rows.map((r) => ({
		date: r.date.toISOString().slice(0, 10),
		time: r.time.toISOString().slice(11, 16)
	}));
}

/**
 * Liburkan satu sesi (tanggal + jam) kajian rutin: body JSON `{ "date": "YYYY-MM-DD", "time": "HH:MM" }`.
 * Hanya sesi itu yang libur; kajian lain atau sesi lain di tanggal yang sama tetap tayang.
 * Sudah libur = tidak berubah.
 */
export const POST: RequestHandler = async ({ params, request }) => {
	try {
		await authenticateRequest(request);
		const item = await findSession(params.id);
		if (!item) return json({ message: 'Study session not found' }, { status: 404 });
		if (item.type !== 'weekly') {
			return json(
				{ message: 'Hanya kajian rutin yang bisa diliburkan per tanggal.' },
				{ status: 400 }
			);
		}

		const body = await request.json().catch(() => null);
		if (
			!body ||
			!isValidDate(body.date) ||
			typeof body.time !== 'string' ||
			parseTime(body.time) === null
		) {
			return json({ message: 'date (YYYY-MM-DD) dan time (HH:MM) wajib diisi' }, { status: 400 });
		}

		await prisma.study_session_holiday.createMany({
			data: [
				{
					study_session_id: item.id,
					date: toDate(body.date),
					time: toTime(body.time.substring(0, 5))
				}
			],
			skipDuplicates: true
		});
		return json({ id: Number(item.id), holidays: await holidayList(item.id) });
	} catch (err: any) {
		if (err?.status) {
			return json({ message: err.body?.message || err.message }, { status: err.status });
		}
		console.error('Error adding holiday:', err);
		return json({ message: 'Internal server error' }, { status: 500 });
	}
};

/** Batalkan libur satu sesi: `?date=YYYY-MM-DD&time=HH:MM`. */
export const DELETE: RequestHandler = async ({ params, request, url }) => {
	try {
		await authenticateRequest(request);
		const item = await findSession(params.id);
		if (!item) return json({ message: 'Study session not found' }, { status: 404 });

		const date = url.searchParams.get('date');
		const time = url.searchParams.get('time');
		if (!isValidDate(date) || !time || parseTime(time) === null) {
			return json({ message: 'date (YYYY-MM-DD) dan time (HH:MM) wajib diisi' }, { status: 400 });
		}

		await prisma.study_session_holiday.deleteMany({
			where: { study_session_id: item.id, date: toDate(date), time: toTime(time.substring(0, 5)) }
		});
		return json({ id: Number(item.id), holidays: await holidayList(item.id) });
	} catch (err: any) {
		if (err?.status) {
			return json({ message: err.body?.message || err.message }, { status: err.status });
		}
		console.error('Error removing holiday:', err);
		return json({ message: 'Internal server error' }, { status: 500 });
	}
};
