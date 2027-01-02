import { focusManager } from '@tanstack/react-query';
import { act, cleanup, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { App } from './App';
import { actedEventSource, fakeFetch, heldReply, reply, settle } from './board-test-support';
import { COCKPIT_FILE_PATH, COCKPIT_SNAPSHOT_PATH, FLAGS_PATH, TILES_PATH } from './api';
import {
  COCKPIT_FACTORY_FLAG,
  COCKPIT_GLANCE_STAGES_FLAG,
  COCKPIT_LANES_FLAG,
  COCKPIT_PLATFORM_CARDS_FLAG,
  COCKPIT_PRODUCT_CARD_FLAG,
  COCKPIT_SCREEN_FLAG,
  COCKPIT_UPTIME_STRIP_FLAG,
} from './flags';

const TILES_ANSWER = { seq: 1, tiles: [{ x: 0, y: 0, color: 'red' }] };
const ALL_WELL_FILE_TEXT = readFileSync(join(import.meta.dirname, 'fixtures', 'all-well.json'), 'utf8');
const COCKPIT_FILE_TEXT = readFileSync(
  join(import.meta.dirname, '..', '..', 'schema', 'fixtures', 'plan-undercurrent.json'),
  'utf8',
);
const REFUSED_COCKPIT_TEXT = COCKPIT_FILE_TEXT.replace('Build the cockpit', 'Build ghp_ the cockpit');
const PRODUCTS_FILE_TEXT = readFileSync(join(import.meta.dirname, 'fixtures', 'products.json'), 'utf8');

function fakePlatform(
  flagsReply: () => Response | Promise<Response> = () => reply(200, {}),
  cockpitFile: string | null = COCKPIT_FILE_TEXT,
) {
  const { fetchFn, calls } = fakeFetch((call) => {
    if (call.url === FLAGS_PATH) return flagsReply();
    if (call.url === COCKPIT_SNAPSHOT_PATH) return reply(404, {});
    if (call.url === COCKPIT_FILE_PATH) {
      return cockpitFile === null ? reply(404, {}) : new Response(cockpitFile, { status: 200 });
    }
    return reply(200, TILES_ANSWER);
  });
  const { EventSourceFn, sources } = actedEventSource();
  vi.stubGlobal('fetch', fetchFn);
  vi.stubGlobal('EventSource', EventSourceFn);
  return { calls, sources };
}

function cellColors(within: string): string[] {
  const cells = document.querySelectorAll<HTMLElement>(`${within} .cell`);
  return [...cells].map((cell) => cell.style.backgroundColor);
}

test('App draws a board of 256 cells from the tiles that /api/tiles answers', async () => {
  const { calls } = fakePlatform();
  render(<App />);
  await settle();
  expect(cellColors('#board')).toHaveLength(256);
  expect(cellColors('#board')[0]).toBe('red');
  expect(calls.map((call) => call.url).sort((left, right) => left.localeCompare(right))).toStrictEqual([FLAGS_PATH, TILES_PATH]);
});

test('App shows no cockpit card while the cockpit flag is off', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: false }));
  render(<App />);
  await settle();
  expect(document.querySelector('section.cockpit')).toBeNull();
  expect(document.querySelectorAll('article.cockpit-card')).toHaveLength(0);
});

test('App holds the cockpit alone, with no Ribbon and no BoardView, while the cockpit flag is on and a snapshot is on screen', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true }));
  render(<App />);
  await settle();
  expect(document.querySelectorAll('article.cockpit-card')).toHaveLength(1);
  expect(document.querySelector('.ribbon')).toBeNull();
  expect(document.getElementById('board')).toBeNull();
});

test('App holds the Ribbon and the BoardView, and no cockpit, while the cockpit flag is off', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: false }));
  render(<App />);
  await settle();
  expect(document.querySelector('.ribbon')).not.toBeNull();
  expect(document.querySelector('section.cockpit')).toBeNull();
  expect(cellColors('#board')).toHaveLength(256);
});

test('App holds the Ribbon and the BoardView, and no cockpit, while the flags are still loading', async () => {
  fakePlatform(() => heldReply().response);
  render(<App />);
  await settle();
  expect(document.querySelector('.ribbon')).not.toBeNull();
  expect(document.querySelector('section.cockpit')).toBeNull();
  expect(cellColors('#board')).toHaveLength(256);
});

test('App holds the Ribbon and the BoardView, and no cockpit, while the cockpit flag is on and no snapshot is readable', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true }), null);
  render(<App />);
  await settle();
  expect(document.querySelector('.ribbon')).not.toBeNull();
  expect(document.querySelector('section.cockpit')).toBeNull();
  expect(cellColors('#board')).toHaveLength(256);
});

test('App shows the worst day caption of the uptime strip only while the uptime strip flag is on', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true }), ALL_WELL_FILE_TEXT);
  render(<App />);
  await settle();
  expect(document.body.textContent).not.toContain('worst day:');
  cleanup();
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true, [COCKPIT_UPTIME_STRIP_FLAG]: true }), ALL_WELL_FILE_TEXT);
  render(<App />);
  await settle();
  expect(document.body.textContent).toContain('worst day: 3 down min on 2026-12-10');
});

test('App puts the service state on the service list only while the platform cards flag is on', async () => {
  const now = new Date().toISOString();
  const fresh = ALL_WELL_FILE_TEXT.replaceAll('2026-12-16T09:00:00Z', now).replaceAll('2026-12-16T08:59:00Z', now);
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true }), fresh);
  render(<App />);
  await settle();
  expect(document.querySelectorAll('.summary-services [data-state]')).toHaveLength(0);
  cleanup();
  fakePlatform(
    () => reply(200, { [COCKPIT_SCREEN_FLAG]: true, [COCKPIT_PLATFORM_CARDS_FLAG]: true }),
    fresh,
  );
  render(<App />);
  await settle();
  expect(document.querySelector('.summary-services a[data-state]')?.getAttribute('data-state')).toBe('up');
});

test('App shows the glance stage dots on each idea while the glance stages flag is on', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true, [COCKPIT_GLANCE_STAGES_FLAG]: true }), ALL_WELL_FILE_TEXT);
  render(<App />);
  await settle();
  expect(document.querySelectorAll('.idea-dot').length).toBeGreaterThan(0);
});

test('App shows no glance stage dots while only the cockpit flag is on', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true }), ALL_WELL_FILE_TEXT);
  render(<App />);
  await settle();
  expect(document.querySelectorAll('.idea-dot')).toHaveLength(0);
});

test('App shows no product card while the product card flag is off, even with the cockpit flag on', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true }), PRODUCTS_FILE_TEXT);
  render(<App />);
  await settle();
  expect(document.body.textContent).not.toContain('Flagger');
});

test('App shows the product cards while the cockpit flag and the product card flag are both on', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true, [COCKPIT_PRODUCT_CARD_FLAG]: true }), PRODUCTS_FILE_TEXT);
  render(<App />);
  await settle();
  expect(document.body.textContent).toContain('Flagger');
  expect(document.body.textContent).toContain('Undercurrent: the factory view');
});

test('App shows the current plan step as the big text of the summary while the cockpit flag is on', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true }));
  render(<App />);
  await settle();
  expect(document.querySelector('.summary-now-text')?.textContent).toBe('Now: Research and decisions');
});

test('App shows no current plan step in the summary while the cockpit flag is off', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: false }));
  render(<App />);
  await settle();
  expect(document.querySelector('.summary-now')).toBeNull();
});

test('App says file on the card of a snapshot read from the snapshot file', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true }));
  render(<App />);
  await settle();
  expect(document.querySelector('article.cockpit-card .source')?.textContent).toBe('file');
});

test('App refuses a snapshot file that fails the redaction check, and shows no card', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true }), REFUSED_COCKPIT_TEXT);
  render(<App />);
  await settle();
  expect(document.querySelectorAll('article.cockpit-card')).toHaveLength(0);
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('holds a token or a private path');
});

test('App holds the Ribbon and the BoardView, beside the refusal alert, while the cockpit flag is on and the snapshot file is refused', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true }), REFUSED_COCKPIT_TEXT);
  render(<App />);
  await settle();
  expect(document.querySelector('[role="alert"]')).not.toBeNull();
  expect(document.querySelector('.ribbon')).not.toBeNull();
  expect(cellColors('#board')).toHaveLength(256);
});

test('App keeps the board and shows no cockpit card when the flags endpoint is missing', async () => {
  fakePlatform(() => reply(404, {}));
  render(<App />);
  await settle();
  expect(document.querySelector('section.cockpit')).toBeNull();
  expect(cellColors('#board')).toHaveLength(256);
});

test('App opens one event stream, and keeps it when App renders again and the board changes', async () => {
  const { sources } = fakePlatform();
  const view = render(<App />);
  await settle();
  view.rerender(<App />);
  await settle();
  await sources[0]?.dispatch('tile', { data: '{"x":1,"y":0,"color":"blue"}', id: '2' });
  view.rerender(<App />);
  await settle();
  expect(cellColors('#board').slice(0, 2)).toStrictEqual(['red', 'blue']);
  expect(sources.map(({ url, closed }) => ({ url, closed }))).toStrictEqual([
    { url: '/api/events', closed: false },
  ]);
});

const AVAILABILITY_FLAG = 'undercurrent.cockpit-availability';
const AVAILABILITY_ROUTE = '/api/cockpit/availability';

function asksFor(calls: { readonly url: string }[], url: string): number {
  return calls.filter((call) => call.url === url).length;
}

async function passTime(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

test('App reads the flags again 30 seconds after a failed first read, and shows the cockpit when the later read succeeds', async () => {
  vi.useFakeTimers();
  try {
    let flagsReads = 0;
    const { calls } = fakePlatform(() => {
      flagsReads += 1;
      return flagsReads === 1 ? reply(500, {}) : reply(200, { [COCKPIT_SCREEN_FLAG]: true });
    });
    render(<App />);
    await passTime(0);
    await passTime(0);
    expect(asksFor(calls, FLAGS_PATH)).toBe(1);
    expect(document.querySelector('section.cockpit')).toBeNull();
    await passTime(29_999);
    expect(asksFor(calls, FLAGS_PATH)).toBe(1);
    await passTime(1);
    expect(asksFor(calls, FLAGS_PATH)).toBe(2);
    expect(document.querySelectorAll('article.cockpit-card')).toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
});

test('App never asks the availability route while the availability flag is off', async () => {
  const { calls } = fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true, [AVAILABILITY_FLAG]: false }));
  render(<App />);
  await settle();
  expect(asksFor(calls, AVAILABILITY_ROUTE)).toBe(0);
});

test('App asks the availability route at once and again every 30 seconds, while the availability flag is on', async () => {
  vi.useFakeTimers();
  try {
    const { calls } = fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true, [AVAILABILITY_FLAG]: true }));
    render(<App />);
    await passTime(0);
    await passTime(0);
    expect(asksFor(calls, AVAILABILITY_ROUTE)).toBe(1);
    await passTime(30_000);
    expect(asksFor(calls, AVAILABILITY_ROUTE)).toBe(2);
  } finally {
    vi.useRealTimers();
  }
});

test('App places the ribbon above the board', () => {
  const markup = renderToStaticMarkup(<App />);
  expect(markup.indexOf('class="ribbon"')).toBeGreaterThanOrEqual(0);
  expect(markup.indexOf('class="ribbon"')).toBeLessThan(markup.indexOf('id="board"'));
});

test('App places the deploys counter inside the ribbon, above the board', () => {
  const markup = renderToStaticMarkup(<App />);
  expect(markup.indexOf('id="deploys"')).toBeGreaterThan(markup.indexOf('class="ribbon"'));
  expect(markup.indexOf('id="deploys"')).toBeLessThan(markup.indexOf('id="board"'));
});

test('main refuses a page that has no element with the id root', async () => {
  document.body.innerHTML = '';
  await expect(import('./main')).rejects.toThrow('the page has no element with the id root');
});

test('main renders App into the element with the id root', async () => {
  vi.resetModules();
  fakePlatform();
  document.body.innerHTML = '<div id="root"></div>';
  await act(() => import('./main'));
  await settle();
  expect(cellColors('#root #board')).toHaveLength(256);
});

test('main renders no board and sends the visitor to sign-in after a redirect answer from whoami', async () => {
  vi.resetModules();
  sessionStorage.clear();
  const assign = vi.fn<(url: string) => void>();
  vi.stubGlobal('location', { pathname: '/', assign });
  vi.stubGlobal('fetch', () => Promise.resolve({ type: 'opaqueredirect' } as Response));
  document.body.innerHTML = '<div id="root"></div>';
  try {
    await act(() => import('./main'));
    await settle();
    expect(assign).toHaveBeenCalledWith('/oauth2/authorization/golden-path');
    expect(document.getElementById('board')).toBeNull();
    expect(document.getElementById('root')?.innerHTML).toBe('');
  } finally {
    vi.unstubAllGlobals();
  }
});

const HEARTBEAT_FLAG = 'undercurrent.cockpit-heartbeat';
const BOARD_LOADS_BEFORE_FLAGS = 1;
const PODS_UP = { state: 'up', parts: [{ name: 'undercurrent-bff', availableReplicas: 1, specReplicas: 1 }], checkedAt: '2026-12-16T09:00:00Z' };

function beating(flags: Record<string, boolean>, tilesReply: () => Response, unreachable: () => boolean = () => false, fileText: () => string = () => COCKPIT_FILE_TEXT) {
  const { fetchFn, calls } = fakeFetch((call) => {
    if (unreachable()) return Promise.reject(new TypeError('network down'));
    if (call.url === FLAGS_PATH) return reply(200, flags);
    if (call.url === COCKPIT_SNAPSHOT_PATH) return reply(404, {});
    if (call.url === COCKPIT_FILE_PATH) return new Response(fileText(), { status: 200 });
    if (call.url === AVAILABILITY_ROUTE) return reply(200, PODS_UP);
    return tilesReply();
  });
  vi.stubGlobal('fetch', fetchFn);
  vi.stubGlobal('EventSource', actedEventSource().EventSourceFn);
  return calls;
}

const ALL_FLAGS = { [COCKPIT_SCREEN_FLAG]: true, [AVAILABILITY_FLAG]: true, [HEARTBEAT_FLAG]: true };

function bigWord(): string | null | undefined {
  return document.querySelector('.summary-availability')?.textContent;
}

async function openCockpit(): Promise<void> {
  vi.useFakeTimers();
  render(<App />);
  await passTime(0);
  await passTime(0);
}
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('App never makes a heartbeat check and shows the box as before while the heartbeat flag is off', async () => {
  const calls = beating({ ...ALL_FLAGS, [HEARTBEAT_FLAG]: false }, () => reply(200, TILES_ANSWER));
  await openCockpit();
  await passTime(60_000);
  expect(asksFor(calls, TILES_PATH)).toBe(BOARD_LOADS_BEFORE_FLAGS);
  expect(bigWord()).toBe('Up');
  expect(document.querySelector('.summary-beat')).toBeNull();
});

test('App checks the tiles route at once and every 30 seconds, and shows Up after a good check', async () => {
  const calls = beating(ALL_FLAGS, () => reply(200, TILES_ANSWER));
  await openCockpit();
  expect(asksFor(calls, TILES_PATH)).toBe(BOARD_LOADS_BEFORE_FLAGS + 1);
  await passTime(30_000);
  expect(asksFor(calls, TILES_PATH)).toBe(BOARD_LOADS_BEFORE_FLAGS + 2);
  expect(bigWord()).toBe('Up');
});

test('App shows Down after two failed checks in a row and Up again after a good one', async () => {
  let good = true;
  beating(ALL_FLAGS, () => (good ? reply(200, TILES_ANSWER) : reply(502, {})));
  await openCockpit();
  good = false;
  await passTime(30_000);
  expect(bigWord()).toBe('Up');
  await passTime(30_000);
  expect(bigWord()).toBe('Down');
  good = true;
  await passTime(30_000);
  expect(bigWord()).toBe('Up');
});

test('App shows Cannot tell, not Down, and makes no check while the browser is offline', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const calls = beating(ALL_FLAGS, () => reply(502, {}));
  await openCockpit();
  await passTime(90_000);
  expect(asksFor(calls, TILES_PATH)).toBe(BOARD_LOADS_BEFORE_FLAGS);
  expect(bigWord()).toBe('Cannot tell');
});

test('App keeps the cockpit and shows Down when the app stops, the tab gets focus back and two checks fail', async () => {
  let stopped = false;
  beating(ALL_FLAGS, () => reply(200, TILES_ANSWER), () => stopped);
  await openCockpit();
  expect(bigWord()).toBe('Up');
  stopped = true;
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await vi.advanceTimersByTimeAsync(0);
  });
  await passTime(30_000);
  await passTime(30_000);
  expect(document.querySelector('section.cockpit')).not.toBeNull();
  expect(document.getElementById('board')).toBeNull();
  expect(bigWord()).toBe('Down');
});

test('App keeps the cockpit when a later snapshot is refused, since only a good answer changes it', async () => {
  let text = COCKPIT_FILE_TEXT;
  beating(ALL_FLAGS, () => reply(200, TILES_ANSWER), () => false, () => text);
  await openCockpit();
  text = REFUSED_COCKPIT_TEXT;
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(document.querySelector('section.cockpit')).not.toBeNull();
  expect(document.querySelector('[role=alert]')).toBeNull();
});

const SNAPSHOT_EVERY_MS = 60_000;

function refreshing(flags: Record<string, boolean>, snapshotFile: () => Response = () => new Response(COCKPIT_FILE_TEXT, { status: 200 })) {
  const { fetchFn, calls } = fakeFetch((call) => {
    if (call.url === FLAGS_PATH) return reply(200, flags);
    if (call.url === COCKPIT_SNAPSHOT_PATH) return reply(404, {});
    if (call.url === COCKPIT_FILE_PATH) return snapshotFile();
    return reply(200, TILES_ANSWER);
  });
  vi.stubGlobal('fetch', fetchFn);
  vi.stubGlobal('EventSource', actedEventSource().EventSourceFn);
  return calls;
}

test('App reads the cockpit snapshot a second time after 60 seconds, while the cockpit flag is on', async () => {
  const calls = refreshing({ [COCKPIT_SCREEN_FLAG]: true });
  await openCockpit();
  expect(asksFor(calls, COCKPIT_SNAPSHOT_PATH)).toBe(1);
  await passTime(SNAPSHOT_EVERY_MS);
  expect(asksFor(calls, COCKPIT_SNAPSHOT_PATH)).toBe(2);
});

test('App reads the cockpit snapshot no second time before 60 seconds have passed', async () => {
  const calls = refreshing({ [COCKPIT_SCREEN_FLAG]: true });
  await openCockpit();
  await passTime(SNAPSHOT_EVERY_MS - 1);
  expect(asksFor(calls, COCKPIT_SNAPSHOT_PATH)).toBe(1);
});

test('App never reads the cockpit snapshot, at once or later, while the cockpit flag is off', async () => {
  const calls = refreshing({ [COCKPIT_SCREEN_FLAG]: false });
  await openCockpit();
  await passTime(SNAPSHOT_EVERY_MS * 3);
  expect(asksFor(calls, COCKPIT_SNAPSHOT_PATH)).toBe(0);
});

test('App keeps the last good snapshot on screen when the second read fails', async () => {
  let failing = false;
  const calls = refreshing({ [COCKPIT_SCREEN_FLAG]: true }, () => (failing ? reply(500, {}) : new Response(COCKPIT_FILE_TEXT, { status: 200 })));
  await openCockpit();
  const shownBefore = document.querySelector('section.cockpit')?.innerHTML;
  expect(shownBefore).toBeDefined();
  failing = true;
  await passTime(SNAPSHOT_EVERY_MS);
  expect(asksFor(calls, COCKPIT_SNAPSHOT_PATH)).toBe(2);
  expect(document.querySelector('section.cockpit')?.innerHTML).toBe(shownBefore);
  expect(document.querySelector('[role=alert]')).toBeNull();
  expect(document.getElementById('board')).toBeNull();
});

const LANES_TEXT = readFileSync(join(import.meta.dirname, '..', '..', 'schema', 'fixtures', 'snapshot-with-lanes.json'), 'utf8');
const BOTH_LANE_FLAGS = { [COCKPIT_SCREEN_FLAG]: true, [COCKPIT_LANES_FLAG]: true };
const SNAPSHOT_FILE_CALLS = [COCKPIT_FILE_PATH, COCKPIT_SNAPSHOT_PATH, FLAGS_PATH, TILES_PATH].sort((left, right) => left.localeCompare(right));

function urlsOf(calls: { readonly url: string }[]): string[] {
  return calls.map((call) => call.url).sort((left, right) => left.localeCompare(right));
}

test('App shows no lane block and sends no further request while the lane flag is off', async () => {
  const { calls } = fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true, [COCKPIT_LANES_FLAG]: false }), LANES_TEXT);
  render(<App />);
  await settle();
  expect(document.querySelector('.lane-section')).toBeNull();
  expect(urlsOf(calls)).toStrictEqual(SNAPSHOT_FILE_CALLS);
});

test('App shows one row for each lane of the snapshot while the lane flag is on', async () => {
  const { calls } = fakePlatform(() => reply(200, BOTH_LANE_FLAGS), LANES_TEXT);
  render(<App />);
  await settle();
  expect(document.querySelectorAll('li.lane-row')).toHaveLength(2);
  expect(urlsOf(calls)).toStrictEqual(SNAPSHOT_FILE_CALLS);
});

const LEFT_OUT_TEXT = JSON.stringify({ ...(JSON.parse(LANES_TEXT) as object), lanesLeftOut: 5 });

test('App shows the number of lanes that the snapshot left out while the lane flag is on', async () => {
  fakePlatform(() => reply(200, BOTH_LANE_FLAGS), LEFT_OUT_TEXT);
  render(<App />);
  await settle();
  const missing = [...document.querySelectorAll('.lane-section .lane-missing')].map((line) => line.textContent);
  expect(missing).toStrictEqual(['Lanes left out to stay under the size limit: 5']);
});

test('App shows no number of lanes left out while the lane flag is off', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true, [COCKPIT_LANES_FLAG]: false }), LEFT_OUT_TEXT);
  render(<App />);
  await settle();
  expect(document.querySelector('.cockpit-screen')).not.toBeNull();
  expect(document.body.textContent).not.toContain('Lanes left out');
});

test('App shows no lane block and asks no snapshot while the lane flag is on and the cockpit flag is off', async () => {
  const { calls } = fakePlatform(() => reply(200, { [COCKPIT_LANES_FLAG]: true }), LANES_TEXT);
  render(<App />);
  await settle();
  expect(document.querySelector('.lane-section')).toBeNull();
  expect(asksFor(calls, COCKPIT_SNAPSHOT_PATH)).toBe(0);
});

test('App shows the grey lane block when the first snapshot load fails and the lane flag is on', async () => {
  fakePlatform(() => reply(200, BOTH_LANE_FLAGS), null);
  render(<App />);
  await settle();
  const missing = [...document.querySelectorAll('.lane-section .lane-missing')].map((line) => line.textContent);
  expect(missing).toStrictEqual(['The last load failed', 'no lane data']);
  expect(document.querySelector('.lane-section')?.closest('.cockpit-screen')).not.toBeNull();
});

test('App shows no lane block when the snapshot load fails and the lane flag is off', async () => {
  fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true }), null);
  render(<App />);
  await settle();
  expect(document.querySelector('.lane-section')).toBeNull();
});

test('App turns the lane rows grey when a later snapshot load fails', async () => {
  vi.useFakeTimers();
  try {
    let loads = 0;
    const { fetchFn } = fakeFetch((call) => {
      if (call.url === FLAGS_PATH) return reply(200, BOTH_LANE_FLAGS);
      if (call.url !== COCKPIT_SNAPSHOT_PATH) return reply(200, TILES_ANSWER);
      loads += 1;
      return loads === 1 ? new Response(LANES_TEXT, { status: 200 }) : reply(500, {});
    });
    vi.stubGlobal('fetch', fetchFn);
    vi.stubGlobal('EventSource', actedEventSource().EventSourceFn);
    render(<App />);
    await passTime(0);
    await passTime(0);
    await passTime(60_000);
    const states = [...document.querySelectorAll('li.lane-row')].map((row) => row.getAttribute('data-state'));
    expect(states).toStrictEqual(['grey', 'grey']);
    expect(document.querySelector('.lane-section')?.textContent).toContain('The last load failed');
  } finally {
    vi.useRealTimers();
  }
});

const FACTORY_TEXT = readFileSync(join(import.meta.dirname, '..', '..', 'schema', 'fixtures', 'snapshot-with-factory.json'), 'utf8');
const FACTORY_ON = { [COCKPIT_SCREEN_FLAG]: true, [COCKPIT_FACTORY_FLAG]: true };

function topStates(): (string | null)[] {
  return [...document.querySelectorAll('li.top-cell')].map((cell) => cell.getAttribute('data-state'));
}

function topReasons(): string[] {
  return [...new Set([...document.querySelectorAll('li.top-cell .top-cell-why')].map((why) => why.textContent))];
}

test('the factory flag is named undercurrent.cockpit-factory', () => {
  expect(COCKPIT_FACTORY_FLAG).toBe('undercurrent.cockpit-factory');
});

test('App shows no top line and sends no further request while the factory flag is off, even with the lane flag on', async () => {
  const { calls } = fakePlatform(() => reply(200, { ...BOTH_LANE_FLAGS, [COCKPIT_FACTORY_FLAG]: false }), FACTORY_TEXT);
  render(<App />);
  await settle();
  expect(document.querySelector('section.cockpit')).not.toBeNull();
  expect(document.querySelector('.top-line')).toBeNull();
  expect(urlsOf(calls)).toStrictEqual(SNAPSHOT_FILE_CALLS);
});

test('App shows the top line above the summary and the lane rows while the factory flag is on', async () => {
  fakePlatform(() => reply(200, { ...FACTORY_ON, [COCKPIT_LANES_FLAG]: true }), FACTORY_TEXT);
  render(<App />);
  await settle();
  const sections = [...document.querySelectorAll('section.cockpit > section')].map((section) => section.getAttribute('aria-label'));
  expect(sections).toStrictEqual(['Top line', 'Summary', 'Lanes']);
  expect(document.querySelectorAll('li.top-cell')).toHaveLength(9);
});

test('App shows the top line while the factory flag is on and the lane flag is off', async () => {
  fakePlatform(() => reply(200, FACTORY_ON), FACTORY_TEXT);
  render(<App />);
  await settle();
  expect(document.querySelector('.top-line')).not.toBeNull();
  expect(document.querySelector('.lane-section')).toBeNull();
});

test('App shows no top line and asks no snapshot while the factory flag is on and the cockpit flag is off', async () => {
  const { calls } = fakePlatform(() => reply(200, { [COCKPIT_FACTORY_FLAG]: true }), FACTORY_TEXT);
  render(<App />);
  await settle();
  expect(document.querySelector('.top-line')).toBeNull();
  expect(asksFor(calls, COCKPIT_SNAPSHOT_PATH)).toBe(0);
});

test('App shows a grey top line when the snapshot has no factory block', async () => {
  fakePlatform(() => reply(200, FACTORY_ON));
  render(<App />);
  await settle();
  expect(topStates()).toStrictEqual(Array<string>(9).fill('grey'));
  expect(topReasons()).toStrictEqual(['no factory data']);
});

test.each([
  ['fails', null],
  ['is refused', REFUSED_COCKPIT_TEXT],
])('App shows a grey top line when the first snapshot load %s and the factory flag is on', async (_, text) => {
  fakePlatform(() => reply(200, FACTORY_ON), text);
  render(<App />);
  await settle();
  expect(topStates()).toStrictEqual(Array<string>(9).fill('grey'));
  expect(topReasons()).toStrictEqual(['the last load failed']);
  expect(document.querySelector('.top-line')?.closest('.cockpit-screen')).not.toBeNull();
  expect(document.querySelector('.lane-section')).toBeNull();
});

test('App shows no top line when the snapshot load fails and the factory flag is off', async () => {
  fakePlatform(() => reply(200, BOTH_LANE_FLAGS), null);
  render(<App />);
  await settle();
  expect(document.querySelector('.top-line')).toBeNull();
});

test.each([
  ['fails', () => reply(500, {})],
  ['is refused', () => new Response(REFUSED_COCKPIT_TEXT, { status: 200 })],
])('App turns the top line grey when a later snapshot load %s', async (_, later) => {
  vi.useFakeTimers({ now: new Date('2026-12-21T18:45:00Z') });
  try {
    let loads = 0;
    const { fetchFn } = fakeFetch((call) => {
      if (call.url === FLAGS_PATH) return reply(200, FACTORY_ON);
      if (call.url !== COCKPIT_SNAPSHOT_PATH) return reply(200, TILES_ANSWER);
      loads += 1;
      return loads === 1 ? new Response(FACTORY_TEXT, { status: 200 }) : later();
    });
    vi.stubGlobal('fetch', fetchFn);
    vi.stubGlobal('EventSource', actedEventSource().EventSourceFn);
    render(<App />);
    await passTime(0);
    await passTime(0);
    expect(topStates().slice(0, 3)).toStrictEqual(['good', 'good', 'good']);
    await passTime(60_000);
    expect(topStates()).toStrictEqual(Array<string>(9).fill('grey'));
    expect(topReasons()).toStrictEqual(['the last load failed']);
  } finally {
    vi.useRealTimers();
  }
});

const FLAG_RETRY_EVERY_MS = 30_000;
const FLAGS_RETRY_FLAG = 'undercurrent.flags-retry';

test('App reads the flags once while the read succeeds, past 60 seconds with no focus change', async () => {
  vi.useFakeTimers();
  try {
    const { calls } = fakePlatform(() => reply(200, { [COCKPIT_SCREEN_FLAG]: true }));
    render(<App />);
    await passTime(0);
    await passTime(0);
    expect(asksFor(calls, FLAGS_PATH)).toBe(1);
    await passTime(60_000);
    expect(asksFor(calls, FLAGS_PATH)).toBe(1);
  } finally {
    vi.useRealTimers();
  }
});

test('App makes no retry after a failed flag read that follows a good read with the flags retry flag off, and keeps the parts', async () => {
  vi.useFakeTimers();
  try {
    let reads = 0;
    fakePlatform(() => {
      reads += 1;
      return reads === 1 ? reply(200, { [COCKPIT_SCREEN_FLAG]: true }) : reply(500, {});
    });
    render(<App />);
    await passTime(0);
    await passTime(0);
    const before = document.querySelector('section.cockpit')?.innerHTML;
    expect(document.querySelectorAll('article.cockpit-card')).toHaveLength(1);
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      await vi.advanceTimersByTimeAsync(0);
    });
    const readsAfterFailure = reads;
    expect(readsAfterFailure).toBeGreaterThan(1);
    await passTime(60_000);
    expect(reads).toBe(readsAfterFailure);
    expect(document.querySelector('section.cockpit')?.innerHTML).toBe(before);
    expect(document.querySelectorAll('article.cockpit-card')).toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
});

test('App retries after a failed flag read that follows a good read with the flags retry flag on, and keeps the parts', async () => {
  vi.useFakeTimers();
  try {
    let reads = 0;
    fakePlatform(() => {
      reads += 1;
      return reads === 1
        ? reply(200, { [COCKPIT_SCREEN_FLAG]: true, [FLAGS_RETRY_FLAG]: true })
        : reply(500, {});
    });
    render(<App />);
    await passTime(0);
    await passTime(0);
    const before = document.querySelector('section.cockpit')?.innerHTML;
    expect(document.querySelectorAll('article.cockpit-card')).toHaveLength(1);
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      await vi.advanceTimersByTimeAsync(0);
    });
    const readsAfterFailure = reads;
    expect(readsAfterFailure).toBeGreaterThan(1);
    await passTime(FLAG_RETRY_EVERY_MS);
    expect(reads).toBeGreaterThan(readsAfterFailure);
    expect(document.querySelector('section.cockpit')?.innerHTML).toBe(before);
    expect(document.querySelectorAll('article.cockpit-card')).toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
});
