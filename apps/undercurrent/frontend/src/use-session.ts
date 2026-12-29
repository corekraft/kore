import { useCallback, useEffect, useState } from 'react';
import { msSinceSessionRequest, postSignOut, readSession, type FetchFn } from './api';

const TICK_MS = 30_000;
const IDLE_END_MS = 30 * 60_000;
const AFTER_IDLE_END_MS = IDLE_END_MS + 60_000;
const ENDED = 'Your session ended. This screen shows nothing until you sign in again.';
const SIGNED_OUT = 'You signed out. This screen shows nothing until you sign in again.';

export interface Session {
  over: string | null;
  signedIn: boolean;
  signOutFailed: boolean;
  signOut: () => void;
}

export function useSession(enabled: boolean, screenKeepsSession: boolean, source: () => FetchFn): Session {
  const [over, setOver] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  useEffect(() => {
    if (!enabled || over !== null) return undefined;
    let left = false;
    let endsAt = Number.POSITIVE_INFINITY;
    async function check(): Promise<void> {
      const session = await readSession(source());
      if (left) return;
      if (session.kind === 'ended') setOver(ENDED);
      if (session.kind === 'open') {
        setSignedIn(session.csrf !== null);
        if (session.secondsLeft !== null) endsAt = Date.now() + session.secondsLeft * 1_000;
      }
    }
    function tick(): void {
      const readsGoOn = screenKeepsSession && document.visibilityState === 'visible';
      if (readsGoOn || Date.now() >= endsAt || msSinceSessionRequest() >= AFTER_IDLE_END_MS) void check();
    }
    function follow(): void {
      if (document.visibilityState === 'visible') void check();
    }
    void check();
    const timer = setInterval(tick, TICK_MS);
    document.addEventListener('visibilitychange', follow);
    return () => {
      left = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', follow);
    };
  }, [enabled, over, screenKeepsSession, source]);

  const signOut = useCallback(() => {
    async function leave(): Promise<void> {
      setSignOutFailed(false);
      const session = await readSession(source());
      if (session.kind === 'ended') {
        setOver(ENDED);
        return;
      }
      const answer = session.kind === 'open' && session.csrf !== null ? await postSignOut(source(), session.csrf) : null;
      if (answer?.kind === 'signed-out') setOver(SIGNED_OUT);
      else if (answer?.kind === 'not-confirmed') setOver(answer.message);
      else setSignOutFailed(true);
    }
    void leave();
  }, [source]);

  return { over, signedIn: enabled && signedIn, signOutFailed, signOut };
}
