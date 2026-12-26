import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { CATALOG_PATH } from "./hostname-claims-tree.js";
import { productionRead } from "./production-read.js";
import type { Api } from "./manifest-source.js";

const REPO = "corekraft/kore";
const BASE = "base0";
const HEAD = "head1";
const MERGE = "merge0";
const VIEW = { baseSha: BASE, headSha: HEAD };

const FEATURES = "tools/kore/src/config/features.ts";
const GATE = "tools/harness/src/judge/gate.ts";
const LOCAL = "infra/environments/local/environment.yaml";
const PROD = "infra/environments/prod/environment.yaml";
const PROD_FLAGS = "infra/environments/prod/flags/undercurrent.json";
const FLAG = "undercurrent.cockpit-screen";

const ENVIRONMENTS_JQ = '.[] | select(.type == "dir") | .name';
const ENVIRONMENT_FILE_JQ =
  '.[] | select(.type == "file" and .name == "environment.yaml") | .path';
const FLAGS_FOLDER_JQ =
  '.[] | select(.type == "dir" and .name == "flags") | .path';
const FLAG_FILES_JQ =
  '.[] | select(.type == "file" and (.name | endswith(".json"))) | .path';

type Reply = string | Error;

const raw = (path: string, ref: string) =>
  `repos/${REPO}/contents/${path}?ref=${ref}`;

const listed = (dir: string, ref: string, jq: string) =>
  `${raw(dir, ref)} ${jq}`;

const NOT_FOUND = new Error("gh api failed: HTTP 404: Not Found");

function fakeApi(replies: Record<string, Reply>) {
  return vi.fn<Api>(async (args: readonly string[]) => {
    if (args.some((arg) => arg.includes("/compare/"))) {
      return `${MERGE}\n`;
    }
    const endpoint = args.find((arg) => arg.startsWith("repos/")) ?? "";
    const jq = args.includes("--jq")
      ? args[args.indexOf("--jq") + 1]
      : undefined;
    const reply = replies[jq === undefined ? endpoint : `${endpoint} ${jq}`];
    if (reply === undefined) {
      throw NOT_FOUND;
    }
    if (reply instanceof Error) {
      throw reply;
    }
    return reply;
  });
}

const LOCAL_TEXT = JSON.stringify({ name: "local", features: {} });
const PROD_TEXT = JSON.stringify({
  name: "prod",
  production: true,
  features: { gateway: false },
});
const FLAGS_TEXT = JSON.stringify({ flags: { [FLAG]: false } });
const FEATURES_TEXT = 'export const COCKPIT = "undercurrent.cockpit-screen";\n';

function world(extra: Record<string, Reply> = {}): Record<string, Reply> {
  return {
    [listed("infra/environments", MERGE, ENVIRONMENTS_JQ)]: "local\nprod\n",
    [listed("infra/environments/local", MERGE, ENVIRONMENT_FILE_JQ)]:
      `${LOCAL}\n`,
    [listed("infra/environments/prod", MERGE, ENVIRONMENT_FILE_JQ)]:
      `${PROD}\n`,
    [listed("infra/environments/local", MERGE, FLAGS_FOLDER_JQ)]: "",
    [listed("infra/environments/prod", MERGE, FLAGS_FOLDER_JQ)]:
      "infra/environments/prod/flags\n",
    [listed("infra/environments/prod/flags", MERGE, FLAG_FILES_JQ)]:
      `${PROD_FLAGS}\n`,
    [raw(PROD_FLAGS, MERGE)]: FLAGS_TEXT,
    [raw(LOCAL, MERGE)]: LOCAL_TEXT,
    [raw(PROD, MERGE)]: PROD_TEXT,
    [raw(FEATURES, MERGE)]: FEATURES_TEXT,
    [raw(GATE, MERGE)]: "gate before",
    [raw(GATE, HEAD)]: "gate after",
    ...extra,
  };
}

const changed = (
  path: string,
  status: ChangedFile["status"] = "modified",
): ChangedFile =>
  ({
    path,
    previousPath: path,
    status,
    deleted: false,
  }) as ChangedFile;

const callsTo = (api: Api & { mock: { calls: unknown[][] } }, text: string) =>
  api.mock.calls.filter((call) =>
    (call[0] as string[]).some((arg) => arg.includes(text)),
  );

describe("productionRead reads nothing for a pattern that is neither feature-flagged nor none", () => {
  it("returns empty sources and makes no call for dark-launched", async () => {
    const api = fakeApi(world());
    const read = await productionRead("dark-launched", api, REPO, VIEW, [
      changed(GATE),
    ]);
    expect(read).toEqual({
      overlays: [],
      constants: [],
      unreadable: [],
      gates: { before: new Map(), after: new Map() },
    });
    expect(api).not.toHaveBeenCalled();
  });
});

describe("productionRead for none reads the overlays and the flag constants, and no app flags or gates", () => {
  it("returns each overlay's own features, with the app flags of its flags folder left out", async () => {
    const api = fakeApi(world());
    const read = await productionRead("none", api, REPO, VIEW, []);
    expect(read.overlays).toEqual([
      { environment: "local", features: {}, production: false },
      { environment: "prod", features: { gateway: false }, production: true },
    ]);
    expect(read.constants).toEqual([{ name: "COCKPIT", flag: FLAG }]);
    expect(read.unreadable).toEqual([]);
    expect(callsTo(api, "/flags")).toEqual([]);
  });

  it("returns no gate text, even when the change edits a gate file", async () => {
    const read = await productionRead("none", fakeApi(world()), REPO, VIEW, [
      changed(GATE),
    ]);
    expect(read.gates?.before.size).toBe(0);
    expect(read.gates?.after.size).toBe(0);
  });
});

describe("productionRead for feature-flagged reads the app flags and the gate texts", () => {
  it("merges each overlay's app flags into its features", async () => {
    const read = await productionRead(
      "feature-flagged",
      fakeApi(world()),
      REPO,
      VIEW,
      [],
    );
    expect(read.overlays).toEqual([
      { environment: "local", features: {}, production: false },
      {
        environment: "prod",
        features: { gateway: false, [FLAG]: false },
        production: true,
      },
    ]);
  });

  it("reads a changed gate file at the merge base and at the head", async () => {
    const read = await productionRead(
      "feature-flagged",
      fakeApi(world()),
      REPO,
      VIEW,
      [changed(GATE)],
    );
    expect(read.gates?.before.get(GATE)).toBe("gate before");
    expect(read.gates?.after.get(GATE)).toBe("gate after");
  });

  it("does not read a gate file that the change adds", async () => {
    const read = await productionRead(
      "feature-flagged",
      fakeApi(world()),
      REPO,
      VIEW,
      [changed(GATE, "added")],
    );
    expect(read.gates?.before.has(GATE)).toBe(false);
    expect(read.gates?.after.has(GATE)).toBe(false);
  });

  it("leaves a changed gate file out of the head side when it is missing at the head", async () => {
    const read = await productionRead(
      "feature-flagged",
      fakeApi(world({ [raw(GATE, HEAD)]: NOT_FOUND })),
      REPO,
      VIEW,
      [changed(GATE)],
    );
    expect(read.gates?.before.get(GATE)).toBe("gate before");
    expect(read.gates?.after.has(GATE)).toBe(false);
  });

  it("rejects with the head read's cause when a gate file fails for a reason other than not found", async () => {
    const api = fakeApi(
      world({ [raw(GATE, HEAD)]: new Error("HTTP 500: server error") }),
    );
    await expect(
      productionRead("feature-flagged", api, REPO, VIEW, [changed(GATE)]),
    ).rejects.toThrow("HTTP 500: server error");
  });
});

describe("productionRead reports what it cannot read, and where the caller sees it", () => {
  it("names the features file as unreadable, and reads no flag constants, when it is missing at the merge base", async () => {
    const read = await productionRead(
      "feature-flagged",
      fakeApi(world({ [raw(FEATURES, MERGE)]: NOT_FOUND })),
      REPO,
      VIEW,
      [],
    );
    expect(read.unreadable).toEqual([FEATURES]);
    expect(read.constants).toEqual([]);
  });

  it("reads the flag constants of the features file when it is readable", async () => {
    const read = await productionRead(
      "feature-flagged",
      fakeApi(world()),
      REPO,
      VIEW,
      [],
    );
    expect(read.unreadable).toEqual([]);
    expect(read.constants).toEqual([{ name: "COCKPIT", flag: FLAG }]);
  });

  it("gives an overlay that is not JSON null features, so its flags are unknown", async () => {
    const read = await productionRead(
      "none",
      fakeApi(world({ [raw(LOCAL, MERGE)]: "features: [" })),
      REPO,
      VIEW,
      [],
    );
    expect(read.overlays.find((o) => o.environment === "local")?.features).toBe(
      null,
    );
  });

  it("rejects, naming the flags file, when it is not a JSON object of boolean flags", async () => {
    const api = fakeApi(
      world({ [raw(PROD_FLAGS, MERGE)]: '{"flags":{"x":"yes"}}' }),
    );
    await expect(
      productionRead("feature-flagged", api, REPO, VIEW, []),
    ).rejects.toThrow(
      `${PROD_FLAGS} must be a JSON object whose flags key maps each flag name to true or false`,
    );
  });

  it("rejects when a listed overlay cannot be read at the merge base", async () => {
    const api = fakeApi(world({ [raw(PROD, MERGE)]: NOT_FOUND }));
    await expect(productionRead("none", api, REPO, VIEW, [])).rejects.toThrow(
      "HTTP 404: Not Found",
    );
  });
});

describe("productionRead adds the overlay-edit sources when the local overlay turns overlay layers on", () => {
  it("reads the catalog and each changed overlay at the merge base", async () => {
    const LAYERS = "judge-overlay-layers";
    const catalog = "components: []\n";
    const api = fakeApi(
      world({
        [raw(LOCAL, MERGE)]: JSON.stringify({
          name: "local",
          features: { [LAYERS]: true },
        }),
        [raw(CATALOG_PATH, MERGE)]: catalog,
      }),
    );
    const read = await productionRead("feature-flagged", api, REPO, VIEW, [
      changed(PROD),
    ]);
    expect(read.gates?.overlayEdit?.catalog).toBe(catalog);
    expect(read.gates?.overlayEdit?.befores.get(PROD)).toBe(PROD_TEXT);
  });
});
