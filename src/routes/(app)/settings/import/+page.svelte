<script lang="ts">
	import { tick } from 'svelte';
	import { app } from '#lib/client/app.svelte.ts';
	import { number } from '#lib/client/format.ts';
	import { readTables } from '#lib/client/read-tables.ts';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import Switch from '#lib/components/Switch.svelte';
	import { newId } from '#lib/domain/ids.ts';
	import { COLUMNS, convert, CUSTOM, inspect, isYear, ROLES, type Sheet } from '#lib/domain/sheets.ts';
	import type { Area } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	/** Small enough for one request, however long the tables are. */
	const CHUNK = 400;

	let step = $state<1 | 2 | 3>(1);
	let stage: HTMLElement;
	let sheets = $state<Sheet[]>([]);
	let unreadable = $state<string[]>([]);
	let busy = $state(false);
	let added = $state(0);
	let completed = $state(0);

	const stepNames = [m.step_files(), m.step_review(), m.step_done()];
	const roleNames = { income: m.income(), expense: m.expenses(), private: m.private_area(), asset: m.role_assets(), skip: m.role_skip() };
	const columnNames = { date: m.paid_on(), amount: m.amount(), title: m.col_title(), category: m.category(), years: m.over_years() };

	/** Income always goes to the same line, so it doesn't have to wait for a category. */
	const result = $derived.by(() => {
		const { rows, ...rest } = convert(sheets);
		return { ...rest, rows: rows.map((r) => (r.role === 'income' && !r.category ? { ...r, category: m.income() } : r)) };
	});
	const found = $derived(sheets.map(inspect));
	const isCustom = (s: Sheet) => s.columns.category === CUSTOM && s.role !== 'asset' && s.role !== 'skip';
	const problems = $derived([
		...(sheets.some((s) => s.role !== 'skip' && s.columns.amount < 0) ? [m.needs_columns()] : []),
		...(sheets.some((s, i) => found[i].undated && !isYear(s.year)) ? [m.needs_year()] : []),
		...(sheets.some((s) => isCustom(s) && !s.category.trim()) ? [m.needs_category()] : [])
	]);
	const incomplete = $derived(problems.length > 0);
	const hasAssets = $derived(result.rows.some((r) => r.role === 'asset'));
	const noteOf = (r: (typeof result.rows)[number]) => [r.note, r.placeholder ? m.placeholder_note() : ''].filter(Boolean).join('\n');
	const known = $derived(new Map(app.categories.map((c) => [`${c.area}/${c.name.trim().toLocaleLowerCase()}`, c.id])));
	const keyOf = (r: { role: string; category: string }) => `${r.role}/${r.category.toLocaleLowerCase()}`;
	const fresh = $derived([...new Map(result.rows.filter((r) => r.role !== 'asset' && r.category && !known.has(keyOf(r))).map((r) => [keyOf(r), { area: r.role as Area, name: r.category }])).entries()]);
	const hasMeals = $derived(result.rows.some((r) => /bewirtung|meal/i.test(r.category)));

	/** Each step replaces the one before, along with the button that was just pressed. */
	async function goTo(next: typeof step) {
		step = next;
		await tick();
		stage.focus();
	}

	async function read(input: HTMLInputElement) {
		const files = [...(input.files ?? [])];
		// The same file can be chosen again after it was changed
		input.value = '';
		if (!files.length || busy) return;
		busy = true;
		const tables: Sheet[] = [];
		unreadable = [];
		for (const file of files) {
			const list = await readTables(file).catch(() => []);
			if (list.length) tables.push(...list);
			else unreadable.push(file.name);
		}
		busy = false;
		sheets = tables;
		if (tables.length) await goTo(2);
	}

	async function run() {
		if (busy || incomplete || !result.rows.length) return;
		busy = true;
		const created = new Map(fresh.map(([key, c]) => [key, { id: newId(), ...c }]));
		const bookings = result.rows.filter((r) => r.role !== 'asset').map((r) => ({ date: r.date, title: r.title, amount: r.amount, note: noteOf(r), externalId: r.externalId, area: r.role as Area, categoryId: r.category ? (known.get(keyOf(r)) ?? created.get(keyOf(r))!.id) : null }));
		const assets = result.rows.filter((r) => r.role === 'asset').map((r) => ({ date: r.date, title: r.title, cost: r.amount, share: r.share, years: r.years, note: noteOf(r), externalId: r.externalId }));
		const sum = { added: 0, completed: 0 };
		const ok = await app.change(async () => {
			const send = async (part: object) => {
				const answer = (await app.request('/api/import', { method: 'POST', body: JSON.stringify({ categories: [], bookings: [], assets: [], ...part }) })) as typeof sum;
				sum.added += answer.added;
				sum.completed += answer.completed;
			};
			const categories = [...created.values()].map((c) => ({ ...c, name: c.name.slice(0, 200) }));
			for (let i = 0; i < categories.length; i += CHUNK) await send({ categories: categories.slice(i, i + CHUNK) });
			for (let i = 0; i < bookings.length; i += CHUNK) await send({ bookings: bookings.slice(i, i + CHUNK) });
			for (let i = 0; i < assets.length; i += CHUNK) await send({ assets: assets.slice(i, i + CHUNK) });
		});
		busy = false;
		if (!ok) return;
		({ added, completed } = sum);
		await goTo(3);
	}
</script>

<PageHead sub title={m.import_title()} text={m.import_text()} />

<ol class="steps">
	{#each stepNames as name, i (name)}<li class={{ current: step === i + 1 }} aria-current={step === i + 1 ? 'step' : undefined}><span>{i + 1}</span>{name}</li>{/each}
</ol>

<div bind:this={stage} role="group" aria-label={stepNames[step - 1]} tabindex="-1">
	{#if step === 1}
		<div class="card">
			<label class="drop">
				<Icon name="import" size={24} />
				<span class="strong">{busy ? m.reading() : m.choose_files()}</span>
				<span class="caption muted">{m.choose_files_hint()}</span>
				<input type="file" multiple accept=".numbers,.xlsx,.xls,.ods,.csv,.tsv,.txt" onchange={(e) => read(e.currentTarget)} />
			</label>
			{#each unreadable as file (file)}<p class="problem" role="alert">{m.file_unreadable({ file })}</p>{/each}
		</div>
	{:else if step === 2}
		<div class="review">
			<p class="muted">{m.sheets_found({ count: sheets.length })}</p>
			{#each unreadable as file (file)}<p class="problem" role="alert">{m.file_unreadable({ file })}</p>{/each}
			<ul class="sheets">
				{#each sheets as s, i (i)}
					<li class="card">
						<div class="sheet">
							<div class="grow"><h2 class="subheading">{s.name}</h2><p class="caption muted">{m.col_rows()}: {s.rows.length}</p></div>
							<div class="role"><label class="visually-hidden" for="role-{i}">{m.what_becomes({ sheet: s.name })}</label><select id="role-{i}" class="field" bind:value={s.role}>{#each ROLES as r (r)}<option value={r}>{roleNames[r]}</option>{/each}</select></div>
						</div>
						{#if s.role !== 'skip'}
							<div class="columns" role="group" aria-label={m.columns_in({ sheet: s.name })}>
								{#each COLUMNS.filter((c) => (c === 'years' ? s.role === 'asset' : c !== 'category' || s.role !== 'asset')) as c (c)}
									<div>
										<label class="label" for="{c}-{i}">{c === 'years' ? m.years_unit() : columnNames[c]}</label>
										<select id="{c}-{i}" class="field" bind:value={s.columns[c]} aria-invalid={c === 'amount' && s.columns[c] < 0}><option value={-1}>{m.no_column()}</option>{#if c === 'category'}<option value={CUSTOM}>{m.custom_category()}</option>{/if}{#each s.headers as h, at (at)}{#if h}<option value={at}>{h}</option>{/if}{/each}</select>
									</div>
								{/each}
								{#if isCustom(s)}
									<div>
										<label class="label" for="custom-{i}">{m.custom_category_name()}</label>
										<input id="custom-{i}" class="field" maxlength="200" autocomplete="off" list="known-{i}" bind:value={s.category} aria-required="true" aria-invalid={!s.category.trim()} />
										<datalist id="known-{i}">{#each app.sorted.filter((c) => c.area === s.role) as c (c.id)}<option value={c.name}></option>{/each}</datalist>
									</div>
								{/if}
								{#if found[i].undated}
									<div>
										<label class="label" for="year-{i}">{m.year_undated()}</label>
										<input id="year-{i}" class="field num" inputmode="numeric" maxlength="4" autocomplete="off" bind:value={s.year} aria-required="true" aria-invalid={!isYear(s.year)} />
									</div>
								{/if}
							</div>
							{#if found[i].shares.length}
								<div class="share">
									<span id="share-{i}"><span class="strong">{m.use_share()}</span><br /><span class="caption muted">{m.use_share_hint({ shares: found[i].shares.map((x) => `${number(x)} %`).join(', ') })}</span></span>
									<Switch labelledby="share-{i}" checked={s.useShare} onchange={(v) => (s.useShare = v)} />
								</div>
							{/if}
						{/if}
					</li>
				{/each}
			</ul>
			<ul class="muted notes">
				{#each problems as problem (problem)}<li class="late" role="status">{problem}</li>{/each}
				{#if result.undated}<li>{m.note_undated({ count: result.undated })}</li>{/if}
				{#if hasAssets}<li>{m.note_assets()}</li>{/if}
				{#if fresh.length}<li>{m.note_categories({ count: fresh.length, names: fresh.map(([, c]) => c.name).join(', ') })}</li>{/if}
				{#if result.unusable}<li>{m.note_unusable({ count: result.unusable })}</li>{/if}
				{#if hasMeals}<li>{m.note_meals()}</li>{/if}
				<li>{m.note_again()}</li>
			</ul>
			<div class="actions">
				<button type="button" class="button" onclick={() => goTo(1)}>{m.back()}</button>
				<button type="button" class="button primary" aria-disabled={busy} disabled={incomplete || !result.rows.length} onclick={run}>{busy ? m.importing() : m.import_button({ count: result.rows.length })}</button>
			</div>
		</div>
	{:else}
		<div class="card">
			<span class="ok"><Icon name="check" size={26} /></span>
			<h2 class="display">{added ? m.imported_count({ count: added }) : completed ? m.completed_count({ count: completed }) : m.imported_none()}</h2>
			{#if added && completed}<p>{m.completed_count({ count: completed })}</p>{/if}
			<p class="muted">{added || completed ? m.imported_text() : m.note_again()}</p>
			<a class="button primary" href="/">{m.to_overview()}</a>
		</div>
	{/if}
</div>

<style>
	.steps {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 24px;
		margin-bottom: 24px;
	}
	.steps li {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 14px;
		font-weight: 500;
		color: var(--muted);
	}
	.steps span {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background: var(--fill);
		font-size: 13px;
	}
	.steps .current {
		color: var(--fg);
	}
	.steps .current span {
		background: var(--primary);
		color: var(--on-primary);
	}
	.card {
		padding: 20px;
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	div.card {
		max-width: 560px;
	}
	.card .button {
		align-self: flex-start;
	}
	.drop {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 32px 20px;
		border: 1.5px dashed var(--control);
		border-radius: 14px;
		text-align: center;
		cursor: pointer;
	}
	/* Covers the area, so files can also be dropped on it */
	.drop input {
		position: absolute;
		inset: 0;
		width: 100%;
		opacity: 0;
		cursor: pointer;
	}
	.drop:focus-within {
		outline: 2px solid var(--fg);
		outline-offset: 2px;
	}
	.problem {
		padding: 12px 14px;
		border-radius: 12px;
		background: var(--danger-soft);
		color: var(--danger);
	}
	.review,
	.sheets {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.sheet {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px;
	}
	.role {
		flex: 0 1 220px;
	}
	.columns {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
		align-items: end;
		gap: 12px;
	}
	.share {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
	}
	.notes {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
	.ok {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		border-radius: 14px;
		background: var(--ok-soft);
		color: var(--ok);
	}
</style>
