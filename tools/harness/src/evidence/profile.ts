// The evidence profile of a pull request: which parts its Evidence section must carry, chosen from its shape label, else its changed paths when every one is documentation (the docs-only profile), else its safety pattern (ADR 0195).
import { JudgeError, parseDeclaration } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { isDocPath, structuralIn } from "./doc-change.js";

export type ProfileName =
  "code" | "contract" | "decision" | "live-proof" | "activation" | "docs";

/** What a profile's Proof part must carry: named tests, the decision's brief, a recorded outcome, or nothing (a docs-only change). */
export type ProofKind = "tests" | "brief" | "outcome" | "none";

export interface Profile {
  name: ProfileName;
  /** Where the profile came from: the shape label, or the safety pattern, or the changed paths. */
  from: string;
  /** Whether the Diagram part is required; when it is not, a stated skip stands in for it. */
  diagram: boolean;
  proof: ProofKind;
}

/** What a pull request's changed paths are, read by changeOf below: docs-only, and structural when a docs-only change alters a plan's or ADR's structure or a flow. */
export interface Change {
  docsOnly: boolean;
  structural: boolean;
}

/** The profiles a shape label chooses; the docs profile is chosen by the changed paths, never a label. */
type ShapeProfileName = Exclude<ProfileName, "docs">;

/** The shape label each profile is chosen by (ADR 0192). */
const SHAPE_PROFILES: Readonly<Record<string, ShapeProfileName>> = {
  "shape:impl": "code",
  "shape:contract": "contract",
  "shape:dev-tooling": "code",
  "shape:decision": "decision",
  "shape:live-proof": "live-proof",
  "shape:activation": "activation",
};

/**
 * What each profile requires. A live proof's outcome is recorded on kore-vps, not in this
 * section, so its Proof part is a stated skip here. A contract needs what a code change needs,
 * and its Run part also carries the byte-identical render of each overlay it touches (overlays.ts).
 */
const REQUIREMENTS: Record<
  Exclude<ProfileName, "docs">,
  Pick<Profile, "diagram" | "proof">
> = {
  code: { diagram: true, proof: "tests" },
  contract: { diagram: true, proof: "tests" },
  decision: { diagram: false, proof: "brief" },
  "live-proof": { diagram: false, proof: "outcome" },
  activation: { diagram: false, proof: "outcome" },
};

/**
 * The profile a pull request is written under: its one shape label when it has one; else the docs
 * profile when every changed path is documentation (ADR 0195, #2405), which needs a diagram only
 * for a change to a plan's or ADR's structure or a flow; else the code profile its safety pattern
 * gives. Refuses two shape labels, since either could be the profile, and a body whose safety
 * pattern cannot be read.
 */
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

/** The kb-check Run a docs-only profile needs: a command that names kb-check, as the docs say. */
const KB_CHECK = /\bkb-check\b/;

/** The most changed paths `gh pr view --json files` returns; a list this long may be cut short. */
const GH_FILES_CAP = 100;

/**
 * The change a pull request makes, from its changed paths: docs-only when there is at least one
 * path, fewer than gh's cap of paths, and every path is documentation. A list at the cap may hide
 * a code path past it, so it fails closed as no docs-only change. Only a docs-only change has its
 * diff read, to tell whether it is structural; gh is not asked for any other change's diff.
 */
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
    throw new JudgeError(
      `gh pr diff failed for PR #${input.pr}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun harness pr evidence ${input.pr}, or harness judge precheck ${input.pr} when the judge read it.`,
    );
  }
  return { docsOnly: true, structural: structuralIn(done.stdout) };
}

/** The issue a body names as its brief: the first `Refs #<n>` line, or undefined when it names none. */
export function briefOf(body: string): number | undefined {
  const match = /^\s*Refs\s+#(\d+)\b/m.exec(body);
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

/** What the writer supplied: a diagram file, the named tests, the named commands, and the body the brief is read from. */
export interface Supplied {
  diagram: boolean;
  tests: readonly string[];
  /** Each --run command; a docs-only profile needs one that names kb-check. */
  commands?: readonly string[];
  body: string;
}

/**
 * Why each part the profile requires is missing, each naming the flag that supplies it. An empty
 * list means the writer supplied every required part, and the section can be written.
 */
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
  if (
    profile.name === "docs" &&
    !(supplied.commands ?? []).some((command) => KB_CHECK.test(command))
  ) {
    reasons.push(
      `The ${profile.name} profile (from ${profile.from}) needs a kb-check Run, and no --run names kb-check: pass --run '<kb-check command>', such as --run 'node skills/bin/harness.mjs hook kb-check --strict', then rerun harness pr evidence.`,
    );
  }
  return reasons;
}
