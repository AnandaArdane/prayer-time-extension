import { prisma } from '$lib/server/prisma';
import { DEFAULT_SETTINGS, type DisplaySettings } from '$lib/displaySettings';

type Row = {
	iqamah_subuh: number;
	iqamah_dzuhur: number;
	iqamah_ashar: number;
	iqamah_maghrib: number;
	iqamah_isya: number;
	pre_prayer_minutes: number;
};

const toSettings = (r: Row): DisplaySettings => ({
	subuh: r.iqamah_subuh,
	dzuhur: r.iqamah_dzuhur,
	ashar: r.iqamah_ashar,
	maghrib: r.iqamah_maghrib,
	isya: r.iqamah_isya,
	pre_prayer_minutes: r.pre_prayer_minutes
});

const toRow = (s: DisplaySettings): Row => ({
	iqamah_subuh: s.subuh,
	iqamah_dzuhur: s.dzuhur,
	iqamah_ashar: s.ashar,
	iqamah_maghrib: s.maghrib,
	iqamah_isya: s.isya,
	pre_prayer_minutes: s.pre_prayer_minutes
});

/** Pengaturan tersimpan; nilai default bila baris belum ada. */
export async function loadSettings(): Promise<DisplaySettings> {
	const row = await prisma.display_setting.findUnique({ where: { id: 1 } });
	return row ? toSettings(row) : { ...DEFAULT_SETTINGS };
}

export async function saveSettings(settings: DisplaySettings): Promise<DisplaySettings> {
	const data = toRow(settings);
	const row = await prisma.display_setting.upsert({
		where: { id: 1 },
		create: { id: 1, ...data },
		update: data
	});
	return toSettings(row);
}
