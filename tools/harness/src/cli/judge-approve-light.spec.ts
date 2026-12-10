import { describe, expect, it } from "vitest";
import { reportOf } from "./judge-command-support.js";
import { assertLightJudge } from "./judge-approve-light.js";

const LIGHT = reportOf({ light: true });
const SONNET = { KORE_MODEL: "claude-sonnet-5-5" };
const HAIKU = { KORE_MODEL: "claude-haiku-5-5" };

describe("assertLightJudge lets a light pull request through only from a judge on Sonnet", () => {
  it("lets a light pull request through from a judge on Sonnet", () => {
    expect(() => assertLightJudge(LIGHT, SONNET, 42)).not.toThrow();
  });

  it("refuses a light pull request from a judge on Haiku, and names the Sonnet spawn that fixes it", () => {
    expect(() => assertLightJudge(LIGHT, HAIKU, 42)).toThrow(
      "this pane runs on claude-haiku-5-5 (KORE_MODEL). Spawn the judge on Sonnet with `harness session spawn --role judge --name <name> --model claude-sonnet-5-5 --brief-file <file>`, then rerun `harness judge approve 42`",
    );
  });

  it("refuses a light pull request when KORE_MODEL is not set", () => {
    expect(() => assertLightJudge(LIGHT, {}, 42)).toThrow(
      "KORE_MODEL is not set, so this pane's model is unknown",
    );
  });

  it("lets a full pull request through whatever model the judge runs on", () => {
    expect(() =>
      assertLightJudge(reportOf({ light: false }), HAIKU, 42),
    ).not.toThrow();
  });
});
