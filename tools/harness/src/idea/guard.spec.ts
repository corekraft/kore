// A guard metric on any harness idea (#2406): read, written and created beside the hypothesis.
import { describe, expect, it } from "vitest";
import { IdeaError } from "./error.js";
import { attachGuard, readGuard, renderGuard } from "./guard.js";

const METRICS = [
  "evidenceAudit.falseRefusals",
  "evidenceAudit.wouldPassMissing",
  "friction.total",
];
const HARNESS = {
  metric: "evidenceAudit.falseRefusals",
  direction: "down" as const,
  window: "7d",
};

const keys =
  (entries: Record<string, string>) =>
  (key: string): string =>
    entries[key] ?? "";

describe("readGuard: the guard metric a harness file declares", () => {
  it("reads guard-metric as the idea's guard", () => {
    expect(
      readGuard(keys({ "guard-metric": "evidenceAudit.wouldPassMissing" })),
    ).toEqual({ guardMetric: "evidenceAudit.wouldPassMissing" });
  });

  it("reads none from a file that declares none, so an older idea is unchanged", () => {
    expect(readGuard(keys({}))).toBeUndefined();
  });

  it("leaves a tier idea's guard to its tier block, so it is never read twice", () => {
    expect(
      readGuard(
        keys({
          "tier-change": "model",
          "guard-metric": "rework.sendBacksPerIdea",
        }),
      ),
    ).toBeUndefined();
  });
});

describe("renderGuard: the frontmatter line of a guard metric", () => {
  it("writes the guard-metric line", () => {
    expect(
      renderGuard({ guardMetric: "evidenceAudit.wouldPassMissing" }),
    ).toEqual(["guard-metric: evidenceAudit.wouldPassMissing"]);
  });

  it("writes nothing for an idea with no guard", () => {
    expect(renderGuard({})).toEqual([]);
  });

  it("writes nothing for a tier idea, whose tier block writes its guard", () => {
    expect(
      renderGuard({
        guardMetric: "rework.sendBacksPerIdea",
        tier: { fields: ["model"], guardMetric: "rework.sendBacksPerIdea" },
      }),
    ).toEqual([]);
  });
});

describe("attachGuard: a guard metric given to harness idea new", () => {
  it("attaches a flow report metric to the hypothesis", () => {
    expect(
      attachGuard(HARNESS, {
        guardMetric: "evidenceAudit.wouldPassMissing",
        metrics: METRICS,
      }),
    ).toEqual({ ...HARNESS, guardMetric: "evidenceAudit.wouldPassMissing" });
  });

  it("returns the hypothesis untouched when no guard is given", () => {
    expect(attachGuard(HARNESS, { metrics: METRICS })).toBe(HARNESS);
    expect(attachGuard(undefined, { metrics: METRICS })).toBeUndefined();
  });

  it("leaves a tier change's guard to the tier block", () => {
    expect(
      attachGuard(HARNESS, {
        guardMetric: "rework.sendBacksPerIdea",
        tierChange: "model",
        metrics: METRICS,
      }),
    ).toBe(HARNESS);
  });

  it("refuses a guard on an idea that is not a harness idea", () => {
    expect(() =>
      attachGuard(undefined, {
        guardMetric: "friction.total",
        metrics: METRICS,
      }),
    ).toThrow(
      new IdeaError(
        "--guard-metric needs --kind harness; add it with the hypothesis, or leave the guard flag out.",
      ),
    );
  });

  it("refuses a guard that is not a flow report metric, naming the metrics", () => {
    expect(() =>
      attachGuard(HARNESS, { guardMetric: "nope", metrics: METRICS }),
    ).toThrow(
      new IdeaError(
        `--guard-metric "nope" is not a flow report metric; use one of ${METRICS.join(", ")} (see \`harness flow report --json\`).`,
      ),
    );
  });

  it("refuses the hypothesis metric as its own guard", () => {
    expect(() =>
      attachGuard(HARNESS, {
        guardMetric: "evidenceAudit.falseRefusals",
        metrics: METRICS,
      }),
    ).toThrow(
      new IdeaError(
        "--guard-metric names the hypothesis metric evidenceAudit.falseRefusals; a guard watches another metric, so name a different one.",
      ),
    );
  });
});
