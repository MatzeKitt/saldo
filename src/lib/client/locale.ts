import { baseLocale, extractLocaleFromNavigator, isLocale, overwriteGetLocale } from '../paraglide/runtime.js';

type Locale = 'en' | 'de';

const KEY = 'saldo.language';
const stored = localStorage.getItem(KEY);

/** What was picked in the settings. Null means the language follows the browser. */
export const chosenLocale = isLocale(stored) ? (stored as Locale) : null;

// Paraglide would store the detected language like a choice, and then ignore a later change in the browser
const locale = chosenLocale ?? extractLocaleFromNavigator() ?? baseLocale;
overwriteGetLocale(() => locale);

export function chooseLocale(choice: Locale | null) {
	if (choice === chosenLocale) return;
	if (choice) localStorage.setItem(KEY, choice);
	else localStorage.removeItem(KEY);
	location.reload();
}
