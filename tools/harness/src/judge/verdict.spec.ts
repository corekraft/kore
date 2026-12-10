import { describe, expect, it } from "vitest";
import { assess, clusterFacing } from "./verdict.js";
import { file } from "./tooling.fixtures.js";

const clean = { patternMatches: true, clusterFacing: false, unverified: [] };

describe("assess: a hint that contradicts the pattern fails it", () => {
  it("no-behaviour-change with a behavioural path is a mismatch naming the path", () => {
    const hints = {
      behaviouralPaths: ["tools/kore/src/a.ts"],
      noBehaviouralDiff: false,
    };
    expect(
      assess("no-behaviour-change", hints, [file("tools/kore/src/a.ts")]),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "no-behaviour-change, but the diff changes behaviour in: tools/kore/src/a.ts",
    });
  });

  it("feature-flagged names the overlay edit reader's refusal in the mismatch", () => {
    const hints = { flagPresentAndOff: false, overlayEditRefusal: "R" };
    expect(assess("feature-flagged", hints, [])).toMatchObject({
      patternMismatch: expect.stringMatching(
        /overlay edit it cannot accept: R$/,
      ),
    });
  });

  it("feature-flagged without a flag present and off is a mismatch", () => {
    expect(
      assess("feature-flagged", { flagPresentAndOff: false }, []),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "feature-flagged, but the diff adds no flag that is off in an environment overlay, and reads no declared flag that is off in every overlay",
    });
  });

  it("dark-launched is a mismatch unless the flag is on only in local", () => {
    expect(
      assess("dark-launched", { flagOnlyInLocal: false }, []).patternMismatch,
    ).toBe(
      "dark-launched, but the diff adds no flag that is on only in the local overlay",
    );
  });

  it("branch-by-abstraction is a mismatch naming each deleted file", () => {
    expect(
      assess(
        "branch-by-abstraction",
        { oldPathRetained: false, deletedFiles: ["old.ts", "legacy.ts"] },
        [],
      ).patternMismatch,
    ).toBe(
      "branch-by-abstraction, but the diff deletes the old path: old.ts, legacy.ts",
    );
  });

  it("expand-contract is a mismatch that counts removed lines and deleted files", () => {
    expect(
      assess(
        "expand-contract",
        { additiveOnly: false, netRemovedLines: 2, deletedFiles: ["old.ts"] },
        [],
      ),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "expand-contract, but the diff removes 2 line(s) without replacing them and deletes 1 file(s); that is a contract step: name its merged expand PR on an `Expand step: #<n>` line, and record `Expand proof: #<n>` on the idea issue",
    });
  });
});

describe("assess: a dark launch that turns a flag on outside local is an activation", () => {
  it("names each non-local flag and environment, and says to declare the activation pattern and turn it on through harness flag activate", () => {
    expect(
      assess(
        "dark-launched",
        {
          flagOnlyInLocal: false,
          flags: [
            { flag: "decision-supersedes", environment: "local", value: true },
            {
              flag: "decision-research-first",
              environment: "staging",
              value: true,
            },
          ],
        },
        [],
      ),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "dark-launched, but the diff turns on decision-research-first in staging: a flag turned on outside local is an activation: declare Safety pattern: activation, and it turns on through harness flag activate",
    });
  });
});

describe("assess: a contract passes only with its expand step proven", () => {
  it("expand-contract passes a removing diff once its expand step is proven", () => {
    expect(
      assess(
        "expand-contract",
        { additiveOnly: false, netRemovedLines: 2, deletedFiles: ["old.ts"] },
        [],
        true,
      ),
    ).toEqual({
      ...clean,
      unverified: ["compatibility of both steps not verified"],
    });
  });

  it("an expand declared with deletions still fails when no expand step is proven", () => {
    expect(
      assess(
        "expand-contract",
        { additiveOnly: false, netRemovedLines: 1, deletedFiles: [] },
        [],
        false,
      ),
    ).toMatchObject({ patternMatches: false });
  });

  it("a proven expand step does not excuse a pattern other than expand-contract", () => {
    expect(
      assess(
        "branch-by-abstraction",
        { oldPathRetained: false, deletedFiles: ["a.ts"] },
        [],
        true,
      ),
    ).toMatchObject({ patternMatches: false });
  });

  it("matching hints leave no mismatch reason", () => {
    const result = assess("feature-flagged", { flagPresentAndOff: true }, []);
    expect(result).toEqual({ ...clean, unverified: ["gating not verified"] });
    expect(result).not.toHaveProperty("patternMismatch");
  });
});

describe("assess: what the precheck cannot verify is listed", () => {
  it("lists gating as unverified for a flagged change", () => {
    expect(
      assess("feature-flagged", { flagPresentAndOff: true }, []).unverified,
    ).toEqual(["gating not verified"]);
  });

  it("requires a live run before merge for a cluster-facing no-behaviour-change", () => {
    const files = [file("apps/web/values.yaml")];
    expect(
      assess("no-behaviour-change", { noBehaviouralDiff: true }, files),
    ).toEqual({
      patternMatches: true,
      clusterFacing: true,
      unverified: [
        "behaviour equivalence not verified",
        "cluster-facing: live run required before merge",
      ],
    });
  });

  it("requires live proof before activation for other cluster-facing patterns", () => {
    const files = [file("infra/charts/x/values.yaml")];
    expect(
      assess("feature-flagged", { flagPresentAndOff: true }, files).unverified,
    ).toEqual([
      "gating not verified",
      "cluster-facing: live proof required before the flag turns on",
    ]);
  });
});

describe("assess: an identity check replaces the live run for no-behaviour-change", () => {
  it("lifts the live run and the equivalence caveat when identity proves every behavioural and cluster path", () => {
    const files = [file("apps/web/values.yaml")];
    const hints = {
      noBehaviouralDiff: false,
      behaviouralPaths: ["apps/web/values.yaml"],
    };
    expect(
      assess(
        "no-behaviour-change",
        hints,
        files,
        false,
        new Set(["apps/web/values.yaml"]),
      ),
    ).toEqual({ patternMatches: true, clusterFacing: false, unverified: [] });
  });

  it("keeps an unproven behavioural path behavioural, and the live run required", () => {
    const files = [file("apps/a.yaml"), file("apps/b.yaml")];
    const hints = {
      noBehaviouralDiff: false,
      behaviouralPaths: ["apps/a.yaml", "apps/b.yaml"],
    };
    expect(
      assess(
        "no-behaviour-change",
        hints,
        files,
        false,
        new Set(["apps/a.yaml"]),
      ),
    ).toEqual({
      patternMatches: false,
      patternMismatch:
        "no-behaviour-change, but the diff changes behaviour in: apps/b.yaml",
      clusterFacing: true,
      unverified: [
        "behaviour equivalence not verified",
        "cluster-facing: live run required before merge",
      ],
    });
  });

  it("does not let identity lift the live proof of another pattern", () => {
    const files = [file("infra/charts/x/values.yaml")];
    expect(
      assess(
        "feature-flagged",
        { flagPresentAndOff: true },
        files,
        false,
        new Set(["infra/charts/x/values.yaml"]),
      ).unverified,
    ).toContain("cluster-facing: live proof required before the flag turns on");
  });
});

describe("clusterFacing", () => {
  it.each([
    "apps/web/deploy.yaml",
    "infra/environments/local/environment.yaml",
    "catalog/components.yaml",
    "tools/kore/charts/x/Chart.yaml",
  ])("treats %s as cluster-facing", (path) => {
    expect(clusterFacing([file(path)])).toBe(true);
  });

  it.each([
    "infra/plans/11-agent-delivery-loop.md",
    "docs/index.md",
    "tools/harness/src/judge/hints.ts",
  ])("does not treat %s as cluster-facing", (path) => {
    expect(clusterFacing([file(path)])).toBe(false);
  });

  it("is cluster-facing when a cluster file is moved out of the cluster paths", () => {
    expect(
      clusterFacing([file("skills/values.yaml", [], "apps/web/values.yaml")]),
    ).toBe(true);
  });

  it("is not cluster-facing when a file moves between non-cluster paths", () => {
    expect(clusterFacing([file("docs/b.md", [], "tools/harness/a.ts")])).toBe(
      false,
    );
  });
});
