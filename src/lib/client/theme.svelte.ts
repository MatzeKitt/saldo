export type Theme = 'system' | 'light' | 'dark';

const system = matchMedia('(prefers-color-scheme: dark)');
const stored = localStorage.getItem('theme');

class ThemeState {
	choice = $state<Theme>(stored === 'light' || stored === 'dark' ? stored : 'system');
	#system = $state(system.matches);
	dark = $derived(this.choice === 'system' ? this.#system : this.choice === 'dark');

	constructor() {
		system.addEventListener('change', (e) => {
			this.#system = e.matches;
			this.#apply();
		});
	}

	set(choice: Theme) {
		this.choice = choice;
		if (choice === 'system') localStorage.removeItem('theme');
		else localStorage.setItem('theme', choice);
		this.#apply();
	}

	/** The same as the inline script in app.html, which runs before anything is painted. */
	#apply() {
		document.documentElement.classList.toggle('dark', this.dark);
		document.querySelector('meta[name=theme-color]')?.setAttribute('content', this.dark ? '#000000' : '#ffffff');
	}
}

export const theme = new ThemeState();
