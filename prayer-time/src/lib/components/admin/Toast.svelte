<script lang="ts">
	import { fade } from 'svelte/transition';

	let { message }: { message: string } = $props();
</script>

{#if message}
	<div
		role="status"
		class="fixed left-1/2 bottom-7 -translate-x-1/2 z-[60] flex items-center gap-2.5 px-[18px] py-3 rounded-full bg-[#3a3533] text-white text-[14px] font-semibold shadow-[0_25px_50px_-12px_rgba(0,0,0,0.35)] font-['Plus_Jakarta_Sans',system-ui,sans-serif]"
		transition:fade={{ duration: 150 }}
	>
		<svg
			aria-hidden="true"
			width="16"
			height="16"
			viewBox="0 0 24 24"
			fill="none"
			stroke="#86efac"
			stroke-width="2.5"
			stroke-linecap="round"
			stroke-linejoin="round"><path d="M20 6L9 17l-5-5"></path></svg
		>
		{message}
	</div>
{/if}
