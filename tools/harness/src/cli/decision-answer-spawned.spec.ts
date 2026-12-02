import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyAnswer, type AnswerSpawn } from "../decision/index.js";
import type { CliDeps, FileSystem, Runner } from "../runtime/index.js";
import type { SessionRecord, SessionRegistry } from "../session/index.js";
import { researcherPortOf } from "./decision-answer-researcher.js";
import { spawnedOf } from "./decision-answer-spawned.js";

// spawnedOf is the unit (#2259, slice 3): applyAnswer, the step that performs the spawn, the researcher port the
// runner gives, and the session registry a rerun reads are its siblings, so all are mocked. What is asserted: a
// live run starts the researcher once, through applyAnswer with the port, and reports it spawned; a dry run calls
// nothing and reports the spawn it would make; a failed start is the error the command reports; and a rerun whose
// reply already has a researcher session, open or closed, starts nothing and reports it already spawned. A closed
// one is reported with closed set, since it posted no reading, so the lead can act.

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  applyAnswer: vi.fn(),
}));
vi.mock("./decision-answer-researcher.js", () => ({
  researcherPortOf: vi.fn(),
}));
const { openRegistry } = vi.hoisted(() => ({ openRegistry: vi.fn() }));
vi.mock("../session/index.js", () => ({
  SessionRegistry: { open: openRegistry },
}));

const TARGET = { repo: "corekraft/kore", cwd: "/repo" };
const RUNNER: Runner = { run: vi.fn() };
const FS = { writeFile: vi.fn() } as unknown as FileSystem;
const DEPS = { runner: RUNNER, fs: FS } as unknown as CliDeps;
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
/** The spawn on a paused decision: the pause is lifted before the researcher starts (contributor.md, decision answer). */
const SPAWN_PAUSED: AnswerSpawn = { ...SPAWN, resume: true };

/** A session record under the reply's name: open when closedAt is undefined, closed otherwise. */
function recordOf(closedAt?: string): SessionRecord {
  return {
    name: SPAWN.name,
    paneId: "pane-1",
    terminal: "term-1",
    model: "haiku",
    role: "researcher",
    effort: "medium",
    createdAt: "2026-11-29T10:00:05.000Z",
    ...(closedAt === undefined ? {} : { closedAt }),
  };
}

/** Makes the registry open to one whose read finds `record` under the reply's name, or nothing when undefined. */
function registryHolding(record: SessionRecord | undefined) {
  const read = vi.fn().mockResolvedValue(record);
  openRegistry.mockResolvedValue({
    read,
  } as unknown as SessionRegistry);
  return read;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("spawnedOf starts the reply's researcher once through applyAnswer, and reports it", () => {
  it("hands the spawn and the researcher port to applyAnswer once, and reports the researcher spawned", async () => {
    registryHolding(undefined);
    vi.mocked(researcherPortOf).mockReturnValue(RESEARCHER);
    vi.mocked(applyAnswer).mockResolvedValueOnce({
      ok: true,
      commentUrl: undefined,
    });

    const result = await spawnedOf(DEPS, TARGET, false, SPAWN);

    expect(researcherPortOf).toHaveBeenCalledWith(RUNNER, "/repo", FS);
    expect(applyAnswer).toHaveBeenCalledTimes(1);
    expect(applyAnswer).toHaveBeenCalledWith(RUNNER, TARGET, SPAWN, RESEARCHER);
    expect(result).toEqual({
      value: { ...REPORT, outcome: "spawned", remove: [] },
    });
  });

  it("a dry run reports the spawn it would make and starts nothing", async () => {
    registryHolding(undefined);

    const result = await spawnedOf(DEPS, TARGET, true, SPAWN);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(result).toEqual({
      value: { ...REPORT, outcome: "would-spawn", remove: [] },
    });
  });

  it("a failed start is the error the command reports, and the rerun spawns it again", async () => {
    const message =
      "session spawn failed for reading-2300-1764410405: no hc terminal. Nothing was posted on #2300; rerun the answer to spawn its researcher again.";
    registryHolding(undefined);
    vi.mocked(researcherPortOf).mockReturnValue(RESEARCHER);
    vi.mocked(applyAnswer).mockResolvedValueOnce({ ok: false, error: message });

    const result = await spawnedOf(DEPS, TARGET, false, SPAWN);

    expect(result).toEqual({ error: message });
  });
});

describe("spawnedOf reports the pause a spawn on a paused decision lifts, in text and --json", () => {
  it("a live spawn on a paused decision reports decision:paused as removed, since the pause is lifted before the researcher starts", async () => {
    registryHolding(undefined);
    vi.mocked(researcherPortOf).mockReturnValue(RESEARCHER);
    vi.mocked(applyAnswer).mockResolvedValueOnce({
      ok: true,
      commentUrl: undefined,
    });

    const result = await spawnedOf(DEPS, TARGET, false, SPAWN_PAUSED);

    expect(applyAnswer).toHaveBeenCalledWith(
      RUNNER,
      TARGET,
      SPAWN_PAUSED,
      RESEARCHER,
    );
    expect(result).toStrictEqual({
      value: {
        ...REPORT,
        outcome: "spawned",
        remove: ["decision:paused"],
      },
    });
  });

  it("a dry run of a spawn on a paused decision reports decision:paused as would-be removed, and lifts nothing", async () => {
    registryHolding(undefined);

    const result = await spawnedOf(DEPS, TARGET, true, SPAWN_PAUSED);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(result).toStrictEqual({
      value: {
        ...REPORT,
        outcome: "would-spawn",
        remove: ["decision:paused"],
      },
    });
  });

  it("a rerun on a paused decision lifts nothing, so its report names no removal", async () => {
    registryHolding(recordOf(undefined));

    const result = await spawnedOf(DEPS, TARGET, false, SPAWN_PAUSED);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(result).toStrictEqual({
      value: { ...REPORT, outcome: "already-spawned", closed: false },
    });
  });
});

describe("spawnedOf on a rerun: one researcher per reply, found by its session name", () => {
  it("a rerun while the reply's researcher session is still open starts nothing and reports it already spawned", async () => {
    const read = registryHolding(recordOf(undefined));

    const result = await spawnedOf(DEPS, TARGET, false, SPAWN);

    expect(openRegistry).toHaveBeenCalledWith(DEPS);
    expect(read).toHaveBeenCalledWith(SPAWN.name);
    expect(applyAnswer).not.toHaveBeenCalled();
    expect(researcherPortOf).not.toHaveBeenCalled();
    expect(result).toEqual({
      value: { ...REPORT, outcome: "already-spawned", closed: false },
    });
  });

  it("a dry run of that rerun also reports it already spawned, and starts nothing", async () => {
    registryHolding(recordOf(undefined));

    const result = await spawnedOf(DEPS, TARGET, true, SPAWN);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(result).toEqual({
      value: { ...REPORT, outcome: "already-spawned", closed: false },
    });
  });

  it("a rerun whose researcher closed without posting a reading starts nothing, and reports it closed so the lead can act", async () => {
    const read = registryHolding(recordOf("2026-11-29T10:30:00.000Z"));

    const result = await spawnedOf(DEPS, TARGET, false, SPAWN);

    expect(read).toHaveBeenCalledWith(SPAWN.name);
    expect(applyAnswer).not.toHaveBeenCalled();
    expect(researcherPortOf).not.toHaveBeenCalled();
    expect(result).toEqual({
      value: { ...REPORT, outcome: "already-spawned", closed: true },
    });
  });

  it("a dry run of a rerun whose researcher closed also reports it closed, and starts nothing", async () => {
    registryHolding(recordOf("2026-11-29T10:30:00.000Z"));

    const result = await spawnedOf(DEPS, TARGET, true, SPAWN);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(result).toEqual({
      value: { ...REPORT, outcome: "already-spawned", closed: true },
    });
  });
});
