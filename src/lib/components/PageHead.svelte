<script lang="ts">
	import type { Snippet } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';

	/** Pages below the settings lead back to them. */
	let { title, text, action, sub = false }: { title: string; text?: string; action?: Snippet; sub?: boolean } = $props();
</script>

<svelte:head><title>{title} – Saldo</title></svelte:head>
<header>
	<div>
		{#if sub}<a class="back" href="/settings"><Icon name="left" size={18} />{m.nav_settings()}</a>{/if}
		<h1>{title}</h1>
		{#if text}<p class="muted">{text}</p>{/if}
	</div>
	{@render action?.()}
</header>

<style>
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 14px 16px;
		margin-bottom: 22px;
	}
	h1 {
		font: 400 30px/38px var(--display);
		letter-spacing: -0.015em;
	}
	p {
		margin-top: 2px;
	}
	.back {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 32px;
		margin: -8px 0 2px -4px;
		font-size: 14px;
		font-weight: 500;
		color: var(--muted);
	}
	@media (min-width: 900px) {
		header {
			margin-bottom: 28px;
		}
		h1 {
			font-size: 34px;
			line-height: 42px;
		}
	}
</style>
