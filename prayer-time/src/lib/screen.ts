/**
 * Logika layar utama (M5): sholat berikutnya dan mode layar (normal, menjelang sholat, adzan).
 * Modul murni supaya bisa diuji; jam dibaca dari `now` (termasuk Time Machine).
 */
import { PRAYER_KEYS, type DisplaySettings, type PrayerKey } from './displaySettings';

export interface PrayerEntry {
	name: string;
	time: string; // HH:MM
}

/** Lama tahap Adzan (detik), dipotong bila jeda iqamah lebih pendek. */
export const ADZAN_STAGE_SECONDS = 180;
/** Layar Adzan tetap tampil sekian menit setelah iqamah, lalu kembali ke slide. */
export const AFTER_IQAMAH_MINUTES = 3;

const NAME_TO_KEY: Record<string, PrayerKey> = {
	Subuh: 'subuh',
	Dzuhur: 'dzuhur',
	Ashar: 'ashar',
	Maghrib: 'maghrib',
	Isya: 'isya'
};

/** Maghrib, Isya, dan Subuh memakai layar Adzan gelap (mode malam). */
export const NIGHT_PRAYERS = ['Maghrib', 'Isya', 'Subuh'];
export const isNightPrayer = (name: string) => NIGHT_PRAYERS.includes(name);

function atTime(base: Date, time: string, dayOffset = 0): Date {
	const [h, m] = time.split(':').map(Number);
	return new Date(base.getFullYear(), base.getMonth(), base.getDate() + dayOffset, h, m, 0, 0);
}

export interface NextPrayer {
	index: number;
	prayer: PrayerEntry;
	msLeft: number;
}

/** Sholat berikutnya; bila hari ini sudah habis, Subuh besok. */
export function getNextPrayer(prayers: PrayerEntry[], now: Date): NextPrayer | null {
	if (!prayers.length) return null;
	let best: NextPrayer | null = null;
	prayers.forEach((prayer, index) => {
		const ms = atTime(now, prayer.time).getTime() - now.getTime();
		if (ms > 0 && (!best || ms < best.msLeft)) best = { index, prayer, msLeft: ms };
	});
	if (best) return best;
	return {
		index: 0,
		prayer: prayers[0],
		msLeft: atTime(now, prayers[0].time, 1).getTime() - now.getTime()
	};
}

export type AdzanStage = 'adzan' | 'sunnah' | 'iqamah';

export type ScreenState =
	| { mode: 'normal' }
	| { mode: 'pre'; prayer: PrayerEntry; secondsLeft: number }
	| {
			mode: 'adzan';
			prayer: PrayerEntry;
			stage: AdzanStage;
			iqamahMinutes: number;
			/** HH:MM waktu iqamah */
			iqamahTime: string;
			secondsToIqamah: number;
			/** 0..1, kemajuan dari adzan menuju iqamah */
			progress: number;
	  };

const pad = (n: number) => String(n).padStart(2, '0');

export function getScreenState(
	prayers: PrayerEntry[],
	now: Date,
	settings: DisplaySettings
): ScreenState {
	for (const prayer of prayers) {
		const key = NAME_TO_KEY[prayer.name];
		if (!key) continue; // hanya sholat wajib
		const start = atTime(now, prayer.time);
		const elapsed = (now.getTime() - start.getTime()) / 1000;
		const iqamahMinutes = settings[key];
		const iqamahS = iqamahMinutes * 60;

		if (elapsed >= 0 && elapsed < iqamahS + AFTER_IQAMAH_MINUTES * 60) {
			const stage: AdzanStage =
				elapsed >= iqamahS
					? 'iqamah'
					: elapsed < Math.min(ADZAN_STAGE_SECONDS, iqamahS)
						? 'adzan'
						: 'sunnah';
			const iqamahAt = new Date(start.getTime() + iqamahS * 1000);
			return {
				mode: 'adzan',
				prayer,
				stage,
				iqamahMinutes,
				iqamahTime: `${pad(iqamahAt.getHours())}:${pad(iqamahAt.getMinutes())}`,
				secondsToIqamah: Math.max(0, Math.ceil(iqamahS - elapsed)),
				progress: iqamahS === 0 ? 1 : Math.min(1, elapsed / iqamahS)
			};
		}

		const preS = settings.pre_prayer_minutes * 60;
		if (preS > 0 && elapsed < 0 && elapsed >= -preS) {
			return { mode: 'pre', prayer, secondsLeft: Math.ceil(-elapsed) };
		}
	}
	return { mode: 'normal' };
}

/** 83 -> "01:23"; 3723 -> "01:02:03" (jam hanya bila perlu atau `withHours`). */
export function formatCountdown(totalSeconds: number, withHours = false): string {
	const s = Math.max(0, Math.floor(totalSeconds));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const sec = s % 60;
	return withHours || h > 0 ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

export { PRAYER_KEYS };
