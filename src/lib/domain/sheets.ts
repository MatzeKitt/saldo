/** Makes sense of tables from Numbers, Excel, or CSV files. Works on plain cells, wherever they come from. */
import { parseMoney, toCents } from './numbers.ts';

export type Cell = string | number | Date | boolean | null | undefined;
export const ROLES = ['income', 'expense', 'private', 'asset', 'skip'] as const;
export type Role = (typeof ROLES)[number];
export const COLUMNS = ['date', 'amount', 'title', 'category', 'years'] as const;
export type Column = (typeof COLUMNS)[number];

/** Instead of a column: one category for the whole sheet. */
export const CUSTOM = -2;

export interface Sheet {
	name: string;
	headers: string[];
	rows: Cell[][];
	role: Role;
	/** Which column holds what. -1 if there is none. */
	columns: Record<Column, number>;
	/** As typed. Rows without a date go to its last day. */
	year: string;
	/** Used if the column of the category is CUSTOM. */
	category: string;
	/** Whether a share in the text of the years, such as 70 %, applies. */
	useShare: boolean;
}

const text = (c: Cell) => (c === null || c === undefined ? '' : c instanceof Date ? '' : String(c).trim());
const filled = (row: Cell[]) => row.filter((c) => c instanceof Date || text(c) !== '').length;

const NAMES: Record<Column, RegExp[]> = {
	date: [/bezahlt|zahl(ungs)?(datum|tag)|paid/i, /datum|date|tag\b/i, /gekauft|kauf/i],
	amount: [/brutto|gross/i, /betrag|summe|amount|total|preis|price|kosten|cost|€/i],
	title: [/bezeichnung|titel|title|beschreibung|description|zweck|\bwas\b|name/i, /lieferant|händler|kunde|firma|vendor|artikel|item/i],
	category: [/kategorie|category/i, /\bart\b|typ|type|konto/i],
	years: [/nutzungsdauer|jahre|dauer|years/i]
};

const YEARS = /(\d{1,2}(?:[.,]\d+)?)[\s-]*(?:jahre?n?|years?)\b/gi;

function guessColumns(headers: string[], rows: Cell[][]): Record<Column, number> {
	const taken = new Set<number>();
	const out = {} as Record<Column, number>;
	for (const column of COLUMNS) {
		out[column] = -1;
		for (const pattern of NAMES[column]) {
			const i = headers.findIndex((h, at) => !taken.has(at) && pattern.test(h));
			if (i < 0) continue;
			out[column] = i;
			taken.add(i);
			break;
		}
	}
	// "36 months over 3 years" can be under any heading
	if (out.years < 0) {
		out.years = headers.findIndex((_, i) => {
			const cells = rows.map((r) => text(r[i])).filter(Boolean);
			return !taken.has(i) && cells.length > 0 && cells.filter((c) => c.match(YEARS)).length > cells.length / 2;
		});
	}
	return out;
}

function guessRole(name: string, columns: Record<Column, number>): Role {
	if (columns.amount < 0) return 'skip';
	if (/anlage|afa|anschaff|abschreib|asset/i.test(name) || columns.years >= 0) return 'asset';
	if (/privat|est\b|sonderausgab|private/i.test(name)) return 'private';
	if (/einnahm|umsatz|umsätze|verkauf|verkäufe|income|sales|revenue/i.test(name)) return 'income';
	return 'expense';
}

const yearIn = (s: string) => /(?<!\d)(?:19[89]|20\d)\d(?!\d)/.exec(s)?.[0] ?? '';

/** From the name of the sheet, a title above the table, the file, or else most of its dates. */
function guessYear(name: string, titles: Cell[][], file: string, dates: (string | null)[]): string {
	const named = yearIn(name) || yearIn(titles.flat().map(text).join(' ')) || yearIn(file);
	if (named) return named;
	const counts = new Map<string, number>();
	for (const d of dates) if (d) counts.set(d.slice(0, 4), (counts.get(d.slice(0, 4)) ?? 0) + 1);
	return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

/** The header is the first row in which most columns have a name. Titles above it are ignored. */
export function readSheet(name: string, cells: Cell[][], file = ''): Sheet | null {
	const width = Math.max(0, ...cells.map((r) => r.length));
	const at = cells.findIndex((r) => filled(r) >= 2 && filled(r) >= Math.min(3, width) && r.every((c) => typeof c !== 'number' && !(c instanceof Date)));
	if (at < 0) return null;
	const headers = Array.from({ length: width }, (_, i) => text(cells[at][i]));
	const rows = cells.slice(at + 1).filter((r) => filled(r) >= 2);
	const columns = guessColumns(headers, rows);
	const year = guessYear(name, cells.slice(0, at), file, rows.map((r) => readDate(r[columns.date])));
	return { name, headers, rows, columns, role: guessRole(name, columns), year, category: '', useShare: false };
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoDate = (y: number, m: number, d: number) => {
	const date = new Date(Date.UTC(y, m - 1, d));
	return y >= 1990 && y < 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};
const MONTHS = ['jan', 'feb', 'mär|mar|mrz', 'apr', 'mai|may', 'jun', 'jul', 'aug', 'sep', 'okt|oct', 'nov', 'dez|dec'];

/**
 * Finds a date anywhere in a cell, such as "am 1.7.2023" or "10.08.2023 via Amazon". German order by default. With
 * slashes, it depends on which number can't be a month. Without a year in the cell, the given one is used.
 */
export function readDate(cell: Cell, year = ''): string | null {
	if (cell instanceof Date) return isNaN(cell.getTime()) ? null : isoDate(cell.getFullYear(), cell.getMonth() + 1, cell.getDate());
	const s = text(cell);
	const full = (y: string) => (y.length === 2 ? 2000 + +y : +y);
	let m = /(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(s);
	if (m) return isoDate(+m[1], +m[2], +m[3]);
	m = /(?<!\d)(\d{1,2})\s*([./])\s*(\d{1,2})\s*[./]\s*(\d{4}|\d{2})(?!\d)/.exec(s);
	if (m) return m[2] === '/' && +m[3] > 12 ? isoDate(full(m[4]), +m[1], +m[3]) : isoDate(full(m[4]), +m[3], +m[1]);
	m = /(?<!\d)(\d{1,2})\.\s*([a-zä]{3,9})\.?\s*(\d{4})?(?!\d)/i.exec(s);
	if (m) {
		const month = MONTHS.findIndex((names) => new RegExp(`^(?:${names})`, 'i').test(m![2]));
		if (month >= 0 && (m[3] || year)) return isoDate(+(m[3] ?? year), month + 1, +m[1]);
	}
	m = /(?<!\d)(\d{1,2})\.\s*(\d{1,2})\.(?!\s*\d)/.exec(s);
	return m && year ? isoDate(+year, +m[2], +m[1]) : null;
}

export const readAmount = (cell: Cell): number | null => (typeof cell === 'number' ? toCents(cell) : cell instanceof Date ? null : parseMoney(text(cell)));

/** The useful life, also from a sentence like "30. – 36. Monat à 70 % auf 3 Jahre". Null if there is none. */
export function readYears(cell: Cell): number | null {
	const s = text(cell);
	const years = [...s.matchAll(YEARS)].at(-1)?.[1];
	// A numbered month, as in "36. Monat", says where it stands and not how long it takes
	const months = [...s.matchAll(/(\d{1,3})\s*(?:monate?n?|months?)\b/gi)].at(-1)?.[1];
	const value = years ? Number(years.replace(',', '.')) : months ? Number(months) / 12 : /^\d{1,2}([.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : NaN;
	return Number.isFinite(value) && value > 0 ? Math.min(50, Math.max(1, Math.round(value))) : null;
}

/** A share such as 70 % that comes with the years. */
export function readShare(cell: Cell): number | null {
	const value = Number(/(\d{1,3}(?:[.,]\d+)?)\s*%/.exec(text(cell))?.[1].replace(',', '.'));
	return value > 0 && value < 100 ? value : null;
}

export const isYear = (year: string) => /^(199|20\d)\d$/.test(year);

export interface Row {
	role: Exclude<Role, 'skip'>;
	date: string;
	/** The table had no date, so it is the last day of the year. */
	placeholder: boolean;
	amount: number;
	title: string;
	category: string;
	years: number;
	/** Percent that counts, for purchases. */
	share: number;
	/** What the table said beyond the date and the years, so nothing gets lost. */
	note: string;
	/** The same row gets the same ID in every import, so nothing is added twice. */
	externalId: string;
}

/** A short, stable fingerprint. Nothing secret, it only has to differ. */
function fingerprint(s: string): string {
	let a = 0xdeadbeef;
	let b = 0x41c6ce57;
	for (const c of s) {
		const code = c.codePointAt(0)!;
		a = Math.imul(a ^ code, 2654435761);
		b = Math.imul(b ^ code, 1597334677);
	}
	a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
	b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
	return (b >>> 0).toString(36) + (a >>> 0).toString(36);
}

const isSum = (row: Cell[]) => row.some((c) => /^(zwischen|end)?(summen?|gesamt\w*|insgesamt|total)\b/i.test(text(c)));

/** Without a date, a row needs at least a name. Otherwise it is more likely a sum below the table. */
const hasName = (row: Cell[], { columns }: Sheet) => row.some((c, i) => i !== columns.date && i !== columns.amount && /\p{L}{2}/u.test(text(c)));

const read = (sheet: Sheet) =>
	sheet.rows.map((r) => ({ r, date: readDate(r[sheet.columns.date], isYear(sheet.year) ? sheet.year : ''), amount: readAmount(r[sheet.columns.amount]) })).filter((x) => x.date || x.amount === null || !isSum(x.r));

/** How many rows will need the year, and whether any names a share. */
export function inspect(sheet: Sheet): { undated: number; shares: number[] } {
	if (sheet.role === 'skip') return { undated: 0, shares: [] };
	return {
		undated: read(sheet).filter((x) => !x.date && x.amount !== null && hasName(x.r, sheet)).length,
		shares: sheet.role === 'asset' ? [...new Set(sheet.rows.map((r) => readShare(r[sheet.columns.years])).filter((s) => s !== null))] : []
	};
}

/** Two equal rows are two purchases, so they are numbered. Expenses noted as negative numbers become positive. */
export function convert(sheets: Sheet[]): { rows: Row[]; unusable: number; undated: number } {
	const rows: Row[] = [];
	const seen = new Map<string, number>();
	const assets = new Set<string>();
	let unusable = 0;
	for (const sheet of sheets) {
		const { role, columns, name } = sheet;
		if (role === 'skip') continue;
		const list = read(sheet);
		const spending = role !== 'income' && list.filter((x) => (x.amount ?? 0) < 0).length > list.length / 2;
		const inSheet = new Map<string, number>();
		for (const { r, date: found, amount: raw } of list) {
			const date = found ?? (isYear(sheet.year) && hasName(r, sheet) ? `${sheet.year}-12-31` : null);
			const share = role === 'asset' && sheet.useShare ? Math.max(1, Math.round(readShare(r[columns.years]) ?? 100)) : 100;
			const amount = raw === null ? null : raw * (spending ? -1 : 1) || 0;
			if (!date || amount === null || (role === 'asset' && amount <= 0)) {
				unusable++;
				continue;
			}
			const category = columns.category === CUSTOM ? sheet.category.trim() : text(r[columns.category]);
			const title = text(r[columns.title]) || text(r[columns.category]) || name;
			const key = [role, date, spending ? -amount : amount, title].join('|');
			// A table for each year lists the same purchase again and again, while equal rows in one table are two
			const counter = role === 'asset' ? inSheet : seen;
			const n = (counter.get(key) ?? 0) + 1;
			counter.set(key, n);
			const externalId = fingerprint(`${key}|${n}`);
			if (role === 'asset') {
				if (assets.has(externalId)) continue;
				assets.add(externalId);
			}
			const extra = [r[columns.date], role === 'asset' ? r[columns.years] : ''].map(text).filter((s) => /\p{L}{2}|%/u.test(s) && !/^\d+\s*(jahre?|years?)$/i.test(s));
			rows.push({ role, date, placeholder: !found, amount, title: title.slice(0, 200), category, years: readYears(r[columns.years]) ?? 1, share, note: extra.join('\n').slice(0, 4000), externalId });
		}
	}
	return { rows, unusable, undated: rows.filter((r) => r.placeholder).length };
}
