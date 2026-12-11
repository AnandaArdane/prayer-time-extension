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
		formatDate,
		priorityWarning,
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
	let isPriority = $state(item?.is_priority ?? false);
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
				is_priority: isPriority,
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

	function stepOffset(field: 'minutes_before' | 'minutes_after', delta: number) {
		const v = Number(form[field]) || 0;
		form[field] = Math.min(OFFSET_MAX, Math.max(0, v + delta));
	}

	// Kalimat ringkasan di drawer (format prototipe admin).
	const drawerSummary = $derived.by(() => {
		let text: string;
		if (!scheduled) {
			text = 'Selalu tayang selama aktif.';
		} else {
			const parts: string[] = [];
			parts.push(
				days.length === 7
					? 'Setiap hari'
					: days.length === 0
						? 'Belum ada hari dipilih'
						: `Tiap ${[...days]
								.sort()
								.map((d) => DAYS[d])
								.join(', ')}`
			);
			if (form.schedule_mode === 'fixed_time')
				parts.push(`${form.start_time || '--:--'} sampai ${form.end_time || '--:--'} WIB`);
			if (form.schedule_mode === 'prayer_relative') {
				const names = PRAYERS.filter((p) => form.prayers.includes(p.key)).map((p) => p.label);
				parts.push(
					names.length
						? `${form.minutes_before} mnt sebelum sampai ${form.minutes_after} mnt sesudah ${names.length === 5 ? 'setiap sholat' : names.join(', ')}`
						: 'belum ada sholat acuan'
				);
			}
			const fmt = (v: string) => formatDate(v);
			if (form.start_date && form.end_date)
				parts.push(`${fmt(form.start_date)} sampai ${fmt(form.end_date)}`);
			else if (form.start_date) parts.push(`mulai ${fmt(form.start_date)}`);
			else if (form.end_date) parts.push(`sampai ${fmt(form.end_date)}`);
			text = parts.join(' · ') + '.';
		}
		const n = images.length;
		const d = form.duration_seconds;
		return (
			text +
			(n > 1
				? ` ${n} gambar tampil berurutan, ${d} detik per gambar (${n * d} detik satu giliran).`
				: ` Tampil ${d} detik per giliran.`) +
			(isPriority ? ' Prioritas: konten biasa ditahan selama jendela ini.' : '')
		);
	});

	const prioWarning = $derived(priorityWarning(isPriority, scheduled, form));

	// Peringatan perubahan belum disimpan saat drawer ditutup.
	const snapshot = () =>
		JSON.stringify({
			title,
			active,
			isPriority,
			scheduled,
			days,
			form,
			images: images.map((i) => i.key)
		});
	const initialSnapshot = snapshot();
	const isDirty = $derived(snapshot() !== initialSnapshot);
	let confirmDiscard = $state(false);

	function requestClose() {
		if (isSubmitting) return;
		if (isDirty) confirmDiscard = true;
		else onclose();
	}

	// Gaya mengikuti prototipe admin (Prayer Time Design System).
	const segStyle = (on: boolean) =>
		on
			? 'bg-white text-[#3a3533] font-extrabold shadow-[0_1px_3px_rgba(0,0,0,0.12)]'
			: 'bg-transparent text-[#4a4643] font-semibold';
	const chipStyle = (on: boolean) =>
		on ? 'bg-[#4a4643] text-white border-[#4a4643]' : 'bg-white text-[#4a4643] border-[#e5e2dd]';
	const fieldLabel = 'text-[12px] font-bold text-[#4a4643]';
	const fieldInput =
		'box-border w-full h-11 px-3 rounded-xl border-[1.5px] border-[#e5e2dd] bg-white text-sm text-[#3a3533] placeholder:text-[#757575] outline-none focus:border-[#4a4643]';
	const errText = 'text-[12px] font-bold text-[#b33d3d]';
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
		aria-label={isEditing ? 'Ubah konten' : 'Konten baru'}
		class="w-[520px] max-w-full h-screen bg-white flex flex-col shadow-[-20px_0_50px_-20px_rgba(0,0,0,0.3)] text-[#3a3533] font-['Plus_Jakarta_Sans',system-ui,sans-serif]"
		transition:fly={{ x: 520, duration: 220, opacity: 1 }}
	>
		<div class="flex justify-between items-center px-7 pt-6 pb-4 border-b border-[#eeebe6]">
			<div class="flex flex-col gap-0.5">
				<span class="text-[12px] font-bold uppercase tracking-[0.12em] text-[#6b655e]"
					>Konten slide</span
				>
				<h2 class="m-0 text-[22px] font-extrabold tracking-[-0.02em]">
					{isEditing ? 'Ubah konten' : 'Konten baru'}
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

		<div class="flex-1 overflow-y-auto px-7 py-5 flex flex-col gap-[22px]">
			<!-- Gambar (grup) -->
			<div class="flex flex-col gap-2.5">
				<div class="flex justify-between items-baseline gap-2">
					<span class="text-[13px] font-bold">Gambar konten</span>
					<span class="text-[12px] font-bold text-[#4a4643]">
						{images.length > 1
							? `${images.length} gambar dalam 1 grup`
							: images.length === 1
								? '1 gambar'
								: 'Belum ada gambar'}
					</span>
				</div>
				<div class="grid grid-cols-[repeat(auto-fill,minmax(100px,1fr))] gap-2.5">
					{#each images as img, i (img.key)}
						<div class="flex flex-col gap-1.5">
							<div class="relative h-24 rounded-[14px] bg-[#ded9d1] overflow-hidden">
								<img src={img.url} alt="Gambar {i + 1}" class="w-full h-full object-cover" />
								{#if i === 0 && images.length > 1}
									<span
										class="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-[#3a3533] text-white text-[10px] font-extrabold"
										>Pertama</span
									>
								{/if}
							</div>
							<span
								class="text-[11px] font-semibold text-[#4a4643] whitespace-nowrap overflow-hidden text-ellipsis"
							>
								{img.kind === 'new' ? img.file.name : `Gambar ${i + 1}`}
							</span>
							<div class="flex gap-1">
								<button
									type="button"
									onclick={() => moveImage(i, -1)}
									disabled={i === 0}
									aria-label="Geser gambar {i + 1} lebih awal"
									class="flex-1 h-8 border-[1.5px] border-[#e5e2dd] rounded-[9px] bg-white text-sm font-extrabold disabled:opacity-40"
									>‹</button
								>
								<button
									type="button"
									onclick={() => moveImage(i, 1)}
									disabled={i === images.length - 1}
									aria-label="Geser gambar {i + 1} lebih akhir"
									class="flex-1 h-8 border-[1.5px] border-[#e5e2dd] rounded-[9px] bg-white text-sm font-extrabold disabled:opacity-40"
									>›</button
								>
								<button
									type="button"
									onclick={() => removeImage(i)}
									aria-label="Hapus gambar {i + 1}"
									class="flex-1 h-8 border-[1.5px] border-[#e5e2dd] rounded-[9px] bg-white text-[13px] font-extrabold text-[#9b2c2c]"
									>×</button
								>
							</div>
						</div>
					{/each}
					<button
						type="button"
						onclick={() => fileInput.click()}
						class="h-24 rounded-[14px] border-2 border-dashed border-[#c4b9af] bg-[#f7f6f3] flex flex-col items-center justify-center gap-1 p-2"
					>
						<svg
							aria-hidden="true"
							width="20"
							height="20"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
							stroke-linecap="round"
							stroke-linejoin="round"
							><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"
							></path></svg
						>
						<span class="text-[12px] font-extrabold"
							>{images.length ? 'Tambah gambar' : 'Unggah gambar'}</span
						>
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
				<span class="text-[12px] leading-[1.45] text-[#4a4643]">
					{images.length > 1
						? 'Gambar dalam grup ini selalu tampil berurutan dan memakai jadwal dan durasi yang sama.'
						: 'PNG, JPG, atau WEBP, maks. 10 MB. Tambah gambar lain kalau satu konten butuh beberapa slide, misalnya tema, pemateri, dan info pendaftaran.'}
				</span>
				{#if errors.images}<span class={errText}>{errors.images}</span>{/if}
			</div>

			<!-- Judul -->
			<div class="flex flex-col gap-2">
				<label for="titleInput" class="text-[13px] font-bold">Judul konten</label>
				<input
					id="titleInput"
					type="text"
					bind:value={title}
					placeholder="Misalnya: Pengumuman Sholat Jumat"
					class="box-border w-full h-12 px-3.5 rounded-xl border-[1.5px] border-[#e5e2dd] bg-white text-[15px] font-semibold placeholder:text-[#757575] outline-none focus:border-[#4a4643]"
				/>
				{#if errors.title}<span class={errText}>{errors.title}</span>{/if}
			</div>

			<!-- Durasi -->
			<div class="flex flex-col gap-1">
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div class="flex flex-col gap-0.5">
						<span class="text-[13px] font-bold"
							>{images.length > 1 ? 'Durasi per gambar' : 'Durasi tampil'}</span
						>
						<span class="text-[12px] text-[#6b655e]">
							{images.length > 1
								? `${images.length} gambar × ${form.duration_seconds} dtk = ${images.length * form.duration_seconds} dtk satu giliran`
								: `${DURATION_MIN} sampai ${DURATION_MAX} detik per giliran`}
						</span>
					</div>
					<div class="flex items-center gap-1 p-1 rounded-[14px] bg-[#f7f6f3]">
						<button
							type="button"
							onclick={() => stepDuration(-1)}
							aria-label="Kurangi durasi"
							class="w-11 h-10 rounded-[10px] bg-white text-lg font-extrabold">−</button
						>
						<span class="min-w-16 text-center text-base font-extrabold" data-testid="duration"
							>{form.duration_seconds} dtk</span
						>
						<button
							type="button"
							onclick={() => stepDuration(1)}
							aria-label="Tambah durasi"
							class="w-11 h-10 rounded-[10px] bg-white text-lg font-extrabold">+</button
						>
					</div>
				</div>
				{#if errors.duration_seconds}<span class={errText}>{errors.duration_seconds}</span>{/if}
			</div>

			<!-- Waktu tayang -->
			<div class="flex flex-col gap-3.5 p-[18px] rounded-[18px] border border-[#e5e2dd]">
				<span class="text-[13px] font-bold">Waktu tayang</span>
				<div class="grid grid-cols-2 gap-1 p-1 rounded-[14px] bg-[#f7f6f3]">
					<button
						type="button"
						aria-pressed={!scheduled}
						onclick={() => (scheduled = false)}
						class="h-[42px] rounded-[10px] text-sm {segStyle(!scheduled)}">Selalu</button
					>
					<button
						type="button"
						aria-pressed={scheduled}
						onclick={() => (scheduled = true)}
						class="h-[42px] rounded-[10px] text-sm {segStyle(scheduled)}">Terjadwal</button
					>
				</div>

				{#if scheduled}
					<div class="flex flex-col gap-4">
						<div class="grid grid-cols-2 gap-3">
							<div class="flex flex-col gap-1.5">
								<label for="startDate" class={fieldLabel}>Tanggal mulai</label>
								<input id="startDate" type="date" class={fieldInput} bind:value={form.start_date} />
								{#if errors.start_date}<span class={errText}>{errors.start_date}</span>{/if}
							</div>
							<div class="flex flex-col gap-1.5">
								<label for="endDate" class={fieldLabel}>Tanggal selesai</label>
								<input id="endDate" type="date" class={fieldInput} bind:value={form.end_date} />
								{#if errors.end_date}<span class={errText}>{errors.end_date}</span>{/if}
							</div>
						</div>

						<div class="flex flex-col gap-2">
							<span class={fieldLabel}>Hari tayang</span>
							<div class="flex flex-wrap gap-1.5">
								{#each DAYS_SHORT as label, day}
									<button
										type="button"
										aria-pressed={dayChecked(day)}
										aria-label={DAYS[day]}
										title={DAYS[day]}
										onclick={() => toggleDay(day)}
										class="w-12 h-11 rounded-xl border-[1.5px] text-[13px] font-extrabold {chipStyle(
											dayChecked(day)
										)}">{label}</button
									>
								{/each}
							</div>
							{#if errors.days_of_week}<span class={errText}>{errors.days_of_week}</span>{/if}
						</div>

						<div class="flex flex-col gap-2">
							<span class={fieldLabel}>Jam tayang harian</span>
							<div class="grid grid-cols-3 gap-1 p-1 rounded-[14px] bg-[#f7f6f3]">
								<button
									type="button"
									aria-pressed={form.schedule_mode === 'always'}
									onclick={() => setMode('always')}
									class="h-[42px] rounded-[10px] text-[13px] {segStyle(
										form.schedule_mode === 'always'
									)}">Sepanjang hari</button
								>
								<button
									type="button"
									aria-pressed={form.schedule_mode === 'fixed_time'}
									onclick={() => setMode('fixed_time')}
									class="h-[42px] rounded-[10px] text-[13px] {segStyle(
										form.schedule_mode === 'fixed_time'
									)}">Jam tetap</button
								>
								<button
									type="button"
									aria-pressed={form.schedule_mode === 'prayer_relative'}
									onclick={() => setMode('prayer_relative')}
									class="h-[42px] rounded-[10px] text-[13px] {segStyle(
										form.schedule_mode === 'prayer_relative'
									)}">Relatif sholat</button
								>
							</div>
						</div>

						{#if form.schedule_mode === 'fixed_time'}
							<div class="grid grid-cols-2 gap-3">
								<div class="flex flex-col gap-1.5">
									<label for="startTime" class={fieldLabel}>Dari (WIB)</label>
									<input
										id="startTime"
										type="time"
										class={fieldInput}
										bind:value={form.start_time}
									/>
									{#if errors.start_time}<span class={errText}>{errors.start_time}</span>{/if}
								</div>
								<div class="flex flex-col gap-1.5">
									<label for="endTime" class={fieldLabel}>Sampai (WIB)</label>
									<input id="endTime" type="time" class={fieldInput} bind:value={form.end_time} />
									{#if errors.end_time}<span class={errText}>{errors.end_time}</span>{/if}
								</div>
							</div>
						{:else if form.schedule_mode === 'prayer_relative'}
							<div class="flex flex-col gap-2.5">
								<span class={fieldLabel}>Sholat acuan (boleh lebih dari satu)</span>
								<div class="flex flex-wrap gap-1.5">
									{#each PRAYERS as p}
										<button
											type="button"
											aria-pressed={form.prayers.includes(p.key)}
											onclick={() => togglePrayer(p.key)}
											class="h-10 px-3.5 rounded-full border-[1.5px] text-[13px] font-extrabold {chipStyle(
												form.prayers.includes(p.key)
											)}">{p.label}</button
										>
									{/each}
								</div>
								{#if errors.prayers}<span class={errText}>{errors.prayers}</span>{/if}
								<div class="grid grid-cols-2 gap-3">
									{#each [{ field: 'minutes_before', label: 'Mulai sebelum', name: 'menit sebelum' }, { field: 'minutes_after', label: 'Selesai sesudah', name: 'menit sesudah' }] as o}
										{@const field = o.field as 'minutes_before' | 'minutes_after'}
										<div class="flex flex-col gap-1.5">
											<span class={fieldLabel}>{o.label}</span>
											<div class="flex items-center justify-between p-1 rounded-xl bg-[#f7f6f3]">
												<button
													type="button"
													onclick={() => stepOffset(field, -5)}
													aria-label="Kurangi {o.name}"
													class="w-10 h-9 rounded-[9px] bg-white font-extrabold">−</button
												>
												<span class="text-sm font-extrabold" data-testid={field}
													>{form[field]} mnt</span
												>
												<button
													type="button"
													onclick={() => stepOffset(field, 5)}
													aria-label="Tambah {o.name}"
													class="w-10 h-9 rounded-[9px] bg-white font-extrabold">+</button
												>
											</div>
											{#if errors[field]}<span class={errText}>{errors[field]}</span>{/if}
										</div>
									{/each}
								</div>
							</div>
						{/if}
					</div>
				{/if}

				<div class="flex gap-2.5 items-start px-4 py-3.5 rounded-[14px] bg-[#f7f6f3]">
					<svg
						aria-hidden="true"
						width="18"
						height="18"
						viewBox="0 0 24 24"
						fill="none"
						stroke="#4a4643"
						stroke-width="2"
						stroke-linecap="round"
						class="shrink-0 mt-px"
						><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg
					>
					<span class="text-[13px] leading-normal font-semibold" data-testid="schedule-summary"
						>{drawerSummary}</span
					>
				</div>
			</div>

			<!-- Prioritas (M3) -->
			<div
				class="flex flex-col gap-2.5 px-[18px] py-4 rounded-[18px] border-[1.5px] {isPriority
					? 'border-[#ea580c] bg-[#fff7ed]'
					: 'border-[#e5e2dd] bg-white'}"
			>
				<div class="flex items-center justify-between gap-3">
					<div class="flex flex-col gap-0.5">
						<span class="text-[13px] font-bold">Prioritas: tampil sendiri</span>
						<span class="text-[12px] leading-[1.45] text-[#4a4643]"
							>Selama jendela tayang konten ini, konten biasa ditahan. Cocok untuk konten menjelang
							sholat.</span
						>
					</div>
					<button
						type="button"
						role="switch"
						aria-checked={isPriority}
						aria-label="Prioritas"
						onclick={() => (isPriority = !isPriority)}
						class="relative w-12 h-7 shrink-0 rounded-full p-0 {isPriority
							? 'bg-[#ea580c]'
							: 'bg-[#c4b9af]'}"
					>
						<span
							class="absolute top-[3px] w-[22px] h-[22px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-all {isPriority
								? 'left-[23px]'
								: 'left-[3px]'}"
						></span>
					</button>
				</div>
				{#if prioWarning}
					<div
						role="note"
						class="px-3 py-2.5 rounded-[10px] bg-[#fbebeb] text-[#9b2c2c] text-[12px] font-bold leading-[1.45]"
						data-testid="priority-warning"
					>
						{prioWarning}
					</div>
				{/if}
			</div>

			<!-- Status aktif -->
			<div
				class="flex items-center justify-between gap-3 px-[18px] py-4 rounded-[18px] bg-[#f7f6f3]"
			>
				<div class="flex flex-col gap-0.5">
					<span class="text-[13px] font-bold">Aktifkan konten</span>
					<span class="text-[12px] text-[#4a4643]"
						>Saklar utama. Jadwal hanya berlaku saat aktif.</span
					>
				</div>
				<button
					type="button"
					role="switch"
					aria-checked={active}
					aria-label="Aktifkan konten"
					onclick={() => (active = !active)}
					class="relative w-12 h-7 shrink-0 rounded-full p-0 {active
						? 'bg-[#4a4643]'
						: 'bg-[#c4b9af]'}"
				>
					<span
						class="absolute top-1 w-5 h-5 rounded-full bg-white transition-all {active
							? 'left-6'
							: 'left-1'}"
					></span>
				</button>
			</div>
			{#if errors._form}
				<span role="alert" class="text-[13px] font-bold text-[#b33d3d]">{errors._form}</span>
			{:else if Object.keys(errors).length}
				<span role="alert" class="text-[13px] font-bold text-[#b33d3d]"
					>Periksa kembali isian yang ditandai.</span
				>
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
					class="flex-1 h-12 px-1.5 border-[1.5px] border-[#e5e2dd] rounded-[14px] bg-white text-sm font-bold"
					>Batal</button
				>
				<button
					type="button"
					onclick={handleSave}
					disabled={isSubmitting}
					class="flex-[2] h-12 px-1.5 rounded-[14px] bg-[#4a4643] text-sm font-bold text-white disabled:opacity-60"
				>
					{isSubmitting ? 'Menyimpan...' : 'Simpan konten'}
				</button>
			</div>
		{/if}
	</section>
</div>
