/**
 * The age at which a starting record with no terminal counts as stuck, so its name can free itself (#2848). It sits above
 * START_TIMEOUT_MS in spawn-hc-start.ts, so a start that timed out is never freed early. It lives in this leaf module,
 * not in spawn-hc-start.ts, because that module imports backend.ts; spawn-hc-start.ts re-exports it, and backend.ts
 * and session-closed.ts read it from here without an import cycle.
 */
export const STUCK_START_AGE_MS = 10 * 60_000;
