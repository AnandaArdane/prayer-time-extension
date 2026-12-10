<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { getCookie } from '$lib/utils';
	import ContentForm from '$lib/components/admin/ContentForm.svelte';
	import ConfirmDialog from '$lib/components/admin/ConfirmDialog.svelte';
	import Toast from '$lib/components/admin/Toast.svelte';
	import { setContentStats } from '$lib/adminStats.svelte';
	import {
		STATUS_META,
		SUMMARY_TILES,
		TILES,
		cardSchedule,
		type Content,
		type ContentStatus,
		type SummaryFilter
	} from '$lib/contentSchedule';

	let contents = $state<Content[]>([]);
	let isLoading = $state(true);
	let loadError = $state('');
	let drawerOpen = $state(false);
	let editingItem = $state<Content | null>(null);
	let deleteItem = $state<Content | null>(null);
	let isDeleting = $state(false);
	let query = $state('');
	let filter = $state<SummaryFilter | 'all'>('all');
	let toast = $state('');
	let toastTimer: ReturnType<typeof setTimeout>;

	const statusOf = (item: Content): ContentStatus =>
		item.status ?? (item.active ? 'live' : 'inactive');

	const tiles = $derived(
		SUMMARY_TILES.map((t) => ({
			...t,
			count: contents.filter((c) => t.statuses.includes(statusOf(c))).length,
			dot: STATUS_META[t.statuses[0]].dot
		}))
	);

	const q = $derived(query.trim().toLowerCase());
	const list = $derived(
		contents.filter((item) => {
			if (q && !item.title.toLowerCase().includes(q)) return false;
			if (filter === 'all') return true;
			return SUMMARY_TILES.find((t) => t.key === filter)!.statuses.includes(statusOf(item));
		})
	);
	const hasFilter = $derived(filter !== 'all' || q !== '');

	function flash(msg: string) {
		toast = msg;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (toast = ''), 2400);
	}

	async function fetchContents() {
		isLoading = contents.length === 0;
		loadError = '';
		try {
			const res = await fetch('/api/contents');
			if (res.ok) {
				contents = await res.json();
				setContentStats(contents);
				openFromQuery();
			} else {
				loadError = `Gagal memuat konten (${res.status}).`;
			}
		} catch (e) {
			console.error('Failed to fetch contents', e);
			loadError = 'Gagal terhubung ke server.';
		} finally {
			isLoading = false;
		}
	}

	// Tombol "Ubah jadwal" di timeline membuka /admin/contents?ubah=<id>.
	function openFromQuery() {
		const id = Number(page.url.searchParams.get('ubah'));
		if (!id) return;
		const target = contents.find((c) => c.id === id);
		goto('/admin/contents', { replaceState: true, noScroll: true, keepFocus: true });
		if (target) openEdit(target);
	}

	function openCreate() {
		editingItem = null;
		drawerOpen = true;
	}

	function openEdit(item: Content) {
		editingItem = item;
		drawerOpen = true;
	}

	async function handleSaved() {
		const wasEditing = editingItem !== null;
		drawerOpen = false;
		flash(wasEditing ? 'Perubahan konten disimpan' : 'Konten baru ditambahkan');
		await fetchContents();
	}

	async function toggleActive(item: Content) {
		const turnOn = !item.active;
		const dto: Record<string, unknown> = { active: turnOn };
		// Sama seperti prototipe: mengaktifkan konten yang sudah berakhir menghapus tanggal selesainya.
		if (turnOn && statusOf(item) === 'ended') dto.end_date = '';
		const formData = new FormData();
		formData.append('contentRequestDto', JSON.stringify(dto));

		// Saklar langsung berubah, lalu disimpan ke API.
		contents = contents.map((c) => (c.id === item.id ? { ...c, active: turnOn } : c));
		try {
			const res = await fetch(`/api/contents/${item.id}`, {
				method: 'PUT',
				headers: { Authorization: `Bearer ${getCookie('jwt')}` },
				body: formData
			});
			if (res.ok) {
				flash(turnOn ? 'Konten diaktifkan' : 'Konten dinonaktifkan');
			} else {
				const body = await res.json().catch(() => null);
				flash(body?.message || 'Gagal mengubah status.');
			}
		} catch (e) {
			console.error('Toggle status error', e);
			flash('Gagal terhubung ke server.');
		}
		await fetchContents();
	}

	async function confirmDelete() {
		if (!deleteItem) return;
		isDeleting = true;
		try {
			const res = await fetch(`/api/contents/${deleteItem.id}`, {
				method: 'DELETE',
				headers: { Authorization: `Bearer ${getCookie('jwt')}` }
			});
			if (res.ok) {
				const id = deleteItem.id;
				contents = contents.filter((c) => c.id !== id);
				setContentStats(contents);
				deleteItem = null;
				flash('Konten dihapus');
			} else {
				const body = await res.json().catch(() => null);
				flash(body?.message || 'Gagal menghapus konten.');
			}
		} catch (e) {
			console.error('Delete error', e);
			flash('Gagal terhubung ke server.');
		} finally {
			isDeleting = false;
		}
	}

	onMount(() => {
		fetchContents();
		// Status bergantung pada jam; segarkan tiap menit.
		const timer = setInterval(fetchContents, 60_000);
		return () => {
			clearInterval(timer);
			clearTimeout(toastTimer);
		};
	});

	const imageCount = (item: Content) => item.images?.length || (item.url ? 1 : 0);
	const coverUrl = (item: Content) => item.images?.[0]?.url ?? item.url;
</script>

<svelte:head>
	<title>Konten slide · Panel Takmir</title>
</svelte:head>

<div class="flex flex-col gap-6">
	<header class="flex flex-wrap justify-between items-end gap-4">
		<div class="flex flex-col gap-1.5">
			<span class="text-[12px] font-bold uppercase tracking-[0.12em] text-[#6b655e]"
				>Konten slide</span
			>
			<h1 class="m-0 text-[30px] font-extrabold tracking-[-0.03em] text-[#3a3533]">
				Atur apa yang tampil di layar
			</h1>
			<p class="m-0 text-[14px] text-[#6b655e]">
				Gambar aktif tampil bergantian di slide utama sesuai jadwal tayangnya.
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
			Tambah konten
		</button>
	</header>

	<!-- Kartu ringkasan status (klik untuk filter) -->
	<div class="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3">
		{#each tiles as t (t.key)}
			<button
				type="button"
				aria-pressed={filter === t.key}
				onclick={() => (filter = filter === t.key ? 'all' : t.key)}
				class="flex flex-col items-start gap-2 px-[18px] py-4 rounded-[20px] border-[1.5px] bg-white text-left shadow-[0_10px_30px_-10px_rgba(0,0,0,0.04)] {filter ===
				t.key
					? 'border-[#4a4643]'
					: 'border-[#eeebe6]'}"
			>
				<span class="flex items-center gap-2 text-[13px] font-bold text-[#4a4643]">
					<span class="w-2.5 h-2.5 rounded-full" style="background: {t.dot}"></span>
					{t.label}
				</span>
				<span class="text-[28px] font-extrabold tracking-[-0.03em] text-[#3a3533]">{t.count}</span>
			</button>
		{/each}
	</div>

	<!-- Pencarian -->
	<div class="flex flex-wrap gap-3 items-center">
		<div
			class="flex-[1_1_260px] flex items-center gap-2.5 h-12 px-4 bg-white rounded-[14px] border border-[#e5e2dd] text-[#6b655e]"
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
			<label for="cari" class="sr-only">Cari judul konten</label>
			<input
				id="cari"
				type="text"
				placeholder="Cari judul konten"
				bind:value={query}
				class="flex-1 min-w-0 px-0.5 py-px border-none outline-none bg-transparent text-[14px] font-medium text-[#3a3533] placeholder:text-[#757575]"
			/>
		</div>
		{#if hasFilter}
			<button
				type="button"
				onclick={() => {
					filter = 'all';
					query = '';
				}}
				class="h-[46px] px-4 rounded-[14px] border border-[#e5e2dd] bg-white text-[13px] font-bold text-[#4a4643]"
				>Tampilkan semua</button
			>
		{/if}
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
			<span class="text-[13px] font-semibold text-[#6b655e]">Memuat konten...</span>
		</div>
	{:else if list.length === 0}
		<div
			class="px-6 py-12 rounded-3xl border-2 border-dashed border-[#ded9d1] bg-white flex flex-col items-center gap-2 text-center"
		>
			<span class="text-[16px] font-extrabold text-[#3a3533]">Tidak ada konten di sini</span>
			<span class="text-[14px] text-[#6b655e]"
				>Ubah pencarian atau filter, atau tambah konten baru.</span
			>
		</div>
	{:else}
		<div class="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
			{#each list as item (item.id)}
				{@const st = STATUS_META[statusOf(item)]}
				{@const tile = TILES[(item.id - 1 + TILES.length) % TILES.length]}
				{@const n = imageCount(item)}
				<article
					class="flex flex-col bg-white rounded-3xl border border-[#eeebe6] overflow-hidden shadow-[0_10px_30px_-10px_rgba(0,0,0,0.06)]"
					data-testid="content-card"
				>
					<div
						class="relative h-[150px] flex items-center justify-center"
						style="background: {tile[0]}"
					>
						<svg
							aria-hidden="true"
							width="40"
							height="40"
							viewBox="0 0 24 24"
							fill="none"
							stroke={tile[1]}
							stroke-width="1.4"
							stroke-linecap="round"
							stroke-linejoin="round"
							><rect x="3" y="4" width="18" height="16" rx="3"></rect><circle cx="9" cy="10" r="1.8"
							></circle><path d="M21 16l-5-5-9 9"></path></svg
						>
						{#if coverUrl(item)}
							<img
								src={coverUrl(item)}
								alt=""
								loading="lazy"
								class="absolute inset-0 w-full h-full object-cover"
								onerror={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')}
							/>
						{/if}
						<span
							class="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-[5px] rounded-full text-[12px] font-extrabold"
							style="background: {st.bg}; color: {st.fg}"
						>
							<span class="w-[7px] h-[7px] rounded-full" style="background: {st.fg}"></span>
							{st.label}
						</span>
						<span
							class="absolute top-3 right-3 px-2.5 py-[5px] rounded-full bg-[rgba(255,255,255,0.92)] text-[#3a3533] text-[12px] font-bold"
							>{n > 1
								? `${n} × ${item.duration_seconds} dtk`
								: `${item.duration_seconds} dtk`}</span
						>
						{#if n > 1}
							<span
								class="absolute bottom-3 left-3 flex items-center gap-1.5 px-2.5 py-[5px] rounded-full bg-[#3a3533] text-white text-[12px] font-extrabold"
								>{n} gambar, 1 grup</span
							>
						{/if}
					</div>
					<div class="flex flex-col gap-1.5 px-[18px] pt-4 pb-1.5">
						<div class="flex items-center gap-2 flex-wrap">
							<h3 class="m-0 text-[16px] font-extrabold tracking-[-0.01em] text-[#3a3533]">
								{item.title}
							</h3>
							{#if item.is_priority}
								<span
									class="px-2 py-0.5 rounded-md bg-[#9a3412] text-white text-[10px] font-extrabold tracking-[0.06em]"
									>PRIORITAS</span
								>
							{/if}
						</div>
						<span class="flex gap-1.5 items-start text-[13px] leading-[1.45] text-[#4a4643]">
							<svg
								aria-hidden="true"
								width="14"
								height="14"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								class="shrink-0 mt-[3px]"
								><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg
							>
							{cardSchedule(item)}
						</span>
					</div>
					<div class="flex items-center gap-1 pl-[18px] pr-2.5 pt-2.5 pb-3 mt-auto">
						<button
							type="button"
							onclick={() => toggleActive(item)}
							aria-label="{item.active ? 'Nonaktifkan' : 'Aktifkan'} {item.title}"
							aria-pressed={item.active}
							class="relative w-11 h-[26px] border-none rounded-full p-0 {item.active
								? 'bg-[#4a4643]'
								: 'bg-[#c4b9af]'}"
						>
							<span
								class="absolute top-[3px] w-5 h-5 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)] transition-all {item.active
									? 'left-[21px]'
									: 'left-[3px]'}"
							></span>
						</button>
						<span class="flex-1 pl-2 text-[12px] font-bold text-[#4a4643]"
							>{item.active ? 'Aktif' : 'Nonaktif'}</span
						>
						<button
							type="button"
							onclick={() => openEdit(item)}
							aria-label="Ubah {item.title}"
							class="w-11 h-11 border-none rounded-xl bg-transparent text-[#4a4643] flex items-center justify-center hover:bg-[#f7f6f3]"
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
						<button
							type="button"
							onclick={() => (deleteItem = item)}
							aria-label="Hapus {item.title}"
							class="w-11 h-11 border-none rounded-xl bg-transparent text-[#b33d3d] flex items-center justify-center hover:bg-[#fbebeb]"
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
		</div>
	{/if}
</div>

{#if drawerOpen}
	<ContentForm item={editingItem} onclose={() => (drawerOpen = false)} onsaved={handleSaved} />
{/if}

{#if deleteItem}
	<ConfirmDialog
		heading="Hapus konten ini?"
		body={`"${deleteItem.title}" dan gambarnya akan dihapus permanen dari layar dan penyimpanan.`}
		busy={isDeleting}
		onconfirm={confirmDelete}
		oncancel={() => (deleteItem = null)}
	/>
{/if}

<Toast message={toast} />
