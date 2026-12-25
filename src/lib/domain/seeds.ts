import { MEALS } from './forms.ts';
import type { Area } from './types.ts';

/** What a new account starts with. Everything can be renamed or deleted. */
const seed = (area: Area, target: string, de: string, en: string, tag = '', share = 100) => ({ area, target, share, tag, name: { de, en } });

export const SEEDS = [
	seed('income', '111', 'Verkäufe', 'Sales'),
	seed('income', '111', 'Aufträge', 'Client work'),
	seed('expense', '110', 'Fremdleistungen', 'Contractors', 'fremdleistung'),
	seed('expense', '150', 'Miete und Coworking', 'Rent and coworking', 'miete'),
	seed('expense', '280', 'Internet und Telefon', 'Internet and phone', 'telekommunikation'),
	seed('expense', '221', 'Übernachtungen', 'Accommodation', 'hotel'),
	seed('expense', '281', 'Fortbildung', 'Training', 'fortbildung'),
	seed('expense', '194', 'Steuerberatung', 'Tax advice', 'steuerberatung'),
	seed('expense', '223', 'Gebühren und Versicherungen', 'Fees and insurance', 'gebühren'),
	seed('expense', '228', 'Hosting und Software', 'Hosting and software', 'software'),
	seed('expense', '229', 'Bürobedarf', 'Office supplies', 'bürobedarf'),
	seed('expense', '224', 'Werbung', 'Advertising', 'werbung'),
	seed('expense', MEALS, 'Bewirtung', 'Business meals', 'bewirtung', 70),
	seed('expense', '146', 'Fahrtkosten', 'Travel', 'fahrtkosten'),
	seed('expense', '183', 'Übrige Ausgaben', 'Other expenses'),
	seed('private', 'Anlage Vorsorgeaufwand', 'Versicherungen (privat)', 'Insurance (private)', 'versicherung-privat'),
	seed('private', 'Anlage Sonderausgaben', 'Spenden', 'Donations', 'spende'),
	seed('private', 'Anlage Haushaltsnahe Aufwendungen', 'Handwerker und Haushalt', 'Tradespeople and household', 'handwerker'),
	seed('private', 'Anlage N', 'Arbeitsmittel im Hauptberuf', 'Work equipment for my main job')
];
