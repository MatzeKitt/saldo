<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { focusInvalid } from '#lib/client/form.ts';
	import { MEALS, fieldOf, lineOf, targetsFor } from '#lib/domain/forms.ts';
	import { newId } from '#lib/domain/ids.ts';
	import type { Area, Category } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';
	import Segmented from './Segmented.svelte';

	let { category, onclose }: { category?: Category; onclose: () => void } = $props();

	// svelte-ignore state_referenced_locally
	const original = category ? $state.snapshot(category) : undefined;
	let name = $state(original?.name ?? '');
	let area = $state<Area>(original?.area ?? 'expense');
	let target = $state(original?.target ?? '183');
	let mode = $state<'full' | 'meals' | 'other'>(!original || original.share === 100 ? 'full' : original.share === 70 ? 'meals' : 'other');
	let percent = $state(String(original && ![70, 100].includes(original.share) ? original.share : 50));
	let tag = $state(original?.tag ?? '');
	let submitted = $state(false);
	let saving = $state(false);

	const used = $derived(
		!!original && (app.bookings.some((b) => b.categoryId === original.id) || app.recurring.some((r) => r.categoryId === original.id) || app.active.some((c) => c.type === 'woocommerce' && c.config.categoryId === original.id))
	);
	const share = $derived(area !== 'expense' || mode === 'full' ? 100 : mode === 'meals' ? 70 : /^\d{1,3}$/.test(percent.trim()) ? Number(percent) : 0);
	const errors = $derived({ name: name.trim() ? '' : m.error_title(), share: share >= 1 && share <= 100 ? '' : m.error_share() });
	const error = (key: keyof typeof errors) => (submitted ? errors[key] : '');

	const whole = $derived(fieldOf(target)?.partOf);
	const optionName = (key: string) => (area === 'private' ? key : `${m.line({ line: String(lineOf(key, app.year)) })}, ${fieldOf(key)!.label}`);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		submitted = true;
		if (Object.values(errors).some(Boolean)) return focusInvalid(event.currentTarget as HTMLFormElement);
		if (saving) return;
		saving = true;
		const ok = await app.change(() => app.put('category', original?.id ?? newId(), { name: name.trim(), area, target, share, tag: tag.trim() }));
		saving = false;
		if (!ok) return;
		onclose();
		app.notify(m.saved());
	}

	async function remove() {
		if (await app.remove('category', original!, m.category_deleted())) onclose();
	}
</script>

<form class="form" onsubmit={save} novalidate>
	<div>
		<label class="label" for="name">{m.name()}</label>
		<input id="name" class="field" maxlength="200" autocomplete="off" bind:value={name} aria-required="true" aria-invalid={!!error('name')} aria-describedby="name-error" />
		<p id="name-error" class="error" hidden={!error('name')}>{error('name')}</p>
	</div>
	<div style:--segment-padding="8px">
		{#if used}
			<p class="caption muted">{m.area_locked()}</p>
		{:else}
			<span class="label">{m.belongs_to()}</span>
			<Segmented
				label={m.belongs_to()}
				value={area}
				onchange={(v) => {
					area = v;
					target = v === 'expense' ? '183' : targetsFor(v)[0];
				}}
				options={[{ value: 'expense' as Area, label: m.area_expense() }, { value: 'income' as Area, label: m.area_income() }, { value: 'private' as Area, label: m.private_area() }]}
			/>
		{/if}
	</div>
	<div>
		<label class="label" for="target">{m.goes_to()}</label>
		<select
			id="target"
			class="field"
			bind:value={target}
			onchange={() => {
				if (target === MEALS) mode = 'meals';
			}}
			aria-describedby="target-hint"
		>
			{#each targetsFor(area) as key (key)}<option value={key}>{optionName(key)}</option>{/each}
		</select>
		{#if area !== 'private'}<p id="target-hint" class="caption muted hint">{#if whole}{m.part_of_hint({ line: String(lineOf(target, app.year)), whole: String(lineOf(whole, app.year)) })}{' '}{/if}{m.lines_hint()}</p>{/if}
	</div>
	{#if area === 'expense'}
		<div style:--segment-padding="8px">
			<span class="label">{m.how_much()}</span>
			<Segmented label={m.how_much()} value={mode} onchange={(v) => (mode = v)} options={[{ value: 'full' as const, label: m.share_full() }, { value: 'meals' as const, label: '70 %' }, { value: 'other' as const, label: m.share_other() }]} />
			<p class="caption muted hint">{mode === 'full' ? m.share_full_hint() : mode === 'meals' ? m.share_70_hint() : m.share_other_hint()}</p>
		</div>
		{#if mode === 'other'}
			<div>
				<label class="label" for="share">{m.share_percent()}</label>
				<div class="unit"><input id="share" class="field num" inputmode="numeric" bind:value={percent} aria-invalid={!!error('share')} aria-describedby="share-unit share-error" /><span id="share-unit">%</span></div>
				<p id="share-error" class="error" hidden={!error('share')}>{error('share')}</p>
			</div>
		{/if}
	{/if}
	<div>
		<label class="label" for="tag">{m.paperless_tag()}</label>
		<input id="tag" class="field" maxlength="120" autocapitalize="none" autocomplete="off" bind:value={tag} aria-describedby="tag-hint" />
		<p id="tag-hint" class="caption muted hint">{m.paperless_tag_hint()}</p>
	</div>
	{#if original && used}<p class="caption muted" style:margin-top="auto">{m.category_in_use()}</p>{/if}
	<footer style:margin-top={original && used ? '0' : 'auto'}>
		{#if original && !used}<button type="button" class="button danger" onclick={remove}><Icon name="trash" />{m.delete()}</button>{/if}
		<button type="submit" class="button primary" aria-disabled={saving}>{m.save_category()}</button>
	</footer>
</form>
