<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import { FIELDS, fieldOf, lineOf, PRIVATE_FORMS } from '#lib/domain/forms.ts';
	import { AREAS, type Category } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	const titles = { income: m.euer_income(), expense: m.euer_expenses(), private: m.private_area() };
	const order = [...FIELDS.map((f) => f.key), ...PRIVATE_FORMS];
	const of = (area: Category['area']) => app.sorted.filter((c) => c.area === area).sort((a, b) => order.indexOf(a.target) - order.indexOf(b.target));
	const counts = $derived.by(() => {
		const out = new Map<string, number>();
		for (const b of app.log) out.set(b.categoryId!, (out.get(b.categoryId!) ?? 0) + 1);
		return out;
	});
</script>

<PageHead sub title={m.categories()} text={m.categories_text()}>
	{#snippet action()}<button type="button" class="button primary" onclick={() => openPanel({ name: 'category' })}><Icon name="plus" />{m.add_category()}</button>{/snippet}
</PageHead>

<div class="groups">
	{#each AREAS as area (area)}
		<section>
			<div class="head"><h2 class="heading">{titles[area]}</h2></div>
			<table class="table">
				<thead><tr><th scope="col" class="name">{m.category()}</th><th scope="col">{m.col_goes_to()}</th><th scope="col" class="wide">{m.col_counts()}</th><th scope="col" class="end wide">{m.col_bookings_year({ year: String(app.year) })}</th></tr></thead>
				<tbody>
					{#each of(area) as c (c.id)}
						<tr>
							<th scope="row"><span class="cell"><i class="key" style:background="var(--{area})"></i><button type="button" class="strong opens" onclick={() => openPanel({ name: 'category', id: c.id })}>{c.name}</button></span></th>
							<td class="muted" lang="de">{area === 'private' ? c.target : `${m.line({ line: String(lineOf(c.target, app.year)) })}, ${fieldOf(c.target)?.label}`}</td>
							<td class="wide">{#if c.share < 100}<span class="tag">{c.share} %</span>{:else}<span class="muted">{m.in_full()}</span>{/if}</td>
							<td class="num end wide">{counts.get(c.id) ?? 0}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</section>
	{/each}
</div>

<style>
	.groups {
		display: flex;
		flex-direction: column;
		gap: 24px;
	}
	.name {
		width: 34%;
	}
	@media (max-width: 899px) {
		.name {
			width: 48%;
		}
		.table :is(th, td) {
			padding-inline: 4px;
			hyphens: auto;
			overflow-wrap: anywhere;
		}
	}
</style>
