import {
  ACTIVATION_RECORDS,
  assertMayTurnOn,
  type Overlay,
  type OutcomeRecords,
} from "../flag/index.js";
import type { ActivationEntry, EntryPair } from "./activation-entry.js";
import { activationGate, type ProofTarget } from "./activation-gate.js";
import {
  activationRule,
  type Flip,
  type OverlayPair,
} from "./activation-rule.js";
import type { ChangedFile } from "./diff.js";
import { proofRunAudit } from "./proof-run-audit.js";

export interface ActivationInput {
  files: readonly ChangedFile[];
  body: string;
  overlays: readonly OverlayPair[];
  records?: EntryPair | undefined;
  requires(flag: string): Promise<string[]>;
  outcomes: OutcomeRecords;
  clearance(): Promise<boolean>;
  nonprodAccepted?: (() => Promise<boolean>) | undefined;
  stop(): Promise<string | undefined>;
  comment(id: string): Promise<string | undefined>;
}

export interface ActivationResult {
  flips: Flip[];
  refusals: string[];
  runAudits?: string[];
  entryAudits?: string[];
}

type Try<T> = { ok: true; value: T } | { ok: false; error: string };

async function attempt<T>(run: () => Promise<T>): Promise<Try<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (cause) {
    return {
      ok: false,
      error: cause instanceof Error ? cause.message : String(cause),
    };
  }
}

const COMMENT_LINK =
  /^https:\/\/github\.com\/corekraft\/kore\/issues\/\d+#issuecomment-(\d+)$/;

export function decisionLinesOf(body: string): string[] {
  const visible = body.replace(/<!--[\s\S]*?-->/g, "");
  return visible.split("\n").flatMap((line) => {
    const named = /^\s*Decision:\s*(.*?)\s*$/i.exec(line)?.[1];
    return named === undefined ? [] : [named.replace(/^`|`$/g, "").trim()];
  });
}

async function decisionRefusals(
  input: ActivationInput,
  flips: readonly Flip[],
): Promise<string[]> {
  const lines = decisionLinesOf(input.body);
  const production = flips
    .filter((f) => f.production)
    .map((f) => f.environment);
  const refusals: string[] = [];
  if (production.length > 0 && lines.length !== 1) {
    refusals.push(
      `${production.join(", ")} ${production.length === 1 ? "is a production overlay" : "are production overlays"}, so the body needs exactly one Decision: line linking the advisor decision or challenged brief that covers the flag; it has ${lines.length}`,
    );
  }
  for (const line of lines) {
    const id = COMMENT_LINK.exec(line)?.[1];
    if (id === undefined) {
      refusals.push(
        `The Decision: line ${line === "" ? "is blank" : `names ${line}, which is not a comment link in corekraft/kore`}`,
      );
      continue;
    }
    const read = await attempt(() => input.comment(id));
    if (!read.ok || read.value === undefined) {
      refusals.push(
        `The Decision: comment ${line} cannot be read, so the decision that covers the flip is unknown`,
      );
    }
  }
  return refusals;
}

function headOverlay(pair: OverlayPair | undefined, flip: Flip): Overlay {
  const features = pair?.after?.["features"] as
    Record<string, boolean> | undefined;
  return {
    environment: flip.environment,
    path: pair?.path ?? "",
    text: "",
    features: features ?? {},
    production: flip.production,
  };
}

function targetOf(input: ActivationInput, flip: Flip): ProofTarget {
  return {
    flag: flip.flag,
    environment: flip.environment,
    release: undefined,
    production: flip.production,
    accepted: () => input.clearance(),
    nonprodAccepted: input.nonprodAccepted,
  };
}

async function runAuditOf(
  input: ActivationInput,
  flip: Flip,
): Promise<string | undefined> {
  const audit = await attempt(() =>
    proofRunAudit(input.outcomes, targetOf(input, flip)),
  );
  return audit.ok
    ? audit.value
    : `${flip.flag} in ${flip.environment}: the run gate cannot be read: ${audit.error}`;
}

type Proven = { ok: true; idea: string } | { ok: false; refusal: string };

async function provenOf(input: ActivationInput, flip: Flip): Promise<Proven> {
  const found = await attempt(() =>
    activationGate(input.outcomes, targetOf(input, flip)),
  );
  if (!found.ok) {
    return {
      ok: false,
      refusal: `${flip.flag} in ${flip.environment}: the outcome records cannot be read: ${found.error}`,
    };
  }
  if (found.value.proof === undefined) {
    const why =
      found.value.refused.length > 0
        ? `: ${found.value.refused.join("; ")}`
        : "";
    return {
      ok: false,
      refusal: `No confirmed verification outcome of ${flip.flag} in ${flip.environment} is recorded on the head${why}`,
    };
  }
  return { ok: true, idea: found.value.proof.idea };
}

function missingEntry(flip: Flip, idea: string): string {
  return `${flip.flag} in ${flip.environment} is a production overlay, so its activation needs an entry in ${ACTIVATION_RECORDS} whose proof is ${idea}, the confirmed outcome on the head. The check reports this and does not refuse it; add that entry before the turn-on`;
}

function entryRefusals(
  flip: Flip,
  entry: ActivationEntry | undefined,
  idea: string,
): string[] {
  return entry === undefined || entry.proof === idea
    ? []
    : [
        `The ${ACTIVATION_RECORDS} entry for ${flip.flag} in ${flip.environment} names proof ${entry.proof}, but the confirmed outcome on the head is ${idea}. Set its proof to ${idea}, then rerun`,
      ];
}

interface FlipRead {
  refusals: string[];
  entryAudit?: string;
}

async function flipRefusals(
  input: ActivationInput,
  flip: Flip,
  entries: readonly ActivationEntry[],
): Promise<FlipRead> {
  const pair = input.overlays.find((o) => o.environment === flip.environment);
  const requires = await attempt(() => input.requires(flip.flag));
  if (!requires.ok) {
    return { refusals: [requires.error] };
  }
  try {
    assertMayTurnOn(headOverlay(pair, flip), flip.flag, requires.value);
  } catch (cause) {
    return {
      refusals: [cause instanceof Error ? cause.message : String(cause)],
    };
  }
  const proven = await provenOf(input, flip);
  if (!proven.ok) {
    return { refusals: [proven.refusal] };
  }
  const entry = entries.find(
    (e) => e.flag === flip.flag && e.environment === flip.environment,
  );
  return entry === undefined && flip.production
    ? { refusals: [], entryAudit: missingEntry(flip, proven.idea) }
    : { refusals: entryRefusals(flip, entry, proven.idea) };
}

export async function activationCheck(
  input: ActivationInput,
): Promise<ActivationResult> {
  const rule = activationRule(input.files, input.overlays, input.records);
  if (rule.refusals.length > 0) {
    return { flips: [], refusals: rule.refusals };
  }
  const stop = await attempt(() => input.stop());
  if (!stop.ok) {
    return refused([`the owner's stop cannot be read: ${stop.error}`]);
  }
  if (stop.value !== undefined) {
    return refused([stop.value]);
  }
  const refusals = await decisionRefusals(input, rule.flips);
  const runAudits: string[] = [];
  const entryAudits: string[] = [];
  for (const flip of rule.flips) {
    const read = await flipRefusals(input, flip, rule.entries ?? []);
    refusals.push(...read.refusals);
    if (read.entryAudit !== undefined) {
      entryAudits.push(read.entryAudit);
    }
    const audit = await runAuditOf(input, flip);
    if (audit !== undefined) {
      runAudits.push(audit);
    }
  }
  const result: ActivationResult =
    refusals.length === 0 ? { flips: rule.flips, refusals } : refused(refusals);
  return {
    ...result,
    ...(runAudits.length === 0 ? {} : { runAudits }),
    ...(entryAudits.length === 0 ? {} : { entryAudits }),
  };
}

function refused(refusals: string[]): ActivationResult {
  return { flips: [], refusals };
}
