<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { timeOf } from '#lib/client/format.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';

	const broken = $derived(app.active.find((c) => c.problem));
	const last = $derived(Math.max(0, ...app.active.map((c) => c.lastAt ?? 0)));
	const good = $derived(!broken && !app.open.length);
</script>

{#if app.active.length || app.open.length}
	<a href={broken || !app.open.length ? '/settings/connections' : '/bookings?show=open'}>
		<span style:color={good ? 'var(--ok)' : 'var(--warn)'}><Icon name={broken ? 'cloudoff' : good ? 'cloudok' : 'form'} size={22} /></span>
		<span class="text">
			<span class="strong">{broken ? m.connection_broken({ name: broken.name }) : app.open.length ? m.x_to_review({ count: app.open.length }) : m.connections_ok()}</span>
			{#if app.active.length}<span class="caption muted">{last ? timeOf(last) : m.connection_waiting()}</span>{/if}
		</span>
		<span class="muted"><Icon name="chev" size={18} /></span>
	</a>
{/if}

<style>
	a {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 8px 12px;
		border-radius: 12px;
		font-size: 14px;
	}
	a:hover {
		background: var(--fill);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
</style>
