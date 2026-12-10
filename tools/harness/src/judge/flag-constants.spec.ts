import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { harnessFlagConstantsOf } from "./flag-constants.js";
import type { Api } from "./manifest-source.js";
import { add, ctx, file } from "./tooling.fixtures.js";

const REPO = "corekraft/kore";
const MERGE_BASE = "3333333";
const HEAD = "2222222";
const READ_FLOW = "tools/harness/src/cli/flow-light-path.ts";
const LIGHT_PATH = "tools/harness/src/judge/light-path.ts";
const LIGHT_PATH_TEXT = 'export const LIGHT_PATH_FLAG = "light-path";\n';
const NOT_FOUND = new Error("gh: Not Found (HTTP 404)");

const importing = (module: string, names: string) =>
  `import { ${names} } from "${module}";\n`;

const IMPORTS_LIGHT_PATH = importing(
  "../judge/light-path.js",
  "LIGHT_PATH_FLAG",
);

function apiWith(texts: Record<string, string>) {
  return vi.fn<Api>(async (args: readonly string[]) => {
    const match = /contents\/([^?\s]+)\?ref=(\S+)/.exec(args.join(" "));
    if (match === null) {
      throw new Error(`unexpected call: ${args.join(" ")}`);
    }
    const [, path = "", ref = ""] = match;
    const text = texts[`${ref}:${path}`];
    if (text === undefined) {
      throw NOT_FOUND;
    }
    return text;
  });
}

const headOf = (imports: string): Record<string, string> => ({
  [`${HEAD}:${READ_FLOW}`]: imports,
});

const readsFlag = (path: string, imports: string): ChangedFile =>
  file(path, [
    [ctx(imports), add("return localFlagOn(context, LIGHT_PATH_FLAG);")],
  ]);

const collect = (api: Api, files: readonly ChangedFile[]) =>
  harnessFlagConstantsOf(api, REPO, MERGE_BASE, HEAD, files);

const readsOf = (api: ReturnType<typeof apiWith>, path: string) =>
  api.mock.calls
    .map(([args]) => args.join(" "))
    .filter((call) => call.includes(path));

describe("harnessFlagConstantsOf counts a read through a constant a changed harness file imports", () => {
  it("returns the flag an imported constant holds, read from the module at the merge base", async () => {
    const api = apiWith({
      ...headOf(IMPORTS_LIGHT_PATH),
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(
      await collect(api, [readsFlag(READ_FLOW, IMPORTS_LIGHT_PATH)]),
    ).toEqual([{ name: "LIGHT_PATH_FLAG", flag: "light-path" }]);
    const [moduleRead] = readsOf(api, LIGHT_PATH);
    expect(moduleRead).toContain(`?ref=${MERGE_BASE}`);
    expect(moduleRead).not.toContain(HEAD);
  });

  it("names an aliased import by the local name the changed file reads", async () => {
    const aliased = importing(
      "../judge/light-path.js",
      "LIGHT_PATH_FLAG as LIGHT",
    );
    const api = apiWith({
      ...headOf(aliased),
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect(api, [readsFlag(READ_FLOW, aliased)])).toEqual([
      { name: "LIGHT", flag: "light-path" },
    ]);
  });

  it("does not count a name the imported module does not export", async () => {
    const missing = importing("../judge/light-path.js", "LIGHT_PATTERNS");
    const api = apiWith({
      ...headOf(missing),
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect(api, [readsFlag(READ_FLOW, missing)])).toEqual([]);
  });

  it("does not count a flag name the changed file reads without importing it", async () => {
    const api = apiWith({
      ...headOf("export {};\n"),
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    const undeclared = readsFlag(READ_FLOW, "export {};\n");
    expect(await collect(api, [undeclared])).toEqual([]);
    expect(readsOf(api, LIGHT_PATH)).toEqual([]);
  });
});

describe("harnessFlagConstantsOf reads only what a counted change can reach", () => {
  it("names nothing for a module that is absent at the merge base, as for a module the change adds", async () => {
    const api = apiWith(headOf(IMPORTS_LIGHT_PATH));
    expect(
      await collect(api, [readsFlag(READ_FLOW, IMPORTS_LIGHT_PATH)]),
    ).toEqual([]);
    expect(readsOf(api, LIGHT_PATH)).toHaveLength(1);
  });

  it("rethrows a read failure that is not a missing file, so a rate limit is not read as no constant", async () => {
    const api = vi.fn<Api>(async (args: readonly string[]) => {
      if (args.join(" ").includes(HEAD)) {
        return IMPORTS_LIGHT_PATH;
      }
      throw new Error("gh api failed: HTTP 403: API rate limit exceeded");
    });
    await expect(
      collect(api, [readsFlag(READ_FLOW, IMPORTS_LIGHT_PATH)]),
    ).rejects.toThrow("API rate limit exceeded");
  });

  it("reads no import of a spec file, which no pattern check counts", async () => {
    const api = apiWith({
      ...headOf(IMPORTS_LIGHT_PATH),
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    const spec = readsFlag(
      "tools/harness/src/cli/flow-light-path.spec.ts",
      IMPORTS_LIGHT_PATH,
    );
    expect(await collect(api, [spec])).toEqual([]);
    expect(api).not.toHaveBeenCalled();
  });

  it("reads no import that leaves the harness source tree", async () => {
    const reach = importing(
      "../../../kore/src/config/light-path.js",
      "LIGHT_PATH_FLAG",
    );
    const api = apiWith({
      [`${HEAD}:tools/kore/src/cli/flow.ts`]: reach,
      [`${MERGE_BASE}:tools/kore/src/config/light-path.ts`]: LIGHT_PATH_TEXT,
    });
    const outside = readsFlag("tools/kore/src/cli/flow.ts", reach);
    expect(await collect(api, [outside])).toEqual([]);
    expect(api).not.toHaveBeenCalled();
  });
});
