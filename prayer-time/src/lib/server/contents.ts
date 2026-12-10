/**
 * Logika API konten (M1 Waktu Tayang Konten): DTO, validasi, gabung jadwal,
 * grup gambar, dan nonaktif otomatis. Dipakai route di src/routes/api/contents.
 */
import { json } from '@sveltejs/kit';
import { randomUUID } from 'crypto';
import { prisma } from './prisma';
import { storeFile, deleteFiles, getFileObject, BUCKET_CONTENT } from './s3';
import { getPrayerTimes, DEFAULT_LATITUDE, DEFAULT_LONGITUDE } from './prayer-times';
import {
	computeStatus,
	toLocalMoment,
	validateSchedule,
	DURATION_DEFAULT,
	type ContentStatus,
	type PrayerTimes,
	type ScheduleErrors,
	type ScheduleMode,
	type ScheduleRule,
	type TimelineInput
} from './schedule';

export const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
export const MAX_FILES = 10;

export type ImageRow = { id: bigint; content_id: bigint; order_index: number; file_key: string };
export type ContentRow = {
	id: bigint;
	title: string;
	active: boolean;
	start_date: Date | null;
	end_date: Date | null;
	days_of_week: number[];
	schedule_mode: string;
	start_time: string | null;
	end_time: string | null;
	prayers: string[];
	minutes_before: number;
	minutes_after: number;
	duration_seconds: number;
	auto_disabled_at: Date | null;
	is_priority: boolean;
	images?: ImageRow[];
};

export const withImages = {
	images: { orderBy: [{ order_index: 'asc' as const }, { id: 'asc' as const }] }
};

// ---------------------------------------------------------------------------
// Konversi
// ---------------------------------------------------------------------------

const dateToStr = (d: Date | null) => (d ? d.toISOString().substring(0, 10) : null);
const strToDate = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);

export function toRule(item: ContentRow): ScheduleRule {
	return {
		active: item.active,
		start_date: dateToStr(item.start_date),
		end_date: dateToStr(item.end_date),
		days_of_week: item.days_of_week ?? [],
		schedule_mode: item.schedule_mode as ScheduleMode,
		start_time: item.start_time,
		end_time: item.end_time,
		prayers: item.prayers ?? [],
		minutes_before: item.minutes_before,
		minutes_after: item.minutes_after,
		auto_disabled_at: item.auto_disabled_at
	};
}

export function imageUrl(contentId: bigint, imageId: bigint) {
	return `/api/contents/${contentId}/images/${imageId}/file`;
}

export function toDto(item: ContentRow, status?: ContentStatus) {
	const images = (item.images ?? []).map((img) => ({
		id: Number(img.id),
		order_index: img.order_index,
		url: imageUrl(item.id, img.id)
	}));
	const rule = toRule(item);
	return {
		id: Number(item.id),
		title: item.title,
		active: item.active,
		// URL gambar pertama, untuk klien lama
		url: images[0]?.url ?? `/api/contents/${item.id}/file`,
		images,
		start_date: rule.start_date,
		end_date: rule.end_date,
		days_of_week: rule.days_of_week,
		schedule_mode: rule.schedule_mode,
		start_time: rule.start_time,
		end_time: rule.end_time,
		prayers: rule.prayers,
		minutes_before: rule.minutes_before,
		minutes_after: rule.minutes_after,
		duration_seconds: item.duration_seconds,
		auto_disabled_at: item.auto_disabled_at ? item.auto_disabled_at.toISOString() : null,
		is_priority: item.is_priority ?? false,
		...(status ? { status } : {})
	};
}

// ---------------------------------------------------------------------------
// Query helpers
// ---------------------------------------------------------------------------

/** Waktu acuan: `?time=` (ISO, dipakai Time Machine) atau sekarang. */
export function referenceTime(url: URL): Date {
	const t = url.searchParams.get('time');
	if (t) {
		const parsed = new Date(t);
		if (!isNaN(parsed.getTime())) return parsed;
	}
	return new Date();
}

/** Data jadwal satu konten untuk timeline harian (lib/server/schedule.ts). */
export function toTimelineInput(item: ContentRow): TimelineInput {
	return {
		id: Number(item.id),
		title: item.title,
		rule: toRule(item),
		is_priority: item.is_priority ?? false,
		duration_seconds: item.duration_seconds,
		image_count: item.images?.length ?? 0
	};
}

export function coordinates(url: URL): { latitude: number; longitude: number } {
	const lat = parseFloat(url.searchParams.get('latitude') ?? url.searchParams.get('lat') ?? '');
	const lon = parseFloat(url.searchParams.get('longitude') ?? url.searchParams.get('long') ?? '');
	return {
		latitude: Number.isFinite(lat) ? lat : DEFAULT_LATITUDE,
		longitude: Number.isFinite(lon) ? lon : DEFAULT_LONGITUDE
	};
}

/** Ambil waktu sholat hanya bila ada konten relatif sholat yang perlu dinilai. */
export async function prayerTimesFor(
	items: ContentRow[],
	now: Date,
	url: URL
): Promise<PrayerTimes | null> {
	if (!items.some((i) => i.active && i.schedule_mode === 'prayer_relative')) return null;
	const { latitude, longitude } = coordinates(url);
	return getPrayerTimes(toLocalMoment(now).date, latitude, longitude);
}

/** Waktu sholat untuk satu tanggal (YYYY-MM-DD), dipakai timeline: selalu diambil karena ikut digambar. */
export async function prayerTimesOn(date: string, url: URL): Promise<PrayerTimes | null> {
	const { latitude, longitude } = coordinates(url);
	return getPrayerTimes(date, latitude, longitude);
}

/**
 * Nonaktif otomatis (K4): konten aktif yang tanggal selesainya sudah lewat
 * (tanggal WIB) dimatikan dan waktunya dicatat. Dipanggil saat daftar dibaca, tanpa cron.
 */
export async function autoDisableExpired(now: Date) {
	const today = strToDate(toLocalMoment(now).date)!;
	await prisma.content.updateMany({
		where: { active: true, end_date: { lt: today } },
		data: { active: false, auto_disabled_at: now }
	});
}

export function parseId(value: string): bigint | null {
	return /^\d+$/.test(value) ? BigInt(value) : null;
}

export function badRequest(errors: ScheduleErrors) {
	const first = Object.values(errors)[0];
	return json({ message: first ?? 'Data tidak valid', errors }, { status: 400 });
}

export class DtoError extends Error {}

// ---------------------------------------------------------------------------
// Request parsing
// ---------------------------------------------------------------------------

export async function readDto(formData: FormData): Promise<any> {
	const raw = formData.get('contentRequestDto');
	let text = '';
	if (typeof raw === 'string') text = raw;
	else if (raw && typeof (raw as Blob).text === 'function') text = await (raw as Blob).text();
	if (!text) throw new DtoError('contentRequestDto is required');
	try {
		const parsed = JSON.parse(text);
		if (!parsed || typeof parsed !== 'object') throw new Error();
		return parsed;
	} catch {
		throw new DtoError('Invalid contentRequestDto format');
	}
}

function isFile(entry: FormDataEntryValue | null): entry is File {
	return entry instanceof File && entry.size > 0 && entry.name !== '';
}

/** Gambar baru: field `files` (banyak) atau `file` (klien lama). */
export function uploadedImages(formData: FormData): {
	files: File[];
	legacy: boolean;
	error?: string;
} {
	const many = formData.getAll('files').filter(isFile);
	const single = formData.getAll('file').filter(isFile);
	const files = [...many, ...single];
	if (files.length > MAX_FILES)
		return { files, legacy: false, error: `Maksimal ${MAX_FILES} gambar per unggahan.` };
	for (const f of files) {
		if (!ALLOWED_TYPES.includes(f.type))
			return { files, legacy: false, error: 'Format gambar harus PNG, JPEG, atau WEBP.' };
		if (f.size > MAX_FILE_SIZE)
			return { files, legacy: false, error: 'Ukuran gambar maksimal 10MB.' };
	}
	return { files, legacy: single.length > 0 && many.length === 0 };
}

const has = (o: any, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const emptyToNull = (v: unknown) => (v === undefined || v === null || v === '' ? null : String(v));
const toInt = (v: unknown, fallback: number) => {
	if (v === undefined || v === null || v === '') return fallback;
	const n = Number(v);
	return Number.isFinite(n) ? n : NaN;
};

export type MergedSchedule = ReturnType<typeof mergeSchedule>;

/** Gabungkan field jadwal dari request dengan nilai yang sudah ada (PUT bersifat parsial). */
export function mergeSchedule(dto: any, existing?: ContentRow) {
	const base = existing
		? {
				...toRule(existing),
				duration_seconds: existing.duration_seconds,
				is_priority: existing.is_priority ?? false
			}
		: {
				active: true,
				start_date: null as string | null,
				end_date: null as string | null,
				days_of_week: [] as number[],
				schedule_mode: 'always' as ScheduleMode,
				start_time: null as string | null,
				end_time: null as string | null,
				prayers: [] as string[],
				minutes_before: 0,
				minutes_after: 0,
				duration_seconds: DURATION_DEFAULT,
				is_priority: false
			};

	const merged = {
		...base,
		auto_disabled_at: existing?.auto_disabled_at ?? null,
		active: has(dto, 'active') ? Boolean(dto.active) : base.active,
		start_date: has(dto, 'start_date') ? emptyToNull(dto.start_date) : base.start_date,
		end_date: has(dto, 'end_date') ? emptyToNull(dto.end_date) : base.end_date,
		days_of_week: has(dto, 'days_of_week')
			? Array.isArray(dto.days_of_week)
				? [...new Set<number>(dto.days_of_week.map(Number))].sort()
				: (null as any)
			: base.days_of_week,
		schedule_mode: has(dto, 'schedule_mode') ? dto.schedule_mode : base.schedule_mode,
		start_time: has(dto, 'start_time') ? emptyToNull(dto.start_time) : base.start_time,
		end_time: has(dto, 'end_time') ? emptyToNull(dto.end_time) : base.end_time,
		prayers: has(dto, 'prayers')
			? Array.isArray(dto.prayers)
				? [...new Set<string>(dto.prayers.map(String))]
				: (null as any)
			: base.prayers,
		minutes_before: has(dto, 'minutes_before') ? toInt(dto.minutes_before, 0) : base.minutes_before,
		minutes_after: has(dto, 'minutes_after') ? toInt(dto.minutes_after, 0) : base.minutes_after,
		duration_seconds: has(dto, 'duration_seconds')
			? toInt(dto.duration_seconds, DURATION_DEFAULT)
			: base.duration_seconds,
		is_priority: has(dto, 'is_priority') ? dto.is_priority === true : base.is_priority
	};

	// Field yang tidak dipakai oleh mode terpilih dikosongkan supaya data bersih.
	if (merged.schedule_mode !== 'fixed_time') {
		merged.start_time = null;
		merged.end_time = null;
	}
	if (merged.schedule_mode !== 'prayer_relative') {
		merged.prayers = [];
		merged.minutes_before = 0;
		merged.minutes_after = 0;
	}
	return merged;
}

export function scheduleData(m: MergedSchedule) {
	return {
		start_date: strToDate(m.start_date),
		end_date: strToDate(m.end_date),
		days_of_week: m.days_of_week,
		schedule_mode: m.schedule_mode,
		start_time: m.start_time,
		end_time: m.end_time,
		prayers: m.prayers,
		minutes_before: m.minutes_before,
		minutes_after: m.minutes_after,
		duration_seconds: m.duration_seconds,
		is_priority: m.is_priority
	};
}

export function validate(dto: any, merged: MergedSchedule, requireTitle: boolean): ScheduleErrors {
	const errors: ScheduleErrors = {};
	if (requireTitle || has(dto, 'title')) {
		if (typeof dto.title !== 'string' || !dto.title.trim()) errors.title = 'Judul wajib diisi.';
		else if (dto.title.length > 255) errors.title = 'Judul maksimal 255 karakter.';
	}
	if (has(dto, 'is_priority') && typeof dto.is_priority !== 'boolean')
		errors.is_priority = 'Prioritas harus true atau false.';
	Object.assign(errors, validateSchedule(merged));
	if (
		!errors.end_date &&
		merged.active &&
		merged.end_date &&
		toLocalMoment(new Date()).date > merged.end_date
	) {
		errors.end_date =
			'Tanggal selesai sudah lewat. Perpanjang tanggal selesai untuk menayangkan lagi.';
	}
	return errors;
}

// ---------------------------------------------------------------------------
// Grup gambar
// ---------------------------------------------------------------------------

export type Slot = { kind: 'existing'; image: ImageRow } | { kind: 'upload'; file: File };

/**
 * Susunan gambar akhir. `dto.images` (opsional) berisi urutan:
 * `{ id }` untuk gambar yang sudah ada, `{ upload: n }` untuk file baru ke-n di field `files`.
 * Tanpa `dto.images`: gambar lama dipertahankan dan file baru ditambahkan di belakang,
 * kecuali klien lama mengirim satu field `file` (gambar diganti).
 */
export function planImages(
	dto: any,
	files: File[],
	legacy: boolean,
	existing: ImageRow[]
): { slots: Slot[]; error?: string } {
	if (Array.isArray(dto.images)) {
		const byId = new Map(existing.map((img) => [Number(img.id), img]));
		const slots: Slot[] = [];
		const usedUploads = new Set<number>();
		for (const entry of dto.images) {
			if (entry && has(entry, 'id')) {
				const img = byId.get(Number(entry.id));
				if (!img) return { slots, error: `Gambar ${entry.id} bukan milik konten ini.` };
				slots.push({ kind: 'existing', image: img });
				byId.delete(Number(entry.id));
			} else if (entry && has(entry, 'upload')) {
				const idx = Number(entry.upload);
				if (!files[idx] || usedUploads.has(idx))
					return { slots, error: 'Urutan gambar tidak valid.' };
				usedUploads.add(idx);
				slots.push({ kind: 'upload', file: files[idx] });
			} else {
				return { slots, error: 'Urutan gambar tidak valid.' };
			}
		}
		// File yang terunggah tapi tidak disebut di urutan ditaruh di belakang.
		files.forEach((file, idx) => {
			if (!usedUploads.has(idx)) slots.push({ kind: 'upload', file });
		});
		return { slots };
	}
	const kept: Slot[] = legacy
		? []
		: existing.map((image) => ({ kind: 'existing' as const, image }));
	return { slots: [...kept, ...files.map((file) => ({ kind: 'upload' as const, file }))] };
}

/** Simpan file baru ke S3, tulis urutan di content_image, lalu hapus gambar yang dibuang. */
export async function applyImages(contentId: bigint, slots: Slot[], existing: ImageRow[]) {
	const uploadedKeys: string[] = [];
	try {
		const finalRows: Array<{ id?: bigint; file_key: string }> = [];
		for (const slot of slots) {
			if (slot.kind === 'existing') {
				finalRows.push({ id: slot.image.id, file_key: slot.image.file_key });
			} else {
				const key = `${contentId}/${randomUUID()}`;
				const buffer = Buffer.from(await slot.file.arrayBuffer());
				await storeFile(BUCKET_CONTENT, key, buffer, slot.file.name, slot.file.type);
				uploadedKeys.push(key);
				finalRows.push({ file_key: key });
			}
		}

		const keptIds = new Set(
			finalRows.filter((r) => r.id !== undefined).map((r) => r.id!.toString())
		);
		const removed = existing.filter((img) => !keptIds.has(img.id.toString()));

		await prisma.$transaction([
			prisma.content_image.deleteMany({ where: { id: { in: removed.map((r) => r.id) } } }),
			...finalRows.map((row, index) =>
				row.id !== undefined
					? prisma.content_image.update({ where: { id: row.id }, data: { order_index: index } })
					: prisma.content_image.create({
							data: { content_id: contentId, order_index: index, file_key: row.file_key }
						})
			)
		]);

		await deleteFiles(
			BUCKET_CONTENT,
			removed.map((r) => r.file_key)
		);
	} catch (error) {
		await deleteFiles(BUCKET_CONTENT, uploadedKeys);
		throw error;
	}
}

export async function imageResponse(key: string): Promise<Response> {
	const { body, contentType } = await getFileObject(BUCKET_CONTENT, key);
	let stream: any = body;
	if (body && typeof (body as any).transformToWebStream === 'function') {
		stream = (body as any).transformToWebStream();
	}
	return new Response(stream as ReadableStream, {
		headers: {
			'Content-Type': contentType || 'image/jpeg',
			'Cache-Control': 'public, max-age=300'
		}
	});
}

/** Ubah error dari authenticateRequest (SvelteKit `error()`) / DtoError jadi respons JSON. */
export function errorResponse(err: any, context: string) {
	if (err instanceof DtoError) return json({ message: err.message }, { status: 400 });
	if (err?.status) {
		return json({ message: err.body?.message || err.message }, { status: err.status });
	}
	console.error(`Error ${context}:`, err);
	return json({ message: 'Internal server error' }, { status: 500 });
}
