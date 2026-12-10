import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  editsOverlay,
  featureFlaggedGates,
  overlayEditOf,
  overlaysReadable,
} from "./hints-feature.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { prereqSplit } from "./hints-prereq.js";
import { readsFlag } from "./hints-reads.js";
import { add, ctx, del, file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: vi.fn() }));
vi.mock("./hints-prereq.js", () => ({ prereqSplit: vi.fn() }));
vi.mock("./hints-reads.js", () => ({ readsFlag: vi.fn() }));
vi.mock("./hints-feature.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("./hints-feature.js")>();
  return {
    ...original,
    editsOverlay: vi.fn(),
    featureFlaggedGates: vi.fn(),
    overlayEditOf: vi.fn(),
    overlaysReadable: vi.fn(),
  };
});
vi.mock("./none-files.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./none-files.js")>()),
  addsSource: vi.fn(),
  touchesCharter: vi.fn(),
  unreadable: vi.fn(),
}));
vi.mock("./source-kind.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./source-kind.js")>()),
  allQuiet: vi.fn(),
}));

const FLAG = "registry-tailnet-forward";

const OVERLAYS: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "vps", features: { [FLAG]: false } },
];

const FILES = [
  file("tools/kore/src/images/registry.ts", [
    [ctx("export {};"), add("openForward();")],
  ]),
  file("infra/environments/vps/environment.yaml", [
    [ctx('  "features": {'), del(`    "${FLAG}": false,`), ctx("  }")],
  ]),
];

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
  vi.mocked(readsFlag).mockReturnValue((name) => name === FLAG);
  vi.mocked(overlaysReadable).mockImplementation(
    (_files, _overlays, edit) => edit?.ok === true,
  );
  vi.mocked(featureFlaggedGates).mockReturnValue({ upstream: [], reached: [] });
  vi.mocked(editsOverlay).mockReturnValue(false);
});

describe("hintsFor feature-flagged reads an overlay line as main does while the overlay edit gate is off", () => {
  it("reads a flag that an overlay line adds when no overlay edit gate is given", () => {
    vi.mocked(readsFlag).mockImplementation(
      (files) => (name) =>
        files.some((f) => f.added.some((line) => line.includes(name))),
    );
    vi.mocked(overlayEditOf).mockReturnValue({ ok: true, value: [] });
    const code = file("tools/kore/src/images/registry.ts", [
      [ctx("export {};"), add("openForward();")],
    ]);
    const layerLine = file("infra/environments/vps/environment.yaml", [
      [ctx('  "componentValues":'), add(`      "${FLAG}": ["x.yaml"],`)],
    ]);
    vi.mocked(editsOverlay).mockImplementation((f) => f === layerLine);
    expect(
      hintsFor("feature-flagged", [code, layerLine], OVERLAYS, [], {
        before: new Map(),
        after: new Map(),
      }),
    ).toStrictEqual({
      flags: [],
      flagPresentAndOff: true,
      existingFlags: [FLAG],
    });
  });
});

describe("hintsFor feature-flagged reads an overlay edit only as its gated layers allow", () => {
  it("is a match when the overlay edit is accepted and the source reads a flag off in every overlay", () => {
    vi.mocked(overlayEditOf).mockReturnValue({ ok: true, value: [] });
    expect(
      hintsFor("feature-flagged", FILES, OVERLAYS, [], GATES),
    ).toStrictEqual({
      flags: [],
      flagPresentAndOff: true,
      existingFlags: [FLAG],
    });
    expect(overlayEditOf).toHaveBeenLastCalledWith(
      FILES,
      OVERLAYS,
      [],
      GATES.overlayEdit,
    );
  });

  it("is a mismatch when only an overlay line the diff adds names the flag, and the code reads none", () => {
    vi.mocked(readsFlag).mockImplementation(
      (files) => (name) =>
        files.some((f) => f.added.some((line) => line.includes(name))),
    );
    vi.mocked(overlayEditOf).mockReturnValue({ ok: true, value: [] });
    const code = file("tools/kore/src/images/registry.ts", [
      [ctx("export {};"), add("openForward();")],
    ]);
    const layerLine = file("infra/environments/vps/environment.yaml", [
      [ctx('  "componentValues":'), add(`      "${FLAG}": ["x.yaml"],`)],
    ]);
    vi.mocked(editsOverlay).mockImplementation((f) => f === layerLine);
    expect(
      hintsFor("feature-flagged", [code, layerLine], OVERLAYS, [], GATES),
    ).toStrictEqual({ flags: [], flagPresentAndOff: false });
  });

  it("is a mismatch, and names the refusal, when the overlay edit is refused", () => {
    vi.mocked(overlayEditOf).mockReturnValue({ ok: false, reason: "R" });
    expect(
      hintsFor("feature-flagged", FILES, OVERLAYS, [], GATES),
    ).toStrictEqual({
      flags: [],
      flagPresentAndOff: false,
      overlayEditRefusal: "R",
    });
  });
});
