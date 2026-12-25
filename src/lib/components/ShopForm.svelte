<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { focusInvalid } from '#lib/client/form.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import { newConnectionId, newSecret } from '#lib/domain/ids.ts';
	import type { ShopConnection } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';
	import CopyField from './CopyField.svelte';
	import Icon from './Icon.svelte';
	import Switch from './Switch.svelte';

	let { connection, onclose }: { connection?: ShopConnection; onclose: () => void } = $props();

	// svelte-ignore state_referenced_locally
	const original = connection ? $state.snapshot(connection) : undefined;
	const id = original?.id ?? newConnectionId();
	const secret = original?.secret ?? newSecret();
	const income = $derived(app.sorted.filter((c) => c.area === 'income'));
	let name = $state(original?.name ?? '');
	let url = $state(original?.url ?? '');
	let categoryId = $state(original?.config.categoryId ?? app.sorted.find((c) => c.area === 'income')?.id ?? '');
	let countFrom = $state(original?.config.countFrom ?? 'processing');
	let refunds = $state(original?.config.refunds ?? true);
	let submitted = $state(false);
	let saving = $state(false);

	const errors = $derived({
		name: name.trim() ? '' : m.error_title(),
		url: /^https?:\/\/\S+$/i.test(url.trim()) && URL.canParse(url.trim()) ? '' : m.error_url(),
		category: categoryId ? '' : m.error_category()
	});
	/** The import goes by what is stored, so changes have to be saved first. */
	const changed = $derived(!!original && (name.trim() !== original.name || url.trim().replace(/\/+$/, '') !== original.url || categoryId !== original.config.categoryId || countFrom !== original.config.countFrom || refunds !== original.config.refunds));
	const error = (key: keyof typeof errors) => (submitted ? errors[key] : '');

	async function save(event: SubmitEvent) {
		event.preventDefault();
		submitted = true;
		if (Object.values(errors).some(Boolean)) return focusInvalid(event.currentTarget as HTMLFormElement);
		if (saving) return;
		saving = true;
		const ok = await app.change(() => app.request(`/api/connections/${id}`, { method: 'PUT', body: JSON.stringify({ type: 'woocommerce', name: name.trim(), url: url.trim(), secret, config: { categoryId, countFrom, refunds } }) }));
		saving = false;
		if (!ok) return;
		onclose();
		app.notify(m.saved());
	}

	async function remove() {
		if (!confirm(m.remove_connection({ name: original!.name }))) return;
		if (await app.change(() => app.request(`/api/connections/${id}`, { method: 'DELETE' }))) onclose();
	}
</script>

<form class="form" onsubmit={save} novalidate>
	<div>
		<label class="label" for="name">{m.name()}</label>
		<input id="name" class="field" maxlength="80" autocomplete="off" bind:value={name} aria-invalid={!!error('name')} aria-describedby="name-hint name-error" />
		<p id="name-error" class="error" hidden={!error('name')}>{error('name')}</p>
		<p id="name-hint" class="caption muted hint">{name.trim() ? m.name_hint({ name: name.trim() }) : m.name_hint_empty()}</p>
	</div>
	<div>
		<label class="label" for="url">{m.address()}</label>
		<input id="url" class="field" type="url" autocapitalize="none" autocomplete="off" placeholder="https://shop.example.com" bind:value={url} aria-invalid={!!error('url')} aria-describedby="url-error" />
		<p id="url-error" class="error" hidden={!error('url')}>{error('url')}</p>
	</div>
	<div class="pair">
		<div>
			<label class="label" for="category">{m.category()}</label>
			<select id="category" class="field" bind:value={categoryId} aria-invalid={!!error('category')} aria-describedby="category-error">{#each income as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select>
			<p id="category-error" class="error" hidden={!error('category')}>{error('category')}</p>
		</div>
		<div>
			<label class="label" for="count-from">{m.count_from()}</label>
			<select id="count-from" class="field" bind:value={countFrom}><option value="processing">{m.processing()}</option><option value="completed">{m.completed()}</option></select>
		</div>
	</div>
	<div class="option">
		<span id="refunds-label"><span class="strong">{m.refunds()}</span><br /><span class="caption muted">{m.refunds_hint()}</span></span>
		<Switch labelledby="refunds-label" checked={refunds} onchange={(v) => (refunds = v)} />
	</div>
	<div class="webhook">
		<div><h3 class="subheading">{m.shop_webhook()}</h3><p class="caption muted">{m.shop_webhook_text()}</p></div>
		<CopyField label={m.delivery_url()} value="{location.origin}/api/hooks/woocommerce/{id}" />
		<CopyField label={m.secret()} value={secret} hidden />
		<p class="caption muted">{m.only_this()}</p>
	</div>
	{#if original && !original.lastAt}<p class="notice">{m.shop_waiting()}</p>{/if}
	{#if original}
		<div class="webhook">
			<div><h3 class="subheading">{m.orders_import()}</h3><p id="orders-hint" class="caption muted">{changed ? m.orders_save_first() : m.orders_import_hint()}</p></div>
			<button type="button" class="button" aria-disabled={changed} aria-describedby="orders-hint" onclick={() => !changed && openPanel({ name: 'orders', id })}><Icon name="import" size={18} />{m.orders_import_open()}</button>
		</div>
	{/if}
	<footer>
		{#if original}<button type="button" class="button danger" onclick={remove}><Icon name="trash" />{m.remove()}</button>{/if}
		<button type="submit" class="button primary" aria-disabled={saving}>{m.save_shop()}</button>
	</footer>
</form>

<style>
	.webhook {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding-top: 18px;
		border-top: 1px solid var(--border);
	}
</style>
