import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeFields } from "../flag/index.js";
import { type IdeaRecord, outcomeSection } from "../idea/index.js";
import { headOutcomes } from "../judge/index.js";
import {
  flagsAdded,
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
    expect(await verifiedFlagsOnMain(API, REPO, LOCAL)).toEqual(
      new Set(["new-flag"]),
    );
  });

  it("counts an outcome recorded under an alias of local, the kubeContext the local overlay names", async () => {
    ideasOn([
      "docs/ideas/0007-new.md",
      { ...CONFIRMED_LOCAL, Environment: "k3d-kore-local" },
    ]);
    expect(await verifiedFlagsOnMain(API, REPO, LOCAL)).toEqual(
      new Set(["new-flag"]),
    );
  });

  it("does not count an outcome recorded for another environment", async () => {
    ideasOn([
      "docs/ideas/0007-new.md",
      { ...CONFIRMED_LOCAL, Environment: "production" },
    ]);
    expect((await verifiedFlagsOnMain(API, REPO, LOCAL)).has("new-flag")).toBe(
      false,
    );
  });

  it("does not count an inconclusive result", async () => {
    ideasOn([
      "docs/ideas/0007-new.md",
      { ...CONFIRMED_LOCAL, Result: "inconclusive" },
    ]);
    expect((await verifiedFlagsOnMain(API, REPO, LOCAL)).has("new-flag")).toBe(
      false,
    );
  });

  it("does not count an experiment, only a verification", async () => {
    ideasOn([
      "docs/ideas/0007-new.md",
      { ...CONFIRMED_LOCAL, Kind: "experiment" },
    ]);
    expect((await verifiedFlagsOnMain(API, REPO, LOCAL)).has("new-flag")).toBe(
      false,
    );
  });

  it("skips an idea record with no outcome section", async () => {
    ideasOn(["docs/ideas/0007-new.md", CONFIRMED_LOCAL]);
    vi.mocked(outcomeSection).mockReturnValueOnce(undefined);
    expect((await verifiedFlagsOnMain(API, REPO, LOCAL)).size).toBe(0);
  });

  it("reads the idea records at the main ref of the repository", async () => {
    ideasOn(["docs/ideas/0007-new.md", CONFIRMED_LOCAL]);
    await verifiedFlagsOnMain(API, REPO, LOCAL);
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
    expect(await verifiedFlagsOnMain(API, REPO, "vps", true)).toEqual(
      new Set(["new-flag"]),
    );
  });

  it("does not count a vps outcome whose source is an owner waiver", async () => {
    ideasOn([
      "docs/ideas/0007-new.md",
      { ...VPS_LIVE, Source: "owner-waiver" },
    ]);
    expect(
      (await verifiedFlagsOnMain(API, REPO, "vps", true)).has("new-flag"),
    ).toBe(false);
  });
});

function catalogWith(applies: string[]): string {
  return JSON.stringify({
    flags: [{ name: "new-flag", kind: "feature", applies }],
  });
}

function rulesFor(text: string) {
  return proofRulesOnMain(
    vi.fn(async (_args: readonly string[]) => text),
    REPO,
    42,
    ["new-flag"],
    LOCAL,
  );
}

describe("proofRulesOnMain gives each added flag the environment that proves it", () => {
  it.each([
    [["local", "vps"], { environment: "local", names: LOCAL, live: false }],
    [
      ["vps", "managed-example", "nonprod", "prod"],
      { environment: "vps", names: "vps", live: true },
    ],
    [
      ["prod", "nonprod"],
      { environment: "nonprod", names: "nonprod", live: true },
    ],
  ])(
    "gives a flag that applies to %j the lowest environment on the ladder that proves it",
    async (applies, rule) => {
      expect(await rulesFor(catalogWith(applies))).toEqual({
        kind: "rules",
        rules: new Map([["new-flag", rule]]),
      });
    },
  );

  it("reads the catalog on main as raw text", async () => {
    const api = vi.fn(async (_args: readonly string[]) =>
      catalogWith(["local"]),
    );
    await proofRulesOnMain(api, REPO, 42, ["new-flag"], LOCAL);
    expect(api).toHaveBeenCalledWith([
      "api",
      "-H",
      "Accept: application/vnd.github.raw",
      `repos/${REPO}/contents/infra/catalog/flags.yaml?ref=main`,
    ]);
  });

  it.each([
    [
      "the catalog on main does not list the flag",
      JSON.stringify({ flags: [] }),
      "is not listed in infra/catalog/flags.yaml on main",
    ],
    [
      "the flag applies to no environment on the ladder",
      catalogWith(["epyc-only"]),
      "applies to none of local, vps, managed-example, nonprod, prod",
    ],
    [
      "the catalog on main is not readable",
      "not json",
      "infra/catalog/flags.yaml on main cannot be read",
    ],
  ])("refuses when %s, and names the fix", async (_case, text, fragment) => {
    expect(await rulesFor(text)).toEqual({
      kind: "refused",
      refusals: [expect.stringContaining(`${fragment}`)],
    });
  });
});
