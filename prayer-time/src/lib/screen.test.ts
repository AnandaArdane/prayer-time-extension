import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, validateSettings } from './displaySettings';
import { formatCountdown, getNextPrayer, getScreenState, type PrayerEntry } from './screen';

const prayers: PrayerEntry[] = [
	{ name: 'Subuh', time: '04:05' },
	{ name: 'Dzuhur', time: '11:45' },
	{ name: 'Ashar', time: '15:10' },
	{ name: 'Maghrib', time: '18:00' },
	{ name: 'Isya', time: '19:15' }
];
const at = (hhmmss: string) => new Date(`2026-12-05T${hhmmss}`);

describe('getNextPrayer', () => {
	it('memilih sholat terdekat berikutnya', () => {
		const n = getNextPrayer(prayers, at('19:02:37'))!;
		expect(n.prayer.name).toBe('Isya');
		expect(Math.round(n.msLeft / 1000)).toBe(12 * 60 + 23);
	});
	it('setelah Isya, Subuh besok', () => {
		const n = getNextPrayer(prayers, at('21:00:00'))!;
		expect(n.prayer.name).toBe('Subuh');
		expect(n.msLeft).toBe(7 * 3600 * 1000 + 5 * 60 * 1000);
	});
	it('daftar kosong', () => expect(getNextPrayer([], at('10:00:00'))).toBeNull());
});

describe('getScreenState', () => {
	it('normal di luar jendela sholat', () => {
		expect(getScreenState(prayers, at('13:00:00'), DEFAULT_SETTINGS).mode).toBe('normal');
	});
	it('menjelang sholat: 10 menit sebelum Isya', () => {
		const s = getScreenState(prayers, at('19:05:00'), DEFAULT_SETTINGS);
		expect(s).toMatchObject({ mode: 'pre', secondsLeft: 600 });
		expect(getScreenState(prayers, at('19:04:59'), DEFAULT_SETTINGS).mode).toBe('normal');
	});
	it('batas menjelang bisa diatur, 0 = nonaktif', () => {
		expect(
			getScreenState(prayers, at('19:00:00'), { ...DEFAULT_SETTINGS, pre_prayer_minutes: 20 }).mode
		).toBe('pre');
		expect(
			getScreenState(prayers, at('19:14:00'), { ...DEFAULT_SETTINGS, pre_prayer_minutes: 0 }).mode
		).toBe('normal');
	});
	it('tahapan adzan, sunnah, iqamah', () => {
		expect(getScreenState(prayers, at('19:15:00'), DEFAULT_SETTINGS)).toMatchObject({
			mode: 'adzan',
			stage: 'adzan',
			iqamahTime: '19:25',
			secondsToIqamah: 600
		});
		expect(getScreenState(prayers, at('19:18:00'), DEFAULT_SETTINGS)).toMatchObject({
			stage: 'sunnah'
		});
		const s = getScreenState(prayers, at('19:16:13'), DEFAULT_SETTINGS);
		expect(s).toMatchObject({ stage: 'adzan', secondsToIqamah: 527 }); // 08:47
		expect(getScreenState(prayers, at('19:25:00'), DEFAULT_SETTINGS)).toMatchObject({
			stage: 'iqamah'
		});
	});
	it('kembali normal 3 menit setelah iqamah', () => {
		expect(getScreenState(prayers, at('19:27:59'), DEFAULT_SETTINGS).mode).toBe('adzan');
		expect(getScreenState(prayers, at('19:28:00'), DEFAULT_SETTINGS).mode).toBe('normal');
	});
	it('memakai jeda per sholat (Maghrib 5 menit)', () => {
		expect(getScreenState(prayers, at('18:04:00'), DEFAULT_SETTINGS)).toMatchObject({
			stage: 'sunnah',
			iqamahMinutes: 5,
			iqamahTime: '18:05'
		});
		expect(getScreenState(prayers, at('18:05:00'), DEFAULT_SETTINGS)).toMatchObject({
			stage: 'iqamah'
		});
	});
	it('jeda 0: langsung tahap iqamah', () => {
		const s = getScreenState(prayers, at('11:45:00'), { ...DEFAULT_SETTINGS, dzuhur: 0 });
		expect(s).toMatchObject({ mode: 'adzan', stage: 'iqamah', secondsToIqamah: 0, progress: 1 });
	});
});

describe('formatCountdown', () => {
	it('format mm:ss dan hh:mm:ss', () => {
		expect(formatCountdown(527)).toBe('08:47');
		expect(formatCountdown(743, true)).toBe('00:12:23');
		expect(formatCountdown(3723)).toBe('01:02:03');
	});
});

describe('validateSettings', () => {
	it('menerima nilai 0–60', () => {
		expect(validateSettings({ ...DEFAULT_SETTINGS, subuh: 0, isya: 60 }).settings).toMatchObject({
			subuh: 0,
			isya: 60
		});
	});
	it('menolak di luar rentang, bukan bilangan bulat, atau hilang', () => {
		const r = validateSettings({
			...DEFAULT_SETTINGS,
			subuh: 61,
			dzuhur: -1,
			ashar: 1.5,
			maghrib: '5'
		});
		expect(Object.keys(r.errors!).sort()).toEqual(['ashar', 'dzuhur', 'maghrib', 'subuh']);
		expect(validateSettings({}).errors).toBeTruthy();
	});
});
