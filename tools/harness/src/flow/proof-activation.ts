// The proof-to-activation wait (plan 18, step 1): the spans from a recorded live outcome or a clearance for an environment to flag.activated for that flag there. Local and kore-vps are reported apart. Pure: the proofs, the events, the window and the as-of time come in; nothing is read from the ledger, the idea records or the clock. An activation is read by its label `<flag>@<environment>`, since flag.activated carries no environment field (the ruling on #2164).
import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import type { Span } from "./intervals.js";

/**
 * A proof a flag can be activated on: a recorded live outcome, or a clearance that `flag activate` accepts (ADR 0188). The caller reads these from the idea records; `at` is when the outcome or clearance was recorded.
 */
export interface ProofStart {
  idea: string;
  flag: string;
  environment: string;
  at: Date;
}

/** The spans one environment's proofs wait on activation there. */
export interface EnvironmentProofWait {
  environment: string;
  /** Spans that ended before the as-of time: the flag was activated in the environment. */
  resolved: Span[];
  /** Spans still open at the as-of time; each runs to it. */
  open: Span[];
}

export interface ProofActivationWaits {
  /** One group per environment that has a proof, sorted by environment name. */
  environments: EnvironmentProofWait[];
}

/** A point on one flag's timeline: a proof starts a span, an activation ends one. */
interface Mark {
  at: number;
  starts: boolean;
}

/** The label that names a flag in an environment, as flag activate writes it on flag.activated. */
const labelOf = (flag: string, environment: string): string =>
  `${flag}@${environment}`;

/** Clips a span to start no earlier than the window; undefined when nothing of it is left. */
function clipped(window: Span, from: number, to: number): Span | undefined {
  const start = Math.max(from, window[0]);
  return to > start ? [start, to] : undefined;
}

/** The marks of each label: its proofs, then its activations read from the events. */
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

/**
 * The spans one label's marks make, read up to clipEnd. A span starts at a proof and ends at the first activation after it; a proof given while a span is open does not start another. An activation with no open span does nothing.
 */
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

/** One environment's group: the spans of each flag with a proof there, sorted by start. */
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

/** The proof-to-activation spans per environment, each clipped to the window; the open ones run to `asOf` or the window's end. */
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
