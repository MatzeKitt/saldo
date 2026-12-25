import { readSheet, type Cell, type Sheet } from '../domain/sheets.ts';

/** Reads every table of a file. The libraries are only loaded when somebody imports something. */
export async function readTables(file: File): Promise<Sheet[]> {
	const data = await file.arrayBuffer();
	if (/\.(csv|tsv|txt)$/i.test(file.name)) {
		const { default: Papa } = await import('papaparse');
		const { data: rows } = Papa.parse<string[]>(decode(data), { skipEmptyLines: 'greedy' });
		const sheet = readSheet(file.name.replace(/\.\w+$/, ''), rows, file.name);
		return sheet ? [sheet] : [];
	}
	const XLSX = await import('xlsx');
	const book = XLSX.read(data, { cellDates: true });
	return book.SheetNames.flatMap((name) => {
		const rows = XLSX.utils.sheet_to_json<Cell[]>(book.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false });
		return readSheet(name, rows, file.name) ?? [];
	});
}

/** Tables exported by older Excel versions are not UTF-8. */
function decode(data: ArrayBuffer): string {
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(data);
	} catch {
		return new TextDecoder('windows-1252').decode(data);
	}
}
