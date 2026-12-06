import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./local-flag.js";
import { HarnessCliError } from "./harness-cli.js";
import type { BoundName } from "./tick-bounds.js";
import {
  LOOP_PROOFS_FLAG,
  LoopProofs,
  loopProofsOn,
  type LoopProofPorts,
} from "./tick-loop-proof.js";
import { loopProofBrief } from "./tick-loop-brief.js";
import { parseProofReport } from "./tick-loop-report.js";
import type { Starts } from "./tick-starts.js";

vi.mock("./harness-cli.js", () => ({
  HarnessCliError: class extends Error {},
}));
vi.mock("./local-flag.js", () => ({ localFlagOn: vi.fn() }));
vi.mock("./tick-loop-brief.js", () => ({
  loopProofBrief: vi.fn(),
}));
vi.mock("./tick-loop-report.js", () => ({ parseProofReport: vi.fn() }));

const NAME = "loop-proof-otlp-20261203";
const PROVEN = {
  result: "confirmed" as const,
  idea: "0054",
  commit: "a".repeat(40),
  evidence: "run 7",
  summary: "served",
};

function ports(over: Partial<LoopProofPorts> = {}) {
  return {
    waiting: vi
      .fn()
      .mockResolvedValue({ production: false, flags: ["openbao", "otlp"] }),
    panes: vi.fn().mockResolvedValue([]),
    ticketPanes: vi.fn().mockResolvedValue([]),
    spawn: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    provenance: vi.fn().mockResolvedValue(false),
    today: vi.fn().mockReturnValue("20261204"),
    runs: vi.fn().mockResolvedValue(new Map()),
    pending: vi.fn().mockResolvedValue([]),
    marked: vi.fn().mockResolvedValue(false),
    mark: vi.fn().mockResolvedValue(undefined),
    reportOf: vi.fn().mockResolvedValue({ summary: "text" }),
    land: vi.fn().mockResolvedValue(undefined),
    fileFailure: vi.fn().mockResolvedValue(undefined),
    ...over,
  };
}

function starts(bound?: BoundName) {
  const held = vi.fn().mockResolvedValue(bound);
  const record = vi.fn().mockResolvedValue(undefined);
  const taken = vi.fn();
  return { held, record, taken };
}

const run = (p: ReturnType<typeof ports>, s = starts()) =>
  new LoopProofs(p).pass([], s as unknown as Starts);

const pane = (state: string) =>
  vi.fn().mockResolvedValue([{ name: NAME, state }]);

const ran = (...entries: [string, string][]) =>
  vi.fn().mockResolvedValue(new Map(entries));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseProofReport).mockReturnValue(PROVEN);
  vi.mocked(loopProofBrief).mockReturnValue("brief");
});

describe("loopProofsOn", () => {
  it("reads the loop-live-proofs flag of the local overlay", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);

    expect(await loopProofsOn({} as FileSystem, "/repo")).toBe(true);
    expect(LOOP_PROOFS_FLAG).toBe("loop-live-proofs");
    expect(localFlagOn).toHaveBeenCalledWith({}, "/repo", "loop-live-proofs");
  });
});

describe("LoopProofs starting a run", () => {
  it("marks the day, then starts one proof pane for the first waiting flag", async () => {
    const p = ports();
    const s = starts();

    expect(await run(p, s)).toEqual([
      {
        idea: "ticket-3277",
        issue: 3277,
        step: "spawn-live-proof",
        pane: "loop-proof-openbao-20261204",
      },
    ]);
    expect(p.mark).toHaveBeenCalledWith("started", "openbao", "20261204");
    expect(p.spawn).toHaveBeenCalledWith({
      role: "writer",
      name: "loop-proof-openbao-20261204",
      issue: 3277,
      worktree: true,
      model: "claude-sonnet-5-5",
      brief: "brief",
    });
    expect(loopProofBrief).toHaveBeenCalledWith("openbao", false);
    expect(s.taken).toHaveBeenCalled();
  });

  it("proves no flag again while its landing is still unmerged", async () => {
    const p = ports({ pending: vi.fn().mockResolvedValue(["openbao"]) });

    const [step] = await run(p);

    expect(step?.pane).toBe("loop-proof-otlp-20261204");
  });

  it("starts no second run on the same day, so no outcome is recorded twice", async () => {
    const p = ports({ runs: ran(["openbao", "20261204"]) });

    expect(await run(p)).toEqual([]);
    expect(p.spawn).not.toHaveBeenCalled();
  });

  it.each([
    ["never run", [["openbao", "20261203"]] as const],
    [
      "run longest ago",
      [
        ["openbao", "20261203"],
        ["otlp", "20261201"],
      ] as const,
    ],
  ])("prefers the flag %s", async (_name, entries) => {
    const runs = ran(...entries.map(([f, d]): [string, string] => [f, d]));

    const [step] = await run(ports({ runs }));

    expect(step?.pane).toBe("loop-proof-otlp-20261204");
  });

  it.each([
    ["the overlay is marked production", true, ["openbao"]],
    ["no flag waits for proof", false, []],
  ])("starts nothing when %s", async (_name, production, flags) => {
    const p = ports({
      waiting: vi.fn().mockResolvedValue({ production, flags }),
    });

    expect(await run(p)).toEqual([]);
    expect(p.spawn).not.toHaveBeenCalled();
    expect(p.land).not.toHaveBeenCalled();
  });
});

describe("LoopProofs held by the host", () => {
  it.each(["panes", "ticketPanes"] as const)(
    "holds while a proof pane from %s is running",
    async (source) => {
      const p = ports({ [source]: pane("running") });
      const s = starts();

      const [step] = await run(p, s);

      expect(step).toMatchObject({ step: "held", bound: "live-proof" });
      expect(s.record).toHaveBeenCalledWith(3277, "live-proof");
      expect(p.spawn).not.toHaveBeenCalled();
    },
  );

  it("holds on a host bound such as a held live-run lease", async () => {
    const p = ports();

    const [step] = await run(p, starts("live-run"));

    expect(step).toMatchObject({ step: "held", bound: "live-run" });
    expect(p.spawn).not.toHaveBeenCalled();
  });
});

describe("LoopProofs settling a finished pane", () => {
  it.each(["done", "blocked"])(
    "marks, lands and closes a %s confirmed proof",
    async (state) => {
      const p = ports({ panes: pane(state) });

      const [step] = await run(p);

      expect(step).toMatchObject({ step: "close", pane: NAME });
      expect(p.mark).toHaveBeenCalledWith("landed", "otlp", "20261203");
      expect(p.land).toHaveBeenCalledWith({
        flag: "otlp",
        day: "20261203",
        proof: PROVEN,
        activate: true,
      });
      expect(p.fileFailure).not.toHaveBeenCalled();
      expect(p.close).toHaveBeenCalledWith(NAME);
      expect(p.spawn).not.toHaveBeenCalled();
    },
  );

  it("passes a landing's leftover on as the step's notice, and files nothing", async () => {
    const p = ports({
      panes: pane("done"),
      land: vi.fn().mockResolvedValue("remove the worktree"),
    });

    const [step] = await run(p);

    expect(step?.notice).toBe("remove the worktree");
    expect(p.mark).toHaveBeenCalledWith("landed", "otlp", "20261203");
    expect(p.fileFailure).not.toHaveBeenCalled();
  });

  it("lands nothing twice for one run", async () => {
    const p = ports({
      panes: pane("done"),
      marked: vi.fn().mockResolvedValue(true),
    });

    await run(p);

    expect(p.land).not.toHaveBeenCalled();
    expect(p.close).toHaveBeenCalledWith(NAME);
  });
});

describe("LoopProofs filing what went wrong", () => {
  it("records a refuted proof without activating and files its cause", async () => {
    vi.mocked(parseProofReport).mockReturnValue({
      ...PROVEN,
      result: "refuted",
    });
    const p = ports({ panes: pane("done") });

    await run(p);

    expect(p.land).toHaveBeenCalledWith(
      expect.objectContaining({ activate: false }),
    );
    expect(p.fileFailure).toHaveBeenCalledWith(
      "otlp",
      "served",
      `proof pane ${NAME}: run 7`,
    );
  });

  it("files a recorded refutation again when filing it failed, without landing twice", async () => {
    vi.mocked(parseProofReport).mockReturnValue({
      ...PROVEN,
      result: "refuted",
    });
    const marks = new Set<string>();
    const p = ports({
      panes: pane("done"),
      mark: vi.fn((mark: string) => Promise.resolve(void marks.add(mark))),
      marked: vi.fn((mark: string) => Promise.resolve(marks.has(mark))),
      fileFailure: vi
        .fn()
        .mockRejectedValueOnce(new Error("gh is down"))
        .mockResolvedValue(undefined),
    });

    await expect(run(p)).rejects.toThrow("gh is down");
    expect(marks.has("landed")).toBe(false);
    await run(p);

    expect(p.land).toHaveBeenCalledTimes(1);
    expect(p.fileFailure).toHaveBeenLastCalledWith(
      "otlp",
      "served",
      `proof pane ${NAME}: run 7`,
    );
    expect(marks.has("landed")).toBe(true);
  });

  it("files the cause of a run that could not be proven, and lands nothing", async () => {
    vi.mocked(parseProofReport).mockReturnValue({
      result: "failed",
      cause: "waited on the gateway",
    });
    const p = ports({ panes: pane("blocked") });

    await run(p);

    expect(p.land).not.toHaveBeenCalled();
    expect(p.fileFailure).toHaveBeenCalledWith(
      "otlp",
      "waited on the gateway",
      `proof pane ${NAME}`,
    );
  });
});

describe("LoopProofs landing only once", () => {
  it("lets an unexpected error through and files nothing", async () => {
    const p = ports({
      panes: pane("done"),
      land: vi.fn().mockRejectedValue(new TypeError("bug")),
    });

    await expect(run(p)).rejects.toThrow("bug");
    expect(p.fileFailure).not.toHaveBeenCalled();
    expect(p.mark).not.toHaveBeenCalledWith("landed", "otlp", "20261203");
  });

  it("files an interrupted landing and never lands it twice", async () => {
    const p = ports({
      panes: pane("done"),
      marked: vi.fn((mark: string) => Promise.resolve(mark === "landing")),
    });

    await run(p);

    expect(p.land).not.toHaveBeenCalled();
    expect(p.fileFailure).toHaveBeenCalledWith(
      "otlp",
      expect.stringContaining("loop-proof-land-otlp-20261203"),
      `proof pane ${NAME}: run 7`,
    );
  });
});

describe("LoopProofs when a landing is refused", () => {
  it("files why the landing was refused", async () => {
    const p = ports({
      panes: pane("done"),
      land: vi.fn().mockRejectedValue(new HarnessCliError("push refused")),
    });

    await run(p);

    expect(p.fileFailure).toHaveBeenCalledWith(
      "otlp",
      "push refused",
      `proof pane ${NAME}: run 7`,
    );
    expect(p.close).toHaveBeenCalledWith(NAME);
  });
});
