import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export interface QualifierWarnings {
  warnings: number;
  filed: number;
  perFiled: number | null;
}

export function qualifierWarnings(
  events: LedgerEvent[],
  window: Span,
): QualifierWarnings {
  const inRange = events.filter((e) => inWindow(window, time(e)));
  const warnings = inRange.filter((e) => e.kind === "qualifier.warned").length;
  const filed = inRange.filter((e) => e.kind === "idea.filed").length;
  return {
    warnings,
    filed,
    perFiled:
      filed === 0 ? null : Math.round((warnings / filed) * 10_000) / 10_000,
  };
}
