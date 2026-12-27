import { describe, expect, it } from "vitest";
import type { Declaration } from "./declaration.js";
import { file } from "./tooling.fixtures.js";
import { withToolingOnly } from "./tooling-only.js";

const REASONED: Declaration = {
  ok: true,
  pattern: "none",
  idea: undefined,
  expandStep: undefined,
  reason: "The change rewords one harness error line.",
};

const HINTS = { closedIssues: [] };

describe("withToolingOnly marks a none diff that changes only tools/harness", () => {
  it("marks a diff only under tools/harness with a Reason line", () => {
    expect(
      withToolingOnly(HINTS, REASONED, [
        file("tools/harness/src/cli/pr-commands.ts"),
        file("tools/harness/src/judge/verdict.ts"),
      ]),
    ).toEqual({ ...HINTS, toolingOnly: true });
  });

  it("leaves the hints alone when one changed file lies outside tools/harness", () => {
    expect(
      withToolingOnly(HINTS, REASONED, [
        file("tools/harness/src/judge/verdict.ts"),
        file("infra/environments/vps/environment.yaml"),
      ]),
    ).toEqual(HINTS);
  });

  it("leaves the hints alone when the body gives no Reason line", () => {
    expect(
      withToolingOnly(
        HINTS,
        { ok: true, pattern: "none", idea: undefined, expandStep: undefined },
        [file("tools/harness/src/judge/verdict.ts")],
      ),
    ).toEqual(HINTS);
  });

  it("leaves the hints alone when a file is renamed in from outside tools/harness", () => {
    expect(
      withToolingOnly(HINTS, REASONED, [
        file("tools/harness/src/judge/verdict.ts", [], "docs/verdict.md"),
      ]),
    ).toEqual(HINTS);
  });

  it("leaves the hints alone when the diff changes no file", () => {
    expect(withToolingOnly(HINTS, REASONED, [])).toEqual(HINTS);
  });
});
