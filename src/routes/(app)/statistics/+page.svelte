<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { app } from '#lib/client/app.svelte.ts';
	import { axisMoney, money, monthLetter, monthShort, monthYear } from '#lib/client/format.ts';
	import ColumnChart from '#lib/components/ColumnChart.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LineChart from '#lib/components/LineChart.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import Segmented from '#lib/components/Segmented.svelte';
	import { axisTicks } from '#lib/domain/numbers.ts';
	import type { Area } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	const wide = new MediaQuery('min-width: 700px');
	let view = $state<'month' | 'year'>('month');
	let hidden = $state<Area[]>(['private']);
	let table = $state(false);

	const r = $derived(app.report);
	const monthly = $derived(view === 'month');
	/** Months that are still to come say nothing yet, unless something is already booked. */
	const last = $derived(Math.max(app.isCurrent ? new Date().getMonth() : 11, r.months.findLastIndex((x) => x.income || x.expense || x.private)));
	const periods = $derived(
		monthly
			? r.months.map((x, i) => {
					const day = `${r.year}-${String(i + 1).padStart(2, '0')}-15`;
					return { key: day, label: wide.current ? monthShort(day) : monthLetter(day), title: monthYear(day), known: i <= last, ...x };
				})
			: app.reports.toReversed().map((x) => ({ key: String(x.year), label: String(x.year), title: String(x.year), known: true, income: x.income, expense: x.expense, private: x.private }))
	);
	const types = $derived(
		(['income', 'expense', 'private'] as const).map((type) => ({ type, name: { income: m.income(), expense: m.expenses(), private: m.private_area() }[type], color: `var(--${type})`, on: !hidden.includes(type) }))
	);
	const visible = $derived(types.filter((t) => t.on));
	const known = $derived(periods.filter((p) => p.known));
	const profit = $derived(known.reduce((a, p) => a + p.income - p.expense, 0));

	const line = $derived.by(() => {
		let sum = 0;
		return periods.map((p) => ({ key: p.key, label: p.label, title: p.title, value: !p.known ? null : monthly ? (sum += p.income - p.expense) : p.income - p.expense }));
	});
	const lineValues = $derived(line.flatMap((p) => (p.value === null ? [] : [p.value])));

	const byAmount = (list: { id: string; name: string; value: number }[]) => list.filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
	const byCategory = (area: Area) => app.categories.filter((c) => c.area === area).map((c) => ({ id: c.id, name: c.name, value: r.byCategory.get(c.id) ?? 0 }));
	const income = $derived(byAmount(byCategory('income')));
	const lowValue = $derived((r.fields.get('132')?.amount ?? 0) - app.categories.filter((c) => c.target === '132').reduce((a, c) => a + (r.byCategory.get(c.id) ?? 0), 0));
	const expenses = $derived(byAmount([...byCategory('expense'), { id: 'assets', name: m.nav_depreciation(), value: r.depreciation }, { id: 'low', name: m.at_once(), value: lowValue }, { id: 'left', name: m.what_left(), value: r.fields.get('135')?.amount ?? 0 }]));
	const shops = $derived(byAmount(app.connections.filter((c) => c.type === 'woocommerce').map((c) => ({ id: c.id, name: c.name, value: r.incomeBySource.get(c.id) ?? 0 }))));

	const toggle = (type: Area) => {
		if (hidden.includes(type)) hidden = hidden.filter((t) => t !== type);
		else if (visible.length > 1) hidden = [...hidden, type];
	};
	const at = $derived(app.years.indexOf(app.year));
</script>

{#snippet bars(list: { id: string; name: string; value: number }[])}
	<ul class="bars">
		{#each list as x (x.id)}<li><span class="name clip" title={x.name}>{x.name}</span><span class="track"><i style:width="calc((100% - 96px) * {x.value / list[0].value})"></i><span class="caption num nowrap">{money(x.value)}</span></span></li>{/each}
	</ul>
{/snippet}

<PageHead title={m.nav_statistics()} text={m.statistics_text()} />

<div class="tools">
	<div class="interval"><Segmented label={m.interval()} value={view} onchange={(v) => (view = v)} options={[{ value: 'month' as const, label: m.by_month() }, { value: 'year' as const, label: m.by_year() }]} /></div>
	{#if monthly}
		<div class="year">
			<button type="button" class="icon-button" aria-label={m.previous_year()} aria-disabled={at >= app.years.length - 1} onclick={() => at < app.years.length - 1 && app.chooseYear(app.year - 1)}><Icon name="left" /></button>
			<span class="num" aria-live="polite">{app.year}</span>
			<button type="button" class="icon-button" aria-label={m.next_year()} aria-disabled={at <= 0} onclick={() => at > 0 && app.chooseYear(app.year + 1)}><Icon name="chev" /></button>
		</div>
	{/if}
	<div class="types" role="group" aria-label={m.kind()}>
		{#each types as t (t.type)}<button type="button" aria-pressed={t.on} aria-disabled={t.on && visible.length === 1} onclick={() => toggle(t.type)}><i class="key" style:background={t.color}></i>{t.name}</button>{/each}
	</div>
	<button type="button" class="button table-toggle" onclick={() => (table = !table)}><Icon name={table ? 'chart' : 'table'} size={18} />{table ? m.show_charts() : m.show_table()}</button>
</div>

{#if table}
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div class="card scroll" role="region" aria-label={m.nav_statistics()} tabindex="0">
		<table class="table">
			<thead><tr><th scope="col">{m.interval()}</th><th scope="col" class="end">{m.income()}</th><th scope="col" class="end">{m.expenses()}</th><th scope="col" class="end">{m.profit()}</th><th scope="col" class="end">{m.private_area()}</th></tr></thead>
			<tbody>{#each known.toReversed() as p (p.key)}<tr><th scope="row" class="strong">{p.title}</th><td class="num end nowrap">{money(p.income)}</td><td class="num end nowrap">{money(p.expense)}</td><td class="num end strong nowrap">{money(p.income - p.expense)}</td><td class="num end nowrap">{money(p.private)}</td></tr>{/each}</tbody>
		</table>
	</div>
{:else}
	<div class="charts">
		<section class="card full">
			<div class="title"><div><h2 class="subheading">{profit < 0 ? m.loss() : m.profit()}</h2><p class="big num">{money(profit)}</p></div><p class="caption muted num">{(monthly ? m.average_month : m.per_year)({ amount: money(Math.round(profit / Math.max(known.length, 1))) })}</p></div>
			<ColumnChart
				label={m.income_and_expenses()}
				height={wide.current ? 240 : 190}
				ticks={axisTicks(0, Math.max(...periods.flatMap((p) => visible.map((t) => p[t.type])), 10_000), 4)}
				tickLabel={axisMoney}
				columns={periods.map((p) => ({ key: p.key, label: p.label, title: p.title, parts: visible.map((t) => ({ name: t.name, color: t.color, value: p[t.type], text: money(p[t.type]) })), total: { name: p.income - p.expense < 0 ? m.loss() : m.profit(), text: money(p.income - p.expense) } }))}
			/>
		</section>
		<section class="card">
			<div class="title"><div><h2 class="subheading">{monthly ? m.profit_since() : m.profit_by_year()}</h2><p class="mid num">{money(lineValues.at(-1) ?? 0)}</p></div><p class="caption muted">{monthly ? m.income_minus_expenses() : m.from_to({ from: periods[0].title, to: periods.at(-1)!.title })}</p></div>
			<LineChart label={monthly ? m.profit_since() : m.profit_by_year()} height={160} ticks={axisTicks(Math.min(0, ...lineValues), Math.max(10_000, ...lineValues), 3)} tickLabel={axisMoney} points={line.map((p) => ({ ...p, text: p.value === null ? '–' : money(p.value) }))} />
		</section>
		<section class="card">
			<div><h2 class="subheading">{m.income_by_category()}</h2><p class="caption muted">{m.year_x({ year: String(app.year) })}</p></div>
			{#if income.length}{@render bars(income)}{:else}<p class="muted">{m.no_bookings()}</p>{/if}
			{#if shops.length}<h2 class="subheading">{m.income_by_shop()}</h2>{@render bars(shops)}{/if}
		</section>
		<section class="card full">
			<div><h2 class="subheading">{m.expenses_by_category()}</h2><p class="caption muted">{m.year_x_counted({ year: String(app.year) })}</p></div>
			{#if expenses.length}<div class="roomy">{@render bars(expenses)}</div>{:else}<p class="muted">{m.no_bookings()}</p>{/if}
		</section>
	</div>
{/if}

<style>
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px 16px;
		margin-bottom: 20px;
	}
	.interval {
		flex: 1 1 170px;
	}
	.year {
		display: flex;
		align-items: center;
	}
	.year span {
		min-width: 44px;
		text-align: center;
		font-weight: 600;
	}
	.types {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.types button {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 0 13px;
		border-radius: 12px;
		box-shadow: inset 0 0 0 1px var(--border);
		font-size: 14px;
		font-weight: 500;
	}
	.types button[aria-pressed='false'] {
		color: var(--muted);
		text-decoration: line-through;
	}
	.types button[aria-pressed='false'] i {
		opacity: 0.35;
	}
	.table-toggle {
		margin-left: auto;
		font-size: 14px;
	}
	.charts {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding: 18px;
	}
	.card.scroll {
		display: block;
		padding: 8px 12px;
	}
	.table {
		min-width: 640px;
	}
	.table tbody tr:last-child > * {
		border-bottom: 0;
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
	.mid {
		font-size: 24px;
		line-height: 32px;
		font-weight: 500;
	}
	.bars {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.bars li {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.name {
		flex: 0 0 130px;
	}
	.track {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.track i {
		flex: none;
		min-width: 3px;
		height: 14px;
		border-radius: 0 4px 4px 0;
		background: var(--fg);
	}
	@media (min-width: 900px) {
		.interval {
			flex: 0 1 auto;
		}
		.charts {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.full {
			grid-column: 1 / -1;
		}
		.card:not(.scroll) {
			padding: 24px;
		}
		.roomy .name {
			flex-basis: 230px;
		}
	}
</style>
