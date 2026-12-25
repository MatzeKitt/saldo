/**
 * Reads an amount as people type it or tables contain it, in German and English notation. With both separators
 * the last one is the decimal one. A single one followed by exactly three digits groups thousands: 1.234 is 1234.
 */
export function parseMoney(input: string): number | null {
	const negative = /^\s*[-−(]|-\s*€?\s*$/.test(input);
	let s = input.replace(/[^\d.,]/g, '');
	const comma = s.lastIndexOf(',');
	const dot = s.lastIndexOf('.');
	if (comma >= 0 && dot >= 0) s = s.replaceAll(comma > dot ? '.' : ',', '');
	else if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
	s = s.replace(',', '.');
	if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
	return toCents(Number(s)) * (negative ? -1 : 1) || 0;
}

export const toCents = (euros: number) => Math.round(euros * 100 + Math.sign(euros) * 1e-6);

/** Round numbers for an axis that starts at a value and covers another. */
export function axisTicks(low: number, high: number, count: number): number[] {
	const raw = Math.max((high - low) / count, 1e-9);
	const magnitude = 10 ** Math.floor(Math.log10(raw));
	const step = [1, 2, 2.5, 5, 10].map((k) => k * magnitude).find((k) => k >= raw * (1 - 1e-9))!;
	const from = Math.floor(low / step + 1e-9) * step;
	const out = [from];
	while (out[out.length - 1] < high - 1e-9) out.push(from + out.length * step);
	return out;
}

/** Shows only every second or third label when they would run into each other. */
export function labelStep(labels: string[], width: number): number {
	if (!width || !labels.length) return 1;
	const needed = Math.max(...labels.map((l) => l.length)) * 7 + 4;
	return Math.max(1, Math.ceil(needed / (width / labels.length)));
}
