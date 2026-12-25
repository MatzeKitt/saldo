<script lang="ts">
	import { OIDC_NAME } from '$app/env/public';
	import { app } from '#lib/client/app.svelte.ts';
	import { chooseLocale, chosenLocale } from '#lib/client/locale.ts';
	import { theme } from '#lib/client/theme.svelte.ts';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import Segmented from '#lib/components/Segmented.svelte';
	import { m } from '#lib/paraglide/messages.js';

	const signOut = () => app.signOut().catch(() => app.notify(m.no_connection(), { problem: true }));
</script>

<PageHead title={m.nav_settings()} text={m.settings_text()} />

<div class="card">
	<section>
		<div class="text"><h2 class="subheading">{m.appearance()}</h2><p class="muted">{m.appearance_text()}</p></div>
		<div class="choice"><Segmented label={m.appearance()} value={theme.choice} onchange={(v) => theme.set(v)} options={[{ value: 'system' as const, label: m.system() }, { value: 'light' as const, label: m.light() }, { value: 'dark' as const, label: m.dark() }]} /></div>
	</section>
	<section>
		<div class="text"><h2 class="subheading">{m.language()}</h2><p class="muted">{m.language_text()}</p></div>
		<div class="choice"><Segmented label={m.language()} value={chosenLocale ?? 'system'} onchange={(v) => chooseLocale(v === 'system' ? null : v)} options={[{ value: 'system' as const, label: m.system() }, { value: 'de' as const, label: 'Deutsch', lang: 'de' }, { value: 'en' as const, label: 'English', lang: 'en' }]} /></div>
	</section>
	<section>
		<div class="text"><h2 class="subheading">{m.categories()}</h2><p class="muted">{m.categories_count({ count: app.categories.length })}</p></div>
		<a class="button" href="/settings/categories"><Icon name="tag" size={18} />{m.categories_manage()}</a>
	</section>
	<section>
		<div class="text"><h2 class="subheading">{m.connections()}{#if app.active.length}<span class="tag ok">{m.connected_count({ count: app.active.length })}</span>{/if}</h2><p class="muted">{m.connections_short()}</p></div>
		<a class="button" href="/settings/connections"><Icon name="cloudok" size={18} />{m.connections_manage()}</a>
	</section>
	<section>
		<div class="text"><h2 class="subheading">{m.import_title()}</h2><p class="muted">{m.import_short()}</p></div>
		<a class="button" href="/settings/import"><Icon name="import" size={18} />{m.import_start()}</a>
	</section>
	<section>
		<div class="text"><h2 class="subheading">{app.user?.name ? m.signed_in_as({ name: app.user.name }) : m.signed_in()}</h2><p class="muted">{m.signed_in_text({ provider: OIDC_NAME })}</p></div>
		<button type="button" class="button" onclick={signOut}><Icon name="out" size={18} />{m.sign_out()}</button>
	</section>
</div>

<style>
	.card {
		padding: 0 18px;
	}
	section {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 14px 32px;
		padding: 20px 0;
	}
	section + section {
		border-top: 1px solid var(--border);
	}
	.text {
		flex: 1 1 280px;
	}
	.tag {
		margin-left: 8px;
	}
	.choice {
		flex: 0 1 340px;
	}
	@media (max-width: 899px) {
		.choice {
			flex: 1 1 100%;
		}
	}
	@media (min-width: 900px) {
		.card {
			padding: 2px 24px;
		}
	}
</style>
