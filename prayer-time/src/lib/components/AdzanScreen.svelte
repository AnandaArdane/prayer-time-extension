<script lang="ts">
	import { onDestroy } from 'svelte';
	import type { PrayerTime } from '$lib/services/prayerService';
	import { formatCountdown, isNightPrayer, type AdzanStage } from '$lib/screen';

	interface Props {
		prayerName: string;
		prayerTime: string;
		dateString: string;
		hijriDate: string;
		userLocation: string;
		stage: AdzanStage;
		iqamahMinutes: number;
		iqamahTime: string;
		secondsToIqamah: number;
		/** 0..1, kemajuan dari adzan menuju iqamah */
		progress: number;
		/** Lima waktu sholat untuk baris bawah (mode malam) */
		prayerTimes: PrayerTime[];
	}

	let {
		prayerName,
		prayerTime,
		dateString,
		hijriDate,
		userLocation,
		stage,
		iqamahMinutes,
		iqamahTime,
		secondsToIqamah,
		progress,
		prayerTimes
	}: Props = $props();

	// V3: Maghrib, Isya, dan Subuh otomatis memakai palet gelap; sholat lain terang (V2).
	let night = $derived(isNightPrayer(prayerName));

	let audioRef: HTMLAudioElement | undefined = $state();

	// Suara adzan hanya selama tahap Adzan.
	$effect(() => {
		if (!audioRef) return;
		if (stage === 'adzan') {
			audioRef.play().catch(() => {
				console.log('Menunggu interaksi pengguna untuk memutar audio.');
			});
		} else {
			audioRef.pause();
		}
	});

	onDestroy(() => {
		if (audioRef) {
			audioRef.pause();
			audioRef.currentTime = 0;
		}
	});

	const order: AdzanStage[] = ['adzan', 'sunnah', 'iqamah'];
	let stageIndex = $derived(order.indexOf(stage));
	let steps = $derived([
		{ no: 1, label: 'Adzan', sub: prayerTime },
		{ no: 2, label: 'Sholat sunnah', sub: stage === 'sunnah' ? 'sekarang' : '' },
		{ no: 3, label: 'Iqamah', sub: iqamahTime }
	]);

	const stateOf = (i: number) => (i < stageIndex ? 'done' : i === stageIndex ? 'active' : 'todo');

	// Kelas per palet (terang / gelap), semua teks >= 4.5:1.
	let c = $derived(
		night
			? {
					root: 'bg-night-bg text-screen-card',
					aside: 'bg-night-card text-white',
					asideMuted: 'text-screen-panel',
					asideRose: 'text-night-rose',
					main: 'bg-night-bg',
					done: 'bg-night-line text-screen-card border-night-line',
					active: 'bg-screen-alert text-white border-screen-alert',
					todo: 'bg-transparent text-screen-muted border-night-line',
					dot: 'bg-white/20',
					card: 'bg-night-card text-screen-card',
					cardMuted: 'text-screen-panel',
					track: 'bg-night-line',
					chip: 'bg-night-card text-screen-card',
					prayer: 'border-night-line text-screen-muted',
					prayerActive: 'bg-screen-panel text-night-card border-screen-panel'
				}
			: {
					root: 'bg-screen-card text-screen-ink',
					aside: 'bg-screen-accent text-white',
					asideMuted: 'text-screen-panel',
					asideRose: 'text-night-rose',
					main: 'bg-screen-panel',
					done: 'bg-screen-accent text-white border-screen-accent',
					active: 'bg-screen-alert text-white border-screen-alert',
					todo: 'bg-white text-screen-ink border-screen-ticker',
					dot: 'bg-white/20',
					card: 'bg-white text-screen-ink',
					cardMuted: 'text-screen-accent',
					track: 'bg-screen-panel',
					chip: 'bg-screen-card text-screen-ink',
					prayer: '',
					prayerActive: ''
				}
	);
</script>

<svelte:head>
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@300;400;500;600;700;800&display=swap"
		rel="stylesheet"
	/>
</svelte:head>

<div
	class="adzan-wrapper fixed inset-0 z-[100] flex flex-col overflow-y-auto md:overflow-hidden w-full h-full {c.root}"
	data-theme={night ? 'night' : 'day'}
>
	<div class="md:flex-1 md:min-h-0 grid grid-cols-1 md:grid-cols-[32.5rem_1fr]">
		<aside class="{c.aside} p-6 md:p-12 gap-6 flex flex-col justify-between rounded-b-[1.75rem] md:rounded-none">
			<div class="flex items-center gap-2.5 {c.asideMuted}">
				<svg
					aria-hidden="true"
					class="w-[1.125rem] h-[1.125rem]"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2.4"
					stroke-linecap="round"
					stroke-linejoin="round"
					><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle
						cx="12"
						cy="10"
						r="3"
					></circle></svg
				>
				<span class="text-[1.0625rem] font-extrabold">{userLocation}</span>
			</div>
			<div class="flex flex-col gap-2.5">
				<span class="text-[1.125rem] font-extrabold tracking-[0.08em] {c.asideRose}"
					>WAKTU SHOLAT TIBA</span
				>
				<span class="text-[4.5rem] md:text-[8rem] font-extrabold tracking-[-0.05em] leading-[0.95]"
					>{prayerName}</span
				>
				<span class="text-[2.25rem] font-extrabold tabular-nums {c.asideMuted}">{prayerTime}</span>
			</div>
			<div class="flex flex-col gap-1 text-[1rem] font-bold">
				<span class={c.asideMuted}>{dateString}</span>
				<span class={c.asideRose}>{hijriDate}</span>
			</div>
		</aside>

		<main class="{c.main} px-4 py-6 md:px-14 md:py-12 flex flex-col gap-4 md:gap-7 md:min-h-0">
			<ol class="flex gap-2 md:gap-3 list-none m-0 p-0" aria-label="Tahapan menuju iqamah">
				{#each steps as step, i (step.no)}
					{@const st = stateOf(i)}
					<li
						class="flex-1 min-w-0 flex flex-col items-start md:flex-row md:items-center gap-1.5 md:gap-3 px-3 md:px-4 py-3 md:py-3.5 rounded-[1.125rem] border-[1.5px] {st ===
						'done'
							? c.done
							: st === 'active'
								? c.active
								: c.todo}"
						aria-current={st === 'active' ? 'step' : undefined}
					>
						<span
							class="w-[1.875rem] h-[1.875rem] rounded-full flex items-center justify-center text-[0.875rem] font-extrabold {st ===
							'todo'
								? night
									? 'bg-night-line'
									: 'bg-screen-panel'
								: c.dot}">{step.no}</span
						>
						<span class="flex flex-col">
							<span class="text-[1.0625rem] font-extrabold">{step.label}</span>
							<span class="text-[0.8125rem] font-semibold min-h-[1.2em]">{step.sub}</span>
						</span>
					</li>
				{/each}
			</ol>

			<div
				class="md:flex-1 md:min-h-0 rounded-[1.75rem] md:rounded-[2.25rem] max-md:px-4 max-md:py-8 flex flex-col items-center justify-center gap-2 text-center {c.card}"
			>
				{#if stage === 'iqamah'}
					<span class="text-[1.5rem] font-extrabold {c.cardMuted}">Iqamah sekarang</span>
					<span class="{night ? 'text-[3.5rem] md:text-[6rem]' : 'text-[4.5rem] md:text-[8rem]'} font-extrabold tracking-[-0.04em] leading-none">Iqamah</span>
					<span class="text-[1.5rem] font-extrabold">Luruskan dan rapatkan shaf</span>
				{:else}
					<span class="text-[1.5rem] font-extrabold {c.cardMuted}">Iqamah dalam</span>
					<span
						class="{night ? 'text-[5.5rem] md:text-[8.5rem]' : 'text-[6rem] md:text-[12.5rem]'} font-extrabold tracking-[-0.05em] leading-none tabular-nums"
						aria-live="off">{formatCountdown(secondsToIqamah)}</span
					>
					<div
						class="w-[32.5rem] max-w-[80%] h-2.5 rounded-full overflow-hidden {c.track}"
						role="presentation"
					>
						<div
							class="h-full bg-screen-alert transition-[width] duration-1000 ease-linear"
							style="width: {Math.round(progress * 100)}%"
						></div>
					</div>
				{/if}
				<span class="text-[1rem] font-semibold {c.cardMuted}"
					>Jeda iqamah {prayerName} {iqamahMinutes} menit, diatur di panel admin</span
				>
			</div>

			{#if night}
				<div
					class="rounded-[1.5rem] md:rounded-[2rem] px-5 py-5 md:px-9 md:py-7 flex flex-col gap-3 bg-night-card border border-night-line"
				>
					<p class="m-0 text-[1.125rem] md:text-[1.625rem] leading-[1.4] font-bold text-screen-card">
						"Sesungguhnya sholat itu mencegah dari perbuatan keji dan mungkar."
					</p>
					<span class="text-[1rem] font-bold text-screen-panel">QS. Al-'Ankabut: 45</span>
				</div>
			{/if}

			<div class="grid grid-cols-1 md:grid-cols-2 gap-3">
				<div class="flex items-center gap-3 px-5 py-4 rounded-[1.125rem] {c.chip}">
					<svg
						aria-hidden="true"
						class="w-[1.375rem] h-[1.375rem] shrink-0"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						><rect x="6" y="2" width="12" height="20" rx="2"></rect><path d="M3 3l18 18"
						></path></svg
					>
					<span class="text-[1.1875rem] font-extrabold">Matikan atau senyapkan HP</span>
				</div>
				<div class="flex items-center gap-3 px-5 py-4 rounded-[1.125rem] {c.chip}">
					<svg
						aria-hidden="true"
						class="w-[1.375rem] h-[1.375rem] shrink-0"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"></path></svg
					>
					<span class="text-[1.1875rem] font-extrabold">Luruskan dan rapatkan shaf</span>
				</div>
			</div>
		</main>
	</div>

	{#if night}
		<div class="flex gap-1.5 md:gap-3.5 px-4 md:px-12 pb-6 md:pb-8 pt-2">
			{#each prayerTimes as p (p.name)}
				{@const current = p.name === prayerName}
				<div
					class="flex-1 flex flex-col items-center gap-1 py-4 rounded-xl md:rounded-[1.375rem] border-[1.5px] {current
						? c.prayerActive
						: `bg-transparent ${c.prayer}`}"
					aria-current={current ? 'true' : undefined}
				>
					<span class="text-[0.6875rem] md:text-[1.125rem] {current ? 'font-extrabold' : 'font-semibold'}"
						>{p.name}</span
					>
					<span class="text-[0.875rem] md:text-[1.875rem] font-extrabold tabular-nums">{p.time}</span>
				</div>
			{/each}
		</div>
	{/if}

	<audio bind:this={audioRef} id="adzan-audio">
		<source src="https://www.islamcan.com/audio/adhan/makkah.mp3" type="audio/mpeg" />
	</audio>
</div>

<style>
	.adzan-wrapper {
		font-family: 'Plus Jakarta Sans', sans-serif;
		-webkit-font-smoothing: antialiased;
		animation: fadeIn 0.6s ease-out both;
	}

	@keyframes fadeIn {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
</style>
