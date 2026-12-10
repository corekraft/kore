import { describe, expect, it, vi } from "vitest";
import { flagSources } from "./manifest-source.js";
import { add, ctx, file } from "./tooling.fixtures.js";

vi.mock("./overlay-features.js", () => ({ featuresOf: vi.fn(() => ({})) }));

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

describe("flagSources adds the harness flag constant a changed file imports", () => {
  it("returns the imported constant beside the features constants, read at the merge base", async () => {
    const sources = await flagSources(
      apiWith(
        {
          [FEATURES]: 'export const JUDGE = "judge-pattern-none";\n',
          "tools/harness/src/cli/flow-light-path.ts":
            'import { LIGHT_PATH_FLAG } from "../judge/light-path.js";\n',
          "tools/harness/src/judge/light-path.ts":
            'export const LIGHT_PATH_FLAG = "light-path";\n',
          "infra/environments/vps/environment.yaml": overlay('"features": {}'),
        },
        ["vps"],
      ),
      REPO,
      BASE,
      HEAD,
      [
        file("tools/harness/src/cli/flow-light-path.ts", [
          [ctx("export {};"), add("localFlagOn(context, LIGHT_PATH_FLAG);")],
        ]),
      ],
    );
    expect(sources.constants).toEqual([
      { name: "JUDGE", flag: "judge-pattern-none" },
      { name: "LIGHT_PATH_FLAG", flag: "light-path" },
    ]);
  });
});
