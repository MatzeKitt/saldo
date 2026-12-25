export const INTERVALS = ['monthly', 'quarterly', 'halfyearly', 'yearly'] as const;
export type Interval = (typeof INTERVALS)[number];

const MONTHS: Record<Interval, number> = { monthly: 1, quarterly: 3, halfyearly: 6, yearly: 12 };

const pad = (n: number) => String(n).padStart(2, '0');
const parts = (date: string) => date.split('-').map(Number) as [number, number, number];

export const daysInMonth = (year: number, month: number) =>
	new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Adds months and falls back to the last day where the target month is shorter. */
export function addMonths(date: string, months: number): string {
	const [y, m, d] = parts(date);
	const index = y * 12 + (m - 1) + months;
	const year = Math.floor(index / 12);
	const month = (index % 12) + 1;
	return `${year}-${pad(month)}-${pad(Math.min(d, daysInMonth(year, month)))}`;
}

export function addDays(date: string, days: number): string {
	const [y, m, d] = parts(date);
	return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
	const day = (s: string) => {
		const [y, m, d] = parts(s);
		return Date.UTC(y, m - 1, d) / 86_400_000;
	};
	return day(to) - day(from);
}

export const isMonthEnd = (date: string) => {
	const [y, m, d] = parts(date);
	return d === daysInMonth(y, m);
};

/**
 * Where to count from when the last day of a month was picked: an earlier 31st in the same rhythm,
 * so April 30 is followed by May 31. Every rhythm passes through a month with 31 days.
 */
export function monthEndAnchor(date: string, interval: Interval): string {
	if (interval === 'yearly' || !isMonthEnd(date)) return date;
	let anchor = date;
	while (!anchor.endsWith('-31')) {
		const [y, m] = parts(addMonths(anchor, -MONTHS[interval]));
		anchor = `${y}-${pad(m)}-${daysInMonth(y, m)}`;
	}
	return anchor;
}

export function endOfMonth(date: string): string {
	const [y, m] = parts(date);
	return `${y}-${pad(m)}-${pad(daysInMonth(y, m))}`;
}

/** The first occurrence after the given date. */
export function nextOccurrence(anchor: string, interval: Interval, after: string): string {
	if (anchor > after) return anchor;
	const [ay, am] = parts(anchor);
	const [by, bm] = parts(after);
	const step = MONTHS[interval];
	let n = Math.max(0, Math.floor(((by - ay) * 12 + (bm - am)) / step));
	while (addMonths(anchor, n * step) <= after) n++;
	return addMonths(anchor, n * step);
}

/** Every occurrence from one date up to and including another. */
export function occurrences(anchor: string, interval: Interval, from: string, to: string): string[] {
	const out: string[] = [];
	let date = nextOccurrence(anchor, interval, addDays(from, -1));
	while (date <= to) {
		out.push(date);
		date = nextOccurrence(anchor, interval, date);
	}
	return out;
}

/** Date and time on the wall clock of a time zone. */
export function wallClock(at: Date, timeZone: string): { date: string; time: string } {
	const p = Object.fromEntries(
		new Intl.DateTimeFormat('en-CA', {
			timeZone,
			hourCycle: 'h23',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit'
		})
			.formatToParts(at)
			.map((x) => [x.type, x.value])
	);
	return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

export const isTimeZone = (zone: string): boolean => {
	try {
		new Intl.DateTimeFormat('en', { timeZone: zone });
		return true;
	} catch {
		return false;
	}
};

export function today(): string {
	const d = new Date();
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
