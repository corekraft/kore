import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { TopLine } from './TopLine';
import type { Factory, FactoryRecord, Snapshot } from './verdict';

const CSS = readFileSync(join(import.meta.dirname, 'cockpit.css'), 'utf8');
const SCHEMA_FIXTURES = join(import.meta.dirname, '..', '..', 'schema', 'fixtures');
const read = (...path: string[]): unknown => JSON.parse(readFileSync(join(SCHEMA_FIXTURES, ...path), 'utf8'));
const record = (name: string): Factory => ({
  ...(read('factory', name) as FactoryRecord),
  asOf: '2026-12-21T18:30:00Z',
  stale: false,
});

const WELL = (read('snapshot-with-factory.json') as Snapshot).factory as Factory;
const RED = record('factory-main-red.json');
const OLD_FULL_RUN = record('factory-old-full-run.json');
const MINIMAL = record('factory-minimal.json');
const NOW = new Date('2026-12-21T18:45:00Z');
const NAMES = [
  'main',
  'nonprod',
  'prod',
  'release',
  'waiting on the owner',
  'open pulls',
  'merged in the last 24 hours',
  'open tickets by tier',
  'hc terminals',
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

test('the contract example shows each cell and each total in words', () => {
  expect(shownOf(show(WELL).container)).toStrictEqual([
    ['main', 'good', 'green'],
    ['nonprod', 'good', 'up'],
    ['prod', 'good', 'up'],
    ['release', 'plain', '0.82.0 on prod since 2026-12-21'],
    ['waiting on the owner', 'plain', '3'],
    ['open pulls', 'plain', '7', '2 older than 2 hours'],
    ['merged in the last 24 hours', 'plain', '31'],
    ['open tickets by tier', 'plain', 'now-1: 4', 'next-2: 12', 'later-3: 40'],
    ['hc terminals', 'plain', 'kore-agent-runner: 5 live, 3 working', 'kore-nonprod: 2 live, 0 working'],
  ]);
});

test('a red main and a prod that is down show red, in words', () => {
  const { container } = show(RED);
  expect(shownOf(container).slice(0, 3)).toStrictEqual([
    ['main', 'bad', 'red'],
    ['nonprod', 'good', 'up'],
    ['prod', 'bad', 'down'],
  ]);
});

test('an unknown main, unknown environments and a missing release are grey and say so', () => {
  expect(shownOf(show(MINIMAL).container)).toStrictEqual([
    ['main', 'grey', 'unknown'],
    ['nonprod', 'grey', 'unknown'],
    ['prod', 'grey', 'unknown'],
    ['release', 'grey', 'not known'],
    ['waiting on the owner', 'plain', '0'],
    ['open pulls', 'plain', '0', '0 older than 2 hours'],
    ['merged in the last 24 hours', 'plain', '0'],
    ['open tickets by tier', 'plain', 'none'],
    ['hc terminals', 'plain', 'none'],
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

test('a record turns grey in every cell once it is more than 30 minutes old on an open page', () => {
  expect(cell(show(WELL, false, new Date('2026-12-21T19:00:00Z')).container, 'main').getAttribute('data-state')).toBe('good');
  cleanup();
  greyWith('stale factory record', show(WELL, false, new Date('2026-12-21T19:00:01Z')).container);
});

test('a record with a time that cannot be read is grey in every cell', () => {
  greyWith('stale factory record', show({ ...WELL, asOf: 'never' }).container);
});

test('after a failed load every cell is grey and says why, with or without an earlier record', () => {
  greyWith('the last load failed', show(WELL, true).container);
  cleanup();
  greyWith('the last load failed', show(undefined, true).container);
});

test('the owner cell shows its count first, then each item', () => {
  const found = cell(show(WELL).container, 'waiting on the owner');
  expect([...found.children].map((child) => child.textContent)).toStrictEqual([
    'waiting on the owner',
    '3',
    'Approve the spend for the second sandbox nodeMerge the release pull request of 0.83.0Choose the name of the cockpit tab',
  ]);
});

test('an owner item with a URL is a link, and no other text is a link', () => {
  const { container } = show(WELL);
  const links = [...cell(container, 'waiting on the owner').querySelectorAll('a')].map((link) => [link.textContent, link.getAttribute('href')]);
  expect(links).toStrictEqual([
    ['Approve the spend for the second sandbox node', 'https://github.com/corekraft/kore/issues/8149'],
    ['Merge the release pull request of 0.83.0', 'https://github.com/corekraft/kore/pull/8148'],
  ]);
  expect(within(cell(container, 'waiting on the owner')).getByText('Choose the name of the cockpit tab').tagName).toBe('SPAN');
});

const linksOf = (found: HTMLElement) => [...found.querySelectorAll('a')].map((link) => [link.textContent, link.getAttribute('href')]);

test('the main cell links the words full run and push run to the addresses of the record', () => {
  const found = cell(show(RED).container, 'main');
  expect(linksOf(found)).toStrictEqual([
    ['full run', RED.main.fullRunUrl],
    ['push run', RED.main.pushRunUrl],
  ]);
  expect([...found.children].map((child) => child.textContent)).toStrictEqual(['main', 'red', 'full runpush run']);
});

test('a null run address shows no words for that run', () => {
  const only = (main: Partial<Factory['main']>) => cell(show({ ...RED, main: { ...RED.main, ...main } }).container, 'main');
  expect(only({ fullRunUrl: null }).textContent).toBe('mainredpush run');
  cleanup();
  expect(only({ pushRunUrl: null }).textContent).toBe('mainredfull run');
  cleanup();
  const neither = only({ fullRunUrl: null, pushRunUrl: null });
  expect(neither.textContent).toBe('mainred');
  expect(neither.querySelector('a, .top-links')).toBeNull();
});

const linkAges = (found: HTMLElement) =>
  [...found.querySelectorAll<HTMLElement>('.top-link')].map((link) => [link.querySelector('a')?.textContent, link.querySelector('.top-link-age')?.textContent ?? null]);

test('an old full run with a new push run shows the age of the full run next to its own link, and no age for the push run', () => {
  const found = cell(show(OLD_FULL_RUN).container, 'main');
  expect(linksOf(found)).toStrictEqual([
    ['full run', OLD_FULL_RUN.main.fullRunUrl],
    ['push run', OLD_FULL_RUN.main.pushRunUrl],
  ]);
  expect(linkAges(found)).toStrictEqual([
    ['full run', '3 d ago'],
    ['push run', null],
  ]);
});

test('a run with no completion time, or with a null one, shows no age', () => {
  expect(linkAges(cell(show(RED).container, 'main'))).toStrictEqual([
    ['full run', null],
    ['push run', null],
  ]);
  cleanup();
  const nullTime = { ...OLD_FULL_RUN, main: { ...OLD_FULL_RUN.main, fullRunCompletedAt: null } };
  expect(linkAges(cell(show(nullTime).container, 'main'))).toStrictEqual([
    ['full run', null],
    ['push run', null],
  ]);
});

test('a full run with no address shows no link and no age', () => {
  const noAddress = { ...OLD_FULL_RUN, main: { ...OLD_FULL_RUN.main, fullRunUrl: null } };
  expect(linkAges(cell(show(noAddress).container, 'main'))).toStrictEqual([['push run', null]]);
});

test('only the main cell links a run', () => {
  const { container } = show(RED);
  expect(cellsOf(container).filter((found) => found.querySelector('.top-links') !== null)).toStrictEqual([cell(container, 'main')]);
});

test('a run link of a cell that is not grey takes the link colour', () => {
  expect(CSS).toContain('.cockpit-screen .top-links a {\n  color: var(--info);\n}');
});

test('the totals sit in their own list under the top line', () => {
  const { getByRole } = show(WELL);
  expect(cellsOf(getByRole('list', { name: 'Totals' })).map((found) => found.getAttribute('aria-label'))).toStrictEqual(NAMES.slice(5));
});

test('a grey cell, its links included, is styled with the muted colour', () => {
  expect(CSS).toContain(".cockpit-screen .top-cell[data-state='grey'] {\n  --c: var(--muted);\n  color: var(--muted);\n}");
  expect(CSS).toContain(".cockpit-screen .top-cell[data-state='grey'] a {\n  color: var(--muted);\n}");
});

test('only a good or a bad cell takes the ok or the bad colour', () => {
  const coloured = CSS.split('}').flatMap((chunk) => {
    const [selectors = '', body = ''] = chunk.split('{').slice(-2);
    return /var\(--(ok|bad)\b/.test(body) ? selectors.split(',').map((selector) => selector.trim()) : [];
  });
  expect(coloured.filter((selector) => selector.includes('.top-'))).toEqual([
    ".cockpit-screen .top-cell[data-state='good']",
    ".cockpit-screen .top-cell[data-state='bad']",
  ]);
});
