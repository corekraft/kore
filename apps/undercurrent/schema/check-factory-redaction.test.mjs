import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OWNER_NAMES } from './check-factory-redaction.mjs';

const cli = fileURLToPath(new URL('./check-factory-redaction.mjs', import.meta.url));
const fixture = (name) => readFileSync(new URL(`./fixtures/factory/${name}`, import.meta.url), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'check-factory-redaction-'));

function run(text, args = (file) => [file]) {
  const file = join(dir, `record-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(file, text);
  const done = spawnSync(process.execPath, [cli, ...args(file)], { encoding: 'utf8' });
  return { status: done.status, lines: `${done.stdout}${done.stderr}`.trim().split('\n') };
}

const CLEAN = 'The factory record holds no owner name and no token-shaped string.';
const REFUSED = 'The factory record holds an owner name or a token-shaped string. Fix these fields:';

function recordWith({ text, host } = {}) {
  const record = JSON.parse(fixture('factory-all-well.json'));
  if (text !== undefined) record.owner[1].text = text;
  if (host !== undefined) record.totals.terminals[1].host = host;
  return JSON.stringify(record);
}

const tokenShapes = [
  ...['o', 'p', 's', 'u', 'r'].map((kind) => [`a gh${kind} token prefix`, ['gh', kind, '_'].join('') + 'a1'.repeat(4)]),
  ['an access key id', ['AK', 'IA'].join('') + 'A1'.repeat(8)],
  ['a web token', ['ey', 'J'].join('') + 'a'.repeat(8) + '.' + 'b'],
  ['a run of 32 key characters', 'aB3+/_=-'.repeat(4)],
];

for (const name of ['factory-all-well.json', 'factory-main-red.json', 'factory-minimal.json']) {
  test(`accepts the factory record ${name}`, () => {
    assert.deepEqual(run(fixture(name)), { status: 0, lines: [CLEAN] });
  });
}

for (const [shape, value] of tokenShapes) {
  test(`refuses ${shape} in an owner text and prints the pointer only`, () => {
    const done = run(recordWith({ text: `Rotate ${value} now` }));
    assert.deepEqual(done, { status: 1, lines: [REFUSED, '$.owner[1].text'] });
  });
}

for (const name of ['jun jose', 'Jun Jose', 'JUNNERS']) {
  test(`refuses the owner name written as ${name} in an owner text`, () => {
    const done = run(recordWith({ text: `Ask ${name} to approve` }));
    assert.deepEqual(done, { status: 1, lines: [REFUSED, '$.owner[1].text'] });
  });
}

test('refuses the owner name in a terminal host', () => {
  const done = run(recordWith({ host: 'junners-laptop' }));
  assert.deepEqual(done, { status: 1, lines: [REFUSED, '$.totals.terminals[1].host'] });
});

test('refuses a terminal host that is a run of 32 characters', () => {
  const done = run(recordWith({ host: 'a1-'.repeat(11) }));
  assert.deepEqual(done, { status: 1, lines: [REFUSED, '$.totals.terminals[1].host'] });
});

test('names each refused field, in the order of the record', () => {
  const done = run(recordWith({ text: 'junners', host: 'junners' }));
  assert.deepEqual(done, { status: 1, lines: [REFUSED, '$.owner[1].text', '$.totals.terminals[1].host'] });
});

const [fullName] = OWNER_NAMES;
const [first, last] = fullName.split(' ');

const hostForms = [
  ['the two names joined', first + last],
  ['the two names with two spaces', `${first}  ${last}`],
  ['the two names reversed with a comma', `${last}, ${first}`],
  ['the first name alone', first.toUpperCase()],
  ['the last name alone', last],
  ['a name before an underscore', `${first}_laptop`],
  ['an OpenBao service token', ['hv', 's.'].join('') + 'a1'.repeat(4)],
  ['an OpenBao batch token', ['hv', 'b.'].join('') + 'a1'.repeat(4)],
  ['a Slack bot token', ['xo', 'xb-'].join('') + 'a1'.repeat(4)],
  ['a Slack user token', ['xo', 'xp-'].join('') + 'a1'.repeat(4)],
  ['a temporary access key id', ['AS', 'IA'].join('') + 'A1'.repeat(8)],
  ['a bearer value', ['Bea', 'rer '].join('') + 'a1'.repeat(4)],
  ['a private key header', ['-----BEGIN ', 'PRIVATE', ' KEY-----'].join('')],
  ['an RSA private key header', ['-----BEGIN ', 'RSA PRIVATE', ' KEY-----'].join('')],
  ['a password assignment', ['DB_PASS', 'WORD=', 'a1'].join('')],
  ['a short secret key', ['s', 'k-'].join('') + 'a1'.repeat(4)],
  ['a password with a colon', ['pass', 'word: x'].join('')],
  ['a token with no value', ['tok', 'en='].join('')],
  ['an API key with a colon', ['api_', 'key:'].join('')],
  ['a secret with a space before the sign', ['sec', 'ret ='].join('')],
  ['an API key with a hyphen', ['API-', 'KEY = a1'].join('')],
  ['a key inside a longer name', ['client_sec', 'ret: a1'].join('')],
  ['a quoted key', ['"pass', 'word": "x"'].join('')],
  ['a short bearer value', ['Bea', 'rer a1'].join('')],
  ['the first tailnet address', [100, 64, 0, 1].join('.')],
  ['the last tailnet address', [100, 127, 255, 254].join('.')],
  ['a tailnet IPv6 address', ['fd7a', '115c', 'a1e0', '', '1'].join(':')],
];

const hostRules = (file) => ['--host-rules', file];

for (const [form, value] of hostForms) {
  test(`with the host rules refuses ${form} and prints the pointer only`, () => {
    const done = run(recordWith({ text: `Rotate ${value} now` }), hostRules);
    assert.deepEqual(done, { status: 1, lines: [REFUSED, '$.owner[1].text'] });
  });

  test(`with no argument, as the factory workflow calls it, accepts ${form}`, () => {
    assert.deepEqual(run(recordWith({ text: `Rotate ${value} now` })), { status: 0, lines: [CLEAN] });
  });
}

test('with the host rules still refuses the owner name in a terminal host', () => {
  const done = run(recordWith({ host: `${OWNER_NAMES[1]}-laptop` }), hostRules);
  assert.deepEqual(done, { status: 1, lines: [REFUSED, '$.totals.terminals[1].host'] });
});

const nearMisses = [
  ['a first name inside a longer word', `x${first}x`],
  ['a last name inside a longer word', `x${last}x`],
  ['an OpenBao prefix with 7 characters after it', ['hv', 's.'].join('') + 'a'.repeat(7)],
  ['a short key prefix inside a word', ['ta', 'sk-'].join('') + 'a1'.repeat(4)],
  ['a temporary key id with 15 characters after its prefix', ['AS', 'IA'].join('') + 'A'.repeat(15)],
  ['a longer word that starts with bearer', 'bearers agree'],
  ['a longer word that ends with bearer', 'forbearer of'],
  ['a count after the plural of token', 'tokens: 40'],
  ['the word token with no sign', 'token budget'],
  ['the address below the tailnet range', [100, 63, 255, 255].join('.')],
  ['the address above the tailnet range', [100, 128, 0, 0].join('.')],
  ['a percent that starts like a tailnet address', '100.5'],
  ['another private IPv6 prefix', ['fd7a', '115c', 'a1e1', '', '1'].join(':')],
  ['the word password with no value', 'password reset'],
  ['a run of 31 key characters', 'a'.repeat(31)],
  ['a token prefix with 7 characters after it', ['gh', 'o', '_'].join('') + 'a'.repeat(7)],
  ['an access key id with 15 characters after its prefix', ['AK', 'IA'].join('') + 'A'.repeat(15)],
  ['a web token start with no dot', ['ey', 'J'].join('') + 'a'.repeat(8)],
];

for (const [shape, value] of nearMisses) {
  test(`accepts ${shape} with the host rules, as the ingest API does`, () => {
    assert.deepEqual(run(recordWith({ text: `See ${value} now` }), hostRules), { status: 0, lines: [CLEAN] });
  });
}

test('a document that is not JSON names the root and prints none of its text', () => {
  assert.deepEqual(run('{"owner": "junners", oops'), { status: 1, lines: [REFUSED, '$'] });
});

test('a record whose lists are not lists is left to the schema check', () => {
  assert.deepEqual(run('{"owner": 3, "totals": null}'), { status: 0, lines: [CLEAN] });
});

for (const [call, args] of [
  ['no file', () => []],
  ['the host rules argument and no file', () => ['--host-rules']],
  ['two files', (file) => [file, file]],
]) {
  test(`a call with ${call} exits 2 with the usage`, () => {
    assert.deepEqual(run('{}', args), {
      status: 2,
      lines: ['Usage: node check-factory-redaction.mjs [--host-rules] <record-file>'],
    });
  });
}

test('a missing record file exits 2 and names no content', () => {
  const done = run('{}', () => [join(dir, 'absent.json')]);
  assert.deepEqual(done, {
    status: 2,
    lines: ['Cannot read the record file. Pass the path of the file that holds the record.'],
  });
});
