<script lang="ts">
	import { OIDC_NAME } from '$app/env/public';
	import { page } from '$app/state';
	import Logo from '#lib/components/Logo.svelte';
	import { m } from '#lib/paraglide/messages.js';

	const problem = $derived(page.url.searchParams.get('error'));
</script>

<svelte:head><title>{m.sign_in()} – Saldo</title></svelte:head>
<main>
	<Logo size={64} />
	<h1>Saldo</h1>
	<p class="tagline muted">{m.tagline()}</p>
	{#if problem}
		<p class="problem" role="alert">{problem === 'unreachable' ? m.sign_in_unreachable({ provider: OIDC_NAME }) : m.sign_in_failed()}</p>
	{/if}
	<a class="button primary" href="/auth/login" rel="external">{m.sign_in_with({ provider: OIDC_NAME })}</a>
	<p class="caption muted hint">{m.sign_in_hint()}</p>
</main>

<style>
	main {
		min-height: 100dvh;
		max-width: 428px;
		margin: 0 auto;
		padding: 32px 24px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 14px;
		text-align: center;
	}
	h1 {
		margin-top: 10px;
		font: 400 42px/1.2 var(--display);
		letter-spacing: -0.015em;
	}
	.tagline {
		font-size: 17px;
		line-height: 26px;
		text-wrap: balance;
	}
	.hint {
		text-wrap: balance;
	}
	.problem {
		width: 100%;
		margin-top: 12px;
		padding: 12px 14px;
		border-radius: 12px;
		background: var(--danger-soft);
		color: var(--danger);
	}
	.button {
		width: 100%;
		min-height: 52px;
		margin-top: 22px;
	}
</style>
