import type { Asset } from './types.ts';

type Purchase = Pick<Asset, 'date' | 'cost' | 'share' | 'years' | 'group' | 'disposed'>;

/** The part of the price that is depreciated. */
export const basis = (a: Pick<Asset, 'cost' | 'share'>) => Math.round((a.cost * a.share) / 100);

const yearOf = (date: string) => Number(date.slice(0, 4));
const monthOf = (date: string) => Number(date.slice(5, 7));

/**
 * Up to 800 euros without VAT, something can be deducted at once (§ 6 Abs. 2 EStG). The limit is without VAT
 * even for those who can't reclaim it, so with 19 percent it is 952 euros on the receipt. The full price decides, also
 * for something that is only partly used for the business.
 */
export const LOW_VALUE_LIMIT = 95_200;
export const isLowValue = (a: Pick<Asset, 'cost' | 'years' | 'group'>) => a.years === 1 && a.cost <= LOW_VALUE_LIMIT && a.group !== 'intangible';

export interface Schedule {
	/** Depreciation in cents by year, first to last. */
	years: Map<number, number>;
	/** What was left when it was disposed of. Counts in full in that year. */
	left: { year: number; amount: number } | null;
}

/** Linear, and by month in the first year. With one year everything counts right away. */
export function schedule(a: Purchase): Schedule {
	const years = new Map<number, number>();
	const first = yearOf(a.date);
	const month = monthOf(a.date);
	if (a.years <= 1) {
		years.set(first, basis(a));
		return { years, left: a.disposed ? { year: yearOf(a.disposed), amount: 0 } : null };
	}
	const yearly = basis(a) / a.years;
	const end = first + a.years - (month === 1 ? 1 : 0);
	const disposed = a.disposed && a.disposed >= a.date ? yearOf(a.disposed) : null;
	let left = basis(a);
	for (let year = first; year <= end; year++) {
		const start = year === first ? month : 1;
		if (year === disposed) {
			// The month it leaves still counts
			const used = Math.min(left, Math.round((yearly * (monthOf(a.disposed!) - start + 1)) / 12));
			years.set(year, used);
			return { years, left: { year, amount: left - used } };
		}
		const amount = year === end ? left : Math.min(left, Math.round((yearly * (13 - start)) / 12));
		years.set(year, amount);
		left -= amount;
	}
	return { years, left: disposed ? { year: disposed, amount: 0 } : null };
}

export interface AssetYear {
	/** Whether it belongs in the register for this year at all. */
	present: boolean;
	start: number;
	added: number;
	depreciation: number;
	removed: number;
	end: number;
}

/** One asset in one year, in the columns of the register. */
export function assetYear(a: Purchase, year: number): AssetYear {
	const { years, left } = schedule(a);
	const first = yearOf(a.date);
	const before = [...years].reduce((sum, [y, v]) => (y < year ? sum + v : sum), 0);
	const gone = a.disposed ? yearOf(a.disposed) : Infinity;
	if (year < first || year > gone) return { present: false, start: 0, added: 0, depreciation: 0, removed: 0, end: 0 };
	const start = year === first ? 0 : basis(a) - before;
	const added = year === first ? basis(a) : 0;
	const depreciation = years.get(year) ?? 0;
	const removed = left?.year === year ? left.amount : 0;
	return { present: true, start, added, depreciation, removed, end: start + added - depreciation - removed };
}

/** Spreads the depreciation of a year over its months, for the charts. The sum stays exact. */
export function assetMonths(a: Purchase, year: number): number[] {
	const months = new Array<number>(12).fill(0);
	const { depreciation, removed, present } = assetYear(a, year);
	if (!present) return months;
	const from = yearOf(a.date) === year ? monthOf(a.date) - 1 : 0;
	const to = a.disposed && yearOf(a.disposed) === year ? monthOf(a.disposed) - 1 : 11;
	if (a.years <= 1) months[from] += depreciation;
	else {
		const count = to - from + 1;
		const part = Math.floor(depreciation / count);
		for (let i = from; i <= to; i++) months[i] += part;
		months[to] += depreciation - part * count;
	}
	months[to] += removed;
	return months;
}
