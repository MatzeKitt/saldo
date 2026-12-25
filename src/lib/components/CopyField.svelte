<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';

	let { label, value, hidden = false }: { label: string; value: string; hidden?: boolean } = $props();

	const id = $props.id();
	let input: HTMLInputElement;
	let copied = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
		} catch {
			// Not allowed or no HTTPS. Selected, it can still be copied by hand
			input.type = 'text';
			input.select();
			return;
		}
		copied = true;
		clearTimeout(timer);
		timer = setTimeout(() => (copied = false), 2000);
	}
</script>

<div>
	<label class="label" for={id}>{label}</label>
	<div class="line">
		<input {id} bind:this={input} class="field" type={hidden ? 'password' : 'text'} readonly autocomplete="off" {value} />
		<button type="button" class="button" onclick={copy} aria-label="{copied ? m.copied() : m.copy()}: {label}"><Icon name={copied ? 'check' : 'copy'} size={18} />{copied ? m.copied() : m.copy()}</button>
	</div>
</div>

<style>
	.line {
		display: flex;
		gap: 8px;
	}
	.field {
		font-size: 14px;
		text-overflow: ellipsis;
	}
	.button {
		min-height: 48px;
		flex: none;
	}
</style>
