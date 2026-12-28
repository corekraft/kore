import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { checkSnapshot, unsupportedKeywords } from './check.mjs';

const subjectSchema = JSON.parse(readFileSync(new URL('./lane-subject.schema.json', import.meta.url), 'utf8'));
const snapshotSchema = JSON.parse(readFileSync(new URL('./snapshot.schema.json', import.meta.url), 'utf8'));
const fixturesDir = new URL('./fixtures/lane-subject/', import.meta.url);
const SUBJECT_FIELDS = ['schemaVersion', 'kind', 'product', 'observedAt', 'stations', 'requests'];
const OPTIONAL_FIELDS = ['fieldsReadAt', 'currentWork', 'blockers', 'asks', 'pullRequests'];

function fixtureText(name) {
  return readFileSync(new URL(name, fixturesDir), 'utf8');
}

const good = JSON.parse(fixtureText('subject-undercurrent.json'));

function subjectWith(mutate) {
  const copy = structuredClone(good);
  mutate(copy);
  return JSON.stringify(copy, null, 2);
}

function pathsWith(mutate) {
  return checkSnapshot(subjectSchema, subjectWith(mutate)).map((error) => error.path);
}

test('accepts the subject fixture, with a request that has a spend and a request whose spend and currency are null', () => {
  assert.deepEqual(checkSnapshot(subjectSchema, fixtureText('subject-undercurrent.json')), []);
  assert.equal(good.requests[0].spendCents, 0);
  assert.equal(good.requests[1].spendCents, null);
  assert.equal(good.requests[1].currency, null);
});

test('refuses each fixture named refused-subject-, and the error names the field', () => {
  const unknown = checkSnapshot(subjectSchema, fixtureText('refused-subject-unknown-field.json'));
  assert.deepEqual(unknown.map((error) => error.path), ['$.requests[0].colour']);
  assert.match(unknown[0].message, /schema\/lane-subject\.schema\.json/);
  assert.deepEqual(checkSnapshot(subjectSchema, fixtureText('refused-subject-path-in-title.json')).map((error) => error.path), ['$.requests[0].title']);
  assert.deepEqual(checkSnapshot(subjectSchema, fixtureText('refused-subject-long-title.json')).map((error) => error.path), ['$.requests[0].title']);
});

test('refuses each fixture in the folder that is named refused-subject-, and accepts every other fixture', () => {
  for (const name of readdirSync(fixturesDir).filter((file) => file.endsWith('.json')).sort()) {
    const errors = checkSnapshot(subjectSchema, fixtureText(name));
    if (name.startsWith('refused-subject-')) {
      assert.notDeepEqual(errors, [], `${name} was accepted`);
    } else {
      assert.deepEqual(errors, [], `${name} was refused`);
    }
  }
});

const FORBIDDEN_FORMS = ['ghp_', 'github_pat_', '-----BEGIN', '/home/', '/Users/', '~/', '@'];

for (const field of ['key', 'title']) {
  test(`refuses each forbidden form in ${field}, at the path of ${field}`, () => {
    for (const form of FORBIDDEN_FORMS) {
      assert.deepEqual(pathsWith((copy) => { copy.requests[0][field] = `note ${form} here`; }), [`$.requests[0].${field}`], `${form} in ${field} was not refused`);
    }
  });
}

test('refuses a title of 121 characters and accepts one of 120', () => {
  assert.deepEqual(pathsWith((copy) => { copy.requests[0].title = 'x'.repeat(121); }), ['$.requests[0].title']);
  assert.deepEqual(pathsWith((copy) => { copy.requests[0].title = 'x'.repeat(120); }), []);
});

test('refuses a key of 61 characters and accepts one of 60', () => {
  assert.deepEqual(pathsWith((copy) => { copy.requests[0].key = 'x'.repeat(61); }), ['$.requests[0].key']);
  assert.deepEqual(pathsWith((copy) => { copy.requests[0].key = 'x'.repeat(60); }), []);
});

test('refuses a request list of 51 items and accepts one of 50', () => {
  assert.deepEqual(pathsWith((copy) => { copy.requests = Array.from({ length: 51 }, () => structuredClone(copy.requests[0])); }), ['$.requests']);
  assert.deepEqual(pathsWith((copy) => { copy.requests = Array.from({ length: 50 }, () => structuredClone(copy.requests[0])); }), []);
});

test('refuses a body over 16 KiB, and names the cap', () => {
  const errors = checkSnapshot(subjectSchema, `${subjectWith(() => {})}${' '.repeat(16385)}`);
  assert.deepEqual(errors.map((error) => error.path), ['$']);
  assert.match(errors[0].message, /over the 16384-byte cap \(16 KiB\)/);
});

test('refuses a station, a band and a sign outside their listed words', () => {
  assert.deepEqual(pathsWith((copy) => { copy.requests[0].station = 'shipped'; }), ['$.requests[0].station']);
  assert.deepEqual(pathsWith((copy) => { copy.requests[0].band = 'stale'; }), ['$.requests[0].band']);
  assert.deepEqual(pathsWith((copy) => { copy.requests[0].sign = 'fine'; }), ['$.requests[0].sign']);
});

test('accepts a sign of ok, late, old or ?', () => {
  for (const sign of ['ok', 'late', 'old', '?']) {
    assert.deepEqual(pathsWith((copy) => { copy.requests[0].sign = sign; }), [], `sign ${sign} was refused`);
  }
});

test('refuses a link that is not an issue or pull of an allowed repository, and accepts one', () => {
  assert.deepEqual(pathsWith((copy) => { copy.requests[0].link = 'https://github.com/other/kore/issues/1'; }), ['$.requests[0].link']);
  assert.deepEqual(pathsWith((copy) => { copy.requests[0].link = 'https://github.com/corekraft/other/issues/1'; }), ['$.requests[0].link']);
  assert.deepEqual(pathsWith((copy) => { copy.requests[0].link = 'https://github.com/corekraft/kore/pull/8291'; }), []);
});

test('refuses a product that is not a slug of 1 to 40 characters', () => {
  assert.deepEqual(pathsWith((copy) => { copy.product = 'Under Current'; }), ['$.product']);
  assert.deepEqual(pathsWith((copy) => { copy.product = ''; }), ['$.product']);
});

test('refuses a spend below zero, and a currency that is not three capital letters', () => {
  assert.deepEqual(pathsWith((copy) => { copy.requests[0].spendCents = -1; }), ['$.requests[0].spendCents']);
  assert.deepEqual(pathsWith((copy) => { copy.requests[0].currency = 'usd'; }), ['$.requests[0].currency']);
});

test('refuses stations that lack one of the five stations, and names the object', () => {
  assert.deepEqual(pathsWith((copy) => { delete copy.stations.live; }), ['$.stations']);
});

test('states each field of the subject layout, and no other field', () => {
  assert.deepEqual(Object.keys(subjectSchema.properties).sort(), [...SUBJECT_FIELDS, ...OPTIONAL_FIELDS].sort());
  assert.deepEqual([...subjectSchema.required].sort(), [...SUBJECT_FIELDS].sort());
});

const withLists = JSON.parse(fixtureText('subject-with-lists.json'));
const LIST_LIMITS = { currentWork: 10, blockers: 5, asks: 5, pullRequests: 10 };

function listsWith(mutate) {
  const copy = structuredClone(withLists);
  mutate(copy);
  return JSON.stringify(copy, null, 2);
}

function listPathsWith(mutate) {
  return checkSnapshot(subjectSchema, listsWith(mutate)).map((error) => error.path);
}

test('accepts the subject with the four lists and fieldsReadAt, and a list with a total of 0 and no items', () => {
  assert.deepEqual(checkSnapshot(subjectSchema, fixtureText('subject-with-lists.json')), []);
  assert.equal(withLists.asks.total, 0);
  assert.deepEqual(withLists.asks.items, []);
});

const ITEM = withLists.currentWork.items[0];
const BLOCKER = withLists.blockers.items[0];

test('accepts a list with as many items as its limit, and refuses one more', () => {
  for (const [list, limit] of Object.entries(LIST_LIMITS)) {
    const template = structuredClone(list === 'blockers' ? BLOCKER : ITEM);
    const fill = (count) => Array.from({ length: count }, () => structuredClone(template));
    assert.deepEqual(listPathsWith((copy) => { copy[list].items = fill(limit); }), [], `${list} at its limit was refused`);
    assert.deepEqual(listPathsWith((copy) => { copy[list].items = fill(limit + 1); }), [`$.${list}.items`], `${list} over its limit was accepted`);
  }
});

test('refuses a list that is not an object with a total and items, and names the list', () => {
  assert.deepEqual(listPathsWith((copy) => { copy.asks = []; }), ['$.asks']);
  assert.deepEqual(listPathsWith((copy) => { delete copy.asks.total; }), ['$.asks']);
});

test('refuses a total below zero, and names the total', () => {
  assert.deepEqual(listPathsWith((copy) => { copy.currentWork.total = -1; }), ['$.currentWork.total']);
});

test('refuses an item with no link, and names the item', () => {
  assert.deepEqual(listPathsWith((copy) => { delete copy.currentWork.items[0].link; }), ['$.currentWork.items[0]']);
});

test('refuses a blocker with no blockerLink or blockerProduct, and names the blocker', () => {
  assert.deepEqual(listPathsWith((copy) => { delete copy.blockers.items[0].blockerLink; }), ['$.blockers.items[0]']);
  assert.deepEqual(listPathsWith((copy) => { copy.blockers.items[0].blockerProduct = 'Under Current'; }), ['$.blockers.items[0].blockerProduct']);
});

test('refuses each forbidden form in an item title, at the path of the title', () => {
  for (const form of FORBIDDEN_FORMS) {
    assert.deepEqual(listPathsWith((copy) => { copy.pullRequests.items[0].title = `note ${form} here`; }), ['$.pullRequests.items[0].title'], `${form} in an item title was not refused`);
  }
});

test('refuses an item title of 81 characters and accepts one of 80', () => {
  assert.deepEqual(listPathsWith((copy) => { copy.asks.items = [{ title: 'x'.repeat(81), link: withLists.pullRequests.items[0].link }]; copy.asks.total = 1; }), ['$.asks.items[0].title']);
  assert.deepEqual(listPathsWith((copy) => { copy.asks.items = [{ title: 'x'.repeat(80), link: withLists.pullRequests.items[0].link }]; copy.asks.total = 1; }), []);
});

test('refuses an item link to a repository that is not allowed, and names the link', () => {
  assert.deepEqual(listPathsWith((copy) => { copy.pullRequests.items[0].link = 'https://github.com/other/kore/pull/9001'; }), ['$.pullRequests.items[0].link']);
});

test('refuses a fieldsReadAt that is not a UTC time, and names fieldsReadAt', () => {
  assert.deepEqual(listPathsWith((copy) => { copy.fieldsReadAt = '2026-12-23T05:58:00+01:00'; }), ['$.fieldsReadAt']);
});

test('uses only the keywords that the checker reads, in the subject schema and in the snapshot schema', () => {
  assert.deepEqual(unsupportedKeywords(subjectSchema), []);
  assert.deepEqual(unsupportedKeywords(snapshotSchema), []);
});

test('accepts a snapshot with the optional laneSubjects part, and refuses a part with an unknown field', () => {
  const snapshot = JSON.parse(readFileSync(new URL('./fixtures/all-well.json', import.meta.url), 'utf8'));
  assert.deepEqual(checkSnapshot(snapshotSchema, JSON.stringify({ ...snapshot, laneSubjects: [good] })), []);
  const refused = checkSnapshot(snapshotSchema, JSON.stringify({ ...snapshot, laneSubjects: [{ ...good, colour: 'red' }] }));
  assert.deepEqual(refused.map((error) => error.path), ['$.laneSubjects[0].colour']);
});

test('keeps each laneSubject copy in the snapshot equal to its definition in lane-subject.schema.json', () => {
  const upper = (name) => `${name[0].toUpperCase()}${name.slice(1)}`;
  const renamed = (value) =>
    JSON.parse(JSON.stringify(value).replace(/#\/\$defs\/([A-Za-z]+)/g, (_, name) => `#/$defs/laneSubject${upper(name)}`));
  const { title, description, '$schema': dialect, 'x-maxFileBytes': cap, 'x-schemaFile': file, $defs: definitions, ...body } = subjectSchema;
  const expected = { laneSubject: renamed(body) };
  for (const [name, definition] of Object.entries(subjectSchema.$defs)) {
    expected[`laneSubject${upper(name)}`] = renamed(definition);
  }
  assert.deepEqual(Object.keys(expected).sort(), Object.keys(snapshotSchema.$defs).filter((name) => name.startsWith('laneSubject')).sort());
  for (const [name, definition] of Object.entries(expected)) {
    assert.deepEqual(snapshotSchema.$defs[name], definition, `snapshot definition ${name} differs from lane-subject.schema.json`);
  }
});
