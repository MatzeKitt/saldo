<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { app } from '#lib/client/app.svelte.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Icon, { type IconName } from './Icon.svelte';

	/** Inside the menu, a link takes the menu's place in the history, so going back doesn't reopen it. */
	let { replace = false }: { replace?: boolean } = $props();

	const items: { href: string; icon: IconName; label: () => string }[] = [
		{ href: '/', icon: 'home', label: m.nav_overview },
		{ href: '/bookings', icon: 'log', label: m.nav_bookings },
		{ href: '/depreciation', icon: 'asset', label: m.nav_depreciation },
		{ href: '/recurring', icon: 'repeat', label: m.nav_recurring },
		{ href: '/statistics', icon: 'chart', label: m.nav_statistics },
		{ href: '/tax', icon: 'form', label: m.nav_tax },
		{ href: '/settings', icon: 'settings', label: m.nav_settings }
	];
	const current = (href: string) => (href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href));
</script>

<button type="button" class="year" onclick={() => openPanel({ name: 'years' })}>
	<span class="visually-hidden">{m.year_switch()}</span>
	<span class="text"><span class="strong num">{app.year}</span><span class="caption muted">{m.tax_year()}</span></span>
	<span class="muted"><Icon name="updown" size={18} /></span>
</button>
<nav aria-label={m.nav_main()}>
	<ul>
		{#each items as { href, icon, label } (href)}
			<li>
				<a
					{href}
					aria-current={current(href) ? 'page' : undefined}
					onclick={(e) => {
						if (!replace || e.metaKey || e.ctrlKey || e.shiftKey) return;
						e.preventDefault();
						void goto(href, { replace: true });
					}}
				>
					<Icon name={icon} />{label()}
				</a>
			</li>
		{/each}
	</ul>
</nav>

<style>
	.year {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 12px 14px;
		border: 1px solid var(--border);
		border-radius: 14px;
		background: var(--canvas);
	}
	.text {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	ul {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	a {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 46px;
		padding: 0 12px;
		border-radius: 10px;
		font-weight: 500;
	}
	a:hover {
		background: var(--fill);
	}
	a[aria-current] {
		background: var(--selected);
		/* The same outline as on every other selected option */
		box-shadow: inset 0 0 0 1px var(--control);
	}
</style>
