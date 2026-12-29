import { expect, test } from 'vitest';
import { subjectRowsOf } from './lane-subject-rows';
import type { LaneSubject } from './verdict';

const NOW = new Date('2026-12-28T12:00:00Z');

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
    requests: [],
    ...overrides,
  };
}

const ITEM = { title: 'Lane subject rows on the screen', link: 'https://github.com/corekraft/kore/issues/8708' };

test('a list that the snapshot does not carry reads not known, and a list with a total of 0 reads none', () => {
  const [row] = subjectRowsOf([subject({ asks: { total: 0, items: [] } })], NOW);

  expect([row.currentWork.text, row.blockers.text, row.asks.text, row.pullRequests.text]).toStrictEqual([
    'not known',
    'not known',
    'none',
    'not known',
  ]);
});

test('a list with a total of 2 reads 2 and keeps each of its items', () => {
  const [row] = subjectRowsOf([subject({ currentWork: { total: 2, items: [ITEM, { ...ITEM, link: 'https://github.com/corekraft/kore/pull/9001' }] } })], NOW);

  expect(row.currentWork.text).toBe('2');
  expect(row.currentWork.items).toStrictEqual([ITEM, { ...ITEM, link: 'https://github.com/corekraft/kore/pull/9001' }]);
});

test('a row holds the five station counts in station order', () => {
  const [row] = subjectRowsOf([subject()], NOW);

  expect(row.stations).toStrictEqual([
    { name: 'Received', count: '1' },
    { name: 'Grilling', count: '0' },
    { name: 'Specced', count: '0' },
    { name: 'Delivering', count: '2' },
    { name: 'Live', count: '4' },
  ]);
});

test('a request keeps its title, its link, its station and its sign', () => {
  const [row] = subjectRowsOf(
    [
      subject({
        requests: [
          {
            key: 'undercurrent-12',
            title: 'Show the age of the full run',
            link: 'https://github.com/corekraft/kore/issues/8291',
            station: 'delivering',
            spendCents: null,
            currency: null,
            band: 'normal',
            sign: 'ok',
          },
        ],
      }),
    ],
    NOW,
  );

  expect(row.requests).toStrictEqual([
    {
      title: 'Show the age of the full run',
      link: 'https://github.com/corekraft/kore/issues/8291',
      station: 'delivering',
      sign: 'ok',
    },
  ]);
});

test('a subject with no report for ninety minutes is grey, and one reported eighty-nine minutes ago is not', () => {
  const [old, recent] = subjectRowsOf(
    [subject({ product: 'old', observedAt: minutesBefore(90) }), subject({ product: 'recent', observedAt: minutesBefore(89) })],
    NOW,
  );

  expect([old.grey, recent.grey]).toStrictEqual([true, false]);
});

test('each subject gives one row, in the order of the snapshot', () => {
  const rows = subjectRowsOf([subject({ product: 'undercurrent' }), subject({ product: 'agent-runtime' })], NOW);

  expect(rows.map((row) => row.product)).toStrictEqual(['undercurrent', 'agent-runtime']);
});
