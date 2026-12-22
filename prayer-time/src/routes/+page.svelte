<script lang="ts">
	import { onMount } from 'svelte';
	import type { PageData } from './$types';
	import {
		getSlides,
		getIqamahSettings,
		type PrayerTime,
		type Slide
	} from '$lib/services/prayerService';
	import { DEFAULT_SETTINGS, type DisplaySettings } from '$lib/displaySettings';
	import { getScreenState } from '$lib/screen';
	import { sessionAfterPrayer, upcomingEvents } from '$lib/kajian';
	import KajianTicker from '$lib/components/KajianTicker.svelte';
	import PrePrayerScreen from '$lib/components/PrePrayerScreen.svelte';
	import PrayerTimeComponent from '$lib/components/PrayerTime.svelte';
	import Content from '$lib/components/Content.svelte';
	import StudySession from '$lib/components/StudySession.svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/stores';
	import TimeMachine from '$lib/components/TimeMachine.svelte';
	import AdzanScreen from '$lib/components/AdzanScreen.svelte';

	let { data }: { data: PageData } = $props();

	// State for Head and general time
	let currentTime = $state(data.simulatedTime ? new Date(data.simulatedTime) : new Date());
	let userLocation = $state('Mendeteksi...');

	// Derived state for formatting
	let dateString = $derived(
		currentTime
			.toLocaleDateString('id-ID', {
				weekday: 'long',
				year: 'numeric',
				month: 'long',
				day: 'numeric'
			})
			.replace('Minggu', 'Ahad')
	);

	// Pengaturan jeda iqamah dan batas menjelang sholat; disegarkan bersama slide.
	let settings = $state<DisplaySettings>(DEFAULT_SETTINGS);
	$effect(() => {
		settings = data.settings;
	});

	// Mode layar: normal (slide + panel), menjelang sholat (V3), atau layar Adzan (V2/V3 malam).
	let screenState = $derived(
		getScreenState(data.prayerData.prayerTimes ?? [], currentTime, settings)
	);

	// Kajian yang belum mulai: dua teratas ke panel kanan, sisanya ke baris berjalan.
	let upcoming = $derived(upcomingEvents(data.sidebarEvents, currentTime));
	let nearest = $derived(upcoming.slice(0, 2));
	let others = $derived(upcoming.slice(2));

	let sessionAfter = $derived(
		screenState.mode === 'pre'
			? sessionAfterPrayer(data.sidebarEvents, currentTime, screenState.prayer.time)
			: null
	);

	async function fetchUserLocation() {
		if ('geolocation' in navigator) {
			navigator.geolocation.getCurrentPosition(
				async (position) => {
					try {
						const { latitude, longitude } = position.coords;

						// Reload with coordinates if not already present or different
						const currentLat = $page.url.searchParams.get('lat');
						const currentLong = $page.url.searchParams.get('long');

						if (!currentLat || !currentLong) {
							goto(`?lat=${latitude}&long=${longitude}`, { keepFocus: true, noScroll: true });
						}

						const targetLat = currentLat ? parseFloat(currentLat) : latitude;
						const targetLong = currentLong ? parseFloat(currentLong) : longitude;

						// Menggunakan Nominatim untuk reverse geocoding
						const response = await fetch(
							`https://nominatim.openstreetmap.org/reverse?format=json&lat=${targetLat}&lon=${targetLong}&zoom=10`
						);
						const data = await response.json();

						// Prioritas pengambilan nama lokasi yang lebih spesifik ke umum
						const city =
							data.address.city ||
							data.address.town ||
							data.address.village ||
							data.address.suburb ||
							data.address.county ||
							'Lokasi Terdeteksi';
						const state = data.address.state || '';

						userLocation = `${city}${state ? ', ' + state : ''}`;
					} catch (error) {
						userLocation = 'Gagal memuat alamat';
						console.error('Geocoding error:', error);
					}
				},
				(error) => {
					if (error.code === 1) {
						userLocation = 'Akses Lokasi Ditolak';
					} else {
						userLocation = 'Lokasi Tidak Tersedia';
					}
				},
				{
					enableHighAccuracy: true,
					timeout: 5000,
					maximumAge: 0
				}
			);
		} else {
			userLocation = 'Browser Tidak Mendukung';
		}
	}

	let lastMaghribTrigger = $state('');

	$effect(() => {
		if (!data.prayerData.prayerTimes || data.prayerData.prayerTimes.length === 0) return;

		const maghrib = data.prayerData.prayerTimes.find((p: PrayerTime) => p.name === 'Maghrib');
		if (!maghrib) return;

		const [h, m] = maghrib.time.split(':').map(Number);
		const maghribTime = new Date(currentTime);
		maghribTime.setHours(h, m, 0, 0);

		const todayStr = currentTime.toDateString();

		// Trigger re-fetch if we just passed Maghrib today and haven't triggered it yet
		if (currentTime >= maghribTime && lastMaghribTrigger !== todayStr) {
			lastMaghribTrigger = todayStr;
			invalidateAll();
		}
	});

	$effect(() => {
		currentTime = data.simulatedTime ? new Date(data.simulatedTime) : new Date();

		const clockInterval = setInterval(() => {
			if (data.simulatedTime) {
				currentTime = new Date(currentTime.getTime() + 1000);
			} else {
				currentTime = new Date();
			}
		}, 1000);

		return () => clearInterval(clockInterval);
	});

	// Daftar slide dari konten yang sedang dijadwalkan; disegarkan tiap 60 detik
	// supaya konten masuk/keluar jadwal tanpa reload halaman.
	const SLIDE_REFRESH_MS = 60_000;
	let slides = $state<Slide[]>([]);
	$effect(() => {
		slides = data.slides;
	});

	let prePrayerSlides = $derived(slides.filter((s) => s.isPriority));

	async function refreshSlides() {
		const lat = $page.url.searchParams.get('lat');
		const long = $page.url.searchParams.get('long');
		const [fresh, freshSettings] = await Promise.all([
			getSlides({
				lat: lat ? parseFloat(lat) : undefined,
				long: long ? parseFloat(long) : undefined,
				time: data.simulatedTime ? currentTime : undefined
			}),
			getIqamahSettings()
		]);
		slides = fresh;
		settings = freshSettings;
	}

	onMount(() => {
		// Skala layar: 1rem = 16px di tinggi 900px, supaya sama di 1920×1080 dan 1366×768.
		// Di layar sempit (HP) tata letak satu kolom memakai ukuran huruf normal 16px.
		const wide = window.matchMedia('(min-width: 768px)');
		const applyScale = () => {
			document.documentElement.style.fontSize = wide.matches ? 'clamp(10px, 1.7778vh, 24px)' : '';
		};
		applyScale();
		wide.addEventListener('change', applyScale);

		// Fetch Location
		fetchUserLocation();

		const slideTimer = setInterval(refreshSlides, SLIDE_REFRESH_MS);
		return () => {
			clearInterval(slideTimer);
			wide.removeEventListener('change', applyScale);
			document.documentElement.style.fontSize = '';
		};
	});
</script>

{#if screenState.mode === 'adzan'}
	<AdzanScreen
		prayerName={screenState.prayer.name}
		prayerTime={screenState.prayer.time}
		{dateString}
		hijriDate={data.prayerData.hijriDate || 'Memuat Tanggal...'}
		{userLocation}
		stage={screenState.stage}
		iqamahMinutes={screenState.iqamahMinutes}
		iqamahTime={screenState.iqamahTime}
		secondsToIqamah={screenState.secondsToIqamah}
		progress={screenState.progress}
		prayerTimes={data.prayerData.prayerTimes}
	/>
{:else if screenState.mode === 'pre'}
	<PrePrayerScreen
		prayer={screenState.prayer}
		secondsLeft={screenState.secondsLeft}
		slides={prePrayerSlides}
		session={sessionAfter}
		prayerTimes={data.prayerData.prayerTimes}
		{dateString}
		hijriDate={data.prayerData.hijriDate || 'Memuat Tanggal...'}
		{userLocation}
	/>
{:else}
	<div
		class="min-h-screen flex flex-col bg-screen-panel md:h-screen md:overflow-hidden md:grid md:grid-cols-[1fr_25rem] md:grid-rows-[minmax(0,1fr)_auto] md:bg-screen-frame font-['Plus_Jakarta_Sans',system-ui,sans-serif]"
	>
		<div class="min-w-0 min-h-0 max-md:order-2 max-md:h-[calc(75vw+4rem)]">
			<Content {slides} />
		</div>
		<aside
			aria-label="Waktu dan jadwal sholat"
			class="max-md:contents min-h-0 overflow-hidden bg-screen-panel text-screen-ink px-[1.625rem] pt-[1.625rem] pb-[1.375rem] flex flex-col justify-between gap-[0.875rem] border-l border-screen-ticker"
		>
			<div class="max-md:order-1 max-md:bg-screen-panel max-md:px-5 max-md:pt-6 max-md:pb-4">
			<PrayerTimeComponent
				prayerTimes={data.prayerData.prayerTimes}
				{currentTime}
				error={data.prayerData.error}
				{userLocation}
				{dateString}
				hijriDate={data.prayerData.hijriDate || 'Memuat Tanggal...'}
			/>
			</div>
			<div class="max-md:order-3 max-md:bg-screen-panel max-md:px-5 max-md:pt-5 max-md:pb-5">
			<StudySession events={nearest} {currentTime} />
			</div>
		</aside>
		{#if others.length > 0}
			<div class="md:col-span-2 max-md:order-4">
				<KajianTicker events={others} {currentTime} />
			</div>
		{/if}

		<!-- Tombol kecil di pojok kiri atas; hanya terlihat saat disorot. -->
		<div
			class="fixed top-3 left-3 flex items-center gap-2 z-50 opacity-0 hover:opacity-100 focus-within:opacity-100 transition-opacity"
		>
			<a
				href="/login"
				class="w-10 h-10 bg-white rounded-full flex items-center justify-center text-screen-accent border border-gray-100"
				aria-label="Login"
			>
				<svg
					xmlns="http://www.w3.org/2000/svg"
					class="w-5 h-5"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"
					></circle></svg
				>
			</a>
			<TimeMachine simulatedTime={data.simulatedTime} />
		</div>
	</div>
{/if}
