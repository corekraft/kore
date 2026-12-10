import { beforeEach, describe, expect, it, vi } from "vitest";
import { harnessFlagConstantsOf } from "./flag-constants.js";
import { flagSources } from "./manifest-source.js";
import { add, ctx, file } from "./tooling.fixtures.js";

vi.mock("./overlay-features.js", () => ({ featuresOf: vi.fn(() => ({})) }));
vi.mock("./flag-constants.js", async (original) => ({
  ...(await original<typeof import("./flag-constants.js")>()),
  harnessFlagConstantsOf: vi.fn(),
}));

const REPO = "corekraft/kore";
const BASE = "1111111";
const HEAD = "2222222";
const MERGE_BASE = "3333333";
const FEATURES = "tools/kore/src/config/features.ts";

const NOT_FOUND = new Error("gh: Not Found (HTTP 404)");

function apiWith(texts: Record<string, string>, environments: string[]) {
  return vi.fn(async (args: readonly string[]) => {
    const joined = args.join(" ");
    if (joined.includes("/compare/")) {
      return `${MERGE_BASE}\n`;
    }
    if (joined.includes("contents/infra/environments?ref=")) {
      return environments.map((name) => `${name}\n`).join("");
    }
    const dir = /contents\/infra\/environments\/([^/?\s]+)\?ref=/.exec(
      joined,
    )?.[1];
    if (dir !== undefined) {
      return `infra/environments/${dir}/environment.yaml\n`;
    }
    const path = /contents\/([^?\s]+)\?ref=/.exec(joined)?.[1];
    if (path !== undefined && path in texts) {
      return texts[path] ?? "";
    }
    throw NOT_FOUND;
  });
}

const overlay = (features: string) => `{"name": "x", ${features}}`;

beforeEach(() => {
  vi.mocked(harnessFlagConstantsOf).mockReset().mockResolvedValue([]);
});

describe("flagSources names a flag source it cannot read", () => {
  it("reports the flag constants file as unreadable when it is missing at the merge base", async () => {
    const sources = await flagSources(
      apiWith(
        {
          "infra/environments/vps/environment.yaml": overlay('"features": {}'),
        },
        ["vps"],
      ),
      REPO,
      BASE,
      HEAD,
      [],
    );
    expect(sources.constants).toEqual([]);
    expect(sources.unreadable).toEqual([FEATURES]);
  });

  it("reads the flag constants and names nothing unreadable when the file is present", async () => {
    const sources = await flagSources(
      apiWith(
        {
          [FEATURES]: 'export const JUDGE = "judge-pattern-none";\n',
          "infra/environments/vps/environment.yaml": overlay('"features": {}'),
        },
        ["vps"],
      ),
      REPO,
      BASE,
      HEAD,
      [],
    );
    expect(sources.constants).toEqual([
      { name: "JUDGE", flag: "judge-pattern-none" },
    ]);
    expect(sources.unreadable).toEqual([]);
  });
});

describe("flagSources adds the harness flag constants the collector returns", () => {
  it("returns them after the features constants, collected from the merge base and head of the changed files", async () => {
    vi.mocked(harnessFlagConstantsOf).mockResolvedValue([
      { name: "LIGHT_PATH_FLAG", flag: "light-path" },
    ]);
    const files = [
      file("tools/harness/src/cli/flow-light-path.ts", [
        [ctx("export {};"), add("localFlagOn(context, LIGHT_PATH_FLAG);")],
      ]),
    ];
    const api = apiWith(
      {
        [FEATURES]: 'export const JUDGE = "judge-pattern-none";\n',
        "infra/environments/vps/environment.yaml": overlay('"features": {}'),
      },
      ["vps"],
    );
    const sources = await flagSources(api, REPO, BASE, HEAD, files);
    expect(sources.constants).toEqual([
      { name: "JUDGE", flag: "judge-pattern-none" },
      { name: "LIGHT_PATH_FLAG", flag: "light-path" },
    ]);
    expect(harnessFlagConstantsOf).toHaveBeenCalledWith(
      api,
      REPO,
      MERGE_BASE,
      HEAD,
      files,
    );
  });
});
