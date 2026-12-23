import { describe, expect, it } from "vitest";
import { readAppFlags, REFUSAL } from "./app-flag-declarations.js";
import type { ChangedFile } from "./diff.js";
import type { Api } from "./manifest-source.js";
import { add, file } from "./tooling.fixtures.js";

const FLAG = "undercurrent.cockpit-product-card";

const HELD = "the owner's hold all stands";

const turnOn = (app: string, environment = "nonprod") =>
  file(`infra/environments/${environment}/flags/${app}.json`, [
    [add(JSON.stringify({ flags: { [FLAG]: true } }))],
  ]);

const releaseAndFlags = (app: string, ...flags: string[]) => ({
  [`repos/r/contents/infra/environments/nonprod/services/${app}.release.json?ref=merge`]: `{"spec":{"commit":"${app}-commit"}}`,
  [`repos/r/contents/infra/environments/prod/services/${app}.release.json?ref=merge`]: `{"spec":{"commit":"${app}-commit"}}`,
  [`repos/r/contents/apps/${app}/flags.yaml?ref=${app}-commit`]: JSON.stringify(
    {
      flags: flags.map((name) => ({ name, default: false })),
    },
  ),
});

const ROUTES: Record<string, string> = {
  "repos/r/compare/base...head": "merge",
  ...releaseAndFlags("undercurrent", FLAG),
  ...releaseAndFlags("ledger"),
};

const api: Api = async (args) => {
  const path = args.find((arg) => arg.startsWith("repos/")) ?? "";
  const text = ROUTES[path];
  if (text === undefined) {
    throw new Error(`HTTP 404: Not Found (${path})`);
  }
  return text;
};

const reading = (files: ChangedFile[], stop?: () => Promise<string>) =>
  readAppFlags({
    api,
    repo: "r",
    baseSha: "base",
    headSha: "head",
    files,
    overlays: [{ environment: "prod", features: {} }],
    stop,
  });

const refusedFor = (reason: string) => ({
  off: [],
  refused: [{ flag: FLAG, environment: "nonprod", reason }],
});

describe("readAppFlags counts nothing off that reaches past the app's flag file", () => {
  it.each([
    "infra/environments/prod/flags/undercurrent.json",
    "infra/environments/nonprod/environment.yaml",
    "infra/environments/nonprod/services/undercurrent.release.json",
    "apps/undercurrent/bff/src/main/kotlin/Cockpit.kt",
  ])(
    "refuses a nonprod turn-on when the diff also changes %s",
    async (path) => {
      expect(await reading([turnOn("undercurrent"), file(path)])).toEqual(
        refusedFor(REFUSAL.diffHoldsMore),
      );
    },
  );

  it("refuses a nonprod turn-on while the owner's stop stands, and gives the stop's reason", async () => {
    expect(await reading([turnOn("undercurrent")], async () => HELD)).toEqual(
      refusedFor(HELD),
    );
  });

  it.each([
    ["one app's flag file", ["ledger"]],
    ["a second app's flag file", ["undercurrent", "ledger"]],
  ])(
    "counts nothing off and names the app that does not declare the flag, for %s",
    async (_, apps) => {
      expect(await reading(apps.map((app) => turnOn(app)))).toEqual(
        refusedFor(expect.stringContaining("ledger's flags.yaml")),
      );
    },
  );

  it("says that the exception covers nonprod only, for a turn-on in another environment", async () => {
    expect(await reading([turnOn("undercurrent", "vps")])).toEqual({
      off: [],
      refused: [
        {
          flag: FLAG,
          environment: "vps",
          reason: expect.stringContaining("covers nonprod only"),
        },
      ],
    });
  });
});
