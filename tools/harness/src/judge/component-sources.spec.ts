import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BaseOverlay } from "./hints.js";
import { componentReaderOf } from "./component-readers.js";
import type { BaseFile, HeadSources } from "./component-readers.js";
import { NO_COMPONENTS, type ComponentReader } from "./component-reach.js";
import { CATALOG_PATH, fileAt } from "./hostname-claims-tree.js";
import { mergeBaseOf, type Api } from "./manifest-source.js";
import {
  COMPONENT_REACH_FLAG,
  componentReachOn,
  componentsFor,
} from "./component-sources.js";

vi.mock("./component-readers.js", () => ({ componentReaderOf: vi.fn() }));
vi.mock("./hostname-claims-tree.js", () => ({
  CATALOG_PATH: "infra/catalog/components.yaml",
  fileAt: vi.fn(),
}));
vi.mock("./manifest-source.js", () => ({ mergeBaseOf: vi.fn() }));

const API = vi.fn<Api>();
const REPO = "corekraft/kore";
const MERGE_BASE = "3333333";
const BASE = "1111111";
const HEAD = "2222222";
const VIEW = { baseSha: BASE, headSha: HEAD };
const SOURCE = "tools/kore/src/cluster/canary-probe.ts";
const ON: BaseOverlay[] = [
  { environment: "local", features: { [COMPONENT_REACH_FLAG]: true } },
];
const OFF: BaseOverlay[] = [
  { environment: "local", features: { [COMPONENT_REACH_FLAG]: false } },
];
const READER: ComponentReader = {
  components: () => [],
  sources: () => [],
  importsOf: () => [],
};
const TREE = [
  "tools/kore/src/cluster/canary-probe.ts",
  "tools/kore/src/cluster/canary-probe.spec.ts",
  "tools/kore/src/testing/fake-api.ts",
  "tools/kore/src/bin/tool.mjs",
  "docs/notes.md",
  CATALOG_PATH,
].join("\n");

const wiredWith = (): [BaseFile, HeadSources] => {
  const call = vi.mocked(componentReaderOf).mock.calls.at(-1);
  if (call === undefined) {
    throw new Error(
      "componentReaderOf was not called, so no reader reads the catalog or the sources",
    );
  }
  return call;
};

beforeEach(() => {
  API.mockReset();
  vi.mocked(fileAt).mockReset().mockResolvedValue(undefined);
  vi.mocked(mergeBaseOf).mockResolvedValue(MERGE_BASE);
  vi.mocked(componentReaderOf).mockReset().mockResolvedValue(READER);
});

describe("componentReachOn reads the reach flag from the local overlay only", () => {
  it("is on only when the local overlay sets the flag to true", () => {
    expect(componentReachOn(ON)).toBe(true);
  });

  it("stays off when the local overlay sets the flag to false", () => {
    expect(componentReachOn(OFF)).toBe(false);
  });

  it("stays off when only another environment sets the flag to true", () => {
    expect(
      componentReachOn([
        { environment: "nonprod", features: { [COMPONENT_REACH_FLAG]: true } },
        { environment: "local", features: {} },
      ]),
    ).toBe(false);
  });

  it("stays off when the local overlay does not declare the flag", () => {
    expect(componentReachOn([{ environment: "local", features: {} }])).toBe(
      false,
    );
  });
});

describe("componentsFor hands the stub reader and reads nothing while the reach flag is off in local", () => {
  it("returns the reader that refuses every file", async () => {
    expect(await componentsFor(API, REPO, VIEW, OFF)).toBe(NO_COMPONENTS);
  });

  it("reads no file and builds no reader", async () => {
    await componentsFor(API, REPO, VIEW, OFF);
    expect(API).not.toHaveBeenCalled();
    expect(fileAt).not.toHaveBeenCalled();
    expect(componentReaderOf).not.toHaveBeenCalled();
  });
});

describe("componentsFor reads the catalog at the merge base and the sources at the head commit while the flag is on", () => {
  it("returns the reader that componentReaderOf builds", async () => {
    expect(await componentsFor(API, REPO, VIEW, ON)).toBe(READER);
  });

  it("reads the catalog at the merge base, not at the head", async () => {
    await componentsFor(API, REPO, VIEW, ON);
    const [readBase] = wiredWith();
    await readBase(CATALOG_PATH);
    expect(fileAt).toHaveBeenCalledWith(API, REPO, CATALOG_PATH, MERGE_BASE);
  });

  it("reads each head source at the head commit", async () => {
    await componentsFor(API, REPO, VIEW, ON);
    const [, head] = wiredWith();
    await head.read(SOURCE);
    expect(fileAt).toHaveBeenCalledWith(API, REPO, SOURCE, HEAD);
  });

  it("lists the non-test TypeScript and JavaScript sources of the head tree, read at the head commit", async () => {
    API.mockResolvedValue(TREE);
    await componentsFor(API, REPO, VIEW, ON);
    const [, head] = wiredWith();
    expect(await head.list()).toStrictEqual([
      "tools/kore/src/cluster/canary-probe.ts",
      "tools/kore/src/bin/tool.mjs",
    ]);
    expect(API).toHaveBeenCalledWith([
      "api",
      `repos/${REPO}/git/trees/${HEAD}?recursive=1`,
      "--jq",
      expect.any(String),
    ]);
  });
});
