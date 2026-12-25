<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { money } from '#lib/client/format.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';

	let { onclose }: { onclose: () => void } = $props();
</script>

<ul>
	{#each app.reports as r (r.year)}
		<li>
			<button
				type="button"
				aria-pressed={r.year === app.year}
				onclick={() => {
					app.chooseYear(r.year);
					onclose();
				}}
			>
				<span class="grow stack"><span class="strong num">{r.year}</span><span class="caption muted">{m.log_count({ count: r.count })}</span></span>
				<span class="num">{money(r.profit)}</span>
				<span class="check">{#if r.year === app.year}<Icon name="check" />{/if}</span>
			</button>
		</li>
	{/each}
</ul>

<style>
	ul {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	button {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 60px;
		padding: 8px 14px;
		border-radius: 12px;
	}
	button:hover {
		background: var(--fill);
	}
	button[aria-pressed='true'] {
		background: var(--selected);
		box-shadow: inset 0 0 0 1px var(--control);
	}
	.check {
		width: 20px;
	}
</style>
