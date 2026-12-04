import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { decisionScheduleOn } from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { decisionAnswerCommands } from "./decision-answer-commands.js";
import { decisionDefaultCommands } from "./decision-default-commands.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import { decisionScheduleCommands } from "./decision-schedule-commands.js";

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  decisionScheduleOn: vi.fn(),
}));
vi.mock("./decision-answer-commands.js", () => ({
  decisionAnswerCommands: { answer: { run: vi.fn() } },
}));
vi.mock("./decision-inbox-commands.js", () => ({
  decisionInboxCommands: { inbox: { run: vi.fn() } },
}));
vi.mock("./decision-default-commands.js", () => ({
  decisionDefaultCommands: { default: { run: vi.fn() } },
}));

const ROOT = "/repo";
const OFF =
  "decision-schedule is off, so this run does nothing: decision answer, decision inbox and decision default run only when it is on.\n";

function makeDeps() {
  return {
    root: vi.fn(() => Promise.resolve(ROOT)),
    clock: { now: () => new Date("2026-12-04T12:00:00.000Z") },
    runner: { run: vi.fn() },
    fs: { readLines: vi.fn() },
    env: {},
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
  };
}

function contextOf(deps: ReturnType<typeof makeDeps>, options = {}) {
  return contextWith(deps as never, options, false);
}

function printed(deps: ReturnType<typeof makeDeps>): string {
  return deps.stdout.mock.calls.map(([text]) => text).join("");
}

function errored(deps: ReturnType<typeof makeDeps>): string {
  return deps.stderr.mock.calls.map(([text]) => text).join("");
}

type RunMock = Mock<(context: CommandContext) => Promise<number>>;

const schedule = (): Command => decisionScheduleCommands["schedule"] as Command;
const answer = decisionAnswerCommands["answer"] as unknown as { run: RunMock };
const inbox = decisionInboxCommands["inbox"] as unknown as { run: RunMock };
const dflt = decisionDefaultCommands["default"] as unknown as { run: RunMock };

describe("decision schedule", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    answer.run.mockResolvedValue(0);
    inbox.run.mockResolvedValue(0);
    dflt.run.mockResolvedValue(0);
  });

  it("runs nothing and exits 0 while decision-schedule is off", async () => {
    vi.mocked(decisionScheduleOn).mockResolvedValue(false);
    const deps = makeDeps();

    const code = await schedule().run(contextOf(deps));

    expect(code).toBe(0);
    expect(printed(deps)).toBe(OFF);
    expect(answer.run).not.toHaveBeenCalled();
    expect(inbox.run).not.toHaveBeenCalled();
    expect(dflt.run).not.toHaveBeenCalled();
  });

  it("runs decision answer, then decision inbox, then decision default, each with no flags, and exits 0", async () => {
    vi.mocked(decisionScheduleOn).mockResolvedValue(true);
    const deps = makeDeps();
    const order: string[] = [];
    answer.run.mockImplementation(async (ctx) => {
      order.push("answer");
      expect(ctx.options).toEqual({});
      expect(ctx.json).toBe(false);
      return 0;
    });
    inbox.run.mockImplementation(async (ctx) => {
      order.push("inbox");
      expect(ctx.options).toEqual({});
      expect(ctx.json).toBe(false);
      return 0;
    });
    dflt.run.mockImplementation(async (ctx) => {
      order.push("default");
      expect(ctx.options).toEqual({});
      expect(ctx.json).toBe(false);
      return 0;
    });

    const code = await schedule().run(contextOf(deps, { "dry-run": true }));

    expect(code).toBe(0);
    expect(order).toEqual(["answer", "inbox", "default"]);
  });

  it("still runs inbox and default when decision answer fails, names the failed command, and exits 1", async () => {
    vi.mocked(decisionScheduleOn).mockResolvedValue(true);
    const deps = makeDeps();
    answer.run.mockResolvedValue(1);

    const code = await schedule().run(contextOf(deps));

    expect(code).toBe(1);
    expect(inbox.run).toHaveBeenCalledTimes(1);
    expect(dflt.run).toHaveBeenCalledTimes(1);
    expect(errored(deps)).toContain(
      "decision schedule: decision answer exited 1",
    );
  });
});

describe("decision schedule refusals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    answer.run.mockResolvedValue(0);
    inbox.run.mockResolvedValue(0);
    dflt.run.mockResolvedValue(0);
  });

  it("logs a command that throws as its cause, runs the rest, then rethrows the unexpected error", async () => {
    vi.mocked(decisionScheduleOn).mockResolvedValue(true);
    const deps = makeDeps();
    inbox.run.mockRejectedValue(new Error("gh is not logged in"));

    await expect(schedule().run(contextOf(deps))).rejects.toThrow(
      "gh is not logged in",
    );
    expect(dflt.run).toHaveBeenCalledTimes(1);
    expect(errored(deps)).toContain(
      "decision schedule: decision inbox threw: gh is not logged in",
    );
  });

  it("refuses with exit 1 and runs nothing when the local overlay is malformed", async () => {
    vi.mocked(decisionScheduleOn).mockRejectedValue(
      new FlagError("environments/local/environment.yaml is malformed"),
    );
    const deps = makeDeps();

    const code = await schedule().run(contextOf(deps));

    expect(code).toBe(1);
    expect(errored(deps)).toContain("environment.yaml is malformed");
    expect(answer.run).not.toHaveBeenCalled();
    expect(inbox.run).not.toHaveBeenCalled();
    expect(dflt.run).not.toHaveBeenCalled();
  });
});
