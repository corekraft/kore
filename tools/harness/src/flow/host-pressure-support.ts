import { vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { hostPressure } from "./host-pressure.js";
import { median } from "./wip.js";

export const DAY = 86_400_000;
export const GIB = 1024 ** 3;
export const ASOF = new Date(10 * DAY);
export const WINDOW: [number, number] = [5 * DAY, 10 * DAY];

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
