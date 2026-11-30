// judge-evidence's measured figures (#2406, ADR 0195): false refusals, the primary metric, are the
// would-refuse events the advisor judged false; the would-pass-missing count is the guard metric.
import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export interface EvidenceAudit {
  /** evidence.would-refuse events in the window. */
  wouldRefuse: number;
  /** Of them, those the advisor judged false: the primary metric. */
  falseRefusals: number;
  /** Of them, those the advisor judged real. */
  realRefusals: number;
  /** Of them, those with no verdict yet; never counted as false. */
  unjudged: number;
  /** evidence.would-pass-missing events in the window: the guard metric. */
  wouldPassMissing: number;
}

/** The verdict's head names the would-refuse's when either is an abbreviation of the other. */
const sameHead = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);

/**
 * The verdict on one would-refuse: the latest evidence.verdict on the same pull request and head,
 * at any time, since the advisor judges after the event. Undefined when none was recorded.
 */
function verdictOn(
  refusal: LedgerEvent,
  verdicts: LedgerEvent[],
): string | undefined {
  const head = refusal.head ?? "";
  const matching = verdicts.filter(
    (v) =>
      v.number === refusal.number &&
      head !== "" &&
      sameHead(v.head ?? "", head),
  );
  return matching.sort((a, b) => time(b) - time(a))[0]?.label;
}

/** The would-refuse events in the window by the advisor's verdict, and the would-pass-missing count. */
export function evidenceAudit(
  events: LedgerEvent[],
  window: Span,
): EvidenceAudit {
  const verdicts = events.filter((e) => e.kind === "evidence.verdict");
  const inSpan = (kind: LedgerEvent["kind"]) =>
    events.filter((e) => e.kind === kind && inWindow(window, time(e)));
  const refusals = inSpan("evidence.would-refuse");
  const judged = refusals.map((r) => verdictOn(r, verdicts));
  return {
    wouldRefuse: refusals.length,
    falseRefusals: judged.filter((v) => v === "false").length,
    realRefusals: judged.filter((v) => v === "real").length,
    unjudged: judged.filter((v) => v === undefined).length,
    wouldPassMissing: inSpan("evidence.would-pass-missing").length,
  };
}
