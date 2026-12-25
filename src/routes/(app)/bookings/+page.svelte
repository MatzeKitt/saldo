<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { tick } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { app } from '#lib/client/app.svelte.ts';
	import { flow, mediumDate, money, monthYear } from '#lib/client/format.ts';
	import { missing } from '#lib/client/missing.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import BookingList from '#lib/components/BookingList.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import TypeIcon from '#lib/components/TypeIcon.svelte';
	import { lineOf } from '#lib/domain/forms.ts';
	import { countedAmount, isComplete, shareOf } from '#lib/domain/report.ts';
	import type { Booking, Category } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	const STEP = 60;
	const wide = new MediaQuery('min-width: 900px');
	const KINDS = ['all', 'income', 'expense', 'private', 'open'] as const;

	let query = $state('');
	let limit = $state(STEP);
	let list = $state<HTMLElement>();

	/** On the phone, the chosen filter may be out of sight. */
	const reveal = (button: HTMLElement) => {
		if (button.ariaPressed === 'true') button.parentElement!.scrollLeft = button.offsetLeft - 20;
	};

	const kind = $derived(KINDS.find((k) => k === page.url.searchParams.get('show')) ?? 'all');
	const names = $derived({ all: m.all(), income: m.income(), expense: m.expenses(), private: m.private_area(), open: m.to_review_count({ count: app.open.length }) });

	const categoryOf = (b: Booking): Category | undefined => (b.categoryId ? app.byId.get(b.categoryId) : undefined);
	const counts = (b: Booking) => countedAmount(b.amount ?? 0, shareOf(b, categoryOf(b)));
	const badge = (b: Booking) => app.sourceName(b.source) || (b.recurringId ? m.nav_recurring() : '');

	const matches = $derived.by(() => {
		const q = query.trim().toLocaleLowerCase();
		return (kind === 'open' ? app.open : app.log).filter(
			(b) => (kind === 'all' || kind === 'open' || app.areaOf(b) === kind) && (!q || [b.title, b.note, b.guests, b.occasion, categoryOf(b)?.name ?? '', badge(b)].some((text) => text.toLocaleLowerCase().includes(q)))
		);
	});
	const shown = $derived(matches.slice(0, limit));
	const months = $derived.by(() => {
		const groups: { key: string; bookings: Booking[] }[] = [];
		for (const b of shown) {
			const key = b.date.slice(0, 7);
			if (groups.at(-1)?.key !== key) groups.push({ key, bookings: [] });
			groups.at(-1)!.bookings.push(b);
		}
		return groups;
	});
	const summary = $derived.by(() => {
		if (!matches.length) return query.trim() ? m.no_match() : kind === 'open' ? m.nothing_to_review() : m.no_bookings();
		if (kind === 'open') return m.review_hint();
		// Income and expenses in one sum would mean nothing
		return kind === 'all' ? m.log_count({ count: matches.length }) : m.log_summary({ count: matches.length, amount: money(matches.reduce((a, b) => a + counts(b), 0)) });
	});

	/** Goes on with the first new booking. The button itself may be gone by then. */
	async function showOlder() {
		const first = limit;
		limit += STEP;
		await tick();
		list?.querySelectorAll<HTMLElement>('tbody button, li > button')[first]?.focus();
	}
</script>

<PageHead title={m.nav_bookings()} text={m.bookings_text({ year: String(app.year) })}>
	{#snippet action()}<button type="button" class="button primary wide" onclick={() => openPanel({ name: 'booking' })}><Icon name="plus" />{m.add_booking()}</button>{/snippet}
</PageHead>

<div class="tools">
	<div class="filters" role="group" aria-label={m.kind()}>
		{#each KINDS as k (k)}
			<button
				type="button"
				aria-pressed={kind === k}
				{@attach reveal}
				onclick={() => {
					limit = STEP;
					void goto(k === 'all' ? '/bookings' : `/bookings?show=${k}`, { replace: true, reset: false });
				}}>{names[k]}</button
			>
		{/each}
	</div>
	<div class="search"><Icon name="search" /><input class="field" type="search" aria-label={m.search()} placeholder={m.search()} bind:value={query} /></div>
</div>

<div bind:this={list}>
	{#if wide.current && matches.length}
		<table class="table">
			<thead><tr><th scope="col">{m.col_booking()}</th><th scope="col">{m.date()}</th><th scope="col">{m.col_form()}</th><th scope="col" class="end">{m.amount()}</th><th scope="col" class="end">{m.col_counts()}</th></tr></thead>
			<tbody>
				{#each shown as b (b.id)}
					{const category = $derived(categoryOf(b))}
					{const area = $derived(app.areaOf(b))}
					<tr>
						<th scope="row">
							<span class="cell">
								<TypeIcon area={isComplete(b) ? area : undefined} />
								<span class="stack">
									<span class="name"><button type="button" class="strong opens" onclick={() => openPanel({ name: 'booking', id: b.id })}>{b.title}</button>{#if badge(b)}<span class="tag">{badge(b)}</span>{/if}{#if !isComplete(b)}<span class="tag warn">{missing(b)}</span>{/if}</span>
									<span class="caption muted">{category?.name ?? m.no_category()}</span>
								</span>
							</span>
						</th>
						<td class="muted nowrap">{mediumDate(b.date)}</td>
						<td class="muted">{!category ? '–' : area === 'private' ? category.target : m.euer_line({ line: String(lineOf(category.target, Number(b.date.slice(0, 4)))) })}</td>
						<td class="num end nowrap">{b.amount === null ? '–' : flow(b.amount, area)}</td>
						<td class="num end nowrap"><span class="strong">{isComplete(b) ? money(counts(b)) : '–'}</span>{#if shareOf(b, category) < 100}<span class="caption muted share">{m.share_deductible({ share: shareOf(b, category) })}</span>{/if}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<div class="months">
			{#each months as g (g.key)}<section><h2>{monthYear(`${g.key}-15`)}</h2><BookingList bookings={g.bookings} bySource={kind === 'open'} /></section>{/each}
		</div>
	{/if}
</div>

<div class={['foot', { empty: !matches.length }]}>
	<!-- Always here, so a screen reader hears what the search or the kind leaves over -->
	<p class={['muted num', { caption: matches.length }]} role="status">{summary}</p>
	{#if matches.length > limit}<button type="button" class="button" onclick={showOlder}>{m.show_older()}</button>{/if}
</div>

<style>
	.tools {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-bottom: 18px;
	}
	.filters {
		display: flex;
		gap: 8px;
		margin: 0 -20px;
		/* Room for the focus ring, which would be cut off */
		padding: 4px 20px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.filters button {
		flex: none;
		min-height: 44px;
		padding: 0 14px;
		border-radius: 12px;
		box-shadow: inset 0 0 0 1px var(--border);
		font-size: 14px;
		font-weight: 500;
	}
	.filters button[aria-pressed='true'] {
		background: var(--primary);
		color: var(--on-primary);
		box-shadow: none;
	}
	.search {
		position: relative;
		color: var(--muted);
	}
	.search :global(svg) {
		position: absolute;
		left: 13px;
		top: 12px;
	}
	.search .field {
		height: 44px;
		padding-left: 42px;
		color: var(--fg);
	}
	.months {
		display: flex;
		flex-direction: column;
		gap: 20px;
	}
	h2 {
		font-size: 17px;
		line-height: 24px;
		font-weight: 600;
	}
	tbody th {
		width: 42%;
	}
	.name {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 10px;
	}
	.name button {
		overflow-wrap: anywhere;
	}
	.share {
		display: block;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 18px 0;
	}
	.foot.empty {
		justify-content: center;
		padding: 48px 12px;
		text-align: center;
	}
	@media (min-width: 900px) {
		.tools {
			flex-direction: row;
			align-items: center;
		}
		.filters {
			margin: 0;
			padding: 3px;
			gap: 2px;
			border-radius: 12px;
			background: var(--fill);
		}
		.filters button {
			min-height: 38px;
			border-radius: 9px;
			box-shadow: none;
			color: var(--muted);
		}
		.filters button[aria-pressed='true'] {
			background: var(--raised);
			color: var(--fg);
			box-shadow: inset 0 0 0 1px var(--control);
		}
		:global(.dark) .filters button[aria-pressed='true'] {
			background: #2b2b2b;
		}
		.search {
			flex: 1;
		}
		.foot:not(.empty) {
			padding: 18px 12px;
		}
	}
</style>
