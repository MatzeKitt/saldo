/**
 * The lines of Anlage EÜR and Anlage AVEÜR, from the official forms of the Federal Ministry of Finance.
 * Fields have a number (Kennzahl) that stays the same, while the line they are on moves almost every year.
 *
 * For a new year: add it to FORM_YEARS and give every line its number from the new form.
 * 2025: letter of August 29, 2025. 2026: letter of September 1, 2026.
 */
import type { Area, AssetGroup } from './types.ts';

export const FORM_YEARS = [2025, 2026] as const;
export type FormYear = (typeof FORM_YEARS)[number];

export type Section = 'income' | 'goods' | 'depreciation' | 'rooms' | 'other' | 'limited' | 'travel' | 'result';

export interface Field {
	key: string;
	label: string;
	section: Section;
	lines: Record<FormYear, number>;
	/** The field next to it for the part that doesn't count. */
	rest?: string;
	/** The field this one is a part of. The amount belongs in both, but counts once. */
	partOf?: string;
	/** Filled by Saldo itself, so no category can point here. */
	computed?: boolean;
}

const field = (key: string, section: Section, in2025: number, in2026: number, label: string, more: Partial<Field> = {}): Field => ({
	key, section, label, lines: { 2025: in2025, 2026: in2026 }, ...more
});

/** In the order of the form. */
export const FIELDS: Field[] = [
	field('111', 'income', 12, 12, 'Betriebseinnahmen als umsatzsteuerlicher Kleinunternehmer'),
	field('119', 'income', 13, 13, 'Davon nicht steuerbare Umsätze sowie Umsätze nach § 19 Abs. 2 UStG', { partOf: '111' }),
	field('102', 'income', 19, 19, 'Veräußerung oder Entnahme von Anlagevermögen'),
	field('106', 'income', 20, 20, 'Private Kfz-Nutzung'),
	field('108', 'income', 21, 21, 'Sonstige Sach-, Nutzungs- und Leistungsentnahmen'),
	field('159', 'income', 23, 23, 'Summe Betriebseinnahmen', { computed: true }),
	field('100', 'goods', 27, 29, 'Waren, Rohstoffe und Hilfsstoffe'),
	field('110', 'goods', 29, 30, 'Bezogene Fremdleistungen'),
	field('120', 'goods', 30, 31, 'Ausgaben für eigenes Personal'),
	field('131', 'depreciation', 32, 33, 'AfA auf immaterielle Wirtschaftsgüter', { computed: true }),
	field('130', 'depreciation', 33, 34, 'AfA auf bewegliche Wirtschaftsgüter', { computed: true }),
	field('132', 'depreciation', 36, 37, 'Aufwendungen für geringwertige Wirtschaftsgüter'),
	field('135', 'depreciation', 38, 39, 'Restbuchwerte der ausgeschiedenen Anlagegüter', { computed: true }),
	field('150', 'rooms', 39, 40, 'Miete/Pacht für Geschäftsräume'),
	field('152', 'rooms', 40, 41, 'Aufwendungen für doppelte Haushaltsführung'),
	field('151', 'rooms', 41, 42, 'Sonstige Aufwendungen für betrieblich genutzte Grundstücke'),
	field('280', 'other', 43, 44, 'Aufwendungen für Telekommunikation'),
	field('221', 'other', 44, 45, 'Übernachtungs- und Reisenebenkosten'),
	field('281', 'other', 45, 46, 'Fortbildungskosten'),
	field('194', 'other', 46, 47, 'Kosten für Rechts- und Steuerberatung, Buchführung'),
	field('222', 'other', 47, 48, 'Miete/Leasing für bewegliche Wirtschaftsgüter'),
	field('225', 'other', 48, 49, 'Erhaltungsaufwendungen'),
	field('223', 'other', 49, 50, 'Beiträge, Gebühren, Abgaben und Versicherungen'),
	field('228', 'other', 50, 51, 'Laufende EDV-Kosten'),
	field('229', 'other', 51, 52, 'Arbeitsmittel'),
	field('226', 'other', 52, 53, 'Kosten für Abfallbeseitigung und Entsorgung'),
	field('227', 'other', 53, 54, 'Kosten für Verpackung und Transport'),
	field('224', 'other', 54, 55, 'Werbekosten'),
	field('232', 'other', 55, 56, 'Schuldzinsen für Wirtschaftsgüter des Anlagevermögens'),
	field('234', 'other', 56, 57, 'Übrige Schuldzinsen'),
	field('183', 'other', 60, 61, 'Übrige unbeschränkt abziehbare Betriebsausgaben'),
	field('164', 'limited', 62, 63, 'Geschenke, nicht abziehbar', { computed: true }),
	field('174', 'limited', 62, 63, 'Geschenke, abziehbar', { rest: '164' }),
	field('165', 'limited', 63, 64, 'Bewirtungsaufwendungen, nicht abziehbar', { computed: true }),
	field('175', 'limited', 63, 64, 'Bewirtungsaufwendungen, abziehbar', { rest: '165' }),
	field('171', 'limited', 64, 65, 'Verpflegungsmehraufwendungen'),
	field('162', 'limited', 65, 66, 'Häusliches Arbeitszimmer, nicht abziehbar', { computed: true }),
	field('172', 'limited', 65, 66, 'Häusliches Arbeitszimmer, abziehbar', { rest: '162' }),
	field('163', 'limited', 66, 67, 'Tagespauschale für die Tätigkeit in der häuslichen Wohnung'),
	field('168', 'limited', 67, 68, 'Sonstige beschränkt abziehbare Betriebsausgaben, nicht abziehbar', { computed: true }),
	field('177', 'limited', 67, 68, 'Sonstige beschränkt abziehbare Betriebsausgaben, abziehbar', { rest: '168' }),
	field('144', 'travel', 68, 69, 'Leasingkosten für Kfz'),
	field('145', 'travel', 69, 70, 'Steuern, Versicherungen und Maut für Kfz'),
	field('146', 'travel', 70, 71, 'Sonstige tatsächliche Fahrtkosten'),
	field('147', 'travel', 71, 72, 'Fahrtkosten für nicht zum Betriebsvermögen gehörende Fahrzeuge'),
	field('199', 'result', 75, 76, 'Summe Betriebsausgaben', { computed: true }),
	field('219', 'result', 97, 98, 'Steuerpflichtiger Gewinn/Verlust', { computed: true })
];

const byKey = new Map(FIELDS.map((f) => [f.key, f]));
export const fieldOf = (key: string) => byKey.get(key);

/** The form that is closest to a year, since a new one only comes out in the fall. */
export const formYear = (year: number): FormYear =>
	FORM_YEARS.reduce((best, y) => (Math.abs(y - year) < Math.abs(best - year) ? y : best), FORM_YEARS.at(-1)!);

export const lineOf = (key: string, year: number) => byKey.get(key)?.lines[formYear(year)] ?? null;

/** Forms of the income tax return for what is private. Their lines are not in here yet. */
export const PRIVATE_FORMS = [
	'Anlage Vorsorgeaufwand',
	'Anlage Sonderausgaben',
	'Anlage Außergewöhnliche Belastungen',
	'Anlage Haushaltsnahe Aufwendungen',
	'Anlage N'
] as const;

export const targetsFor = (area: Area): string[] =>
	area === 'private'
		? [...PRIVATE_FORMS]
		: FIELDS.filter((f) => !f.computed && (f.section === 'income') === (area === 'income')).map((f) => f.key);

/** Meals: 70 percent count, and the reason and the guests have to be known. */
export const MEALS = '175';

type AssetRow = 'cost' | 'start' | 'added' | 'depreciation' | 'removed' | 'end';
/** Line and field in Anlage AVEÜR. These have been the same in both years. */
export const ASSET_ROWS: Record<AssetGroup, Record<AssetRow, [line: number, key: string]>> = {
	intangible: { cost: [34, '320'], start: [35, '321'], added: [36, '322'], depreciation: [37, '324'], removed: [38, '325'], end: [39, '326'] },
	vehicle: { cost: [40, '400'], start: [41, '401'], added: [42, '402'], depreciation: [44, '404'], removed: [45, '405'], end: [46, '406'] },
	office: { cost: [48, '410'], start: [49, '411'], added: [50, '412'], depreciation: [52, '414'], removed: [53, '415'], end: [54, '416'] },
	other: { cost: [55, '420'], start: [56, '421'], added: [57, '422'], depreciation: [59, '424'], removed: [60, '425'], end: [61, '426'] }
};
export const ASSET_ROW_LABELS: Record<AssetRow, string> = {
	cost: 'Summe Anschaffungs-/Herstellungskosten',
	start: 'Summe Buchwerte zu Beginn',
	added: 'Summe Zugänge',
	depreciation: 'Summe AfA',
	removed: 'Summe Abgänge',
	end: 'Summe Buchwerte am Ende'
};
export const ASSET_TOTAL: { line: number; key: string; label: string } = { line: 63, key: '490', label: 'Summe AfA aller beweglichen Wirtschaftsgüter' };
export const ASSET_GROUP_LABELS: Record<AssetGroup, string> = {
	office: 'Büroausstattung',
	other: 'Andere',
	vehicle: 'Kfz',
	intangible: 'Immaterielle Wirtschaftsgüter'
};
