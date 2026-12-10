import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { prereqSplit } from "./hints-prereq.js";
import { gatedOverlayEdits } from "./overlay-edit.js";
import { add, ctx, del, file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));
vi.mock("./hints-prereq.js", () => ({ prereqSplit: vi.fn() }));
vi.mock("./overlay-edit.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./overlay-edit.js")>()),
  gatedOverlayEdits: vi.fn(),
}));

const FLAG = "registry-tailnet-forward";

const OVERLAYS: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "vps", features: { [FLAG]: false } },
];

const READS_FLAG: ChangedFile = file("tools/kore/src/images/registry.ts", [
  [ctx("export {};"), add(`if (features.isEnabled("${FLAG}")) {`)],
]);

const OVERLAY_EDIT: ChangedFile = file(
  "infra/environments/vps/environment.yaml",
  [[ctx('  "features": {'), del(`    "${FLAG}": false,`), ctx("  }")]],
);

const GATES = {
  before: new Map<string, string>(),
  after: new Map<string, string>(),
  overlayEdit: { catalog: "{}", befores: new Map<string, string>() },
};

beforeEach(() => {
  vi.mocked(prereqSplit).mockImplementation((files) => ({
    kept: [...files],
    owners: [],
  }));
});

describe("hintsFor feature-flagged reads an overlay edit only as its gated layers allow", () => {
  it("is a match when the overlay edit is accepted and the source reads a flag off in every overlay", () => {
    vi.mocked(gatedOverlayEdits).mockReturnValue({ ok: true, value: [] });
    expect(
      hintsFor(
        "feature-flagged",
        [READS_FLAG, OVERLAY_EDIT],
        OVERLAYS,
        [],
        GATES,
      ),
    ).toEqual({ flags: [], flagPresentAndOff: true, existingFlags: [FLAG] });
  });

  it("is a mismatch, and names the refusal, when the overlay edit is refused", () => {
    vi.mocked(gatedOverlayEdits).mockReturnValue({ ok: false, reason: "R" });
    expect(
      hintsFor(
        "feature-flagged",
        [READS_FLAG, OVERLAY_EDIT],
        OVERLAYS,
        [],
        GATES,
      ),
    ).toEqual({
      flags: [],
      flagPresentAndOff: false,
      overlayEditRefusal: "R",
    });
  });
});
