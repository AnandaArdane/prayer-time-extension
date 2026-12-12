/**
 * Kajian untuk layar utama V2: urutan, penyaringan yang sudah lewat, dan label waktu.
 * Modul murni, tanpa DB / HTTP.
 */
import type { SidebarEvent } from './services/prayerService';

const DAYS = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const ymd = (d: Date) =>
	`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const startOf = (e: SidebarEvent) => new Date(`${e.date}T${e.time}:00`);

/** Kajian yang belum mulai pada `now`, urut dari yang paling dekat. */
export function upcomingEvents(events: SidebarEvent[], now: Date): SidebarEvent[] {
	return events
		.filter((e) => startOf(e).getTime() >= now.getTime() - 60_000)
		.sort((a, b) => startOf(a).getTime() - startOf(b).getTime());
}

/** "Malam ini, 19:30", "Hari ini, 13:00", "Besok, 05:30", "Rabu, 18:30", "Ahad 13 Des, 05:30". */
export function whenLabel(e: SidebarEvent, now: Date): string {
	const start = startOf(e);
	const todayStr = ymd(now);
	const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
	const weekAhead = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
	if (e.date === todayStr) return `${start.getHours() >= 18 ? 'Malam' : 'Hari'} ini, ${e.time}`;
	if (e.date === ymd(tomorrow)) return `Besok, ${e.time}`;
	const day = DAYS[start.getDay()];
	if (start.getTime() < weekAhead.getTime()) return `${day}, ${e.time}`;
	return `${day} ${start.getDate()} ${MONTHS[start.getMonth()]}, ${e.time}`;
}

/** Kajian pertama hari ini yang mulai pada atau setelah `after` (HH:MM), untuk pengumuman mode menjelang sholat. */
export function sessionAfterPrayer(
	events: SidebarEvent[],
	now: Date,
	afterTime: string
): SidebarEvent | null {
	const today = ymd(now);
	return (
		events
			.filter((e) => e.date === today && e.time >= afterTime)
			.sort((a, b) => a.time.localeCompare(b.time))[0] ?? null
	);
}
