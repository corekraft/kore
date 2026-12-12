import { describe, expect, it } from "vitest";
import { IdeaError } from "../idea/index.js";
import { parseRun } from "./run.js";

const REFUSAL =
  "--run names the shared run of a flag live run, so it needs --kind verification, --source live-run, --flag and --environment. Drop --run for any other outcome.";

describe("parseRun", () => {
  it("carries no run field when --run is not given", () => {
    expect(
      parseRun("verification", "live-run", "ingress-agentgateway", undefined),
    ).toEqual({});
  });

  it("carries the run name on a flag live run", () => {
    expect(
      parseRun(
        "verification",
        "live-run",
        "ingress-agentgateway",
        "run-2026-12-10",
      ),
    ).toEqual({
      run: "run-2026-12-10",
    });
  });
});

describe("parseRun refusals", () => {
  it.each([
    {
      label: "without a flag",
      flag: undefined,
      kind: "verification",
      source: "live-run",
    },
    {
      label: "from a journal source",
      flag: "ingress-agentgateway",
      kind: "verification",
      source: "journal",
    },
    {
      label: "as an experiment",
      flag: "ingress-agentgateway",
      kind: "experiment",
      source: "live-run",
    },
    {
      label: "from an owner waiver",
      flag: "ingress-agentgateway",
      kind: "verification",
      source: "owner-waiver",
    },
    {
      label: "as a release-gate clearance",
      flag: "ingress-agentgateway",
      kind: "verification",
      source: "release-gate-clearance",
    },
  ])(
    "refuses --run on an outcome that is not a flag live run ($label)",
    ({ flag, kind, source }) => {
      expect(() => parseRun(kind, source, flag, "run-1")).toThrow(
        new IdeaError(REFUSAL),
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
    expect(() =>
      parseRun("verification", "live-run", "ingress-agentgateway", name),
    ).toThrow(
      new IdeaError(
        `--run "${name}" must be 1 to 64 lowercase letters, digits and hyphens; name the shared run, such as run-2026-12-10.`,
      ),
    );
  });
});

describe("parseRun accepts run names", () => {
  it.each([
    { label: "one-letter", name: "a" },
    { label: "digits-only", name: "2026" },
    { label: "64-character", name: "x".repeat(64) },
  ])("accepts the $label run name", ({ name }) => {
    expect(
      parseRun("verification", "live-run", "ingress-agentgateway", name),
    ).toEqual({ run: name });
  });
});
