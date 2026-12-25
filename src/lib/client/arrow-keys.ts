/** A chart is a single stop for the Tab key. From there, the arrow keys go from one value to the next. */
export function arrowKeys(event: KeyboardEvent & { currentTarget: HTMLElement }) {
	if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
	const all = [...event.currentTarget.parentElement!.querySelectorAll<HTMLElement>(':scope > button')];
	const i = all.indexOf(event.currentTarget);
	const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: all.length - 1 }[event.key];
	if (to === undefined) return;
	event.preventDefault();
	all[to]?.focus();
}
