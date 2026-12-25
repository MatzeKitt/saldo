<script lang="ts">
	import '../app.css';
	import '#lib/client/locale.ts';
	import '#lib/client/theme.svelte.ts';
	import { getLocale } from '#lib/paraglide/runtime.js';

	let { children } = $props();
	document.documentElement.lang = getLocale();
</script>

{@render children()}
