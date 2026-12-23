import { useEffect, useState } from 'react';
import { msSinceSessionRequest, readSession, type FetchFn } from './api';

const TICK_MS = 30_000;
const IDLE_END_MS = 30 * 60_000;
const AFTER_IDLE_END_MS = IDLE_END_MS + 60_000;
const ENDED = 'Your session ended. This screen shows nothing until you sign in again.';

export interface Session {
  over: string | null;
}

export function useSession(enabled: boolean, screenKeepsSession: boolean, source: () => FetchFn): Session {
  const [over, setOver] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled || over !== null) return undefined;
    let left = false;
    let endsAt = Number.POSITIVE_INFINITY;
    async function check(): Promise<void> {
      const session = await readSession(source());
      if (left) return;
      if (session.kind === 'ended') setOver(ENDED);
      if (session.kind === 'open' && session.secondsLeft !== null) {
        endsAt = Date.now() + session.secondsLeft * 1_000;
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

  return { over };
}
