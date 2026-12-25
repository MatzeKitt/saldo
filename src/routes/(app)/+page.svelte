<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { intervalNames, mediumDate, money, monthLetter } from '#lib/client/format.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import BookingList from '#lib/components/BookingList.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import TypeIcon from '#lib/components/TypeIcon.svelte';
	import { m } from '#lib/paraglide/messages.js';

	const r = $derived(app.report);
	const before = $derived(app.reports.find((x) => x.year === app.year - 1));
	const profitName = (value: number) => (value < 0 ? m.loss() : m.profit());
	const larger = $derived(Math.max(r.income, r.expense, 1));
	const sides = $derived([{ key: 'income', name: m.income(), value: r.income }, { key: 'expense', name: m.expenses(), value: r.expense }]);
	const top = $derived(Math.max(...r.months.flatMap((x) => [x.income, x.expense]), 1));
	const now = $derived(app.isCurrent ? new Date().getMonth() : -1);
	const forms = $derived([
		{ tab: 'euer', name: 'Anlage EÜR', value: r.profit, text: profitName(r.profit) },
		{ tab: 'assets', name: 'Anlage AVEÜR', value: r.depreciation, text: m.nav_depreciation() },
		{ tab: 'private', name: m.private_area(), value: r.private, text: m.private_for_return() }
	]);
	const empty = $derived(!app.bookings.length && !app.assets.length);
</script>

<PageHead title={empty ? m.welcome() : m.tax_year_x({ year: String(app.year) })} text={empty ? m.welcome_text() : app.open.length ? m.open_count({ count: app.open.length }) : m.all_sorted()}>
	{#snippet action()}
		<button type="button" class={['button primary', { wide: !empty }]} onclick={() => openPanel({ name: 'booking' })}><Icon name="plus" />{m.add_booking()}</button>
	{/snippet}
</PageHead>

{#if empty}
	<div class="start">
		<a class="button" href="/settings/import"><Icon name="import" size={18} />{m.import_title()}</a>
		<a class="button" href="/settings/connections"><Icon name="cloudok" size={18} />{m.connections_manage()}</a>
	</div>
{/if}

<div class="grid">
	<section class="card">
		<div class="title"><h2 class="subheading">{app.isCurrent ? m.balance() : m.balance_done({ year: String(app.year) })}</h2>{#if app.isCurrent}<span class="caption muted">{m.as_of_today()}</span>{/if}</div>
		<div class="figure">
			<span class="big num">{money(r.profit)}</span>
			<span class="muted num">{profitName(r.profit)}{#if before}<span>, {before.year}: {money(before.profit)}</span>{/if}</span>
		</div>
		<ul class="sides">
			{#each sides as s (s.key)}
				<li>
					<span class="cell"><i class="key" style:background="var(--{s.key})"></i><span class="grow">{s.name}</span><span class="num">{money(s.value)}</span></span>
					<i class="bar" style:width="{(Math.max(s.value, 0) / larger) * 100}%" style:background="var(--{s.key})"></i>
				</li>
			{/each}
		</ul>
	</section>
	<section class="card">
		<div class="title"><h2 class="subheading">{m.month_by_month()}</h2><a class="more" href="/statistics">{m.all_statistics()}</a></div>
		<div class="strip" role="img" aria-label={m.strip_label()}>
			{#each r.months as month, i (i)}
				<div>
					<span class="pair"><i style:height="{(Math.max(month.income, 0) / top) * 80}px" style:background="var(--income)"></i><i style:height="{(Math.max(month.expense, 0) / top) * 80}px" style:background="var(--expense)"></i></span>
					<span class={['letter', { now: i === now }]}>{monthLetter(`2026-${String(i + 1).padStart(2, '0')}-15`)}</span>
				</div>
			{/each}
		</div>
		<div class="legend"><span class="cell"><i class="key" style:background="var(--income)"></i>{m.income()}</span><span class="cell"><i class="key" style:background="var(--expense)"></i>{m.expenses_with_depreciation()}</span></div>
	</section>
</div>

<section class="card forms" aria-label={m.for_the_return()}>
	{#each forms as f (f.tab)}
		<a href="/tax?form={f.tab}">
			<span class="subheading title">{f.name}<span class="muted"><Icon name="chev" size={18} /></span></span>
			<span class="num mid">{money(f.value)}</span>
			<span class="caption muted">{f.text}</span>
		</a>
	{/each}
</section>

<div class="grid lists">
	<section>
		<div class="head"><h2 class="heading">{m.latest()}</h2>{#if app.log.length}<a class="more" href="/bookings">{m.all_bookings()}</a>{/if}</div>
		{#if app.log.length}<BookingList bookings={app.log.slice(0, 5)} />{:else}<p class="muted">{m.no_bookings()}</p>{/if}
	</section>
	<div class="stack side">
		{#if app.open.length}
			<section>
				<div class="head"><h2 class="heading">{m.to_review()}</h2><a class="more" href="/bookings?show=open">{m.all()}</a></div>
				<BookingList bookings={app.open.slice(0, 3)} bySource />
			</section>
		{/if}
		<section>
			<div class="head"><h2 class="heading">{m.coming_up()}</h2><a class="more" href="/recurring">{m.nav_recurring()}</a></div>
			{#if app.recurring.length}
				<ul class="rows">
					{#each app.recurring.slice(0, 3) as x (x.id)}
						<li>
							<button type="button" class="row" onclick={() => openPanel({ name: 'recurring', id: x.id })}>
								<TypeIcon area={app.byId.get(x.categoryId)?.area} icon="repeat" />
								<span class="grow stack"><span class="strong clip">{x.title}</span><span class="caption muted clip">{intervalNames[x.interval]()}, {mediumDate(x.next)}</span></span>
								<span class="strong num nowrap">{money(x.amount)}</span>
							</button>
						</li>
					{/each}
				</ul>
			{:else}<p class="muted">{m.nothing_coming()}</p>{/if}
		</section>
	</div>
</div>

<style>
	.start {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-bottom: 28px;
	}
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
	}
	.grid > .card {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding: 18px;
	}
	.title {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.figure {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 14px;
	}
	.big {
		font-size: 42px;
		line-height: 50px;
		font-weight: 500;
		letter-spacing: -0.02em;
		white-space: nowrap;
	}
	.sides {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.sides li {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.bar {
		height: 8px;
		min-width: 4px;
		border-radius: 4px;
	}
	.strip {
		display: flex;
		margin-top: auto;
	}
	.strip > div {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
	}
	.pair {
		display: flex;
		align-items: flex-end;
		justify-content: center;
		gap: 2px;
		width: 100%;
		height: 80px;
	}
	.pair i {
		width: 32%;
		max-width: 12px;
		min-height: 2px;
		border-radius: 3px 3px 0 0;
	}
	.letter {
		font-size: 12px;
		line-height: 16px;
		color: var(--muted);
	}
	.now {
		font-weight: 600;
		color: var(--fg);
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 20px;
	}
	.forms {
		display: flex;
		flex-direction: column;
		margin-top: 20px;
		overflow: hidden;
	}
	.forms a {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 16px 18px;
	}
	.forms a:hover {
		background: var(--fill);
	}
	.forms a:focus-visible {
		outline-offset: -2px;
		border-radius: 16px;
	}
	.forms a + a {
		border-top: 1px solid var(--border);
	}
	.mid {
		font-size: 24px;
		line-height: 32px;
		font-weight: 500;
	}
	.lists {
		margin-top: 28px;
	}
	.side {
		gap: 20px;
	}
	@media (min-width: 900px) {
		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.grid > .card {
			padding: 24px;
			gap: 20px;
		}
		.big {
			font-size: 48px;
			line-height: 56px;
		}
		.forms {
			flex-direction: row;
		}
		.forms a {
			padding: 18px 24px;
		}
		.forms a + a {
			border-top: 0;
			border-left: 1px solid var(--border);
		}
		.lists {
			gap: 44px;
			padding: 0 4px;
		}
	}
</style>
