import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('./check-cli.mjs', import.meta.url));
const schemaFile = fileURLToPath(new URL('./lane-record.schema.json', import.meta.url));
const fixture = (name) => readFileSync(new URL(`./fixtures/lanes/${name}`, import.meta.url), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'check-cli-'));

function run(text, args = (file) => [schemaFile, file]) {
  const file = join(dir, `record-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(file, text);
  const done = spawnSync(process.execPath, [cli, ...args(file)], { encoding: 'utf8' });
  return { status: done.status, output: `${done.stdout}${done.stderr}` };
}

const GH = ['ghp', '_'].join('');

test('accepts a lane record and exits 0', () => {
  const done = run(fixture('lane-agent-runtime.json'));
  assert.equal(done.status, 0);
  assert.equal(done.output.trim(), 'The record matches schema/lane-record.schema.json.');
});

test('refuses a record with a path, names the pointer and prints no value', () => {
  const text = fixture('refused-lane-path.json');
  const bad = JSON.parse(text).now;
  assert.match(bad, /\/home\//);
  const done = run(text);
  assert.equal(done.status, 1);
  assert.match(done.output, /^\$\.now$/m);
  assert.ok(!done.output.includes(bad));
  assert.ok(!done.output.includes('/home/'));
});

test('shows an unknown field as a mark, because the name of a field is part of the record', () => {
  const done = run(fixture('refused-lane-unknown-field.json'));
  assert.equal(done.status, 1);
  assert.match(done.output, /^\$\.<unknown-field>$/m);
  assert.ok(!done.output.includes('colour'));
});

test('a document that is not JSON names the root and prints none of its text', () => {
  const done = run(`{"name": "${GH}${'abcdefghijklmnopqrstuvwxyz0123456789'}", oops`);
  assert.equal(done.status, 1);
  assert.match(done.output, /^\$$/m);
  assert.ok(!done.output.includes(GH));
  assert.ok(!done.output.includes('oops'));
});

test('a document over the byte cap names the root and prints none of its text', () => {
  const done = run(`{"name": "${'a'.repeat(20000)}"}`);
  assert.equal(done.status, 1);
  assert.match(done.output, /^\$$/m);
  assert.ok(!done.output.includes('aaaa'));
});

test('a field name that the schema does not list is never printed', () => {
  const record = JSON.parse(fixture('lane-agent-runtime.json'));
  record[`${GH}secret value/home/x`] = 1;
  const done = run(JSON.stringify(record));
  assert.equal(done.status, 1);
  assert.ok(!done.output.includes(`${GH}secret value`));
  assert.ok(!done.output.includes('/home/'));
  assert.ok(!done.output.includes(GH));
  assert.match(done.output, /^\$\.<unknown-field>$/m);
});

test('a path inside a list keeps its index and its listed field names', () => {
  const record = JSON.parse(fixture('lane-agent-runtime.json'));
  record.pulls[1].url = 'https://example.com/x';
  const done = run(JSON.stringify(record));
  assert.equal(done.status, 1);
  assert.match(done.output, /^\$\.pulls\[1\]\.url$/m);
  assert.ok(!done.output.includes('example.com'));
});

test('a wrong call exits 2 with the usage', () => {
  const done = run('{}', () => []);
  assert.equal(done.status, 2);
  assert.match(done.output, /Usage: node check-cli\.mjs <schema-file> <record-file>/);
});

test('a missing record file exits 2 and names no content', () => {
  const done = run('{}', () => [schemaFile, join(dir, 'absent.json')]);
  assert.equal(done.status, 2);
  assert.match(done.output, /Cannot read the record file/);
});
