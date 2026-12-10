import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { harnessFlagConstantsOf } from "./flag-constants.js";
import type { Api } from "./manifest-source.js";
import { fileAt } from "./hostname-claims-tree.js";
import { nonTestSources } from "./source-kind.js";
import { add, ctx, file } from "./tooling.fixtures.js";

vi.mock("./hostname-claims-tree.js", () => ({ fileAt: vi.fn() }));
vi.mock("./map-limited.js", () => ({
  mapLimited: async <T, R>(
    items: readonly T[],
    _limit: number,
    step: (item: T) => Promise<R>,
  ): Promise<R[]> => Promise.all(items.map(step)),
}));
vi.mock("./source-kind.js", () => ({ nonTestSources: vi.fn() }));

const REPO = "corekraft/kore";
const MERGE_BASE = "3333333";
const HEAD = "2222222";
const READ_FLOW = "tools/harness/src/cli/flow-light-path.ts";
const LIGHT_PATH = "tools/harness/src/judge/light-path.ts";
const INDEX = "tools/harness/src/judge/index.ts";
const LIGHT_PATH_TEXT = 'export const LIGHT_PATH_FLAG = "light-path";\n';
const FROM_INDEX = importing("../judge/index.js", "LIGHT_PATH_FLAG");

function importing(module: string, names: string): string {
  return `import { ${names} } from "${module}";\n`;
}

const IMPORTS_LIGHT_PATH = importing(
  "../judge/light-path.js",
  "LIGHT_PATH_FLAG",
);

function filesAt(texts: Record<string, string>): void {
  vi.mocked(fileAt).mockImplementation(async (_api, _repo, path, sha) => {
    return texts[`${sha}:${path}`];
  });
}

const shasReadFor = (path: string): string[] =>
  vi
    .mocked(fileAt)
    .mock.calls.filter(([, , readPath]) => readPath === path)
    .map(([, , , sha]) => sha);

const readsFlag = (path: string, imports: string): ChangedFile =>
  file(path, [
    [ctx(imports), add("return localFlagOn(context, LIGHT_PATH_FLAG);")],
  ]);

const collect = (files: readonly ChangedFile[]) =>
  harnessFlagConstantsOf(vi.fn<Api>(), REPO, MERGE_BASE, HEAD, files);

beforeEach(() => {
  vi.mocked(fileAt).mockReset();
  vi.mocked(nonTestSources)
    .mockReset()
    .mockImplementation((files) => [...files]);
});

describe("harnessFlagConstantsOf counts a read through a constant a changed harness file imports", () => {
  it("returns the flag an imported constant holds, read from the module at the merge base", async () => {
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: IMPORTS_LIGHT_PATH,
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect([readsFlag(READ_FLOW, IMPORTS_LIGHT_PATH)])).toEqual([
      { name: "LIGHT_PATH_FLAG", flag: "light-path" },
    ]);
    expect(shasReadFor(LIGHT_PATH)).toEqual([MERGE_BASE]);
  });

  it("names an aliased import by the local name the changed file reads", async () => {
    const aliased = importing(
      "../judge/light-path.js",
      "LIGHT_PATH_FLAG as LIGHT",
    );
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: aliased,
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect([readsFlag(READ_FLOW, aliased)])).toEqual([
      { name: "LIGHT", flag: "light-path" },
    ]);
  });

  it("follows an import through a barrel that re-exports the constant", async () => {
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: FROM_INDEX,
      [`${MERGE_BASE}:${INDEX}`]:
        'export { LIGHT_PATH_FLAG } from "./light-path.js";\n',
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect([readsFlag(READ_FLOW, FROM_INDEX)])).toEqual([
      { name: "LIGHT_PATH_FLAG", flag: "light-path" },
    ]);
  });

  it("follows a barrel that re-exports the constant under another name", async () => {
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: importing("../judge/index.js", "LIGHT"),
      [`${MERGE_BASE}:${INDEX}`]:
        'export { LIGHT_PATH_FLAG as LIGHT } from "./light-path.js";\n',
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(
      await collect([
        readsFlag(READ_FLOW, importing("../judge/index.js", "LIGHT")),
      ]),
    ).toEqual([{ name: "LIGHT", flag: "light-path" }]);
  });

  it("follows an export star in a barrel to the constant it passes on", async () => {
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: FROM_INDEX,
      [`${MERGE_BASE}:${INDEX}`]: 'export * from "./light-path.js";\n',
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect([readsFlag(READ_FLOW, FROM_INDEX)])).toEqual([
      { name: "LIGHT_PATH_FLAG", flag: "light-path" },
    ]);
  });

  it("ends a barrel that re-exports itself, naming nothing", async () => {
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: FROM_INDEX,
      [`${MERGE_BASE}:${INDEX}`]:
        'export { LIGHT_PATH_FLAG } from "./index.js";\n',
    });
    expect(await collect([readsFlag(READ_FLOW, FROM_INDEX)])).toEqual([]);
  });
});

describe("harnessFlagConstantsOf does not count an undeclared name", () => {
  it("does not count a name the imported module does not export", async () => {
    const missing = importing("../judge/light-path.js", "LIGHT_PATTERNS");
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: missing,
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect([readsFlag(READ_FLOW, missing)])).toEqual([]);
  });

  it("does not count a flag name the changed file reads without importing it", async () => {
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: "export {};\n",
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect([readsFlag(READ_FLOW, "export {};\n")])).toEqual([]);
    expect(shasReadFor(LIGHT_PATH)).toEqual([]);
  });
});

describe("harnessFlagConstantsOf reads only what a counted change can reach", () => {
  it("names nothing for a module that is absent at the merge base, as for a module the change adds", async () => {
    filesAt({ [`${HEAD}:${READ_FLOW}`]: IMPORTS_LIGHT_PATH });
    expect(await collect([readsFlag(READ_FLOW, IMPORTS_LIGHT_PATH)])).toEqual(
      [],
    );
    expect(shasReadFor(LIGHT_PATH)).toEqual([MERGE_BASE]);
  });

  it("rethrows a read failure that is not a missing file, so a rate limit is not read as no constant", async () => {
    vi.mocked(fileAt).mockImplementation(async (_api, _repo, _path, sha) => {
      if (sha === HEAD) {
        return IMPORTS_LIGHT_PATH;
      }
      throw new Error("gh api failed: HTTP 403: API rate limit exceeded");
    });
    await expect(
      collect([readsFlag(READ_FLOW, IMPORTS_LIGHT_PATH)]),
    ).rejects.toThrow("API rate limit exceeded");
  });

  it("reads only the sources that nonTestSources keeps", async () => {
    vi.mocked(nonTestSources).mockReturnValue([]);
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: IMPORTS_LIGHT_PATH,
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect([readsFlag(READ_FLOW, IMPORTS_LIGHT_PATH)])).toEqual(
      [],
    );
    expect(fileAt).not.toHaveBeenCalled();
  });

  it("reads no import that leaves the harness source tree", async () => {
    const reach = importing(
      "../../../kore/src/config/light-path.js",
      "LIGHT_PATH_FLAG",
    );
    filesAt({
      [`${HEAD}:tools/kore/src/cli/flow.ts`]: reach,
      [`${MERGE_BASE}:tools/kore/src/config/light-path.ts`]: LIGHT_PATH_TEXT,
    });
    expect(
      await collect([readsFlag("tools/kore/src/cli/flow.ts", reach)]),
    ).toEqual([]);
    expect(shasReadFor("tools/kore/src/config/light-path.ts")).toEqual([]);
  });
});
