<script lang="ts">
	import type { SidebarEvent } from '$lib/services/prayerService';
	import { whenLabel } from '$lib/kajian';

	interface Props {
		/** Kajian ketiga dan seterusnya */
		events: SidebarEvent[];
		currentTime: Date;
	}

	let { events, currentTime }: Props = $props();

	// Tiap karakter ~0,07 detik supaya kecepatan baca konstan; minimal 20 detik per putaran.
	let seconds = $derived(
		Math.max(
			20,
			Math.round(
				events.reduce((n, e) => n + e.title.length + (e.place?.length ?? 0) + 24, 0) * 0.07
			)
		)
	);
</script>

{#snippet items(hidden: boolean)}
	<div class="flex items-center gap-5 pr-5 shrink-0" aria-hidden={hidden ? 'true' : undefined}>
		{#each events as event, i (event.id + event.date + event.time)}
			<span
				><strong>{whenLabel(event, currentTime)}</strong>
				{event.title}{event.place ? ` · ${event.place}` : ''}</span
			>
			<span aria-hidden="true" class="text-[#5e564d]">•</span>
		{/each}
	</div>
{/snippet}

<!-- Hanya dirender bila ada kajian lain (induk menyembunyikan baris bila kosong). -->
<div
	class="h-[3.75rem] bg-screen-ticker flex items-center gap-5 px-[1.75rem] overflow-hidden whitespace-nowrap"
>
	<span
		class="shrink-0 px-3 py-1.5 rounded-lg bg-screen-accent text-white text-[0.8125rem] font-extrabold tracking-[0.06em]"
		>KAJIAN LAINNYA</span
	>
	<div class="flex-1 min-w-0 overflow-hidden text-[1.0625rem] font-semibold text-screen-ink">
		<div
			class="ticker-track flex w-max"
			style="animation: ticker-scroll {seconds}s linear infinite"
		>
			{@render items(false)}
			{@render items(true)}
		</div>
	</div>
</div>
