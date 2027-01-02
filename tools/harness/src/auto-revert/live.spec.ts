import { describe, expect, it, vi } from "vitest";
import { LiveChange, type ProdFlagsReader } from "./live.js";

function readerOf(flagsByApp: Record<string, Record<string, boolean>>) {
  return vi.fn<ProdFlagsReader>(async (app) => flagsByApp[app]);
}

const PROD_FILE = "infra/environments/prod/environment.yaml";
const APP_FILE = "apps/undercurrent/src/main.ts";
const OFF_FLAGS = { "undercurrent.cockpit-screen": false };
const NO_FLAGS: string[] = [];

describe("the live check for named flags", () => {
  it("calls a change of the production layer live", async () => {
    const check = new LiveChange(readerOf({}));

    const verdict = await check.isLive([PROD_FILE], NO_FLAGS);

    expect(verdict.live).toBe(true);
  });

  it.each([
    "apps/undercurrent/src/cockpit.ts",
    "apps/undercurrent/src/cockpit.tsx",
    "apps/undercurrent/src/cockpit.js",
    "apps/undercurrent/src/cockpit.jsx",
    "apps/undercurrent/src/main/kotlin/Cockpit.kt",
    "apps/undercurrent/src/main/java/Cockpit.java",
  ])(
    "calls a source file %s not live when its named flag is off in prod",
    async (path) => {
      const check = new LiveChange(
        readerOf({
          undercurrent: { ...OFF_FLAGS, "undercurrent.registration": false },
        }),
      );

      const verdict = await check.isLive([path], ["undercurrent.registration"]);

      expect(verdict.live).toBe(false);
    },
  );

  it("calls an app change not live when every flag it names is off in prod", async () => {
    const check = new LiveChange(
      readerOf({
        undercurrent: { ...OFF_FLAGS, "undercurrent.registration": false },
      }),
    );

    const verdict = await check.isLive(
      [APP_FILE],
      ["undercurrent.registration"],
    );

    expect(verdict.live).toBe(false);
  });

  it("calls a source file below a nested src folder not live when its named flag is off", async () => {
    const check = new LiveChange(
      readerOf({
        undercurrent: { ...OFF_FLAGS, "undercurrent.registration": false },
      }),
    );

    const verdict = await check.isLive(
      ["apps/undercurrent/frontend/src/cockpit.tsx"],
      ["undercurrent.registration"],
    );

    expect(verdict.live).toBe(false);
  });

  it("calls an app change live when a flag it names is on in prod", async () => {
    const check = new LiveChange(
      readerOf({
        undercurrent: { ...OFF_FLAGS, "undercurrent.registration": true },
      }),
    );

    const verdict = await check.isLive(
      [APP_FILE],
      ["undercurrent.registration"],
    );

    expect(verdict.live).toBe(true);
    expect(verdict.reason).toContain("undercurrent.registration");
  });
});

describe("the live check for app files no runtime flag holds", () => {
  it.each([
    "apps/undercurrent/flags.yaml",
    "apps/undercurrent/migrations/0007-add-column.sql",
    "apps/undercurrent/charts/undercurrent/values.yaml",
    "apps/undercurrent/db/migration/0007-add-column.sql",
    "apps/undercurrent/src/db/migration/0008-backfill.ts",
    "apps/undercurrent/frontend/Dockerfile",
    "apps/undercurrent/images.json",
    "apps/undercurrent/src/main/resources/application.yml",
    "apps/undercurrent/src/styles/cockpit.css",
    "apps/undercurrent/src/main/kotlin/dev/kore/bff/migration/Migrate.kt",
  ])(
    "calls a change of %s live when every flag of the app is off in prod",
    async (path) => {
      const check = new LiveChange(readerOf({ undercurrent: OFF_FLAGS }));

      const verdict = await check.isLive(
        [path],
        ["undercurrent.cockpit-screen"],
      );

      expect(verdict.live).toBe(true);
      expect(verdict.reason).toContain(path);
    },
  );
});

describe("the live check for app changes it cannot settle", () => {
  it("calls an app change live when it names no flag, even with every prod flag off", async () => {
    const check = new LiveChange(readerOf({ undercurrent: OFF_FLAGS }));

    const verdict = await check.isLive([APP_FILE], NO_FLAGS);

    expect(verdict.live).toBe(true);
    expect(verdict.reason).toContain("undercurrent");
  });

  it("calls an app change live when a flag it names has no prod value", async () => {
    const check = new LiveChange(readerOf({ undercurrent: OFF_FLAGS }));

    const verdict = await check.isLive(
      [APP_FILE],
      ["undercurrent.unknown-flag"],
    );

    expect(verdict.live).toBe(true);
    expect(verdict.reason).toContain("undercurrent.unknown-flag");
  });

  it("calls an app change live and names the app when its prod flags cannot be read", async () => {
    const check = new LiveChange(readerOf({}));

    const verdict = await check.isLive(
      [APP_FILE],
      ["undercurrent.registration"],
    );

    expect(verdict.live).toBe(true);
    expect(verdict.reason).toContain("undercurrent");
  });
});

describe("the live check for other paths", () => {
  it("calls a change outside the production layer and the app folders live", async () => {
    const check = new LiveChange(readerOf({}));

    const verdict = await check.isLive(
      ["infra/charts/golden-path-workload/values.yaml"],
      NO_FLAGS,
    );

    expect(verdict.live).toBe(true);
  });

  it("calls a change with no path live, because no path proves it is not", async () => {
    const check = new LiveChange(readerOf({}));

    const verdict = await check.isLive([], NO_FLAGS);

    expect(verdict.live).toBe(true);
  });

  it("calls a mixed change live when one of its paths is live", async () => {
    const check = new LiveChange(readerOf({ undercurrent: OFF_FLAGS }));

    const verdict = await check.isLive(
      [APP_FILE, PROD_FILE],
      ["undercurrent.cockpit-screen"],
    );

    expect(verdict.live).toBe(true);
  });

  it("reads the prod flags of an app once for all its paths", async () => {
    const reader = readerOf({ undercurrent: OFF_FLAGS });
    const check = new LiveChange(reader);

    await check.isLive(
      [APP_FILE, "apps/undercurrent/src/cockpit.ts"],
      ["undercurrent.cockpit-screen"],
    );

    expect(reader).toHaveBeenCalledTimes(1);
    expect(reader).toHaveBeenCalledWith("undercurrent");
  });
});
