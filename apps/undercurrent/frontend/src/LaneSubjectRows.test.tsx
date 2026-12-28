import { cleanup, render, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { CardList } from './CardList';
import { ALL_WELL } from './fixture-snapshots';
import { LaneSubjectRows } from './LaneSubjectRows';
import type { LaneSubject } from './verdict';

const NOW = new Date('2026-12-28T12:00:00Z');
const LINK = 'https://github.com/corekraft/kore/issues/8291';

afterEach(() => {
  cleanup();
});

function minutesBefore(minutes: number): string {
  return new Date(NOW.getTime() - minutes * 60_000).toISOString();
}

function subject(overrides: Partial<LaneSubject> = {}): LaneSubject {
  return {
    schemaVersion: 1,
    kind: 'lane',
    product: 'undercurrent',
    observedAt: minutesBefore(10),
    stations: { received: 1, grilling: 0, specced: 0, delivering: 2, live: 4 },
    requests: [
      {
        key: 'undercurrent-12',
        title: 'Show the age of the full run',
        link: LINK,
        station: 'delivering',
        spendCents: null,
        currency: null,
        band: 'normal',
        sign: 'ok',
      },
    ],
    ...overrides,
  };
}

function show(subjects: readonly LaneSubject[] | undefined) {
  return render(<LaneSubjectRows subjects={subjects} now={NOW} />);
}

function rowNames(container: HTMLElement): (string | null)[] {
  return [...container.querySelectorAll('li.lane-row')].map((row) => row.getAttribute('aria-label'));
}

function statesOf(container: HTMLElement): (string | null)[] {
  return [...container.querySelectorAll('li.lane-row')].map((row) => row.getAttribute('data-state'));
}

function factsOf(row: HTMLElement): Record<string, string> {
  return Object.fromEntries(
    [...row.querySelectorAll('.lane-fact')].map((fact) => [
      fact.querySelector('.lane-fact-name')?.textContent ?? '',
      fact.querySelector('.lane-fact-value')?.textContent ?? '',
    ]),
  );
}

test('the screen shows one row for each lane subject, with a link for each request and each open pull request', () => {
  const { container, getByRole } = show([
    subject({
      pullRequests: { total: 1, items: [{ title: 'Schema step of the lane subject', link: 'https://github.com/corekraft/kore/pull/9001' }] },
    }),
    subject({ product: 'agent-runtime', requests: [] }),
  ]);

  expect(rowNames(container)).toStrictEqual(['undercurrent', 'agent-runtime']);
  const row = getByRole('listitem', { name: 'undercurrent' });
  expect(within(row).getByRole('link', { name: 'Show the age of the full run' }).getAttribute('href')).toBe(LINK);
  expect(within(row).getByRole('link', { name: 'Schema step of the lane subject' }).getAttribute('href')).toBe(
    'https://github.com/corekraft/kore/pull/9001',
  );
});

test('a list the snapshot does not carry reads not known, a list with a total of 0 reads none, and a total of 2 reads 2 with its items', () => {
  const { getByRole } = show([
    subject({
      asks: { total: 0, items: [] },
      currentWork: {
        total: 2,
        items: [
          { title: 'Lane subject rows on the screen', link: 'https://github.com/corekraft/kore/issues/8708' },
          { title: 'Schema step of the lane subject', link: 'https://github.com/corekraft/kore/pull/9001' },
        ],
      },
    }),
  ]);
  const row = getByRole('listitem', { name: 'undercurrent' });
  const facts = factsOf(row);

  expect([facts['Current work'], facts.Blockers, facts['Open asks'], facts['Open pulls']]).toStrictEqual(['2', 'not known', 'none', 'not known']);
  expect(within(row).getByRole('link', { name: 'Lane subject rows on the screen' })).toBeTruthy();
});

test('a blocker shows its title, its link and the product it waits on', () => {
  const { getByRole } = show([
    subject({
      blockers: {
        total: 1,
        items: [
          {
            title: 'Waiting for the registration route',
            link: 'https://github.com/corekraft/kore/issues/6791',
            blockerLink: 'https://github.com/corekraft/kore/issues/6791',
            blockerProduct: 'agent-runtime',
          },
        ],
      },
    }),
  ]);

  const row = getByRole('listitem', { name: 'undercurrent' });
  expect(factsOf(row).Blockers).toBe('1');
  expect(within(row).getByRole('link', { name: 'Waiting for the registration route' }).getAttribute('href')).toBe(
    'https://github.com/corekraft/kore/issues/6791',
  );
  expect(row.textContent).toContain('waiting on agent-runtime');
});

test('the five station counts show on the row, in station order', () => {
  const { getByRole } = show([subject()]);

  expect(factsOf(getByRole('listitem', { name: 'undercurrent' }))).toMatchObject({
    Received: '1',
    Grilling: '0',
    Specced: '0',
    Delivering: '2',
    Live: '4',
  });
});

test('a row with no report for ninety minutes is grey, and a row reported more recently is not', () => {
  const { container } = show([
    subject({ product: 'quiet', observedAt: minutesBefore(90) }),
    subject({ product: 'busy', observedAt: minutesBefore(5) }),
  ]);

  expect(statesOf(container)).toStrictEqual(['grey', 'ok']);
});

test('a grey lane subject row shows the word silent with the class the hand-posted rows use, and a row that is not grey does not', () => {
  const { getByRole } = show([
    subject({ product: 'quiet', observedAt: minutesBefore(90) }),
    subject({ product: 'busy', observedAt: minutesBefore(5) }),
  ]);

  expect(within(getByRole('listitem', { name: 'quiet' })).getByText('silent').className).toBe('lane-silent');
  expect(within(getByRole('listitem', { name: 'busy' })).queryByText('silent')).toBeNull();
});

test('a grey row says stale, as the other rows do', () => {
  const { getByRole } = show([subject({ observedAt: minutesBefore(120) })]);

  expect(within(getByRole('listitem', { name: 'undercurrent' })).getByText('stale')).toBeTruthy();
});

test('the time of the report shows as the other rows show a time: its age and a time element with the UTC stamp', () => {
  const observedAt = minutesBefore(10);
  const { getByRole } = show([subject({ observedAt })]);
  const time = getByRole('listitem', { name: 'undercurrent' }).querySelector('time');

  expect(time?.getAttribute('datetime')).toBe(observedAt);
  expect(time?.textContent).toContain('10 min ago');
});

test('the screen shows no lane subject row when the list is absent or empty', () => {
  expect(show(undefined).container.querySelector('li.lane-row')).toBeNull();
  cleanup();
  expect(show([]).container.querySelector('li.lane-row')).toBeNull();
});

test('a snapshot with no laneSubjects list renders the same screen as one with an empty list, and no subject section', () => {
  const absent = render(<CardList snapshot={ALL_WELL} source="file" now={NOW} />);
  const absentMarkup = absent.container.innerHTML;
  expect(absent.container.querySelector('[aria-label="Lane subjects"]')).toBeNull();
  cleanup();

  const empty = render(<CardList snapshot={{ ...ALL_WELL, laneSubjects: [] }} source="file" now={NOW} />);

  expect(empty.container.innerHTML).toBe(absentMarkup);
});

test('the screen states the number of lane subjects left out, in the words the lanes use', () => {
  const { getByText } = render(<LaneSubjectRows subjects={[subject()]} now={NOW} leftOut={3} />);

  expect(getByText('Lane subjects left out to stay under the size limit: 3').className).toBe('lane-missing');
});

test('a block with every lane subject left out states the number, and does not say nothing is shown', () => {
  const { getByText, container } = render(<LaneSubjectRows subjects={[]} now={NOW} leftOut={2} />);

  expect(getByText('Lane subjects left out to stay under the size limit: 2')).toBeTruthy();
  expect(container.querySelector('li.lane-row')).toBeNull();
});

test('a block with no lane subject left out says nothing about it', () => {
  const { queryByText } = show([subject()]);

  expect(queryByText(/left out/)).toBeNull();
});

test('the card list shows the number of lane subjects left out that the snapshot states', () => {
  const { getByText } = render(
    <CardList snapshot={{ ...ALL_WELL, laneSubjects: [subject()], laneSubjectsLeftOut: 4 }} source="live" now={NOW} />,
  );

  expect(getByText('Lane subjects left out to stay under the size limit: 4')).toBeTruthy();
});

test('the card list shows a lane subject row above the cards when the snapshot carries the list', () => {
  const { container } = render(<CardList snapshot={{ ...ALL_WELL, laneSubjects: [subject()] }} source="file" now={NOW} />);
  const block = container.querySelector('[aria-label="Lane subjects"]');
  const grid = container.querySelector('.cockpit-grid');

  expect(block).not.toBeNull();
  expect(rowNames(container)).toStrictEqual(['undercurrent']);
  expect(block !== null && grid !== null && (block.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true);
});
