<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { focusInvalid } from '#lib/client/form.ts';
	import { intervalNames, longDate, money, plain } from '#lib/client/format.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import { basis, isLowValue, schedule } from '#lib/domain/assets.ts';
	import { INTERVALS, nextOccurrence, occurrences, today, type Interval } from '#lib/domain/dates.ts';
	import { ASSET_GROUP_LABELS, MEALS, fieldOf, lineOf } from '#lib/domain/forms.ts';
	import { newId } from '#lib/domain/ids.ts';
	import { parseMoney } from '#lib/domain/numbers.ts';
	import { countedAmount } from '#lib/domain/report.ts';
	import { ASSET_GROUPS, type Area, type Asset, type AssetGroup, type Booking } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';
	import Segmented from './Segmented.svelte';

	type Type = Area | 'asset';
	let { booking, asset, initialType = 'expense', repeated = false, copy = false, onclose }: { booking?: Booking; asset?: Asset; initialType?: Type; repeated?: boolean; /** Starts a new one with the values of the given one. */ copy?: boolean; onclose: () => void } = $props();

	// The form works on a copy: something arriving in the background must not change what is being typed
	// svelte-ignore state_referenced_locally
	const filled = booking ? $state.snapshot(booking) : undefined;
	// svelte-ignore state_referenced_locally
	const filledAsset = asset ? $state.snapshot(asset) : undefined;
	// What gets changed. A copy changes nothing, and doesn't belong to the document, order, or recurring payment either
	// svelte-ignore state_referenced_locally
	const original = copy ? undefined : filled;
	// svelte-ignore state_referenced_locally
	const bought = copy ? undefined : filledAsset;

	// svelte-ignore state_referenced_locally
	let type = $state<Type>(filledAsset ? 'asset' : filled ? app.areaOf(filled) : initialType);
	let title = $state(filled?.title ?? filledAsset?.title ?? '');
	let date = $state(filled?.date ?? filledAsset?.date ?? today());
	const known = filled?.amount ?? filledAsset?.cost;
	let amount = $state(known == null ? '' : plain(known));
	/** What was typed. Until then, the share of the category shows. */
	let typedShare = $state<string | null>(filled?.share != null ? String(filled.share) : filledAsset ? String(filledAsset.share) : null);
	let note = $state(filled?.note ?? filledAsset?.note ?? '');
	let occasion = $state(filled?.occasion ?? '');
	let guests = $state(filled?.guests ?? '');
	/** Kept for each kind, so switching back and forth loses nothing. */
	let chosen = $state<Partial<Record<Area, string>>>(filled?.categoryId ? { [app.areaOf(filled)]: filled.categoryId } : {});
	// svelte-ignore state_referenced_locally
	let repeat = $state<Interval | 'once'>(repeated ? 'monthly' : 'once');
	let years = $state(String(filledAsset?.years ?? 3));
	let group = $state<AssetGroup>(filledAsset?.group ?? 'office');
	let disposed = $state(bought?.disposed ?? '');

	let submitted = $state(false);
	let saving = $state(false);

	const area = $derived(type === 'asset' ? null : type);
	const options = $derived(app.sorted.filter((c) => c.area === area));
	const category = $derived(area ? app.byId.get(chosen[area] ?? '') : undefined);
	const isMeal = $derived(category?.target === MEALS);
	/** For meals, the law sets the share. Income always counts in full. */
	const canShare = $derived(type === 'asset' || type === 'private' || (type === 'expense' && !isMeal));
	const usual = $derived(type === 'asset' ? 100 : (category?.share ?? 100));
	const share = $derived(!canShare || typedShare === null ? usual : /^\s*\d{1,3}\s*%?\s*$/.test(typedShare) ? parseInt(typedShare, 10) : 0);
	const cents = $derived(parseMoney(amount));
	const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
	const year = $derived(isDate(date) ? Number(date.slice(0, 4)) : app.year);
	const yearCount = $derived(/^\d{1,2}$/.test(years.trim()) ? Number(years) : 0);

	/** Only put on the page after a first try to save: even a hidden text would be read out with its field. */
	const errors = $derived({
		title: title.trim() ? '' : m.error_title(),
		date: isDate(date) ? '' : m.error_date(),
		amount: cents === null || (type === 'asset' && cents <= 0) ? m.error_amount({ example: plain(8500) }) : '',
		category: type === 'asset' || category ? '' : m.error_category(),
		share: share >= 1 && share <= 100 ? '' : m.error_share(),
		years: type !== 'asset' || (yearCount >= 1 && yearCount <= 50) ? '' : m.error_years(),
		disposed: type === 'asset' && disposed && disposed < date ? m.error_disposed() : ''
	});
	const error = (key: keyof typeof errors) => (submitted ? errors[key] : '');

	const plan = $derived.by(() => {
		if (type !== 'asset' || !cents || cents <= 0 || errors.years || errors.date || errors.disposed || errors.share) return null;
		const purchase = { date, cost: cents, share, years: yearCount, group, disposed: disposed || null };
		const { years: byYear, left } = schedule(purchase);
		const rows = [...byYear].map(([y, value]) => ({ y, value }));
		return { rows, left, top: Math.max(...rows.map((r) => r.value)), low: isLowValue(purchase), couldBeLow: isLowValue({ ...purchase, years: 1 }) && yearCount > 1, yearly: Math.round(basis(purchase) / yearCount) };
	});

	const canRepeat = $derived(!original && type !== 'asset' && !isMeal);
	const upcoming = $derived.by(() => {
		if (repeat === 'once' || errors.date) return null;
		const past = occurrences(date, repeat, date, today()).length;
		return { past, next: past ? nextOccurrence(date, repeat, today()) : date };
	});

	/** The document or the order this came from. */
	const link = $derived.by(() => {
		const from = app.connections.find((c) => c.id === (original ?? bought)?.source);
		const [kind, number] = (original ?? bought)?.externalId?.split(':') ?? [];
		if (from?.type === 'paperless' && kind === 'document') return { url: `${from.url}/documents/${number}/details`, text: m.open_in_paperless() };
		const order = kind === 'order' ? number : original?.orderId;
		// Shops that keep orders the old way redirect from here to the right page
		if (from?.type === 'woocommerce' && order) return { url: `${from.url}/wp-admin/admin.php?page=wc-orders&action=edit&id=${order}`, text: m.open_in_woocommerce() };
		return null;
	});

	async function save(event: SubmitEvent) {
		event.preventDefault();
		submitted = true;
		if (Object.values(errors).some(Boolean)) return focusInvalid(event.currentTarget as HTMLFormElement);
		if (saving) return;
		saving = true;
		const base = { title: title.trim(), date, note: note.trim() };
		// Without a difference, the booking keeps following its category
		const own = canShare && share !== usual ? share : null;
		const ok = await app.change(async () => {
			if (type === 'asset') {
				await app.put('asset', bought?.id ?? newId(), { ...base, cost: cents!, share, years: yearCount, group, disposed: disposed || null, bookingId: original?.id });
				// A receipt that turned out to be a purchase must not count twice
				if (original) await app.delete('booking', original.id);
			} else if (canRepeat && repeat !== 'once') {
				await app.put('recurring', newId(), { title: base.title, note: base.note, amount: cents!, share: own, categoryId: category!.id, interval: repeat, anchor: date, next: date });
			} else {
				await app.put('booking', original?.id ?? newId(), { ...base, amount: cents, share: own, categoryId: category!.id, occasion: isMeal ? occasion : '', guests: isMeal ? guests : '', recurringId: original?.recurringId ?? null });
			}
		});
		saving = false;
		if (!ok) return;
		onclose();
		// Otherwise it would be nowhere to be seen
		app.notify(year === app.year ? m.saved() : m.saved_in({ year: String(year) }));
	}

	async function remove() {
		saving = true;
		const ok = original ? await app.remove('booking', original, m.booking_deleted()) : await app.remove('asset', bought!, m.asset_deleted());
		saving = false;
		if (ok) onclose();
	}

	const presets = [[1, m.preset_computer()], [5, m.preset_phone()], [7, m.preset_camera()], [13, m.preset_furniture()]] as const;
</script>

{#snippet shareField()}
	<div class="share">
		<label class="label" for="share">{m.share_field()}</label>
		<div class="unit"><input id="share" class="field num" inputmode="numeric" maxlength="5" autocomplete="off" bind:value={() => typedShare ?? String(usual), (v) => (typedShare = v)} aria-invalid={!!error('share')} aria-describedby="share-unit share-error" /><span id="share-unit">%</span></div>
		<p id="share-error" class="error" hidden={!error('share')}>{error('share')}</p>
	</div>
{/snippet}

<form class="form" onsubmit={save} novalidate>
	{#if !bought}
		<div class="tight">
			<Segmented
				label={m.kind()}
				value={type}
				onchange={(v) => (type = v)}
				options={[{ value: 'expense' as Type, label: m.type_expense() }, { value: 'income' as Type, label: m.type_income() }, { value: 'asset' as Type, label: m.type_asset() }, { value: 'private' as Type, label: m.private_area() }]}
			/>
		</div>
	{/if}
	<div>
		<label class="label" for="title">{type === 'income' ? m.where_from() : type === 'asset' ? m.what_bought() : m.what_for()}</label>
		<!-- svelte-ignore a11y_autofocus -->
		<input id="title" class="field" maxlength="200" autocomplete="off" autofocus={!original && !bought} bind:value={title} aria-required="true" aria-invalid={!!error('title')} aria-describedby="title-error" />
		<p id="title-error" class="error" hidden={!error('title')}>{error('title')}</p>
	</div>
	<div class="pair">
		<div>
			<label class="label" for="date">{type === 'income' ? m.received_on() : type === 'asset' ? m.bought_on() : m.paid_on()}</label>
			<input id="date" class="field" type="date" bind:value={date} aria-required="true" aria-invalid={!!error('date')} aria-describedby="date-error" />
			<p id="date-error" class="error" hidden={!error('date')}>{error('date')}</p>
		</div>
		<div>
			<label class="label" for="amount">{m.amount()}</label>
			<div class="unit">
				<input id="amount" class="field num" inputmode="decimal" autocomplete="off" bind:value={amount} aria-required="true" aria-invalid={!!error('amount')} aria-describedby="amount-unit amount-error" />
				<span id="amount-unit">€</span>
			</div>
			<p id="amount-error" class="error" hidden={!error('amount')}>{error('amount')}</p>
		</div>
	</div>

	{#if area}
		<div class="with-share">
			<div>
				<label class="label" for="category">{m.category()}</label>
				<select id="category" class="field" bind:value={() => chosen[area] ?? '', (v) => (chosen[area] = v)} aria-required="true" aria-invalid={!!error('category')} aria-describedby="category-hint category-error">
					<option value="" disabled>{m.choose()}</option>
					{#each options as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
				</select>
				<p id="category-error" class="error" hidden={!error('category')}>{error('category')}</p>
				<p id="category-hint" class="caption muted hint" hidden={!category}>{!category ? '' : category.area === 'private' ? m.goes_to_form({ form: category.target }) : m.goes_to_line({ line: String(lineOf(category.target, year)) })}</p>
			</div>
			{#if canShare}{@render shareField()}{/if}
		</div>
		{#if isMeal}
			<div>
				<label class="label" for="occasion">{m.occasion()}</label>
				<input id="occasion" class="field" maxlength="500" autocomplete="off" bind:value={occasion} />
			</div>
			<div>
				<label class="label" for="guests">{m.guests()}</label>
				<input id="guests" class="field" maxlength="1000" autocomplete="off" bind:value={guests} />
			</div>
		{/if}
		{#if category && share >= 1 && share < 100}
			{const part = $derived(countedAmount(cents ?? 0, share))}
			<div class="result">
				<span><span class="caption muted">{m.share_counts({ share })}</span><output class="amount num">{money(part)}</output></span>
				{#if fieldOf(category.target)?.rest}<span><span class="caption muted">{m.not_deductible()}</span><output class="strong num">{money((cents ?? 0) - part)}</output></span>{/if}
			</div>
		{/if}
	{:else}
		<div role="group" aria-label={m.over_years()}>
			<label class="label" for="years">{m.over_years()}</label>
			<div class="years">
				<div class="unit"><input id="years" class="field num" inputmode="numeric" autocomplete="off" bind:value={years} aria-required="true" aria-invalid={!!error('years')} aria-describedby="years-unit years-error" /><span id="years-unit">{m.years_unit()}</span></div>
				{#each presets as [count, label] (count)}<button type="button" class="pick" aria-pressed={yearCount === count} onclick={() => (years = String(count))}>{label}</button>{/each}
			</div>
			<p id="years-error" class="error" hidden={!error('years')}>{error('years')}</p>
		</div>
		<div class="with-share">
			<div>
				<label class="label" for="group">{m.asset_group()}</label>
				<select id="group" class="field" bind:value={group}>{#each ASSET_GROUPS as g (g)}<option value={g}>{ASSET_GROUP_LABELS[g]}</option>{/each}</select>
				{#if cents && share >= 1 && share < 100}<p class="caption muted num hint" role="status">{m.part_counts({ share, amount: money(basis({ cost: cents, share })) })}</p>{/if}
			</div>
			{@render shareField()}
		</div>
		{#if bought}
			<div>
				<label class="label" for="disposed">{m.disposed_on()}</label>
				<input id="disposed" class="field" type="date" bind:value={disposed} aria-invalid={!!error('disposed')} aria-describedby="disposed-hint disposed-error" />
				<p id="disposed-error" class="error" hidden={!error('disposed')}>{error('disposed')}</p>
				<p id="disposed-hint" class="caption muted hint">{m.disposed_hint()}</p>
			</div>
		{/if}
		{#if plan}
			{#if plan.couldBeLow || plan.low}<p class={plan.low ? 'caption muted' : 'notice'} role="status">{(plan.low ? m.low_value_now : m.low_value_hint)({ line: String(lineOf('132', year)) })}</p>{/if}
			<div class="result">
				<span><span class="caption muted">{m.per_year_depreciation()}</span><output class="amount num">{money(plan.yearly)}</output></span>
				<span><span class="caption muted">{m.done_by()}</span><output class="strong num">{m.end_of({ year: String(plan.rows.at(-1)!.y) })}</output></span>
			</div>
			<div>
				<h3 class="label">{m.how_spread()}</h3>
				<ul class="plan num">
					{#each plan.rows as r (r.y)}<li><span>{r.y}</span><span class="track"><i style:width="{(r.value / Math.max(plan.top, 1)) * 100}%"></i></span><span>{money(r.value)}</span></li>{/each}
					{#if plan.left?.amount}<li><span>{plan.left.year}</span><span class="muted track">{m.what_left()}</span><span>{money(plan.left.amount)}</span></li>{/if}
				</ul>
			</div>
		{/if}
	{/if}

	{#if canRepeat}
		<div class="tight">
			<span class="label">{m.repeats()}</span>
			<Segmented label={m.repeats()} value={repeat} onchange={(v) => (repeat = v)} options={[{ value: 'once' as Interval | 'once', label: m.once() }, ...INTERVALS.map((value) => ({ value, label: intervalNames[value]() }))]} />
			<p class="caption muted hint" role="status">
				{!upcoming ? m.repeat_hint() : upcoming.past ? m.repeat_next({ count: upcoming.past, date: longDate(upcoming.next) }) : m.repeat_first({ date: longDate(upcoming.next) })}
			</p>
		</div>
	{/if}

	<div>
		<label class="label" for="note">{m.note()}</label>
		<textarea id="note" class="field" maxlength="5000" bind:value={note}></textarea>
	</div>
	{#if original?.recurringId && app.recurring.some((r) => r.id === original.recurringId)}
		<div class="option"><span class="strong">{m.part_of_recurring()}</span><button type="button" class="button" onclick={() => openPanel({ name: 'recurring', id: original.recurringId! })}>{m.edit()}</button></div>
	{/if}
	{#if link}<a class="button" href={link.url} target="_blank" rel="noopener"><Icon name="link" size={18} />{link.text}</a>{/if}
	{#if original || bought}<button type="button" class="button" disabled={saving} onclick={() => openPanel({ name: 'copy', of: bought ? 'asset' : 'booking', id: (original ?? bought)!.id })}><Icon name="copy" size={18} />{m.duplicate()}</button>{/if}

	<footer>
		{#if original || bought}<button type="button" class="button danger" disabled={saving} onclick={remove}><Icon name="trash" />{m.delete()}</button>{/if}
		<button type="submit" class="button primary" aria-disabled={saving}>{original || bought ? m.save_changes() : m.save()}</button>
	</footer>
</form>

<style>
	.tight {
		--segment-padding: 8px;
	}
	.with-share {
		display: flex;
		align-items: flex-start;
		gap: 12px;
	}
	.with-share > div:first-child {
		flex: 1;
		min-width: 0;
	}
	.share {
		flex: 0 0 96px;
	}
	.share .field {
		padding-right: 34px;
	}
	.years {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}
	.years .unit {
		flex: 0 0 116px;
	}
	.pick {
		min-height: 36px;
		padding: 0 13px;
		border-radius: 10px;
		box-shadow: inset 0 0 0 1px var(--border);
		font-size: 14px;
		font-weight: 500;
	}
	.pick[aria-pressed='true'] {
		background: var(--primary);
		color: var(--on-primary);
		box-shadow: none;
	}
	.plan {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 14px;
		line-height: 20px;
	}
	.plan li {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.plan li span:first-child {
		flex: 0 0 38px;
	}
	.plan li span:last-child {
		min-width: 84px;
		text-align: right;
	}
	.track {
		flex: 1;
	}
	.track i {
		display: block;
		height: 10px;
		min-width: 3px;
		border-radius: 0 4px 4px 0;
		background: var(--expense);
	}
</style>
