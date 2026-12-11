import { describe, expect, it, vi } from "vitest";
import { activeReleaseRun } from "./release-gather.js";

vi.mock("./hostname-claims-tree.js");
vi.mock("./release-proof.js");

const REPO = "corekraft/kore";
const RUNS = `repos/${REPO}/actions/workflows/release.yaml/runs?branch=main&per_page=100`;

const apiOf = (runs: readonly { status: string; url: string }[]) =>
  vi.fn((args: readonly string[]) =>
    args[1] === RUNS
      ? Promise.resolve(JSON.stringify(runs))
      : Promise.reject(new Error(`no answer for ${args.join(" ")}`)),
  );

const done = { status: "completed", url: "u1" };

describe("the active release run", () => {
  it.each(["queued", "in_progress", "waiting", "pending", "requested"])(
    "is a release.yaml run on main with the status %s",
    async (status) => {
      const api = apiOf([done, { status, url: "u2" }]);

      expect(await activeReleaseRun(api, REPO)).toEqual({ status, url: "u2" });
    },
  );

  it("is absent when every run is completed", async () => {
    expect(await activeReleaseRun(apiOf([done]), REPO)).toBeUndefined();
  });
});
