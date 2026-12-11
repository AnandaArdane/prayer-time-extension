import { prisma } from '$lib/server/prisma';
import { storeFile, BUCKET_STUDY_SESSION } from '$lib/server/s3';
import { authenticateRequest } from '$lib/server/auth';
import { isValidDate, toLocalMoment } from '$lib/server/schedule';
import {
	ACTIVE_HORIZON_DAYS,
	MAX_RANGE_DAYS,
	addDays,
	diffDays,
	expandSessions,
	normalizeSessionInput
} from '$lib/server/studySessions';
import {
	loadRule,
	loadRules,
	occurrenceDto,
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

/**
 * Daftar sesi bertanggal (kajian sekali + rutin yang sudah diekspansi), terurut waktu,
 * dengan penanda `is_holiday`. `from` dan `to` berformat YYYY-MM-DD (inklusif);
 * tanpa keduanya: hari ini sampai 42 hari ke depan.
 */
export const GET: RequestHandler = async ({ url }) => {
	try {
		const today = toLocalMoment(new Date()).date;
		const fromParam = url.searchParams.get('from');
		const toParam = url.searchParams.get('to');
		if ((fromParam && !isValidDate(fromParam)) || (toParam && !isValidDate(toParam))) {
			return json({ message: 'from dan to harus berformat YYYY-MM-DD' }, { status: 400 });
		}
		const from = fromParam ?? today;
		const to = toParam ?? addDays(from, ACTIVE_HORIZON_DAYS);
		if (to < from) {
			return json({ message: 'to tidak boleh sebelum from' }, { status: 400 });
		}
		if (diffDays(from, to) > MAX_RANGE_DAYS) {
			return json({ message: `Rentang maksimal ${MAX_RANGE_DAYS} hari` }, { status: 400 });
		}

		const rules = await loadRules();
		return json(expandSessions(rules, from, to).map(occurrenceDto));
	} catch (err) {
		console.error('Error fetching study sessions:', err);
		return json({ message: 'Internal server error' }, { status: 500 });
	}
};

export const POST: RequestHandler = async ({ request }) => {
	try {
		await authenticateRequest(request);

		const formData = await request.formData();
		const parsed = await readDto(formData);
		if (!parsed.ok) return json({ message: parsed.message }, { status: 400 });

		const result = normalizeSessionInput(parsed.dto);
		if (!result.ok) return json({ message: result.error }, { status: 400 });
		const value = result.value;

		const file = formData.get('file');
		const hasImage = isFileUploaded(file);
		if (hasImage) {
			const fileError = validateFile(file);
			if (fileError) return json({ message: fileError }, { status: 400 });
		}

		const id = await prisma.$transaction(async (tx) => {
			const item = await tx.study_session.create({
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
			await writeChildren(tx, item.id, value);
			return item.id;
		});

		if (hasImage) {
			const buffer = Buffer.from(await file.arrayBuffer());
			await storeFile(BUCKET_STUDY_SESSION, id.toString(), buffer, file.name, file.type);
		}

		const created = await loadRule(id);
		return json(created ? ruleDto(created) : { id: Number(id) });
	} catch (err: any) {
		if (err?.status) {
			return json({ message: err.body?.message || err.message }, { status: err.status });
		}
		console.error('Error creating study session:', err);
		return json({ message: 'Internal server error' }, { status: 500 });
	}
};
