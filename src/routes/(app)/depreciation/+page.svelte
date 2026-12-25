<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { app } from '#lib/client/app.svelte.ts';
	import { axisMoney, mediumDate, money, number } from '#lib/client/format.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import ColumnChart from '#lib/components/ColumnChart.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import TypeIcon from '#lib/components/TypeIcon.svelte';
	import { assetYear, basis, isLowValue, schedule } from '#lib/domain/assets.ts';
	import { ASSET_GROUP_LABELS, lineOf } from '#lib/domain/forms.ts';
	import { axisTicks } from '#lib/domain/numbers.ts';
	import { depreciationByYear } from '#lib/domain/report.ts';
	import { m } from '#lib/paraglide/messages.js';

	const wide = new MediaQuery('min-width: 700px');
	const list = $derived(app.assets.map((a) => ({ a, y: assetYear(a, app.year) })).filter(({ y }) => y.present));
	const register = $derived(list.filter(({ a }) => !isLowValue(a)));
	const atOnce = $derived(list.filter(({ a, y }) => isLowValue(a) && y.added));
	const years = $derived([...depreciationByYear(app.assets)]);
	const total = (pick: (x: (typeof list)[number]) => number) => register.reduce((sum, x) => sum + pick(x), 0);
</script>

<PageHead title={m.nav_depreciation()} text={m.depreciation_text()}>
	{#snippet action()}<button type="button" class="button primary" onclick={() => openPanel({ name: 'booking', type: 'asset' })}><Icon name="plus" />{m.add_asset()}</button>{/snippet}
</PageHead>

{#if years.length}
	<section class="card">
		<div class="title">
			<div><h2 class="subheading">{m.depreciation_year({ year: String(app.year) })}</h2><p class="big num">{money(app.report.depreciation)}</p></div>
			<p class="caption muted">{m.planned_until({ year: String(years.at(-1)![0]) })}</p>
		</div>
		<ColumnChart
			label={m.nav_depreciation()}
			height={170}
			ticks={axisTicks(0, Math.max(...years.map(([, v]) => v), 10_000), 3)}
			tickLabel={axisMoney}
			columns={years.map(([y, v]) => ({ key: String(y), label: wide.current ? String(y) : String(y).slice(2), title: String(y), strong: y === app.year, value: wide.current ? number(Math.round(v / 100)) : undefined, parts: [{ name: m.nav_depreciation(), color: y === app.year ? 'var(--expense)' : 'var(--bar)', value: v, text: money(v) }] }))}
		/>
	</section>
{/if}

<section>
	<div class="head"><h2 class="heading">{m.register()}</h2><a class="more" href="/tax?form=assets">Anlage AVEÜR</a></div>
	{#if register.length}
		<!-- Focusable, so the arrow keys can scroll it -->
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div class="scroll wide" role="region" aria-label={m.register()} tabindex="0">
			<table class="table">
				<thead><tr><th scope="col">{m.col_asset()}</th><th scope="col">{m.bought_on()}</th><th scope="col" class="end">{m.cost()}</th><th scope="col">{m.period()}</th><th scope="col" class="end">AfA {app.year}</th><th scope="col" class="end">{m.book_value()}</th></tr></thead>
				<tbody>
					{#each register as { a, y } (a.id)}
						<tr>
							<th scope="row"><span class="cell"><TypeIcon area="expense" icon="asset" /><span class="stack"><button type="button" class="strong opens" onclick={() => openPanel({ name: 'asset', id: a.id })}>{a.title}</button><span class="caption muted">{ASSET_GROUP_LABELS[a.group]}</span></span></span></th>
							<td class="muted nowrap">{mediumDate(a.date)}</td>
							<td class="num end nowrap">{money(basis(a))}{#if a.share < 100}<span class="caption muted below">{m.share_of({ share: a.share, amount: money(a.cost) })}</span>{/if}</td>
							<td class="nowrap">{m.years_count({ count: a.years })}<span class="caption muted below">{a.disposed ? m.left_on({ date: mediumDate(a.disposed) }) : m.until_year({ year: String([...schedule(a).years.keys()].at(-1)) })}</span></td>
							<td class="num end strong nowrap">{money(y.depreciation)}</td>
							<td class="num end nowrap">{money(y.end)}</td>
						</tr>
					{/each}
				</tbody>
				<tfoot><tr><th scope="row">{m.total()}</th><td></td><td class="num end nowrap">{money(total((x) => basis(x.a)))}</td><td></td><td class="num end nowrap">{money(total((x) => x.y.depreciation))}</td><td class="num end nowrap">{money(total((x) => x.y.end))}</td></tr></tfoot>
			</table>
		</div>
		<ul class="rows narrow">
			{#each register as { a, y } (a.id)}
				<li>
					<button type="button" class="row" onclick={() => openPanel({ name: 'asset', id: a.id })}>
						<TypeIcon area="expense" icon="asset" />
						<span class="grow stack"><span class="strong clip">{a.title}</span><span class="caption muted clip">{a.disposed ? m.left_on({ date: mediumDate(a.disposed) }) : `${m.years_count({ count: a.years })}, ${m.until_year({ year: String([...schedule(a).years.keys()].at(-1)) })}`}</span></span>
						<span class="end"><span class="strong num nowrap">{money(y.depreciation)}</span><span class="caption muted num nowrap">{m.book_value_x({ amount: money(y.end) })}</span></span>
					</button>
				</li>
			{/each}
		</ul>
	{:else}<p class="muted">{m.no_assets()}</p>{/if}
</section>

{#if atOnce.length}
	<section class="once">
		<div class="head"><h2 class="heading">{m.at_once()}</h2></div>
		<p class="muted">{m.at_once_text({ line: String(lineOf('132', app.year)) })}</p>
		<ul class="rows">
			{#each atOnce as { a } (a.id)}
				<li><button type="button" class="row" onclick={() => openPanel({ name: 'asset', id: a.id })}><TypeIcon area="expense" icon="asset" /><span class="grow stack"><span class="strong clip">{a.title}</span><span class="caption muted">{mediumDate(a.date)}</span></span><span class="end"><span class="strong num">{money(basis(a))}</span>{#if a.share < 100}<span class="caption muted num">{m.share_of({ share: a.share, amount: money(a.cost) })}</span>{/if}</span></button></li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	.card {
		display: flex;
		flex-direction: column;
		gap: 22px;
		padding: 18px;
		margin-bottom: 28px;
	}
	.title {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: space-between;
		gap: 4px 20px;
	}
	.big {
		font-size: 40px;
		line-height: 48px;
		font-weight: 500;
		letter-spacing: -0.02em;
	}
	.table {
		min-width: 760px;
	}
	.below {
		display: block;
	}
	.once {
		margin-top: 28px;
	}
	.once ul {
		max-width: 520px;
	}
	@media (min-width: 900px) {
		.card {
			padding: 24px;
		}
	}
</style>
