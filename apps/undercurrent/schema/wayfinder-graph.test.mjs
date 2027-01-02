import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkSnapshot, unsupportedKeywords } from './check.mjs';

const schema = JSON.parse(readFileSync(new URL('./wayfinder-graph.schema.json', import.meta.url), 'utf8'));
const exampleText = readFileSync(new URL('./wayfinder-graph.example.json', import.meta.url), 'utf8');
const GRAPH_FIELDS = ['schemaVersion', 'version', 'lanes', 'needsYou'];

function graphWith(mutate) {
  const copy = JSON.parse(exampleText);
  mutate(copy);
  return JSON.stringify(copy, null, 2);
}

function pathsWith(mutate) {
  return checkSnapshot(schema, graphWith(mutate)).map((error) => error.path);
}

test('accepts the example graph, and refuses a graph with no version, naming the field', () => {
  assert.deepEqual(checkSnapshot(schema, exampleText), []);
  const errors = checkSnapshot(schema, graphWith((copy) => { delete copy.version; }));
  assert.deepEqual(errors.map((error) => error.path), ['$']);
  assert.match(errors[0].message, /version is required/);
});

test('refuses a schemaVersion other than 1', () => {
  assert.deepEqual(pathsWith((copy) => { copy.schemaVersion = 2; }), ['$.schemaVersion']);
});

test('accepts version 0 for a graph that no change has made, and refuses a version below 0', () => {
  assert.deepEqual(pathsWith((copy) => { copy.version = 0; }), []);
  assert.deepEqual(pathsWith((copy) => { copy.version = -1; }), ['$.version']);
});

test('refuses a lane with no name, and a name that is not a slug, at the path of the name', () => {
  const errors = checkSnapshot(schema, graphWith((copy) => { delete copy.lanes[0].name; }));
  assert.deepEqual(errors.map((error) => error.path), ['$.lanes[0]']);
  assert.match(errors[0].message, /name is required/);
  assert.deepEqual(pathsWith((copy) => { copy.lanes[0].name = 'Build Wayfinder'; }), ['$.lanes[0].name']);
});

test('refuses a document over 64 KiB, and names the cap', () => {
  const errors = checkSnapshot(schema, `${exampleText}${' '.repeat(65537)}`);
  assert.deepEqual(errors.map((error) => error.path), ['$']);
  assert.match(errors[0].message, /over the 65536-byte cap \(64 KiB\)/);
});

test('refuses an unknown field, and the error names the field', () => {
  const errors = checkSnapshot(schema, graphWith((copy) => { copy.colour = 'blue'; }));
  assert.deepEqual(errors.map((error) => error.path), ['$.colour']);
  assert.match(errors[0].message, /schema\/wayfinder-graph\.schema\.json/);
});

test('refuses a link that is not an issue or pull of corekraft/kore', () => {
  assert.deepEqual(pathsWith((copy) => { copy.lanes[0].nextSlice.link = 'https://github.com/other/kore/issues/1'; }), ['$.lanes[0].nextSlice.link']);
  assert.deepEqual(pathsWith((copy) => { copy.needsYou[0].link = 'https://github.com/corekraft/kore/issues/10044'; }), []);
});

test('accepts a nextSlice of null when a goal has no open slice', () => {
  assert.deepEqual(pathsWith((copy) => { copy.lanes[0].nextSlice = null; }), []);
});

test('refuses a next slice with no reason, at the path of the next slice', () => {
  const errors = checkSnapshot(schema, graphWith((copy) => { delete copy.lanes[0].nextSlice.reason; }));
  assert.deepEqual(errors.map((error) => error.path), ['$.lanes[0].nextSlice']);
  assert.match(errors[0].message, /reason is required/);
});

test('refuses a progress with a negative done count, at the path of done', () => {
  assert.deepEqual(pathsWith((copy) => { copy.lanes[0].progress.done = -1; }), ['$.lanes[0].progress.done']);
});

test('refuses a title that holds a token or a home path, at the path of the title', () => {
  assert.deepEqual(pathsWith((copy) => { copy.needsYou[0].title = 'see ghp_abc in the log'; }), ['$.needsYou[0].title']);
  assert.deepEqual(pathsWith((copy) => { copy.lanes[0].goal = 'read /home/agent/notes'; }), ['$.lanes[0].goal']);
});

test('uses only the keywords that the checker reads', () => {
  assert.deepEqual(unsupportedKeywords(schema), []);
});

test('states each field of the graph layout, and no other field', () => {
  assert.deepEqual(Object.keys(schema.properties).sort(), [...GRAPH_FIELDS].sort());
  assert.deepEqual([...schema.required].sort(), [...GRAPH_FIELDS].sort());
});

test('states each field of each nested object, and no other field', () => {
  const { lane, slice, needsYouItem } = schema.$defs;
  const nested = {
    lane: [lane, ['name', 'goal', 'progress', 'workNow', 'nextSlice', 'laterSlices']],
    progress: [lane.properties.progress, ['done', 'total']],
    slice: [slice, ['title', 'link']],
    nextSlice: [lane.properties.nextSlice, ['title', 'link', 'reason']],
    needsYouItem: [needsYouItem, ['title', 'link', 'reason']],
  };
  for (const [name, [node, fields]] of Object.entries(nested)) {
    assert.deepEqual(Object.keys(node.properties).sort(), [...fields].sort(), `${name} properties`);
    assert.deepEqual([...node.required].sort(), [...fields].sort(), `${name} required`);
  }
});
