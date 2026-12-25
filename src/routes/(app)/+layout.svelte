<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { app } from '#lib/client/app.svelte.ts';
	import { closePanel, openPanel } from '#lib/client/panel.ts';
	import BookingForm from '#lib/components/BookingForm.svelte';
	import CategoryForm from '#lib/components/CategoryForm.svelte';
	import ConnectionStatus from '#lib/components/ConnectionStatus.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Logo from '#lib/components/Logo.svelte';
	import Nav from '#lib/components/Nav.svelte';
	import OrderImport from '#lib/components/OrderImport.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import PaperlessForm from '#lib/components/PaperlessForm.svelte';
	import RecurringForm from '#lib/components/RecurringForm.svelte';
	import ShopForm from '#lib/components/ShopForm.svelte';
	import Toast from '#lib/components/Toast.svelte';
	import YearList from '#lib/components/YearList.svelte';
	import type { Area } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { children } = $props();

	const panel = $derived(app.ready ? page.state.panel : undefined);
	const id = $derived(panel && 'id' in panel ? panel.id : undefined);
	const booking = $derived(panel?.name === 'booking' && id ? app.bookings.find((b) => b.id === id) : undefined);
	const asset = $derived(panel?.name === 'asset' ? app.assets.find((a) => a.id === id) : undefined);
	const copied = $derived(panel?.name !== 'copy' ? undefined : panel.of === 'asset' ? { asset: app.assets.find((a) => a.id === id) } : { booking: app.bookings.find((b) => b.id === id) });
	const recurring = $derived(panel?.name === 'recurring' ? app.recurring.find((r) => r.id === id) : undefined);
	const category = $derived(panel?.name === 'category' && id ? app.byId.get(id) : undefined);
	const connection = $derived(id ? app.active.find((c) => c.id === id) : undefined);

	onMount(() => void app.start());
</script>

<a class="skip" href="#content">{m.skip()}</a>

<div class="shell">
	<aside>
		<a class="brand" href="/" aria-label={m.home()}><Logo size={24} />Saldo</a>
		<Nav />
		<div class="bottom"><ConnectionStatus /></div>
	</aside>

	<div class="main">
		<header>
			<a class="brand" href="/" aria-label={m.home()}><Logo size={30} />Saldo</a>
			{#if app.ready}<button type="button" class="add" aria-label={m.add_booking()} onclick={() => openPanel({ name: 'booking' })}><Icon name="plus" size={22} /></button>{/if}
			<button type="button" class="icon-button menu" aria-label={m.menu_open()} onclick={() => openPanel({ name: 'menu' })}><Icon name="menu" size={22} /></button>
		</header>
		<main id="content" tabindex="-1">
			{#if app.ready}
				{@render children()}
			{:else if app.failed}
				<div class="loading" role="alert"><p class="muted">{m.load_failed()}</p><button type="button" class="button" onclick={() => app.retry()}>{m.try_again()}</button></div>
			{:else}
				<p class="loading muted" role="status">{m.loading()}</p>
			{/if}
		</main>
	</div>
</div>

{#if panel?.name === 'booking' && (booking || !id)}
	<Panel title={booking ? m.edit_booking() : m.new_booking()} onclose={closePanel}>
		{#key id}<BookingForm {booking} initialType={(panel.type as Area | 'asset') ?? 'expense'} repeated={panel.repeat} onclose={closePanel} />{/key}
	</Panel>
{:else if asset}
	<Panel title={m.edit_asset()} onclose={closePanel}>{#key asset.id}<BookingForm {asset} onclose={closePanel} />{/key}</Panel>
{:else if copied?.booking || copied?.asset}
	<Panel title={m.new_booking()} onclose={closePanel}>{#key id}<BookingForm {...copied} copy onclose={closePanel} />{/key}</Panel>
{:else if recurring}
	<Panel title={m.edit_recurring()} onclose={closePanel}>{#key recurring.id}<RecurringForm {recurring} onclose={closePanel} />{/key}</Panel>
{:else if panel?.name === 'category' && (category || !id)}
	<Panel title={category ? m.edit_category() : m.new_category()} onclose={closePanel}>{#key id}<CategoryForm {category} onclose={closePanel} />{/key}</Panel>
{:else if panel?.name === 'paperless' && (connection?.type === 'paperless' || !id)}
	<Panel title={connection ? m.edit_paperless() : m.add_paperless()} onclose={closePanel}>{#key id}<PaperlessForm connection={connection?.type === 'paperless' ? connection : undefined} onclose={closePanel} />{/key}</Panel>
{:else if panel?.name === 'woocommerce' && (connection?.type === 'woocommerce' || !id)}
	<Panel title={connection ? m.edit_shop() : m.add_shop()} onclose={closePanel}>{#key id}<ShopForm connection={connection?.type === 'woocommerce' ? connection : undefined} onclose={closePanel} />{/key}</Panel>
{:else if panel?.name === 'orders' && connection?.type === 'woocommerce'}
	<Panel title={m.orders_import()} onclose={closePanel}>{#key id}<OrderImport {connection} onclose={closePanel} />{/key}</Panel>
{:else if panel?.name === 'years'}
	<Panel title={m.years_title()} variant="sheet" onclose={closePanel}><YearList onclose={closePanel} /></Panel>
{:else if panel?.name === 'menu'}
	<Panel title={m.menu()} variant="menu" onclose={closePanel}>
		<Nav replace />
		<div class="bottom"><ConnectionStatus /></div>
	</Panel>
{/if}

<Toast />

<style>
	.skip {
		position: fixed;
		top: 8px;
		left: 8px;
		z-index: 20;
		padding: 10px 16px;
		border-radius: 12px;
		background: var(--primary);
		color: var(--on-primary);
		translate: 0 -80px;
	}
	.skip:focus {
		translate: none;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		font-weight: 600;
	}
	aside {
		display: none;
	}
	header {
		position: sticky;
		top: 0;
		z-index: 5;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: max(12px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) 10px max(20px, env(safe-area-inset-left));
		background: var(--canvas);
	}
	header .brand {
		min-height: 44px;
		margin-right: auto;
		font-size: 18px;
	}
	.add {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: 12px;
		background: var(--primary);
		color: var(--on-primary);
	}
	@media (forced-colors: active) {
		.add {
			border: 1px solid ButtonBorder;
		}
	}
	.menu {
		box-shadow: inset 0 0 0 1px var(--border);
	}
	main {
		padding: 14px max(20px, env(safe-area-inset-right)) max(40px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left));
		outline: none;
	}
	.loading {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 16px;
		padding: 80px 0;
		text-align: center;
	}
	.bottom {
		margin-top: auto;
		padding-top: 12px;
	}
	@media (min-width: 900px) {
		.shell {
			display: grid;
			grid-template-columns: 256px minmax(0, 1fr);
			min-height: 100dvh;
		}
		aside {
			position: sticky;
			top: 0;
			height: 100dvh;
			overflow-y: auto;
			display: flex;
			flex-direction: column;
			gap: 20px;
			padding: 20px 12px 12px;
			background: var(--sidebar);
			border-right: 1px solid var(--border);
			--logo-cut: var(--sidebar);
		}
		aside .brand {
			height: 28px;
			padding: 0 12px;
		}
		header {
			display: none;
		}
		main {
			max-width: 1136px;
			margin: 0 auto;
			padding: 40px 48px 56px;
		}
	}
</style>
