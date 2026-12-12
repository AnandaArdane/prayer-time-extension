<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { Slide } from '$lib/services/prayerService';

	interface Props {
		slides: Slide[];
		/** Teks bila tidak ada slide (mis. mode menjelang sholat tanpa konten prioritas) */
		emptyText?: string;
	}

	let { slides, emptyText = '' }: Props = $props();

	const DEFAULT_SECONDS = 6;
	const signature = (list: Slide[]) => list.map((s) => `${s.key}:${s.durationSeconds}`).join('|');

	let sliderContainer: HTMLElement | undefined = $state();
	let currentSlide = $state(0);
	// Naik tiap pergantian slide supaya bar progres mulai dari nol lagi.
	let cycle = $state(0);
	// Slide yang sedang diputar. Daftar baru dari server disimpan dulu di `pending`
	// dan baru dipakai di awal putaran berikutnya.
	let displayed = $state<Slide[]>(untrack(() => slides));
	let pending: Slide[] | null = null;

	$effect(() => {
		const incoming = slides;
		untrack(() => {
			if (signature(incoming) === signature(displayed)) {
				pending = null;
			} else if (displayed.length <= 1) {
				// Tidak ada putaran yang berjalan (kosong / satu slide): langsung ganti.
				displayed = incoming;
				pending = null;
				goTo(0, false);
			} else {
				pending = incoming;
			}
		});
	});

	function goTo(index: number, smooth = true) {
		currentSlide = index;
		cycle += 1;
		sliderContainer?.scrollTo({
			left: index * (sliderContainer?.offsetWidth ?? 0),
			behavior: smooth ? 'smooth' : 'instant'
		});
	}

	onMount(() => {
		let timer: ReturnType<typeof setTimeout>;

		const schedule = () => {
			const seconds = displayed[currentSlide]?.durationSeconds ?? DEFAULT_SECONDS;
			timer = setTimeout(advance, Math.max(1, seconds) * 1000);
		};

		const advance = () => {
			let next = currentSlide + 1;
			let swapped = false;
			if (next >= displayed.length) {
				next = 0;
				if (pending) {
					displayed = pending;
					pending = null;
					swapped = true;
				}
			}
			if (displayed.length > 0) goTo(next, !swapped);
			schedule();
		};

		schedule();
		return () => clearTimeout(timer);
	});

	function handleImgError(e: Event) {
		const target = e.target as HTMLImageElement;
		target.onerror = null;
		target.src = 'https://placehold.co/1200x800/797166/ffffff?text=Prayer+Time';
		// Also fix blur bg sibling if it exists
		const parent = target.parentElement;
		if (parent) {
			const blurBg = parent.querySelector('.blur-bg') as HTMLImageElement;
			if (blurBg && blurBg !== target) blurBg.src = target.src;
		}
	}

	let current = $derived(displayed[currentSlide]);
</script>

<!-- Area konten: bingkai gelap netral, gambar utuh (contain) di atas versi blur dirinya sendiri. -->
<div class="flex flex-col min-w-0 min-h-0 h-full bg-screen-frame text-screen-card">
	<div class="relative flex-1 min-h-0 overflow-hidden bg-screen-frame">
		<div
			bind:this={sliderContainer}
			class="slider-container absolute inset-0 flex overflow-x-auto snap-x snap-mandatory hide-scrollbar"
		>
			{#each displayed as slide (slide.key)}
				<div class="slide-item relative h-full w-full overflow-hidden">
					<img
						src={slide.blurUrl}
						alt=""
						aria-hidden="true"
						class="blur-bg absolute inset-0 w-full h-full object-cover blur-2xl scale-125 opacity-40"
						onerror={handleImgError}
					/>
					<img
						src={slide.imageUrl}
						alt={slide.title}
						class="absolute inset-0 w-full h-full object-contain p-[1.5rem] z-10"
						onerror={handleImgError}
					/>
				</div>
			{/each}
		</div>
		{#if displayed.length === 0 && emptyText}
			<div
				class="absolute inset-0 flex items-center justify-center p-10 text-center text-[1.5em] font-extrabold text-screen-muted"
			>
				{emptyText}
			</div>
		{/if}
	</div>

	{#if current}
		<div
			class="h-[4rem] shrink-0 flex items-center gap-[1.25rem] px-[1.75rem] bg-screen-frame border-t border-screen-frame-line"
		>
			{#if current.key !== 'fallback'}
				<span class="text-[1rem] font-extrabold whitespace-nowrap max-w-[40%] truncate">
					{current.title}
				</span>
			{/if}
			{#if current.groupSize > 1}
				<span class="text-[0.875rem] font-bold text-screen-muted whitespace-nowrap">
					Gambar {current.groupIndex} / {current.groupSize}
				</span>
			{/if}
			<div class="flex-1 flex gap-[0.375rem]" role="presentation">
				{#each displayed as slide, i (slide.key)}
					<span class="relative flex-1 h-1 rounded-full overflow-hidden bg-screen-accent">
						{#if i < currentSlide}
							<span class="absolute inset-y-0 left-0 w-full bg-screen-card"></span>
						{:else if i === currentSlide}
							{#key cycle}
								<span
									class="absolute inset-y-0 left-0 bg-screen-card"
									style="animation: slide-progress {Math.max(
										1,
										slide.durationSeconds
									)}s linear forwards"
								></span>
							{/key}
						{/if}
					</span>
				{/each}
			</div>
			{#if displayed.length > 1}
				<span class="text-[0.875rem] font-bold text-screen-muted whitespace-nowrap">
					Slide {currentSlide + 1} dari {displayed.length}
				</span>
			{/if}
		</div>
	{/if}
</div>
