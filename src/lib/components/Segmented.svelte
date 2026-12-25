<script lang="ts" generics="T extends string">
	let {
		label,
		options,
		value,
		onchange
	}: { label: string; options: { value: T; label: string; lang?: string }[]; value: T; onchange: (value: T) => void } = $props();
</script>

<div class="segmented" role="group" aria-label={label}>
	{#each options as option (option.value)}
		<button type="button" lang={option.lang} aria-pressed={option.value === value} onclick={() => onchange(option.value)}>
			{option.label}
		</button>
	{/each}
</div>

<style>
	.segmented {
		display: flex;
		flex-wrap: wrap;
		gap: 2px;
		padding: 3px;
		border-radius: 12px;
		background: var(--fill);
	}
	button {
		flex: 1 1 auto;
		min-height: 38px;
		padding: 0 var(--segment-padding, 14px);
		border-radius: 9px;
		font-size: 14px;
		font-weight: 500;
		text-align: center;
		white-space: nowrap;
		color: var(--muted);
	}
	button[aria-pressed='true'] {
		background: var(--raised);
		color: var(--fg);
		/* The difference in background alone is too faint to tell what is selected */
		box-shadow: inset 0 0 0 1px var(--control);
	}
	:global(.dark) button[aria-pressed='true'] {
		background: #2b2b2b;
	}
</style>
