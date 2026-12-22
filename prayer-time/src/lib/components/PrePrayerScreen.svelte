<script lang="ts">
	import Content from '$lib/components/Content.svelte';
	import type { PrayerTime, SidebarEvent, Slide } from '$lib/services/prayerService';
	import { formatCountdown } from '$lib/screen';

	interface Props {
		prayer: PrayerTime;
		secondsLeft: number;
		/** Hanya konten prioritas */
		slides: Slide[];
		/** Kajian setelah sholat ini (hari ini), bila ada */
		session: SidebarEvent | null;
		prayerTimes: PrayerTime[];
		dateString: string;
		hijriDate: string;
		userLocation: string;
	}

	let {
		prayer,
		secondsLeft,
		slides,
		session,
		prayerTimes,
		dateString,
		hijriDate,
		userLocation
	}: Props = $props();
</script>

<div class="min-h-screen md:h-screen flex flex-col gap-4 md:gap-5 px-4 py-5 md:px-12 md:py-9 bg-screen-card text-screen-ink">
	<header class="flex flex-col md:flex-row md:justify-between md:items-center gap-3 md:gap-6">
		<div class="flex flex-wrap items-center gap-x-3.5 gap-y-1">
			<span class="px-4 py-2 rounded-full bg-[#9a3412] text-white text-[0.9375rem] font-extrabold"
				>Menjelang {prayer.name}</span
			>
			<span class="text-[0.9375rem] font-semibold text-screen-accent"
				>Mode prioritas: hanya konten terkait sholat</span
			>
		</div>
		<div class="flex flex-wrap gap-x-3.5 gap-y-0.5 items-baseline text-screen-accent">
			<span class="text-[1rem] font-extrabold">{userLocation}</span>
			<span class="text-[1rem] font-semibold">{dateString}</span>
			<span class="text-[1rem] font-bold text-screen-alert-ink">{hijriDate}</span>
		</div>
	</header>

	<div class="md:flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-7">
		<div
			class="rounded-[1.75rem] md:rounded-[2.25rem] p-6 md:p-10 gap-5 flex flex-col justify-between bg-screen-accent text-white min-h-0"
		>
			<div class="flex flex-col gap-1.5">
				<span class="text-[1.125rem] font-bold text-screen-panel"
					>Adzan {prayer.name} pukul {prayer.time}</span
				>
				<span
					class="text-[4.75rem] md:text-[9.375rem] font-extrabold tracking-[-0.05em] leading-[0.95] tabular-nums"
					aria-label="Sisa waktu {formatCountdown(secondsLeft)}"
					>{formatCountdown(secondsLeft)}</span
				>
				<span class="text-[1.375rem] font-bold text-screen-panel">menit lagi</span>
			</div>
			{#if session}
				<div class="flex flex-col gap-2.5 pt-5 border-t border-white/15">
					<span class="text-[0.875rem] font-extrabold tracking-[0.08em] text-screen-panel"
						>SETELAH {prayer.name.toUpperCase()}</span
					>
					<span class="text-[1.5rem] font-extrabold">{session.title} · {session.time}</span>
					{#if session.place}
						<span class="text-[1rem] font-semibold text-screen-panel">{session.place}</span>
					{/if}
				</div>
			{/if}
		</div>

		<div class="rounded-[1.75rem] md:rounded-[2.25rem] overflow-hidden border-[3px] border-[#ea580c] min-h-0 max-md:h-[calc(75vw+4rem)]">
			<Content {slides} emptyText="Luruskan niat, siapkan diri untuk sholat" />
		</div>
	</div>

	<div class="grid grid-cols-5 gap-1.5 md:gap-2.5">
		{#each prayerTimes as p (p.name)}
			{@const current = p.name === prayer.name}
			<div
				class="flex flex-col items-center gap-0.5 py-2.5 rounded-xl md:rounded-[0.875rem] {current
					? 'bg-screen-accent text-white'
					: 'bg-white text-screen-ink'}"
				aria-current={current ? 'true' : undefined}
			>
				<span class="text-[0.6875rem] md:text-[0.8125rem] font-bold">{p.name}</span>
				<span class="text-[0.875rem] md:text-[1.375rem] font-extrabold tabular-nums">{p.time}</span>
			</div>
		{/each}
	</div>
</div>
