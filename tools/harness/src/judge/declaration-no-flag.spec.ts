import { describe, expect, it } from "vitest";
import { parseDeclaration } from "./declaration.js";

const body = (...lines: string[]) => lines.join("\n");

const REASON = "No safety pattern fits a bug fix in the judge's parser.";
const NO_FLAG =
  "No flag can hold a first install that writes the cluster once.";
const LIVE_RUN = "Live run: kore local up on an empty target";

describe("parseDeclaration reads the No flag and Live run lines", () => {
  it("reads one No flag line and one Live run line under expand-contract", () => {
    expect(
      parseDeclaration(
        body(
          "Safety pattern: expand-contract",
          `No flag: ${NO_FLAG}`,
          LIVE_RUN,
        ),
      ),
    ).toEqual({
      ok: true,
      pattern: "expand-contract",
      idea: undefined,
      expandStep: undefined,
      noFlag: NO_FLAG,
      liveRun: "kore local up on an empty target",
    });
  });

  it("accepts No flag under branch-by-abstraction", () => {
    expect(
      parseDeclaration(
        body("Safety pattern: branch-by-abstraction", `No flag: ${NO_FLAG}`),
      ),
    ).toMatchObject({
      ok: true,
      pattern: "branch-by-abstraction",
      noFlag: NO_FLAG,
    });
  });

  it("reads a No flag line with no Live run line, and no liveRun key", () => {
    const result = parseDeclaration(
      body("Safety pattern: expand-contract", `No flag: ${NO_FLAG}`),
    );
    expect(result).toEqual({
      ok: true,
      pattern: "expand-contract",
      idea: undefined,
      expandStep: undefined,
      noFlag: NO_FLAG,
    });
    expect(result).not.toHaveProperty("liveRun");
  });

  it("reads a blank Live run line as no live run, and no liveRun key", () => {
    const result = parseDeclaration(
      body(
        "Safety pattern: expand-contract",
        `No flag: ${NO_FLAG}`,
        "Live run:   ",
      ),
    );
    expect(result).toMatchObject({ ok: true, noFlag: NO_FLAG });
    expect(result).not.toHaveProperty("liveRun");
  });
});

describe("parseDeclaration leaves a body without a No flag line as it was", () => {
  it("gives the same result as before with no No flag line, even with two Live run lines", () => {
    expect(
      parseDeclaration(
        body("Safety pattern: expand-contract", LIVE_RUN, LIVE_RUN),
      ),
    ).toEqual({
      ok: true,
      pattern: "expand-contract",
      idea: undefined,
      expandStep: undefined,
    });
  });

  it("ignores a No flag line inside an HTML comment", () => {
    expect(
      parseDeclaration(
        body(
          "Safety pattern: no-behaviour-change",
          `<!-- No flag: ${NO_FLAG} -->`,
        ),
      ),
    ).toEqual({
      ok: true,
      pattern: "no-behaviour-change",
      idea: undefined,
      expandStep: undefined,
    });
  });
});

describe("parseDeclaration refuses a malformed No flag line", () => {
  it("fails a blank No flag line", () => {
    const result = parseDeclaration(
      body("Safety pattern: expand-contract", "No flag:   "),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain("The `No flag:` line is blank.");
  });

  it("fails two No flag lines, even when both are the same", () => {
    const result = parseDeclaration(
      body(
        "Safety pattern: expand-contract",
        `No flag: ${NO_FLAG}`,
        `No flag: ${NO_FLAG}`,
      ),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain("give exactly one");
  });

  it("fails a No flag line of more than one sentence", () => {
    const result = parseDeclaration(
      body(
        "Safety pattern: expand-contract",
        "No flag: The cluster is empty. The install writes it once.",
      ),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain("more than one sentence");
  });

  it("fails two Live run lines under a No flag line", () => {
    const result = parseDeclaration(
      body(
        "Safety pattern: expand-contract",
        `No flag: ${NO_FLAG}`,
        LIVE_RUN,
        LIVE_RUN,
      ),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain(
      "2 `Live run:` lines; give exactly one.",
    );
  });
});

describe("parseDeclaration refuses No flag under a pattern that permits no No flag line", () => {
  it("fails No flag under no-behaviour-change", () => {
    const result = parseDeclaration(
      body("Safety pattern: no-behaviour-change", `No flag: ${NO_FLAG}`),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain(
      "goes only with expand-contract or branch-by-abstraction, but the PR declares no-behaviour-change",
    );
  });

  it("fails No flag under feature-flagged, and says to remove the line", () => {
    const result = parseDeclaration(
      body("Safety pattern: feature-flagged", `No flag: ${NO_FLAG}`),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain(
      "declare feature-flagged and remove the line",
    );
  });

  it("fails No flag under none, with a valid Reason line present", () => {
    const result = parseDeclaration(
      body("Safety pattern: none", `Reason: ${REASON}`, `No flag: ${NO_FLAG}`),
    );
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain(
      "goes only with expand-contract or branch-by-abstraction, but the PR declares none",
    );
  });
});
