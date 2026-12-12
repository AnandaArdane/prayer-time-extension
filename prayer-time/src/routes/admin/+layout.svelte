<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { adminStats, refreshAdminStats } from '$lib/adminStats.svelte';

	let { children } = $props();
	let menuOpen = $state(false);

	onMount(() => {
		const getCookie = (name: string) => {
			const value = `; ${document.cookie}`;
			const parts = value.split(`; ${name}=`);
			if (parts.length === 2) return parts.pop()?.split(';').shift();
		};
		if (!getCookie('jwt')) {
			goto('/login');
			return;
		}
		refreshAdminStats();
		// Jumlah "sedang tayang" bergantung pada jam; segarkan tiap menit.
		const timer = setInterval(refreshAdminStats, 60_000);
		return () => clearInterval(timer);
	});

	function handleLogout(e: MouseEvent) {
		e.preventDefault();
		document.cookie = 'jwt=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
		goto('/login');
	}

	// Menu sesuai prototipe admin (Admin.dc.html) + Jadwal tayang (timeline, M3).
	const navItems = $derived([
		{ href: '/admin/contents', label: 'Konten slide', count: adminStats.contents },
		{ href: '/admin/timeline', label: 'Jadwal tayang', count: null },
		{ href: '/admin/study-sessions', label: 'Jadwal kajian', count: adminStats.upcomingSessions },
		{ href: '/admin/settings', label: 'Pengaturan', count: null }
	]);

	const isActive = (href: string) => page.url.pathname.startsWith(href);

	// Tutup menu HP setiap pindah halaman.
	$effect(() => {
		void page.url.pathname;
		menuOpen = false;
	});
</script>

<div
	class="min-h-screen leading-[normal] flex flex-col md:flex-row md:flex-wrap bg-[#f7f6f3] text-[#3a3533] font-['Plus_Jakarta_Sans',system-ui,sans-serif]"
>
	<!-- Bar atas versi HP -->
	<div
		class="md:hidden sticky top-0 z-40 flex items-center justify-between gap-3 px-4 h-16 bg-[#4a4643] text-[#f7f6f3]"
	>
		<div class="flex items-center gap-3">
			<div
				class="w-10 h-10 rounded-[14px] bg-[#ded9d1] text-[#4a4643] flex items-center justify-center"
			>
				<svg
					aria-hidden="true"
					width="20"
					height="20"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2.2"
					stroke-linecap="round"
					><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg
				>
			</div>
			<div class="flex flex-col">
				<span class="text-[16px] font-extrabold tracking-[-0.02em]">Prayer Time</span>
				<span class="text-[12px] font-semibold text-[#ded9d1]">Panel Takmir</span>
			</div>
		</div>
		<button
			type="button"
			aria-label={menuOpen ? 'Tutup menu' : 'Buka menu'}
			aria-expanded={menuOpen}
			aria-controls="menu-admin"
			onclick={() => (menuOpen = !menuOpen)}
			class="w-11 h-11 rounded-xl bg-transparent border-none text-[#f7f6f3] flex items-center justify-center"
		>
			<svg
				aria-hidden="true"
				width="22"
				height="22"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
			>
				{#if menuOpen}
					<path d="M18 6L6 18M6 6l12 12"></path>
				{:else}
					<path d="M4 7h16M4 12h16M4 17h16"></path>
				{/if}
			</svg>
		</button>
	</div>

	<nav
		id="menu-admin"
		aria-label="Menu admin"
		class="{menuOpen
			? 'flex'
			: 'hidden'} md:flex fixed inset-x-0 top-16 bottom-0 z-30 md:z-auto overflow-y-auto md:overflow-visible md:[flex:1_1_240px] md:min-h-screen md:sticky md:top-0 md:h-screen box-border px-4 py-6 bg-[#4a4643] text-[#f7f6f3] flex-col gap-7"
	>
		<div class="hidden md:flex items-center gap-3 px-2">
			<div
				class="w-10 h-10 rounded-[14px] bg-[#ded9d1] text-[#4a4643] flex items-center justify-center"
			>
				<svg
					aria-hidden="true"
					width="20"
					height="20"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2.2"
					stroke-linecap="round"
					><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg
				>
			</div>
			<div class="flex flex-col">
				<span class="text-[16px] font-extrabold tracking-[-0.02em]">Prayer Time</span>
				<span class="text-[12px] font-semibold text-[#ded9d1]">Panel Takmir</span>
			</div>
		</div>

		<div class="flex flex-col gap-1">
			<span class="text-[11px] font-bold uppercase tracking-[0.12em] text-[#ded9d1] px-3 pb-1.5"
				>Kelola layar</span
			>
			{#each navItems as nav (nav.href)}
				{#if isActive(nav.href)}
					<a
						href={nav.href}
						aria-current="page"
						class="flex items-center gap-3 h-11 px-3 rounded-xl bg-[#ded9d1] text-[#3a3533] text-[14px] font-extrabold no-underline"
					>
						<span class="w-2 h-2 rounded-full bg-[#4a4643]"></span>
						<span class="flex-1">{nav.label}</span>
						<span class="text-[12px] font-bold">{nav.count ?? ''}</span>
					</a>
				{:else}
					<a
						href={nav.href}
						class="flex items-center gap-3 h-11 px-3 rounded-xl bg-transparent text-[#f7f6f3] text-[14px] font-semibold no-underline hover:bg-white/5"
					>
						<span class="w-2 h-2 rounded-full border-[1.5px] border-[#ded9d1] box-border"></span>
						<span class="flex-1">{nav.label}</span>
						<span class="text-[12px] font-semibold text-[#ded9d1]">{nav.count ?? ''}</span>
					</a>
				{/if}
			{/each}
		</div>

		<div class="mt-auto flex flex-col gap-2">
			<div class="p-3.5 rounded-2xl bg-[#3a3533] flex flex-col gap-1.5">
				<span class="text-[11px] font-bold uppercase tracking-[0.12em] text-[#ded9d1]"
					>Di layar sekarang</span
				>
				<span class="text-[22px] font-extrabold tracking-[-0.02em]" data-testid="live-count"
					>{adminStats.live ?? '–'} konten</span
				>
				<span class="text-[12px] text-[#ded9d1]">bergantian di slide utama</span>
			</div>
			<a
				href="/login"
				onclick={handleLogout}
				class="flex items-center gap-2.5 h-11 px-3 rounded-xl text-[#f7f6f3] text-[14px] font-semibold no-underline hover:bg-white/5"
			>
				<svg
					aria-hidden="true"
					width="18"
					height="18"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"></path></svg
				>
				Keluar
			</a>
		</div>
	</nav>

	<main
		class="md:[flex:999_1_560px] min-w-0 box-border px-4 pt-6 pb-12 md:px-10 md:pt-8 md:pb-12 flex flex-col gap-6"
	>
		{@render children()}
	</main>
</div>

<style>
	:global(body) {
		background-color: #f7f6f3;
	}
</style>
