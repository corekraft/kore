import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { checkSnapshot, sandboxRowFits } from './snapshot-check';

type Json = Record<string, unknown>;

const FIXTURES = join(import.meta.dirname, '..', '..', 'schema', 'fixtures');
const ALL_WELL = JSON.parse(readFileSync(join(FIXTURES, 'all-well.json'), 'utf8')) as Json;

const LISTED = {
  product: 'undercurrent',
  lane: 'sandbox-rows',
  sandbox: 'sandbox-rows-1',
  state: 'working',
  link: 'https://github.com/corekraft/kore/issues/9477',
  observedAt: '2026-12-28T11:55:00Z',
  stale: false,
};

function withSandboxes(sandboxes: Json): string {
  return JSON.stringify({ ...ALL_WELL, sandboxes });
}

test('accepts a snapshot with a sandboxes block of one listed sandbox', () => {
  expect(checkSnapshot(withSandboxes({ total: 1, items: [LISTED] }))).toStrictEqual([]);
});

test('accepts a snapshot whose sandbox row has a field the layout does not name, so the row alone is dropped', () => {
  const text = withSandboxes({ total: 2, items: [LISTED, { ...LISTED, colour: 'red' }] });
  expect(checkSnapshot(text)).toStrictEqual([]);
});

test('accepts a snapshot whose sandbox row has a state the layout does not list, so the row alone is dropped', () => {
  const text = withSandboxes({ total: 2, items: [LISTED, { ...LISTED, state: 'sleeping' }] });
  expect(checkSnapshot(text)).toStrictEqual([]);
});

test('a sandbox row fits the layout when it has every field, and not when a field is unknown or a state is not listed', () => {
  expect(sandboxRowFits(LISTED)).toBe(true);
  expect(sandboxRowFits({ ...LISTED, colour: 'red' })).toBe(false);
  expect(sandboxRowFits({ ...LISTED, state: 'sleeping' })).toBe(false);
});

test('refuses a list of more than twenty items, and names the items', () => {
  const items = Array.from({ length: 21 }, () => LISTED);
  expect(checkSnapshot(withSandboxes({ total: 21, items })).map((refusal) => refusal.path)).toStrictEqual([
    '$.sandboxes.items',
  ]);
});
