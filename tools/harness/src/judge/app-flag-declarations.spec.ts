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

const apiWith = (
  routes: Record<string, string>,
): Api & ReturnType<typeof vi.fn> => {
  const api = vi.fn(async (args: readonly string[]) => {
    const path = args.find((arg) => arg.startsWith("repos/")) ?? "";
    const text = routes[path];
    if (text === undefined) {
      throw new Error(`HTTP 404: Not Found (${path})`);
    }
    return text;
  });
  return api as Api & ReturnType<typeof vi.fn>;
};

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

const read = async (
  files: ReturnType<typeof turnOn>[],
  overlays: BaseOverlay[] = PROD_OFF,
  routes = ROUTES,
) => (await reading(files, overlays, routes)).off;

describe("declaredOffInProd names each app flag that the app declares and prod leaves off", () => {
  it("names a turn-on in nonprod of a flag the app declares, when prod leaves it off", async () => {
    expect(await read([turnOn("nonprod")])).toEqual([
      { flag: FLAG, environment: "nonprod" },
    ]);
  });

  it("names no flag that the app does not declare", async () => {
    expect(
      await read([turnOn("nonprod", "undercurrent.not-declared")]),
    ).toEqual([]);
  });

  it("names no flag that prod has on in its overlay", async () => {
    expect(
      await read(
        [turnOn("nonprod")],
        [{ environment: "prod", features: { [FLAG]: true } }],
      ),
    ).toEqual([]);
  });

  it("counts a flag the app declares on by default as on in prod when prod names no value", async () => {
    const routes = {
      ...ROUTES,
      [contents(FLAGS_YAML, PROD_COMMIT)]: appFlags([FLAG, true]),
    };
    expect(await read([turnOn("nonprod")], PROD_OFF, routes)).toEqual([]);
  });

  it("names no flag turned on outside nonprod, even where that environment declares it", async () => {
    const routes = {
      ...ROUTES,
      [contents(
        "infra/environments/vps/services/undercurrent.release.json",
        MERGE,
      )]: releaseOf("vps-commit"),
      [contents(FLAGS_YAML, "vps-commit")]: appFlags([FLAG, false]),
    };
    expect(await read([turnOn("vps")], PROD_OFF, routes)).toEqual([]);
  });

  it("names no flag when there is no prod overlay, so prod's value cannot be read", async () => {
    expect(await read([turnOn("nonprod")], [])).toEqual([]);
  });

  it("names no flag when the prod overlay's features cannot be read (null), so prod's value cannot be read", async () => {
    expect(
      await read(
        [turnOn("nonprod")],
        [{ environment: "prod", features: null }],
      ),
    ).toEqual([]);
  });
});

describe("declaredOffInProd reads each environment's release file at the merge base", () => {
  it("names no flag when the environment has no release file at the merge base, so the refusal stays", async () => {
    const routes = { ...ROUTES };
    delete routes[
      contents(
        "infra/environments/nonprod/services/undercurrent.release.json",
        MERGE,
      )
    ];
    expect(await read([turnOn("nonprod")], PROD_OFF, routes)).toEqual([]);
  });

  it("reads the release files at the merge base, not at the base branch tip", async () => {
    const routes = {
      ...ROUTES,
      [contents(
        "infra/environments/nonprod/services/undercurrent.release.json",
        BASE,
      )]: releaseOf("tip-commit"),
      [contents(
        "infra/environments/prod/services/undercurrent.release.json",
        BASE,
      )]: releaseOf(PROD_COMMIT),
      [contents(FLAGS_YAML, "tip-commit")]: appFlags([FLAG, false]),
      [contents(FLAGS_YAML, NONPROD_COMMIT)]: appFlags([OTHER, false]),
    };
    expect(await read([turnOn("nonprod")], PROD_OFF, routes)).toEqual([]);
  });

  it("reads the release files at the merge base, so a release edit in the diff declares no flag", async () => {
    const routes = {
      ...ROUTES,
      [contents(
        "infra/environments/nonprod/services/undercurrent.release.json",
        HEAD,
      )]: releaseOf("pr-commit"),
      [contents(
        "infra/environments/prod/services/undercurrent.release.json",
        HEAD,
      )]: releaseOf(PROD_COMMIT),
      [contents(FLAGS_YAML, "pr-commit")]: appFlags([FLAG, false]),
      [contents(FLAGS_YAML, NONPROD_COMMIT)]: appFlags([OTHER, false]),
    };
    expect(await read([turnOn("nonprod")], PROD_OFF, routes)).toEqual([]);
  });

  it("reads nothing when the diff turns on no app flag", async () => {
    const api = apiWith(ROUTES);
    await readAppFlags({
      api,
      repo: REPO,
      baseSha: BASE,
      headSha: HEAD,
      files: [],
      overlays: PROD_OFF,
    });
    expect(api).not.toHaveBeenCalled();
  });
});

describe("readAppFlags says why a turned-on flag that the app declares is not counted off", () => {
  it("refuses a declared flag that prod has on, and says prod has it on", async () => {
    const result = await reading(
      [turnOn("nonprod")],
      [{ environment: "prod", features: { [FLAG]: true } }],
    );
    expect(result.refused).toEqual([
      { flag: FLAG, environment: "nonprod", reason: REFUSAL.prodOn },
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
      { flag: FLAG, environment: "nonprod", reason: REFUSAL.prodUnreadable },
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
      },
    ]);
  });
});

const flagsYaml = (...flags: unknown[]) =>
  JSON.stringify({ service: "undercurrent", flags });

describe("declaredOffInProd refuses a flag whose prod value it cannot read as a boolean", () => {
  it("refuses a flag that prod's flags.yaml does not list", async () => {
    const routes = {
      ...ROUTES,
      [contents(FLAGS_YAML, PROD_COMMIT)]: flagsYaml({
        name: OTHER,
        default: false,
      }),
    };
    expect(await read([turnOn("nonprod")], PROD_OFF, routes)).toEqual([]);
  });

  it("refuses a flag whose prod default is missing", async () => {
    const routes = {
      ...ROUTES,
      [contents(FLAGS_YAML, PROD_COMMIT)]: flagsYaml({ name: FLAG }),
    };
    expect(await read([turnOn("nonprod")], PROD_OFF, routes)).toEqual([]);
  });

  it("refuses a flag whose prod default is not a boolean", async () => {
    const routes = {
      ...ROUTES,
      [contents(FLAGS_YAML, PROD_COMMIT)]: flagsYaml({
        name: FLAG,
        default: "false",
      }),
    };
    expect(await read([turnOn("nonprod")], PROD_OFF, routes)).toEqual([]);
  });

  it("refuses a flag when prod's overlay value is not a boolean, even where prod's default is off", async () => {
    expect(
      await read(
        [turnOn("nonprod")],
        [{ environment: "prod", features: { [FLAG]: "false" } }],
      ),
    ).toEqual([]);
  });

  it("refuses a flag when prod's release file is missing at the merge base and prod's overlay names no value", async () => {
    const routes = { ...ROUTES };
    delete routes[
      contents(
        "infra/environments/prod/services/undercurrent.release.json",
        MERGE,
      )
    ];
    expect(await read([turnOn("nonprod")], PROD_OFF, routes)).toEqual([]);
  });

  it("refuses a flag when prod's flags.yaml is missing at the prod commit and prod's overlay names no value", async () => {
    const routes = { ...ROUTES };
    delete routes[contents(FLAGS_YAML, PROD_COMMIT)];
    expect(await read([turnOn("nonprod")], PROD_OFF, routes)).toEqual([]);
  });

  it("refuses a flag when prod's flags.yaml cannot be parsed at the prod commit and prod's overlay names no value", async () => {
    const routes = {
      ...ROUTES,
      [contents(FLAGS_YAML, PROD_COMMIT)]: "flags: [not json",
    };
    expect(await read([turnOn("nonprod")], PROD_OFF, routes)).toEqual([]);
  });
});

describe("readAppFlags counts nothing off that the diff can turn on past the flag file", () => {
  it.each([
    "infra/environments/prod/services/undercurrent.release.json",
    "infra/environments/prod/flags/undercurrent.json",
    "infra/environments/prod/environment.yaml",
  ])(
    "refuses a nonprod turn-on when the diff also changes %s",
    async (path) => {
      expect(await reading([turnOn("nonprod"), file(path)])).toEqual({
        off: [],
        refused: [
          {
            flag: FLAG,
            environment: "nonprod",
            reason: REFUSAL.diffChangesProd,
          },
        ],
      });
    },
  );

  it("does not count a flag that a second flag file turns on for an app that does not declare it", async () => {
    const second = file("infra/environments/nonprod/flags/ledger.json", [
      [add(JSON.stringify({ flags: { [FLAG]: true } }))],
    ]);
    const routes = {
      ...ROUTES,
      [contents(
        "infra/environments/nonprod/services/ledger.release.json",
        MERGE,
      )]: releaseOf(NONPROD_COMMIT),
      [contents("apps/ledger/flags.yaml", NONPROD_COMMIT)]: appFlags(),
    };
    expect(await read([turnOn("nonprod"), second], PROD_OFF, routes)).toEqual(
      [],
    );
  });
});
