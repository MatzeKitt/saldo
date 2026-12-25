import './locale.ts';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { today, type Interval } from '../domain/dates.ts';
import { lineOf } from '../domain/forms.ts';
import type { Area, Category } from '../domain/types.ts';

const tag = getLocale() === 'de' ? 'de-DE' : 'en-US';

const noon = (date: string) => new Date(`${date}T12:00:00`);
const dateFormat = (options: Intl.DateTimeFormatOptions) => {
	const format = new Intl.DateTimeFormat(tag, options);
	return (date: string) => format.format(noon(date));
};

const euros = new Intl.NumberFormat(tag, { style: 'currency', currency: 'EUR' });
const wholeEuros = new Intl.NumberFormat(tag, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const signedEuros = new Intl.NumberFormat(tag, { style: 'currency', currency: 'EUR', signDisplay: 'always' });

export const money = (cents: number) => euros.format(cents / 100);
export const axisMoney = (cents: number) => wholeEuros.format(cents / 100);
/** With a plus for what came in and a minus for what went out. A refund turns it around. */
export const flow = (cents: number, area: Area) => signedEuros.format((area === 'income' ? cents : -cents) / 100);
export const number = (value: number) => value.toLocaleString(tag);
/** For filling a field: no thousands separator to trip over while editing. */
export const plain = (cents: number) => (cents / 100).toLocaleString(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
/** ELSTER only takes a comma, in every language. */
export const forElster = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');

export const mediumDate = dateFormat({ month: 'short', day: 'numeric', year: 'numeric' });
export const shortDate = dateFormat({ month: 'short', day: 'numeric' });
export const longDate = dateFormat({ month: 'long', day: 'numeric', year: 'numeric' });
export const monthShort = dateFormat({ month: 'short' });
export const monthLetter = dateFormat({ month: 'narrow' });
export const monthYear = dateFormat({ month: 'long', year: 'numeric' });
export const timeOf = (ms: number) => new Date(ms).toLocaleString(tag, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
/** The year is only worth the space when it isn't the current one. */
export const smartDate = (date: string) => (date.slice(0, 4) === today().slice(0, 4) ? shortDate(date) : mediumDate(date));

export const intervalNames: Record<Interval, () => string> = { monthly: m.monthly, quarterly: m.quarterly, halfyearly: m.halfyearly, yearly: m.yearly };
export const areaNames: Record<Area, () => string> = { income: m.income, expense: m.expenses, private: m.private_area };

/** Where a category ends up, such as "Line 51". */
export const targetName = (c: Pick<Category, 'area' | 'target'>, year: number) => (c.area === 'private' ? c.target : m.line({ line: String(lineOf(c.target, year) ?? '–') }));
