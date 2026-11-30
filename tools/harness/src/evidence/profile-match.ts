// Whether an Evidence section carries the parts its profile requires (ADR 0195): the judge-evidence
// item would refuse a section that states a skip where its profile needs the part.
import type { AuditFinding } from "../judge/index.js";
import type { Profile } from "./profile.js";
import { PROOF_SKIP } from "./section.js";

export const PROFILE_ITEM = "evidence-profile";

/** A Diagram part that opens with a mermaid fence: three or more backticks, then `mermaid`, whatever width the writer's fence was. */
const MERMAID_FENCE = /^`{3,}mermaid(?![\w-])/;

/** The text of one `### <name>` part of a section, trimmed; empty when the section has no such part. */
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

/**
 * The profile findings of a section: one for each part its profile requires that the section
 * skips or leaves out. A live proof or an activation records its outcome elsewhere, so only
 * a code profile's Diagram and tests and a decision's brief are read.
 */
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
  if (profile.name === "docs" && !/\bkb-check\b/.test(partOf(section, "Run"))) {
    findings.push(
      finding(
        "needs a kb-check Run, and the Evidence section names none",
        "--run '<kb-check command>'",
      ),
    );
  }
  return findings;
}
