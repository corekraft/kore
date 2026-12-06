import { beforeEach, describe, expect, it, vi } from "vitest";
import { bundleMainRoot, type CliDeps } from "../runtime/index.js";
import { gateNone, parseDeclaration, type Declaration } from "./declaration.js";
import { hintsFor } from "./hints.js";
import { flagSources } from "./manifest-source.js";
import { patternNoneOn } from "./pattern-none-flag.js";
import { provesAtBase } from "./proof-at-base.js";
import { declarationOf, hintsOf } from "./precheck-pattern.js";

vi.mock("../runtime/index.js", () => ({ bundleMainRoot: vi.fn() }));
vi.mock("./declaration.js", async (original) => ({
  ...(await original<typeof import("./declaration.js")>()),
  parseDeclaration: vi.fn(),
  gateNone: vi.fn(),
}));
vi.mock("./hints.js", () => ({ hintsFor: vi.fn() }));
vi.mock("./manifest-source.js", () => ({ flagSources: vi.fn() }));
vi.mock("./pattern-none-flag.js", () => ({ patternNoneOn: vi.fn() }));
vi.mock("./proof-at-base.js", () => ({ provesAtBase: vi.fn() }));

const fs = { name: "fs" };
const deps = { fs } as unknown as CliDeps;
const NONE: Declaration = {
  ok: true,
  pattern: "none",
  idea: undefined,
  expandStep: undefined,
  reason: "No pattern fits.",
};
const FLAGGED: Declaration = {
  ok: true,
  pattern: "feature-flagged",
  idea: undefined,
  expandStep: undefined,
};
const VIEW = { baseSha: "base0", body: "the body", headSha: "head1" };
const SOURCES = { overlays: [], constants: [] };

beforeEach(() => {
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(patternNoneOn).mockResolvedValue(false);
  vi.mocked(flagSources).mockResolvedValue(SOURCES);
  vi.mocked(hintsFor).mockReturnValue({ flags: [] });
  vi.mocked(provesAtBase).mockReturnValue(true);
});

describe("declarationOf reads the none flag only for a body that declares none", () => {
  it("returns another pattern's declaration without reading the flag", async () => {
    vi.mocked(parseDeclaration).mockReturnValue(FLAGGED);
    vi.mocked(gateNone).mockImplementation((d) => d);
    expect(await declarationOf(deps, "body")).toEqual(FLAGGED);
    expect(patternNoneOn).not.toHaveBeenCalled();
  });

  it("returns a refusal unchanged, reading no flag", async () => {
    const refused = { ok: false, reason: "no pattern" } as const;
    vi.mocked(parseDeclaration).mockReturnValue(refused);
    expect(await declarationOf(deps, "body")).toEqual(refused);
    expect(patternNoneOn).not.toHaveBeenCalled();
  });

  it("gates none by the flag as it is read from the main checkout", async () => {
    vi.mocked(parseDeclaration).mockReturnValue(NONE);
    vi.mocked(gateNone).mockReturnValue({ ok: false, reason: "refused" });
    expect(await declarationOf(deps, "body")).toEqual({
      ok: false,
      reason: "refused",
    });
    expect(patternNoneOn).toHaveBeenCalledWith(fs, "/main");
    expect(gateNone).toHaveBeenCalledWith(NONE, false);
  });

  it("passes none through once the flag is on", async () => {
    vi.mocked(parseDeclaration).mockReturnValue(NONE);
    vi.mocked(patternNoneOn).mockResolvedValue(true);
    vi.mocked(gateNone).mockImplementation((d) => d);
    expect(await declarationOf(deps, "body")).toEqual(NONE);
    expect(gateNone).toHaveBeenCalledWith(NONE, true);
  });
});

describe("hintsOf adds the merge-base proof for none", () => {
  it("adds provenAtBase, read from the body and the head, for none", async () => {
    vi.mocked(provesAtBase).mockReturnValue(false);
    const hints = await hintsOf("none", {} as never, "repo", VIEW, []);
    expect(provesAtBase).toHaveBeenCalledWith("the body", "head1");
    expect(hints).toEqual({ flags: [], provenAtBase: false });
  });

  it("reads the flag sources for none, as for feature-flagged", async () => {
    await hintsOf("none", {} as never, "repo", VIEW, []);
    expect(flagSources).toHaveBeenCalledWith({}, "repo", "base0", "head1");
    expect(hintsFor).toHaveBeenCalledWith("none", [], [], []);
  });

  it("leaves another pattern's hints alone, with no proof and no flag sources for expand-contract", async () => {
    const hints = await hintsOf(
      "expand-contract",
      {} as never,
      "repo",
      VIEW,
      [],
    );
    expect(provesAtBase).not.toHaveBeenCalled();
    expect(flagSources).not.toHaveBeenCalled();
    expect(hints).toEqual({ flags: [] });
  });
});
