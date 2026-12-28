import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkSnapshot, unsupportedKeywords } from './check.mjs';

const reportSchema = JSON.parse(readFileSync(new URL('./sandbox-report.schema.json', import.meta.url), 'utf8'));
const snapshotSchema = JSON.parse(readFileSync(new URL('./snapshot.schema.json', import.meta.url), 'utf8'));
const fixturesDir = new URL('./fixtures/sandbox/', import.meta.url);
const sandboxListSchema = { 'x-maxFileBytes': 65536, $defs: snapshotSchema.$defs, $ref: '#/$defs/sandboxList' };

function fixtureText(name) {
  return readFileSync(new URL(name, fixturesDir), 'utf8');
}

const good = JSON.parse(fixtureText('sandbox-working.json'));

function reportWith(mutate) {
  const copy = structuredClone(good);
  mutate(copy);
  return JSON.stringify(copy, null, 2);
}

function pathsWith(mutate) {
  return checkSnapshot(reportSchema, reportWith(mutate)).map((error) => error.path);
}

const listedSandbox = {
  product: 'undercurrent',
  lane: 'sandbox-rows',
  sandbox: 'sandbox-rows-1',
  state: 'working',
  link: 'https://github.com/corekraft/kore/issues/9477',
  observedAt: '2026-12-28T11:55:00Z',
  stale: false,
};

test('accepts the sandbox fixture, with every field that the layout names', () => {
  assert.deepEqual(checkSnapshot(reportSchema, fixtureText('sandbox-working.json')), []);
});

test('refuses a state that the layout does not list, and the error names the field', () => {
  assert.deepEqual(checkSnapshot(reportSchema, fixtureText('refused-sandbox-state.json')).map((error) => error.path), ['$.state']);
});

test('refuses an unknown field, and the error names the report schema file', () => {
  const errors = checkSnapshot(reportSchema, fixtureText('refused-sandbox-unknown-field.json'));
  assert.deepEqual(errors.map((error) => error.path), ['$.colour']);
  assert.match(errors[0].message, /schema\/sandbox-report\.schema\.json/);
});

test('refuses a work item link to a repository that is not allowed', () => {
  assert.deepEqual(pathsWith((copy) => { copy.workItem.link = 'https://github.com/other/repo/issues/1'; }), ['$.workItem.link']);
});

test('refuses a sandbox name that holds a run of 20 hex characters', () => {
  assert.deepEqual(pathsWith((copy) => { copy.sandbox = '0123456789abcdef0123'; }), ['$.sandbox']);
});

test('refuses a lane name that holds a path', () => {
  assert.deepEqual(pathsWith((copy) => { copy.lane = '/home/agent/lane'; }), ['$.lane']);
});

test('accepts a sandboxes list of one listed sandbox', () => {
  const text = JSON.stringify({ total: 1, items: [listedSandbox] });
  assert.deepEqual(checkSnapshot(sandboxListSchema, text), []);
});

test('refuses a sandboxes item with a field the snapshot does not name', () => {
  const text = JSON.stringify({ total: 1, items: [{ ...listedSandbox, asOf: '2026-12-28T11:55:00Z' }] });
  assert.deepEqual(checkSnapshot(sandboxListSchema, text).map((error) => error.path), ['$.items[0].asOf']);
});

test('refuses a sandboxes list of 21 items', () => {
  const items = Array.from({ length: 21 }, () => listedSandbox);
  assert.deepEqual(checkSnapshot(sandboxListSchema, JSON.stringify({ total: 21, items })).map((error) => error.path), ['$.items']);
});

test('uses only the keywords that the checker reads, in both schemas', () => {
  assert.deepEqual(unsupportedKeywords(reportSchema), []);
  assert.deepEqual(unsupportedKeywords(snapshotSchema), []);
});
