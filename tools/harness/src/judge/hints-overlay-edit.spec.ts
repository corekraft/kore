import { beforeEach, describe, expect, it, vi } from "vitest";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { prereqSplit } from "./hints-prereq.js";
import { add, ctx, file, withSides } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));
vi.mock("./hints-prereq.js", () => ({ prereqSplit: vi.fn() }));

const FLAG = "registry-tailnet-forward";
const DECLARED_OFF: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "vps", features: { [FLAG]: false } },
];
const READS_FLAG = file("tools/kore/src/images/registry.ts", [
  [ctx("export {};"), add(`if (features.isEnabled("${FLAG}")) {`)],
]);

beforeEach(() => {
  vi.mocked(prereqSplit).mockImplementation((files) => ({
    kept: [...files],
    owners: [],
  }));
});

describe("hintsFor feature-flagged accepts an overlay edit that lists a values layer and changes no feature value", () => {
  it("matches code that reads a flag off in every overlay when the overlay only lists a values layer", () => {
    const layers = withSides(
      file("infra/environments/vps/environment.yaml", [
        [ctx('  "values": ['), add('    "b.yaml",')],
      ]),
      `{"features": {"${FLAG}": false}, "values": ["a.yaml"]}`,
      `{"features": {"${FLAG}": false}, "values": ["a.yaml", "b.yaml"]}`,
    );
    expect(
      hintsFor("feature-flagged", [READS_FLAG, layers], DECLARED_OFF),
    ).toMatchObject({ flagPresentAndOff: true, existingFlags: [FLAG] });
  });
});
