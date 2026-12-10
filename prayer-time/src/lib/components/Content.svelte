<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { Slide } from '$lib/services/prayerService';

	interface Props {
		slides: Slide[];
	}

	let { slides }: Props = $props();

	const DEFAULT_SECONDS = 6;
	const signature = (list: Slide[]) => list.map((s) => `${s.key}:${s.durationSeconds}`).join('|');

	let sliderContainer: HTMLElement;
	let currentSlide = $state(0);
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
</script>

<div class="lg:col-span-7">
	<div
		class="relative w-full h-full rounded-[2.5rem] overflow-hidden shadow-xl group border border-gray-100 min-h-[350px]"
	>
		<div
			bind:this={sliderContainer}
			class="slider-container flex w-full h-full overflow-x-auto snap-x snap-mandatory hide-scrollbar"
		>
			{#each displayed as slide (slide.key)}
				<div
					class="slide-item relative h-full w-full overflow-hidden flex items-center justify-center bg-gray-100"
				>
					<img
						src={slide.blurUrl}
						alt="{slide.title} blur"
						class="absolute inset-0 object-cover w-full h-full filter blur-xl scale-110 opacity-70"
						onerror={handleImgError}
					/>
					<img
						src={slide.imageUrl}
						alt={slide.title}
						class="absolute inset-0 w-full h-full object-contain transition-transform duration-1000 group-hover:scale-105 z-10"
						onerror={handleImgError}
					/>

				</div>
			{/each}
		</div>
	</div>
</div>
