<script lang="ts">
	import type { PrayerTime } from '$lib/services/prayerService';
	import { formatCountdown, getNextPrayer } from '$lib/screen';

	interface Props {
		prayerTimes: PrayerTime[];
		currentTime: Date;
		error?: string;
		userLocation: string;
		dateString: string;
		hijriDate: string;
	}

	let { prayerTimes, currentTime, error, userLocation, dateString, hijriDate }: Props = $props();

	let clock = $derived(
		currentTime
			.toLocaleTimeString('id-ID', { hour12: false, hour: '2-digit', minute: '2-digit' })
			.replace(/\./g, ':')
	);
	let next = $derived(getNextPrayer(prayerTimes, currentTime));
</script>

<div class="flex flex-col gap-[0.875rem]">
	<div class="flex items-center gap-2 text-screen-accent">
		<svg
			aria-hidden="true"
			class="w-[1.125rem] h-[1.125rem] shrink-0"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2.4"
			stroke-linecap="round"
			stroke-linejoin="round"
			><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"
			></circle></svg
		>
		<span class="text-[0.9375rem] font-extrabold truncate">{userLocation}</span>
	</div>

	<div class="flex flex-col gap-1">
		<span
			class="text-[4.5rem] font-extrabold leading-none tracking-[-0.04em] tabular-nums text-screen-ink"
			>{clock}</span
		>
		<span class="text-[0.9375rem] font-bold text-screen-accent">{dateString}</span>
		<span class="text-[0.9375rem] font-bold text-screen-alert-ink">{hijriDate}</span>
	</div>

	{#if error}
		<div
			class="rounded-2xl bg-red-100 text-red-800 px-4 py-2 text-[0.8125rem] font-bold"
			role="alert"
		>
			{error}
		</div>
	{/if}

	<div
		class="px-4 py-3 rounded-[1.125rem] bg-screen-alert text-white flex justify-between items-center"
	>
		<div class="flex flex-col gap-0.5">
			<span class="text-[0.8125rem] font-bold text-[#fbebeb]"
				>Menuju {next?.prayer.name ?? '-'}</span
			>
			<span class="text-[1.625rem] font-extrabold tabular-nums"
				>−{next ? formatCountdown(next.msLeft / 1000, true) : '--:--:--'}</span
			>
		</div>
		<span class="text-[1.625rem] font-extrabold tabular-nums">{next?.prayer.time ?? '--:--'}</span>
	</div>

	<div class="flex flex-col">
		{#each prayerTimes as p, i (p.name)}
			{@const active = next?.index === i}
			<div
				class="flex justify-between items-center px-[0.875rem] py-[0.4375rem] rounded-xl {active
					? 'bg-screen-accent text-white'
					: 'text-screen-ink-soft'}"
				aria-current={active ? 'true' : undefined}
			>
				<span class="text-[1rem] {active ? 'font-extrabold' : 'font-semibold'}">{p.name}</span>
				<span class="text-[1.25rem] font-extrabold tabular-nums">{p.time}</span>
			</div>
		{:else}
			{#each ['Subuh', 'Dzuhur', 'Ashar', 'Maghrib', 'Isya'] as name (name)}
				<div
					class="flex justify-between items-center px-[0.875rem] py-[0.4375rem] text-screen-ink-soft"
				>
					<span class="text-[1rem] font-semibold">{name}</span>
					<span class="text-[1.25rem] font-extrabold tabular-nums">--:--</span>
				</div>
			{/each}
		{/each}
	</div>
</div>
