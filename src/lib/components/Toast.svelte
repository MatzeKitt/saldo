<script lang="ts">
	import { page } from '$app/state';
	import { app } from '#lib/client/app.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';

	/** An open panel hides the page from everyone, so a problem has to show inside of it. All else waits until it is closed. */
	let { inPanel = false }: { inPanel?: boolean } = $props();

	let region: HTMLElement;
	const toast = $derived((inPanel ? app.toast?.problem : !page.state.panel) ? app.toast : null);

	function act() {
		// The button disappears, and the focus with it
		(region.closest('dialog')?.querySelector('button') ?? document.getElementById('content'))?.focus({ preventScroll: true });
		if (toast?.undo) toast.undo();
		else app.toast = null;
	}
</script>

<div bind:this={region} class={['toasts', { raised: inPanel }]} role="status">
	{#if toast}
		{#key toast.id}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div class="toast" onmouseenter={() => app.holdToast()} onmouseleave={() => app.releaseToast()} onfocusin={() => app.holdToast()} onfocusout={() => app.releaseToast()}>
				<span>{toast.text}</span>
				<button type="button" onclick={act}>{toast.undo ? m.undo() : m.ok()}</button>
			</div>
		{/key}
	{/if}
</div>

<style>
	.toasts {
		position: fixed;
		z-index: 10;
		inset: auto 16px max(24px, env(safe-area-inset-bottom));
		display: flex;
		justify-content: center;
		pointer-events: none;
	}
	.toast {
		pointer-events: auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 52px;
		padding: 6px 8px 6px 18px;
		border-radius: 16px;
		background: var(--inverse);
		color: var(--inverse-fg);
		box-shadow: var(--shadow);
		font-size: 14px;
		line-height: 20px;
	}
	.toast button {
		flex: none;
		min-height: 40px;
		padding: 0 12px;
		border-radius: 10px;
		font-weight: 600;
	}
	.toast button:focus-visible {
		outline-color: var(--inverse-fg);
	}
	/* Above the save button */
	.raised {
		bottom: 96px;
	}
	@media (forced-colors: active) {
		.toast {
			border: 1px solid CanvasText;
		}
	}

	@media (max-width: 899px) {
		.toast {
			width: 100%;
			max-width: 480px;
		}
	}
</style>
