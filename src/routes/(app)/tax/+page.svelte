<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { app } from '#lib/client/app.svelte.ts';
	import { forElster, money } from '#lib/client/format.ts';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import Segmented from '#lib/components/Segmented.svelte';
	import { formYear, lineOf } from '#lib/domain/forms.ts';
	import { assetForm, euerForm, privateForm, type FormRow } from '#lib/domain/report.ts';
	import { m } from '#lib/paraglide/messages.js';

	const TABS = ['euer', 'assets', 'private'] as const;
	type Tab = (typeof TABS)[number];
	const tab = $derived<Tab>(TABS.find((t) => t === page.url.searchParams.get('form')) ?? 'euer');
	const sections = { income: m.section_income(), goods: m.section_goods(), depreciation: m.section_depreciation(), rooms: m.section_rooms(), other: m.section_other(), limited: m.section_limited(), travel: m.section_travel(), result: m.section_result() };

	const groups = $derived(
		tab === 'euer'
			? euerForm(app.report, (key) => lineOf(key, app.year), sections)
			: tab === 'assets'
				? assetForm(app.assets, app.year)
				: privateForm({ bookings: app.bookings, assets: app.assets, categories: app.categories }, app.year, (count) => m.payments({ count }))
	);
	// The totals alone are not worth a form
	const empty = $derived(!groups.flatMap((g) => g.rows).some((r) => r.amount));

	/** Remembered on this device with the amount, so a line that changed later is open again. */
	const key = $derived(`saldo.transferred.${app.year}.${tab}`);
	const read = (k: string): Record<string, number> => {
		try {
			return JSON.parse(localStorage.getItem(k) ?? '{}') ?? {};
		} catch {
			return {};
		}
	};
	let changes = $state(0);
	const done = $derived.by(() => {
		void changes;
		return read(key);
	});
	const isDone = (r: FormRow) => done[r.id] === r.amount;
	const rows = $derived(groups.flatMap((g) => g.rows));
	const waiting = $derived(app.open.filter((b) => b.date.startsWith(`${app.year}-`)).length);

	async function toggle(r: FormRow) {
		const next = { ...done };
		if (isDone(r)) delete next[r.id];
		else {
			try {
				await navigator.clipboard.writeText(forElster(r.amount));
			} catch {
				// Without permission it can still be checked off after typing it
			}
			next[r.id] = r.amount;
		}
		localStorage.setItem(key, JSON.stringify(next));
		changes++;
	}
</script>

<PageHead title={m.tax_return_x({ year: String(app.year) })} text={m.tax_text()} />

<div class="tools">
	<Segmented label={m.form()} value={tab} onchange={(v) => void goto(`/tax?form=${v}`, { replace: true, reset: false })} options={[{ value: 'euer' as Tab, label: 'Anlage EÜR' }, { value: 'assets' as Tab, label: 'Anlage AVEÜR' }, { value: 'private' as Tab, label: m.private_area() }]} />
	{#if !empty}<p class="muted" role="status">{m.transferred({ done: rows.filter(isDone).length, all: rows.length })}</p>{/if}
</div>

<div class="intro">
	{#if tab !== 'private' && formYear(app.year) !== app.year}<p class="notice">{m.other_form_year({ year: String(app.year), from: String(formYear(app.year)) })}</p>{/if}
	{#if waiting}<p class="notice">{m.open_left({ count: waiting })} <a href="/bookings?show=open">{m.look_now()}</a></p>{/if}
	<p class="muted">{empty ? m.nothing_here() : tab === 'euer' ? m.intro_euer({ year: String(formYear(app.year)) }) : tab === 'assets' ? m.intro_assets() : m.intro_private()}</p>
</div>

{#if !empty}
	<div class="groups">
		{#each groups as g (g.id)}
			<section>
				<h2 class="heading">{g.title}</h2>
				<table class="table">
					<thead class="wide"><tr>{#if tab !== 'private'}<th scope="col" class="line">{m.col_line()}</th><th scope="col" class="field-key">{m.col_key()}</th>{/if}<th scope="col">{m.col_label()}</th><th scope="col" class="end">{m.amount()}</th><th scope="col" class="action"><span class="visually-hidden">{m.copy()}</span></th></tr></thead>
					<tbody>
						{#each g.rows as r (r.id)}
							<tr class={{ sum: r.sum }}>
								{#if tab !== 'private'}<td class="line"><span class="plate num">{r.line}</span></td><td class="muted num wide">{r.key}</td>{/if}
								<th scope="row" lang="de"><span class="label-text">{r.label}</span>{#if r.from}<span class="caption muted from">{r.from}</span>{/if}</th>
								<td class="num end nowrap">{money(r.amount)}</td>
								<td class="action"><button type="button" class={['icon-button', { done: isDone(r) }]} aria-label={(isDone(r) ? m.uncheck_x : m.copy_x)({ label: r.label })} onclick={() => toggle(r)}><Icon name={isDone(r) ? 'check' : 'copy'} /></button></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</section>
		{/each}
	</div>
{/if}

<style>
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 12px 16px;
		margin-bottom: 20px;
	}
	.intro {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-bottom: 20px;
	}
	.notice {
		padding: 10px 12px;
		border-radius: 10px;
		background: var(--warn-soft);
		color: var(--warn);
		font-size: 13px;
		line-height: 18px;
	}
	.notice a {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.groups {
		display: flex;
		flex-direction: column;
		gap: 24px;
	}
	h2 {
		padding: 4px 0;
	}
	.label-text {
		font-weight: 500;
	}
	td.end {
		font-weight: 500;
	}
	.sum .label-text,
	.sum td.end {
		font-weight: 600;
	}
	.from {
		display: block;
	}
	.line {
		width: 10%;
	}
	.field-key {
		width: 11%;
	}
	.action {
		width: 68px;
		text-align: right;
	}
	.action .icon-button {
		color: var(--muted);
	}
	.action .done {
		color: var(--ok);
	}
	@media (max-width: 899px) {
		.table :is(th, td) {
			padding: 11px 4px;
		}
		.table tbody th {
			hyphens: auto;
			overflow-wrap: anywhere;
		}
		.table .line {
			width: 36px;
			padding-left: 0;
		}
		.table .action {
			width: 48px;
			padding-right: 0;
		}
	}
</style>
