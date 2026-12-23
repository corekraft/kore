import { act, fireEvent, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { App } from './App';
import { actedEventSource, fakeFetch, reply } from './board-test-support';
import { COCKPIT_FILE_PATH, COCKPIT_SNAPSHOT_PATH, FLAGS_PATH, SIGN_IN_ADDRESS, TILES_PATH, WHOAMI_PATH } from './api';
import { COCKPIT_SCREEN_FLAG, SESSION_END_FLAG } from './flags';

const COCKPIT_FILE_TEXT = readFileSync(
  join(import.meta.dirname, '..', '..', 'schema', 'fixtures', 'plan-undercurrent.json'),
  'utf8',
);
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOURS_LEFT = 8 * 60 * 60;

const open = (secondsLeft = HOURS_LEFT): Response => reply(200, { signedIn: true, secondsLeft });
const sentToSignIn = (): Response => ({ type: 'opaqueredirect', status: 0, ok: false }) as Response;

async function passTime(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

async function openScreen(flags: Record<string, boolean>) {
  let whoami: () => Response = () => open();
  const { fetchFn, calls } = fakeFetch((call) => {
    if (call.url === FLAGS_PATH) return reply(200, flags);
    if (call.url === WHOAMI_PATH) return whoami();
    if (call.url === COCKPIT_SNAPSHOT_PATH) return reply(404, {});
    if (call.url === COCKPIT_FILE_PATH) return new Response(COCKPIT_FILE_TEXT, { status: 200 });
    return reply(200, call.method === 'POST' ? { seq: 2 } : { seq: 1, tiles: [] });
  });
  vi.stubGlobal('fetch', fetchFn);
  vi.stubGlobal('EventSource', actedEventSource().EventSourceFn);
  vi.useFakeTimers();
  render(<App />);
  await passTime(0);
  await passTime(0);
  return {
    asked: (): number => calls.filter((call) => call.url === WHOAMI_PATH).length,
    sent: (): number => calls.length,
    tilesRead: (): number => calls.filter((call) => call.url === TILES_PATH).length,
    whoamiAnswers(next: () => Response): void {
      whoami = next;
    },
  };
}

const PLAIN_BOARD = { [SESSION_END_FLAG]: true };
const COCKPIT = { [SESSION_END_FLAG]: true, [COCKPIT_SCREEN_FLAG]: true };
const EVERY_COCKPIT_READ = {
  ...COCKPIT,
  'undercurrent.cockpit-availability': true,
  'undercurrent.cockpit-heartbeat': true,
  'undercurrent.cockpit-activation-source': true,
  'undercurrent.cockpit-lanes': true,
  'undercurrent.cockpit-factory': true,
};

const notice = (): string | null | undefined => document.querySelector('.session-ended p')?.textContent;
const signInLink = (): string | null | undefined => document.querySelector('.session-ended a')?.getAttribute('href');
const cards = (): number => document.querySelectorAll('article.cockpit-card').length;
const board = (): Element | null => document.getElementById('board');

function showTab(): void {
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

afterEach(() => {
  vi.useRealTimers();
});

test('an open cockpit says that the session ended, offers sign-in and drops its cards', async () => {
  const screen = await openScreen(COCKPIT);
  expect(cards()).toBe(1);
  screen.whoamiAnswers(sentToSignIn);

  await passTime(30 * SECOND);

  expect(notice()).toBe('Your session ended. This screen shows nothing until you sign in again.');
  expect(signInLink()).toBe(SIGN_IN_ADDRESS);
  expect(cards()).toBe(0);
  expect(board()).toBeNull();
});

test('a screen that said the session ended stays so, and asks nothing more', async () => {
  const screen = await openScreen(COCKPIT);
  screen.whoamiAnswers(sentToSignIn);
  await passTime(30 * SECOND);
  const asked = screen.asked();
  screen.whoamiAnswers(() => open());

  showTab();
  await passTime(60 * MINUTE);

  expect(screen.asked()).toBe(asked);
  expect(cards()).toBe(0);
});

test('an idle plain board sends nothing that could keep its session alive for 30 minutes', async () => {
  const screen = await openScreen(PLAIN_BOARD);
  const asked = screen.asked();
  screen.whoamiAnswers(sentToSignIn);

  await passTime(30 * MINUTE);

  expect(screen.asked()).toBe(asked);
  expect(board()).not.toBeNull();
});

test('an idle plain board asks after its session had time to end, and says that it ended', async () => {
  const screen = await openScreen(PLAIN_BOARD);
  screen.whoamiAnswers(sentToSignIn);

  await passTime(31 * MINUTE + 30 * SECOND);

  expect(notice()).toBe('Your session ended. This screen shows nothing until you sign in again.');
  expect(board()).toBeNull();
});

test('a plain board counts the idle time from the last tile that was written', async () => {
  const screen = await openScreen(PLAIN_BOARD);
  const asked = screen.asked();
  await passTime(20 * MINUTE);
  fireEvent.click(document.querySelector('.cell') as Element);
  await passTime(0);

  await passTime(30 * MINUTE);

  expect(screen.asked()).toBe(asked);
});

test('a plain board asks when the eight hours are over, however recently it wrote', async () => {
  const screen = await openScreen(PLAIN_BOARD);
  screen.whoamiAnswers(() => open(10 * 60));
  showTab();
  await passTime(0);
  screen.whoamiAnswers(sentToSignIn);

  await passTime(10 * MINUTE + 30 * SECOND);

  expect(board()).toBeNull();
});

test('a screen asks at once when its tab is shown again', async () => {
  const screen = await openScreen(PLAIN_BOARD);
  screen.whoamiAnswers(sentToSignIn);

  showTab();
  await passTime(0);

  expect(board()).toBeNull();
});

test('a screen keeps its board when the check gets no answer', async () => {
  const screen = await openScreen(PLAIN_BOARD);
  screen.whoamiAnswers(() => {
    throw new TypeError('network down');
  });

  showTab();
  await passTime(0);

  expect(board()).not.toBeNull();
  expect(notice()).toBeUndefined();
});

test('a screen asks nothing about the session while the session end flag is off', async () => {
  const screen = await openScreen({ [COCKPIT_SCREEN_FLAG]: true });
  screen.whoamiAnswers(sentToSignIn);

  showTab();
  await passTime(9 * 60 * MINUTE);

  expect(screen.asked()).toBe(0);
  expect(cards()).toBe(1);
});

const hideTab = () => vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

test('a hidden cockpit sends nothing that could keep its session alive for 30 minutes', async () => {
  const screen = await openScreen(EVERY_COCKPIT_READ);
  const visibility = hideTab();
  showTab();
  await passTime(0);
  const sent = screen.sent();

  await passTime(30 * MINUTE);

  expect(screen.sent()).toBe(sent);
  visibility.mockRestore();
});

test('a cockpit checks the application again as soon as its tab is shown', async () => {
  const screen = await openScreen(EVERY_COCKPIT_READ);
  const visibility = hideTab();
  showTab();
  await passTime(10 * MINUTE);
  const read = screen.tilesRead();
  visibility.mockRestore();

  showTab();
  await passTime(0);

  expect(screen.tilesRead()).toBe(read + 1);
});

test('a hidden cockpit goes on checking the application while the session end flag is off', async () => {
  const screen = await openScreen({ ...EVERY_COCKPIT_READ, [SESSION_END_FLAG]: false });
  const visibility = hideTab();
  showTab();
  const read = screen.tilesRead();

  await passTime(MINUTE);

  expect(screen.tilesRead()).toBe(read + 2);
  visibility.mockRestore();
});
