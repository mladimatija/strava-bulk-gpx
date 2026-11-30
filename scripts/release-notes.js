// Release notes from CHANGELOG.md: the section a version has there, ready to
// be a GitHub release's description.
//
//   node scripts/release-notes.js 1.6.0                  → that section
//   node scripts/release-notes.js v1.6.0 --into body.md  → body.md's text with
//                                                          the section put in
//
// Used by release.yml for a new release and by release-notes.yml to (re)write
// the notes of releases that exist. The section is wrapped in a pair of HTML
// comments, invisible on GitHub, so that a later run can find and replace it
// and leave the rest of a description - GitHub's generated "What's Changed"
// list, anything added by hand - alone.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const START = '<!-- changelog:start -->';
const END = '<!-- changelog:end -->';

/**
 * The body of `version`'s section in a Keep a Changelog file: everything
 * under its `## [x.y.z] - date` heading up to the next version's heading or
 * the link references at the end. Null when the version has no section.
 */
export function changelogSection(changelog, version) {
	const wanted = version.replace(/^v/, '');
	const lines = changelog.split(/\r?\n/);
	const start = lines.findIndex((line) => line.startsWith(`## [${wanted}]`));
	if (start === -1) return null;
	let end = lines.findIndex((line, i) => i > start && (/^## \[/.test(line) || /^\[[^\]]+\]:\s/.test(line)));
	if (end === -1) end = lines.length;
	const body = lines
		.slice(start + 1, end)
		.join('\n')
		.trim();
	return body === '' ? null : body;
}

/**
 * `body` (a release's current description, possibly empty) with `notes` as
 * its changelog block: replacing the block a previous run put there, or
 * placed ahead of what's there now.
 */
export function withNotes(body, notes) {
	const block = `${START}\n${notes}\n${END}`;
	const from = body.indexOf(START);
	const to = body.indexOf(END);
	if (from !== -1 && to > from) {
		return `${body.slice(0, from)}${block}${body.slice(to + END.length)}`.trim() + '\n';
	}
	const rest = body.trim();
	return rest === '' ? `${block}\n` : `${block}\n\n${rest}\n`;
}

async function main() {
	const [version, flag, file] = process.argv.slice(2);
	if (!version || (flag !== undefined && (flag !== '--into' || !file))) {
		console.error('Usage: node scripts/release-notes.js <version> [--into <file with the current description>]');
		process.exit(2);
	}
	const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
	const notes = changelogSection(await readFile(path.join(root, 'CHANGELOG.md'), 'utf8'), version);
	if (notes === null) {
		console.error(`CHANGELOG.md has no section for ${version}`);
		process.exit(1);
	}
	process.stdout.write(withNotes(file ? await readFile(file, 'utf8') : '', notes));
}

// Only when run as a script, so the tests can import the functions.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
