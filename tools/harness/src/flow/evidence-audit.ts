import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export interface EvidenceAudit {
  wouldRefuse: number;
  falseRefusals: number;
  realRefusals: number;
  unjudged: number;
  wouldPassMissing: number;
}

const sameHead = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);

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
