import { beforeEach, describe, expect, it, vi } from "vitest";
import { bundleMainRoot, type CliDeps } from "../runtime/index.js";
import { gateNone, parseDeclaration, type Declaration } from "./declaration.js";
import { hintsFor } from "./hints.js";
import { flagSources, type Api } from "./manifest-source.js";
import { overlayEditGatesOf } from "./overlay-edit-sources.js";
import { patternNoneOn } from "./pattern-none-flag.js";
import { provesAtBase } from "./proof-at-base.js";
import { closedIssues } from "./none-evidence.js";
import { componentsFor } from "./component-sources.js";
import {
  COMPONENT_RULE,
  NO_COMPONENTS,
  type ComponentReader,
} from "./component-reach.js";
import { declarationOf, hintsOf, verdictReport } from "./precheck-pattern.js";

vi.mock("../runtime/index.js", () => ({ bundleMainRoot: vi.fn() }));
vi.mock("./component-sources.js", () => ({ componentsFor: vi.fn() }));
vi.mock("./declaration.js", async (original) => ({
  ...(await original<typeof import("./declaration.js")>()),
  parseDeclaration: vi.fn(),
  gateNone: vi.fn(),
}));
vi.mock("./hints.js", () => ({ hintsFor: vi.fn() }));
vi.mock("./manifest-source.js", () => ({
  flagSources: vi.fn(),
  gateTextsOf: vi.fn(),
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

describe("hintsOf adds the component reader that componentsFor gives for feature-flagged", () => {
  const READER: ComponentReader = {
    components: () => [],
    sources: () => [],
    importsOf: () => [],
  };

  beforeEach(() => {
    vi.mocked(componentsFor).mockResolvedValue(NO_COMPONENTS);
  });

  it("adds the component reader to the gates of feature-flagged", async () => {
    vi.mocked(componentsFor).mockResolvedValue(READER);
    const api = vi.fn<Api>();
    await hintsOf(
      "feature-flagged",
      api,
      "corekraft/kore",
      { ...VIEW, body: "" },
      [],
    );
    expect(componentsFor).toHaveBeenCalledWith(
      api,
      "corekraft/kore",
      expect.objectContaining({ baseSha: "base0", headSha: "head1" }),
      SOURCES.overlays,
    );
    expect(hintsFor).toHaveBeenCalledWith(
      "feature-flagged",
      [],
      [],
      [],
      expect.objectContaining({ components: READER }),
    );
  });

  it("reads no component reader for another pattern", async () => {
    await hintsOf(
      "dark-launched",
      vi.fn<Api>(),
      "corekraft/kore",
      { ...VIEW, body: "" },
      [],
    );
    expect(componentsFor).not.toHaveBeenCalled();
  });
});

describe("verdictReport adds the component audit beside the upstream audit", () => {
  const PATH = "tools/kore/src/cluster/canary-probe.ts";
  const DETAIL = `${PATH} is reached only through kore-canary-prober, whose flag canary-prober is off in every overlay; reported, not sent back`;
  const AUDIT = {
    item: COMPONENT_RULE,
    file: PATH,
    detail: DETAIL,
    gate: "kore-canary-prober",
    flags: "canary-prober",
  };
  const COMPONENT = {
    rule: COMPONENT_RULE,
    file: PATH,
    detail: DETAIL,
    gate: "kore-canary-prober",
    flags: "canary-prober",
  };
  const UPSTREAM = {
    rule: "judge-upstream-gate",
    file: "tools/kore/src/cli/commands-backup-data.ts",
    detail: "would pass",
    gate: "dataBackupCommand in tools/kore/src/cli/commands-backup-data.ts",
    flags: "database-backups",
  };

  it("names the file, the component and the flag in the audit it adds", () => {
    expect(
      verdictReport({ componentAudit: COMPONENT } as const, {}),
    ).toMatchObject({ audits: [expect.objectContaining(AUDIT)] });
  });

  it("keeps the upstream audit and the component audit in one list, upstream first", () => {
    const report = verdictReport(
      { upstreamAudit: UPSTREAM, componentAudit: COMPONENT } as const,
      {},
    );
    expect(report.audits?.map((audit) => audit.item)).toStrictEqual([
      "judge-upstream-gate",
      COMPONENT_RULE,
    ]);
  });

  it("adds no audits key when no gate is reported", () => {
    expect(verdictReport({}, {})).not.toHaveProperty("audits");
  });
});
