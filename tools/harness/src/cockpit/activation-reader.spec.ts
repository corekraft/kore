import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  environments,
  readManifest,
  readOverlay,
  type ManifestEntry,
  type Overlay,
} from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import type { ActivationCell } from "./activation.js";
import { readActivationCells } from "./activation-reader.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readManifest: vi.fn(),
  readOverlay: vi.fn(),
}));

const ROOT = "/repo";
const FS = {} as FileSystem;

function feature(
  name: string,
  applies: string[],
  extra: Partial<ManifestEntry> = {},
): ManifestEntry {
  return {
    name,
    kind: "feature",
    applies,
    requires: [],
    pending: false,
    notApplicable: [],
    ...extra,
  };
}

function overlayOf(
  environment: string,
  features: Record<string, boolean>,
): Overlay {
  return {
    environment,
    path: `infra/environments/${environment}/environment.yaml`,
    text: "",
    features,
  };
}

function cell(
  flag: string,
  env: string,
  word: ActivationCell["cell"],
): ActivationCell {
  return { feature: flag, env, cell: word, since: null, reason: null };
}

function fixtureRepository(
  manifest: ManifestEntry[],
  overlays: Record<string, Record<string, boolean>>,
): void {
  vi.mocked(readManifest).mockResolvedValue(manifest);
  vi.mocked(environments).mockResolvedValue(Object.keys(overlays));
  vi.mocked(readOverlay).mockImplementation(async (_fs, _root, environment) =>
    overlayOf(environment, overlays[environment] ?? {}),
  );
}

describe("readActivationCells reads each feature's cell in each environment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("gives each feature its active or off cell in each environment of a fixture repository", async () => {
    fixtureRepository(
      [
        feature("undercurrent-cockpit-plan", ["nonprod", "prod"]),
        feature("undercurrent-cockpit-ideas", ["nonprod", "prod"]),
      ],
      {
        nonprod: {
          "undercurrent-cockpit-plan": true,
          "undercurrent-cockpit-ideas": false,
        },
        prod: { "undercurrent-cockpit-plan": false },
      },
    );

    expect(await readActivationCells(FS, ROOT)).toEqual([
      cell("undercurrent-cockpit-plan", "nonprod", "active"),
      cell("undercurrent-cockpit-plan", "prod", "off"),
      cell("undercurrent-cockpit-ideas", "nonprod", "off"),
      cell("undercurrent-cockpit-ideas", "prod", "off"),
    ]);
  });

  it("reads blank for an environment that the applies list omits, even when its overlay turns the flag on", async () => {
    fixtureRepository([feature("undercurrent-cockpit-plan", ["nonprod"])], {
      nonprod: { "undercurrent-cockpit-plan": true },
      prod: { "undercurrent-cockpit-plan": true },
    });

    expect(await readActivationCells(FS, ROOT)).toEqual([
      cell("undercurrent-cockpit-plan", "nonprod", "active"),
      cell("undercurrent-cockpit-plan", "prod", "blank"),
    ]);
  });

  it("does not show a retired flag", async () => {
    fixtureRepository(
      [
        feature("undercurrent-cockpit-plan", ["nonprod"], { retired: true }),
        feature("undercurrent-cockpit-ideas", ["nonprod"]),
      ],
      {
        nonprod: {
          "undercurrent-cockpit-plan": true,
          "undercurrent-cockpit-ideas": true,
        },
      },
    );

    expect(await readActivationCells(FS, ROOT)).toEqual([
      cell("undercurrent-cockpit-ideas", "nonprod", "active"),
    ]);
  });

  it("does not show a harness flag, because it is not a feature", async () => {
    fixtureRepository(
      [feature("flag-retire-local", ["nonprod"], { kind: "harness" })],
      { nonprod: { "flag-retire-local": true } },
    );

    expect(await readActivationCells(FS, ROOT)).toEqual([]);
  });
});
