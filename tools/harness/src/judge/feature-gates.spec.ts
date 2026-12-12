import { beforeEach, describe, expect, it, vi } from "vitest";
import { componentsFor } from "./component-sources.js";
import type { ComponentReader } from "./component-reach.js";
import { featureGatesOf } from "./feature-gates.js";
import { gateTextsOf, type Api } from "./manifest-source.js";
import { overlayEditGatesOf } from "./overlay-edit-sources.js";

vi.mock("./component-sources.js", () => ({ componentsFor: vi.fn() }));
vi.mock("./manifest-source.js", () => ({ gateTextsOf: vi.fn() }));
vi.mock("./overlay-edit-sources.js", () => ({ overlayEditGatesOf: vi.fn() }));

const API = vi.fn<Api>();
const REPO = "corekraft/kore";
const VIEW = { baseSha: "1111111", headSha: "2222222" };
const OVERLAYS = [{ environment: "local", features: {} }];
const TEXTS = {
  before: new Map([["tools/kore/src/a.ts", "old"]]),
  after: new Map([["tools/kore/src/a.ts", "new"]]),
};
const EDIT = { catalog: "{}", befores: new Map<string, string>() };
const READER: ComponentReader = {
  components: () => [],
  sources: () => [],
  importsOf: () => [],
};

beforeEach(() => {
  vi.mocked(gateTextsOf).mockResolvedValue(TEXTS);
  vi.mocked(overlayEditGatesOf).mockResolvedValue({ overlayEdit: EDIT });
  vi.mocked(componentsFor).mockResolvedValue(READER);
});

describe("featureGatesOf gives the feature-flagged gates from each reader", () => {
  it("gives the gate texts, the overlay edit and the component reader together", async () => {
    expect(await featureGatesOf(API, REPO, VIEW, OVERLAYS, [])).toStrictEqual({
      before: TEXTS.before,
      after: TEXTS.after,
      overlayEdit: EDIT,
      components: READER,
    });
  });

  it("reads the gate texts at the base and head commits", async () => {
    await featureGatesOf(API, REPO, VIEW, OVERLAYS, []);
    expect(gateTextsOf).toHaveBeenCalledWith(
      API,
      REPO,
      VIEW.baseSha,
      VIEW.headSha,
      [],
    );
  });

  it("reads the component reader for the same view and overlays", async () => {
    await featureGatesOf(API, REPO, VIEW, OVERLAYS, []);
    expect(componentsFor).toHaveBeenCalledWith(API, REPO, VIEW, OVERLAYS);
  });
});
