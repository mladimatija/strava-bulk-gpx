/**
 * Shared types for the extension. Keeping them in one module avoids circular
 * imports between content.ts and downloader.ts.
 */

/** One visible table cell, labelled by its column header (e.g. "Distance" → "10.07 km"). */
export interface ActivityColumn {
	label: string;
	value: string;
}

/** An activity surfaced from a Strava table row into our toolbar/downloader. */
export interface ActivityRow {
	/** Numeric Strava activity id, kept as a string for stable map/set keys. */
	id: string;
	/** Title text extracted from the row's first activity link. */
	name: string;
	/** Sport label, e.g. "Run", "Hike", "Workout". Best-effort. */
	sport_type: string;
	/**
	 * When the activity took place, as YYYY-MM-DD, read from the table's Date
	 * column (see dates.ts). Null when the date couldn't be read unambiguously.
	 */
	date: string | null;
	/**
	 * Whether the row shows a positive distance. Activities without one have
	 * no GPX or TCX export - only Original, when a file was uploaded.
	 */
	hasGps: boolean;
	/**
	 * The row's cells as Strava rendered them, captured when the row was
	 * selected - the row may be on another page by the time we export, so
	 * the CSV can't re-read it from the DOM.
	 */
	columns: ActivityColumn[];
}

/** Per-activity failure record returned by the bulk downloader. */
export interface BulkFailure {
	id: string;
	reason: string;
}

/** Final result of a bulk operation. */
export interface BulkResult {
	/** Count of activities that produced a usable GPX. */
	ok: number;
	/** Per-activity failures, in completion order. */
	failed: BulkFailure[];
	/** How many zips were saved - more than 1 when a large download was split. */
	parts: number;
}

/**
 * Discriminated event the bulk downloader emits so the UI can show progress.
 * Always update the spinner-bearing status when one of these arrives.
 *
 *   - 'downloading' - emitted before the first fetch and after every fetch
 *     completion (success or fail) with a running counter.
 *   - 'zipping'     - emitted once when bulk downloads switch from fetching
 *     to assembling the JSZip archive.
 *   - 'merging'     - emitted once when a merged-GPX run switches from
 *     fetching to parsing/combining the individual `<trk>` blocks into a
 *     single output document.
 *   - 'throttled'   - Strava answered HTTP 429; every worker pauses for
 *     `seconds` before retrying. Fetches that settle during the pause
 *     re-emit it (with the remaining wait) instead of 'downloading'.
 */
export type ProgressEvent =
	| { stage: 'downloading'; completed: number; total: number }
	| { stage: 'zipping' }
	| { stage: 'merging' }
	| { stage: 'throttled'; seconds: number };

export type ProgressCallback = (event: ProgressEvent) => void;

/** Status kinds the toolbar can display. Maps to colour via data-kind in CSS. */
export type StatusKind = '' | 'info' | 'ok' | 'warn' | 'err';

/**
 * Which Strava export endpoint to hit. Maps directly to the URL segment:
 *   - 'gpx'      → /activities/<id>/export_gpx (route + waypoints, GPS-only)
 *   - 'tcx'      → /activities/<id>/export_tcx (route + HR/cadence/power lanes)
 *   - 'original' → /activities/<id>/export_original (raw file the user uploaded;
 *                  usually .fit from Garmin/Wahoo/etc., sometimes .gpx/.tcx)
 *
 * For 'gpx' and 'tcx' we know the extension up-front and name files
 * `strava_<id>.<ext>`. For 'original' the extension depends on what was
 * uploaded, so we parse `Content-Disposition` from Strava's response or fall
 * back to whatever the server suggested.
 */
export type ExportFormat = 'gpx' | 'tcx' | 'original';

/**
 * How exported files are named (see `activityFilePath` in downloader.ts):
 *   - 'id'    → `strava_<id>.gpx`; Original keeps Strava's suggested name
 *   - 'title' → `<id>_<title>.gpx` - the id prefix keeps names unique and
 *               sorts them in upload order
 *   - 'sport' → `<sport>/<id>_<title>.gpx` in zips and folder backups; single
 *               downloads can't create folders, so they get the 'title' name
 *   - 'date'  → `<YYYY-MM-DD>_<title>.gpx`, sorting files by when they
 *               happened; the 'title' name when the date is unknown
 */
export type NamePattern = 'id' | 'title' | 'sport' | 'date';

/**
 * How a GPX merge combines activities (a TCX merge always makes one activity):
 *   - 'tracks' → one `<trk>` per activity, to view a trip in a mapping tool
 *   - 'single' → one `<trk>` with a `<trkseg>` per activity, to upload back
 *                to Strava as a single activity
 *   - 'geojson' → a GeoJSON FeatureCollection with a line per activity, for
 *                 web maps and GIS tools
 */
export type MergeMode = 'tracks' | 'single' | 'geojson';
