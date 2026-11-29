// Unit tests keeping the message files honest: the generated English
// fallback matches `_locales/en/messages.json`, and every locale has every
// message with the same placeholders.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { EN_MESSAGES } from '../../src/i18n-messages.ts';
import { t, tn } from '../../src/i18n.ts';

interface Message {
	message: string;
	placeholders?: Record<string, { content: string }>;
}
type Messages = Record<string, Message>;

const localesDir = path.resolve(import.meta.dirname, '../../_locales');

function load(locale: string): Messages {
	return JSON.parse(readFileSync(path.join(localesDir, locale, 'messages.json'), 'utf8')) as Messages;
}

/** A message as Chrome compiles it: `$NAME$` → its placeholder's `$1`, `$$` → `$`. */
function compiled(entry: Message): string {
	const placeholders = Object.fromEntries(
		Object.entries(entry.placeholders ?? {}).map(([name, p]) => [name.toLowerCase(), p.content]),
	);
	return entry.message.replace(/\$([A-Za-z0-9_@]+)\$|\$\$/g, (token: string, name?: string) =>
		token === '$$' ? '$' : (placeholders[(name ?? '').toLowerCase()] ?? token),
	);
}

const en = load('en');
const locales = readdirSync(localesDir, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => entry.name);

void test('the generated English fallback is up to date (run `npm run i18n`)', () => {
	const expected = Object.fromEntries(Object.entries(en).map(([key, entry]) => [key, compiled(entry)]));
	assert.deepEqual({ ...EN_MESSAGES }, expected);
});

void test('without chrome.i18n, t() falls back to English and substitutes', () => {
	assert.equal(t('selectedCountWithHidden', ['25', '20']), '25 selected (20 not on this page)');
	assert.equal(t('savePart', '2'), 'Save part 2');
	assert.equal(t('cancel'), 'Cancel');
});

void test('every locale has every message, and no others', () => {
	assert.ok(locales.length >= 15);
	for (const locale of locales) {
		assert.deepEqual(Object.keys(load(locale)).sort(), Object.keys(en).sort(), locale);
	}
});

void test('every translation uses exactly the placeholders of the English message', () => {
	const tokens = (message: string): string[] =>
		[...new Set(message.match(/\$[A-Za-z0-9_@]+\$/g) ?? [])].map((token) => token.toUpperCase()).sort();
	for (const locale of locales) {
		for (const [key, entry] of Object.entries(load(locale))) {
			assert.deepEqual(tokens(entry.message), tokens(en[key]!.message), `${locale}: ${key}`);
			for (const token of tokens(entry.message)) {
				const name = token.slice(1, -1).toLowerCase();
				const content = Object.entries(entry.placeholders ?? {}).find(([n]) => n.toLowerCase() === name)?.[1].content;
				assert.ok(content, `${locale}: ${key} has no placeholder for ${token}`);
			}
		}
	}
});

void test('the store description fits the Chrome Web Store limit in every locale', () => {
	for (const locale of locales) {
		const length = load(locale).extensionDescription!.message.length;
		assert.ok(length <= 132, `${locale}: ${length} characters`);
	}
});

void test('counted messages use the singular wording for one, the plural otherwise', () => {
	assert.equal(tn('savedActivities', 1), 'Saved 1 activity.');
	assert.equal(tn('savedActivities', 2), 'Saved 2 activities.');
	assert.equal(tn('savedActivities', 0), 'Saved 0 activities.');
	assert.equal(tn('savedActivities', 21), 'Saved 21 activities.');
	assert.equal(tn('historyImported', 1, ['GPX']), 'Marked 1 activity as exported (GPX).');
	assert.equal(tn('selectedPages', 1, ['3']), 'Added 1 activity (pages checked: 3).');
	assert.equal(tn('cancelledFolder', 1), 'Cancelled - 1 file was already saved to the folder.');
});

void test('every singular message has its plural, and each locale names a language Intl knows', () => {
	for (const key of Object.keys(en).filter((k) => k.endsWith('One'))) {
		assert.ok(en[key.slice(0, -3)], `${key} has no plural counterpart`);
	}
	for (const locale of locales) {
		const tag = load(locale).pluralLocale!.message;
		assert.equal(tag, locale.replace('_', '-'), locale);
		assert.deepEqual(Intl.PluralRules.supportedLocalesOf(tag), [tag], locale);
	}
});

void test('each language reads right for the counts its singular covers', () => {
	const say = (locale: string, key: string, count: number): string => {
		const messages = load(locale);
		const one = new Intl.PluralRules(messages.pluralLocale!.message).select(count) === 'one';
		return messages[one ? `${key}One` : key]!.message.replace('$COUNT$', String(count));
	};
	assert.equal(say('de', 'savedActivities', 1), '1 Aktivität gespeichert.');
	assert.equal(say('de', 'savedActivities', 5), '5 Aktivitäten gespeichert.');
	// French counts zero as singular.
	assert.equal(say('fr', 'savedActivities', 0), '0 activité enregistrée.');
	// Russian counts 21 as "one"; its wording is count-neutral either way.
	assert.equal(say('ru', 'savedActivities', 21), 'Сохранено тренировок: 21.');
	assert.equal(say('ru', 'savedGeojson', 21), 'Сохранён GeoJSON с 21 тренировкой.');
	assert.equal(say('ru', 'savedGeojson', 3), 'Сохранён GeoJSON с 3 тренировками.');
	// Czech and Polish have a third form for 2-4; the plural wording avoids needing it.
	assert.equal(say('cs', 'savedActivities', 3), 'Uloženo aktivit: 3.');
	assert.equal(say('pl', 'savedActivities', 1), 'Zapisano 1 aktywność.');
	assert.equal(say('pl', 'savedActivities', 3), 'Zapisano 3 aktywności.');
	// Japanese has no plural forms.
	assert.equal(say('ja', 'savedActivities', 1), say('ja', 'savedActivities', 2).replace('2', '1'));
});
