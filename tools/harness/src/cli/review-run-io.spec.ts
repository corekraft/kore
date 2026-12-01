import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError, type PrView } from "../judge/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  FakeTerminals,
  terminalError,
  type TerminalError,
  type Terminals,
} from "../terminal/index.js";
import { terminalsFor, type SessionRegistry } from "../session/index.js";
import { openJudgeLedger } from "./judge-shared.js";
import { ghReviewIo, type ReviewIo } from "./review-gh.js";
import { sessionReviewPorts } from "./review-run-io.js";

vi.mock("../judge/index.js", () => {
  class ErrorStandIn extends Error {}
  return { JudgeError: ErrorStandIn };
});
vi.mock("./review-gh.js", () => ({
  ghReviewIo: vi.fn<(context: CommandContext) => Promise<ReviewIo>>(),
}));
vi.mock("./judge-shared.js", () => ({
  openJudgeLedger: vi.fn<(context: CommandContext) => Promise<Ledger>>(),
}));
vi.mock("../session/index.js", () => ({
  terminalsFor: vi.fn<(deps: unknown) => Terminals>(),
  hcMessage: (error: TerminalError) => error.error.message,
  SessionRegistry: { open: openRegistry },
}));

const openRegistry = vi.hoisted(() =>
  vi.fn<(deps: unknown) => Promise<SessionRegistry>>(),
);

const ROOT = "/repo";
const NOW = "2026-11-15T10:00:00.000Z";
const result = (stdout: string, code = 0, stderr = "") =>
  Promise.resolve({ stdout, stderr, code });

let run: ReturnType<typeof vi.fn<Runner["run"]>>;
let record: ReturnType<typeof vi.fn<Ledger["record"]>>;
let io: { view: ReturnType<typeof vi.fn>; comment: ReturnType<typeof vi.fn> };
let context: CommandContext;
let terminals: FakeTerminals;
let registry: { read: ReturnType<typeof vi.fn> };

/** Starts a live terminal in the fake, as the Reviewer's pane would be, and returns its id. */
async function startTerminal(): Promise<string> {
  const started = await terminals.run({ argv: ["claude"], cwd: ROOT });
  if ("error" in started) {
    throw new Error(started.error.message);
  }
  return started.id;
}

beforeEach(() => {
  vi.resetAllMocks();
  run = vi.fn<Runner["run"]>();
  run.mockReturnValue(result(""));
  record = vi.fn<Ledger["record"]>();
  io = { view: vi.fn(), comment: vi.fn() };
  terminals = new FakeTerminals();
  registry = { read: vi.fn() };
  vi.mocked(ghReviewIo).mockResolvedValue(io as unknown as ReviewIo);
  vi.mocked(openJudgeLedger).mockResolvedValue({ record } as unknown as Ledger);
  vi.mocked(terminalsFor).mockReturnValue(terminals);
  openRegistry.mockResolvedValue(registry as unknown as SessionRegistry);
  context = {
    deps: {
      root: () => Promise.resolve(ROOT),
      runner: { run },
      clock: { now: () => new Date(NOW) },
    },
  } as unknown as CommandContext;
});

describe("the review run ports start and read the Reviewer through the session tools", () => {
  it("reads and comments the PR through the review port", async () => {
    io.view.mockResolvedValue({ headSha: "h" } as PrView);
    io.comment.mockResolvedValue("URL");
    const ports = await sessionReviewPorts(context);
    expect((await ports.view(42)).headSha).toBe("h");
    expect(await ports.comment(42, "B")).toBe("URL");
    expect(io.view).toHaveBeenCalledWith(42);
    expect(io.comment).toHaveBeenCalledWith(42, "B");
  });

  it("spawns the principles-review role with its own tier and no wait, with no model flag", async () => {
    run.mockReturnValue(result(""));
    await (await sessionReviewPorts(context)).spawn("pr42-reviewer", "BRIEF");
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "node",
      [
        "skills/bin/harness.mjs",
        "session",
        "spawn",
        "--role",
        "principles-review",
        "--name",
        "pr42-reviewer",
        "--brief",
        "BRIEF",
        "--no-wait",
      ],
      { cwd: ROOT },
    );
  });

  it("names the failed spawn and the fix", async () => {
    run.mockReturnValue(result("", 1, "no session"));
    await expect(
      (await sessionReviewPorts(context)).spawn("pr42-reviewer", "B"),
    ).rejects.toThrow(/session spawn.*failed: no session/s);
  });

  it("waits through session wait and returns the outcome, with no terminal", async () => {
    run.mockReturnValue(
      result(
        JSON.stringify({
          name: "n",
          paneId: "p1",
          outcome: "done",
          model: "m",
        }),
      ),
    );
    expect(
      await (await sessionReviewPorts(context)).wait("pr42-reviewer"),
    ).toEqual({ outcome: "done" });
    expect(run.mock.calls[0]?.[1]).toEqual([
      "skills/bin/harness.mjs",
      "session",
      "wait",
      "pr42-reviewer",
      "--json",
    ]);
  });
});

describe("the review run ports read a Reviewer's text only after its wait, and end its terminal", () => {
  it("refuses to read a Reviewer's session it has not waited for", async () => {
    const ports = await sessionReviewPorts(context);

    await expect(ports.read("pr42-reviewer")).rejects.toThrow(
      /has not settled, so its text is not read/,
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("kills the Reviewer's terminal, then removes it, through hc and not session close", async () => {
    const id = await startTerminal();
    registry.read.mockResolvedValue({ name: "pr42-reviewer", terminal: id });
    const kill = vi.spyOn(terminals, "kill");
    const remove = vi.spyOn(terminals, "remove");

    await (await sessionReviewPorts(context)).close("pr42-reviewer");

    expect(registry.read).toHaveBeenCalledWith("pr42-reviewer");
    expect(kill).toHaveBeenCalledExactlyOnceWith(id);
    expect(remove).toHaveBeenCalledExactlyOnceWith(id);
    expect(Math.min(...kill.mock.invocationCallOrder)).toBeLessThan(
      Math.min(...remove.mock.invocationCallOrder),
    );
    expect(await terminals.get(id)).toHaveProperty("error.kind", "not-found");
    expect(run).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("removes a finished terminal without killing it, since hc has nothing to kill", async () => {
    const id = await startTerminal();
    terminals.finish(id, 0);
    registry.read.mockResolvedValue({ name: "pr42-reviewer", terminal: id });
    const kill = vi.spyOn(terminals, "kill");

    await (await sessionReviewPorts(context)).close("pr42-reviewer");

    expect(kill).not.toHaveBeenCalled();
    expect(await terminals.get(id)).toHaveProperty("error.kind", "not-found");
  });
});

describe("the review run port ends a Reviewer's terminal only as far as hc still has it", () => {
  it("counts a missing session record as done, with no terminal touched", async () => {
    registry.read.mockResolvedValue(undefined);
    const kill = vi.spyOn(terminals, "kill");
    const remove = vi.spyOn(terminals, "remove");

    await (await sessionReviewPorts(context)).close("pr42-reviewer");

    expect(kill).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("counts a record with no terminal as done, with nothing to end", async () => {
    registry.read.mockResolvedValue({ name: "pr42-reviewer" });
    const remove = vi.spyOn(terminals, "remove");

    await (await sessionReviewPorts(context)).close("pr42-reviewer");

    expect(remove).not.toHaveBeenCalled();
  });

  it("counts a terminal hc no longer has as done", async () => {
    registry.read.mockResolvedValue({ name: "pr42-reviewer", terminal: "t9" });
    const kill = vi.spyOn(terminals, "kill");

    await (await sessionReviewPorts(context)).close("pr42-reviewer");

    expect(kill).not.toHaveBeenCalled();
  });

  it("counts not-found from remove as done", async () => {
    const id = await startTerminal();
    terminals.finish(id, 0);
    registry.read.mockResolvedValue({ name: "pr42-reviewer", terminal: id });
    vi.spyOn(terminals, "remove").mockResolvedValue(
      terminalError("not-found", `no terminal ${id}`),
    );

    await expect(
      (await sessionReviewPorts(context)).close("pr42-reviewer"),
    ).resolves.toBeUndefined();
  });

  it("refuses a remove that fails for any reason but not-found, with the Reviewer's name", async () => {
    const id = await startTerminal();
    terminals.finish(id, 0);
    registry.read.mockResolvedValue({ name: "pr42-reviewer", terminal: id });
    vi.spyOn(terminals, "remove").mockResolvedValue(
      terminalError("unavailable", "hc is down"),
    );

    await expect(
      (await sessionReviewPorts(context)).close("pr42-reviewer"),
    ).rejects.toThrow(/pr42-reviewer.*was not ended: hc is down/s);
  });
});

describe("the review run port records its events in the ledger", () => {
  it("records a review.run event for the PR in the review stage", async () => {
    record.mockResolvedValue({ ok: true } as never);
    await (await sessionReviewPorts(context)).record(42, "posted:abc1234d");
    expect(record).toHaveBeenCalledExactlyOnceWith({
      source: "claude",
      kind: "review.run",
      occurredAt: NOW,
      number: 42,
      label: "posted:abc1234d",
      stage: "review",
    });
  });

  it("records the findings count on the event when the verdict gave one", async () => {
    record.mockResolvedValue({ ok: true } as never);
    await (await sessionReviewPorts(context)).record(42, "posted:abc1234d", 2);
    expect(record).toHaveBeenCalledExactlyOnceWith({
      source: "claude",
      kind: "review.run",
      occurredAt: NOW,
      number: 42,
      label: "posted:abc1234d",
      stage: "review",
      findings: 2,
    });
  });

  it("refuses a rejected ledger event with the reason", async () => {
    record.mockResolvedValue({ ok: false, message: "bad label" } as never);
    await expect(
      (await sessionReviewPorts(context)).record(42, "x"),
    ).rejects.toThrow(JudgeError);
  });
});

describe("the review run ports read an hc Reviewer's verdict from its wait, never a terminal read", () => {
  it("returns the summary its wait printed, and runs no terminal read through hc", async () => {
    run.mockReturnValueOnce(
      result(
        JSON.stringify({
          name: "pr42-reviewer",
          model: "m",
          outcome: "done",
          summary: "VERDICT: none",
          seq: 1,
        }),
      ),
    );
    const ports = await sessionReviewPorts(context);
    await ports.wait("pr42-reviewer");

    expect(await ports.read("pr42-reviewer")).toBe("VERDICT: none");
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "node",
      ["skills/bin/harness.mjs", "session", "wait", "pr42-reviewer", "--json"],
      { cwd: ROOT },
    );
  });
});
