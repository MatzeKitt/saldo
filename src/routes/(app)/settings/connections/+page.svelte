<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { flow, mediumDate, money, timeOf } from '#lib/client/format.ts';
	import { missing } from '#lib/client/missing.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import BookingList from '#lib/components/BookingList.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import TypeIcon from '#lib/components/TypeIcon.svelte';
	import { isComplete } from '#lib/domain/report.ts';
	import type { Connection } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	const lists = $derived([
		{ type: 'paperless' as const, title: 'Paperless-ngx', add: m.add_paperless(), first: m.receipts_from(), last: m.receipts_year({ year: String(app.year) }), none: m.no_paperless(), icon: 'form' as const, color: 'var(--fg)' },
		{ type: 'woocommerce' as const, title: 'WooCommerce', add: m.add_shop(), first: m.orders_from(), last: m.income_year({ year: String(app.year) }), none: m.no_shops(), icon: 'cart' as const, color: 'var(--income)' }
	]);
	const host = (url: string) => url.replace(/^https?:\/\//, '');
	const status = (c: Connection) => {
		const open = app.open.filter((b) => b.source === c.id).length;
		if (c.problem) return { text: { unreachable: m.problem_unreachable, denied: m.problem_denied, unexpected: m.problem_unexpected }[c.problem](), good: false };
		if (!c.lastAt) return { text: m.waiting(), good: false };
		return open ? { text: m.x_to_review({ count: open }), good: false } : { text: m.connected(), good: true };
	};
	const arrived = $derived(app.bookings.filter((b) => app.connections.some((c) => c.id === b.source)).toSorted((a, b) => b.createdAt - a.createdAt).slice(0, 8));
</script>

<PageHead sub title={m.connections()} text={m.connections_text()} />

<div class="groups">
	{#each lists as l (l.type)}
		{const list = $derived(app.active.filter((c) => c.type === l.type))}
		<section>
			<div class="head"><h2 class="heading">{l.title}</h2><button type="button" class="button" onclick={() => openPanel({ name: l.type })}><Icon name="plus" size={18} />{l.add}</button></div>
			{#if list.length}
				<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
				<div class="scroll wide" role="region" aria-label={l.title} tabindex="0">
					<table class="table">
						<thead><tr><th scope="col" class="first">{l.first}</th><th scope="col" class="category">{m.category()}</th><th scope="col">{m.last_time()}</th><th scope="col" class="status">{m.status()}</th><th scope="col" class="end">{l.last}</th></tr></thead>
						<tbody>
							{#each list as c (c.id)}
								{const s = $derived(status(c))}
								<tr>
									<th scope="row"><span class="cell"><span class="type" style:color={l.color}><Icon name={l.icon} /></span><span class="stack"><button type="button" class="strong opens" onclick={() => openPanel({ name: l.type, id: c.id })}>{c.name}</button><span class="caption muted">{host(c.url)}</span></span></span></th>
									<td>{c.type === 'woocommerce' ? app.byId.get(c.config.categoryId)?.name : { tag: m.by_tag, type: m.by_type, field: () => m.by_field({ name: c.config.categoryField ?? '' }) }[c.config.categoryBy]()}</td>
									<td class="muted nowrap">{c.lastAt ? timeOf(c.lastAt) : m.never()}</td>
									<td>{#if c.problem}<span class="caption late">{s.text}</span>{:else}<span class={['tag', s.good ? 'ok' : 'warn']}>{s.text}</span>{/if}</td>
									<td class="num end strong nowrap">{c.type === 'woocommerce' ? money(app.report.incomeBySource.get(c.id) ?? 0) : app.bookings.filter((b) => b.source === c.id && b.date.startsWith(`${app.year}-`)).length}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<ul class="rows narrow">
					{#each list as c (c.id)}
						{const s = $derived(status(c))}
						<li>
							<button type="button" class="row" onclick={() => openPanel({ name: l.type, id: c.id })}>
								<span class="type" style:color={l.color}><Icon name={l.icon} /></span>
								<span class="grow stack"><span class="strong clip">{c.name}</span><span class={['caption', c.problem ? 'late' : 'muted clip']}>{c.problem ? s.text : host(c.url)}</span></span>
								{#if !c.problem}<span class={['tag', s.good ? 'ok' : 'warn']}>{s.text}</span>{/if}
							</button>
						</li>
					{/each}
				</ul>
			{:else}<p class="muted">{l.none}</p>{/if}
		</section>
	{/each}
	{#if arrived.length}
		<section><div class="head"><h2 class="heading">{m.just_arrived()}</h2><a class="more" href="/bookings">{m.all_bookings()}</a></div>
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div class="scroll wide" role="region" aria-label={m.just_arrived()} tabindex="0">
				<table class="table">
					<thead><tr><th scope="col" class="first">{m.col_booking()}</th><th scope="col" class="category">{m.category()}</th><th scope="col">{m.date()}</th><th scope="col" class="status">{m.status()}</th><th scope="col" class="end">{m.amount()}</th></tr></thead>
					<tbody>
						{#each arrived as b (b.id)}
							{const area = $derived(app.areaOf(b))}
							<tr>
								<th scope="row"><span class="cell"><TypeIcon area={isComplete(b) ? area : undefined} /><span class="stack"><button type="button" class="strong opens" onclick={() => openPanel({ name: 'booking', id: b.id })}>{b.title}</button><span class="caption muted">{app.sourceName(b.source)}</span></span></span></th>
								<td>{app.byId.get(b.categoryId ?? '')?.name ?? '–'}</td>
								<td class="muted nowrap">{mediumDate(b.date)}</td>
								<td><span class={['tag', isComplete(b) ? 'ok' : 'warn']}>{isComplete(b) ? m.booked() : missing(b)}</span></td>
								<td class="num end strong nowrap">{b.amount === null ? '–' : flow(b.amount, area)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div class="narrow"><BookingList bookings={arrived} bySource /></div>
		</section>
	{/if}
</div>

<style>
	.groups {
		display: flex;
		flex-direction: column;
		gap: 32px;
	}
	.table {
		table-layout: fixed;
		min-width: 720px;
	}
	.table tbody tr:last-child > * {
		border-bottom: 0;
	}
	.opens {
		text-align: left;
		overflow-wrap: anywhere;
	}
	.first {
		width: 32%;
	}
	.category {
		width: 18%;
	}
	.status {
		width: 20%;
	}
</style>
