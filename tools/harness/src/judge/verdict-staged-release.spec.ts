import { describe, expect, it } from "vitest";
import { file } from "./tooling.fixtures.js";
import { assess } from "./verdict.js";

const RELEASE = "infra/environments/nonprod/services/undercurrent.release.json";
const FILES = [file(RELEASE)];
const judge = (hints: Record<string, unknown>) =>
  assess("staged-release", hints, FILES);
const OK = { stagedRelease: { ok: true } };

describe("assess staged-release matches the diff and body that the check accepts", () => {
  it("matches a staged-release diff the check accepts", () => {
    expect(judge(OK).patternMismatch).toBeUndefined();
  });

  it("refuses a staged-release diff the check rejects, with the check's reason after the pattern name", () => {
    expect(
      judge({
        stagedRelease: { ok: false, reason: "the diff changes Main.kt" },
      }).patternMismatch,
    ).toBe("staged-release, but the diff changes Main.kt");
  });

  it("refuses a staged-release declaration the judge read no check for, failing closed", () => {
    expect(judge({}).patternMismatch).toContain("read no release check");
  });

  it("tells the agent to open an issue for the harness when the check is still missing, not to report to the owner", () => {
    expect(judge({}).patternMismatch).toContain(
      "open an issue for the harness with the pull request number",
    );
  });

  it("states that no live run comes before merge, and that the judge did not rerun the prod render", () => {
    expect(judge(OK).unverified).toStrictEqual(
      expect.arrayContaining([
        "cluster-facing: no live run before merge; the judge-staged-release flag gates the pattern",
        "the prod render line is the writer's own, not rerun by the judge",
      ]),
    );
  });
});
