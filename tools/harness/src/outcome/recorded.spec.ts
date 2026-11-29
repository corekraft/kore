import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  IdeaRepository,
  outcomeSection,
  type IdeaRecord,
} from "../idea/index.js";
import type { Clock } from "../runtime/index.js";
import { MemoryFileSystem } from "../testing/index.js";
import { recordedOutcomeOf, recordedOutcomeReader } from "./recorded.js";

// The idea domain's outcomeSection cuts the section out of an idea's text, and its repository reads the ideas: this unit takes what they give.
const { repo } = vi.hoisted(() => ({
  repo: { get: vi.fn(), source: vi.fn() },
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  IdeaRepository: vi.fn(function fakeRepository() {
    return repo;
  }),
  outcomeSection: vi.fn(),
}));

const RECORD: IdeaRecord = {
  number: "0004",
  slug: "roll-back-in-order",
  path: "docs/ideas/0004-roll-back-in-order.md",
  title: "Roll back in order",
  summary: "Roll the gateway back in order",
  hypothesis: "Rolling back converges",
  expectedOutcome: "Ingress served again",
  measurement: "Phase 4 of the live run",
  safetyPattern: "feature-flagged",
  date: "2026-11-15",
};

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

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(repo.get).mockResolvedValue(RECORD);
  vi.mocked(repo.source).mockResolvedValue("idea text");
  vi.mocked(outcomeSection).mockReturnValue(SECTION);
});

describe("recordedOutcomeOf reads back the outcome an idea records", () => {
  it("returns the fields, the summary and the idea's number and path as the tool wrote them", async () => {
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
    await recordedOutcomeOf(repo, "4");
    expect(repo.get).toHaveBeenCalledWith("4");
    expect(repo.source).toHaveBeenCalledWith(RECORD);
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
    const found = await recordedOutcomeOf(repo, "4");
    expect(found).toMatchObject({ result: "refuted", kind: "usage" });
    expect(found).not.toHaveProperty("flag");
    expect(found).not.toHaveProperty("environment");
  });

  it("returns undefined when the idea has no Outcome section", async () => {
    vi.mocked(outcomeSection).mockReturnValue(undefined);
    expect(await recordedOutcomeOf(repo, "4")).toBeUndefined();
  });

  it("returns undefined when the result, kind or source is not one the outcome tool writes", async () => {
    vi.mocked(outcomeSection).mockReturnValue(
      SECTION.replace("- Source: live-run", "- Source: a-hand-typed-source"),
    );
    expect(await recordedOutcomeOf(repo, "4")).toBeUndefined();
  });
});

describe("recordedOutcomeReader reads ideas' outcomes through a repository under the root", () => {
  it("opens the idea repository over the file system, clock and root, and reads the reference through it", async () => {
    const fs = new MemoryFileSystem();
    const clock: Clock = {
      now: () => new Date(0),
      sleep: () => Promise.resolve(),
    };
    const reader = recordedOutcomeReader(fs, clock, "/repo");
    expect(IdeaRepository).toHaveBeenCalledWith(fs, clock, "/repo");
    expect(await reader("4")).toMatchObject({
      idea: "0004",
      result: "confirmed",
    });
    expect(repo.get).toHaveBeenCalledWith("4");
  });
});
