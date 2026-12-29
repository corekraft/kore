import { act, fireEvent, render } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { App } from './App';
import { actedEventSource, reply, settle } from './board-test-support';
import { FLAGS_PATH, SIGN_IN_ADDRESS, SIGN_OUT_PATH, TILES_PATH, WHOAMI_PATH } from './api';
import { SESSION_END_FLAG } from './flags';

const CSRF = { header: 'X-CSRF-TOKEN', token: crypto.randomUUID() };
const OPEN = { signedIn: true, secondsLeft: 8 * 60 * 60, csrf: CSRF };
const NOT_CONFIRMED = 'This app signed you out, but the sign-in service did not confirm the end of your sign-in. Your sign-in can still be there. It ends by itself within 10 hours. To try again, select Sign in again, then Sign out.';

interface Post {
  method: string | undefined;
  headers: Record<string, string>;
}

async function openBoard({
  flags = { [SESSION_END_FLAG]: true },
  whoami = () => reply(200, OPEN),
  signOut = () => new Response(null, { status: 204 }),
}: { flags?: Record<string, boolean>; whoami?: () => Response; signOut?: () => Response } = {}) {
  let session = whoami;
  const posts: Post[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url === FLAGS_PATH) return Promise.resolve(reply(200, flags));
    if (url === WHOAMI_PATH) return Promise.resolve(session());
    if (url === SIGN_OUT_PATH) {
      posts.push({ method: init?.method, headers: init?.headers as Record<string, string> });
      return Promise.resolve(signOut());
    }
    if (url === TILES_PATH) return Promise.resolve(reply(200, { seq: 1, tiles: [] }));
    return Promise.resolve(reply(404, {}));
  });
  vi.stubGlobal('EventSource', actedEventSource().EventSourceFn);
  render(<App />);
  await settle();
  await settle();
  return {
    posts,
    whoamiAnswers(next: () => Response): void {
      session = next;
    },
  };
}

const button = (): HTMLButtonElement | null => document.querySelector<HTMLButtonElement>('.sign-out button');
const notice = (): string | null | undefined => document.querySelector('.session-ended p')?.textContent;
const board = (): Element | null => document.getElementById('board');

async function clickSignOut(): Promise<void> {
  const found = button();
  if (found === null) throw new Error('the page has no sign-out button');
  act(() => {
    fireEvent.click(found);
  });
  await settle();
  await settle();
}

test('a signed-in screen offers sign-out and says that it also ends the sign-in for the other apps', async () => {
  await openBoard();

  expect(button()?.textContent).toBe('Sign out');
  expect(document.querySelector('.sign-out p')?.textContent).toBe('Signing out also ends your sign-in for the other platform apps.');
});

test('sign-out posts with the CSRF token, then shows no data and offers sign-in', async () => {
  const screen = await openBoard();

  await clickSignOut();

  expect(screen.posts).toStrictEqual([{ method: 'POST', headers: { [CSRF.header]: CSRF.token } }]);
  expect(notice()).toBe('You signed out. This screen shows nothing until you sign in again.');
  expect(document.querySelector('.session-ended a')?.getAttribute('href')).toBe(SIGN_IN_ADDRESS);
  expect(board()).toBeNull();
  expect(button()).toBeNull();
});

test('sign-out that the sign-in service did not confirm says so and shows no data', async () => {
  await openBoard({ signOut: () => reply(502, { message: NOT_CONFIRMED }) });

  await clickSignOut();

  expect(notice()).toBe(NOT_CONFIRMED);
  expect(board()).toBeNull();
});

test('a refused sign-out keeps the screen and says that sign-out did not happen', async () => {
  await openBoard({ signOut: () => reply(403, {}) });

  await clickSignOut();

  expect(document.querySelector('.sign-out [role="alert"]')?.textContent).toBe('Sign-out did not happen. Reload the page and try again.');
  expect(board()).not.toBeNull();
  expect(button()).not.toBeNull();
});

test('sign-out on a session that already ended says that it ended and posts nothing', async () => {
  const screen = await openBoard();
  screen.whoamiAnswers(() => ({ type: 'opaqueredirect', status: 0, ok: false }) as Response);

  await clickSignOut();

  expect(screen.posts).toStrictEqual([]);
  expect(notice()).toBe('Your session ended. This screen shows nothing until you sign in again.');
});

test('a screen offers no sign-out while the session end flag is off', async () => {
  await openBoard({ flags: {} });

  expect(button()).toBeNull();
});

test('a screen offers no sign-out where the app has no sign-in', async () => {
  await openBoard({ whoami: () => reply(404, {}) });

  expect(button()).toBeNull();
});
