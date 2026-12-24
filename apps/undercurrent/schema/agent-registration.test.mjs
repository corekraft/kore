import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { checkSnapshot, unsupportedKeywords } from './check.mjs';

const schema = JSON.parse(readFileSync(new URL('./agent-registration.schema.json', import.meta.url), 'utf8'));
const fixturesDir = new URL('./fixtures/agent-registration/', import.meta.url);
const REGISTRATION_FIELDS = ['schemaVersion', 'kind', 'role', 'lane', 'product', 'workItem'];
const WORK_ITEM_FIELDS = ['link', 'capability'];

function fixtureText(name) {
  return readFileSync(new URL(name, fixturesDir), 'utf8');
}

const good = JSON.parse(fixtureText('agent-registration-spawn.json'));

function registrationWith(mutate) {
  const copy = structuredClone(good);
  mutate(copy);
  return JSON.stringify(copy, null, 2);
}

function pathsWith(mutate) {
  return checkSnapshot(schema, registrationWith(mutate)).map((error) => error.path);
}

const PROMPT_TEXT = 'write the plan for the owner now';
const PATH = '/home/agent/lane';
const ADDRESS = 'http://10.0.0.5:8080/issues/1';
const EMAIL = 'builder@example.com';
const TOKEN_FORMS = [['gh', 'p_'].join(''), ['github', '_pat_'].join('')].map((prefix) => `${prefix}0123456789`);
const FORBIDDEN_VALUES = [PROMPT_TEXT, PATH, ADDRESS, EMAIL, ...TOKEN_FORMS];

test('accepts the spawn fixture, a registration with a role, a lane, a product and a work item', () => {
  assert.deepEqual(checkSnapshot(schema, fixtureText('agent-registration-spawn.json')), []);
});

test('refuses a prompt text, a path, an address and an email at the path of the field that holds it', () => {
  assert.deepEqual(pathsWith((copy) => { copy.role = PROMPT_TEXT; }), ['$.role']);
  assert.deepEqual(pathsWith((copy) => { copy.lane = PATH; }), ['$.lane']);
  assert.deepEqual(pathsWith((copy) => { copy.product = EMAIL; }), ['$.product']);
  assert.deepEqual(pathsWith((copy) => { copy.workItem.link = ADDRESS; }), ['$.workItem.link']);
});

for (const field of ['role', 'lane', 'product']) {
  test(`refuses each forbidden value in ${field}, at the path of ${field}`, () => {
    for (const value of FORBIDDEN_VALUES) {
      assert.deepEqual(pathsWith((copy) => { copy[field] = value; }), [`$.${field}`], `${value} in ${field} was not refused`);
    }
  });
}

test('refuses each forbidden value in the work item link, at the path of the link', () => {
  for (const value of FORBIDDEN_VALUES) {
    assert.deepEqual(pathsWith((copy) => { copy.workItem.link = value; }), ['$.workItem.link'], `${value} in the link was not refused`);
  }
});

test('refuses each forbidden value in the repository segment of the link, at the path of the link', () => {
  for (const value of FORBIDDEN_VALUES) {
    assert.deepEqual(pathsWith((copy) => { copy.workItem.link = `https://github.com/corekraft/${value}/issues/1`; }), ['$.workItem.link'], `${value} in the repository segment was not refused`);
  }
});

test('refuses a capability with no slash, with two slashes, or with a path', () => {
  assert.deepEqual(pathsWith((copy) => { copy.workItem.capability = 'undercurrent'; }), ['$.workItem.capability']);
  assert.deepEqual(pathsWith((copy) => { copy.workItem.capability = 'undercurrent/product/card'; }), ['$.workItem.capability']);
  assert.deepEqual(pathsWith((copy) => { copy.workItem.capability = PATH; }), ['$.workItem.capability']);
});

test('refuses each forbidden value in either segment of the capability, at the path of the capability', () => {
  for (const value of FORBIDDEN_VALUES) {
    assert.deepEqual(pathsWith((copy) => { copy.workItem.capability = `${value}/product-card`; }), ['$.workItem.capability'], `${value} before the slash was not refused`);
    assert.deepEqual(pathsWith((copy) => { copy.workItem.capability = `undercurrent/${value}`; }), ['$.workItem.capability'], `${value} after the slash was not refused`);
  }
});

test('accepts a capability of two slugs joined by one slash, such as undercurrent/product-card', () => {
  assert.deepEqual(pathsWith((copy) => { copy.workItem.capability = 'undercurrent/product-card'; }), []);
});

test('refuses a link that is not an issue or pull of an allowed repository, and accepts one', () => {
  assert.deepEqual(pathsWith((copy) => { copy.workItem.link = 'https://github.com/other/kore/issues/1'; }), ['$.workItem.link']);
  assert.deepEqual(pathsWith((copy) => { copy.workItem.link = 'https://github.com/corekraft/other/issues/1'; }), ['$.workItem.link']);
  assert.deepEqual(pathsWith((copy) => { copy.workItem.link = 'https://github.com/corekraft/kore/pull/8600'; }), []);
});

test('refuses a field that the layout does not name, and names the field', () => {
  const errors = checkSnapshot(schema, registrationWith((copy) => { copy.colour = 'red'; }));

  assert.deepEqual(errors.map((error) => error.path), ['$.colour']);
  assert.match(errors[0].message, /schema\/agent-registration\.schema\.json/);
});

test('refuses a work item with an unknown field, and names the work item field', () => {
  assert.deepEqual(pathsWith((copy) => { copy.workItem.agentId = 'a1'; }), ['$.workItem.agentId']);
});

test('states each field of the registration and of the work item, and no other field', () => {
  assert.deepEqual(Object.keys(schema.properties).sort(), [...REGISTRATION_FIELDS].sort());
  assert.deepEqual([...schema.required].sort(), [...REGISTRATION_FIELDS].sort());
  assert.deepEqual(Object.keys(schema.$defs.workItem.properties).sort(), [...WORK_ITEM_FIELDS].sort());
  assert.deepEqual([...schema.$defs.workItem.required].sort(), [...WORK_ITEM_FIELDS].sort());
});

test('uses only the keywords that the checker reads', () => {
  assert.deepEqual(unsupportedKeywords(schema), []);
});

test('refuses each fixture named refused-agent-, and accepts every other fixture', () => {
  for (const name of readdirSync(fixturesDir).filter((file) => file.endsWith('.json')).sort()) {
    const errors = checkSnapshot(schema, fixtureText(name));
    if (name.startsWith('refused-agent-')) {
      assert.notDeepEqual(errors, [], `${name} was accepted`);
    } else {
      assert.deepEqual(errors, [], `${name} was refused`);
    }
  }
});

test('refuses each refused-agent fixture at the field that holds its forbidden value', () => {
  assert.deepEqual(checkSnapshot(schema, fixtureText('refused-agent-prompt.json')).map((error) => error.path), ['$.role']);
  assert.deepEqual(checkSnapshot(schema, fixtureText('refused-agent-path.json')).map((error) => error.path), ['$.lane']);
  assert.deepEqual(checkSnapshot(schema, fixtureText('refused-agent-address.json')).map((error) => error.path), ['$.workItem.link']);
  assert.deepEqual(checkSnapshot(schema, fixtureText('refused-agent-email.json')).map((error) => error.path), ['$.product']);
  assert.deepEqual(checkSnapshot(schema, fixtureText('refused-agent-unknown-field.json')).map((error) => error.path), ['$.colour']);
});
