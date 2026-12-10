<script lang="ts">
	import { fade } from 'svelte/transition';

	interface Props {
		heading: string;
		body: string;
		confirmLabel?: string;
		busy?: boolean;
		onconfirm: () => void;
		oncancel: () => void;
	}

	let {
		heading,
		body,
		confirmLabel = 'Hapus',
		busy = false,
		onconfirm,
		oncancel
	}: Props = $props();
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && !busy && oncancel()} />

<!-- Dialog konfirmasi hapus, sesuai prototipe admin. -->
<div
	class="fixed inset-0 z-50 flex items-center justify-center p-6 bg-[rgba(58,53,51,0.45)]"
	transition:fade={{ duration: 120 }}
>
	<div
		role="alertdialog"
		aria-modal="true"
		aria-label={heading}
		class="w-[400px] max-w-full box-border p-7 rounded-[28px] bg-white flex flex-col gap-3.5 text-center items-center font-['Plus_Jakarta_Sans',system-ui,sans-serif]"
	>
		<div
			class="w-14 h-14 rounded-full bg-[#fbebeb] text-[#b33d3d] flex items-center justify-center"
		>
			<svg
				aria-hidden="true"
				width="24"
				height="24"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				stroke-linecap="round"
				stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"></path></svg
			>
		</div>
		<h2 class="m-0 text-[20px] font-extrabold text-[#3a3533]">{heading}</h2>
		<p class="m-0 text-[14px] leading-normal text-[#4a4643]">{body}</p>
		<div class="flex gap-2.5 w-full mt-1.5">
			<button
				type="button"
				onclick={oncancel}
				class="flex-1 h-12 border-[1.5px] border-[#e5e2dd] rounded-[14px] bg-white text-[14px] font-bold text-[#3a3533]"
				>Batal</button
			>
			<button
				type="button"
				onclick={onconfirm}
				disabled={busy}
				class="flex-1 h-12 border-none rounded-[14px] bg-[#b33d3d] text-[14px] font-bold text-white disabled:opacity-60"
				>{busy ? 'Menghapus...' : confirmLabel}</button
			>
		</div>
	</div>
</div>
