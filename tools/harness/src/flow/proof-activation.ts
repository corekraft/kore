import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import type { Span } from "./intervals.js";

export interface ProofStart {
  idea: string;
  flag: string;
  environment: string;
  at: Date;
}

export interface EnvironmentProofWait {
  environment: string;
  resolved: Span[];
  open: Span[];
}

export interface ProofActivationWaits {
  environments: EnvironmentProofWait[];
}

interface Mark {
  at: number;
  starts: boolean;
}

const labelOf = (flag: string, environment: string): string =>
  `${flag}@${environment}`;

function clipped(window: Span, from: number, to: number): Span | undefined {
  const start = Math.max(from, window[0]);
  return to > start ? [start, to] : undefined;
}

function marksByLabel(
  proofs: ProofStart[],
  events: LedgerEvent[],
): Map<string, Mark[]> {
  const marks = new Map<string, Mark[]>();
  const add = (label: string, mark: Mark) => {
    const list = marks.get(label);
    if (list) {
      list.push(mark);
    } else {
      marks.set(label, [mark]);
    }
  };
  for (const proof of proofs) {
    add(labelOf(proof.flag, proof.environment), {
      at: proof.at.getTime(),
      starts: true,
    });
  }
  for (const event of events) {
    if (event.kind === "flag.activated" && event.label !== undefined) {
      add(event.label, { at: time(event), starts: false });
    }
  }
  return marks;
}

function spansOf(
  marks: Mark[],
  window: Span,
  clipEnd: number,
): { resolved: Span[]; open: Span[] } {
  const sorted = [...marks].sort(
    (a, b) => a.at - b.at || Number(b.starts) - Number(a.starts),
  );
  const resolved: Span[] = [];
  let since: number | undefined;
  for (const mark of sorted) {
    if (mark.at > clipEnd) {
      break;
    }
    if (mark.starts) {
      since ??= mark.at;
    } else if (since !== undefined) {
      const span = clipped(window, since, mark.at);
      if (span !== undefined) {
        resolved.push(span);
      }
      since = undefined;
    }
  }
  const open =
    since === undefined ? undefined : clipped(window, since, clipEnd);
  return { resolved, open: open === undefined ? [] : [open] };
}

function environmentWaits(
  environment: string,
  proofs: ProofStart[],
  marks: Map<string, Mark[]>,
  window: Span,
  clipEnd: number,
): EnvironmentProofWait {
  const labels = new Set(
    proofs
      .filter((proof) => proof.environment === environment)
      .map((proof) => labelOf(proof.flag, proof.environment)),
  );
  const resolved: Span[] = [];
  const open: Span[] = [];
  for (const label of labels) {
    const waits = spansOf(marks.get(label) ?? [], window, clipEnd);
    for (const span of waits.resolved) {
      resolved.push(span);
    }
    for (const span of waits.open) {
      open.push(span);
    }
  }
  const byStart = (a: Span, b: Span) => a[0] - b[0] || a[1] - b[1];
  return {
    environment,
    resolved: resolved.sort(byStart),
    open: open.sort(byStart),
  };
}

export function proofActivationWaits(
  proofs: ProofStart[],
  events: LedgerEvent[],
  window: Span,
  asOf: Date,
): ProofActivationWaits {
  const clipEnd = Math.min(window[1], asOf.getTime());
  const marks = marksByLabel(proofs, events);
  const environments = [
    ...new Set(proofs.map((proof) => proof.environment)),
  ].sort();
  return {
    environments: environments.map((environment) =>
      environmentWaits(environment, proofs, marks, window, clipEnd),
    ),
  };
}
