/**
 * Angka di sidebar admin (prototipe Admin.dc.html):
 * jumlah konten, jumlah kajian mendatang, dan konten yang sedang tayang.
 * Halaman bisa memanggil `setContentStats` setelah memuat daftar supaya angka langsung sama.
 */
import type { Content } from '$lib/contentSchedule';

export const adminStats = $state<{
	contents: number | null;
	live: number | null;
	upcomingSessions: number | null;
}>({ contents: null, live: null, upcomingSessions: null });

/** Tanggal hari ini (WIB) dalam format YYYY-MM-DD. */
function todayWib(): string {
	return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

export function setContentStats(items: Pick<Content, 'status'>[]) {
	adminStats.contents = items.length;
	adminStats.live = items.filter((c) => c.status === 'live').length;
}

/** Sesi mendatang yang tampil di layar (sesi libur tidak dihitung). */
export function setSessionStats(items: { date: string; is_holiday?: boolean }[]) {
	const today = todayWib();
	adminStats.upcomingSessions = items.filter((s) => s.date >= today && !s.is_holiday).length;
}

export async function refreshAdminStats() {
	await Promise.all([
		fetch('/api/contents')
			.then((r) => (r.ok ? r.json() : null))
			.then((items) => items && setContentStats(items))
			.catch(() => {}),
		fetch('/api/study-sessions')
			.then((r) => (r.ok ? r.json() : null))
			.then((items) => items && setSessionStats(items))
			.catch(() => {})
	]);
}
