<script lang="ts">
	import { onMount } from 'svelte';
	import { getCookie } from '$lib/utils';
	import Toast from '$lib/components/admin/Toast.svelte';
	import {
		DEFAULT_SETTINGS,
		MAX_MINUTES,
		MIN_MINUTES,
		PRAYER_KEYS,
		PRAYER_LABELS,
		type DisplaySettings
	} from '$lib/displaySettings';

	// Pengaturan layar (M5): jeda adzan ke iqamah per sholat dan batas "menjelang sholat".
	// Nilai disimpan sebagai teks supaya kolom bisa dikosongkan saat mengetik.
	type Form = Record<keyof DisplaySettings, string>;
	const toForm = (s: DisplaySettings): Form =>
		Object.fromEntries(Object.entries(s).map(([k, v]) => [k, String(v)])) as Form;

	let form = $state<Form>(toForm(DEFAULT_SETTINGS));
	let saved = $state<Form>(toForm(DEFAULT_SETTINGS));
	let errors = $state<Record<string, string>>({});
	let loading = $state(true);
	let saving = $state(false);
	let toast = $state('');
	let toastTimer: ReturnType<typeof setTimeout>;

	// Kolom angka mengikat nilai bertipe number (atau null bila kosong), jadi bandingkan sebagai teks.
	const asText = (f: Form) => JSON.stringify(Object.values(f).map((v) => String(v ?? '')));
	const dirty = $derived(asText(form) !== asText(saved));

	function flash(msg: string) {
		toast = msg;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (toast = ''), 2400);
	}

	function validate(): DisplaySettings | null {
		const next: Record<string, string> = {};
		const out: Record<string, number> = {};
		for (const [key, value] of Object.entries(form)) {
			const raw = String(value ?? '');
			const n = Number(raw);
			if (raw.trim() === '' || !Number.isInteger(n)) next[key] = 'Isi dengan bilangan bulat.';
			else if (n < MIN_MINUTES || n > MAX_MINUTES)
				next[key] = `Harus antara ${MIN_MINUTES} dan ${MAX_MINUTES} menit.`;
			else out[key] = n;
		}
		errors = next;
		return Object.keys(next).length ? null : (out as unknown as DisplaySettings);
	}

	async function load() {
		try {
			const res = await fetch('/api/settings/iqamah');
			if (res.ok) {
				saved = toForm(await res.json());
				form = { ...saved };
			} else flash('Gagal memuat pengaturan.');
		} catch {
			flash('Gagal terhubung ke server.');
		}
		loading = false;
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		const body = validate();
		if (!body) return;
		saving = true;
		try {
			const res = await fetch('/api/settings/iqamah', {
				method: 'PUT',
				headers: {
					Authorization: `Bearer ${getCookie('jwt')}`,
					'Content-Type': 'application/json'
				},
				body: JSON.stringify(body)
			});
			if (res.ok) {
				saved = toForm(await res.json());
				form = { ...saved };
				flash('Pengaturan disimpan, layar memakainya dalam semenit');
			} else {
				const data = await res.json().catch(() => null);
				if (data?.errors) errors = data.errors;
				flash(data?.message || 'Gagal menyimpan pengaturan.');
			}
		} catch {
			flash('Gagal terhubung ke server.');
		}
		saving = false;
	}

	function reset() {
		form = { ...saved };
		errors = {};
	}

	onMount(load);

	const inputClass =
		'w-24 h-12 px-3 rounded-[12px] border-[1.5px] bg-white text-[18px] font-extrabold text-[#3a3533] text-center tabular-nums';
</script>

<div class="flex flex-col gap-6 max-w-[760px]">
	<header class="flex flex-col gap-1.5">
		<span class="text-[12px] font-bold uppercase tracking-[0.12em] text-[#6b655e]">Pengaturan</span>
		<h1 class="m-0 text-[30px] font-extrabold tracking-[-0.03em] text-[#3a3533]">
			Jeda adzan ke iqamah
		</h1>
		<p class="m-0 text-[14px] text-[#6b655e]">
			Layar Adzan memakai angka ini untuk hitung mundur iqamah. Perubahan tampil di layar dalam
			semenit tanpa memuat ulang.
		</p>
	</header>

	<form
		onsubmit={save}
		novalidate
		class="flex flex-col gap-6 p-6 rounded-[24px] bg-white border border-[#ece9e4]"
	>
		<div class="flex flex-col gap-4">
			{#each PRAYER_KEYS as key (key)}
				<div class="flex flex-wrap items-center justify-between gap-3">
					<label for="iqamah-{key}" class="text-[16px] font-bold text-[#3a3533]">
						{PRAYER_LABELS[key]}
					</label>
					<div class="flex items-center gap-3">
						<input
							id="iqamah-{key}"
							type="number"
							inputmode="numeric"
							min={MIN_MINUTES}
							max={MAX_MINUTES}
							step="1"
							bind:value={form[key]}
							aria-invalid={errors[key] ? 'true' : undefined}
							aria-describedby={errors[key] ? `err-${key}` : undefined}
							class="{inputClass} {errors[key] ? 'border-[#b33d3d]' : 'border-[#ded9d1]'}"
						/>
						<span class="text-[14px] font-semibold text-[#6b655e] w-12">menit</span>
					</div>
					{#if errors[key]}
						<p id="err-{key}" class="basis-full m-0 text-[13px] font-bold text-[#9b2f2f]">
							{errors[key]}
						</p>
					{/if}
				</div>
			{/each}
		</div>

		<div class="flex flex-col gap-3 pt-5 border-t border-[#ece9e4]">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div class="flex flex-col gap-0.5">
					<label for="pre-prayer" class="text-[16px] font-bold text-[#3a3533]"
						>Batas menjelang sholat</label
					>
					<span class="text-[13px] text-[#6b655e]"
						>Layar berganti ke mode menjelang sholat sekian menit sebelum adzan. Isi 0 untuk
						mematikan.</span
					>
				</div>
				<div class="flex items-center gap-3">
					<input
						id="pre-prayer"
						type="number"
						inputmode="numeric"
						min={MIN_MINUTES}
						max={MAX_MINUTES}
						step="1"
						bind:value={form.pre_prayer_minutes}
						aria-invalid={errors.pre_prayer_minutes ? 'true' : undefined}
						aria-describedby={errors.pre_prayer_minutes ? 'err-pre' : undefined}
						class="{inputClass} {errors.pre_prayer_minutes
							? 'border-[#b33d3d]'
							: 'border-[#ded9d1]'}"
					/>
					<span class="text-[14px] font-semibold text-[#6b655e] w-12">menit</span>
				</div>
			</div>
			{#if errors.pre_prayer_minutes}
				<p id="err-pre" class="m-0 text-[13px] font-bold text-[#9b2f2f]">
					{errors.pre_prayer_minutes}
				</p>
			{/if}
		</div>

		<div class="flex flex-wrap justify-end gap-3">
			<button
				type="button"
				onclick={reset}
				disabled={!dirty || saving}
				class="h-12 px-5 rounded-[14px] border-[1.5px] border-[#ded9d1] bg-white text-[14px] font-bold text-[#3a3533] disabled:opacity-50"
			>
				Batalkan
			</button>
			<button
				type="submit"
				disabled={!dirty || saving || loading}
				class="h-12 px-6 rounded-[14px] border-none bg-[#4a4643] text-white text-[14px] font-bold disabled:opacity-50"
			>
				{saving ? 'Menyimpan…' : 'Simpan'}
			</button>
		</div>
	</form>
</div>

<Toast message={toast} />
