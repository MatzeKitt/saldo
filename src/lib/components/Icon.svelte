<script module lang="ts">
	const paths = {
		menu: '<path d="M4 8h16M4 16h16"/>',
		settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
		out: '<path d="M14 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8M10 12h10m0 0-3.5-3.5M20 12l-3.5 3.5"/>',
		home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
		log: '<path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
		chart: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
		import: '<path d="M12 4v10m0 0 4-4m-4 4-4-4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
		plus: '<path d="M12 5v14M5 12h14"/>',
		cloudok: '<path d="M7 18a4 4 0 0 1-.5-7.970A6 6 0 0 1 18 11a3.5 3.5 0 0 1 0 7z"/><path d="m9.5 13.5 2 2 3.5-3.5"/>',
		cloudoff: '<path d="M8 7a6 6 0 0 1 10 4 3.5 3.5 0 0 1 2 6M16 18H7a4 4 0 0 1-.5-7.970M4 4l16 16"/>',
		chev: '<path d="m9 6 6 6-6 6"/>',
		left: '<path d="m15 6-6 6 6 6"/>',
		updown: '<path d="m8 10 4-4 4 4M8 14l4 4 4-4"/>',
		x: '<path d="M6 6l12 12M18 6 6 18"/>',
		check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
		repeat: '<path d="M5 11V9a2 2 0 0 1 2-2h11m0 0-3-3m3 3-3 3M19 13v2a2 2 0 0 1-2 2H6m0 0 3 3m-3-3 3-3"/>',
		search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
		trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
		table: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M10 10v9"/>',
		expense: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9.5 8h5M9.5 12h5"/>',
		income: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8m0 0 3-3m-3 3-3-3"/>',
		private: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/>',
		asset: '<rect x="5" y="5" width="14" height="10" rx="1.5"/><path d="M3 19h18"/>',
		form: '<path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7zM14 3v4h4M9.5 12h5M9.5 16h5"/>',
		copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
		tag: '<path d="M4 5v6.5L12.5 20l7-7L11 4.5z"/><path d="M8 8.5h.01"/>',
		cart: '<path d="M3 5h2l2 10h10l2-7H6M9 19h.01M16 19h.01"/>',
		link: '<path d="M13 5h6v6M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4"/>'
	};

	export type IconName = keyof typeof paths;
</script>

<script lang="ts">
	let { name, size = 20 }: { name: IconName; size?: number } = $props();
</script>

<svg
	aria-hidden="true"
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.6"
	stroke-linecap="round"
	stroke-linejoin="round"
>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- the paths above, never input -->
	{@html paths[name]}
</svg>
