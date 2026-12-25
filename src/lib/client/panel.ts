import { goto } from '$app/navigation';
import { page } from '$app/state';

export type PanelState = NonNullable<App.PageState['panel']>;

/** Panels live in the history: the back button or gesture closes them. */
export function openPanel(panel: PanelState) {
	void goto('', { shallow: true, state: { panel }, replace: !!page.state.panel, reset: false });
}

export function closePanel() {
	if (page.state.panel) history.back();
}
