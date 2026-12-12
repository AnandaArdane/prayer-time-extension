<script lang="ts">
	import type { SidebarEvent } from '$lib/services/prayerService';
	import { whenLabel } from '$lib/kajian';
	import defaultPoster from '$lib/assets/poster-default.svg';

	interface Props {
		/** Dua kajian terdekat (sudah disaring dan diurutkan) */
		events: SidebarEvent[];
		currentTime: Date;
	}

	let { events, currentTime }: Props = $props();

	function handleImgError(e: Event) {
		const target = e.target as HTMLImageElement;
		target.onerror = null;
		target.src = defaultPoster;
	}
</script>

<section
	aria-label="Kajian terdekat"
	class="flex flex-col gap-2 pt-[0.875rem] border-t border-screen-ticker"
>
	<span class="text-[0.75rem] font-extrabold tracking-[0.1em] text-screen-accent"
		>KAJIAN TERDEKAT</span
	>
	{#each events as event (event.id + event.date + event.time)}
		<div class="flex items-stretch gap-3 p-2 rounded-[0.875rem] bg-screen-card">
			<img
				src={event.imageUrl || defaultPoster}
				alt="Poster {event.title}"
				class="w-[3.75rem] h-[4.75rem] shrink-0 rounded-[0.5625rem] object-cover bg-screen-ticker"
				onerror={handleImgError}
			/>
			<div class="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
				<span class="text-[0.75rem] font-extrabold tracking-[0.04em] text-screen-alert">
					{whenLabel(event, currentTime)}
				</span>
				<span class="text-[1rem] font-extrabold text-screen-ink truncate">{event.title}</span>
				{#if event.place}
					<span class="text-[0.75rem] font-semibold text-screen-accent truncate">{event.place}</span
					>
				{/if}
			</div>
		</div>
	{:else}
		<div
			class="p-3 rounded-[0.875rem] bg-screen-card text-[0.875rem] font-semibold text-screen-accent"
		>
			Belum ada jadwal kajian.
		</div>
	{/each}
</section>
