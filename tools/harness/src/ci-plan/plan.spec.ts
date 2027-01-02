import { describe, expect, it } from "vitest";
import { plan } from "./plan.js";

const EVERY_KOTLIN_JOB = [
  { kind: "kotlin", app: "agent-runtime" },
  { kind: "kotlin", app: "credential-provider" },
  { kind: "kotlin", app: "flagger" },
  { kind: "kotlin", app: "grants" },
  { kind: "kotlin", app: "lanes" },
  { kind: "kotlin", app: "undercurrent" },
];

describe("plan names the tests that a change needs", () => {
  it("gives the Grants job and no other Kotlin job for a change of apps/grants", () => {
    expect(
      plan(["apps/grants/src/main/kotlin/dev/kore/grants/Grant.kt"]),
    ).toEqual([{ kind: "kotlin", app: "grants" }]);
  });

  it("gives the Undercurrent job and no other Kotlin job for a change of apps/undercurrent", () => {
    expect(
      plan(["apps/undercurrent/bff/src/main/kotlin/dev/kore/bff/Bff.kt"]),
    ).toEqual([{ kind: "kotlin", app: "undercurrent" }]);
  });

  it("gives one Kotlin job for each app that the changes touch, in a fixed order", () => {
    expect(
      plan(["apps/lanes/build.gradle.kts", "apps/flagger/src/Flag.kt"]),
    ).toEqual([
      { kind: "kotlin", app: "flagger" },
      { kind: "kotlin", app: "lanes" },
    ]);
  });

  it("gives every Kotlin job for a path that no rule knows", () => {
    expect(plan(["docs/index.md"])).toEqual(EVERY_KOTLIN_JOB);
  });

  it("gives no job when no path changed", () => {
    expect(plan([])).toEqual([]);
  });
});
