import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeFields } from "../flag/index.js";
import { type IdeaRecord, outcomeSection } from "../idea/index.js";
import { headOutcomes } from "../judge/index.js";
import {
  flagsAdded,
  type ProofRule,
  proofRulesOnMain,
  verifiedFlagsOnMain,
} from "./judge-expand-proof-outcomes.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  headOutcomes: vi.fn(),
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  outcomeSection: vi.fn(),
}));
vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  outcomeFields: vi.fn(),
}));

const REPO = "corekraft/kore";
const API = vi.fn(async (_args: readonly string[]) => "");
const LOCAL = ["local", "k3d-kore-local"];
const CATALOG = "infra/catalog/flags.yaml";
const LOCAL_RULE: ProofRule = {
  environment: "local",
  names: LOCAL,
  live: false,
};
const VPS_RULE: ProofRule = { environment: "vps", names: "vps", live: true };

function rules(rule: ProofRule = LOCAL_RULE): Map<string, ProofRule> {
  return new Map([["new-flag", rule]]);
}

function catalogApi(text: string) {
  return vi.fn(async (_args: readonly string[]) => text);
}

function catalogOf(flags: Record<string, string[]>): string {
  return JSON.stringify({
    flags: Object.entries(flags).map(([name, applies]) => ({
      name,
      kind: "feature",
      applies,
    })),
  });
}

function recordOf(path: string): IdeaRecord {
  return {
    number: "0007",
    slug: "new",
    path,
    title: "",
    summary: "",
    hypothesis: "",
    expectedOutcome: "",
    measurement: "",
    safetyPattern: "",
    date: "",
  };
}

function ideasOn(
  ...ideas: [path: string, fields: Record<string, string>][]
): void {
  const texts = new Map<string, string>();
  const fieldsByText = new Map<string, Map<string, string>>();
  ideas.forEach(([path, fields], index) => {
    const text = `outcome ${index}`;
    texts.set(path, text);
    fieldsByText.set(text, new Map(Object.entries(fields)));
  });
  vi.mocked(headOutcomes).mockReturnValue({
    list: async () => ideas.map(([path]) => recordOf(path)),
    source: async (record) => texts.get(record.path) ?? "",
  });
  vi.mocked(outcomeFields).mockImplementation(
    (text) => fieldsByText.get(text) ?? new Map(),
  );
}

const CONFIRMED_LOCAL = {
  Kind: "verification",
  Result: "confirmed",
  Environment: "local",
  Flag: "new-flag",
};

beforeEach(() => {
  vi.mocked(outcomeSection).mockImplementation((text) => text);
});

describe("flagsAdded reads the flag names a catalog diff adds", () => {
  it("names a flag the patch adds and leaves out one it removes", () => {
    const patch =
      '+      "name": "new-flag",\n-      "name": "old-flag",\n+      "name": "moved",\n-      "name": "moved",\n';
    expect(flagsAdded(patch)).toEqual(["new-flag"]);
  });

  it("returns undefined for an empty patch, so the caller can refuse", () => {
    expect(flagsAdded("")).toBeUndefined();
  });

  it("returns no names for a patch that adds no flag", () => {
    expect(flagsAdded('+      "applies": ["local"],\n')).toEqual([]);
  });
});

describe("verifiedFlagsOnMain counts only a confirmed verification in the environment's names", () => {
  it("counts a flag whose idea record on main confirms it locally", async () => {
    ideasOn(["docs/ideas/0007-new.md", CONFIRMED_LOCAL]);
    expect(await verifiedFlagsOnMain(API, REPO, rules())).toEqual(
      new Set(["new-flag"]),
    );
  });

  it("counts an outcome recorded under an alias of local, the kubeContext the local overlay names", async () => {
    ideasOn([
      "docs/ideas/0007-new.md",
      { ...CONFIRMED_LOCAL, Environment: "k3d-kore-local" },
    ]);
    expect(await verifiedFlagsOnMain(API, REPO, rules())).toEqual(
      new Set(["new-flag"]),
    );
  });

  it("does not count an outcome recorded for another environment", async () => {
    ideasOn([
      "docs/ideas/0007-new.md",
      { ...CONFIRMED_LOCAL, Environment: "production" },
    ]);
    expect(
      (await verifiedFlagsOnMain(API, REPO, rules())).has("new-flag"),
    ).toBe(false);
  });

  it("does not count an inconclusive result", async () => {
    ideasOn([
      "docs/ideas/0007-new.md",
      { ...CONFIRMED_LOCAL, Result: "inconclusive" },
    ]);
    expect(
      (await verifiedFlagsOnMain(API, REPO, rules())).has("new-flag"),
    ).toBe(false);
  });

  it("does not count an experiment, only a verification", async () => {
    ideasOn([
      "docs/ideas/0007-new.md",
      { ...CONFIRMED_LOCAL, Kind: "experiment" },
    ]);
    expect(
      (await verifiedFlagsOnMain(API, REPO, rules())).has("new-flag"),
    ).toBe(false);
  });

  it("skips an idea record with no outcome section", async () => {
    ideasOn(["docs/ideas/0007-new.md", CONFIRMED_LOCAL]);
    vi.mocked(outcomeSection).mockReturnValueOnce(undefined);
    expect((await verifiedFlagsOnMain(API, REPO, rules())).size).toBe(0);
  });

  it("reads the idea records at the main ref of the repository", async () => {
    ideasOn(["docs/ideas/0007-new.md", CONFIRMED_LOCAL]);
    await verifiedFlagsOnMain(API, REPO, rules());
    expect(headOutcomes).toHaveBeenCalledWith(API, REPO, "main");
  });
});

describe("verifiedFlagsOnMain counts a flag off local only by a live run in its own environment", () => {
  const VPS_LIVE = {
    ...CONFIRMED_LOCAL,
    Environment: "vps",
    Source: "live-run",
  };

  it("counts a vps-only flag that a confirmed vps live run proves on main", async () => {
    ideasOn(["docs/ideas/0007-new.md", VPS_LIVE]);
    expect(await verifiedFlagsOnMain(API, REPO, rules(VPS_RULE))).toEqual(
      new Set(["new-flag"]),
    );
  });

  it("does not count a vps outcome whose source is an owner waiver", async () => {
    ideasOn([
      "docs/ideas/0007-new.md",
      { ...VPS_LIVE, Source: "owner-waiver" },
    ]);
    expect(
      (await verifiedFlagsOnMain(API, REPO, rules(VPS_RULE))).has("new-flag"),
    ).toBe(false);
  });

  it("does not count a local outcome for a vps-only flag", async () => {
    ideasOn(["docs/ideas/0007-new.md", CONFIRMED_LOCAL]);
    expect(
      (await verifiedFlagsOnMain(API, REPO, rules(VPS_RULE))).has("new-flag"),
    ).toBe(false);
  });

  it("does not count a vps outcome for a flag that applies to local", async () => {
    ideasOn(["docs/ideas/0007-new.md", VPS_LIVE]);
    expect(
      (await verifiedFlagsOnMain(API, REPO, rules(LOCAL_RULE))).has("new-flag"),
    ).toBe(false);
  });
});

describe("proofRulesOnMain gives each added flag the environment that proves it", () => {
  it("reads the catalog on main as raw text", async () => {
    const api = catalogApi(catalogOf({ "new-flag": ["local"] }));
    await proofRulesOnMain(api, REPO, 42, ["new-flag"], LOCAL);
    expect(api).toHaveBeenCalledWith([
      "api",
      "-H",
      "Accept: application/vnd.github.raw",
      `repos/${REPO}/contents/${CATALOG}?ref=main`,
    ]);
  });

  it("gives a flag that applies to local the local names, with no live-run requirement", async () => {
    const api = catalogApi(catalogOf({ "new-flag": ["local", "vps"] }));
    expect(await proofRulesOnMain(api, REPO, 42, ["new-flag"], LOCAL)).toEqual({
      kind: "rules",
      rules: new Map([["new-flag", LOCAL_RULE]]),
    });
  });

  it("gives a flag with no local applies the lowest environment of its list on the ladder, by live run", async () => {
    const api = catalogApi(
      catalogOf({ "new-flag": ["vps", "managed-example", "nonprod", "prod"] }),
    );
    expect(await proofRulesOnMain(api, REPO, 42, ["new-flag"], LOCAL)).toEqual({
      kind: "rules",
      rules: new Map([["new-flag", VPS_RULE]]),
    });
  });

  it("gives a flag that applies to nonprod and prod the nonprod environment, by live run", async () => {
    const api = catalogApi(catalogOf({ "new-flag": ["prod", "nonprod"] }));
    expect(await proofRulesOnMain(api, REPO, 42, ["new-flag"], LOCAL)).toEqual({
      kind: "rules",
      rules: new Map([
        ["new-flag", { environment: "nonprod", names: "nonprod", live: true }],
      ]),
    });
  });

  it("refuses a flag the catalog on main does not list, and names the fix", async () => {
    const api = catalogApi(catalogOf({ "other-flag": ["local"] }));
    const result = await proofRulesOnMain(api, REPO, 42, ["new-flag"], LOCAL);
    expect(result).toEqual({
      kind: "refused",
      refusals: [
        `flag new-flag, added by expand PR #42, is not listed in ${CATALOG} on main, so no environment can prove it. Put its entry back on main, then rerun \`harness judge expand-proof 42\`.`,
      ],
    });
  });

  it("refuses a flag that applies to no environment on the ladder, and names the fix", async () => {
    const api = catalogApi(catalogOf({ "new-flag": ["epyc-only"] }));
    const result = await proofRulesOnMain(api, REPO, 42, ["new-flag"], LOCAL);
    expect(result).toEqual({
      kind: "refused",
      refusals: [
        `flag new-flag applies to none of local, vps, managed-example, nonprod, prod in ${CATALOG} on main, so no environment can prove it. List the environment it runs in, then rerun \`harness judge expand-proof 42\`.`,
      ],
    });
  });

  it("refuses an unreadable catalog on main, and names the fix", async () => {
    const api = catalogApi("not json");
    const result = await proofRulesOnMain(api, REPO, 42, ["new-flag"], LOCAL);
    expect(result.kind).toBe("refused");
    expect(
      result.kind === "refused" ? result.refusals.join("\n") : "",
    ).toContain(
      `${CATALOG} on main cannot be read, so the environment that proves each flag it adds is unknown`,
    );
  });
});
