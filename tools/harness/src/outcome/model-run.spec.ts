import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseOutcome } from "./model.js";
import { parseRun } from "./run.js";

vi.mock("../flag/index.js");
vi.mock("./run.js");

const live = {
  kind: "verification",
  source: "live-run",
  result: "confirmed",
  evidence: "kore local up p50 41s before, 29s after",
  summary: "Up time fell from 41s to 29s.",
  flag: "ingress-agentgateway",
  environment: "local",
};

beforeEach(() => {
  vi.mocked(parseRun).mockReturnValue({});
});

describe("parseOutcome hands --run to parseRun", () => {
  it("passes the kind, source, flag and run it was given to parseRun", () => {
    parseOutcome({ ...live, run: "run-2026-12-10" });
    expect(parseRun).toHaveBeenCalledWith(
      "verification",
      "live-run",
      "ingress-agentgateway",
      "run-2026-12-10",
    );
  });

  it("carries the run that parseRun returns", () => {
    vi.mocked(parseRun).mockReturnValue({ run: "run-2026-12-10" });
    expect(parseOutcome({ ...live, run: "run-2026-12-10" })).toMatchObject({
      run: "run-2026-12-10",
    });
  });

  it("carries no run field when parseRun returns none", () => {
    expect(parseOutcome(live)).not.toHaveProperty("run");
  });
});
