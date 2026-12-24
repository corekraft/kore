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
  './snapshot.schema.json': ['laneSlug', 'laneNullableSlug', 'factorySlug'],
};

test('gives each slug of the lane, factory and snapshot schemas the slug rule of the list', () => {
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

test('takes and refuses the example slugs', () => {
  const shape = new RegExp(list.slugPattern, 'u');

  assert.deepEqual(examples.allowedSlugs.filter((slug) => !shape.test(slug)), []);
  assert.deepEqual(examples.refusedSlugs.filter((slug) => shape.test(slug)), []);
});
