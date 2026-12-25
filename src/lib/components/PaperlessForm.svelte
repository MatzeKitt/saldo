<script lang="ts">
	import { onMount } from 'svelte';
	import { app, HttpError } from '#lib/client/app.svelte.ts';
	import { focusInvalid } from '#lib/client/form.ts';
	import { newConnectionId, newSecret } from '#lib/domain/ids.ts';
	import type { PaperlessConnection } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';
	import CopyField from './CopyField.svelte';
	import Icon from './Icon.svelte';
	import Switch from './Switch.svelte';

	let { connection, onclose }: { connection?: PaperlessConnection; onclose: () => void } = $props();

	// svelte-ignore state_referenced_locally
	const original = connection ? $state.snapshot(connection) : undefined;
	const id = original?.id ?? newConnectionId();
	const secret = original?.secret ?? newSecret();
	let name = $state(original?.name ?? 'Paperless');
	let url = $state(original?.url ?? '');
	let token = $state('');
	let amountField = $state(original?.config.amountField ?? '');
	let dateField = $state(original?.config.dateField ?? '');
	/** A field is one more choice next to tag and type, so its name comes after a prefix. */
	const FIELD = 'field:';
	let categoryBy = $state<string>(original?.config.categoryBy === 'field' ? FIELD + original.config.categoryField : (original?.config.categoryBy ?? 'tag'));
	const categoryField = $derived(categoryBy.startsWith(FIELD) ? categoryBy.slice(FIELD.length) : '');
	let direct = $state(original?.config.direct ?? true);

	let fields = $state<{ amount: string[]; date: string[]; category: string[] } | null>(null);
	let checking = $state(false);
	let problem = $state('');
	let submitted = $state(false);
	let saving = $state(false);

	const isUrl = (s: string) => /^https?:\/\/\S+\.?\S+$/i.test(s.trim()) && URL.canParse(s.trim());
	const needsToken = $derived(!original || url.trim().replace(/\/+$/, '') !== original.url);
	const errors = $derived({ name: name.trim() ? '' : m.error_title(), url: isUrl(url) ? '' : m.error_url(), token: token.trim() || !needsToken ? '' : m.error_token() });
	const error = (key: keyof typeof errors) => (submitted ? errors[key] : '');
	/** What is stored stays on the list, even when Paperless can't be asked right now. */
	const choices = (list: string[] | undefined, current: string) => [...new Set([...(current ? [current] : []), ...(list ?? [])])];
	const problems: Record<string, () => string> = { unreachable: m.problem_unreachable, denied: m.problem_denied, unexpected: m.problem_unexpected };

	async function check() {
		if (checking || errors.url || errors.token) {
			submitted = true;
			return;
		}
		checking = true;
		problem = '';
		try {
			fields = (await app.request('/api/connections/check', { method: 'POST', body: JSON.stringify({ url: url.trim(), token: token.trim(), id: original?.id }) })) as typeof fields;
			if (!amountField) amountField = fields!.amount.find((f) => /betrag|summe|amount|total|preis|price/i.test(f)) ?? '';
			if (!dateField && !original) dateField = fields!.date.find((f) => /bezahlt|zahl|paid/i.test(f)) ?? '';
		} catch (e) {
			fields = null;
			problem = e instanceof HttpError && e.status === 0 ? m.no_connection() : (problems[e instanceof HttpError ? e.reason : ''] ?? m.problem_unexpected)();
		} finally {
			checking = false;
		}
	}
	onMount(() => {
		if (original) void check();
	});

	async function save(event: SubmitEvent) {
		event.preventDefault();
		submitted = true;
		if (Object.values(errors).some(Boolean)) return focusInvalid(event.currentTarget as HTMLFormElement);
		if (saving) return;
		saving = true;
		const ok = await app.change(() => app.request(`/api/connections/${id}`, { method: 'PUT', body: JSON.stringify({ type: 'paperless', name: name.trim(), url: url.trim(), token: token.trim(), secret, config: { amountField, dateField, categoryBy: categoryField ? 'field' : categoryBy, categoryField, direct } }) }));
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
		<input id="url" class="field" type="url" autocapitalize="none" autocomplete="off" placeholder="https://paperless.example.com" bind:value={url} aria-invalid={!!error('url')} aria-describedby="url-error" />
		<p id="url-error" class="error" hidden={!error('url')}>{error('url')}</p>
	</div>
	<div>
		<label class="label" for="token">{m.api_token()}</label>
		<input id="token" class="field" type="password" autocomplete="off" bind:value={token} aria-invalid={!!error('token')} aria-describedby="token-hint token-error" />
		<p id="token-error" class="error" hidden={!error('token')}>{error('token')}</p>
		<p id="token-hint" class="caption muted hint">{needsToken ? m.token_hint() : m.token_kept()}</p>
	</div>
	<button type="button" class="button" aria-disabled={checking} onclick={check}>{#if fields}<Icon name="check" size={18} />{/if}{checking ? m.checking() : m.check_connection()}</button>
	<p class={problem ? 'problem' : 'caption muted'} role="status" hidden={!problem && !fields}>{problem || (fields ? m.check_ok() : '')}</p>
	<div>
		<label class="label" for="amount-field">{m.amount_field()}</label>
		<select id="amount-field" class="field" bind:value={amountField}><option value="">{m.no_field()}</option>{#each choices(fields?.amount, amountField) as f (f)}<option value={f}>{f}</option>{/each}</select>
	</div>
	<div>
		<label class="label" for="category-by">{m.category_by()}</label>
		<select id="category-by" class="field" bind:value={categoryBy} aria-describedby="category-hint"><option value="tag">{m.tag()}</option><option value="type">{m.document_type()}</option>{#each choices(fields?.category, categoryField) as f (f)}<option value={FIELD + f}>{m.field_x({ name: f })}</option>{/each}</select>
		<p id="category-hint" class="caption muted hint" hidden={!categoryField}>{m.category_field_hint()}</p>
	</div>
	<div>
		<label class="label" for="date-field">{m.payment_date_from()}</label>
		<select id="date-field" class="field" bind:value={dateField} aria-describedby="date-hint"><option value="">{m.document_date()}</option>{#each choices(fields?.date, dateField) as f (f)}<option value={f}>{m.field_x({ name: f })}</option>{/each}</select>
		<p id="date-hint" class="caption muted hint">{m.payment_date_hint()}</p>
	</div>
	<div class="option">
		<span id="direct-label"><span class="strong">{m.book_directly()}</span><br /><span class="caption muted">{m.book_directly_hint()}</span></span>
		<Switch labelledby="direct-label" checked={direct} onchange={(v) => (direct = v)} />
	</div>
	<div class="webhook">
		<div><h3 class="subheading">{m.paperless_webhook()}</h3><p class="caption muted">{m.paperless_webhook_text()}</p></div>
		<CopyField label={m.webhook_url()} value="{location.origin}/api/hooks/paperless/{id}" />
		<CopyField label={m.webhook_param()} value={'{{ doc_id }}'} />
		<CopyField label={m.webhook_header()} value={secret} hidden />
		<p class="caption muted">{m.only_this()}</p>
	</div>
	{#if original && !original.lastAt}<p class="notice">{m.paperless_waiting()}</p>{/if}
	<footer>
		{#if original}<button type="button" class="button danger" onclick={remove}><Icon name="trash" />{m.remove()}</button>{/if}
		<button type="submit" class="button primary" aria-disabled={saving}>{m.save_paperless()}</button>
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
