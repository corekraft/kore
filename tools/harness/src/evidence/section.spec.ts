import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inlineCode, mermaid, renderOutput } from "./output.js";
import {
  DIAGRAM_SKIP,
  digestOf,
  hasDeclaration,
  NO_PROOF_SKIP,
  PROOF_SKIP,
  renderSection,
  sectionIn,
  spliceSection,
} from "./section.js";

vi.mock("./no-test.js", () => ({ noTestLine: vi.fn(), noTestOf: vi.fn() }));
vi.mock("./run-facts.js", () => ({ actionsRunOf: vi.fn() }));
vi.mock("./output.js", () => ({
  inlineCode: vi.fn(),
  mermaid: vi.fn(),
  renderOutput: vi.fn(),
}));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const SKIPS =
  "### Diagram\n\nSkipped: this profile needs no diagram, and none was given (see [Every pull request carries evidence tied to its head commit](https://github.com/corekraft/kore/blob/main/docs/decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)).\n\n### Proof\n\nSkipped: no `--test` was given, so harness pr evidence ran no test at the merge base (see [Every pull request carries evidence tied to its head commit](https://github.com/corekraft/kore/blob/main/docs/decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)).\n";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(inlineCode).mockImplementation((text) => `<code ${text}>`);
  vi.mocked(renderOutput).mockImplementation((output) => `<output ${output}>`);
  vi.mocked(mermaid).mockImplementation((text) => `<mermaid ${text}>`);
});

describe("renderSection writes the Diagram part as the writer supplied it", () => {
  const DIAGRAM_TEXT = "graph TD\n  A --> B\n";

  it("writes the Mermaid block as given, in place of the skip line", () => {
    expect(
      renderSection({
        head: HEAD,
        runs: [{ command: "npm test", code: 0, output: "ok\n" }],
        diagram: DIAGRAM_TEXT,
      }),
    ).toContain(`### Diagram\n\n<mermaid ${DIAGRAM_TEXT}>\n\n### Proof`);
    expect(mermaid).toHaveBeenCalledWith(DIAGRAM_TEXT);
  });

  it("writes the stated skip line a profile gives when no diagram is supplied", () => {
    expect(
      renderSection({
        head: HEAD,
        runs: [],
        diagramSkip: "Skipped: no structure or flow changed.",
      }),
    ).toContain(
      "### Diagram\n\nSkipped: no structure or flow changed.\n\n### Proof",
    );
    expect(mermaid).not.toHaveBeenCalled();
  });
});

describe("renderSection writes the Proof part a decision or a live proof gives", () => {
  const RUN = { command: "npm test", code: 0, output: "ok\n" };

  it("names the brief the decision is made under, in place of the skip", () => {
    expect(renderSection({ head: HEAD, runs: [RUN], brief: 2300 })).toContain(
      "### Proof\n\nBrief: #2300, the decision this change is made under.\n",
    );
  });

  it("writes the stated skip a live-proof profile gives, in place of the default", () => {
    expect(
      renderSection({
        head: HEAD,
        runs: [RUN],
        proofSkip:
          "Skipped: a live proof's outcome is recorded on kore-vps, not in this section (ADR 0194).",
      }),
    ).toContain(
      "### Proof\n\nSkipped: a live proof's outcome is recorded on kore-vps, not in this section (ADR 0194).\n",
    );
  });
});

describe("renderSection writes the Evidence section of a pull request", () => {
  it("names the head, shows each run and states the diagram and proof skips", () => {
    expect(
      renderSection({
        head: HEAD,
        runs: [{ command: "npm test", code: 0, output: "ok\n" }],
      }),
    ).toBe(
      `## Evidence\n\nHead: <code ${HEAD}>\n\n### Run\n\n<code npm test> exits 0\n\n<output ok\n>\n\n${SKIPS}`,
    );
    expect(inlineCode).toHaveBeenCalledWith(HEAD);
    expect(inlineCode).toHaveBeenCalledWith("npm test");
    expect(renderOutput).toHaveBeenCalledWith("ok\n");
  });

  it("separates runs and records a failed exit code", () => {
    expect(
      renderSection({
        head: HEAD,
        runs: [
          { command: "npm test", code: 0, output: "ok\n" },
          { command: "npm run lint", code: 1, output: "" },
        ],
      }),
    ).toBe(
      `## Evidence\n\nHead: <code ${HEAD}>\n\n### Run\n\n<code npm test> exits 0\n\n<output ok\n>\n\n<code npm run lint> exits 1\n\n<output >\n\n${SKIPS}`,
    );
    expect(renderOutput).toHaveBeenCalledTimes(2);
    expect(renderOutput).toHaveBeenLastCalledWith("");
  });
});

describe("renderSection writes the Proof part from the named tests at the merge base", () => {
  const BASE = "fedcba9876543210fedcba9876543210fedcba98";
  const RUN = { command: "npm test", code: 0, output: "ok\n" };
  const DIAGRAM =
    "### Diagram\n\nSkipped: this profile needs no diagram, and none was given (see [Every pull request carries evidence tied to its head commit](https://github.com/corekraft/kore/blob/main/docs/decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)).\n\n";

  it("shows the test files applied, and each named test's verdict and output in place of the skip", () => {
    expect(
      renderSection({
        head: HEAD,
        runs: [RUN],
        proof: {
          base: BASE,
          applied: ["src/a.spec.ts"],
          runs: [
            {
              command: "npx vitest run a",
              code: 1,
              output: "AssertionError\n",
              verdict: "proves",
            },
            {
              command: "npx vitest run b",
              code: 0,
              output: "passes\n",
              verdict: "passes",
            },
            {
              command: "npx vitest run c",
              code: 1,
              output: "Cannot find module\n",
              verdict: "not-enough",
            },
          ],
        },
      }),
    ).toBe(
      `## Evidence\n\nHead: <code ${HEAD}>\n\n### Run\n\n<code npm test> exits 0\n\n<output ok\n>\n\n${DIAGRAM}### Proof\n\nTest files applied at the merge base <code ${BASE}>: <code src/a.spec.ts>.\n\n<code npx vitest run a> exits 1 at the merge base <code ${BASE}>, so it proves the change.\n\n<output AssertionError\n>\n\n<code npx vitest run b> exits 0 at the merge base <code ${BASE}>, so it does not prove the change.\n\n<output passes\n>\n\n<code npx vitest run c> exits 1 at the merge base <code ${BASE}> only on a missing import or module, which is not enough to prove the change.\n\n<output Cannot find module\n>\n`,
    );
  });

  it("says no test file changed when none is applied, so each test ran unchanged", () => {
    expect(
      renderSection({
        head: HEAD,
        runs: [RUN],
        proof: { base: BASE, applied: [], runs: [] },
      }),
    ).toBe(
      `## Evidence\n\nHead: <code ${HEAD}>\n\n### Run\n\n<code npm test> exits 0\n\n<output ok\n>\n\n${DIAGRAM}### Proof\n\nNo test file changed, so each named test runs unchanged at the merge base <code ${BASE}>.\n`,
    );
  });
});

describe("renderSection says a named test that matched no test does not prove the change", () => {
  it("says the test matched no test, and shows its output, in place of a proof", () => {
    expect(
      renderSection({
        head: HEAD,
        runs: [{ command: "npm test", code: 0, output: "ok\n" }],
        proof: {
          base: "fedcba9876543210fedcba9876543210fedcba98",
          applied: [],
          runs: [
            {
              command: "npx vitest run typo",
              code: 1,
              output: "No test files found, exiting with code 1\n",
              verdict: "no-match",
            },
          ],
        },
      }),
    ).toBe(
      `## Evidence\n\nHead: <code ${HEAD}>\n\n### Run\n\n<code npm test> exits 0\n\n<output ok\n>\n\n### Diagram\n\nSkipped: this profile needs no diagram, and none was given (see [Every pull request carries evidence tied to its head commit](https://github.com/corekraft/kore/blob/main/docs/decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)).\n\n### Proof\n\nNo test file changed, so each named test runs unchanged at the merge base <code fedcba9876543210fedcba9876543210fedcba98>.\n\n<code npx vitest run typo> exits 1 at the merge base <code fedcba9876543210fedcba9876543210fedcba98> and matched no test, so it does not prove the change.\n\n<output No test files found, exiting with code 1\n>\n`,
    );
  });
});

describe("hasDeclaration reads whether a body carries a Safety pattern line", () => {
  it("finds a Safety pattern line anywhere in the body", () => {
    expect(
      hasDeclaration("Summary.\n\nRefs #5\nSafety pattern: dark-launch\n"),
    ).toBe(true);
  });

  it("does not take a body without one as declared", () => {
    expect(hasDeclaration("Summary.\n\nRefs #5\n")).toBe(false);
  });
});

const SECTION = "## Evidence\n\nHead: `abc`\n\n### Run\n\nran\n";

describe("digestOf names a section by exactly the text the body holds", () => {
  it("is the same for the same section text, every time", () => {
    expect(digestOf(SECTION)).toBe(digestOf(SECTION));
  });

  it("changes when one character of the section changes", () => {
    expect(digestOf(SECTION)).not.toBe(
      digestOf(SECTION.replace("ran", "ran!")),
    );
  });

  it("is a sha256 of the section's lines without the final newline the splice drops", () => {
    const text = SECTION.slice(0, -1);
    expect(digestOf(SECTION)).toBe(
      `sha256:${createHash("sha256").update(text, "utf8").digest("hex")}`,
    );
  });
});

describe("spliceSection places the section before the declaration", () => {
  it("keeps the Safety pattern line last, after the section", () => {
    const body = "Summary.\n\nRefs #5\nSafety pattern: no-behaviour-change\n";
    expect(spliceSection(body, SECTION)).toEqual({
      body: `Summary.\n\n${SECTION}\nRefs #5\nSafety pattern: no-behaviour-change\n`,
    });
  });

  it("replaces an earlier Evidence section, so rerunning never duplicates it", () => {
    const body =
      "Summary.\n\n## Evidence\n\nHead: `old`\n\nRefs #5\nSafety pattern: no-behaviour-change\n";
    const once = spliceSection(body, SECTION);
    expect(once).toEqual({
      body: `Summary.\n\n${SECTION}\nRefs #5\nSafety pattern: no-behaviour-change\n`,
    });
    if (!("body" in once)) {
      throw new Error("expected a body");
    }
    expect(spliceSection(once.body, SECTION)).toEqual(once);
  });

  it("refuses a body with no Safety pattern line rather than guessing where to place it", () => {
    expect(spliceSection("Summary only.\n", SECTION)).toEqual({
      error: expect.stringContaining("no Safety pattern line"),
    });
  });
});

describe("sectionIn reads the Evidence section a body holds, as spliceSection wrote it", () => {
  it("reads back exactly the section text, so its digest is the digest the status carries", () => {
    const body = spliceSection(
      "Summary.\n\nRefs #5\nSafety pattern: no-behaviour-change\n",
      SECTION,
    );
    if (!("body" in body)) {
      throw new Error("expected a body");
    }
    const read = sectionIn(body.body);
    expect(read).toBe(SECTION.slice(0, -1));
    expect(digestOf(read ?? "")).toBe(digestOf(SECTION));
  });

  it("ends the section before the declaration, so a Refs line above the Safety line is not read into it", () => {
    const body =
      "## Evidence\n\nHead: `abc`\n\nSkipped: none.\n\nRefs #5\nSafety pattern: no-behaviour-change\n";
    expect(sectionIn(body)).toBe(
      "## Evidence\n\nHead: `abc`\n\nSkipped: none.",
    );
  });

  it("reads a body with CRLF line endings the way it reads one with LF", () => {
    const lf =
      "Summary.\n\n## Evidence\n\nHead: `abc`\n\nRefs #5\nSafety pattern: x\n";
    expect(sectionIn(lf.replace(/\n/g, "\r\n"))).toBe(sectionIn(lf));
  });

  it("changes the digest once a line of the section is edited after the write", () => {
    const body = spliceSection(
      "Summary.\n\nSafety pattern: no-behaviour-change\n",
      SECTION,
    );
    if (!("body" in body)) {
      throw new Error("expected a body");
    }
    const edited = body.body.replace("ran", "ran again");
    expect(digestOf(sectionIn(edited) ?? "")).not.toBe(digestOf(SECTION));
  });

  it("is undefined when the body holds no Evidence section", () => {
    expect(
      sectionIn("Summary.\n\nRefs #5\nSafety pattern: no-behaviour-change\n"),
    ).toBeUndefined();
  });

  it("is undefined when the body has no Safety pattern line, so there is no declaration to read it before", () => {
    expect(sectionIn("## Evidence\n\nHead: `abc`\n")).toBeUndefined();
  });
});

describe("the stated docs-only Proof skip", () => {
  it("says full.yml runs kb-check --strict, dispatched once per landing by harness queue merge, not CI check", () => {
    expect(NO_PROOF_SKIP).toContain(
      "full.yml runs kb-check --strict, dispatched once per landing by harness queue merge",
    );
    expect(NO_PROOF_SKIP).not.toContain("CI check");
  });
});

const EVIDENCE_DECISION_CITATION =
  "[Every pull request carries evidence tied to its head commit](https://github.com/corekraft/kore/blob/main/docs/decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)";

describe("the skip texts cite the evidence decision by its title and link", () => {
  it.each([
    ["Diagram", DIAGRAM_SKIP],
    ["Proof", PROOF_SKIP],
    ["docs-only Proof", NO_PROOF_SKIP],
  ])(
    "the %s skip names the decision by its title and link, never by number",
    (_name, text) => {
      expect(text).toContain(EVIDENCE_DECISION_CITATION);
      expect(text).not.toContain("ADR 0195");
    },
  );
});
