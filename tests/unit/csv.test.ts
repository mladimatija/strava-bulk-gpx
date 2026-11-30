// Unit tests for the activity list CSV (csv.ts): its columns, quoting,
// formula defusing, and reading activity ids back out of a CSV.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import './helpers/dom.ts';
import { activitiesCsv, activityIdsFromCsv, mergeCsv, parseCsv } from '../../src/csv.ts';
import type { ActivityRow } from '../../src/types.ts';

function row(id: string, name: string, extra: Partial<ActivityRow> = {}): ActivityRow {
	return {
		id,
		name,
		sport_type: 'Run',
		date: '2026-05-06',
		hasGps: true,
		columns: [
			{ label: 'Sport', value: 'Run' },
			{ label: 'Title', value: name },
			{ label: 'Distance', value: '10.07 km' },
		],
		...extra,
	};
}

void test('a list export has id, URL, ISO date and the table columns under their own headers', () => {
	const csv = activitiesCsv([row('1', 'Morning Run')]);
	assert.ok(csv.startsWith('﻿'), 'starts with a BOM for Excel');
	assert.ok(csv.endsWith('\r\n'));
	assert.deepEqual(parseCsv(csv), [
		['Activity ID', 'URL', 'Date (YYYY-MM-DD)', 'Sport', 'Title', 'Distance'],
		['1', 'https://www.strava.com/activities/1', '2026-05-06', 'Run', 'Morning Run', '10.07 km'],
	]);
});

void test('a zip summary adds the File column, and an unread date is left empty', () => {
	const files = new Map([['1', 'Run/1_Morning Run.gpx']]);
	const rows = parseCsv(activitiesCsv([row('1', 'Morning Run', { date: null }), row('2', 'Other')], files));
	assert.deepEqual(rows[0]!.slice(0, 4), ['Activity ID', 'URL', 'File', 'Date (YYYY-MM-DD)']);
	assert.deepEqual(rows[1]!.slice(2, 4), ['Run/1_Morning Run.gpx', '']);
	assert.equal(rows[2]![2], '');
});

void test('commas, quotes and line breaks survive a round trip', () => {
	const title = 'Lunch, "easy"\nwith Ana';
	const rows = parseCsv(activitiesCsv([row('1', title)]));
	assert.equal(rows[1]![4], title);
});

void test('cells a spreadsheet would run as a formula are defused', () => {
	for (const title of ['=HYPERLINK("http://x")', '+1', '-1', '@SUM(A1)']) {
		const rows = parseCsv(activitiesCsv([row('1', title)]));
		assert.equal(rows[1]![4], `'${title}`);
	}
});

void test('columns are the union of every row’s, in first-seen order', () => {
	const other = row('2', 'Ride', { columns: [{ label: 'Elevation', value: '587 m' }] });
	const rows = parseCsv(activitiesCsv([row('1', 'Run'), other]));
	assert.deepEqual(rows[0]!.slice(3), ['Sport', 'Title', 'Distance', 'Elevation']);
	assert.deepEqual(rows[2]!.slice(3), ['', '', '', '587 m']);
});

void test('activity ids are read from the first column, skipping the header and duplicates', () => {
	const ours = activitiesCsv([row('9000000001', 'A'), row('9000000002', 'B')]);
	assert.deepEqual(activityIdsFromCsv(ours), ['9000000001', '9000000002']);
	const stravaArchive = 'Activity ID,Activity Date,Activity Name\r\n123,"May 6, 2026",Run\r\n123,x,y\r\n456,x,y\r\n';
	assert.deepEqual(activityIdsFromCsv(stravaArchive), ['123', '456']);
	assert.deepEqual(activityIdsFromCsv('name,id\r\nRun,1\r\n'), []);
});

void test('a folder list keeps earlier runs: new files are appended, rewritten ones replaced in place', () => {
	const first = activitiesCsv(
		[row('1', 'Morning Run'), row('2', 'Lunch Ride')],
		new Map([
			['1', 'strava_1.gpx'],
			['2', 'strava_2.gpx'],
		]),
	);
	// A retry writes activity 3; a later run rewrites activity 1 under a new title.
	const retry = activitiesCsv([row('3', 'Evening Walk')], new Map([['3', 'strava_3.gpx']]));
	const later = activitiesCsv([row('1', 'Morning Run (renamed)')], new Map([['1', 'strava_1.gpx']]));
	const rows = parseCsv(mergeCsv(mergeCsv(first, retry), later));
	assert.deepEqual(
		rows.slice(1).map((r) => [r[0], r[2], r[5]]),
		[
			['1', 'strava_1.gpx', 'Morning Run (renamed)'],
			['2', 'strava_2.gpx', 'Lunch Ride'],
			['3', 'strava_3.gpx', 'Evening Walk'],
		],
	);
	assert.equal(rows.length, 4);
});

void test('the same activity in two files keeps both rows', () => {
	const gpx = activitiesCsv([row('1', 'Run')], new Map([['1', 'strava_1.gpx']]));
	const tcx = activitiesCsv([row('1', 'Run')], new Map([['1', 'strava_1.tcx']]));
	const files = parseCsv(mergeCsv(gpx, tcx))
		.slice(1)
		.map((r) => r[2]);
	assert.deepEqual(files, ['strava_1.gpx', 'strava_1.tcx']);
});

void test('merged lists line columns up by header, and survive formulas and quotes', () => {
	const old = activitiesCsv([row('1', '=SUM(A1), "x"')], new Map([['1', 'a.gpx']]));
	const wider = row('2', 'Ride', {
		columns: [
			{ label: 'Elevation', value: '587 m' },
			{ label: 'Title', value: 'Ride' },
		],
	});
	const rows = parseCsv(mergeCsv(old, activitiesCsv([wider], new Map([['2', 'b.gpx']]))));
	assert.deepEqual(rows[0]!.slice(4), ['Sport', 'Title', 'Distance', 'Elevation']);
	assert.deepEqual(rows[1]!.slice(4), ['Run', '\'=SUM(A1), "x"', '10.07 km', '']);
	assert.deepEqual(rows[2]!.slice(4), ['', 'Ride', '', '587 m']);
	// Merging is idempotent: the defusing apostrophe isn't doubled.
	const again = mergeCsv(mergeCsv(old, old), old);
	assert.equal(again, old);
});

void test('a file that is not one of our lists is replaced', () => {
	const ours = activitiesCsv([row('1', 'Run')], new Map([['1', 'a.gpx']]));
	assert.equal(mergeCsv('', ours), ours);
	assert.equal(mergeCsv('just,two\r\n1,2\r\n', ours), ours);
});
