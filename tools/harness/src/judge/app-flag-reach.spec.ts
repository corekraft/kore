import { describe, expect, it, vi } from "vitest";
import { readAppFlags, REFUSAL } from "./app-flag-declarations.js";
import type { ChangedFile } from "./diff.js";
import { appFlagChanges } from "./feature-flags.js";
import { fileAt } from "./hostname-claims-tree.js";
import { mergeBaseOf } from "./manifest-source.js";
import { add, file } from "./tooling.fixtures.js";

vi.mock("./feature-flags.js");
vi.mock("./hostname-claims-tree.js");
vi.mock("./manifest-source.js");

const FLAG = "undercurrent.cockpit-product-card";

const HELD = "the owner's hold all stands";

const turnOn = (app: string, environment = "nonprod") =>
  file(`infra/environments/${environment}/flags/${app}.json`, [
    [add(JSON.stringify({ flags: { [FLAG]: true } }))],
  ]);

const releaseAndFlags = (app: string, ...flags: string[]) => ({
  [`infra/environments/nonprod/services/${app}.release.json@merge`]: `{"spec":{"commit":"${app}-commit"}}`,
  [`infra/environments/prod/services/${app}.release.json@merge`]: `{"spec":{"commit":"${app}-commit"}}`,
  [`apps/${app}/flags.yaml@${app}-commit`]: JSON.stringify({
    flags: flags.map((name) => ({ name, default: false })),
  }),
});

const TEXTS: Record<string, string> = {
  ...releaseAndFlags("undercurrent", FLAG),
  ...releaseAndFlags("ledger"),
};

const reading = (
  files: ChangedFile[],
  stop?: () => Promise<string>,
  features: Record<string, unknown> = {},
) => {
  vi.mocked(mergeBaseOf).mockResolvedValue("merge");
  vi.mocked(fileAt).mockImplementation(
    async (_api, _repo, path, sha) => TEXTS[`${path}@${sha}`],
  );
  vi.mocked(appFlagChanges).mockImplementation(([changed]) =>
    changed?.added.length
      ? [{ flag: FLAG, environment: "nonprod", value: true }]
      : [],
  );
  return readAppFlags({
    api: vi.fn(),
    repo: "r",
    baseSha: "base",
    headSha: "head",
    files,
    overlays: [{ environment: "prod", features }],
    stop,
  });
};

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

  it("refuses a nonprod turn-on in a flag file that the diff moved there from outside the nonprod flag files", async () => {
    const moved = {
      ...turnOn("undercurrent"),
      previousPath: "infra/environments/prod/flags/undercurrent.json",
    };
    expect(await reading([moved])).toEqual(refusedFor(REFUSAL.diffHoldsMore));
  });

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

  it.each([
    ["covers nonprod only", "vps", {}],
    ["prod has it on", "nonprod", { [FLAG]: true }],
  ])(
    "says that %s, and names the activation entry as the next step, in %s",
    async (cause, environment, prod) => {
      const files = [turnOn("undercurrent", environment)];
      const { refused } = await reading(files, undefined, prod);
      expect(refused[0]?.reason).toContain(cause);
      expect(refused[0]?.reason).toContain("entry to infra/activations.yaml");
    },
  );
});
