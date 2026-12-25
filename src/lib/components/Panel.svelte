<script module lang="ts">
	/** Outlives the panel, because one panel can take the place of another. */
	let opener: HTMLElement | null = null;
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';
	import Toast from './Toast.svelte';

	let {
		title,
		variant = 'side',
		onclose,
		children
	}: { title: string; variant?: 'side' | 'sheet' | 'menu'; onclose: () => void; children: Snippet } = $props();

	let dialog: HTMLDialogElement;

	$effect(() => {
		const from = document.activeElement;
		if (from instanceof HTMLElement && from !== document.body && !from.closest('dialog')) opener = from;
		dialog.showModal();
		return () => {
			dialog.close();
			// The browser only gives the focus back if the dialog is still on the page, which it isn't anymore
			const target = opener?.isConnected && opener.checkVisibility() ? opener : document.getElementById('content');
			target?.focus({ preventScroll: true });
		};
	});
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
	bind:this={dialog}
	class={variant}
	aria-labelledby="panel-title"
	oncancel={(e) => {
		e.preventDefault();
		onclose();
	}}
	onclick={(e) => {
		if (e.target === dialog) onclose();
	}}
>
	<div class="content">
		<header>
			<h2 id="panel-title" class={variant === 'menu' ? 'subheading' : 'display'}>{title}</h2>
			<button type="button" class="icon-button" aria-label={m.close()} onclick={onclose}><Icon name="x" size={22} /></button>
		</header>
		{@render children()}
	</div>
	<Toast inPanel />
</dialog>

<style>
	dialog {
		position: fixed;
		inset: 0;
		width: 100%;
		height: 100dvh;
		max-width: none;
		max-height: none;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		overflow: hidden;
	}
	dialog::backdrop {
		background: var(--scrim);
	}
	.content {
		display: flex;
		flex-direction: column;
		gap: 18px;
		height: 100%;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: max(16px, env(safe-area-inset-top)) 20px max(28px, env(safe-area-inset-bottom));
		background: var(--raised);
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	header .icon-button {
		margin-right: -10px;
	}
	.menu .content {
		width: 318px;
		max-width: calc(100% - 48px);
		margin-left: auto;
		background: var(--sidebar);
		box-shadow: var(--shadow);
	}
	.menu header .icon-button {
		margin-right: 0;
		background: var(--canvas);
		box-shadow: inset 0 0 0 1px var(--border);
	}
	.sheet .content {
		position: absolute;
		inset: auto 0 0;
		height: auto;
		max-height: calc(100% - 60px);
		border-radius: 24px 24px 0 0;
		padding-top: 22px;
	}

	@media (min-width: 900px) {
		.side .content {
			width: 480px;
			margin-left: auto;
			padding: 28px;
			box-shadow: var(--shadow);
		}
		.sheet .content {
			inset: 50% auto auto 50%;
			translate: -50% -50%;
			width: 480px;
			border-radius: 20px;
			padding: 28px;
			box-shadow: var(--shadow);
		}
	}

	@media (forced-colors: active) {
		.content {
			border: 1px solid CanvasText;
		}
	}

	@media (prefers-reduced-motion: no-preference) {
		dialog::backdrop {
			animation: fade 0.2s;
		}
		.content {
			animation: slide 0.28s cubic-bezier(0.2, 0, 0, 1);
		}
		.sheet .content {
			animation-name: rise;
		}
	}
	@keyframes fade {
		from { opacity: 0; }
	}
	@keyframes slide {
		from { transform: translateX(32px); opacity: 0; }
	}
	@keyframes rise {
		from { transform: translateY(32px); opacity: 0; }
	}
</style>
