import { describe, expect, it } from "vitest";
import { IdeaError } from "../idea/index.js";
import { parseOutcome } from "./model.js";

const valid = {
  kind: "experiment",
  source: "comparison",
  result: "confirmed",
  evidence: "kore local up p50 41s before, 29s after",
  summary: "Up time fell from 41s to 29s.",
};

const live = {
  ...valid,
  kind: "verification",
  source: "live-run",
  flag: "ingress-agentgateway",
  environment: "local",
};

const WAIVER_URL =
  "https://github.com/corekraft/kore/issues/300#issuecomment-1";

describe("parseOutcome names the shared run of a flag live run", () => {
  it("carries the run name on a flag live run, whatever its result", () => {
    expect(
      parseOutcome({ ...live, result: "refuted", run: "run-2026-12-10" }),
    ).toMatchObject({ run: "run-2026-12-10" });
  });

  it("carries no run field when --run is not given", () => {
    expect(parseOutcome(live)).not.toHaveProperty("run");
  });

  it.each([
    {
      label: "without a flag",
      options: { ...valid, kind: "verification", source: "live-run" },
    },
    { label: "from a journal source", options: { ...live, source: "journal" } },
    { label: "as an experiment", options: { ...live, kind: "experiment" } },
    {
      label: "from an owner waiver",
      options: { ...live, source: "owner-waiver", evidence: WAIVER_URL },
    },
    {
      label: "as a release-gate clearance",
      options: { ...live, source: "release-gate-clearance" },
    },
  ])(
    "refuses --run on an outcome that is not a flag live run ($label)",
    ({ options }) => {
      expect(() => parseOutcome({ ...options, run: "run-1" })).toThrow(
        new IdeaError(
          "--run names the shared run of a flag live run, so it needs --kind verification, --source live-run, --flag and --environment. Drop --run for any other outcome.",
        ),
      );
    },
  );

  it.each([
    { label: "uppercase", name: "Run-1" },
    { label: "underscored", name: "run_1" },
    { label: "spaced", name: "run 1" },
    { label: "dotted", name: "run.1" },
    { label: "empty", name: "" },
    { label: "65-character", name: "x".repeat(65) },
  ])("refuses the $label run name and names the form it needs", ({ name }) => {
    expect(() => parseOutcome({ ...live, run: name })).toThrow(
      new IdeaError(
        `--run "${name}" must be 1 to 64 lowercase letters, digits and hyphens; name the shared run, such as run-2026-12-10.`,
      ),
    );
  });

  it.each([
    { label: "one-letter", name: "a" },
    { label: "digits-only", name: "2026" },
    { label: "64-character", name: "x".repeat(64) },
  ])("accepts the $label run name", ({ name }) => {
    expect(parseOutcome({ ...live, run: name })).toMatchObject({ run: name });
  });
});
