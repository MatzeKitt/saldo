<script lang="ts">
	import type { Area } from '#lib/domain/types.ts';
	import Icon, { type IconName } from './Icon.svelte';

	/** Color says which area something belongs to. Without one, it is still open. */
	let { area, icon = area ?? 'form' }: { area?: Area; icon?: IconName } = $props();
</script>

<span class="type" style:color={area ? `var(--${area})` : undefined}><Icon name={icon} /></span>
