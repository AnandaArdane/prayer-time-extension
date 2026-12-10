<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { getCookie } from '$lib/utils';

	let email = $state('');
	let password = $state('');
	let isLoading = $state(false);
	let errorMessage = $state('');

	onMount(() => {
		if (getCookie('jwt')) goto('/admin/contents');
	});

	async function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		if (isLoading) return;
		errorMessage = '';
		if (!email.trim() || !password) {
			errorMessage = 'Isi email dan kata sandi.';
			return;
		}
		isLoading = true;
		try {
			const response = await fetch('/api/auth/login', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ email: email.trim(), password })
			});

			if (response.ok) {
				const data = await response.json();
				const expires = new Date();
				expires.setDate(expires.getDate() + 1);
				document.cookie = `jwt=${data.token}; expires=${expires.toUTCString()}; path=/; SameSite=Strict`;
				await goto('/admin/contents');
				return;
			}
			errorMessage =
				response.status === 401
					? 'Email atau kata sandi salah.'
					: response.status === 400
						? 'Isi email dan kata sandi.'
						: 'Server sedang bermasalah. Coba lagi sebentar lagi.';
		} catch (err) {
			console.error('Login error:', err);
			errorMessage = 'Gagal terhubung ke server.';
		}
		isLoading = false;
	}

	const inputClass =
		'box-border w-full h-12 px-3.5 rounded-xl border-[1.5px] border-[#e5e2dd] bg-white text-[15px] text-[#3a3533] placeholder:text-[#757575] outline-none focus:border-[#4a4643]';
</script>

<svelte:head>
	<title>Masuk ke panel takmir</title>
</svelte:head>

<div
	class="min-h-screen leading-[normal] flex flex-wrap bg-[#f7f6f3] text-[#3a3533] font-['Plus_Jakarta_Sans',system-ui,sans-serif]"
>
	<section
		class="flex-[1_1_420px] box-border p-6 sm:p-12 bg-[#4a4643] text-[#f7f6f3] flex flex-col justify-between gap-8 sm:gap-12 relative overflow-hidden"
	>
		<div class="flex items-center gap-3">
			<div
				class="w-11 h-11 rounded-[14px] bg-[#ded9d1] text-[#4a4643] flex items-center justify-center"
			>
				<svg
					aria-hidden="true"
					width="22"
					height="22"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2.2"
					stroke-linecap="round"
					><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg
				>
			</div>
			<span class="text-[18px] font-extrabold tracking-[-0.02em]">Prayer Time</span>
		</div>
		<div class="flex flex-col gap-4 max-w-[420px] relative z-[1]">
			<h1 class="m-0 text-[32px] sm:text-[44px] leading-[1.05] font-extrabold tracking-[-0.03em]">
				Kelola layar masjid dari satu tempat.
			</h1>
			<p class="m-0 text-[16px] leading-[1.6] text-[#ded9d1]">
				Atur konten slide, jadwal tayang, dan kajian yang tampil untuk jamaah.
			</p>
		</div>
		<div aria-hidden="true" class="absolute -right-10 -bottom-10 flex gap-4 items-end">
			<div class="w-[72px] h-[200px] rounded-t-[36px] bg-[#5e564d]"></div>
			<div class="w-[72px] h-[260px] rounded-t-[36px] bg-[#6d655c]"></div>
			<div class="w-[72px] h-[180px] rounded-t-[36px] bg-[#5e564d]"></div>
		</div>
		<span class="text-[13px] text-[#ded9d1] relative z-[1]">Khusus pengurus masjid.</span>
	</section>

	<section class="flex-[1_1_420px] box-border p-6 sm:p-12 flex items-center justify-center">
		<form onsubmit={handleSubmit} novalidate class="w-full max-w-[380px] flex flex-col gap-5">
			<div class="flex flex-col gap-1.5">
				<h2 class="m-0 text-[28px] font-extrabold tracking-[-0.02em]">Masuk</h2>
				<p class="m-0 text-[14px] text-[#4a4643]">Gunakan akun takmir yang terdaftar.</p>
			</div>
			<div class="flex flex-col gap-2">
				<label for="email" class="text-[13px] font-bold">Email</label>
				<input
					id="email"
					type="email"
					autocomplete="username"
					placeholder="nama@masjid.id"
					bind:value={email}
					class={inputClass}
				/>
			</div>
			<div class="flex flex-col gap-2">
				<label for="sandi" class="text-[13px] font-bold">Kata sandi</label>
				<input
					id="sandi"
					type="password"
					autocomplete="current-password"
					placeholder="••••••••"
					bind:value={password}
					class={inputClass}
				/>
			</div>
			{#if errorMessage}
				<p
					role="alert"
					class="m-0 px-3.5 py-3 rounded-xl bg-[#fbebeb] text-[13px] font-bold text-[#9b2c2c]"
				>
					{errorMessage}
				</p>
			{/if}
			<button
				type="submit"
				disabled={isLoading}
				class="flex items-center justify-center gap-2 h-[50px] border-none rounded-[14px] bg-[#4a4643] text-white text-[15px] font-bold disabled:opacity-70"
			>
				{#if isLoading}
					<span
						aria-hidden="true"
						class="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin"
					></span>
					Memeriksa...
				{:else}
					Masuk ke panel
				{/if}
			</button>
			<a
				href="/"
				class="text-[13px] font-semibold text-center text-[#4a4643] underline hover:text-[#3a3533]"
				>Kembali ke layar jadwal</a
			>
		</form>
	</section>
</div>
