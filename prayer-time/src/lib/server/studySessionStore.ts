/** Akses DB kajian (M4): baca ke bentuk SessionRule, parsing DTO form, dan tulis kajian rutin. */
import { prisma } from '$lib/server/prisma';
import type { Prisma } from '@prisma/client';
import type {
	RawSessionInput,
	SessionInput,
	SessionOccurrence,
	SessionRule
} from './studySessions';

export const sessionInclude = {
	slots: { orderBy: [{ day_of_week: 'asc' }, { time: 'asc' }] },
	holidays: { orderBy: [{ date: 'asc' }, { time: 'asc' }] }
} satisfies Prisma.study_sessionInclude;

type Row = Prisma.study_sessionGetPayload<{ include: typeof sessionInclude }>;

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const hms = (d: Date) => d.toISOString().slice(11, 19);

export function toRule(row: Row): SessionRule {
	return {
		id: Number(row.id),
		title: row.title,
		place: row.place,
		type: row.type === 'weekly' ? 'weekly' : 'once',
		date: ymd(row.date),
		time: hms(row.time),
		start_date: row.start_date ? ymd(row.start_date) : null,
		end_date: row.end_date ? ymd(row.end_date) : null,
		slots: row.slots.map((s) => ({
			day_of_week: s.day_of_week,
			time: hms(s.time).substring(0, 5)
		})),
		holidays: row.holidays.map((h) => ({ date: ymd(h.date), time: hms(h.time).substring(0, 5) })),
		url: row.has_image ? `/api/study-sessions/${row.id}/file` : null
	};
}

export async function loadRules(): Promise<SessionRule[]> {
	const rows = await prisma.study_session.findMany({ include: sessionInclude });
	return rows.map(toRule);
}

export async function loadRule(id: bigint): Promise<SessionRule | null> {
	const row = await prisma.study_session.findUnique({ where: { id }, include: sessionInclude });
	return row ? toRule(row) : null;
}

/** Bentuk respons POST/PUT dan daftar: data kajian + sesi + tanggal libur. */
export function ruleDto(rule: SessionRule) {
	return {
		id: rule.id,
		title: rule.title,
		place: rule.place,
		type: rule.type,
		date: rule.date,
		time: rule.time,
		start_date: rule.start_date,
		end_date: rule.end_date,
		slots: rule.slots,
		holidays: rule.holidays,
		url: rule.url
	};
}

/** Sesi bertanggal untuk layar dan admin. */
export function occurrenceDto(o: SessionOccurrence) {
	return { ...ruleDto(o), is_holiday: o.is_holiday };
}

export const toDate = (value: string) => new Date(`${value}T00:00:00.000Z`);
export const toTime = (value: string) =>
	new Date(`1970-01-01T${value.length === 5 ? `${value}:00` : value}Z`);

/** Ambil dan urai field `studySessionRequestDto` dari form. */
export async function readDto(
	formData: FormData
): Promise<
	{ ok: true; dto: RawSessionInput & { remove_image?: unknown } } | { ok: false; message: string }
> {
	const raw = formData.get('studySessionRequestDto');
	if (!raw) return { ok: false, message: 'studySessionRequestDto is required' };
	const text = typeof raw === 'string' ? raw : await (raw as Blob).text();
	try {
		const dto = JSON.parse(text);
		if (!dto || typeof dto !== 'object' || Array.isArray(dto)) throw new Error('bad');
		return { ok: true, dto };
	} catch {
		return { ok: false, message: 'Invalid studySessionRequestDto format' };
	}
}

/** Tulis slot dan tanggal libur kajian (ganti seluruhnya) di dalam transaksi. */
export function writeChildren(
	tx: Prisma.TransactionClient,
	id: bigint,
	value: SessionInput
): Promise<unknown> {
	return Promise.all([
		tx.study_session_slot.deleteMany({ where: { study_session_id: id } }),
		tx.study_session_holiday.deleteMany({ where: { study_session_id: id } })
	]).then(() =>
		Promise.all([
			tx.study_session_slot.createMany({
				data: value.slots.map((s) => ({
					study_session_id: id,
					day_of_week: s.day_of_week,
					time: toTime(s.time)
				}))
			}),
			tx.study_session_holiday.createMany({
				data: value.holidays.map((h) => ({
					study_session_id: id,
					date: toDate(h.date),
					time: toTime(h.time)
				}))
			})
		])
	);
}
