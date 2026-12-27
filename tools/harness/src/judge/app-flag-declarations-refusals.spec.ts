import { describe, expect, it, vi } from "vitest";
import { readAppFlags, REFUSAL } from "./app-flag-declarations.js";
import type { BaseOverlay } from "./hints.js";
import type { Api } from "./manifest-source.js";
import { add, file } from "./tooling.fixtures.js";

const REPO = "corekraft/kore";
const HEAD = "head-sha";
const BASE = "base-sha";
const MERGE = "merge-sha";
const FLAG = "undercurrent.cockpit-product-card";
const OTHER = "undercurrent.cockpit-ledger";
const NONPROD_COMMIT = "nonprod-commit";
const PROD_COMMIT = "prod-commit";
const FLAGS_YAML = "apps/undercurrent/flags.yaml";
const NONPROD_FILE = "infra/environments/nonprod/flags/undercurrent.json";

const releaseOf = (commit: string) => JSON.stringify({ spec: { commit } });

const appFlags = (...entries: [string, boolean][]) =>
  JSON.stringify({
    service: "undercurrent",
    flags: entries.map(([name, value]) => ({ name, default: value })),
  });

const contents = (path: string, sha: string) =>
  `repos/${REPO}/contents/${path}?ref=${sha}`;

const ROUTES: Record<string, string> = {
  [`repos/${REPO}/compare/${BASE}...${HEAD}`]: `${MERGE}\n`,
  [contents(
    "infra/environments/nonprod/services/undercurrent.release.json",
    MERGE,
  )]: releaseOf(NONPROD_COMMIT),
  [contents(
    "infra/environments/prod/services/undercurrent.release.json",
    MERGE,
  )]: releaseOf(PROD_COMMIT),
  [contents(FLAGS_YAML, NONPROD_COMMIT)]: appFlags(
    [FLAG, false],
    [OTHER, false],
  ),
  [contents(FLAGS_YAML, PROD_COMMIT)]: appFlags([FLAG, false], [OTHER, false]),
};

const apiWith = (routes: Record<string, string>): Api =>
  vi.fn(async (args: readonly string[]) => {
    const path = args.find((arg) => arg.startsWith("repos/")) ?? "";
    const text = routes[path];
    if (text === undefined) {
      throw new Error(`HTTP 404: Not Found (${path})`);
    }
    return text;
  });

const turnOn = (environment: string, flag = FLAG) =>
  file(`infra/environments/${environment}/flags/undercurrent.json`, [
    [add(JSON.stringify({ flags: { [flag]: true } }))],
  ]);

const PROD_OFF: BaseOverlay[] = [{ environment: "prod", features: {} }];

const reading = (
  files: ReturnType<typeof turnOn>[],
  overlays: BaseOverlay[] = PROD_OFF,
  routes = ROUTES,
) =>
  readAppFlags({
    api: apiWith(routes),
    repo: REPO,
    baseSha: BASE,
    headSha: HEAD,
    files,
    overlays,
  });

describe("readAppFlags says why a turned-on flag that the app declares is not counted off", () => {
  it("refuses a declared flag that prod has on, and says prod has it on", async () => {
    const result = await reading(
      [turnOn("nonprod")],
      [{ environment: "prod", features: { [FLAG]: true } }],
    );
    expect(result.refused).toEqual([
      {
        flag: FLAG,
        environment: "nonprod",
        reason: REFUSAL.prodOn,
        form: "prodOn",
        file: NONPROD_FILE,
      },
    ]);
  });

  it("refuses a flag when the environment's release file cannot be read at the merge base", async () => {
    const routes = { ...ROUTES };
    delete routes[
      contents(
        "infra/environments/nonprod/services/undercurrent.release.json",
        MERGE,
      )
    ];
    const result = await reading([turnOn("nonprod")], PROD_OFF, routes);
    expect(result.refused).toEqual([
      {
        flag: FLAG,
        environment: "nonprod",
        reason: REFUSAL.declaredUnreadable,
        form: "declaredUnreadable",
        file: NONPROD_FILE,
      },
    ]);
  });

  it("refuses a flag when prod's value cannot be read at the merge base", async () => {
    const routes = { ...ROUTES };
    delete routes[
      contents(
        "infra/environments/prod/services/undercurrent.release.json",
        MERGE,
      )
    ];
    const result = await reading([turnOn("nonprod")], PROD_OFF, routes);
    expect(result.refused).toEqual([
      {
        flag: FLAG,
        environment: "nonprod",
        reason: REFUSAL.prodUnreadable,
        form: "prodUnreadable",
        file: NONPROD_FILE,
      },
    ]);
  });

  it("refuses each flag when the prod overlay's features cannot be read, and says so", async () => {
    const result = await reading(
      [turnOn("nonprod")],
      [{ environment: "prod", features: null }],
    );
    expect(result.refused).toEqual([
      {
        flag: FLAG,
        environment: "nonprod",
        reason: REFUSAL.prodOverlayUnreadable,
        form: "prodOverlayUnreadable",
        file: NONPROD_FILE,
      },
    ]);
  });
});
