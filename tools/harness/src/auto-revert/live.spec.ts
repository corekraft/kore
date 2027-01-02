import { describe, expect, it, vi } from "vitest";
import { LiveChange, type ProdFlagsReader } from "./live.js";

function readerOf(flagsByApp: Record<string, Record<string, boolean>>) {
  return vi.fn<ProdFlagsReader>(async (app) => flagsByApp[app]);
}

const PROD_FILE = "infra/environments/prod/environment.yaml";
const OFF_FLAGS = { "undercurrent.cockpit-screen": false };

describe("the live check", () => {
  it("calls a change of the production layer live", async () => {
    const check = new LiveChange(readerOf({}));

    const verdict = await check.isLive([PROD_FILE]);

    expect(verdict.live).toBe(true);
  });

  it("calls an app change with every prod flag off not live", async () => {
    const check = new LiveChange(
      readerOf({
        undercurrent: { ...OFF_FLAGS, "undercurrent.registration": false },
      }),
    );

    const verdict = await check.isLive(["apps/undercurrent/src/main.ts"]);

    expect(verdict.live).toBe(false);
  });

  it("calls an app change live when one of its prod flags is on", async () => {
    const check = new LiveChange(
      readerOf({
        undercurrent: { ...OFF_FLAGS, "undercurrent.registration": true },
      }),
    );

    const verdict = await check.isLive(["apps/undercurrent/src/main.ts"]);

    expect(verdict.live).toBe(true);
    expect(verdict.reason).toContain("undercurrent.registration");
  });

  it("calls an app change live and names the app when its prod flags cannot be read", async () => {
    const check = new LiveChange(readerOf({}));

    const verdict = await check.isLive(["apps/undercurrent/src/main.ts"]);

    expect(verdict.live).toBe(true);
    expect(verdict.reason).toContain("undercurrent");
  });

  it("calls an app change with no prod flag value live", async () => {
    const check = new LiveChange(readerOf({ grants: {} }));

    const verdict = await check.isLive(["apps/grants/src/main.kt"]);

    expect(verdict.live).toBe(true);
  });

  it("calls a change outside the production layer and the app folders live", async () => {
    const check = new LiveChange(readerOf({}));

    const verdict = await check.isLive([
      "infra/charts/golden-path-workload/values.yaml",
    ]);

    expect(verdict.live).toBe(true);
  });

  it("calls a change with no path live, because no path proves it is not", async () => {
    const check = new LiveChange(readerOf({}));

    const verdict = await check.isLive([]);

    expect(verdict.live).toBe(true);
  });

  it("calls a mixed change live when one of its paths is live", async () => {
    const check = new LiveChange(readerOf({ undercurrent: OFF_FLAGS }));

    const verdict = await check.isLive([
      "apps/undercurrent/src/main.ts",
      PROD_FILE,
    ]);

    expect(verdict.live).toBe(true);
  });

  it("reads the prod flags of an app once for all its paths", async () => {
    const reader = readerOf({ undercurrent: OFF_FLAGS });
    const check = new LiveChange(reader);

    await check.isLive([
      "apps/undercurrent/src/main.ts",
      "apps/undercurrent/src/cockpit.ts",
    ]);

    expect(reader).toHaveBeenCalledTimes(1);
    expect(reader).toHaveBeenCalledWith("undercurrent");
  });
});
