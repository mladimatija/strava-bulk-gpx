// Unit tests for scripts/release-notes.js: cutting a version's section out of
// the changelog, and putting it into a release description.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { changelogSection, withNotes } from '../../scripts/release-notes.js';

const CHANGELOG = `# Changelog

Intro.

## [Unreleased]

## [1.2.0] - 2026-11-07

### Added

- **Thing.** Details.

### Fixed

- A fix.

## [1.1.0] - 2026-11-05

### Added

- Older thing.

## [1.0.0] - 2026-05-14

Initial public release.

[1.0.0]: https://example.com/v1.0.0
`;

void test('a version’s section runs from under its heading to the next version', () => {
	assert.equal(changelogSection(CHANGELOG, '1.2.0'), '### Added\n\n- **Thing.** Details.\n\n### Fixed\n\n- A fix.');
	assert.equal(changelogSection(CHANGELOG, 'v1.1.0'), '### Added\n\n- Older thing.');
});

void test('the last section stops at the link references', () => {
	assert.equal(changelogSection(CHANGELOG, '1.0.0'), 'Initial public release.');
});

void test('a version without a section, or with an empty one, has no notes', () => {
	assert.equal(changelogSection(CHANGELOG, '9.9.9'), null);
	assert.equal(changelogSection(CHANGELOG, 'Unreleased'), null);
	// "1.2" must not match "1.2.0".
	assert.equal(changelogSection(CHANGELOG, '1.2'), null);
});

void test('notes go ahead of an existing description, which is kept', () => {
	const generated = "## What's Changed\n* A PR by @someone\n\n**Full Changelog**: https://example.com/compare";
	const body = withNotes(generated, '### Added\n\n- Thing.');
	assert.equal(body, `<!-- changelog:start -->\n### Added\n\n- Thing.\n<!-- changelog:end -->\n\n${generated}\n`);
	assert.equal(withNotes('', 'Notes.'), '<!-- changelog:start -->\nNotes.\n<!-- changelog:end -->\n');
});

void test('running again replaces the notes instead of stacking them', () => {
	const first = withNotes('**Full Changelog**: link', 'Old notes.');
	const second = withNotes(first, 'New notes.');
	assert.equal(second, '<!-- changelog:start -->\nNew notes.\n<!-- changelog:end -->\n\n**Full Changelog**: link\n');
	assert.equal(withNotes(second, 'New notes.'), second);
	// Text someone added above the block by hand stays too.
	const edited = `A word from the author.\n\n${second}`;
	assert.ok(withNotes(edited, 'Newer.').startsWith('A word from the author.\n\n<!-- changelog:start -->\nNewer.'));
});

void test('every released version in the real changelog has notes', () => {
	const changelog = readFileSync(path.resolve(import.meta.dirname, '../../CHANGELOG.md'), 'utf8');
	const versions = [...changelog.matchAll(/^## \[(\d+\.\d+\.\d+)\]/gm)].map((m) => m[1]);
	assert.ok(versions.length >= 7);
	for (const version of versions) assert.ok(changelogSection(changelog, version), version);
});
