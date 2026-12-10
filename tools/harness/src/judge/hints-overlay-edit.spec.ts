import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { prereqSplit } from "./hints-prereq.js";
import { add, ctx, file, withSides } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));
vi.mock("./hints-prereq.js", () => ({ prereqSplit: vi.fn() }));

const FLAG = "registry-tailnet-forward";
const VPS = "infra/environments/vps/environment.yaml";
const DECLARED_OFF: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "vps", features: { [FLAG]: false } },
];
const READS_FLAG = file("tools/kore/src/images/registry.ts", [
  [ctx("export {};"), add(`if (features.isEnabled("${FLAG}")) {`)],
]);
const LISTS_ONE_LAYER = `{"features": {"${FLAG}": false}, "values": ["a.yaml"]}`;
const LISTS_TWO_LAYERS = `{"features": {"${FLAG}": false}, "values": ["a.yaml", "b.yaml"]}`;

const layerEdit = (after: string): ChangedFile =>
  withSides(
    file(VPS, [[ctx('  "values": ['), add('    "b.yaml",')]]),
    LISTS_ONE_LAYER,
    after,
  );

beforeEach(() => {
  vi.mocked(prereqSplit).mockImplementation((files) => ({
    kept: [...files],
    owners: [],
  }));
});

describe("hintsFor feature-flagged accepts an overlay edit that lists a values layer and changes no feature value", () => {
  it("matches code that reads a flag off in every overlay when the overlay only lists a values layer", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [READS_FLAG, layerEdit(LISTS_TWO_LAYERS)],
        DECLARED_OFF,
      ),
    ).toMatchObject({ flagPresentAndOff: true, existingFlags: [FLAG] });
  });
});

describe("hintsFor feature-flagged refuses an overlay edit that changes the flag the code reads", () => {
  it("is a mismatch when the overlay edit removes the flag the code reads", () => {
    const hints = hintsFor(
      "feature-flagged",
      [READS_FLAG, layerEdit('{"values": ["a.yaml", "b.yaml"]}')],
      DECLARED_OFF,
    );
    expect(hints).toMatchObject({ flagPresentAndOff: false });
    expect(hints).not.toHaveProperty("existingFlags");
  });
});
