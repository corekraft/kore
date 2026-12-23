import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { OWNER_NAMES, TOKEN_SHAPES } from './check-factory-redaction.mjs';

const KOTLIN = new URL('../bff/src/main/kotlin/dev/kore/bff/cockpit/FactoryRedaction.kt', import.meta.url);
const source = readFileSync(KOTLIN, 'utf8');

test('the workflow check refuses the same owner names as the factory route', () => {
  const list = source.match(/(?:private|internal) val ownerNames = listOf\(([^)]*)\)/);
  assert.ok(list, 'FactoryRedaction.kt declares no ownerNames list that this test can read');
  assert.deepEqual(OWNER_NAMES, [...list[1].matchAll(/"([^"]*)"/g)].map((name) => name[1]));
});

test('the workflow check refuses the same token shapes as the factory route', () => {
  const shapes = [...source.matchAll(/Regex\("""(.*?)"""\)/g)].map((shape) => shape[1]);
  assert.ok(shapes.length > 0, 'FactoryRedaction.kt declares no token shape that this test can read');
  assert.deepEqual(TOKEN_SHAPES.map((shape) => shape.source.replaceAll('\\/', '/')), shapes);
});
