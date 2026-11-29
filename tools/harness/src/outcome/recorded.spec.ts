import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  IdeaRepository,
  outcomeSection,
  type IdeaRecord,
} from "../idea/index.js";
import { recordedOutcomeOf, recordedOutcomeReader } from "./recorded.js";

// The idea domain's outcomeSection cuts the section out of an idea's text, and its repository reads the ideas: this unit takes what they give.
vi.mock("../idea/index.js", () => ({
  IdeaRepository: vi.fn(),
  outcomeSection: vi.fn(),
}));

const RECORD = {
  number: "0004",
  path: "docs/ideas/0004-roll-back-in-order.md",
} as IdeaRecord;

const SECTION = [
  "## Outcome",
  "",
  "- Result: confirmed",
  "- Kind: verification",
  "- Source: live-run",
  "- Flag: gateway-rollback-order",
  "- Environment: kore-vps",
  "- Evidence: https://github.com/corekraft/kore/issues/2199#issuecomment-1",
  "- Recorded: 2026-11-29",
  "",
  "Live phase 4 rollback converged on kore-vps.",
].join("\n");

/** An idea repository that holds the record and the text given for it. */
function repoHolding(text: string) {
  const get = vi.fn(() => Promise.resolve(RECORD));
  const source = vi.fn(() => Promise.resolve(text));
  return {
    repo: { get, source } as unknown as IdeaRepository,
    get,
    source,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(outcomeSection).mockReturnValue(SECTION);
});

describe("recordedOutcomeOf reads back the outcome an idea records", () => {
  it("returns the fields, the summary and the idea's number and path as the tool wrote them", async () => {
    const { repo } = repoHolding("idea text");
    expect(await recordedOutcomeOf(repo, "4")).toEqual({
      idea: "0004",
      path: "docs/ideas/0004-roll-back-in-order.md",
      result: "confirmed",
      kind: "verification",
      source: "live-run",
      flag: "gateway-rollback-order",
      environment: "kore-vps",
      evidence: "https://github.com/corekraft/kore/issues/2199#issuecomment-1",
      recorded: "2026-11-29",
      summary: "Live phase 4 rollback converged on kore-vps.",
    });
  });

  it("reads the idea through the repository by the reference given, then its own section", async () => {
    const { repo, get, source } = repoHolding("idea text");
    await recordedOutcomeOf(repo, "4");
    expect(get).toHaveBeenCalledWith("4");
    expect(source).toHaveBeenCalledWith(RECORD);
    expect(outcomeSection).toHaveBeenCalledWith("idea text");
  });

  it("leaves the flag and environment out of an outcome that names neither", async () => {
    vi.mocked(outcomeSection).mockReturnValue(
      [
        "## Outcome",
        "",
        "- Result: refuted",
        "- Kind: usage",
        "- Source: journal",
        "- Evidence: journal entry 12",
        "- Recorded: 2026-11-29",
        "",
        "Usage was lower than expected.",
      ].join("\n"),
    );
    const { repo } = repoHolding("idea text");
    const found = await recordedOutcomeOf(repo, "4");
    expect(found).toMatchObject({ result: "refuted", kind: "usage" });
    expect(found).not.toHaveProperty("flag");
    expect(found).not.toHaveProperty("environment");
  });

  it("returns undefined when the idea has no Outcome section", async () => {
    vi.mocked(outcomeSection).mockReturnValue(undefined);
    const { repo } = repoHolding("idea text");
    expect(await recordedOutcomeOf(repo, "4")).toBeUndefined();
  });

  it("returns undefined when the result, kind or source is not one the outcome tool writes", async () => {
    vi.mocked(outcomeSection).mockReturnValue(
      SECTION.replace("- Source: live-run", "- Source: a-hand-typed-source"),
    );
    const { repo } = repoHolding("idea text");
    expect(await recordedOutcomeOf(repo, "4")).toBeUndefined();
  });
});

describe("recordedOutcomeReader reads ideas' outcomes through a repository under the root", () => {
  it("opens the idea repository over the file system, clock and root, and reads the reference through it", async () => {
    const { repo, get } = repoHolding("idea text");
    // A constructor that hands back the holding repository, so `new` yields it.
    vi.mocked(IdeaRepository).mockImplementation(
      class {
        constructor() {
          return repo;
        }
      } as unknown as typeof IdeaRepository,
    );
    const fs = { readFile: vi.fn() };
    const clock = { now: vi.fn() };
    const reader = recordedOutcomeReader(fs as never, clock as never, "/repo");
    expect(IdeaRepository).toHaveBeenCalledWith(fs, clock, "/repo");
    expect(await reader("4")).toMatchObject({
      idea: "0004",
      result: "confirmed",
    });
    expect(get).toHaveBeenCalledWith("4");
  });
});
