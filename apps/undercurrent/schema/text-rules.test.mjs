import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function json(name) {
  return JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
}

const list = json('./text-rules.json');
const examples = json('./text-examples.json');
const letterFirst = list.slugPattern.replace('[a-z0-9-]{1,40}$', '[a-z][a-z0-9-]{0,39}$');

const SLUGS = {
  './lane-record.schema.json': ['slug', 'nullableSlug'],
  './factory-record.schema.json': ['slug'],
  './snapshot.schema.json': ['laneSlug', 'laneNullableSlug', 'factorySlug', 'laneSubjectProduct'],
  './lane-subject.schema.json': ['product'],
  './agent-registration.schema.json': ['slug'],
};
const LINKS = {
  './lane-subject.schema.json': 'link',
  './snapshot.schema.json': 'laneSubjectLink',
  './agent-registration.schema.json': 'link',
};
const repositories = list.allowedRepositories.map((name) => name.replaceAll('.', '\\.')).join('|');

test('gives each slug of the record schemas the slug rule of the list', () => {
  for (const [name, defs] of Object.entries(SLUGS)) {
    const schema = json(name);
    for (const def of defs) {
      assert.equal(schema.$defs[def].pattern, list.slugPattern, `${name} ${def}`);
    }
  }
});

test('gives each slug of the snapshot that starts with a letter the same rule', () => {
  const { $defs } = json('./snapshot.schema.json');

  for (const def of ['slug', 'nullableSlug', 'envName']) {
    assert.equal($defs[def].pattern, letterFirst, def);
  }
});

test('lets each ticket link of the subject and registration schemas name only an allowed repository', () => {
  for (const [name, def] of Object.entries(LINKS)) {
    const expected = `^https://github\\.com/(${repositories})/(issues|pull)/[0-9]+$`;

    assert.equal(json(name).$defs[def].pattern, expected, `${name} ${def}`);
  }
});

test('gives both parts of a capability the slug rule of the list', () => {
  const { $defs } = json('./agent-registration.schema.json');
  const expected = list.slugPattern
    .replace('[a-z0-9-]*', '[a-z0-9/-]*')
    .replace('[a-z0-9-]{1,40}$', '[a-z0-9-]{1,40}/[a-z0-9-]{1,40}$');

  assert.equal($defs.capability.pattern, expected);
});

test('names as commit fields each field of a layout that holds a commit', () => {
  for (const name of ['./snapshot.schema.json', '../../../tools/harness/src/cockpit/snapshot.schema.json']) {
    const fields = [];
    JSON.stringify(json(name), (key, value) => {
      if (value?.$ref === '#/$defs/commit') fields.push(key);
      return value;
    });

    assert.deepEqual(fields.sort(), [...list.commitFields].sort(), name);
  }
});

test('gives the harness the same list as its own copy', () => {
  assert.deepEqual(json('../../../tools/harness/src/cockpit/text-rules.json'), list);
});

test('takes and refuses the example slugs', () => {
  const shape = new RegExp(list.slugPattern, 'u');

  assert.deepEqual(examples.allowedSlugs.filter((slug) => !shape.test(slug)), []);
  assert.deepEqual(examples.refusedSlugs.filter((slug) => shape.test(slug)), []);
});
