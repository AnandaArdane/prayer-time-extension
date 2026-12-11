import { prisma } from '$lib/server/prisma';
import { authenticateRequest } from '$lib/server/auth';
import { isValidDate } from '$lib/server/schedule';
import { toDate } from '$lib/server/studySessionStore';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

async function findWeekly(rawId: string) {
	let id: bigint;
	try {
		id = BigInt(rawId);
	} catch {
		return null;
	}
	const item = await prisma.study_session.findUnique({ where: { id } });
	return item ? { id, type: item.type } : null;
}

async function holidayList(id: bigint): Promise<string[]> {
	const rows = await prisma.study_session_holiday.findMany({
		where: { study_session_id: id },
		orderBy: { date: 'asc' }
	});
	return rows.map((r) => r.date.toISOString().slice(0, 10));
}

/** Liburkan satu tanggal: body JSON `{ "date": "YYYY-MM-DD" }`. Sudah libur = tidak berubah. */
export const POST: RequestHandler = async ({ params, request }) => {
	try {
		await authenticateRequest(request);
		const item = await findWeekly(params.id);
		if (!item) return json({ message: 'Study session not found' }, { status: 404 });
		if (item.type !== 'weekly') {
			return json(
				{ message: 'Hanya kajian rutin yang bisa diliburkan per tanggal.' },
				{ status: 400 }
			);
		}

		const body = await request.json().catch(() => null);
		if (!body || !isValidDate(body.date)) {
			return json({ message: 'date wajib berformat YYYY-MM-DD' }, { status: 400 });
		}

		await prisma.study_session_holiday.createMany({
			data: [{ study_session_id: item.id, date: toDate(body.date) }],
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

/** Batalkan libur satu tanggal: `?date=YYYY-MM-DD`. */
export const DELETE: RequestHandler = async ({ params, request, url }) => {
	try {
		await authenticateRequest(request);
		const item = await findWeekly(params.id);
		if (!item) return json({ message: 'Study session not found' }, { status: 404 });

		const date = url.searchParams.get('date');
		if (!isValidDate(date)) {
			return json({ message: 'date wajib berformat YYYY-MM-DD' }, { status: 400 });
		}

		await prisma.study_session_holiday.deleteMany({
			where: { study_session_id: item.id, date: toDate(date) }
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
