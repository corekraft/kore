import { describe, expect, it, vi } from "vitest";
import { IdeaRun } from "./idea-run.js";
import { OUTCOME, ScriptedHarness } from "./idea-run.fixtures.js";

vi.mock("./judge-read-rule.js", () => ({
  judgeReadRule: (pr: number) => `Read the pull request ${pr} at its head.`,
}));

describe("IdeaRun light path", () => {
  it("starts no reviewer for a light pull request", async () => {
    const harness = new ScriptedHarness({ light: [true] });
    await new IdeaRun(harness, undefined, true).run("0042", OUTCOME);
    expect(harness.calls).not.toContain("review 50");
    expect(harness.launches.map((launch) => launch.role)).toEqual([
      "writer",
      "judge",
    ]);
  });

  it("still runs the precheck and the judge, then records the outcome, for a light pull request", async () => {
    const harness = new ScriptedHarness({ light: [true] });
    await new IdeaRun(harness, undefined, true).run("0042", OUTCOME);
    const at = (call: string) => harness.calls.indexOf(call);
    expect(at("precheck 50")).toBeGreaterThan(at("wait idea-0042-writer"));
    expect(at("precheck 50")).toBeLessThan(at("spawn judge"));
    expect(harness.recorded).toEqual([OUTCOME]);
  });

  it("starts the judge of a light pull request on Sonnet", async () => {
    const harness = new ScriptedHarness({ light: [true] });
    await new IdeaRun(harness, undefined, true).run("0042", OUTCOME);
    expect(harness.launches.find((l) => l.role === "judge")?.model).toBe(
      "claude-sonnet-5-5",
    );
  });

  it("runs the review and the default judge model whatever the light answer, while the light-path flag is off", async () => {
    const harness = new ScriptedHarness({ light: [true] });
    await new IdeaRun(harness, undefined, false).run("0042", OUTCOME);
    expect(harness.calls).toContain("review 50");
    expect(harness.launches.find((l) => l.role === "judge")?.model).toBe(
      undefined,
    );
  });

  it("reviews a pull request that takes the full path, and judges it on the default model", async () => {
    const harness = new ScriptedHarness({ light: [false] });
    await new IdeaRun(harness, undefined, true).run("0042", OUTCOME);
    expect(harness.calls).toContain("review 50");
    expect(harness.launches.find((l) => l.role === "judge")?.model).toBe(
      undefined,
    );
  });

  it("reviews a new head once a send-back takes it off the light path", async () => {
    const harness = new ScriptedHarness({
      light: [true, false],
      prechecks: [
        { sendBack: true, reason: "ci: fail", category: "failed-check" },
      ],
      deliveries: [
        { pr: 50, merged: false },
        { pr: 50, merged: true },
      ],
      counts: [1],
    });
    await new IdeaRun(harness, undefined, true).run("0042", OUTCOME);
    expect(harness.calls.filter((c) => c === "review 50")).toHaveLength(1);
    expect(harness.calls.indexOf("review 50")).toBeGreaterThan(
      harness.calls.indexOf("precheck 50"),
    );
  });
});
