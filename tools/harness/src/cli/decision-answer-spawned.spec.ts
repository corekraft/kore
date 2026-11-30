import { describe, expect, it, vi } from "vitest";
import { applyAnswer, type AnswerSpawn } from "../decision/index.js";
import type { Runner } from "../runtime/index.js";
import { researcherPortOf } from "./decision-answer-researcher.js";
import { spawnedOf } from "./decision-answer-spawned.js";

// spawnedOf is the unit (#2259, slice 3): applyAnswer, the step that performs the spawn, and the researcher port
// the runner gives are its siblings, so both are mocked. What is asserted: a live run starts the researcher once,
// through applyAnswer with the port, and reports it spawned; a dry run calls nothing and reports the spawn it
// would make; and a failed start is the error the command reports.

vi.mock("../decision/index.js", () => ({
  applyAnswer: vi.fn(),
}));
vi.mock("./decision-answer-researcher.js", () => ({
  researcherPortOf: vi.fn(),
}));

const TARGET = { repo: "corekraft/kore", cwd: "/repo" };
const RESEARCHER = { spawn: vi.fn() };
const SPAWN: AnswerSpawn = {
  outcome: "spawn",
  issue: 2300,
  name: "reading-2300-1764410405",
  brief: "Read back the owner's free-text reply on decision #2300.",
  reason:
    "one researcher reads the owner's reply on #2300 back; nothing closes until its reading is posted",
};
const REPORT = {
  issue: 2300,
  name: "reading-2300-1764410405",
  reason: SPAWN.reason,
};

describe("spawnedOf starts the reply's researcher once through applyAnswer, and reports it", () => {
  it("hands the spawn and the researcher port to applyAnswer once, and reports the researcher spawned", async () => {
    const runner: Runner = { run: vi.fn() };
    vi.mocked(researcherPortOf).mockReturnValue(RESEARCHER);
    vi.mocked(applyAnswer).mockResolvedValueOnce({
      ok: true,
      commentUrl: undefined,
    });

    const result = await spawnedOf(runner, TARGET, false, SPAWN);

    expect(researcherPortOf).toHaveBeenCalledWith(runner, "/repo");
    expect(applyAnswer).toHaveBeenCalledTimes(1);
    expect(applyAnswer).toHaveBeenCalledWith(runner, TARGET, SPAWN, RESEARCHER);
    expect(result).toEqual({
      value: { ...REPORT, outcome: "spawned" },
    });
  });

  it("a dry run reports the spawn it would make and starts nothing", async () => {
    const runner: Runner = { run: vi.fn() };

    const result = await spawnedOf(runner, TARGET, true, SPAWN);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(result).toEqual({
      value: { ...REPORT, outcome: "would-spawn" },
    });
  });

  it("a failed start is the error the command reports, and the rerun spawns it again", async () => {
    const runner: Runner = { run: vi.fn() };
    const message =
      "session spawn failed for reading-2300-1764410405: no hc terminal. Nothing was posted on #2300; rerun the answer to spawn its researcher again.";
    vi.mocked(researcherPortOf).mockReturnValue(RESEARCHER);
    vi.mocked(applyAnswer).mockResolvedValueOnce({ ok: false, error: message });

    const result = await spawnedOf(runner, TARGET, false, SPAWN);

    expect(result).toEqual({ error: message });
  });
});
