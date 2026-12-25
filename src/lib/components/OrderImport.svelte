<script lang="ts">
	import { onDestroy } from 'svelte';
	import { app, HttpError } from '#lib/client/app.svelte.ts';
	import { focusInvalid } from '#lib/client/form.ts';
	import { today } from '#lib/domain/dates.ts';
	import type { ShopConnection } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { connection, onclose }: { connection: ShopConnection; onclose: () => void } = $props();

	let from = $state(`${app.year}-01-01`);
	let key = $state('');
	let secret = $state('');
	let submitted = $state(false);
	let running = $state(false);
	let progress = $state({ page: 1, pages: 0 });
	let problem = $state('');
	let added = $state<number | null>(null);
	let gone = false;
	onDestroy(() => (gone = true));

	const errors = $derived({ from: from ? '' : m.error_date(), key: key.trim() ? '' : m.error_consumer_key(), secret: secret.trim() ? '' : m.error_consumer_secret() });
	const error = (field: keyof typeof errors) => (submitted ? errors[field] : '');
	const problems: Record<string, () => string> = { unreachable: m.shop_unreachable, denied: m.shop_denied, https: m.shop_https };

	async function run(event: SubmitEvent) {
		event.preventDefault();
		submitted = true;
		if (Object.values(errors).some(Boolean)) return focusInvalid(event.currentTarget as HTMLFormElement);
		if (running) return;
		running = true;
		problem = '';
		added = null;
		progress = { page: 1, pages: 0 };
		let sum = 0;
		try {
			for (let page = 1, pages = 1; page <= pages; page++) {
				progress = { page, pages: progress.pages };
				const answer = (await app.request(`/api/connections/${connection.id}/orders`, { method: 'POST', body: JSON.stringify({ key: key.trim(), secret: secret.trim(), from, page }), signal: AbortSignal.timeout(300_000) })) as { added: number; pages: number };
				sum += answer.added;
				pages = answer.pages;
				progress = { page, pages };
			}
		} catch (e) {
			problem = e instanceof HttpError && e.status === 0 ? m.no_connection() : (problems[e instanceof HttpError ? e.reason : ''] ?? m.shop_unexpected)();
		}
		// What arrived before a problem is there to stay
		await app.change(async () => {});
		if (!problem) added = sum;
		running = false;
		if (gone) app.notify(problem || (sum ? m.imported_count({ count: sum }) : m.imported_none()), { problem: !!problem });
	}
</script>

<form class="form" onsubmit={run} novalidate>
	<p class="muted">{m.orders_import_text({ name: connection.name })}</p>
	<div>
		<label class="label" for="from">{m.orders_since()}</label>
		<input id="from" class="field" type="date" max={today()} bind:value={from} aria-required="true" aria-invalid={!!error('from')} aria-describedby="from-hint from-error" />
		<p id="from-error" class="error" hidden={!error('from')}>{error('from')}</p>
		<p id="from-hint" class="caption muted hint">{m.orders_since_hint()}</p>
	</div>
	<div class="credentials">
		<div><h3 class="subheading">{m.rest_key()}</h3><p class="caption muted">{m.rest_key_text()}</p></div>
		<div>
			<label class="label" for="key">{m.consumer_key()}</label>
			<input id="key" class="field" type="text" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="ck_…" bind:value={key} aria-required="true" aria-invalid={!!error('key')} aria-describedby="key-error" />
			<p id="key-error" class="error" hidden={!error('key')}>{error('key')}</p>
		</div>
		<div>
			<label class="label" for="secret">{m.consumer_secret()}</label>
			<input id="secret" class="field" type="password" autocomplete="off" bind:value={secret} aria-required="true" aria-invalid={!!error('secret')} aria-describedby="secret-error" />
			<p id="secret-error" class="error" hidden={!error('secret')}>{error('secret')}</p>
		</div>
	</div>
	<p class="notice">{m.orders_table_notice()}</p>
	<div role="status">
		{#if running}<p class="muted">{progress.pages > 1 ? m.orders_progress({ page: String(progress.page), pages: String(progress.pages) }) : m.importing()}</p>
		{:else if added !== null}<p class="strong">{added ? m.imported_count({ count: added }) : m.imported_none()}</p><p class="caption muted">{m.orders_done()}</p>{/if}
	</div>
	{#if problem}<p class="problem" role="alert">{problem}</p>{/if}
	<footer>
		{#if added === null}<button type="submit" class="button primary" aria-disabled={running}>{running ? m.importing() : m.orders_import_button()}</button>
		{:else}<button type="button" class="button primary" onclick={onclose}>{m.close()}</button>{/if}
	</footer>
</form>

<style>
	.credentials {
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding-top: 18px;
		border-top: 1px solid var(--border);
	}
</style>
