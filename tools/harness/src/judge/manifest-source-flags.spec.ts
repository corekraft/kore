import { beforeEach, describe, expect, it, vi } from "vitest";
import { flagConstants, harnessFlagConstantsOf } from "./flag-constants.js";
import { flagSources } from "./manifest-source.js";
import { withAppFlags } from "./overlay-features.js";
import { add, ctx, file } from "./tooling.fixtures.js";

vi.mock("./overlay-features.js", () => ({
  featuresOf: vi.fn(() => ({})),
  withAppFlags: vi.fn(async (overlays: unknown[]) => overlays),
  appDeclarations: vi.fn(async () => ({ environment: "apps", features: {} })),
}));
vi.mock("./flag-constants.js", () => ({
  flagConstants: vi.fn(),
  harnessFlagConstantsOf: vi.fn(),
}));

const REPO = "corekraft/kore";
const BASE = "1111111";
const HEAD = "2222222";
const REFS = { baseSha: BASE, headSha: HEAD };
const MERGE_BASE = "3333333";
const FEATURES = "tools/kore/src/config/features.ts";
const FEATURES_TEXT = 'export const JUDGE = "judge-pattern-none";\n';
const JUDGE = { name: "JUDGE", flag: "judge-pattern-none" };
const LIGHT = { name: "LIGHT_PATH_FLAG", flag: "light-path" };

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

const environments = {
  "infra/environments/vps/environment.yaml": overlay('"features": {}'),
};

beforeEach(() => {
  vi.mocked(flagConstants).mockReset().mockReturnValue([]);
  vi.mocked(harnessFlagConstantsOf).mockReset().mockResolvedValue([]);
});

describe("flagSources names a flag source it cannot read", () => {
  it("reports the flag constants file as unreadable when it is missing at the merge base", async () => {
    const sources = await flagSources(
      apiWith(environments, ["vps"]),
      REPO,
      REFS,
      [],
    );
    expect(sources.constants).toEqual([]);
    expect(sources.unreadable).toEqual([FEATURES]);
    expect(flagConstants).not.toHaveBeenCalled();
  });

  it("parses the features file at the merge base and names nothing unreadable when it is present", async () => {
    vi.mocked(flagConstants).mockReturnValue([JUDGE]);
    const sources = await flagSources(
      apiWith({ [FEATURES]: FEATURES_TEXT, ...environments }, ["vps"]),
      REPO,
      REFS,
      [],
    );
    expect(flagConstants).toHaveBeenCalledWith(FEATURES_TEXT);
    expect(sources.constants).toEqual([JUDGE]);
    expect(sources.unreadable).toEqual([]);
  });
});

describe("flagSources merges the app flags of each overlay only when asked", () => {
  it("merges them at the merge base when asked, and not for another pattern", async () => {
    const api = apiWith(environments, ["vps"]);
    await flagSources(api, REPO, REFS, [], true);
    expect(withAppFlags).toHaveBeenCalledWith(
      expect.any(Array),
      api,
      REPO,
      MERGE_BASE,
    );
    await flagSources(api, REPO, REFS, []);
    expect(withAppFlags).toHaveBeenCalledTimes(1);
  });
});

describe("flagSources adds the harness flag constants the collector returns", () => {
  it("returns them after the features constants, collected from the merge base and head of the changed files", async () => {
    vi.mocked(flagConstants).mockReturnValue([JUDGE]);
    vi.mocked(harnessFlagConstantsOf).mockResolvedValue([LIGHT]);
    const files = [
      file("tools/harness/src/cli/flow-light-path.ts", [
        [ctx("export {};"), add("localFlagOn(context, LIGHT_PATH_FLAG);")],
      ]),
    ];
    const api = apiWith({ [FEATURES]: FEATURES_TEXT, ...environments }, [
      "vps",
    ]);
    const sources = await flagSources(api, REPO, REFS, files);
    expect(sources.constants).toEqual([JUDGE, LIGHT]);
    expect(harnessFlagConstantsOf).toHaveBeenCalledWith(
      api,
      REPO,
      MERGE_BASE,
      HEAD,
      files,
    );
  });
});
