<script lang="ts">
	import { onMount } from 'svelte';
	import { getCookie } from '$lib/utils';
	import StudySessionForm from '$lib/components/admin/StudySessionForm.svelte';
	import ConfirmDialog from '$lib/components/admin/ConfirmDialog.svelte';
	import Toast from '$lib/components/admin/Toast.svelte';
	import { setSessionStats } from '$lib/adminStats.svelte';
	import {
		DAYS,
		GROUP_ORDER,
		addDays,
		groupOf,
		longDate,
		relDay,
		slotsText,
		todayWib,
		wday,
		type StudySessionItem
	} from '$lib/studySessions';

	const MONTHS = [
		'Jan',
		'Feb',
		'Mar',
		'Apr',
		'Mei',
		'Jun',
		'Jul',
		'Agu',
		'Sep',
		'Okt',
		'Nov',
		'Des'
	];

	let today = $state(todayWib());
	let sessions = $state<StudySessionItem[]>([]);
	let isLoading = $state(true);
	let loadError = $state('');
	let tab = $state<'upcoming' | 'past'>('upcoming');
	let query = $state('');
	let drawerOpen = $state(false);
	let editingItem = $state<StudySessionItem | null>(null);
	let deleteItem = $state<StudySessionItem | null>(null);
	let isDeleting = $state(false);
	let toast = $state('');
	let toastTimer: ReturnType<typeof setTimeout>;

	const upcoming = $derived(sessions.filter((s) => s.date >= today));
	const past = $derived(sessions.filter((s) => s.date < today && !s.is_holiday).reverse());
	const nextSession = $derived(upcoming.find((s) => !s.is_holiday));
	const q = $derived(query.trim().toLowerCase());
	const shown = $derived(
		(tab === 'upcoming' ? upcoming : past).filter(
			(s) => !q || `${s.title} ${s.place ?? ''}`.toLowerCase().includes(q)
		)
	);
	const groups = $derived(
		(tab === 'upcoming' ? [...GROUP_ORDER] : ['Sudah lewat'])
			.map((label) => ({ label, items: shown.filter((s) => groupOf(s.date, today) === label) }))
			.filter((g) => g.items.length > 0)
	);
	// Tempat yang pernah dipakai, untuk pilihan cepat di form.
	const places = $derived([
		...new Set(sessions.map((s) => s.place).filter((p): p is string => !!p))
	]);

	const keyOf = (s: StudySessionItem) => `${s.id}-${s.date}-${s.time}`;

	function flash(msg: string) {
		toast = msg;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (toast = ''), 2400);
	}

	async function fetchSessions() {
		today = todayWib();
		isLoading = sessions.length === 0;
		loadError = '';
		try {
			const res = await fetch(
				`/api/study-sessions?from=${addDays(today, -30)}&to=${addDays(today, 42)}`
			);
			if (res.ok) {
				sessions = await res.json();
				setSessionStats(sessions);
			} else {
				loadError = `Gagal memuat kajian (${res.status}).`;
			}
		} catch (e) {
			console.error('Failed to fetch study sessions', e);
			loadError = 'Gagal terhubung ke server.';
		} finally {
			isLoading = false;
		}
	}

	function openCreate() {
		editingItem = null;
		drawerOpen = true;
	}

	function openEdit(item: StudySessionItem) {
		editingItem = item;
		drawerOpen = true;
	}

	async function handleSaved(message: string) {
		drawerOpen = false;
		tab = 'upcoming';
		flash(message);
		await fetchSessions();
	}

	const authHeader = () => ({ Authorization: `Bearer ${getCookie('jwt')}` });

	async function toggleHoliday(s: StudySessionItem) {
		const turnOff = !s.is_holiday;
		const url = `/api/study-sessions/${s.id}/holidays`;
		try {
			const res = turnOff
				? await fetch(url, {
						method: 'POST',
						headers: { ...authHeader(), 'Content-Type': 'application/json' },
						body: JSON.stringify({ date: s.date, time: s.time.substring(0, 5) })
					})
				: await fetch(`${url}?date=${s.date}&time=${s.time.substring(0, 5)}`, {
						method: 'DELETE',
						headers: authHeader()
					});
			if (res.ok) {
				flash(
					turnOff
						? `${longDate(s.date)} diliburkan, tidak tampil di layar`
						: `Libur dibatalkan, ${longDate(s.date)} tampil lagi di layar`
				);
			} else {
				const body = await res.json().catch(() => null);
				flash(body?.message || 'Gagal mengubah libur.');
			}
		} catch (e) {
			console.error('Toggle holiday error', e);
			flash('Gagal terhubung ke server.');
		}
		await fetchSessions();
	}

	async function duplicate(s: StudySessionItem) {
		try {
			const res = await fetch(`/api/study-sessions/${s.id}/duplicate`, {
				method: 'POST',
				headers: authHeader()
			});
			if (res.ok) {
				const copy = await res.json();
				tab = 'upcoming';
				flash(`Disalin ke ${longDate(copy.date)}`);
			} else {
				const body = await res.json().catch(() => null);
				flash(body?.message || 'Gagal menyalin kajian.');
			}
		} catch (e) {
			console.error('Duplicate error', e);
			flash('Gagal terhubung ke server.');
		}
		await fetchSessions();
	}

	async function confirmDelete() {
		if (!deleteItem) return;
		isDeleting = true;
		try {
			const res = await fetch(`/api/study-sessions/${deleteItem.id}`, {
				method: 'DELETE',
				headers: authHeader()
			});
			if (res.ok) {
				deleteItem = null;
				flash('Kajian dihapus');
				await fetchSessions();
			} else {
				const body = await res.json().catch(() => null);
				flash(body?.message || 'Gagal menghapus kajian.');
			}
		} catch (e) {
			console.error('Delete error', e);
			flash('Gagal terhubung ke server.');
		} finally {
			isDeleting = false;
		}
	}

	const deleteBody = $derived(
		deleteItem
			? deleteItem.type === 'weekly'
				? `"${deleteItem.title}" adalah kajian rutin (${slotsText(deleteItem.slots)}). Semua sesinya akan dihapus. Untuk satu tanggal saja, pakai Liburkan.`
				: `"${deleteItem.title}" akan dihapus dan tidak tampil lagi di layar. Tindakan ini tidak dapat dibatalkan.`
			: ''
	);

	onMount(() => {
		fetchSessions();
		// "Hari ini" dan daftar mendatang bergantung pada tanggal; segarkan tiap menit.
		const timer = setInterval(fetchSessions, 60_000);
		return () => {
			clearInterval(timer);
			clearTimeout(toastTimer);
		};
	});

	const monthOf = (v: string) => MONTHS[Number(v.slice(5, 7)) - 1];
	const iconBtn = 'w-11 h-11 rounded-xl flex items-center justify-center bg-transparent';
</script>

<svelte:head>
	<title>Jadwal kajian · Panel Takmir</title>
</svelte:head>

<div class="flex flex-col gap-6">
	<header class="flex flex-wrap justify-between items-end gap-4">
		<div class="flex flex-col gap-1.5">
			<span class="text-[12px] font-bold uppercase tracking-[0.12em] text-[#6b655e]"
				>Jadwal kajian</span
			>
			<h1 class="m-0 text-[30px] font-extrabold tracking-[-0.03em] text-[#3a3533]">
				Kajian yang akan datang
			</h1>
			<p class="m-0 text-[14px] text-[#6b655e]">
				Kajian mulai hari ini tampil di baris "Jadwal Kajian Terdekat" layar utama.
			</p>
		</div>
		<button
			type="button"
			onclick={openCreate}
			class="flex items-center gap-2 h-12 px-5 border-none rounded-[14px] bg-[#4a4643] text-white text-[14px] font-bold shadow-[0_8px_20px_-4px_rgba(0,0,0,0.12)]"
		>
			<svg
				aria-hidden="true"
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2.5"
				stroke-linecap="round"><path d="M12 5v14M5 12h14"></path></svg
			>
			Tambah kajian
		</button>
	</header>

	{#if tab === 'upcoming' && nextSession && !q}
		<section
			aria-label="Kajian terdekat"
			class="flex flex-wrap items-stretch rounded-[28px] overflow-hidden bg-[#4a4643] text-[#f7f6f3] shadow-[0_25px_50px_-12px_rgba(0,0,0,0.18)]"
		>
			<div class="flex-[1_1_320px] box-border px-7 py-6 flex flex-col gap-2.5">
				<span
					class="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.12em] text-[#ded9d1]"
				>
					<span class="w-2 h-2 rounded-full bg-[#f87171]"></span>
					Kajian terdekat · {relDay(nextSession.date, today)}
				</span>
				<h2 class="m-0 text-[26px] font-extrabold tracking-[-0.02em]">{nextSession.title}</h2>
				<div class="flex flex-wrap gap-x-5 gap-y-2 text-[14px] text-[#ded9d1]">
					<span>{longDate(nextSession.date)}</span>
					<span>{nextSession.time.substring(0, 5)} WIB</span>
					<span>{nextSession.place || 'Tempat belum diisi'}</span>
				</div>
				<div class="flex gap-2 mt-1.5">
					<button
						type="button"
						onclick={() => openEdit(nextSession)}
						class="h-10 px-4 rounded-xl bg-[#ded9d1] text-[#3a3533] text-[13px] font-extrabold"
						>Ubah kajian</button
					>
				</div>
			</div>
			<div
				class="flex-[0_1_240px] min-h-[180px] flex items-center justify-center text-[13px] font-bold {nextSession.url
					? ''
					: 'bg-[#3a3533] text-[#ded9d1]'}"
			>
				{#if nextSession.url}
					<img
						src={nextSession.url}
						alt="Poster {nextSession.title}"
						class="w-full h-full object-cover"
					/>
				{:else}
					Tanpa poster
				{/if}
			</div>
		</section>
	{/if}

	<div class="flex flex-wrap gap-3 items-center">
		<div class="grid grid-cols-2 gap-1 p-1 rounded-[14px] bg-white border border-[#e5e2dd]">
			{#each [{ key: 'upcoming', label: `Mendatang (${upcoming.length})` }, { key: 'past', label: `Sudah lewat (${past.length})` }] as t (t.key)}
				<button
					type="button"
					aria-pressed={tab === t.key}
					onclick={() => (tab = t.key as 'upcoming' | 'past')}
					class="h-[38px] px-4 rounded-[10px] text-[13px] {tab === t.key
						? 'bg-[#4a4643] text-white font-extrabold'
						: 'bg-transparent text-[#4a4643] font-semibold'}">{t.label}</button
				>
			{/each}
		</div>
		<div
			class="flex-[1_1_240px] flex items-center gap-2.5 h-[46px] px-4 bg-white rounded-[14px] border border-[#e5e2dd] text-[#6b655e]"
		>
			<svg
				aria-hidden="true"
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				><circle cx="11" cy="11" r="7"></circle><path d="M21 21l-4.3-4.3"></path></svg
			>
			<label for="cari-kajian" class="sr-only">Cari kajian</label>
			<input
				id="cari-kajian"
				type="text"
				placeholder="Cari judul atau tempat"
				bind:value={query}
				class="flex-1 min-w-0 border-none outline-none bg-transparent text-[14px] font-medium text-[#3a3533] placeholder:text-[#757575]"
			/>
		</div>
	</div>

	{#if loadError}
		<p
			role="alert"
			class="m-0 text-[13px] font-bold text-[#b33d3d] bg-[#fbebeb] rounded-[14px] px-4 py-3"
		>
			{loadError}
		</p>
	{/if}

	{#if isLoading}
		<div class="flex flex-col items-center justify-center py-20 gap-4">
			<div
				class="w-10 h-10 border-4 border-[#ded9d1] border-t-[#4a4643] rounded-full animate-spin"
			></div>
			<span class="text-[13px] font-semibold text-[#6b655e]">Memuat kajian...</span>
		</div>
	{:else if groups.length === 0}
		<div
			class="px-6 py-12 rounded-3xl border-2 border-dashed border-[#ded9d1] bg-white flex flex-col items-center gap-2 text-center"
		>
			<span class="text-[16px] font-extrabold text-[#3a3533]">
				{q
					? 'Tidak ada kajian yang cocok'
					: tab === 'upcoming'
						? 'Belum ada kajian mendatang'
						: 'Belum ada kajian yang lewat'}
			</span>
			<span class="text-[14px] text-[#6b655e]">Tambah kajian baru, atau ubah pencarian.</span>
		</div>
	{:else}
		{#each groups as g (g.label)}
			<section aria-label={g.label} class="flex flex-col gap-2.5">
				<div class="flex items-baseline gap-2.5 px-1">
					<h2 class="m-0 text-[15px] font-extrabold text-[#3a3533]">{g.label}</h2>
					<span class="text-[13px] font-semibold text-[#6b655e]">{g.items.length} kajian</span>
				</div>
				{#each g.items as s (keyOf(s))}
					{@const isToday = s.date === today}
					{@const isNext =
						tab === 'upcoming' && !q && nextSession && keyOf(nextSession) === keyOf(s)}
					<article
						class="flex flex-wrap items-center gap-[18px] p-3.5 bg-white rounded-3xl border-[1.5px] shadow-[0_10px_30px_-10px_rgba(0,0,0,0.05)] {isNext
							? 'border-[#4a4643]'
							: 'border-[#eeebe6]'} {s.date < today
							? 'opacity-75'
							: s.is_holiday
								? 'opacity-60'
								: ''}"
					>
						<div
							class="w-[68px] h-[76px] shrink-0 rounded-[18px] flex flex-col items-center justify-center gap-0.5 {isToday
								? 'bg-[#4a4643] text-white'
								: 'bg-[#f7f6f3] text-[#3a3533]'}"
						>
							<span class="text-[11px] font-extrabold uppercase tracking-[0.08em]"
								>{DAYS[wday(s.date)].slice(0, 3)}</span
							>
							<span class="text-[26px] font-extrabold leading-none">{Number(s.date.slice(8))}</span>
							<span class="text-[11px] font-bold uppercase tracking-[0.08em]"
								>{monthOf(s.date)}</span
							>
						</div>
						<div class="flex-[1_1_220px] min-w-0 flex flex-col gap-1.5">
							<div class="flex flex-wrap items-center gap-2">
								<span
									class="px-2.5 py-[3px] rounded-full bg-[#fbebeb] text-[#9b2c2c] text-[12px] font-extrabold"
									>{s.time.substring(0, 5)} WIB</span
								>
								{#if s.type === 'weekly'}
									<span
										class="px-2.5 py-[3px] rounded-full bg-[#ede9e3] text-[#3a3533] text-[12px] font-extrabold"
										>Rutin · {slotsText(s.slots)}</span
									>
								{/if}
								{#if s.is_holiday}
									<span
										class="px-2.5 py-[3px] rounded-full bg-[#fff7ed] text-[#9a3412] border border-[#fed7aa] text-[12px] font-extrabold"
										>Libur, tidak tampil di layar</span
									>
								{/if}
								{#if isToday}
									<span
										class="px-2.5 py-[3px] rounded-full bg-[#4a4643] text-white text-[12px] font-extrabold"
										>Hari ini</span
									>
								{/if}
								<span class="text-[12px] font-semibold text-[#6b655e]">{relDay(s.date, today)}</span
								>
							</div>
							<h3 class="m-0 text-[17px] font-extrabold tracking-[-0.01em] text-[#3a3533]">
								{s.title}
							</h3>
							<span class="text-[13px] text-[#4a4643]">{s.place || 'Tempat belum diisi'}</span>
						</div>
						<div
							class="w-16 h-[76px] shrink-0 rounded-[14px] overflow-hidden flex items-center justify-center text-center text-[11px] font-bold leading-tight p-1 box-border {s.url
								? 'bg-[#c4b9af]'
								: 'bg-white border border-dashed border-[#c4b9af] text-[#6b655e]'}"
						>
							{#if s.url}
								<img
									src={s.url}
									alt="Poster {s.title}"
									class="w-full h-full object-cover rounded-[10px]"
								/>
							{:else}
								Tanpa poster
							{/if}
						</div>
						<div class="flex items-center gap-0.5">
							<button
								type="button"
								onclick={() => openEdit(s)}
								aria-label="Ubah {s.title}"
								class="{iconBtn} text-[#4a4643]"
							>
								<svg
									aria-hidden="true"
									width="18"
									height="18"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
									stroke-linejoin="round"
									><path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z"></path></svg
								>
							</button>
							{#if s.type === 'once'}
								<button
									type="button"
									onclick={() => duplicate(s)}
									aria-label="Salin {s.title} ke minggu depan"
									title="Salin ke minggu depan"
									class="{iconBtn} text-[#4a4643]"
								>
									<svg
										aria-hidden="true"
										width="18"
										height="18"
										viewBox="0 0 24 24"
										fill="none"
										stroke="currentColor"
										stroke-width="2"
										stroke-linecap="round"
										stroke-linejoin="round"
										><rect x="9" y="9" width="12" height="12" rx="2"></rect><path
											d="M5 15V5a2 2 0 0 1 2-2h10"
										></path></svg
									>
								</button>
							{:else if s.date >= today}
								<button
									type="button"
									onclick={() => toggleHoliday(s)}
									aria-label="{s.is_holiday
										? 'Batalkan libur'
										: 'Liburkan'} {s.title} pada {longDate(s.date)}"
									title="{s.is_holiday ? 'Batalkan libur' : 'Liburkan'} {longDate(s.date)}"
									class="h-11 px-3 rounded-xl border-[1.5px] text-[12px] font-extrabold whitespace-nowrap {s.is_holiday
										? 'bg-[#fff7ed] text-[#9a3412] border-[#fed7aa]'
										: 'bg-white text-[#3a3533] border-[#e5e2dd]'}"
									>{s.is_holiday ? 'Batal libur' : 'Liburkan'}</button
								>
							{/if}
							<button
								type="button"
								onclick={() => (deleteItem = s)}
								aria-label="Hapus {s.title}"
								class="{iconBtn} text-[#b33d3d]"
							>
								<svg
									aria-hidden="true"
									width="18"
									height="18"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="2"
									stroke-linecap="round"
									stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"></path></svg
								>
							</button>
						</div>
					</article>
				{/each}
			</section>
		{/each}
	{/if}
</div>

{#if drawerOpen}
	{#key editingItem ? `${editingItem.id}` : 'baru'}
		<StudySessionForm
			item={editingItem}
			{places}
			{today}
			onclose={() => (drawerOpen = false)}
			onsaved={handleSaved}
		/>
	{/key}
{/if}

{#if deleteItem}
	<ConfirmDialog
		heading="Hapus kajian ini?"
		body={deleteBody}
		busy={isDeleting}
		onconfirm={confirmDelete}
		oncancel={() => (deleteItem = null)}
	/>
{/if}

<Toast message={toast} />
