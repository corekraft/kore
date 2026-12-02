import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  askOutsideProductOn,
  decisionFlagOn,
  decisionResearchFirstOn,
} from "../decision/index.js";
import { IdeaRepository, issueTarget, numberedIssue } from "../idea/index.js";
import type { Runner } from "../runtime/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { askPorts } from "./decision-ask-ports.js";
import { readIssue } from "./decision-ask-read.js";

// askPorts is the unit for the ports askOwner takes: the two flags, the brief read, the idea's target, the label and
// the comment through gh, and decision.routed through the ledger. Every collaborator is a mock (ADR 0098); the
// DecisionError class stays real. The command's use of the ports is in decision-ask-commands.spec.ts.

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  askOutsideProductOn: vi.fn(),
  decisionFlagOn: vi.fn(),
  decisionResearchFirstOn: vi.fn(),
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  IdeaRepository: vi.fn(),
  issueTarget: vi.fn(),
  numberedIssue: vi.fn(),
}));
vi.mock("./decision-ask-read.js");

const ROOT = "/repo";
const FS = {};
const TARGET = { idea: "0008", number: "878", repo: "corekraft/kore" };

/** A runner whose one gh call answers with the given code, stdout and stderr. */
function runnerReplying(reply: {
  code: number;
  stdout: string;
  stderr: string;
}) {
  const run = vi.fn<Runner["run"]>(() => Promise.resolve(reply));
  return { runner: { run } satisfies Runner, run };
}

/** The ports askPorts builds for one runner and one ledger, from a context carrying those fakes. */
function portsWith(runner: Runner, ledger = fakeLedger()) {
  const context = contextWith({
    env: { KORE_ROLE: "writer" },
    fs: FS,
    clock: { now: vi.fn(() => new Date("2026-11-30T10:00:00Z")) },
    runner,
  });
  return {
    ports: askPorts(context, ROOT, ledger.ledger),
    write: ledger.write,
  };
}

beforeEach(() => {
  vi.mocked(decisionFlagOn).mockResolvedValue(true);
  vi.mocked(askOutsideProductOn).mockResolvedValue(false);
  vi.mocked(decisionResearchFirstOn).mockResolvedValue(false);
  vi.mocked(readIssue).mockResolvedValue({ body: "BRIEF", comments: [] });
  // A constructor mock: askPorts calls `new IdeaRepository`, so the implementation must be a function.
  vi.mocked(IdeaRepository).mockImplementation(function FakeRepository() {
    return {
      get: vi.fn(() => Promise.resolve({ number: "0008", issue: "878" })),
    } as unknown as IdeaRepository;
  });
  vi.mocked(issueTarget).mockResolvedValue({
    number: "878",
    repo: "corekraft/kore",
  });
});

describe("askPorts flags", () => {
  it("reads the decision-advisor flag under the checkout root", async () => {
    const { runner } = runnerReplying({ code: 0, stdout: "", stderr: "" });
    const { ports } = portsWith(runner);

    expect(await ports.flagOn()).toBe(true);
    expect(decisionFlagOn).toHaveBeenCalledWith(FS, ROOT);
  });

  it("reads the outside-product flag under the checkout root", async () => {
    const { runner } = runnerReplying({ code: 0, stdout: "", stderr: "" });
    const { ports } = portsWith(runner);

    expect(await ports.outsideProductOn()).toBe(false);
    expect(askOutsideProductOn).toHaveBeenCalledWith(FS, ROOT);
  });

  it("reads the research-first flag under the checkout root", async () => {
    vi.mocked(decisionResearchFirstOn).mockResolvedValue(true);
    const { runner } = runnerReplying({ code: 0, stdout: "", stderr: "" });
    const { ports } = portsWith(runner);

    expect(await ports.researchFirstOn()).toBe(true);
    expect(decisionResearchFirstOn).toHaveBeenCalledWith(FS, ROOT);
  });
});

describe("askPorts brief and target", () => {
  it("reads the brief through readIssue under the runner, the checkout root and the target", async () => {
    const { runner } = runnerReplying({ code: 0, stdout: "", stderr: "" });
    const { ports } = portsWith(runner);

    expect(await ports.read(TARGET)).toEqual({ body: "BRIEF", comments: [] });
    expect(readIssue).toHaveBeenCalledWith(runner, ROOT, TARGET);
  });

  it("resolves the idea's target from its record, with the idea number and the issue's repository", async () => {
    const { runner } = runnerReplying({ code: 0, stdout: "", stderr: "" });
    const { ports } = portsWith(runner);

    expect(await ports.target("8")).toEqual(TARGET);
    expect(issueTarget).toHaveBeenCalledWith(
      runner,
      ROOT,
      expect.objectContaining({ number: "0008", issue: "878" }),
    );
  });
});

describe("askPorts plain ticket", () => {
  it("resolves a plain ticket's issue number through numberedIssue under the runner and the checkout root", async () => {
    vi.mocked(numberedIssue).mockResolvedValue({
      number: "2054",
      repo: "corekraft/kore",
    });
    const { runner } = runnerReplying({ code: 0, stdout: "", stderr: "" });
    const { ports } = portsWith(runner);

    expect(await ports.issue("2054")).toEqual({
      number: "2054",
      repo: "corekraft/kore",
    });
    expect(numberedIssue).toHaveBeenCalledWith(runner, ROOT, "2054");
    expect(IdeaRepository).not.toHaveBeenCalled();
  });
});

describe("askPorts gh writes", () => {
  it("adds the label to the issue through gh, under the target's repository and the checkout root", async () => {
    const { runner, run } = runnerReplying({ code: 0, stdout: "", stderr: "" });
    const { ports } = portsWith(runner);

    await ports.label(TARGET, "needs-info");

    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "edit",
        "878",
        "--repo",
        "corekraft/kore",
        "--add-label",
        "needs-info",
      ],
      { cwd: ROOT },
    );
  });

  it("refuses a failed label, naming the issue and the fix", async () => {
    const { runner } = runnerReplying({
      code: 1,
      stdout: "",
      stderr: "nope\n",
    });
    const { ports } = portsWith(runner);

    await expect(ports.label(TARGET, "needs-info")).rejects.toThrow(
      "gh issue edit failed for issue #878: nope. Check `gh auth status`, then rerun the same command.",
    );
  });

  it("posts the comment through gh and returns its URL without the trailing newline", async () => {
    const { runner, run } = runnerReplying({
      code: 0,
      stdout: "https://github.com/corekraft/kore/issues/878#c2\n",
      stderr: "",
    });
    const { ports } = portsWith(runner);

    expect(await ports.post(TARGET, "BODY")).toBe(
      "https://github.com/corekraft/kore/issues/878#c2",
    );
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["issue", "comment", "878", "--repo", "corekraft/kore", "--body", "BODY"],
      { cwd: ROOT },
    );
  });

  it("refuses a failed comment, naming the issue and the fix", async () => {
    const { runner } = runnerReplying({
      code: 1,
      stdout: "",
      stderr: "boom\n",
    });
    const { ports } = portsWith(runner);

    await expect(ports.post(TARGET, "BODY")).rejects.toThrow(
      "gh issue comment failed for issue #878: boom. Check `gh auth status`, then rerun the same command.",
    );
  });
});

describe("askPorts record", () => {
  const EVENT = {
    idea: "0008",
    label: "needs-info",
    route: "owner" as const,
    signal: "reserved-category" as const,
    number: 878,
  };

  it("records decision.routed through the ledger, stamped with the clock and the claude source", async () => {
    const { runner } = runnerReplying({ code: 0, stdout: "", stderr: "" });
    const { ports, write } = portsWith(runner);

    expect(await ports.record(EVENT)).toEqual({ ok: true });
    expect(write).toHaveBeenCalledWith({
      source: "claude",
      kind: "decision.routed",
      occurredAt: "2026-11-30T10:00:00.000Z",
      ...EVENT,
    });
  });

  it("writes no pane when the event names none, so the record has no pane key", async () => {
    const { runner } = runnerReplying({ code: 0, stdout: "", stderr: "" });
    const { ports, write } = portsWith(runner);

    await ports.record(EVENT);

    expect(write.mock.calls[0]?.[0]).not.toHaveProperty("pane");
  });

  it("records a plain ticket's route by its number, with no idea key", async () => {
    const { runner } = runnerReplying({ code: 0, stdout: "", stderr: "" });
    const { ports, write } = portsWith(runner);
    const ticket = {
      label: "needs-info",
      route: "owner" as const,
      signal: "reserved-category" as const,
      number: 2054,
    };

    expect(await ports.record(ticket)).toEqual({ ok: true });
    expect(write).toHaveBeenCalledWith({
      source: "claude",
      kind: "decision.routed",
      occurredAt: "2026-11-30T10:00:00.000Z",
      label: "needs-info",
      route: "owner",
      signal: "reserved-category",
      number: 2054,
    });
    expect(write.mock.calls[0]?.[0]).not.toHaveProperty("idea");
  });

  it("writes the pane when the event names one", async () => {
    const { runner } = runnerReplying({ code: 0, stdout: "", stderr: "" });
    const { ports, write } = portsWith(runner);

    await ports.record({ ...EVENT, pane: "pane-7" });

    expect(write.mock.calls[0]?.[0]).toMatchObject({ pane: "pane-7" });
  });

  it("reports a refused ledger write with its message", async () => {
    const { runner } = runnerReplying({ code: 0, stdout: "", stderr: "" });
    const ledger = fakeLedger([], {
      ok: false,
      field: "kind",
      message: "ledger is locked",
    });
    const { ports } = portsWith(runner, ledger);

    expect(await ports.record(EVENT)).toEqual({
      ok: false,
      message: "ledger is locked",
    });
  });
});
