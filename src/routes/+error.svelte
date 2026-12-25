<script lang="ts">
	import { page } from '$app/state';
	import { m } from '#lib/paraglide/messages.js';
</script>

<svelte:head><title>Saldo</title></svelte:head>
<main>
	<h1 class="display">{page.status === 404 ? m.not_found() : m.something_wrong()}</h1>
	<a class="button" href="/">{m.to_overview()}</a>
</main>

<style>
	main {
		min-height: 100dvh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 20px;
		padding: 24px;
		text-align: center;
	}
</style>
