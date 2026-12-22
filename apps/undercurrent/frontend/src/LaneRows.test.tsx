import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { CardList } from './CardList';
import { ALL_WELL } from './fixture-snapshots';
import lanesSection from './fixtures/lanes-section.json';
import { LaneRows } from './LaneRows';
import { checkSnapshot } from './snapshot-check';
import type { Lane } from './verdict';

const LANES = lanesSection as Lane[];
const NOW = new Date('2026-12-21T17:00:00Z');
const CSS = readFileSync(join(import.meta.dirname, 'cockpit.css'), 'utf8');

afterEach(() => {
  cleanup();
});

function show(lanes: readonly Lane[] | undefined, failed = false, leftOut?: number) {
  return render(<LaneRows lanes={lanes} now={NOW} failed={failed} leftOut={leftOut} />);
}

function rowNames(container: HTMLElement): (string | null)[] {
  return [...container.querySelectorAll('li.lane-row')].map((row) => row.getAttribute('aria-label'));
}

function factsOf(row: HTMLElement): Record<string, string> {
  return Object.fromEntries(
    [...row.querySelectorAll('.lane-fact')].map((fact) => [
      fact.querySelector('.lane-fact-name')?.textContent ?? '',
      fact.querySelector('.lane-fact-value')?.textContent ?? '',
    ]),
  );
}

function textsOf(row: HTMLElement, selector: string): (string | null)[] {
  return [...row.querySelectorAll(selector)].map((element) => element.textContent);
}

function statesOf(container: HTMLElement): (string | null)[] {
  return [...container.querySelectorAll('li.lane-row')].map((row) => row.getAttribute('data-state'));
}

test('the three lane fixture passes the snapshot check', () => {
  expect(checkSnapshot(JSON.stringify({ ...ALL_WELL, lanes: LANES }))).toStrictEqual([]);
});

test('the screen shows one row for each lane, blocked first and silent last', () => {
  const { container } = show(LANES);
  expect(rowNames(container)).toStrictEqual(['agent-runtime', 'undercurrent', 'delivery-probe']);
});

test('a silent lane sorts after a lane that is not silent, even when the silent lane is blocked', () => {
  const [silent, quiet] = LANES;
  const { container } = show([{ ...silent, blockers: [{ text: 'Stuck', sinceHours: 1 }] }, quiet]);
  expect(rowNames(container)).toStrictEqual(['undercurrent', 'delivery-probe']);
});

test('a row shows the goal, the current work, and the count and first text of blockers and open asks', () => {
  const { getByRole } = show(LANES);
  expect(factsOf(getByRole('listitem', { name: 'agent-runtime' }))).toStrictEqual({
    Goal: 'Run each writer in a sandbox with a start under two seconds',
    Now: 'Reviewing the devmapper thin pool row of the hill-climb',
    Blockers: '2: Waiting for the nonprod node to take the devmapper role',
    'Open asks': '1: Approve the spend for the second sandbox node',
    'Open pulls': '2',
    Writers: '1 working',
    'Last activity': '30 min ago2026-12-21T16:30:00Z',
    'As of': '15 min ago2026-12-21T16:45:00Z',
  });
});

test('a lane with no blocker, ask, pull or writer says none', () => {
  const { getByRole } = show(LANES);
  const facts = factsOf(getByRole('listitem', { name: 'delivery-probe' }));
  expect([facts.Blockers, facts['Open asks'], facts['Open pulls'], facts.Writers]).toStrictEqual(['none', 'none', '0', '0 working']);
});

test('each open pull shows its title, its checks word and whom it waits on', () => {
  const { getByRole } = show(LANES);
  expect(textsOf(getByRole('listitem', { name: 'agent-runtime' }), '.lane-pulls li')).toStrictEqual([
    'feat(host-node): devmapper thin pool for the spike rolechecks passingwaiting on owner-main',
    'docs(agent-runtime): the decision record gets the k3s-in-guest resultchecks runningnot waiting',
  ]);
});

test('a pull title is a link to its URL, and no other text is a link', () => {
  const { container } = show(LANES);
  const links = [...container.querySelectorAll('a')].map((link) => [link.textContent, link.getAttribute('href')]);
  expect(links).toStrictEqual([
    ['feat(host-node): devmapper thin pool for the spike role', 'https://github.com/corekraft/kore/pull/8133'],
    ['docs(agent-runtime): the decision record gets the k3s-in-guest result', 'https://github.com/corekraft/kore/pull/8130'],
    ['feat(undercurrent): the screen shows one row per lane', 'https://github.com/corekraft/kore/pull/8190'],
  ]);
});

test('only working writers are listed, a sandbox writer with its start time and memory', () => {
  const { getByRole } = show(LANES);
  expect(textsOf(getByRole('listitem', { name: 'agent-runtime' }), '.lane-writers li')).toStrictEqual(['uc-lane-record, host']);
  expect(textsOf(getByRole('listitem', { name: 'undercurrent' }), '.lane-writers li')).toStrictEqual([
    'uc-screen-lanes, sandbox, start 1400 ms, memory 512 MB',
  ]);
});

test('a sandbox writer with no measurement says not measured', () => {
  const quiet = LANES[1];
  const { getByRole } = show([{ ...quiet, writers: [{ ...quiet.writers[0], startMs: null, memoryMb: null }] }]);
  expect(textsOf(getByRole('listitem', { name: 'undercurrent' }), '.lane-writers li')).toStrictEqual([
    'uc-screen-lanes, sandbox, start not measured, memory not measured',
  ]);
});

test('the bench rows show in a table under the lane that has them, and no other lane has a table', () => {
  const { container, getByRole } = show(LANES);
  expect(container.querySelectorAll('table')).toHaveLength(1);
  const table = within(getByRole('listitem', { name: 'agent-runtime' })).getByRole('table', { name: 'Bench' });
  const rows = [...table.querySelectorAll('tr')].map((row) => [...row.children].map((cell) => cell.textContent));
  expect(rows).toStrictEqual([
    ['Row', 'Writers', 'Start', 'Memory', 'Outcome'],
    ['row 1 baseline', '1', '2400 ms', '420 MB', 'clean'],
    ['row 2 devmapper', '1', 'not measured', 'not measured', 'not run'],
  ]);
});

test('a silent lane says silent and is grey, and the other lanes are not', () => {
  const { container, getByRole } = show(LANES);
  expect(statesOf(container)).toStrictEqual(['blocked', 'ok', 'grey']);
  expect(within(getByRole('listitem', { name: 'delivery-probe' })).getByText('silent')).toBeTruthy();
  expect(within(getByRole('listitem', { name: 'undercurrent' })).queryByText('silent')).toBeNull();
});

test('a lane whose record is older than the freshness limit is grey and says stale', () => {
  const { container, getByRole } = show([{ ...LANES[1], asOf: '2026-12-21T15:00:00Z' }]);
  expect(statesOf(container)).toStrictEqual(['grey']);
  expect(within(getByRole('listitem', { name: 'undercurrent' })).getByText('stale')).toBeTruthy();
});

test('after a failed load every row is grey and the block says so', () => {
  const { container, getByText } = show(LANES, true);
  expect(statesOf(container)).toStrictEqual(['grey', 'grey', 'grey']);
  expect(getByText('The last load failed')).toBeTruthy();
});

test('a failed load with no lane data shows a grey block and no row', () => {
  const { container, getByText } = show(undefined, true);
  expect(getByText('no lane data').className).toBe('lane-missing');
  expect(container.querySelector('li.lane-row')).toBeNull();
});

test('a snapshot with no lanes block shows no lane data in grey', () => {
  expect(show(undefined).getByText('no lane data').className).toBe('lane-missing');
});

test('an empty lanes block says no lanes in grey', () => {
  expect(show([]).getByText('no lanes').className).toBe('lane-missing');
});

test('the block says how many lanes were left out', () => {
  const { container, getByText } = show(LANES, false, 7);
  expect(getByText('Lanes left out to stay under the size limit: 7').className).toBe('lane-missing');
  expect(container.querySelectorAll('li.lane-row')).toHaveLength(3);
});

test('a block with no lane left out says nothing about it', () => {
  expect(show(LANES).queryByText(/left out/)).toBeNull();
});

test('a block with every lane left out states the number, and does not say no lanes', () => {
  const { getByText, queryByText } = show([], false, 2);
  expect(getByText('Lanes left out to stay under the size limit: 2')).toBeTruthy();
  expect(queryByText('no lanes')).toBeNull();
});

test('the card list shows the number of lanes left out that the snapshot states', () => {
  const snapshot = { ...ALL_WELL, lanes: LANES, lanesLeftOut: 4 };
  const { getByText } = render(<CardList snapshot={snapshot} source="live" now={NOW} lanes={{ failed: false }} />);
  expect(getByText('Lanes left out to stay under the size limit: 4')).toBeTruthy();
});

test('the card list shows the lane block above the cards only when the lane flag is on', () => {
  const snapshot = { ...ALL_WELL, lanes: LANES };
  const off = render(<CardList snapshot={snapshot} source="file" now={NOW} />);
  expect(off.container.querySelector('.lane-section')).toBeNull();
  cleanup();
  const on = render(<CardList snapshot={snapshot} source="file" now={NOW} lanes={{ failed: false }} />);
  const block = on.container.querySelector('.lane-section');
  const grid = on.container.querySelector('.cockpit-grid');
  expect(block !== null && grid !== null && (block.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true);
});

test('the grey lane row and the missing lane words are styled with the muted colour, never the ok colour', () => {
  expect(CSS).toContain(".cockpit-screen .lane-row[data-state='grey'] {\n  --c: var(--muted);\n  color: var(--muted);\n}");
  expect(CSS).toContain('.cockpit-screen .lane-missing {\n  color: var(--muted);');
});
