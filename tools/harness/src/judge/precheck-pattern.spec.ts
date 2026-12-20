import { beforeEach, describe, expect, it, vi } from "vitest";
import { bundleMainRoot, type CliDeps } from "../runtime/index.js";
import { gateNone, parseDeclaration, type Declaration } from "./declaration.js";
import { hintsFor } from "./hints.js";
import {
  flagSources,
  withDeclaredAppFlags,
  type Api,
} from "./manifest-source.js";
import { overlayEditGatesOf } from "./overlay-edit-sources.js";
import { patternNoneOn } from "./pattern-none-flag.js";
import { provesAtBase } from "./proof-at-base.js";
import { closedIssues } from "./none-evidence.js";
import { declarationOf, hintsOf } from "./precheck-pattern.js";

vi.mock("../runtime/index.js", () => ({ bundleMainRoot: vi.fn() }));
vi.mock("./declaration.js", async (original) => ({
  ...(await original<typeof import("./declaration.js")>()),
  parseDeclaration: vi.fn(),
  gateNone: vi.fn(),
}));
vi.mock("./hints.js", () => ({ hintsFor: vi.fn() }));
vi.mock("./manifest-source.js", () => ({
  flagSources: vi.fn(),
  gateTextsOf: vi.fn(),
  withDeclaredAppFlags: vi.fn(),
}));
vi.mock("./overlay-edit-sources.js", () => ({ overlayEditGatesOf: vi.fn() }));
vi.mock("./pattern-none-flag.js", () => ({ patternNoneOn: vi.fn() }));
vi.mock("./proof-at-base.js", () => ({ provesAtBase: vi.fn() }));
vi.mock("./none-evidence.js", () => ({ closedIssues: vi.fn() }));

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
  vi.mocked(withDeclaredAppFlags).mockImplementation(
    (_api, _repo, _base, _head, overlays) => Promise.resolve([...overlays]),
  );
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

describe("hintsOf reads the title and the closed issues for none only", () => {
  const CLOSES = [{ number: 3431, owner: "corekraft", name: "kore" }];
  const CLOSED = [{ ref: "corekraft/kore#3431", own: true, labels: ["bug"] }];

  it("adds the title and the closed issues that closedIssues reads, for none", async () => {
    const api = vi.fn<Api>();
    vi.mocked(closedIssues).mockResolvedValue(CLOSED);
    const hints = await hintsOf(
      "none",
      api,
      "corekraft/kore",
      { ...VIEW, title: "fix: stop the gate", closes: CLOSES },
      [],
    );
    expect(closedIssues).toHaveBeenCalledExactlyOnceWith(
      api,
      "corekraft/kore",
      CLOSES,
    );
    expect(hints).toEqual({
      flags: [],
      provenAtBase: true,
      title: "fix: stop the gate",
      closedIssues: CLOSED,
      unreadableFlagSources: [],
    });
  });

  it("reads no closed issue when the closing references cannot be read", async () => {
    const hints = await hintsOf(
      "none",
      vi.fn<Api>(),
      "corekraft/kore",
      { ...VIEW, title: "fix: stop the gate" },
      [],
    );
    expect(closedIssues).not.toHaveBeenCalled();
    expect(hints.closedIssues).toBeUndefined();
  });

  it("reads no closed issue and adds no title for another pattern", async () => {
    const hints = await hintsOf(
      "feature-flagged",
      vi.fn<Api>(),
      "corekraft/kore",
      { ...VIEW, title: "fix: stop", closes: CLOSES },
      [],
    );
    expect(closedIssues).not.toHaveBeenCalled();
    expect(hints).not.toHaveProperty("title");
  });
});

describe("hintsOf adds the merge-base proof for none", () => {
  it("adds provenAtBase, read from the body and the head, for none", async () => {
    vi.mocked(provesAtBase).mockReturnValue(false);
    const hints = await hintsOf("none", {} as never, "repo", VIEW, []);
    expect(provesAtBase).toHaveBeenCalledWith("the body", "head1");
    expect(hints).toEqual({
      flags: [],
      provenAtBase: false,
      unreadableFlagSources: [],
    });
  });

  it("names each flag source that cannot be read, for none", async () => {
    vi.mocked(flagSources).mockResolvedValue({
      overlays: [],
      constants: [],
      unreadable: ["tools/kore/src/config/features.ts"],
    });
    const hints = await hintsOf("none", vi.fn<Api>(), "repo", VIEW, []);
    expect(hints.unreadableFlagSources).toEqual([
      "tools/kore/src/config/features.ts",
    ]);
  });

  it("reads the flag sources for none, as for feature-flagged", async () => {
    await hintsOf("none", {} as never, "repo", VIEW, []);
    expect(flagSources).toHaveBeenCalledWith({}, "repo", "base0", "head1", []);
    expect(hintsFor).toHaveBeenCalledWith(
      "none",
      [],
      [],
      [],
      expect.anything(),
    );
  });

  it("declares the app flags into the overlays for feature-flagged only", async () => {
    vi.mocked(withDeclaredAppFlags).mockClear();
    await hintsOf("feature-flagged", {} as never, "repo", VIEW, []);
    expect(withDeclaredAppFlags).toHaveBeenCalledWith(
      {},
      "repo",
      "base0",
      "head1",
      SOURCES.overlays,
    );
    await hintsOf("none", {} as never, "repo", VIEW, []);
    expect(withDeclaredAppFlags).toHaveBeenCalledTimes(1);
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

describe("hintsOf adds the overlay edit gates that the reader gives for feature-flagged", () => {
  const EDIT = { catalog: "{}", befores: new Map<string, string>() };

  it("adds the overlay edit gate the reader gives to the hints", async () => {
    vi.mocked(overlayEditGatesOf).mockResolvedValue({ overlayEdit: EDIT });
    await hintsOf(
      "feature-flagged",
      vi.fn<Api>(),
      "corekraft/kore",
      { ...VIEW, body: "" },
      [],
    );
    expect(hintsFor).toHaveBeenCalledWith(
      "feature-flagged",
      [],
      [],
      [],
      expect.objectContaining({ overlayEdit: EDIT }),
    );
  });
});
