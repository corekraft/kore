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

  it("names nothing for an aliased import, which the pre-check cannot tie to one file", async () => {
    const aliased = importing(
      "../judge/light-path.js",
      "LIGHT_PATH_FLAG as LIGHT",
    );
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: aliased,
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect([readsFlag(READ_FLOW, aliased)])).toEqual([]);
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
});

const OTHER = "tools/harness/src/judge/other.ts";
const SECOND = "tools/harness/src/judge/second.ts";
const THIRD = "tools/harness/src/judge/third.ts";
const FOURTH = "tools/harness/src/judge/fourth.ts";
const INDEX_TWO = "tools/harness/src/judge/index-two.ts";
const READ_FLOW_TWO = "tools/harness/src/cli/flow-status.ts";
const LIGHT = [{ name: "LIGHT_PATH_FLAG", flag: "light-path" }];

describe("harnessFlagConstantsOf follows a re-export only for a name a binding needs", () => {
  it("reads no module that a barrel re-exports only for names no binding needs", async () => {
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: FROM_INDEX,
      [`${MERGE_BASE}:${INDEX}`]:
        'export { LIGHT_PATH_FLAG } from "./light-path.js";\nexport { OTHER_FLAG } from "./other.js";\n',
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
      [`${MERGE_BASE}:${OTHER}`]: 'export const OTHER_FLAG = "other";\n',
    });
    expect(await collect([readsFlag(READ_FLOW, FROM_INDEX)])).toEqual(LIGHT);
    expect(shasReadFor(OTHER)).toEqual([]);
  });

  it("follows export * for a needed name the barrel does not name", async () => {
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: FROM_INDEX,
      [`${MERGE_BASE}:${INDEX}`]: 'export * from "./light-path.js";\n',
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect([readsFlag(READ_FLOW, FROM_INDEX)])).toEqual(LIGHT);
  });

  it("stops export * at the first source that holds the needed name", async () => {
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: FROM_INDEX,
      [`${MERGE_BASE}:${INDEX}`]:
        'export * from "./light-path.js";\nexport * from "./other.js";\n',
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
      [`${MERGE_BASE}:${OTHER}`]: 'export const OTHER_FLAG = "other";\n',
    });
    expect(await collect([readsFlag(READ_FLOW, FROM_INDEX)])).toEqual(LIGHT);
    expect(shasReadFor(OTHER)).toEqual([]);
  });

  it("does not follow export * for a name the barrel names in an export list", async () => {
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: FROM_INDEX,
      [`${MERGE_BASE}:${INDEX}`]:
        'export { LIGHT_PATH_FLAG } from "./other.js";\nexport * from "./light-path.js";\n',
      [`${MERGE_BASE}:${OTHER}`]: 'export const OTHER_FLAG = "other";\n',
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect([readsFlag(READ_FLOW, FROM_INDEX)])).toEqual([]);
    expect(shasReadFor(LIGHT_PATH)).toEqual([]);
  });
});

describe("harnessFlagConstantsOf reads each path and commit once in a run", () => {
  it("reads a barrel once when two modules re-export from it", async () => {
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: FROM_INDEX,
      [`${HEAD}:${READ_FLOW_TWO}`]: importing(
        "../judge/index-two.js",
        "LIGHT_PATH_FLAG",
      ),
      [`${MERGE_BASE}:${INDEX_TWO}`]:
        'export { LIGHT_PATH_FLAG } from "./index.js";\n',
      [`${MERGE_BASE}:${INDEX}`]:
        'export { LIGHT_PATH_FLAG } from "./light-path.js";\n',
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(
      await collect([
        readsFlag(READ_FLOW, FROM_INDEX),
        readsFlag(
          READ_FLOW_TWO,
          importing("../judge/index-two.js", "LIGHT_PATH_FLAG"),
        ),
      ]),
    ).toEqual([LIGHT[0], LIGHT[0]]);
    expect(shasReadFor(INDEX)).toEqual([MERGE_BASE]);
    expect(shasReadFor(LIGHT_PATH)).toEqual([MERGE_BASE]);
  });
});

describe("harnessFlagConstantsOf follows a chain of re-exports up to three deep", () => {
  it("resolves a flag three re-exports deep to the same flag as before", async () => {
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: FROM_INDEX,
      [`${MERGE_BASE}:${INDEX}`]:
        'export { LIGHT_PATH_FLAG } from "./second.js";\n',
      [`${MERGE_BASE}:${SECOND}`]:
        'export { LIGHT_PATH_FLAG } from "./third.js";\n',
      [`${MERGE_BASE}:${THIRD}`]:
        'export { LIGHT_PATH_FLAG } from "./light-path.js";\n',
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect([readsFlag(READ_FLOW, FROM_INDEX)])).toEqual(LIGHT);
  });

  it("names nothing four re-exports deep", async () => {
    filesAt({
      [`${HEAD}:${READ_FLOW}`]: FROM_INDEX,
      [`${MERGE_BASE}:${INDEX}`]:
        'export { LIGHT_PATH_FLAG } from "./second.js";\n',
      [`${MERGE_BASE}:${SECOND}`]:
        'export { LIGHT_PATH_FLAG } from "./third.js";\n',
      [`${MERGE_BASE}:${THIRD}`]:
        'export { LIGHT_PATH_FLAG } from "./fourth.js";\n',
      [`${MERGE_BASE}:${FOURTH}`]:
        'export { LIGHT_PATH_FLAG } from "./light-path.js";\n',
      [`${MERGE_BASE}:${LIGHT_PATH}`]: LIGHT_PATH_TEXT,
    });
    expect(await collect([readsFlag(READ_FLOW, FROM_INDEX)])).toEqual([]);
  });
});

const KORE_READ = "tools/kore/src/app-release/revert-target.ts";
const REVERT_WATCH = "tools/kore/src/app-release/revert-watch-flag.ts";
const SCRIPT = "scripts/x.ts";
const REVERT_TEXT = 'export const revertWatchFlag = "app-delivery-revert";\n';
const IMPORTS_REVERT = importing("./revert-watch-flag.js", "revertWatchFlag");

describe("harnessFlagConstantsOf reads a constant a changed kore source imports", () => {
  it("returns the flag an imported kore constant holds, read from the module at the merge base", async () => {
    filesAt({
      [`${HEAD}:${KORE_READ}`]: IMPORTS_REVERT,
      [`${MERGE_BASE}:${REVERT_WATCH}`]: REVERT_TEXT,
    });
    expect(await collect([readsFlag(KORE_READ, IMPORTS_REVERT)])).toEqual([
      { name: "revertWatchFlag", flag: "app-delivery-revert" },
    ]);
  });

  it("names nothing for an import that leaves both source folders", async () => {
    const leaves = importing("../../../../scripts/x.js", "SCRIPT_FLAG");
    filesAt({
      [`${HEAD}:${KORE_READ}`]: leaves,
      [`${MERGE_BASE}:${SCRIPT}`]: 'export const SCRIPT_FLAG = "script";\n',
    });
    expect(await collect([readsFlag(KORE_READ, leaves)])).toEqual([]);
  });
});
