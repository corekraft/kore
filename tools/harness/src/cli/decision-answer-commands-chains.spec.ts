import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  answerFlagsOf,
  decideOne,
  repoName,
} from "./decision-answer-decide.js";
import {
  REPO,
  harness,
  issue,
  run,
  setUpDecisions,
} from "./decision-answer-support.js";
import { readGraphIssues } from "../plan/index.js";

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("./poll-helpers.js", () => ({ ownerLogin: vi.fn() }));
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));
vi.mock("./decision-answer-decide.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./decision-answer-decide.js")>()),
  answerFlagsOf: vi.fn(),
  decideOne: vi.fn(),
  repoName: vi.fn(),
}));
vi.mock("./decision-answer-lines.js", () => ({ lineOf: vi.fn() }));
vi.mock("./decision-answer-spawned.js", () => ({ spawnedOf: vi.fn() }));

const FLAGS = {
  twoWayOn: true,
  readingOn: false,
  chains: { listOfKind: vi.fn() },
};

beforeEach(() => {
  setUpDecisions();
  vi.mocked(repoName).mockResolvedValue({ value: REPO });
  vi.mocked(readGraphIssues).mockResolvedValue([issue(12)]);
  vi.mocked(decideOne).mockResolvedValue({
    value: { outcome: "none", reason: "no reply" },
  });
});

describe("decision answer with the flags answerFlagsOf reads", () => {
  it("hands them, chains included, to decideOne", async () => {
    vi.mocked(answerFlagsOf).mockResolvedValue(FLAGS);

    await run()?.run(harness().ctx);

    expect(vi.mocked(decideOne).mock.calls[0]?.[4]).toBe(FLAGS);
  });

  it("stops with their error and decides nothing", async () => {
    vi.mocked(answerFlagsOf).mockResolvedValue({ error: "no ledger" });
    const { ctx, err } = harness();

    expect(await run()?.run(ctx)).toBe(1);
    expect(err()).toContain("no ledger");
    expect(decideOne).not.toHaveBeenCalled();
  });
});
