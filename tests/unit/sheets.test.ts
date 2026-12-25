import { describe, expect, test } from 'vitest';
import * as XLSX from 'xlsx';
import ZAHL from 'xlsx/dist/xlsx.zahl.mjs';
import { readTables } from '../../src/lib/client/read-tables.ts';
import { convert, CUSTOM, inspect, readDate, readSheet, readShare, readYears } from '../../src/lib/domain/sheets.ts';

describe('dates', () => {
	test.each([['24.12.2026', '2026-12-24'], ['1.2.26', '2026-02-01'], ['2026-12-24T10:00:00', '2026-12-24'], ['12/24/2026', '2026-12-24'], ['24/12/2026', '2026-12-24'], ['31.02.2026', null], ['10.08.2023 via Amazon', '2023-08-10'], ['am 1.7.2023', '2023-07-01'], ['ca. 3/4/23', '2023-04-03'], ['1. Juli 2023', '2023-07-01'], ['am 3. März 2024 bei IKEA', '2024-03-03'], ['Rechnung 2023', null], ['1.234,50', null], ['10.08.', null], ['Summe', null]])('%s', (input, iso) => expect(readDate(input)).toBe(iso));
	test('a day without a year takes the one of the sheet', () => {
		expect(readDate('am 10.08.', '2023')).toBe('2023-08-10');
		expect(readDate('1. Juli', '2023')).toBe('2023-07-01');
		expect(readDate('30. – 36. Monat', '2023')).toBeNull();
	});
	test('a date cell keeps its day', () => expect(readDate(new Date(2026, 0, 1))).toBe('2026-01-01'));
});

const expenses = [['Ausgaben 2025'], ['Datum', 'Was', 'Art', 'Brutto'], ['03.01.2025', 'Hosting', 'EDV', '38,90 €'], ['03.01.2025', 'Hosting', 'EDV', '38,90 €'], ['04.01.2025', 'Hotel', 'Reise', '1.238,00'], ['kaputt', 'Ohne Datum', 'EDV', '5,00'], [], ['', 'Summe', '', '1.315,80']];

describe('years of use', () => {
	test.each([['30. – 36. Monat à 70 % auf 3 Jahre', 3], ['3 Jahre', 3], ['auf 13 Jahre', 13], ['3-jährig', null], ['36 Monate', 3], ['5', 5], [7, 7], ['30. – 36. Monat', null], ['', null], ['99 Jahre', 50], ['1 Jahr', 1]])('%s', (cell, years) => expect(readYears(cell)).toBe(years));
	test('a share next to them', () => {
		expect(readShare('30. – 36. Monat à 70 % auf 3 Jahre')).toBe(70);
		expect(readShare('100 % auf 3 Jahre')).toBeNull();
		expect(readShare('3 Jahre')).toBeNull();
	});
	const table = (name: string, months: string) => readSheet(name, [['Was', 'Wann', 'Preis', 'Abschreibung'], ['iPad', '10.08.2023 via Amazon', '1.000,00 €', `${months} Monat à 70 % auf 3 Jahre`], ['Stuhl', 'am 1.7.2023', '500', `${months} Monat auf 13 Jahre`]])!;
	const sheets = () => [table('AfA 2025', '18. – 29.'), table('AfA 2026', '30. – 36.')].map((s) => ({ ...s, columns: { ...s.columns, date: 1 } }));
	test('a purchase in the table of every year is added once', () => {
		expect(sheets()[0]).toMatchObject({ role: 'asset', columns: { title: 0, amount: 2, years: 3 } });
		const { rows } = convert(sheets());
		expect(rows.map((r) => [r.title, r.date, r.amount, r.years])).toEqual([['iPad', '2023-08-10', 100_000, 3], ['Stuhl', '2023-07-01', 50_000, 13]]);
		expect(rows[0].note).toBe('10.08.2023 via Amazon\n18. – 29. Monat à 70 % auf 3 Jahre');
	});
	test('the share only counts if wanted', () => {
		expect(inspect(sheets()[0]).shares).toEqual([70]);
		expect(convert(sheets().map((s) => ({ ...s, useShare: true }))).rows.map((r) => [r.amount, r.share])).toEqual([[100_000, 70], [50_000, 100]]);
		expect(convert(sheets()).rows.map((r) => r.share)).toEqual([100, 100]);
	});
	test('equal rows in one table are two purchases', () => {
		const s = sheets()[0];
		expect(convert([{ ...s, rows: [s.rows[0], s.rows[0]] }]).rows).toHaveLength(2);
	});
});

describe('tables', () => {
	test('finds the header, the columns, and what it is about', () => {
		const sheet = readSheet('Ausgaben 2025', expenses)!;
		expect(sheet.headers).toEqual(['Datum', 'Was', 'Art', 'Brutto']);
		expect(sheet.columns).toEqual({ date: 0, title: 1, category: 2, amount: 3, years: -1 });
		expect(sheet.role).toBe('expense');
		expect(readSheet('Einnahmen', [['Datum', 'Betrag', 'Kunde'], ['1.1.2025', '1', 'A']])?.role).toBe('income');
		expect(readSheet('Privat', [['Datum', 'Betrag', 'Zweck'], ['1.1.2025', '1', 'A']])?.role).toBe('private');
		expect(readSheet('Anlagen', [['Gekauft', 'Kosten', 'Bezeichnung', 'Nutzungsdauer'], ['1.1.2025', '1', 'A', '3']])?.role).toBe('asset');
		expect(readSheet('Notizen', [['Notiz', 'Wer'], ['x', 'y']])?.role).toBe('skip');
		expect(readSheet('Leer', [])).toBeNull();
	});
	test('equal rows stay two, sums are left out, and IDs are the same next time', () => {
		const sheet = readSheet('Ausgaben 2025', expenses)!;
		const a = convert([sheet]);
		expect(a.rows.map((r) => r.amount)).toEqual([3890, 3890, 123_800, 500]);
		expect(a.unusable).toBe(0);
		expect(new Set(a.rows.map((r) => r.externalId)).size).toBe(4);
		expect(convert([sheet]).rows).toEqual(a.rows);
	});
	test('without a date, the last day of the year stands in', () => {
		const rows = [['Datum', 'Was', 'Betrag'], ['', 'Gebühren', '12,00'], ['unklar', 'Porto', '5,00'], ['', '', '17,00', 'x'], ['', 'Zwischensumme', '17,00'], ['3.2.2024', 'Hosting', '9,00']];
		const named = readSheet('Ausgaben 2025', rows)!;
		expect(named.year).toBe('2025');
		expect(inspect(named).undated).toBe(2);
		const { rows: out, undated, unusable } = convert([named]);
		expect(out.map((r) => [r.date, r.placeholder, r.note])).toEqual([['2025-12-31', true, ''], ['2025-12-31', true, 'unklar'], ['2024-02-03', false, '']]);
		expect([undated, unusable]).toEqual([2, 1]);
		expect(readSheet('Tabelle 1', rows, 'Buchhaltung 2023.numbers')?.year).toBe('2023');
		expect(readSheet('Tabelle 1', [['Kosten 2022'], ...rows])?.year).toBe('2022');
		expect(readSheet('Tabelle 1', rows)?.year).toBe('2024');
		const nowhere = readSheet('Tabelle 1', rows.slice(0, 5))!;
		expect(nowhere.year).toBe('');
		expect(convert([nowhere]).rows).toHaveLength(0);
	});
	test('a table without any date column', () => {
		const sheet = readSheet('Spenden 2025', [['Zweck', 'Betrag'], ['Verein', '50']])!;
		expect(convert([sheet]).rows[0]).toMatchObject({ title: 'Verein', date: '2025-12-31', amount: 5000 });
	});
	test('one own category for the whole sheet', () => {
		const sheet = readSheet('Ausgaben 2025', expenses)!;
		const { rows } = convert([{ ...sheet, category: ' Altes Konto ', columns: { ...sheet.columns, category: CUSTOM } }]);
		expect(new Set(rows.map((r) => r.category))).toEqual(new Set(['Altes Konto']));
		expect(rows.map((r) => r.externalId)).toEqual(convert([sheet]).rows.map((r) => r.externalId));
	});
	test('expenses noted as negative numbers', () => {
		const sheet = readSheet('Ausgaben', [['Datum', 'Was', 'Betrag'], ['1.1.2025', 'A', -10], ['2.1.2025', 'B', -20], ['3.1.2025', 'Erstattung', 5]])!;
		expect(convert([sheet]).rows.map((r) => r.amount)).toEqual([1000, 2000, -500]);
	});
});

const file = (data: BlobPart, name: string) => new File([data], name);

describe('files', () => {
	const book = () => {
		const wb = XLSX.utils.book_new();
		XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Datum', 'Was', 'Betrag'], [new Date(2025, 0, 3), 'Hosting', 38.9], [new Date(2025, 11, 31), 'Hotel', 120]], { cellDates: true }), 'Ausgaben 2025');
		XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Datum', 'Kunde', 'Betrag'], ['01.02.2025', 'Beispiel', 1480]]), 'Einnahmen 2025');
		return wb;
	};
	test('a Numbers file with several sheets', async () => {
		const data = XLSX.write(book(), { type: 'array', bookType: 'numbers', numbers: ZAHL });
		const sheets = await readTables(file(data, 'Buchhaltung.numbers'));
		expect(sheets.map((s) => [s.name, s.role, s.rows.length])).toEqual([['Ausgaben 2025', 'expense', 2], ['Einnahmen 2025', 'income', 1]]);
		expect(convert(sheets).rows.map((r) => [r.date, r.amount])).toEqual([['2025-01-03', 3890], ['2025-12-31', 12_000], ['2025-02-01', 148_000]]);
	});
	test('an Excel file', async () => {
		const sheets = await readTables(file(XLSX.write(book(), { type: 'array', bookType: 'xlsx' }), 'b.xlsx'));
		expect(convert(sheets).rows.map((r) => [r.date, r.amount])).toEqual([['2025-01-03', 3890], ['2025-12-31', 12_000], ['2025-02-01', 148_000]]);
	});
	test('CSV with semicolons, also in the encoding of old Excel versions', async () => {
		const csv = 'Datum;Was;Betrag\r\n03.01.2025;Gebühr;"1.234,50"\r\n';
		const latin = Uint8Array.from(csv, (c) => c.charCodeAt(0));
		for (const data of [csv, '\ufeff' + csv, latin]) {
			const sheets = await readTables(file(data, 'Ausgaben 2025.csv'));
			expect(sheets[0].name).toBe('Ausgaben 2025');
			expect(convert(sheets).rows[0]).toMatchObject({ title: 'Gebühr', amount: 123_450, date: '2025-01-03' });
		}
	});
});
