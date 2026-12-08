import { availableParallelism } from "node:os";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { editLabels } from "../decision/index.js";
import { signedBody } from "../sender/index.js";
import {
  briefArgs,
  endOnHc,
  endReported,
  hostLeaseRefusal,
  openSessionTarget,
  settleEnded,
  settleSessionTarget,
  spawnLoadRefusal,
  terminalsFor,
} from "../session/index.js";
import { advisorPortsOf } from "./decision-advisor-ports.js";

vi.mock("node:os", () => ({ availableParallelism: vi.fn() }));
vi.mock("../decision/index.js", () => ({
  editLabels: vi.fn(),
  ONE_WAY_WAIT_LABEL: "decision:one-way-wait",
}));
vi.mock("../sender/index.js", () => ({ signedBody: vi.fn() }));
vi.mock("../session/index.js", () => ({
  briefArgs: vi.fn(),
  endOnHc: vi.fn(),
  endReported: vi.fn(),
  hcMessage: vi.fn(() => "hc is down"),
  hostLeaseRefusal: vi.fn(),
  openSessionTarget: vi.fn(),
  settleEnded: vi.fn(),
  settleSessionTarget: vi.fn(),
  spawnLoadRefusal: vi.fn(),
  terminalsFor: vi.fn(),
}));

const NOW = "2026-12-08T03:00:00.000Z";
const RECENT = "2026-12-08T02:00:00.000Z";
const OLD = "2026-12-08T00:30:00.000Z";
const NAME = "advise-12-abcdef";
const GONE = { error: { kind: "unavailable", message: "x" } } as const;

const terminals = { get: vi.fn(), list: vi.fn(), run: vi.fn() };
const registry = { read: vi.fn() };

function portsWith(env: Record<string, string> = {}) {
  const deps = {
    env: { HOME: "/home/agent", ...env },
    clock: { now: () => new Date(NOW) },
    runner: { run: vi.fn(async () => ({ code: 0, stdout: "", stderr: "" })) },
    fs: {},
    stderr: vi.fn(),
  };
  return {
    deps,
    ports: advisorPortsOf(deps as never, "/repo", "o/r", {} as never),
  };
}

function recorded(record: Record<string, unknown>, after = record): void {
  vi.mocked(openSessionTarget).mockResolvedValue({
    target: { name: NAME, record, registry },
  } as never);
  registry.read.mockResolvedValue(after);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(terminalsFor).mockReturnValue(terminals as never);
  vi.mocked(signedBody).mockImplementation((_env, command, body) => ({
    body: `${command} signed ${body}`,
  }));
  vi.mocked(briefArgs).mockResolvedValue(["--brief", "work"]);
  vi.mocked(availableParallelism).mockReturnValue(7);
  terminals.list.mockResolvedValue([{ id: "t1", state: "live" }]);
  terminals.run.mockResolvedValue({ id: "t2" });
  terminals.get.mockResolvedValue({ state: "live" });
});

describe("the host check", () => {
  it("uses twice the host's CPUs as the load limit when none is set", async () => {
    vi.mocked(spawnLoadRefusal).mockReturnValue("too busy");
    const { ports } = portsWith();
    expect(await ports.refusal()).toBe("too busy");
    expect(spawnLoadRefusal).toHaveBeenCalledWith(
      expect.objectContaining({
        env: expect.objectContaining({ KORE_SPAWN_MAX_LOAD: "14" }),
      }),
    );
  });

  it("keeps a limit that the host sets", async () => {
    await portsWith({ KORE_SPAWN_MAX_LOAD: "8" }).ports.refusal();
    expect(spawnLoadRefusal).toHaveBeenCalledWith(
      expect.objectContaining({
        env: expect.objectContaining({ KORE_SPAWN_MAX_LOAD: "8" }),
      }),
    );
  });

  it("refuses while a live run holds the host lease", async () => {
    vi.mocked(hostLeaseRefusal).mockResolvedValue("a live run");
    expect(await portsWith().ports.refusal()).toBe("a live run");
  });
});

const session = {
  name: NAME,
  role: "advisor",
  issue: 12,
  brief: "work",
} as const;

describe("starting a session", () => {
  it("spawns under the schedule's own live parent terminal", async () => {
    const { deps, ports } = portsWith();
    expect(await ports.start(session)).toBeUndefined();
    expect(terminals.list).toHaveBeenCalledWith({
      labels: { "kore-decision-parent": "1" },
    });
    expect(terminals.run).not.toHaveBeenCalled();
    expect(deps.runner.run).toHaveBeenCalledWith(
      "node",
      [
        "/repo/skills/bin/harness.mjs",
        "session",
        "spawn",
        "--role",
        "advisor",
        "--name",
        NAME,
        "--idea",
        "12",
        "--brief",
        "work",
        "--no-wait",
      ],
      { cwd: "/repo", env: { HOME: "/home/agent", HC_TERMINAL_ID: "t1" } },
    );
  });

  it("starts the parent, a program that runs no typed text, when none is live", async () => {
    terminals.list.mockResolvedValue([{ id: "t0", state: "finished" }]);
    const { deps, ports } = portsWith();
    await ports.start({ ...session, role: "challenger", model: "m" });
    expect(terminals.run).toHaveBeenCalledWith({
      argv: ["sleep", "infinity"],
      name: "kore-decision-parent",
      cwd: "/repo",
      labels: { "kore-decision-parent": "1" },
    });
    expect(deps.runner.run).toHaveBeenCalledWith(
      "node",
      expect.arrayContaining(["--model", "m"]),
      expect.objectContaining({
        env: expect.objectContaining({ HC_TERMINAL_ID: "t2" }),
      }),
    );
  });
});

describe("a session that cannot start", () => {
  it.each(["list", "run"] as const)(
    "spawns nothing and gives the cause when hc fails to %s",
    async (call) => {
      terminals.list.mockResolvedValue([]);
      terminals[call].mockResolvedValue(GONE);
      const { deps, ports } = portsWith();
      expect(await ports.start(session)).toBe("hc is down");
      expect(deps.runner.run).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["no model shown\n", "no model shown"],
    [
      "",
      "session spawn gave no output. Read the log with journalctl -u kore-decision-schedule.service on this host",
    ],
  ])("gives the cause of a failed spawn (%j)", async (stderr, cause) => {
    const { deps, ports } = portsWith();
    deps.runner.run.mockResolvedValue({ code: 1, stdout: "", stderr });
    expect(await ports.start(session)).toBe(cause);
  });
});

describe("the state of a session", () => {
  it("is none when no session has that name", async () => {
    vi.mocked(openSessionTarget).mockResolvedValue({ error: "no session" });
    expect(await portsWith().ports.state(NAME)).toEqual({ kind: "none" });
  });

  it("is none when the session never got a terminal, so the next run starts it", async () => {
    recorded({ starting: true, createdAt: OLD, closedAt: OLD });
    expect(await portsWith().ports.state(NAME)).toEqual({ kind: "none" });
  });

  it("is running while it has no report", async () => {
    recorded({ terminal: "t5", createdAt: RECENT });
    vi.mocked(settleSessionTarget).mockResolvedValue("pending");
    expect(await portsWith().ports.state(NAME)).toEqual({ kind: "running" });
    expect(endOnHc).not.toHaveBeenCalled();
  });

  it("is ended with its report, and ends its terminal as the parent", async () => {
    const result = { outcome: "done", at: RECENT, summary: "decided" };
    recorded(
      { terminal: "t5", createdAt: RECENT },
      { terminal: "t5", createdAt: RECENT, reportSeq: 1, result },
    );
    vi.mocked(settleSessionTarget).mockResolvedValue({ outcome: "done" });
    expect(await portsWith().ports.state(NAME)).toEqual({
      kind: "ended",
      ...result,
    });
    expect(endReported).toHaveBeenCalledWith(
      expect.objectContaining({
        env: expect.objectContaining({ HC_TERMINAL_ID: "t1" }),
      }),
      registry,
      NAME,
    );
  });

  it("is failed, not blocked, when it stopped with no report, once its terminal is ended", async () => {
    vi.mocked(endOnHc).mockResolvedValue("ended");
    recorded({
      terminal: "t5",
      createdAt: RECENT,
      result: { outcome: "blocked", at: RECENT, summary: "stopped" },
    });
    expect(await portsWith().ports.state(NAME)).toEqual({
      kind: "ended",
      outcome: "failed",
      at: RECENT,
      summary: "stopped",
    });
    expect(settleSessionTarget).not.toHaveBeenCalled();
    expect(endOnHc).toHaveBeenCalled();
  });

  it("stays running when a stopped session with no report cannot be ended", async () => {
    recorded({
      terminal: "t5",
      createdAt: RECENT,
      result: { outcome: "blocked", at: RECENT, summary: "stopped" },
    });
    vi.mocked(endOnHc).mockResolvedValue("left");
    expect(await portsWith().ports.state(NAME)).toEqual({ kind: "running" });
  });
});

describe("a session that stays silent", () => {
  it("ends a session with no report after 2 hours", async () => {
    recorded({ terminal: "t5", createdAt: OLD });
    vi.mocked(settleSessionTarget).mockResolvedValue("pending");
    vi.mocked(endOnHc).mockResolvedValue("ended");
    expect(await portsWith().ports.state(NAME)).toEqual({
      kind: "ended",
      outcome: "failed",
      at: OLD,
      summary: "it gave no report in 2 hours",
    });
    expect(endOnHc).toHaveBeenCalled();
    expect(settleEnded).toHaveBeenCalled();
  });

  it.each(["left", { error: "hc is down" }] as const)(
    "stays running when its old terminal cannot be ended (%j), so no second session starts beside it",
    async (outcome) => {
      recorded({ terminal: "t5", createdAt: OLD });
      vi.mocked(settleSessionTarget).mockResolvedValue("pending");
      vi.mocked(endOnHc).mockResolvedValue(outcome);
      expect(await portsWith().ports.state(NAME)).toEqual({ kind: "running" });
      expect(settleEnded).not.toHaveBeenCalled();
    },
  );
});

describe("writes on the brief", () => {
  it("posts a signed comment", async () => {
    const { deps, ports } = portsWith();
    expect(await ports.comment(12, "text")).toBeUndefined();
    expect(deps.runner.run).toHaveBeenCalledWith(
      "gh",
      ["issue", "comment", "12", "--repo", "o/r", "--body-file", "-"],
      {
        cwd: "/repo",
        input: "decision schedule signed text",
      },
    );
  });

  it("posts nothing without a sender line", async () => {
    const { deps, ports } = portsWith();
    vi.mocked(signedBody).mockReturnValue({ error: "no sender" });
    expect(await ports.comment(12, "text")).toBe("no sender");
    expect(deps.runner.run).not.toHaveBeenCalled();
  });

  it("adds the owner's label", async () => {
    const { deps, ports } = portsWith();
    await ports.label(12);
    expect(editLabels).toHaveBeenCalledWith(
      deps.runner,
      { repo: "o/r", cwd: "/repo", rerun: "`harness decision schedule`" },
      12,
      ["decision:one-way-wait"],
      [],
    );
  });

  it("closes the issue, and gives gh's message when that fails", async () => {
    const { deps, ports } = portsWith();
    expect(await ports.close(12)).toBeUndefined();
    expect(deps.runner.run).toHaveBeenCalledWith(
      "gh",
      ["issue", "close", "12", "--repo", "o/r"],
      { cwd: "/repo" },
    );
    deps.runner.run.mockResolvedValue({ code: 1, stdout: "", stderr: "no\n" });
    expect(await ports.close(12)).toBe(
      "gh issue close failed: no. Check gh auth status on this host; the next hourly run tries again",
    );
  });
});
