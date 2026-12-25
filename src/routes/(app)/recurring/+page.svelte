<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { areaNames, intervalNames, mediumDate, money } from '#lib/client/format.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import TypeIcon from '#lib/components/TypeIcon.svelte';
	import type { Area } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	const TIMES = { monthly: 12, quarterly: 4, halfyearly: 2, yearly: 1 };
	const columns: Area[][] = [['expense'], ['income', 'private']];
	const of = (area: Area) => app.recurring.filter((r) => app.byId.get(r.categoryId)?.area === area);
</script>

<PageHead title={m.nav_recurring()} text={m.recurring_text()}>
	{#snippet action()}<button type="button" class="button primary" onclick={() => openPanel({ name: 'booking', repeat: true })}><Icon name="plus" />{m.add_recurring()}</button>{/snippet}
</PageHead>

<div class="grid">
	{#each columns as areas, i (i)}
		<div class="stack">
			{#each areas as area (area)}
				{const list = $derived(of(area))}
				<section>
					<div class="head"><h2 class="heading">{areaNames[area]()}</h2>{#if list.length}<span class="caption muted num">{m.per_year({ amount: money(list.reduce((a, r) => a + r.amount * TIMES[r.interval], 0)) })}</span>{/if}</div>
					{#if list.length}
						<ul class="rows">
							{#each list as r (r.id)}
								<li>
									<button type="button" class="row" onclick={() => openPanel({ name: 'recurring', id: r.id })}>
										<TypeIcon {area} icon="repeat" />
										<span class="grow stack"><span class="strong clip">{r.title}</span><span class="caption muted">{m.next_on({ interval: intervalNames[r.interval](), date: mediumDate(r.next) })}</span></span>
										<span class="end"><span class="strong num nowrap">{money(r.amount)}</span><span class="caption muted wide">{app.byId.get(r.categoryId)?.name}</span></span>
									</button>
								</li>
							{/each}
						</ul>
					{:else}<p class="muted">{m.no_recurring()}</p>{/if}
				</section>
			{/each}
		</div>
	{/each}
</div>

<style>
	.grid {
		display: grid;
		gap: 32px;
	}
	.stack:not(.grow) {
		gap: 32px;
	}
	.grid > .stack {
		min-width: 0;
	}
	@media (min-width: 900px) {
		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 40px 56px;
			align-items: start;
		}
	}
</style>
