import { assetMonths, assetYear, basis, isLowValue, schedule } from './assets.ts';
import { ASSET_GROUP_LABELS, ASSET_ROW_LABELS, ASSET_ROWS, ASSET_TOTAL, FIELDS, PRIVATE_FORMS, fieldOf, type Section } from './forms.ts';
import { ASSET_GROUPS, type Area, type Asset, type Booking, type Category } from './types.ts';

export interface Data {
	bookings: Booking[];
	assets: Asset[];
	categories: Category[];
}

/** Everything needed to count a booking is known. */
export const isComplete = (b: Pick<Booking, 'amount' | 'categoryId' | 'review'>) => b.amount !== null && b.categoryId !== null && !b.review;

export const countedAmount = (amount: number, share: number) => Math.round((amount * share) / 100);

/** A booking can have its own share. Otherwise the one of its category applies. */
export const shareOf = (b: Pick<Booking, 'share'>, category: Pick<Category, 'share'> | undefined) => b.share ?? category?.share ?? 100;

export interface Month {
	income: number;
	expense: number;
	private: number;
}

export interface Report {
	year: number;
	income: number;
	expense: number;
	profit: number;
	private: number;
	/** As in Anlage AVEÜR, so without what was deducted at once. */
	depreciation: number;
	months: Month[];
	/** Counted cents by category. */
	byCategory: Map<string, number>;
	/** Cents by field of the EÜR, and which categories they come from. */
	fields: Map<string, { amount: number; from: string[] }>;
	/** Counted income by where it came from. */
	incomeBySource: Map<string, number>;
	count: number;
}

export function report(data: Data, year: number): Report {
	const categories = new Map(data.categories.map((c) => [c.id, c]));
	const months = Array.from({ length: 12 }, (): Month => ({ income: 0, expense: 0, private: 0 }));
	const byCategory = new Map<string, number>();
	const incomeBySource = new Map<string, number>();
	const fields: Report['fields'] = new Map();
	const totals: Record<Area, number> = { income: 0, expense: 0, private: 0 };
	let count = 0;
	const add = (key: string, amount: number, from?: string) => {
		const entry = fields.get(key) ?? { amount: 0, from: [] };
		entry.amount += amount;
		if (from && !entry.from.includes(from)) entry.from.push(from);
		fields.set(key, entry);
	};

	for (const b of data.bookings) {
		if (!b.date.startsWith(`${year}-`)) continue;
		const category = b.categoryId ? categories.get(b.categoryId) : undefined;
		if (!category || b.amount === null || b.review) continue;
		count++;
		const counts = countedAmount(b.amount, shareOf(b, category));
		totals[category.area] += counts;
		months[Number(b.date.slice(5, 7)) - 1][category.area] += counts;
		byCategory.set(category.id, (byCategory.get(category.id) ?? 0) + counts);
		if (category.area === 'private') continue;
		if (category.area === 'income') incomeBySource.set(b.source, (incomeBySource.get(b.source) ?? 0) + counts);
		add(category.target, counts, category.name);
		const { partOf, rest } = fieldOf(category.target) ?? {};
		if (partOf) add(partOf, counts, category.name);
		if (rest && counts !== b.amount) add(rest, b.amount - counts, category.name);
	}

	let depreciation = 0;
	for (const a of data.assets) {
		const y = assetYear(a, year);
		const key = isLowValue(a) ? '132' : a.group === 'intangible' ? '131' : '130';
		if (y.depreciation) add(key, y.depreciation, a.title);
		if (y.removed) add('135', y.removed, a.title);
		if (!isLowValue(a)) depreciation += y.depreciation;
		totals.expense += y.depreciation + y.removed;
		assetMonths(a, year).forEach((v, i) => (months[i].expense += v));
	}

	const profit = totals.income - totals.expense;
	add('159', totals.income);
	add('199', totals.expense);
	add('219', profit);
	return { year, ...totals, profit, depreciation, months, byCategory, fields, incomeBySource, count };
}

/** Every year with a booking or depreciation up to the current one, without gaps, newest first. */
export function yearsWith(data: Data, current: number): number[] {
	const all = [...data.bookings.map((b) => Number(b.date.slice(0, 4))), ...data.assets.map((a) => Number(a.date.slice(0, 4)))];
	const first = all.reduce((a, y) => Math.min(a, y), current);
	const last = data.bookings.reduce((a, b) => Math.max(a, Number(b.date.slice(0, 4))), current);
	return Array.from({ length: last - first + 1 }, (_, i) => last - i);
}

export interface FormRow {
	id: string;
	line: number | null;
	key: string;
	label: string;
	from: string;
	amount: number;
	sum: boolean;
}
export interface FormGroup {
	id: string;
	title: string;
	rows: FormRow[];
}

/** Anlage EÜR: only the lines that have something in them, and the totals. */
export function euerForm(r: Report, line: (key: string) => number | null, titles: Record<Section, string>): FormGroup[] {
	const groups: FormGroup[] = [];
	for (const f of FIELDS) {
		const entry = r.fields.get(f.key);
		const sum = ['159', '199', '219'].includes(f.key);
		if (!entry || (!entry.amount && !sum)) continue;
		if (groups.at(-1)?.id !== f.section) groups.push({ id: f.section, title: titles[f.section], rows: [] });
		const from = entry.from.join(', ');
		groups.at(-1)!.rows.push({ id: f.key, line: line(f.key), key: f.key, label: f.label, from: from === f.label ? '' : from, amount: entry.amount, sum });
	}
	return groups;
}

/** Anlage AVEÜR: the register of assets. What was deducted at once doesn't belong in it. */
export function assetForm(assets: Asset[], year: number): FormGroup[] {
	const groups: FormGroup[] = [];
	let movable = 0;
	for (const group of ASSET_GROUPS) {
		const list = assets.filter((a) => a.group === group && !isLowValue(a)).map((a) => ({ a, y: assetYear(a, year) })).filter(({ y }) => y.present);
		if (!list.length) continue;
		const total = (pick: (x: (typeof list)[number]) => number) => list.reduce((sum, x) => sum + pick(x), 0);
		const values = { cost: total((x) => basis(x.a)), start: total((x) => x.y.start), added: total((x) => x.y.added), depreciation: total((x) => x.y.depreciation), removed: total((x) => x.y.removed), end: total((x) => x.y.end) };
		if (group !== 'intangible') movable += values.depreciation;
		groups.push({
			id: group,
			title: ASSET_GROUP_LABELS[group],
			rows: (Object.keys(values) as (keyof typeof values)[])
				.filter((k) => values[k])
				.map((k) => {
					const [line, key] = ASSET_ROWS[group][k];
					return { id: key, line, key, label: ASSET_ROW_LABELS[k], from: k === 'cost' ? list.map((x) => x.a.title).join(', ') : '', amount: values[k], sum: false };
				})
		});
	}
	if (movable) groups.push({ id: 'total', title: 'Summe', rows: [{ id: ASSET_TOTAL.key, line: ASSET_TOTAL.line, key: ASSET_TOTAL.key, label: ASSET_TOTAL.label, from: '', amount: movable, sum: true }] });
	return groups;
}

/** Private spending by form. Bookings with the same title are one row, as with a monthly insurance. */
export function privateForm(data: Data, year: number, payments: (count: number) => string): FormGroup[] {
	const categories = new Map(data.categories.filter((c) => c.area === 'private').map((c) => [c.id, c]));
	const forms = new Map<string, Map<string, { amount: number; count: number }>>();
	for (const b of data.bookings) {
		const category = b.categoryId ? categories.get(b.categoryId) : undefined;
		if (!category || b.amount === null || b.review || !b.date.startsWith(`${year}-`)) continue;
		const rows = forms.get(category.target) ?? new Map();
		const row = rows.get(b.title) ?? { amount: 0, count: 0 };
		rows.set(b.title, { amount: row.amount + countedAmount(b.amount, shareOf(b, category)), count: row.count + 1 });
		forms.set(category.target, rows);
	}
	return PRIVATE_FORMS.filter((f) => forms.has(f)).map((f) => ({
		id: f,
		title: f,
		rows: [...forms.get(f)!].map(([title, { amount, count }]) => ({ id: `${f}/${title}`, line: null, key: '', label: title, from: payments(count), amount, sum: false }))
	}));
}

/** Depreciation for each year from the first purchase to the end of the last one, without what was deducted at once. */
export function depreciationByYear(assets: Asset[]): Map<number, number> {
	const out = new Map<number, number>();
	const schedules = assets.filter((a) => !isLowValue(a)).map((a) => schedule(a).years);
	const all = schedules.flatMap((s) => [...s.keys()]);
	if (!all.length) return out;
	for (let y = Math.min(...all); y <= Math.max(...all); y++) out.set(y, schedules.reduce((sum, s) => sum + (s.get(y) ?? 0), 0));
	return out;
}
