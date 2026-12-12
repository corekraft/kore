import { beforeEach, describe, expect, it, vi } from "vitest";
import { outcomeFields } from "../flag/index.js";
import { type IdeaRecord, outcomeSection } from "../idea/index.js";
import { headOutcomes } from "../judge/index.js";
import {
  flagsAdded,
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
