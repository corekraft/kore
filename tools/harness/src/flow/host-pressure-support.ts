// Fixtures and the arrangement the specs of hostPressure start from (#2232): the clock, the report window, the host
// samples, the runner for hostPressure, and the median every figure takes. Test support only: each spec mocks the
// modules hostPressure imports, since vi.mock applies to the file that calls it.
import { vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { hostPressure } from "./host-pressure.js";
import { median } from "./wip.js";

export const DAY = 86_400_000;
export const GIB = 1024 ** 3;
export const ASOF = new Date(10 * DAY);
export const WINDOW: [number, number] = [5 * DAY, 10 * DAY];

/** A host sample whose id is its time in milliseconds, so the mocked clock reads it back. */
export function sample(
  ms: number,
  fields: Partial<LedgerEvent> = {},
): LedgerEvent {
  return {
    schema: 1,
    id: String(ms),
    source: "terminal",
    kind: "host-sample",
    occurredAt: new Date(ms).toISOString(),
    recordedAt: new Date(ms).toISOString(),
    sessions: 1,
    platform: false,
    ...fields,
  };
}

export const run = (events: LedgerEvent[], window = WINDOW, days = 5) =>
  hostPressure(events, window, { trailingDays: days, asOf: ASOF });

/** The arrangement every spec starts from: the mocked median is the real median over its input. */
export function arrangeMedian(): void {
  vi.mocked(median).mockImplementation((values) => {
    const s = [...values].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    if (s.length === 0) {
      return null;
    }
    return s.length % 2 === 1
      ? (s[mid] as number)
      : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
  });
}
