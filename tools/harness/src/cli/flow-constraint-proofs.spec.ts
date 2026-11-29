import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FlagError,
  datedProofs,
  environments,
  readOverlay,
  type DatedProof,
  type Overlay,
  type ReleaseLock,
} from "../flag/index.js";
import { IdeaRepository } from "../idea/index.js";
import type { CommandContext } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { releaseLock, root } from "./flag-command-helpers.js";
import { verificationProofs } from "./flow-constraint-proofs.js";

// The flag domain owns which outcome is a proof (its own rule, as activation applies it); it is stubbed, so these specs test only what this reader hands it and how it maps the result.
vi.mock("../flag/index.js", async (importOriginal) => ({
  FlagError: (await importOriginal<typeof import("../flag/index.js")>())
    .FlagError,
  datedProofs: vi.fn(),
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("../idea/index.js");
vi.mock("./flag-command-helpers.js");

const BASE = "/repo";
const RELEASE: ReleaseLock = {
  cilium: { version: "1.0.0", digest: "sha256:aa" },
};
const context: CommandContext = contextWith({});

const overlay = (environment: string, production: boolean): Overlay => ({
  environment,
  path: `environments/${environment}/environment.yaml`,
  text: "",
  features: {},
  production,
});

const PROOF: DatedProof = {
  idea: "0012",
  path: "docs/ideas/0012-proof.md",
  source: "live-run",
  flag: "kore-live",
  environment: "kore-vps",
  at: new Date("2026-11-03T00:00:00Z"),
};

beforeEach(() => {
  vi.mocked(root).mockResolvedValue(BASE);
  vi.mocked(releaseLock).mockResolvedValue(RELEASE);
  vi.mocked(environments).mockResolvedValue(["kore-vps", "local"]);
  vi.mocked(readOverlay).mockImplementation((_fs, _root, environment) =>
    Promise.resolve(overlay(environment, environment === "kore-vps")),
  );
  vi.mocked(datedProofs).mockResolvedValue([PROOF]);
});

describe("verificationProofs: the proofs flag activation would count, as the flow constraint reads them (#2166)", () => {
  it("maps each of the flag domain's dated proofs to the flag, environment and day it starts a wait at", async () => {
    expect(await verificationProofs(context)).toEqual([
      {
        idea: "0012",
        flag: "kore-live",
        environment: "kore-vps",
        at: new Date("2026-11-03T00:00:00Z"),
      },
    ]);
  });

  it("hands the flag domain the release chart lock and each overlay's production mark", async () => {
    await verificationProofs(context);
    const [repo, release, production] =
      vi.mocked(datedProofs).mock.calls[0] ?? [];
    expect(repo).toBeInstanceOf(IdeaRepository);
    expect(vi.mocked(IdeaRepository)).toHaveBeenCalledWith(
      context.deps.fs,
      context.deps.clock,
      BASE,
    );
    expect(release).toBe(RELEASE);
    expect(production?.("kore-vps")).toBe(true);
    expect(production?.("local")).toBe(false);
    expect(production?.("no-overlay")).toBe(false);
  });

  it("returns the flag domain's refusal as an error, such as a chart lock it cannot read", async () => {
    vi.mocked(releaseLock).mockRejectedValue(
      new FlagError("Cannot read the release chart lock lock.json."),
    );
    expect(await verificationProofs(context)).toEqual({
      error: "Cannot read the release chart lock lock.json.",
    });
    expect(datedProofs).not.toHaveBeenCalled();
  });

  it("rethrows an error that is not the flag domain's", async () => {
    vi.mocked(datedProofs).mockRejectedValue(new Error("disk on fire"));
    await expect(verificationProofs(context)).rejects.toThrow("disk on fire");
  });
});
