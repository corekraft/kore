import { useEffect, useState } from 'react';
import { msSinceSessionRequest, readSession, type FetchFn } from './api';

const TICK_MS = 30_000;
const IDLE_END_MS = 30 * 60_000;
const AFTER_IDLE_END_MS = IDLE_END_MS + 60_000;

export function useSessionEnded(enabled: boolean, screenKeepsSession: boolean, source: () => FetchFn): boolean {
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    if (!enabled || ended) return undefined;
    let left = false;
    let endsAt = Number.POSITIVE_INFINITY;
    async function check(): Promise<void> {
      const session = await readSession(source());
      if (left) return;
      if (session.kind === 'ended') setEnded(true);
      if (session.kind === 'open' && session.secondsLeft !== null) endsAt = Date.now() + session.secondsLeft * 1_000;
    }
    function tick(): void {
      if (screenKeepsSession || Date.now() >= endsAt || msSinceSessionRequest() >= AFTER_IDLE_END_MS) void check();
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
  }, [enabled, ended, screenKeepsSession, source]);
  return ended;
}
