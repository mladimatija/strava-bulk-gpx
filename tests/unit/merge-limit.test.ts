// Unit test for the merge size limit (downloadMerged): fetching stops, and
// the run fails with a reason, once the files add up to more than a tab can
// combine. `fetch` is stubbed; nothing is saved, so no document is needed.

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { gpx } from './helpers/dom.ts';
import { downloadMerged } from '../../src/downloader.ts';
import type { ActivityRow } from '../../src/types.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

function activities(count: number): ActivityRow[] {
	return Array.from({ length: count }, (_, i) => ({
		id: String(9000000001 + i),
		name: `Run ${i + 1}`,
		sport_type: 'Run',
		date: null,
		hasGps: true,
		columns: [],
	}));
}

/** Serve every export as the same GPX, counting requests; honours the abort signal. */
function serveGpx(body: string): { requests: () => number } {
	let requests = 0;
	globalThis.fetch = ((_url: string, init?: RequestInit) => {
		requests++;
		if (init?.signal?.aborted) return Promise.reject(new DOMException('aborted', 'AbortError'));
		return Promise.resolve(new Response(body, { status: 200, headers: { 'content-type': 'application/gpx+xml' } }));
	}) as typeof fetch;
	return { requests: () => requests };
}

const body = gpx('run', '2026-05-06T07:00:00.000Z', [
	[45, 13],
	[45.01, 13.01],
]);

void test('a merge past the size limit stops fetching and says why', async () => {
	const served = serveGpx(body);
	// Room for two files and a bit: the third tips it over.
	await assert.rejects(
		downloadMerged(activities(30), 'gpx', 'tracks', { mergeMaxChars: body.length * 2 + 10 }),
		/Too much to merge into one file: the tracks add up to more than 0 MB/,
	);
	assert.ok(served.requests() < 10, `kept fetching: ${served.requests()} requests`);
});

void test('a Cancel during a merge is reported as a cancel, not as too large', async () => {
	serveGpx(body);
	const controller = new AbortController();
	controller.abort();
	await assert.rejects(
		downloadMerged(activities(5), 'gpx', 'tracks', { mergeMaxChars: 1, signal: controller.signal }),
		(err: unknown) => err instanceof DOMException && err.name === 'AbortError',
	);
});
