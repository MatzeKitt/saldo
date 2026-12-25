import { describe, expect, test } from 'vitest';
import { assetMonths, assetYear, isLowValue, schedule } from '../../src/lib/domain/assets.ts';
import { ASSET_ROWS, FIELDS, FORM_YEARS, formYear, lineOf, targetsFor } from '../../src/lib/domain/forms.ts';
import { axisTicks, parseMoney } from '../../src/lib/domain/numbers.ts';
import { assetForm, depreciationByYear, euerForm, privateForm, report, yearsWith } from '../../src/lib/domain/report.ts';
import { SEEDS } from '../../src/lib/domain/seeds.ts';
import type { Asset, Booking, Category } from '../../src/lib/domain/types.ts';

const asset = (a: Partial<Asset> = {}): Asset => ({ id: 'a', title: 'Kamera', date: '2025-06-20', cost: 168_000, share: 100, years: 7, group: 'other', note: '', disposed: null, source: '', externalId: null, ...a });
const booking = (b: Partial<Booking> = {}): Booking => ({ id: crypto.randomUUID(), date: '2026-12-18', title: 'X', amount: 1000, categoryId: 'edv', area: null, note: '', occasion: '', guests: '', share: null, recurringId: null, source: '', externalId: null, orderId: null, review: false, createdAt: 0, ...b });
const category = (id: string, area: Category['area'], target: string, share = 100): Category => ({ id, name: id, area, target, share, tag: '' });
const categories = [category('sales', 'income', '111'), category('edv', 'expense', '228'), category('meals', 'expense', '175', 70), category('phone', 'expense', '280', 50), category('gift', 'private', 'Anlage Sonderausgaben')];
const sum = (v: Iterable<number>) => [...v].reduce((a, b) => a + b, 0);
const titles = { income: '1', goods: '2', depreciation: '3', rooms: '4', other: '5', limited: '6', travel: '7', result: '8' };

describe('amounts', () => {
	test.each([
		['85,00', 8500], ['85.00', 8500], ['1.890,00', 189_000], ['1,890.00', 189_000], ['1.234', 123_400], ['1.234.567', 123_456_700], ['1,5', 150],
		['49,90 €', 4990], ['-12,80', -1280], ['−12,80 €', -1280], ['EUR85.00', 8500], ['0', 0], ['12.3456', 1235]
	])('%s', (input, cents) => expect(parseMoney(input)).toBe(cents));
	test.each(['', 'abc', '€', '1,2,3'])('"%s" is not an amount', (input) => expect(parseMoney(input)).toBeNull());
	test('an axis covers negative values too', () => {
		expect(axisTicks(0, 300_000, 4)).toEqual([0, 100_000, 200_000, 300_000]);
		const ticks = axisTicks(-1300, 1_242_321, 3);
		expect(ticks[0]).toBeLessThanOrEqual(-1300);
		expect(ticks.at(-1)).toBeGreaterThanOrEqual(1_242_321);
	});
});

describe('depreciation', () => {
	test('starts in the month of the purchase and adds up', () => {
		const { years } = schedule(asset());
		expect(years.get(2025)).toBe(14_000);
		expect(years.get(2026)).toBe(24_000);
		expect(years.get(2032)).toBe(10_000);
		expect(years.size).toBe(8);
		expect(sum(years.values())).toBe(168_000);
	});
	test('something from January takes no extra year', () => {
		const { years } = schedule(asset({ date: '2026-01-10', years: 5, cost: 99_900 }));
		expect([...years.keys()]).toEqual([2026, 2027, 2028, 2029, 2030]);
	});
	test('never loses a cent, whatever the price', () => {
		for (const cost of [1, 7, 99_999, 114_901, 168_003])
			for (const years of [1, 2, 3, 7, 13, 50])
				for (const month of ['01', '02', '11', '12']) {
					const s = [...schedule(asset({ cost, years, date: `2026-${month}-28` })).years.values()];
					expect(sum(s)).toBe(cost);
					expect(Math.min(...s)).toBeGreaterThanOrEqual(0);
				}
	});
	test('one year means everything right away', () => {
		expect([...schedule(asset({ years: 1, date: '2026-11-10' })).years]).toEqual([[2026, 168_000]]);
	});
	test('what is left counts when it is disposed of', () => {
		const a = asset({ disposed: '2027-03-15' });
		const y = assetYear(a, 2027);
		expect(y).toEqual({ present: true, start: 130_000, added: 0, depreciation: 6000, removed: 124_000, end: 0 });
		expect(assetYear(a, 2028).present).toBe(false);
		expect(sum(assetMonths(a, 2027))).toBe(130_000);
	});
	test('disposed of in the year of the purchase', () => {
		const y = assetYear(asset({ disposed: '2025-08-01' }), 2025);
		expect(y.depreciation).toBe(6000);
		expect(y.depreciation + y.removed).toBe(168_000);
	});
	test('months of a year add up to the year', () => {
		for (const year of [2025, 2026, 2032]) expect(sum(assetMonths(asset({ cost: 100_003 }), year))).toBe(assetYear(asset({ cost: 100_003 }), year).depreciation);
	});
	test('the book values of one year go on in the next', () => {
		for (let y = 2025; y < 2032; y++) expect(assetYear(asset(), y).end).toBe(assetYear(asset(), y + 1).start);
		expect(assetYear(asset(), 2033)).toEqual({ present: true, start: 0, added: 0, depreciation: 0, removed: 0, end: 0 });
	});
	test('only the share used for the business is depreciated', () => {
		const a = asset({ cost: 100_000, share: 70, years: 3, date: '2023-08-10' });
		expect([...schedule(a).years.values()]).toEqual([9722, 23_333, 23_333, 13_612]);
		expect(assetYear(a, 2023)).toMatchObject({ added: 70_000, end: 60_278 });
		const rows = Object.fromEntries(assetForm([a], 2024).flatMap((g) => g.rows).map((x) => [x.key, x.amount]));
		expect([rows['420'], rows['421'], rows['424'], rows['426']]).toEqual([70_000, 60_278, 23_333, 36_945]);
		// The full price decides about the limit
		expect(isLowValue(asset({ years: 1, cost: 100_000, share: 50 }))).toBe(false);
	});
	test('low value is up to 800 euros without VAT', () => {
		expect(isLowValue(asset({ years: 1, cost: 95_200 }))).toBe(true);
		expect(isLowValue(asset({ years: 1, cost: 95_201 }))).toBe(false);
		expect(isLowValue(asset({ years: 3, cost: 50_000 }))).toBe(false);
	});
});

describe('forms', () => {
	test('lines move from year to year, fields do not', () => {
		expect([lineOf('228', 2025), lineOf('228', 2026)]).toEqual([50, 51]);
		expect([lineOf('175', 2025), lineOf('175', 2026)]).toEqual([63, 64]);
		expect([lineOf('100', 2025), lineOf('100', 2026)]).toEqual([27, 29]);
		expect([formYear(2019), formYear(2025), formYear(2031)]).toEqual([2025, 2025, 2026]);
	});
	test('lines go up in every form, and only pairs share one', () => {
		for (const year of FORM_YEARS)
			FIELDS.slice(1).forEach((f, i) => {
				const before = FIELDS[i];
				if (f.rest === before.key) expect(f.lines[year]).toBe(before.lines[year]);
				else expect(f.lines[year]).toBeGreaterThan(before.lines[year]);
			});
		expect(new Set(FIELDS.map((f) => f.key)).size).toBe(FIELDS.length);
	});
	test('every starting category points to a line people may choose', () => {
		for (const s of SEEDS) expect(targetsFor(s.area)).toContain(s.target);
	});
});

describe('a year', () => {
	const data = {
		categories,
		assets: [asset(), asset({ id: 'n', title: 'Notebook', date: '2026-02-10', cost: 234_900, years: 1, group: 'office' }), asset({ id: 'm', title: 'Monitor', date: '2026-07-07', cost: 54_900, years: 1, group: 'office' })],
		bookings: [
			booking({ categoryId: 'sales', amount: 100_000, source: 'shop' }), booking({ categoryId: 'sales', amount: -4900, source: 'shop' }),
			booking({ categoryId: 'edv', amount: 3890 }), booking({ categoryId: 'meals', amount: 8500 }), booking({ categoryId: 'phone', amount: 4000 }),
			booking({ categoryId: 'gift', amount: 5000, title: 'Spende' }), booking({ categoryId: 'gift', amount: 10_000, title: 'Spende' }),
			booking({ categoryId: null, amount: 77_777 }), booking({ categoryId: 'edv', amount: null }), booking({ categoryId: 'edv', review: true }), booking({ date: '2025-12-31', amount: 99_999 })
		]
	};
	const r = report(data, 2026);
	test('counts what is complete, refunds included', () => {
		expect(r.income).toBe(95_100);
		expect(r.incomeBySource.get('shop')).toBe(95_100);
		expect(r.private).toBe(15_000);
		expect(r.expense).toBe(3890 + 5950 + 2000 + 24_000 + 234_900 + 54_900);
		expect(r.profit).toBe(r.income - r.expense);
		expect(r.count).toBe(7);
	});
	test('meals count with 70 percent, and the rest has its own field', () => {
		expect(r.fields.get('175')?.amount).toBe(5950);
		expect(r.fields.get('165')?.amount).toBe(2550);
	});
	test('a line that is a part of another is in both, but counts once', () => {
		const abroad = report({ assets: [], categories: [...categories, category('abroad', 'income', '119')], bookings: [booking({ categoryId: 'sales', amount: 10_000 }), booking({ categoryId: 'abroad', amount: 4000 }), booking({ categoryId: 'abroad', amount: -1000 })] }, 2026);
		expect(abroad.income).toBe(13_000);
		const rows = euerForm(abroad, (k) => lineOf(k, 2026), titles)[0].rows;
		expect(rows.map((x) => [x.line, x.key, x.amount, x.from])).toEqual([[12, '111', 13_000, 'sales, abroad'], [13, '119', 3000, 'abroad'], [23, '159', 13_000, '']]);
	});
	test('a booking can have its own share', () => {
		const one = (b: Partial<Booking>) => report({ ...data, assets: [], bookings: [booking({ amount: 10_000, ...b })] }, 2026);
		expect(one({ categoryId: 'edv', share: 30 }).expense).toBe(3000);
		expect(one({ categoryId: 'phone' }).expense).toBe(5000);
		expect(one({ categoryId: 'phone', share: 100 }).expense).toBe(10_000);
		expect(one({ categoryId: 'gift', share: 25 }).private).toBe(2500);
	});
	test('low value and depreciation are kept apart', () => {
		expect(r.fields.get('130')?.amount).toBe(258_900);
		expect(r.fields.get('132')?.amount).toBe(54_900);
		expect(r.depreciation).toBe(258_900);
		expect(depreciationByYear(data.assets).get(2026)).toBe(258_900);
	});
	test('the months and the lines add up to the year', () => {
		expect(sum(r.months.map((m) => m.income))).toBe(r.income);
		expect(sum(r.months.map((m) => m.expense))).toBe(r.expense);
		const rows = euerForm(r, (k) => lineOf(k, 2026), titles).flatMap((g) => g.rows);
		const rests = ['164', '165', '162', '168'];
		expect(sum(rows.filter((x) => !x.sum && x.key !== '111' && !rests.includes(x.key)).map((x) => x.amount))).toBe(r.expense);
		expect(rows.find((x) => x.key === '219')).toMatchObject({ line: 98, amount: r.profit });
	});
	test('the register matches line 34 and leaves low value out', () => {
		const groups = assetForm(data.assets, 2026);
		const rows = Object.fromEntries(groups.flatMap((g) => g.rows).map((x) => [x.key, x.amount]));
		expect(rows['490']).toBe(r.fields.get('130')?.amount);
		expect(rows['410']).toBe(234_900);
		expect(rows['416']).toBeUndefined();
		expect(rows['420'] - 168_000).toBe(0);
		expect(rows['421'] - rows['424']).toBe(rows['426']);
		expect(ASSET_ROWS.office.cost).toEqual([48, '410']);
	});
	test('private spending is sorted by form', () => {
		expect(privateForm(data, 2026, (n) => `${n}x`)).toEqual([{ id: 'Anlage Sonderausgaben', title: 'Anlage Sonderausgaben', rows: [expect.objectContaining({ label: 'Spende', from: '2x', amount: 15_000 })] }]);
	});
	test('years have no gaps', () => {
		expect(yearsWith(data, 2027)).toEqual([2027, 2026, 2025]);
		expect([...depreciationByYear(data.assets).keys()]).toEqual([2025, 2026, 2027, 2028, 2029, 2030, 2031, 2032]);
		expect(yearsWith({ bookings: [], assets: [], categories: [] }, 2026)).toEqual([2026]);
	});
});
