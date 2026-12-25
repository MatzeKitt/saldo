<script lang="ts">
	let { size = 24 }: { size?: number } = $props();
</script>

<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24">
	<rect x="2" y="4" width="20" height="16" rx="5" fill="currentColor" />
	<path d="M6.5 10h11M6.5 14H13" stroke="var(--logo-cut, var(--canvas))" stroke-width="1.8" stroke-linecap="round" />
</svg>
