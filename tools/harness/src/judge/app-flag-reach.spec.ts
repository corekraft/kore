import { describe, expect, it, vi } from "vitest";
import { readAppFlags } from "./app-flag-declarations.js";
import type { ChangedFile } from "./diff.js";
import { appFlagChanges } from "./feature-flags.js";
import { fileAt } from "./hostname-claims-tree.js";
import { mergeBaseOf } from "./manifest-source.js";
import { add, file } from "./tooling.fixtures.js";

vi.mock("./feature-flags.js");
vi.mock("./hostname-claims-tree.js");
vi.mock("./manifest-source.js");

const FLAG = "undercurrent.cockpit-product-card";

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
  });
};

const refusedFor = (reason: string) => ({
  off: [],
  refused: [{ flag: FLAG, environment: "nonprod", reason }],
});

describe("readAppFlags refuses only what the app's declaration and prod's value say", () => {
  it("reads a turn-on the same beside its activation entry", async () => {
    const files = [turnOn("undercurrent"), file("infra/activations.yaml")];
    expect(await reading(files)).toEqual({
      off: [{ flag: FLAG, environment: "nonprod" }],
      refused: [],
    });
  });

  it("reads no turn-on outside nonprod", async () => {
    expect(await reading([turnOn("undercurrent", "prod")])).toEqual({
      off: [],
      refused: [],
    });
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

  it("says that prod has the flag on, and to take the turn-on out", async () => {
    expect(await reading([turnOn("undercurrent")], { [FLAG]: true })).toEqual(
      refusedFor("prod has it on. Take the turn-on out of this pull request"),
    );
  });
});
