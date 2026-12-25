<script lang="ts">
	let {
		checked,
		label,
		labelledby,
		disabled = false,
		onchange
	}: { checked: boolean; label?: string; labelledby?: string; disabled?: boolean; onchange: (checked: boolean) => void } =
		$props();
</script>

<button
	type="button"
	role="switch"
	aria-checked={checked}
	aria-label={label}
	aria-labelledby={labelledby}
	{disabled}
	onclick={() => onchange(!checked)}
></button>

<style>
	button {
		position: relative;
		flex: none;
		width: 48px;
		height: 28px;
		border-radius: 14px;
		background: var(--control);
		transition: background 0.2s;
	}
	/* A finger needs 44px */
	button::after {
		content: '';
		position: absolute;
		inset: -8px 0;
	}
	button::before {
		content: '';
		position: absolute;
		top: 3px;
		left: 3px;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: #fff;
		transition: translate 0.2s;
	}
	button[aria-checked='true'] {
		background: var(--primary);
	}
	button[aria-checked='true']::before {
		translate: 20px 0;
		background: var(--on-primary);
	}
	button:disabled {
		opacity: 0.5;
	}
	@media (forced-colors: active) {
		button {
			outline: 1px solid ButtonBorder;
		}
		button:focus-visible {
			outline: 2px solid Highlight;
		}
		button::before {
			background: ButtonText;
		}
		button[aria-checked='true'] {
			forced-color-adjust: none;
			background: Highlight;
		}
		button[aria-checked='true']::before {
			background: HighlightText;
		}
	}
</style>
