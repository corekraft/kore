import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { TopLine } from './TopLine';
import type { Factory, FactoryRecord, Snapshot } from './verdict';

const SCHEMA_FIXTURES = join(import.meta.dirname, '..', '..', 'schema', 'fixtures');
const read = (...path: string[]): unknown => JSON.parse(readFileSync(join(SCHEMA_FIXTURES, ...path), 'utf8'));
const record = (name: string): Factory => ({
  ...(read('factory', name) as FactoryRecord),
  asOf: '2026-12-21T18:30:00Z',
  stale: false,
});

const WELL = (read('snapshot-with-factory.json') as Snapshot).factory as Factory;
const RED = record('factory-main-red.json');
const MINIMAL = record('factory-minimal.json');
const NOW = new Date('2026-12-21T18:45:00Z');
const NAMES = [
  'main',
  'nonprod',
  'prod',
  'release',
];

afterEach(() => {
  cleanup();
});

function show(factory: Factory | undefined, failed = false, now = NOW) {
  return render(<TopLine factory={factory} now={now} failed={failed} />);
}

function cellsOf(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('li.top-cell')];
}

function cell(container: HTMLElement, name: string): HTMLElement {
  const found = cellsOf(container).find((candidate) => candidate.getAttribute('aria-label') === name);
  if (found === undefined) throw new Error(`no cell ${name}`);
  return found;
}

function partsOf(found: HTMLElement): (string | null)[] {
  return [...found.querySelectorAll('.top-cell-value, .top-cell-detail, .top-cell-why')].map((part) => part.textContent);
}

function shownOf(container: HTMLElement) {
  return cellsOf(container).map((found) => [found.getAttribute('aria-label'), found.getAttribute('data-state'), ...partsOf(found)]);
}

function greyWith(why: string, container: HTMLElement): void {
  expect(cellsOf(container).map((found) => found.getAttribute('aria-label'))).toStrictEqual(NAMES);
  for (const found of cellsOf(container)) {
    expect(found.getAttribute('data-state')).toBe('grey');
    expect(found.querySelector('.top-cell-why')?.textContent).toBe(why);
  }
}

test('the contract example shows each cell in words', () => {
  expect(shownOf(show(WELL).container)).toStrictEqual([
    ['main', 'good', 'green', 'full run', 'push run'],
    ['nonprod', 'good', 'up'],
    ['prod', 'good', 'up'],
    ['release', 'plain', '0.82.0 on prod since 2026-12-21'],
  ]);
});

test('a red main and a prod that is down show red, in words', () => {
  const { container } = show(RED);
  expect(shownOf(container).slice(0, 3)).toStrictEqual([
    ['main', 'bad', 'red', 'full run', 'push run'],
    ['nonprod', 'good', 'up'],
    ['prod', 'bad', 'down'],
  ]);
});

test('an unknown main, unknown environments and a missing release are grey and say so', () => {
  expect(shownOf(show(MINIMAL).container)).toStrictEqual([
    ['main', 'grey', 'unknown', 'full run not known', 'push run not known'],
    ['nonprod', 'grey', 'unknown'],
    ['prod', 'grey', 'unknown'],
    ['release', 'grey', 'not known'],
  ]);
});

test('with no factory block every cell is grey, says why and shows no value', () => {
  const { container } = show(undefined);
  greyWith('no factory data', container);
  expect(container.querySelector('.top-cell-value, .top-cell-detail')).toBeNull();
});

test('a stale record is grey in every cell and says why, even when main is red', () => {
  const { container } = show({ ...RED, stale: true });
  greyWith('stale factory record', container);
  expect(partsOf(cell(container, 'main'))).toContain('red');
});

test('a record that ages past the freshness limit on an open page turns grey in every cell', () => {
  greyWith('stale factory record', show(WELL, false, new Date('2026-12-21T19:30:01Z')).container);
});

test('a record with a time that cannot be read is grey in every cell', () => {
  greyWith('stale factory record', show({ ...WELL, asOf: 'never' }).container);
});

test('after a failed load every cell is grey and says why, with or without an earlier record', () => {
  greyWith('the last load failed', show(WELL, true).container);
  cleanup();
  greyWith('the last load failed', show(undefined, true).container);
});

test('the main cell shows no run number, and no run is a link', () => {
  const found = cell(show(RED).container, 'main');
  expect(found.textContent).not.toContain('27183');
  expect(found.querySelector('a')).toBeNull();
});
