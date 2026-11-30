// Whether an Evidence section carries the parts its profile requires (ADR 0195, #2206). A pure unit:
// only types and constants are real.
import { describe, expect, it } from "vitest";
import { PROFILE_ITEM, profileFindings } from "./profile-match.js";
import type { Profile } from "./profile.js";
import { DIAGRAM_SKIP, NO_PROOF_SKIP, PROOF_SKIP } from "./section.js";

const CODE: Profile = {
  name: "code",
  from: "safety pattern no-behaviour-change",
  diagram: true,
  proof: "tests",
};
const DOCS: Profile = {
  name: "docs",
  from: "docs-only paths",
  diagram: false,
  proof: "none",
};
const STRUCTURAL_DOCS: Profile = {
  name: "docs",
  from: "docs-only paths with a structure or flow change",
  diagram: true,
  proof: "none",
};
const DECISION: Profile = {
  name: "decision",
  from: "shape:decision",
  diagram: false,
  proof: "brief",
};
const LIVE: Profile = {
  name: "live-proof",
  from: "shape:live-proof",
  diagram: false,
  proof: "live-outcome",
};

const DIAGRAM = "```mermaid\nflowchart LR\n  a --> b\n```";
const TESTS =
  "Test files applied at the merge base `base1`: `a.spec.ts`.\n\n`npx vitest run a.spec.ts` exits 1 at the merge base `base1`, so it proves the change.";
const section = (diagram: string | undefined, proof: string | undefined) =>
  [
    "## Evidence",
    "Head: `abc1234`",
    "### Run",
    "`npm test` exits 0",
    ...(diagram === undefined ? [] : ["### Diagram", diagram]),
    ...(proof === undefined ? [] : ["### Proof", proof]),
  ].join("\n\n");
const kbSection = (diagram: string, proof: string) =>
  section(diagram, proof).replace(
    "`npm test` exits 0",
    "`node skills/bin/harness.mjs hook kb-check --strict` exits 0",
  );

describe("profileFindings", () => {
  it("finds nothing when a code section carries its Mermaid diagram and its named tests", () => {
    expect(profileFindings(42, CODE, section(DIAGRAM, TESTS))).toEqual([]);
  });

  it("finds a code section whose Diagram part is its stated skip, naming the profile and the fix", () => {
    expect(profileFindings(42, CODE, section(DIAGRAM_SKIP, TESTS))).toEqual([
      {
        item: PROFILE_ITEM,
        file: "PR body",
        detail:
          "the code profile (from safety pattern no-behaviour-change) needs a Diagram part, and the Evidence section has none",
        fix: "run harness pr evidence 42 with --diagram <file>, a file holding the change's Mermaid diagram",
      },
    ]);
  });

  it("finds a code section whose Proof part is its stated skip, naming the fix", () => {
    expect(profileFindings(42, CODE, section(DIAGRAM, PROOF_SKIP))).toEqual([
      {
        item: PROFILE_ITEM,
        file: "PR body",
        detail:
          "the code profile (from safety pattern no-behaviour-change) needs the tests that assert the change in its Proof part, and the Evidence section has none",
        fix: "run harness pr evidence 42 with --test '<command>' for each test that asserts the change",
      },
    ]);
  });

  it("finds both parts of a section written before the Diagram and Proof parts existed", () => {
    expect(
      profileFindings(42, CODE, section(undefined, undefined)).map(
        (f) => f.detail,
      ),
    ).toEqual([
      expect.stringContaining("needs a Diagram part"),
      expect.stringContaining("needs the tests"),
    ]);
  });

  it("finds a decision section that names no brief", () => {
    expect(
      profileFindings(42, DECISION, section(DIAGRAM_SKIP, PROOF_SKIP)),
    ).toEqual([
      expect.objectContaining({
        item: PROFILE_ITEM,
        detail:
          "the decision profile (from shape:decision) needs its brief in the Proof part, and the Evidence section names none",
      }),
    ]);
  });

  it("finds nothing for a decision section that names its brief and skips its diagram", () => {
    const brief = "Brief: #2152, the decision this change is made under.";
    expect(profileFindings(42, DECISION, section(DIAGRAM_SKIP, brief))).toEqual(
      [],
    );
  });

  it("finds nothing for a live proof, whose outcome is recorded on kore-vps and not in the section", () => {
    expect(
      profileFindings(42, LIVE, section(DIAGRAM_SKIP, PROOF_SKIP)),
    ).toEqual([]);
  });
});

describe("profileFindings reads a code section's Diagram part by its fence", () => {
  it("finds nothing when the Diagram part opens with a mermaid fence wider than three backticks", () => {
    const wide = "````mermaid\nflowchart LR\n  a --> b\n````";
    expect(profileFindings(42, CODE, section(wide, TESTS))).toEqual([]);
  });

  it("finds a Diagram part that is empty", () => {
    expect(
      profileFindings(42, CODE, section("", TESTS)).map((f) => f.detail),
    ).toEqual([expect.stringContaining("needs a Diagram part")]);
  });

  it("finds a Diagram part fenced in another language", () => {
    expect(
      profileFindings(42, CODE, section("```text\nflowchart LR\n```", TESTS)),
    ).toEqual([expect.objectContaining({ item: PROFILE_ITEM })]);
  });
});

describe("profileFindings for the docs-only profile", () => {
  it("accepts a docs-only section whose Run has kb-check and whose Diagram and Proof parts are stated skips", () => {
    expect(
      profileFindings(42, DOCS, kbSection(DIAGRAM_SKIP, NO_PROOF_SKIP)),
    ).toEqual([]);
  });

  it("finds a docs-only section whose Run names no kb-check, naming the flag that supplies it", () => {
    expect(
      profileFindings(42, DOCS, section(DIAGRAM_SKIP, NO_PROOF_SKIP)),
    ).toEqual([
      {
        item: PROFILE_ITEM,
        file: "PR body",
        detail:
          "the docs profile (from docs-only paths) needs a kb-check Run, and the Evidence section names none",
        fix: "run harness pr evidence 42 with --run '<kb-check command>'",
      },
    ]);
  });

  it("finds a structural docs-only section whose Diagram part is its stated skip", () => {
    expect(
      profileFindings(
        42,
        STRUCTURAL_DOCS,
        kbSection(DIAGRAM_SKIP, NO_PROOF_SKIP),
      ),
    ).toEqual([
      expect.objectContaining({
        item: PROFILE_ITEM,
        detail:
          "the docs profile (from docs-only paths with a structure or flow change) needs a Diagram part, and the Evidence section has none",
      }),
    ]);
  });
});
