<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { getCookie } from '$lib/utils';
	import {
		DAYS,
		DAYS_SHORT,
		addDays,
		blankDraft,
		draftFromItem,
		expandDraft,
		longDate,
		rutinSummary,
		validateDraft,
		wday,
		type SessionDraft,
		type StudySessionItem
	} from '$lib/studySessions';

	interface Props {
		item: StudySessionItem | null;
		places: string[];
		today: string;
		onclose: () => void;
		onsaved: (message: string) => void | Promise<void>;
	}

	let { item, places, today, onclose, onsaved }: Props = $props();

	const isEditing = item !== null;
	const initial: SessionDraft = item ? draftFromItem(item, today) : blankDraft(today);
	let draft = $state<SessionDraft>(initial);
	let liburInput = $state('');
	// Sesi yang diliburkan bila hari itu punya lebih dari satu sesi: jam sesi, atau 'all'.
	let liburSlot = $state('all');
	let error = $state('');
	let isSubmitting = $state(false);
	let posterFile = $state<File | null>(null);
	let posterUrl = $state<string | null>(initial.url);
	let removePoster = $state(false);
	let fileInput: HTMLInputElement;

	const snapshot = () => JSON.stringify({ draft, posterName: posterFile?.name, removePoster });
	const initialSnapshot = snapshot();
	const isDirty = $derived(snapshot() !== initialSnapshot);
	let confirmDiscard = $state(false);

	function requestClose() {
		if (isSubmitting) return;
		if (isDirty) confirmDiscard = true;
		else onclose();
	}

	function patch(p: Partial<SessionDraft>) {
		draft = { ...draft, ...p };
		error = '';
	}

	function patchSlot(i: number, p: Partial<SessionDraft['slots'][number]>) {
		patch({ slots: draft.slots.map((s, j) => (j === i ? { ...s, ...p } : s)) });
	}

	function addSlot() {
		const last = draft.slots[draft.slots.length - 1] ?? { day_of_week: 0, time: '13:00' };
		patch({
			slots: [...draft.slots, { day_of_week: (last.day_of_week + 3) % 7, time: last.time }]
		});
	}

	function removeSlot(i: number) {
		if (draft.slots.length > 1) patch({ slots: draft.slots.filter((_, j) => j !== i) });
	}

	// Sesi kajian ini yang jatuh di tanggal libur yang dipilih.
	const liburMatches = $derived(
		liburInput ? draft.slots.filter((s) => s.day_of_week === wday(liburInput)) : []
	);

	function addLibur() {
		const v = liburInput;
		if (!v) {
			error = 'Pilih tanggal libur dulu.';
			return;
		}
		if (liburMatches.length === 0) {
			error = `${longDate(v)} bukan hari kajian ini, jadi tidak perlu diliburkan.`;
			return;
		}
		const chosen =
			liburMatches.length > 1 && liburSlot !== 'all'
				? liburMatches.filter((s) => s.time === liburSlot)
				: liburMatches;
		const added = chosen
			.filter((s) => !draft.holidays.some((h) => h.date === v && h.time === s.time))
			.map((s) => ({ date: v, time: s.time }));
		liburInput = '';
		liburSlot = 'all';
		patch({
			holidays: [...draft.holidays, ...added].sort(
				(a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time)
			)
		});
	}

	function handleFile(e: Event) {
		const f = (e.target as HTMLInputElement).files?.[0];
		if (!f) return;
		if (!['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) {
			error = 'Poster harus PNG, JPG, atau WEBP.';
			return;
		}
		if (f.size > 10 * 1024 * 1024) {
			error = 'Ukuran poster maksimal 10 MB.';
			return;
		}
		if (posterUrl?.startsWith('blob:')) URL.revokeObjectURL(posterUrl);
		posterFile = f;
		posterUrl = URL.createObjectURL(f);
		removePoster = false;
		error = '';
	}

	function clearPoster() {
		if (posterUrl?.startsWith('blob:')) URL.revokeObjectURL(posterUrl);
		posterFile = null;
		posterUrl = null;
		removePoster = !!initial.url;
	}

	async function handleSave() {
		const problem = validateDraft(draft, today);
		if (problem) {
			error = problem;
			return;
		}
		isSubmitting = true;
		const weekly = draft.type === 'weekly';
		const dto: Record<string, unknown> = {
			title: draft.title.trim(),
			place: draft.place.trim(),
			type: draft.type,
			remove_image: removePoster
		};
		if (weekly) {
			dto.start_date = draft.start_date;
			dto.end_date = draft.end_date || null;
			dto.slots = draft.slots;
			dto.holidays = draft.holidays;
		} else {
			dto.date = draft.date;
			dto.time = draft.time;
		}
		const formData = new FormData();
		formData.append('studySessionRequestDto', JSON.stringify(dto));
		if (posterFile) formData.append('file', posterFile);

		try {
			const res = await fetch(
				isEditing ? `/api/study-sessions/${draft.id}` : '/api/study-sessions',
				{
					method: isEditing ? 'PUT' : 'POST',
					headers: { Authorization: `Bearer ${getCookie('jwt')}` },
					body: formData
				}
			);
			if (res.ok) {
				await onsaved(
					isEditing
						? 'Perubahan kajian disimpan'
						: 'Kajian ditambahkan, tampil di layar mulai sekarang'
				);
			} else {
				const body = await res.json().catch(() => null);
				error = body?.message || `Gagal menyimpan (${res.status}).`;
			}
		} catch (e) {
			console.error('Save study session error', e);
			error = 'Gagal terhubung ke server.';
		} finally {
			isSubmitting = false;
		}
	}

	const summary = $derived(draft.type === 'weekly' ? rutinSummary(draft, today) : '');
	const nextOcc = $derived(
		draft.type === 'weekly'
			? expandDraft(draft, today, addDays(today, 42)).find((o) => !o.holiday)
			: undefined
	);
	const preview = $derived.by(() => {
		const weekly = draft.type === 'weekly';
		const dayTime = weekly
			? nextOcc
				? `${DAYS[wday(nextOcc.date)]} | ${nextOcc.time} WIB`
				: 'Belum ada sesi'
			: draft.date
				? `${DAYS[wday(draft.date)]} | ${draft.time || '--:--'} WIB`
				: 'Hari | --:-- WIB';
		const note = weekly
			? nextOcc
				? `Sesi terdekat ${longDate(nextOcc.date)}. Setelah lewat, layar otomatis pindah ke sesi berikutnya.`
				: 'Tidak ada sesi dalam 6 minggu ke depan.'
			: draft.date
				? draft.date < today
					? 'Tanggal sudah lewat, tidak akan tampil.'
					: `Tampil di layar mulai sekarang sampai ${longDate(draft.date)}.`
				: 'Pilih tanggal untuk melihat kapan kajian tampil.';
		return { dayTime, note, title: draft.title || 'Judul kajian' };
	});

	const segStyle = (on: boolean) =>
		on
			? 'bg-white text-[#3a3533] font-extrabold shadow-[0_1px_3px_rgba(0,0,0,0.12)]'
			: 'bg-transparent text-[#4a4643] font-semibold';
	const fieldLabel = 'text-[13px] font-bold';
	const fieldInput =
		'box-border w-full h-12 px-3 rounded-xl border-[1.5px] border-[#e5e2dd] bg-white text-sm text-[#3a3533] placeholder:text-[#757575] outline-none focus:border-[#4a4643]';
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key !== 'Escape' || isSubmitting) return;
		if (confirmDiscard) confirmDiscard = false;
		else requestClose();
	}}
/>

<div
	class="fixed inset-0 z-50 flex justify-end bg-[rgba(58,53,51,0.45)]"
	transition:fade={{ duration: 150 }}
>
	<button
		type="button"
		aria-label="Tutup form"
		class="flex-1 border-none bg-transparent cursor-default"
		onclick={requestClose}
	></button>
	<section
		aria-label={isEditing ? 'Ubah kajian' : 'Kajian baru'}
		class="w-[520px] max-w-full h-screen bg-white flex flex-col shadow-[-20px_0_50px_-20px_rgba(0,0,0,0.3)] text-[#3a3533] font-['Plus_Jakarta_Sans',system-ui,sans-serif]"
		transition:fly={{ x: 520, duration: 220, opacity: 1 }}
	>
		<div class="flex justify-between items-center px-7 pt-6 pb-4 border-b border-[#eeebe6]">
			<div class="flex flex-col gap-0.5">
				<span class="text-[12px] font-bold uppercase tracking-[0.12em] text-[#6b655e]"
					>Jadwal kajian</span
				>
				<h2 class="m-0 text-[22px] font-extrabold tracking-[-0.02em]">
					{isEditing ? 'Ubah kajian' : 'Kajian baru'}
				</h2>
			</div>
			<button
				type="button"
				onclick={requestClose}
				aria-label="Tutup"
				class="w-11 h-11 rounded-full bg-[#f7f6f3] text-[#4a4643] flex items-center justify-center"
			>
				<svg
					aria-hidden="true"
					width="18"
					height="18"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"></path></svg
				>
			</button>
		</div>

		<div class="flex-1 overflow-y-auto px-7 py-5 flex flex-col gap-5">
			<div class="flex flex-col gap-2">
				<label for="k-judul" class={fieldLabel}>Judul kajian</label>
				<input
					id="k-judul"
					type="text"
					value={draft.title}
					oninput={(e) => patch({ title: e.currentTarget.value })}
					placeholder="Misalnya: Kitab Bulughul Maram"
					class="{fieldInput} text-[15px] font-semibold"
				/>
			</div>

			<div class="flex flex-col gap-2">
				<label for="k-tempat" class={fieldLabel}>Tempat</label>
				<input
					id="k-tempat"
					type="text"
					value={draft.place}
					oninput={(e) => patch({ place: e.currentTarget.value })}
					placeholder="Misalnya: Ruang Utama Masjid"
					class="{fieldInput} text-[15px]"
				/>
				{#if places.length}
					<div class="flex flex-wrap gap-1.5">
						{#each places as pl (pl)}
							<button
								type="button"
								aria-pressed={draft.place === pl}
								onclick={() => patch({ place: pl })}
								class="h-[34px] px-3 rounded-full border-[1.5px] text-[12px] font-bold {draft.place ===
								pl
									? 'bg-[#4a4643] text-white border-[#4a4643]'
									: 'bg-white text-[#4a4643] border-[#e5e2dd]'}">{pl}</button
							>
						{/each}
					</div>
				{/if}
			</div>

			<div class="flex flex-col gap-2">
				<span class={fieldLabel}>Jenis kajian</span>
				<div class="grid grid-cols-2 gap-1 p-1 rounded-[14px] bg-[#f7f6f3]">
					<button
						type="button"
						aria-pressed={draft.type === 'once'}
						onclick={() => patch({ type: 'once' })}
						class="h-11 rounded-[10px] text-sm {segStyle(draft.type === 'once')}">Sekali</button
					>
					<button
						type="button"
						aria-pressed={draft.type === 'weekly'}
						onclick={() => patch({ type: 'weekly' })}
						class="h-11 rounded-[10px] text-sm {segStyle(draft.type === 'weekly')}"
						>Rutin mingguan</button
					>
				</div>
			</div>

			{#if draft.type === 'once'}
				<div class="grid grid-cols-2 gap-3">
					<div class="flex flex-col gap-1.5">
						<label for="k-tanggal" class={fieldLabel}>Tanggal</label>
						<input
							id="k-tanggal"
							type="date"
							value={draft.date}
							onchange={(e) => patch({ date: e.currentTarget.value })}
							class={fieldInput}
						/>
					</div>
					<div class="flex flex-col gap-1.5">
						<label for="k-waktu" class={fieldLabel}>Waktu (WIB)</label>
						<input
							id="k-waktu"
							type="time"
							value={draft.time}
							onchange={(e) => patch({ time: e.currentTarget.value })}
							class={fieldInput}
						/>
					</div>
				</div>
			{:else}
				<div class="flex flex-col gap-4 p-4 rounded-[18px] border border-[#e5e2dd]">
					<div class="flex flex-col gap-2.5">
						<span class={fieldLabel}>Sesi tiap minggu</span>
						{#each draft.slots as slot, i (i)}
							<div class="flex flex-wrap items-center gap-2 p-2.5 rounded-[14px] bg-[#f7f6f3]">
								<div role="group" aria-label="Hari sesi {i + 1}" class="flex gap-1">
									{#each DAYS_SHORT as label, di (di)}
										<button
											type="button"
											aria-pressed={slot.day_of_week === di}
											aria-label={DAYS[di]}
											onclick={() => patchSlot(i, { day_of_week: di })}
											class="w-10 h-10 rounded-[10px] border-[1.5px] text-[12px] font-extrabold {slot.day_of_week ===
											di
												? 'bg-[#4a4643] text-white border-[#4a4643]'
												: 'bg-white text-[#3a3533] border-[#e5e2dd]'}">{label}</button
										>
									{/each}
								</div>
								<input
									type="time"
									value={slot.time}
									onchange={(e) => patchSlot(i, { time: e.currentTarget.value })}
									aria-label="Jam sesi {i + 1}"
									class="w-[120px] h-10 px-2.5 rounded-[10px] border-[1.5px] border-[#e5e2dd] bg-white text-sm"
								/>
								<button
									type="button"
									onclick={() => removeSlot(i)}
									disabled={draft.slots.length === 1}
									aria-label="Hapus sesi {i + 1}"
									class="w-10 h-10 rounded-[10px] text-base font-extrabold text-[#9b2c2c] disabled:opacity-35"
									>×</button
								>
							</div>
						{/each}
						<button
							type="button"
							onclick={addSlot}
							class="self-start h-10 px-3.5 rounded-xl border-[1.5px] border-dashed border-[#c4b9af] bg-white text-[13px] font-extrabold"
							>+ Tambah sesi</button
						>
					</div>

					<div class="grid grid-cols-2 gap-3">
						<div class="flex flex-col gap-1.5">
							<label for="k-mulai" class={fieldLabel}>Mulai</label>
							<input
								id="k-mulai"
								type="date"
								value={draft.start_date}
								onchange={(e) => patch({ start_date: e.currentTarget.value })}
								class={fieldInput}
							/>
						</div>
						<div class="flex flex-col gap-1.5">
							<label for="k-sampai" class={fieldLabel}>Sampai (opsional)</label>
							<input
								id="k-sampai"
								type="date"
								value={draft.end_date}
								onchange={(e) => patch({ end_date: e.currentTarget.value })}
								class={fieldInput}
							/>
						</div>
					</div>

					<div class="flex flex-col gap-2">
						<span class={fieldLabel}>Tanggal libur</span>
						<div class="flex gap-2">
							<input
								type="date"
								value={liburInput}
								onchange={(e) => (liburInput = e.currentTarget.value)}
								aria-label="Pilih tanggal libur"
								class="{fieldInput} flex-1"
							/>
							{#if liburMatches.length > 1}
								<select
									bind:value={liburSlot}
									aria-label="Sesi yang diliburkan"
									class="{fieldInput} flex-none w-[130px]"
								>
									<option value="all">Semua sesi</option>
									{#each liburMatches as m (m.time)}
										<option value={m.time}>Sesi {m.time}</option>
									{/each}
								</select>
							{/if}
							<button
								type="button"
								onclick={addLibur}
								class="h-12 px-4 rounded-xl bg-[#ded9d1] text-[13px] font-extrabold whitespace-nowrap"
								>Tambah libur</button
							>
						</div>
						{#if draft.holidays.length}
							<div class="flex flex-wrap gap-1.5">
								{#each draft.holidays as h (`${h.date}|${h.time}`)}
									<span
										class="flex items-center gap-1.5 h-[34px] pl-3 pr-1.5 rounded-full bg-[#fff7ed] border border-[#fed7aa] text-[#9a3412] text-[12px] font-extrabold"
										>{longDate(h.date)} · {h.time}<button
											type="button"
											onclick={() =>
												patch({
													holidays: draft.holidays.filter(
														(x) => !(x.date === h.date && x.time === h.time)
													)
												})}
											aria-label="Batalkan libur {longDate(h.date)} {h.time}"
											class="w-6 h-6 rounded-full text-sm font-extrabold">×</button
										></span
									>
								{/each}
							</div>
						{/if}
						<span class="text-[12px] leading-[1.45] text-[#4a4643]">
							{draft.holidays.length
								? 'Sesi yang diliburkan tidak tampil di layar. Sesi lain dan kajian lain di tanggal yang sama tetap berjalan.'
								: 'Misalnya saat pemateri berhalangan atau libur hari besar. Bisa juga diliburkan langsung dari daftar kajian.'}
						</span>
					</div>

					<div class="px-3.5 py-3 rounded-xl bg-[#f7f6f3] text-[13px] leading-normal font-semibold">
						{summary}
					</div>
				</div>
			{/if}

			<div class="flex flex-col gap-2">
				<span class={fieldLabel}>Poster (opsional)</span>
				{#if posterUrl}
					<div class="flex items-center gap-3.5 p-3 rounded-2xl bg-[#f7f6f3]">
						<img
							src={posterUrl}
							alt="Poster kajian"
							class="w-14 h-[68px] rounded-xl object-cover"
						/>
						<span class="flex-1 text-[13px] font-semibold truncate"
							>{posterFile?.name ?? 'Poster tersimpan'}</span
						>
						<button
							type="button"
							onclick={clearPoster}
							class="h-10 px-3.5 rounded-xl border-[1.5px] border-[#e5e2dd] bg-white text-[13px] font-bold text-[#9b2c2c]"
							>Hapus poster</button
						>
					</div>
				{:else}
					<button
						type="button"
						onclick={() => fileInput.click()}
						class="h-24 rounded-2xl border-2 border-dashed border-[#c4b9af] bg-[#f7f6f3] flex flex-col items-center justify-center gap-1"
					>
						<span class="text-sm font-bold">Unggah poster</span>
						<span class="text-[12px] text-[#6b655e]">Tanpa poster, layar memakai gambar bawaan</span
						>
					</button>
				{/if}
				<input
					bind:this={fileInput}
					type="file"
					hidden
					accept="image/png,image/jpeg,image/webp"
					onchange={handleFile}
				/>
			</div>

			<div class="flex flex-col gap-2.5 p-4 rounded-[18px] bg-[#f7f6f3]">
				<span class="text-[12px] font-bold uppercase tracking-[0.12em] text-[#6b655e]"
					>Pratinjau di layar utama</span
				>
				<div
					class="flex items-stretch w-[280px] max-w-full bg-white rounded-[28px] overflow-hidden shadow-[0_10px_30px_-10px_rgba(0,0,0,0.08)]"
				>
					<div
						class="flex-1 min-w-0 py-[18px] pr-3.5 pl-[18px] flex flex-col justify-center gap-1.5"
					>
						<span class="text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#b33d3d]"
							>{preview.dayTime}</span
						>
						<span class="text-sm font-extrabold text-[#4a4643] leading-snug">{preview.title}</span>
					</div>
					{#if posterUrl}
						<img src={posterUrl} alt="" class="w-[88px] shrink-0 object-cover" />
					{:else}
						<div
							class="w-[88px] shrink-0 bg-[#e2dbd1] flex items-center justify-center text-[11px] font-extrabold"
						>
							Bawaan
						</div>
					{/if}
				</div>
				<span class="text-[12px] text-[#4a4643]">{preview.note}</span>
			</div>

			{#if error}
				<span role="alert" class="text-[13px] font-bold text-[#b33d3d]">{error}</span>
			{/if}
		</div>

		{#if confirmDiscard}
			<div
				role="alertdialog"
				aria-label="Perubahan belum disimpan"
				class="flex flex-col gap-3 px-7 pt-4 pb-6 border-t border-[#fed7aa] bg-[#fff7ed]"
			>
				<div class="flex flex-col gap-0.5">
					<span class="text-[14px] font-extrabold text-[#9a3412]">Perubahan belum disimpan</span>
					<span class="text-[13px] text-[#4a4643]"
						>Kalau ditutup sekarang, perubahan di form ini hilang.</span
					>
				</div>
				<div class="flex gap-3">
					<button
						type="button"
						onclick={() => (confirmDiscard = false)}
						class="flex-1 h-12 border-[1.5px] border-[#e5e2dd] rounded-[14px] bg-white text-sm font-bold"
						>Lanjut mengisi</button
					>
					<button
						type="button"
						onclick={onclose}
						class="flex-1 h-12 rounded-[14px] bg-[#b33d3d] text-sm font-bold text-white"
						>Buang perubahan</button
					>
				</div>
			</div>
		{:else}
			<div class="flex gap-3 px-7 pt-4 pb-6 border-t border-[#eeebe6]">
				<button
					type="button"
					onclick={requestClose}
					class="flex-1 h-12 border-[1.5px] border-[#e5e2dd] rounded-[14px] bg-white text-sm font-bold"
					>Batal</button
				>
				<button
					type="button"
					onclick={handleSave}
					disabled={isSubmitting}
					class="flex-[2] h-12 rounded-[14px] bg-[#4a4643] text-sm font-bold text-white disabled:opacity-60"
				>
					{isSubmitting ? 'Menyimpan...' : 'Simpan kajian'}
				</button>
			</div>
		{/if}
	</section>
</div>
