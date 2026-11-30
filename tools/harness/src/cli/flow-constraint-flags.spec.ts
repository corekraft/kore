import { describe, expect, it, vi } from "vitest";
import {
  FlagError,
  environments,
  readManifest,
  readOverlay,
  type ManifestEntry,
  type Overlay,
} from "../flag/index.js";
import { contextWith } from "./command-support.js";
import { root } from "./flag-command-helpers.js";
import { flagStatesOf } from "./flow-constraint-flags.js";

// The flag domain reads the manifest and the overlays; it is stubbed, so these specs test only how this reader combines them into each flag's on state.
vi.mock("../flag/index.js", async (importOriginal) => ({
  FlagError: (await importOriginal<typeof import("../flag/index.js")>())
    .FlagError,
  environments: vi.fn(),
  readManifest: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("./flag-command-helpers.js");

const BASE = "/repo";
const context = contextWith({ fs: {} });

/** A manifest entry with only the name the reader reads. */
const entry = (name: string) => ({ name }) as unknown as ManifestEntry;

/** An environment overlay that turns on the given features and leaves the rest unnamed. */
const overlay = (environment: string, features: Record<string, boolean>) =>
  ({
    environment,
    path: `infra/environments/${environment}/environment.yaml`,
    text: "",
    features,
  }) as Overlay;

describe("flow constraint flags: each manifest flag's on state (#2167)", () => {
  it("reports a flag on when any environment overlay turns it on, and off otherwise", async () => {
    vi.mocked(root).mockResolvedValue(BASE);
    vi.mocked(readManifest).mockResolvedValue([
      entry("alpha"),
      entry("beta"),
      entry("gamma"),
    ]);
    vi.mocked(environments).mockResolvedValue(["local", "vps"]);
    vi.mocked(readOverlay).mockImplementation((_fs, _base, name) =>
      Promise.resolve(
        name === "local"
          ? overlay("local", { alpha: true, beta: false })
          : overlay("vps", { gamma: false }),
      ),
    );
    expect(await flagStatesOf(context)).toEqual([
      { flag: "alpha", on: true },
      { flag: "beta", on: false },
      { flag: "gamma", on: false },
    ]);
  });

  it("reads each environment's overlay under the repository root", async () => {
    vi.mocked(root).mockResolvedValue(BASE);
    vi.mocked(readManifest).mockResolvedValue([]);
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue(overlay("local", {}));
    await flagStatesOf(context);
    expect(environments).toHaveBeenCalledWith(context.deps.fs, BASE);
    expect(readOverlay).toHaveBeenCalledWith(context.deps.fs, BASE, "local");
  });

  it("reports no flag as on when no environment has an overlay", async () => {
    vi.mocked(root).mockResolvedValue(BASE);
    vi.mocked(readManifest).mockResolvedValue([entry("alpha")]);
    vi.mocked(environments).mockResolvedValue([]);
    expect(await flagStatesOf(context)).toEqual([{ flag: "alpha", on: false }]);
  });
});

describe("flow constraint flags: refusals (#2167)", () => {
  it("refuses with the flag domain's message when the manifest cannot be read", async () => {
    vi.mocked(root).mockResolvedValue(BASE);
    vi.mocked(environments).mockResolvedValue([]);
    vi.mocked(readManifest).mockRejectedValue(
      new FlagError("Cannot read infra/catalog/flags.yaml (ENOENT)."),
    );
    expect(await flagStatesOf(context)).toEqual({
      error: "Cannot read infra/catalog/flags.yaml (ENOENT).",
    });
  });

  it("lets an error that is not a flag refusal propagate", async () => {
    vi.mocked(root).mockResolvedValue(BASE);
    vi.mocked(environments).mockRejectedValue(new TypeError("boom"));
    await expect(flagStatesOf(context)).rejects.toThrow("boom");
  });
});
