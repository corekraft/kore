import type { AuditFinding } from "../judge/index.js";
import type { Profile } from "./profile.js";
import { PROOF_SKIP } from "./section.js";

export const PROFILE_ITEM = "evidence-profile";
export const UNPROVEN_ITEM = "evidence-unproven";

const PROVES = ", so it proves the change.";
const RUN_LINE =
  /^(`[^`\n]+`) (?:exits \d+ at the merge base|could not run at the merge base)/;
const FENCE = /^`{3,}/;

const REASONS: readonly [string, string][] = [
  ["could not run at the merge base", "could not run"],
  ["matched no test", "matched no test"],
  [
    "only on a missing import or module",
    "failed only on a missing import or module",
  ],
  [
    ", so it does not prove the change.",
    "passes at the merge base, so it does not touch the change",
  ],
];

const MERMAID_FENCE = /^`{3,}mermaid(?![\w-])/;

function partOf(section: string, name: string): string {
  const lines = section.split("\n");
  const at = lines.findIndex((line) => line.trim() === `### ${name}`);
  if (at < 0) {
    return "";
  }
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((line) => line.startsWith("### "));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
}

function runLinesOf(proof: string): string[] {
  let fenced = false;
  return proof.split("\n").filter((line) => {
    if (FENCE.test(line.trim())) {
      fenced = !fenced;
      return false;
    }
    return !fenced && RUN_LINE.test(line);
  });
}

function reasonOf(line: string): string {
  const command = RUN_LINE.exec(line)?.[1] ?? line;
  const reason =
    REASONS.find(([phrase]) => line.includes(phrase))?.[1] ??
    "does not prove the change";
  return `${command} ${reason}`;
}

export function unprovenFindings(pr: number, section: string): AuditFinding[] {
  const runs = runLinesOf(partOf(section, "Proof"));
  if (runs.length === 0 || runs.some((line) => line.endsWith(PROVES))) {
    return [];
  }
  return [
    {
      item: UNPROVEN_ITEM,
      file: "PR body",
      detail: `no named test in the Proof part fails at the merge base on an assertion, so the evidence does not prove the change: ${runs.map(reasonOf).join("; ")}`,
      fix: `run harness pr evidence ${pr} with --test '<command>' for a test that touches the changed code and fails at the merge base on an assertion`,
    },
  ];
}

export function profileFindings(
  pr: number,
  profile: Profile,
  section: string,
): AuditFinding[] {
  const named = `the ${profile.name} profile (from ${profile.from})`;
  const finding = (detail: string, fix: string): AuditFinding => ({
    item: PROFILE_ITEM,
    file: "PR body",
    detail: `${named} ${detail}`,
    fix: `run harness pr evidence ${pr} with ${fix}`,
  });
  const findings: AuditFinding[] = [];
  if (profile.diagram && !MERMAID_FENCE.test(partOf(section, "Diagram"))) {
    findings.push(
      finding(
        "needs a Diagram part, and the Evidence section has none",
        "--diagram <file>, a file holding the change's Mermaid diagram",
      ),
    );
  }
  const proof = partOf(section, "Proof");
  if (profile.proof === "tests" && (proof === "" || proof === PROOF_SKIP)) {
    findings.push(
      finding(
        "needs the tests that assert the change in its Proof part, and the Evidence section has none",
        "--test '<command>' for each test that asserts the change",
      ),
    );
  }
  if (profile.proof === "brief" && !proof.startsWith("Brief: #")) {
    findings.push(
      finding(
        "needs its brief in the Proof part, and the Evidence section names none",
        "a Refs #<brief> line in the PR body",
      ),
    );
  }
  return findings;
}
