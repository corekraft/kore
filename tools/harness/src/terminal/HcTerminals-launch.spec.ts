import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { HcTerminals } from "./HcTerminals.js";
import { ok, scripted } from "./hc-terminals-support.js";

vi.mock("./hc-version.js", () => ({
  checkHcVersion: vi.fn(async () => undefined),
}));

const unused = { lines: vi.fn() };

function hc(runner: Runner): HcTerminals {
  return new HcTerminals({ runner, env: {}, lines: unused });
}

describe("HcTerminals: the launch of a terminal", () => {
  it("keeps the launch argv that hc reports for a terminal, so a stop can record it", async () => {
    const launch = ["env", "KORE_ROLE=lead", "claude", "--agent", "lead"];
    const runner = scripted(
      ok(
        JSON.stringify({
          address: "t2",
          state: "live",
          cwd: "/w",
          argv: launch,
        }),
      ),
    );

    expect(await hc(runner).get("t2")).toEqual({
      id: "t2",
      state: "live",
      labels: {},
      cwd: "/w",
      argv: launch,
    });
  });

  it("leaves the argv out when hc reports a launch that is not a list of strings", async () => {
    const runner = scripted(
      ok(
        JSON.stringify({
          address: "t2",
          state: "live",
          cwd: "/w",
          argv: ["claude", 3],
        }),
      ),
    );

    expect(await hc(runner).get("t2")).toEqual({
      id: "t2",
      state: "live",
      labels: {},
      cwd: "/w",
    });
  });
});
