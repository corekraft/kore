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
  texts = TEXTS,
) => {
  vi.mocked(mergeBaseOf).mockResolvedValue("merge");
  vi.mocked(fileAt).mockImplementation(
    async (_api, _repo, path, sha) => texts[`${path}@${sha}`],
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
  refused: [
    expect.objectContaining({ flag: FLAG, environment: "nonprod", reason }),
  ],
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
});

describe("readAppFlags gives the next step with a refusal", () => {
  it.each([
    ["covers nonprod only", "local", {}],
    ["covers nonprod only", "vps", {}],
    ["covers nonprod only", "prod", {}],
  ])(
    "says that %s, and names the activation entry as the next step, in %s",
    async (cause, environment, prod) => {
      const files = [turnOn("undercurrent", environment)];
      const { refused } = await reading(files, undefined, prod);
      expect(refused[0]?.reason).toContain(cause);
      expect(refused[0]?.reason).toContain("entry to infra/activations.yaml");
    },
  );

  it("says that prod has the flag on, and to take the turn-on out", async () => {
    const prod = { [FLAG]: true };
    expect(await reading([turnOn("undercurrent")], undefined, prod)).toEqual(
      refusedFor("prod has it on. Take the turn-on out of this pull request"),
    );
  });
});

const PROD_RELEASE =
  "infra/environments/prod/services/undercurrent.release.json@merge";

const notInProd = (
  nonprodEntry: object = { name: FLAG, default: false },
  prodFlags: string | null = `{"flags":[]}`,
): Record<string, string> => ({
  ...TEXTS,
  "apps/undercurrent/flags.yaml@undercurrent-commit": JSON.stringify({
    flags: [nonprodEntry],
  }),
  [PROD_RELEASE]: `{"spec":{"commit":"older-commit"}}`,
  ...(prodFlags === null
    ? {}
    : { "apps/undercurrent/flags.yaml@older-commit": prodFlags }),
});

const readNotInProd = (texts: Record<string, string>, prod = {}) =>
  reading([turnOn("undercurrent")], undefined, prod, texts);

describe("readAppFlags counts a flag off in prod that prod's released app does not declare", () => {
  it("counts it off when nonprod declares it with the default false", async () => {
    expect(await readNotInProd(notInProd())).toEqual({
      off: [{ flag: FLAG, environment: "nonprod" }],
      refused: [],
    });
  });

  it("refuses it when the prod overlay, which holds the prod flag files, has it on", async () => {
    expect(await readNotInProd(notInProd(), { [FLAG]: true })).toEqual(
      refusedFor(REFUSAL.prodOn),
    );
  });

  it.each([
    ["true", { name: FLAG, default: true }],
    ["missing", { name: FLAG }],
    ["not a boolean", { name: FLAG, default: "false" }],
  ])("refuses it when its default in nonprod is %s", async (_, entry) => {
    expect(await readNotInProd(notInProd(entry))).toEqual(
      refusedFor(
        "prod's release of undercurrent does not declare it, and undercurrent's flags.yaml at nonprod's release commit does not give it the default false. Declare it there with the default false, release the app to nonprod, then rerun this turn-on",
      ),
    );
  });

  it.each([
    ["flags.yaml is missing", notInProd(undefined, null)],
    ["flags.yaml is not JSON", notInProd(undefined, "{")],
    [
      "flags.yaml holds an entry with no name",
      notInProd(undefined, `{"flags":[{"default":false}]}`),
    ],
    ["release file is unreadable", { ...notInProd(), [PROD_RELEASE]: "{" }],
  ])("refuses it when prod's %s", async (_, texts) => {
    expect(await readNotInProd(texts)).toEqual(
      refusedFor(REFUSAL.prodUnreadable),
    );
  });
});
