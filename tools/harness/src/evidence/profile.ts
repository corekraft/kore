import { JudgeError, parseDeclaration } from "../judge/index.js";
import type { RecordedOutcome } from "../outcome/index.js";
import type { Runner } from "../runtime/index.js";
import { isDocPath, structuralIn } from "./doc-change.js";
import { EvidenceReadError } from "./read-error.js";

export type ProfileName =
  "code" | "contract" | "decision" | "live-proof" | "activation" | "docs";

export type ProofKind = "tests" | "brief" | "outcome" | "live-outcome" | "none";

export interface Profile {
  name: ProfileName;
  from: string;
  diagram: boolean;
  proof: ProofKind;
}

export interface Change {
  docsOnly: boolean;
  structural: boolean;
}

type ShapeProfileName = Exclude<ProfileName, "docs">;

const SHAPE_PROFILES: Readonly<Record<string, ShapeProfileName>> = {
  "shape:impl": "code",
  "shape:contract": "contract",
  "shape:dev-tooling": "code",
  "shape:decision": "decision",
  "shape:live-proof": "live-proof",
  "shape:activation": "activation",
};

const REQUIREMENTS: Record<
  Exclude<ProfileName, "docs">,
  Pick<Profile, "diagram" | "proof">
> = {
  code: { diagram: true, proof: "tests" },
  contract: { diagram: true, proof: "tests" },
  decision: { diagram: false, proof: "brief" },
  "live-proof": { diagram: false, proof: "live-outcome" },
  activation: { diagram: false, proof: "outcome" },
};

export function profileOf(
  labels: readonly string[],
  body: string,
  change: Change = { docsOnly: false, structural: false },
): Profile {
  const shapes = labels.filter((label) => Object.hasOwn(SHAPE_PROFILES, label));
  if (shapes.length > 1) {
    throw new JudgeError(
      `The PR carries ${shapes.length} shape labels (${shapes.join(", ")}), so harness pr evidence cannot tell which evidence profile it is. Keep exactly one shape label, then rerun.`,
    );
  }
  const [shape] = shapes;
  const named = shape === undefined ? undefined : SHAPE_PROFILES[shape];
  if (shape !== undefined && named !== undefined) {
    return { name: named, from: shape, ...REQUIREMENTS[named] };
  }
  const declared = parseDeclaration(body);
  if (!declared.ok) {
    throw new JudgeError(declared.reason);
  }
  if (change.docsOnly) {
    return {
      name: "docs",
      from: change.structural
        ? "docs-only paths with a structure or flow change"
        : "docs-only paths",
      diagram: change.structural,
      proof: "none",
    };
  }
  return {
    name: "code",
    from: `safety pattern ${declared.pattern}`,
    ...REQUIREMENTS.code,
  };
}

const GH_FILES_CAP = 100;

export async function changeOf(
  runner: Runner,
  input: { pr: number; repo: string; root: string },
  paths: readonly string[],
): Promise<Change> {
  if (
    paths.length === 0 ||
    paths.length >= GH_FILES_CAP ||
    !paths.every(isDocPath)
  ) {
    return { docsOnly: false, structural: false };
  }
  const done = await runner.run(
    "gh",
    ["pr", "diff", String(input.pr), "--repo", input.repo],
    { cwd: input.root },
  );
  if (done.code !== 0) {
    throw new EvidenceReadError(
      `gh pr diff failed for PR #${input.pr}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun harness pr evidence ${input.pr}, or harness judge precheck ${input.pr} when the judge read it.`,
    );
  }
  return { docsOnly: true, structural: structuralIn(done.stdout) };
}

export function briefOf(body: string): number | undefined {
  const match = /^\s*Refs\s+#(\d+)\b/m.exec(body);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

export interface Supplied {
  diagram: boolean;
  tests: readonly string[];
  commands?: readonly string[];
  body: string;
}

export function missingPartsOf(profile: Profile, supplied: Supplied): string[] {
  const reasons: string[] = [];
  if (profile.diagram && !supplied.diagram) {
    reasons.push(
      `The ${profile.name} profile (from ${profile.from}) needs a Diagram part, and none was given: pass --diagram <file>, a file holding the change's Mermaid diagram, then rerun harness pr evidence.`,
    );
  }
  if (profile.proof === "tests" && supplied.tests.length === 0) {
    reasons.push(
      `The ${profile.name} profile (from ${profile.from}) needs a Proof part, and no --test was given: pass --test '<command>' for each test that asserts the change, then rerun harness pr evidence.`,
    );
  }
  if (profile.proof === "brief" && briefOf(supplied.body) === undefined) {
    reasons.push(
      `The ${profile.name} profile (from ${profile.from}) needs its brief in the Proof part, and the PR names none: open the PR with --issue <brief>, or add a Refs #<brief> line to its body, then rerun harness pr evidence.`,
    );
  }
  return reasons;
}

const LIVE_ENVIRONMENT = "kore-vps";

export type OutcomeReader = (
  idea: string,
) => Promise<RecordedOutcome | undefined>;

export type LiveProof =
  { ok: true; outcome: RecordedOutcome } | { ok: false; reason: string };

function refusalOf(outcome: RecordedOutcome): string | undefined {
  if (outcome.environment !== LIVE_ENVIRONMENT) {
    return `it is recorded in ${outcome.environment ?? "no environment"}, not ${LIVE_ENVIRONMENT}, and a local outcome does not prove a live proof`;
  }
  if (outcome.kind !== "verification") {
    return `its kind is ${outcome.kind}, not verification`;
  }
  if (outcome.source !== "live-run") {
    return `its source is ${outcome.source}, not a live run`;
  }
  if (outcome.result !== "confirmed") {
    return `its result is ${outcome.result}, not confirmed`;
  }
  return undefined;
}

const NO_IDEA =
  "The live-proof profile needs its recorded kore-vps outcome in the Proof part, and the PR names no idea: open the PR with --idea <number or slug>, the idea whose outcome the live proof records, or add an Idea: <number or slug> line to its body, then rerun harness pr evidence.";

function noOutcome(idea: string, path: string): string {
  return `The live-proof profile needs a recorded kore-vps outcome in the Proof part, and idea ${idea} has none: record the live run's result with harness outcome record --idea ${idea} --kind verification --source live-run --result confirmed --flag <name> --environment kore-vps --evidence <the run's log or ledger reference> --summary <one line>${path}, then rerun harness pr evidence.`;
}

const PATH_OPTION = " --path <flagged path>";

const NO_PROVENANCE: () => Promise<boolean> = () => Promise.resolve(false);

function refused(idea: string, why: string): string {
  return `The live-proof profile needs a kore-vps live run that confirmed its flag in the Proof part, and idea ${idea}'s outcome does not prove it: ${why}. An idea records one outcome, so name in the Idea line the idea whose outcome is the kore-vps live run, then rerun harness pr evidence.`;
}

export async function liveProofOf(
  body: string,
  recordedOutcome: OutcomeReader | undefined,
  provenance: () => Promise<boolean> = NO_PROVENANCE,
): Promise<LiveProof> {
  const declared = parseDeclaration(body);
  if (!declared.ok) {
    return { ok: false, reason: declared.reason };
  }
  const idea = declared.idea;
  if (idea === undefined) {
    return { ok: false, reason: NO_IDEA };
  }
  const outcome =
    recordedOutcome === undefined ? undefined : await recordedOutcome(idea);
  if (outcome === undefined) {
    const path = (await provenance()) ? PATH_OPTION : "";
    return { ok: false, reason: noOutcome(idea, path) };
  }
  const why = refusalOf(outcome);
  return why === undefined
    ? { ok: true, outcome }
    : { ok: false, reason: refused(idea, why) };
}
