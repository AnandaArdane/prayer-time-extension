import { json } from '@sveltejs/kit';
import { authenticateRequest } from '$lib/server/auth';
import { loadSettings, saveSettings } from '$lib/server/displaySettings';
import { validateSettings } from '$lib/displaySettings';
import type { RequestHandler } from './$types';

/**
 * GET /api/settings/iqamah (publik): jeda adzan ke iqamah per sholat (menit) dan batas
 * "menjelang sholat": { subuh, dzuhur, ashar, maghrib, isya, pre_prayer_minutes }.
 */
export const GET: RequestHandler = async () => {
	try {
		return json(await loadSettings());
	} catch (err) {
		console.error('Error fetching iqamah settings:', err);
		return json({ message: 'Internal server error' }, { status: 500 });
	}
};

/** PUT /api/settings/iqamah (token admin): semua nilai wajib bilangan bulat 0–60. */
export const PUT: RequestHandler = async ({ request }) => {
	try {
		await authenticateRequest(request);
		const body = await request.json().catch(() => null);
		const result = validateSettings(body);
		if (result.errors) {
			return json({ message: 'Pengaturan tidak valid.', errors: result.errors }, { status: 400 });
		}
		return json(await saveSettings(result.settings));
	} catch (err: any) {
		if (err?.status) return json({ message: err.body?.message ?? 'Error' }, { status: err.status });
		console.error('Error saving iqamah settings:', err);
		return json({ message: 'Internal server error' }, { status: 500 });
	}
};
