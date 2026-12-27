import {
  ACTIVATION_RECORDS,
  assertMayTurnOn,
  outcomeEnvironments,
  pickActivationProof,
  type ActivationProof,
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

export type OverlayName = Pick<Overlay, "environment" | "kubeContext">;

export interface ActivationInput {
  files: readonly ChangedFile[];
  body: string;
  overlays: readonly OverlayPair[];
  environments(): Promise<readonly OverlayName[]>;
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

function unreadableRunGate(flip: Flip, error: string): string {
  return `${flip.flag} in ${flip.environment}: the run gate cannot be read: ${error.replace(/\.$/, "")}. Fix the source that the error names, then rerun`;
}

async function runAuditOf(
  input: ActivationInput,
  flip: Flip,
): Promise<string | undefined> {
  const audit = await attempt(() =>
    proofRunAudit(input.outcomes, targetOf(input, flip)),
  );
  return audit.ok ? audit.value : unreadableRunGate(flip, audit.error);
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

function unreadableEntry(flip: Flip, idea: string, error: string): string {
  return `${flip.flag} in ${flip.environment} is a production overlay with no entry in ${ACTIVATION_RECORDS}, and its run gate cannot be read: ${error.replace(/\.$/, "")}. The entry would name ${idea}. Fix the source that the error names, then rerun. The check reports this and does not refuse it`;
}

function noCountingProof(flip: Flip, pickRefusals: readonly string[]): string {
  const reasons =
    pickRefusals.length > 0 ? ` Refused: ${pickRefusals.join("; ")}.` : "";
  return `${flip.flag} in ${flip.environment} is a production overlay, and no proof counts on the head, so ${ACTIVATION_RECORDS} cannot name one yet.${reasons} Record a proof that counts before adding the entry: run ${flip.flag} live in ${flip.environment} under a run name that no refuted or inconclusive outcome names, then record it on an idea that has no outcome yet with \`harness outcome record --idea <idea> --kind verification --source live-run --result confirmed --flag ${flip.flag} --environment ${flip.environment} --run <run name> --evidence <run> --summary <text>\` (add \`--path <flagged path>\` while the local overlay turns proof-provenance on). Commit the record on this branch, then add the entry with that idea as its proof. The check reports this and does not refuse it`;
}

function sharedPickOf(
  input: ActivationInput,
  flip: Flip,
  named: Try<readonly OverlayName[]>,
): Promise<Try<ActivationProof>> {
  if (!named.ok) {
    return Promise.resolve({ ok: false, error: named.error });
  }
  const names = named.value;
  return attempt(() =>
    pickActivationProof(
      input.outcomes,
      flip.flag,
      outcomeNamesOf(names, flip),
      flip.environment,
      {
        release: undefined,
        production: flip.production,
        nonprodAccepted: input.nonprodAccepted,
        clearance: () => input.clearance(),
      },
    ),
  );
}

function outcomeNamesOf(named: readonly OverlayName[], flip: Flip): string[] {
  const own = named.find((o) => o.environment === flip.environment);
  return outcomeEnvironments(own ?? { environment: flip.environment }, named);
}

function entryRefusals(
  flip: Flip,
  entry: ActivationEntry,
  shared: ActivationProof,
): string[] {
  if (shared.proof === undefined) {
    const why =
      shared.refused.length > 0 ? `: ${shared.refused.join("; ")}` : "";
    return [
      `The ${ACTIVATION_RECORDS} entry for ${flip.flag} in ${flip.environment} names proof ${entry.proof}, but no proof counts on the head${why}. Remove the entry or record a proof that counts, then rerun`,
    ];
  }
  const idea = shared.proof.idea;
  return entry.proof === idea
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
  named: Try<readonly OverlayName[]>,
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
  const shared = await sharedPickOf(input, flip, named);
  if (entry !== undefined) {
    if (!shared.ok) {
      return { refusals: [unreadableRunGate(flip, shared.error)] };
    }
    return { refusals: entryRefusals(flip, entry, shared.value) };
  }
  if (!flip.production) {
    return { refusals: [] };
  }
  if (!shared.ok) {
    return {
      refusals: [],
      entryAudit: unreadableEntry(flip, proven.idea, shared.error),
    };
  }
  if (shared.value.proof === undefined) {
    const entryAudit = noCountingProof(flip, shared.value.refused);
    return { refusals: [], entryAudit };
  }
  return {
    refusals: [],
    entryAudit: missingEntry(flip, shared.value.proof.idea),
  };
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
  const names: Try<readonly OverlayName[]> =
    rule.flips.length === 0
      ? { ok: true, value: [] }
      : await attempt(() => input.environments());
  const refusals = await decisionRefusals(input, rule.flips);
  const runAudits: string[] = [];
  const entryAudits: string[] = [];
  for (const flip of rule.flips) {
    const read = await flipRefusals(input, flip, rule.entries ?? [], names);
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
