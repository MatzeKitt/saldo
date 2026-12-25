<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { flow, money, smartDate } from '#lib/client/format.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import { countedAmount, isComplete, shareOf } from '#lib/domain/report.ts';
	import type { Booking } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { missing } from '#lib/client/missing.ts';
	import TypeIcon from './TypeIcon.svelte';

	/** The source instead of the category, where it matters more. */
	let { bookings, bySource = false }: { bookings: Booking[]; bySource?: boolean } = $props();
</script>

<ul class="rows">
	{#each bookings as b (b.id)}
		{const category = $derived(b.categoryId ? app.byId.get(b.categoryId) : undefined)}
		{const share = $derived(shareOf(b, category))}
		{const area = $derived(app.areaOf(b))}
		<li>
			<button type="button" class="row" onclick={() => openPanel({ name: 'booking', id: b.id })}>
				<TypeIcon area={isComplete(b) ? area : undefined} />
				<span class="grow stack">
					<span class="strong clip">{b.title}</span>
					<span class="caption muted clip">{[smartDate(b.date), (bySource || !category) && app.sourceName(b.source) ? app.sourceName(b.source) : (category?.name ?? m.no_category())].join(', ')}</span>
				</span>
				<span class="end">
					{#if isComplete(b)}
						<span class="strong num nowrap">{flow(b.amount!, area)}</span>
						{#if share < 100}<span class="caption muted num nowrap">{m.part_counts({ share, amount: money(countedAmount(b.amount!, share)) })}</span>{/if}
					{:else}
						<span class="tag warn">{missing(b)}</span>
					{/if}
				</span>
			</button>
		</li>
	{/each}
</ul>
