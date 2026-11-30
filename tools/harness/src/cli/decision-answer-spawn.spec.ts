import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  decisionFreeTextReadbackOn,
  decisionTwoWayCheckOn,
  type AnswerSpawn,
} from "../decision/index.js";
import { readGraphIssues } from "../plan/index.js";
import { decideOne, repoName } from "./decision-answer-decide.js";
import { lineOf } from "./decision-answer-lines.js";
import { spawnedOf } from "./decision-answer-spawned.js";
import {
  REPO,
  harness,
  issue,
  run,
  setUpDecisions,
} from "./decision-answer-support.js";

// The command is the unit (#2259, slice 3): the per-decision answer (decideOne), the spawn step (spawnedOf) and the
// line each report is printed by are mocked. What is asserted: one free-text reply hands its spawn to the spawn
// step exactly once, a rerun hands it nothing, a dry run is passed on as a dry run, and with decision-free-text-readback
// off each reply is read with the reading rules off, as on main, whatever decision-two-way-check says. The spawn's own calls are
// decision-answer-spawned.spec.ts's and decision-answer-researcher.spec.ts's.

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));
vi.mock("./decision-answer-decide.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./decision-answer-decide.js")>()),
  decideOne: vi.fn(),
  repoName: vi.fn(),
}));
vi.mock("./decision-answer-lines.js", () => ({
  lineOf: vi.fn(),
}));
vi.mock("./decision-answer-spawned.js", () => ({
  spawnedOf: vi.fn(),
}));

const SPAWN: AnswerSpawn = {
  outcome: "spawn",
  issue: 12,
  name: "reading-12-1764410405",
  brief: "Read back the owner's free-text reply on decision #12.",
  reason:
    "one researcher reads the owner's reply on #12 back; nothing closes until its reading is posted",
};
const REPORT = {
  issue: 12,
  name: SPAWN.name,
  reason: SPAWN.reason,
};

beforeEach(() => {
  setUpDecisions();
  vi.mocked(repoName).mockResolvedValue({ value: REPO });
  vi.mocked(lineOf).mockReturnValue("the line lineOf prints for the report");
});

describe("decision answer hands a free-text reply's spawn on once per reply", () => {
  it("passes the spawn to the spawn step exactly once for the reply, with the runner and the repository", async () => {
    vi.mocked(decideOne).mockResolvedValue({ value: SPAWN });
    vi.mocked(spawnedOf).mockResolvedValue({
      value: { ...REPORT, outcome: "spawned", remove: [] },
    });
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(spawnedOf).toHaveBeenCalledTimes(1);
    expect(spawnedOf).toHaveBeenCalledWith(
      ctx.deps,
      { repo: REPO, cwd: "/repo" },
      false,
      SPAWN,
    );
  });

  it("hands nothing on a rerun whose reply already has its reading, so no second researcher starts", async () => {
    vi.mocked(decideOne).mockResolvedValue({
      value: {
        outcome: "none",
        reason: "#12 is one-way, so its reading waits",
      },
    });
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(spawnedOf).not.toHaveBeenCalled();
  });

  it("a dry run is passed on as a dry run, and reports the researcher it would start", async () => {
    vi.mocked(decideOne).mockResolvedValue({ value: SPAWN });
    const would = {
      value: { ...REPORT, outcome: "would-spawn" as const, remove: [] },
    };
    vi.mocked(spawnedOf).mockResolvedValue(would);
    const { ctx } = harness({ "dry-run": true });

    await run()?.run(ctx);

    expect(spawnedOf).toHaveBeenCalledWith(
      expect.anything(),
      { repo: REPO, cwd: "/repo" },
      true,
      SPAWN,
    );
    expect(lineOf).toHaveBeenCalledWith(would.value);
  });
});

describe("decision answer's reading rules follow decision-free-text-readback, not the two-way check", () => {
  it("with decision-free-text-readback off, each reply is read with the reading rules off and starts no researcher, as on main, even with decision-two-way-check on", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(true);
    vi.mocked(decisionFreeTextReadbackOn).mockResolvedValue(false);
    vi.mocked(decideOne).mockResolvedValue({
      value: { outcome: "not-handled", issue: 12, message: "Not handled yet" },
    });
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(decideOne).toHaveBeenCalledWith(
      ctx,
      REPO,
      [issue(12)],
      expect.objectContaining({ number: 12 }),
      { twoWayOn: true, readingOn: false },
    );
    expect(spawnedOf).not.toHaveBeenCalled();
    expect(readGraphIssues).toHaveBeenCalledTimes(1);
  });

  it("with decision-free-text-readback on, each reply is read with the reading rules on, beside the two-way route", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(true);
    vi.mocked(decisionFreeTextReadbackOn).mockResolvedValue(true);
    vi.mocked(decideOne).mockResolvedValue({
      value: { outcome: "not-handled", issue: 12, message: "Not handled yet" },
    });
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(decideOne).toHaveBeenCalledWith(
      ctx,
      REPO,
      [issue(12)],
      expect.objectContaining({ number: 12 }),
      { twoWayOn: true, readingOn: true },
    );
  });
});
