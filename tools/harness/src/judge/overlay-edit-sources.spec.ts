import { beforeEach, describe, expect, it, vi } from "vitest";
import { fileAt, CATALOG_PATH } from "./hostname-claims-tree.js";
import { mergeBaseOf } from "./manifest-source.js";
import {
  overlayEditGatesOf,
  overlayEditSourcesOf,
} from "./overlay-edit-sources.js";
import { OVERLAY_LAYERS_FLAG, overlayLayersOn } from "./overlay-layers-flag.js";
import { file } from "./tooling.fixtures.js";

vi.mock("./hostname-claims-tree.js", () => ({
  CATALOG_PATH: "infra/catalog/components.yaml",
  fileAt: vi.fn(),
}));
vi.mock("./manifest-source.js", () => ({ mergeBaseOf: vi.fn() }));
vi.mock("./overlay-layers-flag.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay-layers-flag.js")>()),
  overlayLayersOn: vi.fn(),
}));

const API = vi.fn();
const REPO = "corekraft/kore";
const MERGE_BASE = "3333333";
const OVERLAY = "infra/environments/local/environment.yaml";

const VIEW = { baseSha: "1111111", headSha: "2222222" };
const gate = () => overlayEditGatesOf([], API, REPO, VIEW, [file(OVERLAY)]);

beforeEach(() => {
  vi.mocked(fileAt).mockReset().mockResolvedValue(undefined);
  vi.mocked(mergeBaseOf).mockResolvedValue(MERGE_BASE);
});

describe("overlayEditSourcesOf reads the catalog and each edited overlay at the merge base", () => {
  it("gives the catalog text and the base text of each edited overlay", async () => {
    vi.mocked(fileAt).mockImplementation(async (_api, _repo, path) =>
      path === CATALOG_PATH ? "components" : "base overlay",
    );
    await expect(
      overlayEditSourcesOf(API, REPO, "1", "2", [file(OVERLAY)]),
    ).resolves.toEqual({
      catalog: "components",
      befores: new Map([[OVERLAY, "base overlay"]]),
    });
    expect(fileAt).toHaveBeenCalledWith(API, REPO, OVERLAY, MERGE_BASE);
  });

  it("reads no overlay text for a deleted overlay or a change that edits none", async () => {
    await overlayEditSourcesOf(API, REPO, "1", "2", [
      { ...file(OVERLAY), deleted: true },
      file("tools/kore/package.json"),
    ]);
    expect(fileAt).toHaveBeenCalledTimes(1);
    expect(fileAt).toHaveBeenCalledWith(API, REPO, CATALOG_PATH, MERGE_BASE);
  });
});

describe("overlayEditGatesOf gives the overlay edit sources only while the overlay layers flag is on", () => {
  it("asks the local overlay whether the overlay layers flag is on, by its name", async () => {
    vi.mocked(overlayLayersOn).mockReturnValue(false);
    await gate();
    expect(overlayLayersOn).toHaveBeenCalledWith([], OVERLAY_LAYERS_FLAG);
  });

  it("gives nothing and reads no overlay text with the flag off", async () => {
    vi.mocked(overlayLayersOn).mockReturnValue(false);
    await expect(gate()).resolves.toEqual({});
    expect(fileAt).not.toHaveBeenCalled();
  });

  it("gives the overlay edit sources with the flag on", async () => {
    vi.mocked(overlayLayersOn).mockReturnValue(true);
    vi.mocked(fileAt).mockResolvedValue("base overlay");
    await expect(gate()).resolves.toEqual({
      overlayEdit: {
        catalog: "base overlay",
        befores: new Map([[OVERLAY, "base overlay"]]),
      },
    });
  });
});
