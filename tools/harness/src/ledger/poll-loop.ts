import type { Clock } from "../runtime/index.js";

export type PollStep =
  { ok: true; summary: string } | { ok: false; message: string };

export interface PollLoop {
  everyMs: number;
  clock: Clock;
  poll(): Promise<PollStep>;
  log(line: string): void;
  stopped?(): boolean;
}

const describeThrown = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

async function pollOnce(loop: PollLoop): Promise<void> {
  let step: PollStep;
  try {
    step = await loop.poll();
  } catch (error) {
    step = { ok: false, message: describeThrown(error) };
  }
  loop.log(step.ok ? step.summary : `poll failed: ${step.message}`);
}

export async function pollEvery(loop: PollLoop): Promise<void> {
  while (loop.stopped?.() !== true) {
    const started = loop.clock.now().getTime();
    await pollOnce(loop);
    const elapsed = loop.clock.now().getTime() - started;
    await loop.clock.sleep(Math.max(0, loop.everyMs - elapsed));
  }
}
