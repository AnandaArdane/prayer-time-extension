<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { getCookie } from '$lib/utils';
	import {
		DAYS_SHORT,
		DAYS,
		PRAYERS,
		DURATION_MIN,
		DURATION_MAX,
		OFFSET_MAX,
		emptySchedule,
		scheduleSummary,
		validateForm,
		type Content,
		type ContentSchedule,
		type PrayerKey,
		type ScheduleMode
	} from '$lib/contentSchedule';

	interface Props {
		item: Content | null;
		onclose: () => void;
		onsaved: () => void | Promise<void>;
	}

	let { item, onclose, onsaved }: Props = $props();

	type FormImage =
		| { kind: 'existing'; key: string; id: number; url: string }
		| { kind: 'new'; key: string; file: File; url: string };

	const isEditing = item !== null;
	const initial: ContentSchedule = item
		? {
				start_date: item.start_date,
				end_date: item.end_date,
				days_of_week: [...item.days_of_week],
				schedule_mode: item.schedule_mode,
				start_time: item.start_time,
				end_time: item.end_time,
				prayers: [...item.prayers],
				minutes_before: item.schedule_mode === 'prayer_relative' ? item.minutes_before : 30,
				minutes_after: item.schedule_mode === 'prayer_relative' ? item.minutes_after : 15,
				duration_seconds: item.duration_seconds
			}
		: emptySchedule();

	let title = $state(item?.title ?? '');
	let active = $state(item?.active ?? true);
	let form = $state<ContentSchedule>(initial);
	// Hari dipilih secara eksplisit di form; 7 hari dikirim sebagai [] (= setiap hari).
	let days = $state<number[]>(
		initial.days_of_week.length ? [...initial.days_of_week] : [0, 1, 2, 3, 4, 5, 6]
	);
	// "Selalu" vs "Terjadwal" (rentang tanggal / hari / jam)
	let scheduled = $state(
		!!item &&
			(item.schedule_mode !== 'always' ||
				!!item.start_date ||
				!!item.end_date ||
				(item.days_of_week.length > 0 && item.days_of_week.length < 7))
	);
	let images = $state<FormImage[]>(
		(item?.images ?? []).map((img) => ({
			kind: 'existing' as const,
			key: `e${img.id}`,
			id: img.id,
			url: img.url
		}))
	);
	let errors = $state<Record<string, string>>({});
	let isSubmitting = $state(false);
	let fileInput: HTMLInputElement;
	let newKey = 0;

	/** Nilai jadwal yang benar-benar dikirim (mode "Selalu" mengosongkan semua aturan). */
	const effective = $derived<ContentSchedule>(
		scheduled
			? { ...form, days_of_week: days.length === 7 ? [] : [...days].sort() }
			: { ...emptySchedule(), duration_seconds: form.duration_seconds }
	);
	const summary = $derived(scheduleSummary(effective));

	function handleFiles(e: Event) {
		const target = e.target as HTMLInputElement;
		for (const file of Array.from(target.files ?? [])) {
			images.push({ kind: 'new', key: `n${newKey++}`, file, url: URL.createObjectURL(file) });
		}
		target.value = '';
		delete errors.images;
	}

	function moveImage(index: number, delta: number) {
		const to = index + delta;
		if (to < 0 || to >= images.length) return;
		const copy = [...images];
		[copy[index], copy[to]] = [copy[to], copy[index]];
		images = copy;
	}

	function removeImage(index: number) {
		const [removed] = images.splice(index, 1);
		if (removed?.kind === 'new') URL.revokeObjectURL(removed.url);
	}

	function toggleDay(day: number) {
		days = days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort();
		if (days.length) delete errors.days_of_week;
	}

	const dayChecked = (day: number) => days.includes(day);

	function togglePrayer(key: PrayerKey) {
		form.prayers = form.prayers.includes(key)
			? form.prayers.filter((p) => p !== key)
			: PRAYERS.map((p) => p.key).filter((k) => k === key || form.prayers.includes(k));
		if (form.prayers.length) delete errors.prayers;
	}

	function setMode(mode: ScheduleMode) {
		form.schedule_mode = mode;
		if (mode === 'fixed_time' && !form.start_time && !form.end_time) {
			form.start_time = '10:00';
			form.end_time = '13:00';
		}
	}

	function stepDuration(delta: number) {
		const v = Number(form.duration_seconds) || DURATION_MIN;
		form.duration_seconds = Math.min(DURATION_MAX, Math.max(DURATION_MIN, v + delta));
	}

	async function handleSave() {
		const payload = { ...effective, title, active };
		const clientErrors = validateForm(payload, images.length);
		if (scheduled && days.length === 0) clientErrors.days_of_week = 'Pilih minimal satu hari.';
		errors = clientErrors;
		if (Object.keys(clientErrors).length) return;

		isSubmitting = true;
		const formData = new FormData();
		const newFiles = images.filter((img) => img.kind === 'new') as Extract<
			FormImage,
			{ kind: 'new' }
		>[];
		const order = images.map((img) =>
			img.kind === 'existing' ? { id: img.id } : { upload: newFiles.indexOf(img) }
		);
		formData.append(
			'contentRequestDto',
			JSON.stringify({
				title: title.trim(),
				active,
				...effective,
				start_time: effective.schedule_mode === 'fixed_time' ? effective.start_time : null,
				end_time: effective.schedule_mode === 'fixed_time' ? effective.end_time : null,
				images: order
			})
		);
		for (const img of newFiles) formData.append('files', img.file);

		try {
			const res = await fetch(isEditing ? `/api/contents/${item!.id}` : '/api/contents', {
				method: isEditing ? 'PUT' : 'POST',
				headers: { Authorization: `Bearer ${getCookie('jwt')}` },
				body: formData
			});
			if (res.ok) {
				await onsaved();
				return;
			}
			const body = await res.json().catch(() => null);
			if (body?.errors) errors = body.errors;
			else errors = { _form: body?.message || `Gagal menyimpan (${res.status}).` };
		} catch (e) {
			console.error('Submit error', e);
			errors = { _form: 'Gagal terhubung ke server.' };
		} finally {
			isSubmitting = false;
		}
	}

	const labelClass = 'block text-xs font-bold text-gray-600 uppercase tracking-wide mb-2';
	const inputClass =
		'w-full bg-[#F8F9FA] px-3 py-2.5 rounded-xl outline-none border-2 border-transparent focus:border-[#D1C7BD] transition-all font-semibold text-sm';
	const segClass = (on: boolean) =>
		`flex-1 px-3 py-2 rounded-lg text-xs font-bold transition-all ${on ? 'bg-white text-[#4A433D] shadow-sm' : 'text-gray-500 hover:text-gray-700'}`;
	const chipClass = (on: boolean) =>
		`px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${on ? 'bg-[#4A433D] border-[#4A433D] text-white' : 'bg-white border-gray-200 text-gray-600 hover:border-[#D1C7BD]'}`;
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && !isSubmitting && onclose()} />

<div
	class="fixed inset-0 z-50 flex justify-end"
	role="dialog"
	aria-modal="true"
	aria-label={isEditing ? 'Edit konten' : 'Buat konten'}
>
	<button
		type="button"
		aria-label="Tutup panel"
		class="absolute inset-0 bg-[#2D2D2D]/50 backdrop-blur-[2px] cursor-default"
		onclick={onclose}
		transition:fade={{ duration: 150 }}
	></button>
	<div
		class="relative bg-white w-full sm:max-w-lg h-full shadow-2xl flex flex-col sm:rounded-l-[2rem]"
		transition:fly={{ x: 480, duration: 220, opacity: 1 }}
	>
		<div class="flex justify-between items-center px-8 pt-7 pb-4">
			<h2 class="text-xl font-black text-[#2D2D2D] uppercase italic tracking-tighter">
				{isEditing ? 'Edit Konten' : 'Buat Konten'}
			</h2>
			<button
				onclick={onclose}
				aria-label="Tutup"
				class="bg-gray-50 w-8 h-8 rounded-full text-gray-500 hover:text-black text-lg leading-none"
				>×</button
			>
		</div>

		<div class="px-8 pb-4 space-y-6 overflow-y-auto flex-1">
			<!-- Gambar (grup) -->
			<div>
				<span class={labelClass}>Gambar konten</span>
				<div class="grid grid-cols-3 gap-2">
					{#each images as img, i (img.key)}
						<div
							class="relative aspect-[4/3] rounded-xl overflow-hidden bg-[#F8F9FA] border border-gray-100 group"
						>
							<img src={img.url} alt="Gambar {i + 1}" class="w-full h-full object-cover" />
							<span
								class="absolute top-1 left-1 bg-black/60 text-white text-[11px] font-bold rounded-md px-1.5"
								>{i + 1}</span
							>
							<div class="absolute bottom-1 inset-x-1 flex justify-between gap-1">
								<div class="flex gap-1">
									<button
										type="button"
										onclick={() => moveImage(i, -1)}
										disabled={i === 0}
										aria-label="Geser ke kiri"
										class="bg-white/90 rounded-md w-6 h-6 text-xs font-bold disabled:opacity-30"
										>‹</button
									>
									<button
										type="button"
										onclick={() => moveImage(i, 1)}
										disabled={i === images.length - 1}
										aria-label="Geser ke kanan"
										class="bg-white/90 rounded-md w-6 h-6 text-xs font-bold disabled:opacity-30"
										>›</button
									>
								</div>
								<button
									type="button"
									onclick={() => removeImage(i)}
									aria-label="Hapus gambar"
									class="bg-white/90 text-red-600 rounded-md w-6 h-6 text-xs font-bold">×</button
								>
							</div>
						</div>
					{/each}
					<button
						type="button"
						onclick={() => fileInput.click()}
						class="aspect-[4/3] rounded-xl border-2 border-dashed border-gray-200 text-gray-500 hover:bg-[#F1F3F4] text-xs font-bold flex flex-col items-center justify-center gap-1"
					>
						<span class="text-xl leading-none">+</span>
						Tambah gambar
					</button>
				</div>
				<input
					bind:this={fileInput}
					type="file"
					hidden
					multiple
					accept="image/png,image/jpeg,image/webp"
					onchange={handleFiles}
				/>
				<p class="text-xs text-gray-500 mt-2">
					Beberapa gambar tampil berurutan dengan jadwal dan durasi yang sama.
				</p>
				{#if errors.images}<p class="text-xs text-red-700 mt-1">{errors.images}</p>{/if}
			</div>

			<!-- Judul -->
			<div>
				<label for="titleInput" class={labelClass}>Judul konten</label>
				<input
					id="titleInput"
					type="text"
					class={inputClass}
					placeholder="Judul konten"
					bind:value={title}
				/>
				{#if errors.title}<p class="text-xs text-red-700 mt-1">{errors.title}</p>{/if}
			</div>

			<!-- Durasi -->
			<div>
				<label for="durationInput" class={labelClass}>Durasi tampil per gambar</label>
				<div class="flex items-center gap-2">
					<button
						type="button"
						onclick={() => stepDuration(-1)}
						aria-label="Kurangi durasi"
						class="w-10 h-10 rounded-xl bg-[#F8F9FA] font-black text-lg">−</button
					>
					<input
						id="durationInput"
						type="number"
						min={DURATION_MIN}
						max={DURATION_MAX}
						class="w-20 bg-[#F8F9FA] px-3 py-2.5 rounded-xl outline-none border-2 border-transparent focus:border-[#D1C7BD] font-semibold text-sm text-center"
						bind:value={form.duration_seconds}
					/>
					<button
						type="button"
						onclick={() => stepDuration(1)}
						aria-label="Tambah durasi"
						class="w-10 h-10 rounded-xl bg-[#F8F9FA] font-black text-lg">+</button
					>
					<span class="text-sm text-gray-600 font-semibold"
						>detik ({DURATION_MIN}–{DURATION_MAX})</span
					>
				</div>
				{#if errors.duration_seconds}<p class="text-xs text-red-700 mt-1">
						{errors.duration_seconds}
					</p>{/if}
			</div>

			<!-- Waktu tayang -->
			<div>
				<span class={labelClass}>Waktu tayang</span>
				<div class="flex bg-[#F1EEEA] p-1 rounded-xl gap-1">
					<button type="button" class={segClass(!scheduled)} onclick={() => (scheduled = false)}
						>Selalu</button
					>
					<button type="button" class={segClass(scheduled)} onclick={() => (scheduled = true)}
						>Terjadwal</button
					>
				</div>

				{#if scheduled}
					<div
						class="mt-4 space-y-4 border-l-2 border-[#E8E1DA] pl-4"
						transition:fade={{ duration: 120 }}
					>
						<!-- Tanggal -->
						<div class="grid grid-cols-2 gap-3">
							<div>
								<label for="startDate" class="text-xs font-semibold text-gray-600"
									>Mulai (opsional)</label
								>
								<input id="startDate" type="date" class={inputClass} bind:value={form.start_date} />
								{#if errors.start_date}<p class="text-xs text-red-700 mt-1">
										{errors.start_date}
									</p>{/if}
							</div>
							<div>
								<label for="endDate" class="text-xs font-semibold text-gray-600"
									>Selesai (opsional)</label
								>
								<input id="endDate" type="date" class={inputClass} bind:value={form.end_date} />
								{#if errors.end_date}<p class="text-xs text-red-700 mt-1">{errors.end_date}</p>{/if}
							</div>
						</div>

						<!-- Hari -->
						<div>
							<span class="text-xs font-semibold text-gray-600">Hari tayang</span>
							<div class="flex flex-wrap gap-1.5 mt-1">
								{#each DAYS_SHORT as label, day}
									<button
										type="button"
										class={chipClass(dayChecked(day))}
										title={DAYS[day]}
										aria-pressed={dayChecked(day)}
										onclick={() => toggleDay(day)}>{label}</button
									>
								{/each}
							</div>
							{#if errors.days_of_week}<p class="text-xs text-red-700 mt-1">
									{errors.days_of_week}
								</p>{/if}
						</div>

						<!-- Jam -->
						<div>
							<span class="text-xs font-semibold text-gray-600">Jam tayang</span>
							<div class="flex bg-[#F1EEEA] p-1 rounded-xl gap-1 mt-1">
								<button
									type="button"
									class={segClass(form.schedule_mode === 'always')}
									onclick={() => setMode('always')}>Sepanjang hari</button
								>
								<button
									type="button"
									class={segClass(form.schedule_mode === 'fixed_time')}
									onclick={() => setMode('fixed_time')}>Jam tetap</button
								>
								<button
									type="button"
									class={segClass(form.schedule_mode === 'prayer_relative')}
									onclick={() => setMode('prayer_relative')}>Relatif sholat</button
								>
							</div>

							{#if form.schedule_mode === 'fixed_time'}
								<div class="grid grid-cols-2 gap-3 mt-3">
									<div>
										<label for="startTime" class="text-xs font-semibold text-gray-600"
											>Dari (WIB)</label
										>
										<input
											id="startTime"
											type="time"
											class={inputClass}
											bind:value={form.start_time}
										/>
										{#if errors.start_time}<p class="text-xs text-red-700 mt-1">
												{errors.start_time}
											</p>{/if}
									</div>
									<div>
										<label for="endTime" class="text-xs font-semibold text-gray-600"
											>Sampai (WIB)</label
										>
										<input id="endTime" type="time" class={inputClass} bind:value={form.end_time} />
										{#if errors.end_time}<p class="text-xs text-red-700 mt-1">
												{errors.end_time}
											</p>{/if}
									</div>
								</div>
							{:else if form.schedule_mode === 'prayer_relative'}
								<div class="mt-3 space-y-3">
									<div class="flex flex-wrap gap-1.5">
										{#each PRAYERS as p}
											<button
												type="button"
												class={chipClass(form.prayers.includes(p.key))}
												aria-pressed={form.prayers.includes(p.key)}
												onclick={() => togglePrayer(p.key)}>{p.label}</button
											>
										{/each}
									</div>
									{#if errors.prayers}<p class="text-xs text-red-700">{errors.prayers}</p>{/if}
									<div class="grid grid-cols-2 gap-3">
										<div>
											<label for="minBefore" class="text-xs font-semibold text-gray-600"
												>Menit sebelum</label
											>
											<input
												id="minBefore"
												type="number"
												min="0"
												max={OFFSET_MAX}
												class={inputClass}
												bind:value={form.minutes_before}
											/>
											{#if errors.minutes_before}<p class="text-xs text-red-700 mt-1">
													{errors.minutes_before}
												</p>{/if}
										</div>
										<div>
											<label for="minAfter" class="text-xs font-semibold text-gray-600"
												>Menit sesudah</label
											>
											<input
												id="minAfter"
												type="number"
												min="0"
												max={OFFSET_MAX}
												class={inputClass}
												bind:value={form.minutes_after}
											/>
											{#if errors.minutes_after}<p class="text-xs text-red-700 mt-1">
													{errors.minutes_after}
												</p>{/if}
										</div>
									</div>
									<p class="text-xs text-gray-500">
										Menit sebelum dan sesudah berlaku sama untuk semua sholat yang dipilih.
									</p>
								</div>
							{/if}
						</div>
					</div>
				{/if}

				<div class="mt-4 bg-[#F8F5F1] rounded-xl px-4 py-3 text-sm text-[#4A433D]">
					<span class="font-bold">Ringkasan:</span>
					<span data-testid="schedule-summary">{summary}</span>
				</div>
			</div>

			<!-- Status aktif -->
			<div class="flex items-center justify-between bg-[#F8F9FA] p-4 rounded-2xl">
				<div>
					<p class="text-sm font-black text-[#2D2D2D]">Status aktif</p>
					<p class="text-xs text-gray-600">Saklar utama. Jadwal hanya berlaku saat aktif.</p>
				</div>
				<button
					type="button"
					role="switch"
					aria-checked={active}
					aria-label="Status aktif"
					onclick={() => (active = !active)}
					class={`w-12 h-6 rounded-full transition-all relative ${active ? 'bg-[#8E8378]' : 'bg-gray-300'}`}
				>
					<div
						class={`absolute top-1 w-4 h-4 bg-white rounded-full shadow-sm transition-all ${active ? 'left-7' : 'left-1'}`}
					></div>
				</button>
			</div>
		</div>

		<div class="px-8 py-4 border-t border-gray-100 bg-white">
			{#if errors._form}<p class="text-xs text-red-700 mb-2">{errors._form}</p>{/if}
			{#if Object.keys(errors).length && !errors._form}
				<p class="text-xs text-red-700 mb-2">Periksa kembali isian yang ditandai.</p>
			{/if}
			<div class="flex gap-3">
				<button
					type="button"
					onclick={onclose}
					class="flex-1 p-3.5 rounded-xl font-black text-gray-500 hover:bg-gray-100 uppercase text-xs tracking-widest"
					>Batal</button
				>
				<button
					type="button"
					onclick={handleSave}
					disabled={isSubmitting}
					class="flex-1 p-3.5 rounded-xl font-black bg-[#D1C7BD] text-[#4A433D] hover:bg-[#C4B9AF] uppercase text-xs tracking-widest disabled:opacity-50"
				>
					{isSubmitting ? 'Proses...' : 'Simpan'}
				</button>
			</div>
		</div>
	</div>
</div>
