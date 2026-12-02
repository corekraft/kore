import { describe, expect, it } from "vitest";
import {
  identityCheckGreen,
  parseDeclaration,
  PATTERNS,
} from "./declaration.js";

const body = (...lines: string[]) => lines.join("\n");

describe("parseDeclaration", () => {
  it("accepts each of the five patterns and reads the linked idea", () => {
    for (const pattern of PATTERNS) {
      expect(
        parseDeclaration(
          body("## Safety", `Safety pattern: ${pattern}`, "Idea: #193"),
        ),
      ).toEqual({ ok: true, pattern, idea: "#193", expandStep: undefined });
    }
    expect(PATTERNS).toEqual([
      "no-behaviour-change",
      "feature-flagged",
      "dark-launched",
      "branch-by-abstraction",
      "expand-contract",
    ]);
  });

  it("fails a body with no declaration, naming the field to add", () => {
    const result = parseDeclaration("Closes #1");
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain("Safety pattern:");
  });

  it("fails a duplicate declaration even when both name the same pattern", () => {
    const result = parseDeclaration(
      body(
        "Safety pattern: feature-flagged",
        "Safety pattern: feature-flagged",
      ),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain("exactly one");
  });

  it("fails an unknown pattern and lists the valid ones", () => {
    const result = parseDeclaration("Safety pattern: yolo");
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain("expand-contract");
  });

  it("ignores the template's options listed inside an HTML comment", () => {
    const template = body(
      "Safety pattern: dark-launched",
      "<!-- Safety pattern: one of no-behaviour-change, feature-flagged -->",
    );
    expect(parseDeclaration(template)).toMatchObject({
      ok: true,
      pattern: "dark-launched",
    });
  });

  it("fails a field left blank", () => {
    expect(parseDeclaration("Safety pattern:   ")).toMatchObject({ ok: false });
  });

  it("reports no idea when the field is absent", () => {
    expect(parseDeclaration("Safety pattern: no-behaviour-change")).toEqual({
      ok: true,
      pattern: "no-behaviour-change",
      idea: undefined,
      expandStep: undefined,
    });
  });

  it("reads a backticked pattern, and a blank idea as no idea", () => {
    expect(
      parseDeclaration("Safety pattern: `feature-flagged`\nIdea:   "),
    ).toEqual({
      ok: true,
      pattern: "feature-flagged",
      idea: undefined,
      expandStep: undefined,
    });
  });
});

describe("parseDeclaration reads the expand step of a contract", () => {
  it("reads the merged expand PR's number from an Expand step line", () => {
    expect(
      parseDeclaration(
        body("Safety pattern: expand-contract", "Expand step: #547"),
      ),
    ).toMatchObject({ ok: true, pattern: "expand-contract", expandStep: 547 });
  });

  it("fails an Expand step line that is not a PR number, naming the form to use", () => {
    const result = parseDeclaration(
      body("Safety pattern: expand-contract", "Expand step: 547"),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain("Expand step: #<number>");
  });

  it("fails a blank Expand step line", () => {
    expect(
      parseDeclaration(body("Safety pattern: expand-contract", "Expand step:")),
    ).toMatchObject({ ok: false });
  });

  it("fails two Expand step lines, even when both name the same PR", () => {
    const result = parseDeclaration(
      body(
        "Safety pattern: expand-contract",
        "Expand step: #547",
        "Expand step: #547",
      ),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain("exactly one expand step");
  });

  it("fails an Expand step line on a pattern that has no expand step", () => {
    const result = parseDeclaration(
      body("Safety pattern: feature-flagged", "Expand step: #547"),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain(
      "Expand step applies only to expand-contract",
    );
  });

  it("ignores an Expand step line inside an HTML comment", () => {
    expect(
      parseDeclaration(
        body(
          "Safety pattern: expand-contract",
          "<!-- Expand step: #<n> -->",
          "Expand step: #547",
        ),
      ),
    ).toMatchObject({ ok: true, expandStep: 547 });
  });
});

describe("parseDeclaration reads a sender line as nothing", () => {
  it("reads the same declaration behind a sender line as it reads without one", () => {
    const declared = body(
      "## Safety",
      "Safety pattern: feature-flagged",
      "Idea: #193",
    );
    const signed = `sender: writer fix-x (review post)\n${declared}`;
    expect(parseDeclaration(signed)).toEqual(parseDeclaration(declared));
    expect(parseDeclaration(signed)).toEqual({
      ok: true,
      pattern: "feature-flagged",
      idea: "#193",
      expandStep: undefined,
    });
  });
});

const evidence = (line: string): string =>
  `intro\n\n## Evidence\n\nHead: \`abc\`\n\n### Run\n\n${line}\n`;

describe("identityCheckGreen", () => {
  it("is true when Evidence names a passing identity-check run", () => {
    expect(
      identityCheckGreen(
        evidence("`mise run identity-check main HEAD` exits 0"),
      ),
    ).toBe(true);
  });

  it("is false when the identity-check run failed", () => {
    expect(
      identityCheckGreen(
        evidence("`mise run identity-check main HEAD` exits 1"),
      ),
    ).toBe(false);
  });

  it("is false when Evidence names another command", () => {
    expect(identityCheckGreen(evidence("`npm test` exits 0"))).toBe(false);
  });

  it("is false when only the text outside Evidence mentions it", () => {
    expect(
      identityCheckGreen(
        "`mise run identity-check main HEAD` exits 0\n\n## Evidence\n\nnone\n",
      ),
    ).toBe(false);
  });
});
