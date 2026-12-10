import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { gatedOverlayEdits, type OverlayEditReading } from "./overlay-edit.js";
import {
  addedLayers,
  catalogComponents,
  gatedLayers,
} from "./overlay-layers.js";
import { offEverywhere } from "./upstream-gate.js";

vi.mock("./overlay-layers.js", () => ({
  addedLayers: vi.fn(),
  catalogComponents: vi.fn(),
  gatedLayers: vi.fn(),
}));

vi.mock("./upstream-gate.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./upstream-gate.js")>()),
  offEverywhere: vi.fn(),
}));

const PATH = "infra/environments/vps/environment.yaml";
const LAYER = "infra/environments/common/values/prometheus-alerts.yaml";
const FLAG = "prometheus-disk-alerts";
const OVERLAYS = [{ features: { [FLAG]: false } }];
const BEFORES = new Map([[PATH, '{"componentValues": {}}']]);
const READS = () => true;

const edit = (over: Partial<ChangedFile> = {}): ChangedFile => ({
  path: PATH,
  previousPath: PATH,
  status: "modified",
  deleted: false,
  added: [],
  addedLines: [],
  removed: 0,
  netRemoved: 0,
  after: [],
  trail: [],
  sides: { before: undefined, after: "head overlay" },
  ...over,
});

const run = (
  files: ChangedFile[] = [edit()],
  befores = BEFORES,
  readsFlag = READS,
): OverlayEditReading =>
  gatedOverlayEdits(files, befores, OVERLAYS, "{}", readsFlag);

const reasonOf = (result: OverlayEditReading): string =>
  result.ok ? "" : result.reason;

beforeEach(() => {
  vi.mocked(addedLayers).mockReset();
  vi.mocked(catalogComponents).mockReset();
  vi.mocked(gatedLayers).mockReset();
  vi.mocked(offEverywhere).mockReset();
  vi.mocked(addedLayers).mockReturnValue({
    ok: true,
    value: [{ component: "prometheus", path: LAYER }],
  });
  vi.mocked(catalogComponents).mockReturnValue({ ok: true, value: [] });
  vi.mocked(gatedLayers).mockReturnValue([
    { component: "prometheus", path: LAYER, flag: FLAG, filtered: true },
  ]);
  vi.mocked(offEverywhere).mockReturnValue(new Set([FLAG]));
});

describe("gatedOverlayEdits accepts a layer that an off flag gates, when the diff reads that flag", () => {
  it("returns the added layer with the flag that gates it", () => {
    expect(run()).toStrictEqual({
      ok: true,
      value: [
        { component: "prometheus", path: LAYER, flag: FLAG, filtered: true },
      ],
    });
  });

  it("reads no catalog when the diff touches no overlay", () => {
    const source = edit({ path: "tools/kore/src/a.ts", previousPath: "" });
    expect(run([source], new Map())).toStrictEqual({ ok: true, value: [] });
    expect(catalogComponents).not.toHaveBeenCalled();
  });
});

describe("gatedOverlayEdits refuses a layer whose component does not declare its layers filtered by valuesFlags", () => {
  it("refuses a layer that its flag does not filter, even when the flag is off and the diff reads it", () => {
    vi.mocked(gatedLayers).mockReturnValue([
      { component: "oci-registry", path: LAYER, flag: FLAG, filtered: false },
    ]);
    expect(run()).toStrictEqual({
      ok: false,
      reason: `The componentValues layer ${LAYER} of oci-registry is not declared filtered: infra/catalog/components.yaml does not set layersFilteredByValuesFlags on oci-registry, so kore may read each oci-registry layer whether or not its valuesFlags flag is on, and no flag can keep this layer dark. Merge that declaration to main in a separate pull request first only if kore filters this component's layers by valuesFlags. Otherwise, remove the layer from this change and add it in its own pull request with a live run, then rerun.`,
    });
  });
});

describe("gatedOverlayEdits refuses a layer that no off flag gates", () => {
  it("refuses a layer with no valuesFlags entry, and says the entry must merge to main first", () => {
    vi.mocked(gatedLayers).mockReturnValue([
      {
        component: "prometheus",
        path: LAYER,
        flag: undefined,
        filtered: true,
      },
    ]);
    const reason = reasonOf(run());
    expect(reason).toContain("valuesFlags");
    expect(reason).toContain(
      "the valuesFlags entry must merge to main in a separate pull request first",
    );
    expect(reason).not.toContain("Add its flag");
  });

  it("refuses a flag that is not off in every overlay, and says it must already be false on main", () => {
    vi.mocked(offEverywhere).mockReturnValue(new Set());
    const reason = reasonOf(run());
    expect(reason).toContain(FLAG);
    expect(reason).toContain(
      "the flag must already be false on main, set by a separate pull request that merges first",
    );
    expect(reason).not.toContain("Set it to false in each overlay");
  });

  it("refuses when an overlay's features cannot be read, rather than naming a flag as not off", () => {
    vi.mocked(offEverywhere).mockReturnValue(new Set());
    const result = gatedOverlayEdits(
      [edit()],
      BEFORES,
      [{ features: null }],
      "{}",
      READS,
    );
    expect(reasonOf(result)).toContain("cannot be read");
  });

  it("refuses a flag the diff does not read", () => {
    expect(reasonOf(run([edit()], BEFORES, () => false))).toContain(
      "does not read",
    );
  });

  it.each([
    ["deletes", { deleted: true }],
    ["renames", { previousPath: "infra/environments/old/environment.yaml" }],
    ["adds", { status: "added" as const }],
  ])("refuses an overlay the change %s, naming its path", (_, over) => {
    expect(reasonOf(run([edit(over)]))).toContain(PATH);
    expect(addedLayers).not.toHaveBeenCalled();
  });

  it("refuses an overlay the change adds, and says it must merge to main in a separate pull request first", () => {
    const reason = reasonOf(run([edit({ status: "added" })]));
    expect(reason).toContain(PATH);
    expect(reason).toContain(
      "The overlay must merge to main in a separate pull request first",
    );
    expect(reason).not.toContain("Edit the overlay in place");
  });

  it("passes on the reason an overlay with no base text cannot be read", () => {
    const refusal = { ok: false as const, reason: "unreadable base" };
    vi.mocked(addedLayers).mockReturnValue(refusal);
    expect(run([edit()], new Map())).toStrictEqual(refusal);
    expect(addedLayers).toHaveBeenCalledWith(undefined, "head overlay");
  });

  it("refuses when the catalog cannot be read", () => {
    const refusal = { ok: false as const, reason: "no catalog" };
    vi.mocked(catalogComponents).mockReturnValue(refusal);
    expect(run()).toStrictEqual(refusal);
  });
});
