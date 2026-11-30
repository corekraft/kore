import type { Clock } from "../runtime/index.js";

/** What one scheduled poll reports: its summary when it recorded, or why it failed. */
export type PollStep =
  { ok: true; summary: string } | { ok: false; message: string };

export interface PollLoop {
  /** The period between the starts of two polls, in milliseconds. */
  everyMs: number;
  clock: Clock;
  /** One poll. A poll that throws is logged like a failed one. */
  poll(): Promise<PollStep>;
  /** Each poll's line: its summary, or `poll failed:` and the reason. */
  log(line: string): void;
  /** Checked before each poll; the loop ends once it is true. Absent: the loop runs until its process is stopped. */
  stopped?(): boolean;
}

const describeThrown = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** One poll, reported as one line; a poll that throws is reported too, so the loop goes on. */
async function pollOnce(loop: PollLoop): Promise<void> {
  let step: PollStep;
  try {
    step = await loop.poll();
  } catch (error) {
    step = { ok: false, message: describeThrown(error) };
  }
  loop.log(step.ok ? step.summary : `poll failed: ${step.message}`);
}

/**
 * Polls once each period until `stopped` says so. The time a poll takes counts
 * against its period, so polls keep their rhythm; a poll that outlasts the
 * period starts the next one at once. A failed poll is logged and never stops
 * the loop: the next one runs in its period.
 */
export async function pollEvery(loop: PollLoop): Promise<void> {
  while (loop.stopped?.() !== true) {
    const started = loop.clock.now().getTime();
    await pollOnce(loop);
    const elapsed = loop.clock.now().getTime() - started;
    await loop.clock.sleep(Math.max(0, loop.everyMs - elapsed));
  }
}
