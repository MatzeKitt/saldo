<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { focusInvalid } from '#lib/client/form.ts';
	import { intervalNames, plain } from '#lib/client/format.ts';
	import { INTERVALS } from '#lib/domain/dates.ts';
	import { MEALS } from '#lib/domain/forms.ts';
	import { parseMoney } from '#lib/domain/numbers.ts';
	import { AREAS, type Recurring } from '#lib/domain/types.ts';
	import { areaNames } from '#lib/client/format.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Segmented from './Segmented.svelte';

	let { recurring, onclose }: { recurring: Recurring; onclose: () => void } = $props();

	// svelte-ignore state_referenced_locally
	const original = $state.snapshot(recurring);
	let title = $state(original.title);
	let amount = $state(plain(original.amount));
	let categoryId = $state(original.categoryId);
	/** What was typed. Until then, the share of the category shows. */
	let typedShare = $state<string | null>(original.share === null ? null : String(original.share));
	const category = $derived(app.byId.get(categoryId));
	const canShare = $derived(category?.area !== 'income' && category?.target !== MEALS);
	const usual = $derived(category?.share ?? 100);
	const share = $derived(!canShare || typedShare === null ? usual : /^\s*\d{1,3}\s*%?\s*$/.test(typedShare) ? parseInt(typedShare, 10) : 0);
	let interval = $state(original.interval);
	let next = $state(original.next);
	let note = $state(original.note);
	let submitted = $state(false);
	let saving = $state(false);

	const cents = $derived(parseMoney(amount));
	const errors = $derived({
		title: title.trim() ? '' : m.error_title(),
		amount: cents === null ? m.error_amount({ example: plain(3890) }) : '',
		share: share >= 1 && share <= 100 ? '' : m.error_share(),
		next: /^\d{4}-\d{2}-\d{2}$/.test(next) ? '' : m.error_date()
	});
	const error = (key: keyof typeof errors) => (submitted ? errors[key] : '');

	async function save(event: SubmitEvent) {
		event.preventDefault();
		submitted = true;
		if (Object.values(errors).some(Boolean)) return focusInvalid(event.currentTarget as HTMLFormElement);
		if (saving) return;
		saving = true;
		// Dates are counted from the anchor. Keeping it preserves the 31st across shorter months
		const moved = next !== original.next || interval !== original.interval;
		const ok = await app.change(() => app.put('recurring', original.id, { title: title.trim(), amount: cents!, share: canShare && share !== usual ? share : null, categoryId, interval, next, anchor: moved ? next : original.anchor, note: note.trim() }));
		saving = false;
		if (!ok) return;
		onclose();
		app.notify(m.saved());
	}

	async function stop() {
		if (await app.remove('recurring', original, m.recurring_stopped())) onclose();
	}
</script>

<form class="form" onsubmit={save} novalidate>
	<div>
		<label class="label" for="title">{m.name()}</label>
		<input id="title" class="field" maxlength="200" bind:value={title} aria-required="true" aria-invalid={!!error('title')} aria-describedby="title-error" />
		<p id="title-error" class="error" hidden={!error('title')}>{error('title')}</p>
	</div>
	<div class="pair">
		<div>
			<label class="label" for="next">{m.next_date()}</label>
			<input id="next" class="field" type="date" bind:value={next} aria-required="true" aria-invalid={!!error('next')} aria-describedby="next-error" />
			<p id="next-error" class="error" hidden={!error('next')}>{error('next')}</p>
		</div>
		<div>
			<label class="label" for="amount">{m.amount()}</label>
			<div class="unit"><input id="amount" class="field num" inputmode="decimal" bind:value={amount} aria-required="true" aria-invalid={!!error('amount')} aria-describedby="amount-unit amount-error" /><span id="amount-unit">€</span></div>
			<p id="amount-error" class="error" hidden={!error('amount')}>{error('amount')}</p>
		</div>
	</div>
	<div class="with-share">
		<div>
			<label class="label" for="category">{m.category()}</label>
			<select id="category" class="field" bind:value={categoryId}>
				{#each AREAS as area (area)}<optgroup label={areaNames[area]()}>{#each app.sorted.filter((c) => c.area === area) as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</optgroup>{/each}
			</select>
		</div>
		{#if canShare}
			<div class="share">
				<label class="label" for="share">{m.share_field()}</label>
				<div class="unit"><input id="share" class="field num" inputmode="numeric" maxlength="5" autocomplete="off" bind:value={() => typedShare ?? String(usual), (v) => (typedShare = v)} aria-invalid={!!error('share')} aria-describedby="share-unit share-error" /><span id="share-unit">%</span></div>
				<p id="share-error" class="error" hidden={!error('share')}>{error('share')}</p>
			</div>
		{/if}
	</div>
	<div style:--segment-padding="8px">
		<span class="label">{m.repeats()}</span>
		<Segmented label={m.repeats()} value={interval} onchange={(v) => (interval = v)} options={INTERVALS.map((value) => ({ value, label: intervalNames[value]() }))} />
	</div>
	<div>
		<label class="label" for="note">{m.note()}</label>
		<textarea id="note" class="field" maxlength="5000" bind:value={note}></textarea>
	</div>
	<p class="caption muted" style:margin-top="auto">{m.recurring_stop_hint()}</p>
	<footer style:margin-top="0">
		<button type="button" class="button danger" onclick={stop}>{m.recurring_stop()}</button>
		<button type="submit" class="button primary" aria-disabled={saving}>{m.save_changes()}</button>
	</footer>
</form>

<style>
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
</style>
