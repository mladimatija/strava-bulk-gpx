// CSV summary of exported activities - the `activities.csv` inside bulk zips
// (mirroring Strava's own account archive) and the toolbar's "Export list".
//
// Columns are whatever Strava's table shows, labelled by its own (localized)
// headers, so we never hard-code Strava's column layout - plus the date as
// YYYY-MM-DD, because Strava's own Date column is display text in the
// athlete's format and doesn't sort.

import { t } from './i18n.ts';
import type { ActivityRow } from './types.ts';

/**
 * Quote a cell per RFC 4180, and defuse values a spreadsheet would run as a
 * formula (OWASP "CSV injection") - activity titles are free text.
 */
function csvCell(value: string): string {
	const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
	return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * Build the CSV. `files` maps activity id → path inside the zip; pass it to
 * add a File column (bulk zips), omit it for a list-only export.
 *
 * Starts with a UTF-8 BOM so Excel doesn't mangle non-ASCII titles, and uses
 * CRLF line endings per RFC 4180.
 */
export function activitiesCsv(activities: ActivityRow[], files?: Map<string, string>): string {
	// Union of column labels in first-seen order. Every row comes from the
	// same table, so in practice this is just that table's header.
	const labels: string[] = [];
	for (const a of activities) {
		for (const col of a.columns) if (!labels.includes(col.label)) labels.push(col.label);
	}

	const header = [t('csvActivityId'), t('csvActivityUrl'), ...(files ? [t('csvFile')] : []), t('csvDate'), ...labels];
	const lines = [header];
	for (const a of activities) {
		const values = new Map(a.columns.map((col) => [col.label, col.value]));
		lines.push([
			a.id,
			new URL(`/activities/${a.id}`, location.origin).href,
			...(files ? [files.get(a.id) ?? ''] : []),
			a.date ?? '',
			...labels.map((label) => values.get(label) ?? ''),
		]);
	}
	return toCsv(lines);
}

/** Rows of cells as CSV text: a UTF-8 BOM, RFC 4180 quoting, CRLF line endings. */
function toCsv(rows: string[][]): string {
	return '\uFEFF' + rows.map((cells) => cells.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/**
 * Parse CSV text into rows of cells, per RFC 4180: quoted fields may contain
 * commas, doubled quotes and line breaks. A leading BOM is ignored.
 */
export function parseCsv(text: string): string[][] {
	const src = text.replace(/^\uFEFF/, '');
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = '';
	let quoted = false;
	for (let i = 0; i < src.length; i++) {
		const ch = src[i]!;
		if (quoted) {
			if (ch !== '"') cell += ch;
			else if (src[i + 1] === '"') cell += src[++i];
			else quoted = false;
		} else if (ch === '"') {
			quoted = true;
		} else if (ch === ',') {
			row.push(cell);
			cell = '';
		} else if (ch === '\n' || ch === '\r') {
			if (ch === '\r' && src[i + 1] === '\n') i++;
			row.push(cell);
			rows.push(row);
			row = [];
			cell = '';
		} else {
			cell += ch;
		}
	}
	if (cell !== '' || row.length > 0) {
		row.push(cell);
		rows.push(row);
	}
	return rows;
}

/** Where the File column sits in a summary built with `files`: after the id and the URL. */
const FILE_COLUMN = 2;

/**
 * Add a run's summary (`added`, from {@link activitiesCsv} with `files`) to
 * the one already in a backup folder (`existing`), so the folder keeps one
 * list of everything in it instead of the last run's rows only.
 *
 * Rows are matched by their File cell - one file, one row: a file written
 * again replaces its row in place, new files are appended. Columns are
 * matched by header, so a table that gained a column, or a run in another
 * language, widens the list instead of misaligning it.
 *
 * An `existing` that isn't one of our summaries (no header, or fewer columns
 * than ours always has) is replaced by `added`.
 */
export function mergeCsv(existing: string, added: string): string {
	const [oldHeader, ...oldRows] = parseCsv(existing);
	const [newHeader, ...newRows] = parseCsv(added);
	if (!newHeader) return existing;
	if (!oldHeader || oldHeader.length <= FILE_COLUMN) return added;

	// The first columns are fixed (id, URL, File, date); the rest are the
	// table's, matched by label. Cells are re-quoted on the way out, and the
	// `'` that defuses a formula survives the round trip.
	const fixed = FILE_COLUMN + 2;
	const labels = [...oldHeader.slice(fixed)];
	for (const label of newHeader.slice(fixed)) if (!labels.includes(label)) labels.push(label);
	const realign = (header: string[], row: string[]): string[] => [
		...Array.from({ length: fixed }, (_, i) => row[i] ?? ''),
		...labels.map((label) => {
			const at = header.indexOf(label, fixed);
			return at === -1 ? '' : (row[at] ?? '');
		}),
	];

	const byFile = new Map<string, string[]>();
	for (const row of oldRows) byFile.set(row[FILE_COLUMN] ?? '', realign(oldHeader, row));
	for (const row of newRows) byFile.set(row[FILE_COLUMN] ?? '', realign(newHeader, row));
	return toCsv([[...newHeader.slice(0, fixed), ...labels], ...byFile.values()]);
}

/**
 * Activity ids from a CSV whose first column holds them: our own
 * `activities.csv` / "Export list", or the one in Strava's account archive.
 * The header and any non-numeric first cell are skipped.
 */
export function activityIdsFromCsv(text: string): string[] {
	const ids = new Set<string>();
	for (const [first] of parseCsv(text)) {
		const id = first?.trim();
		if (id && /^\d+$/.test(id)) ids.add(id);
	}
	return [...ids];
}
