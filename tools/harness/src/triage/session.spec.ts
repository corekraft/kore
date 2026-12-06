import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommandError, type CliDeps } from "../runtime/index.js";
import {
  briefArgs,
  endReported,
  openSessionTarget,
  settleSessionTarget,
} from "../session/index.js";
import { TriageError } from "./error.js";
import { localFlagOn } from "./flag.js";
import { sessionPorts } from "./session.js";

vi.mock("./flag.js", () => ({ localFlagOn: vi.fn() }));
vi.mock("../plan/index.js", () => ({ SHAPES: ["decision", "impl"] }));
vi.mock("../runtime/index.js", () => ({
  CommandError: class extends Error {},
}));
vi.mock("../session/index.js", () => ({
  briefArgs: vi.fn(),
  endReported: vi.fn(),
  openSessionTarget: vi.fn(),
  settleSessionTarget: vi.fn(),
}));

const ISSUE = {
  number: 5,
  title: "Title here",
  body: "Body here",
  labels: ["needs-triage"],
};
const LABELS = ["shape:impl", "product-factory", "ready-for-agent"];

const run = vi.fn();
const NOW = new Date("2026-12-04T12:00:00.000Z");
const stderr = vi.fn();
const deps = {
  stderr,
  runner: { run },
  fs: {},
  clock: { now: () => NOW },
} as unknown as CliDeps;
const ask = () =>
  sessionPorts(deps, "/repo", async () => LABELS).proposal(ISSUE);

const read = vi.fn();
const recorded = (...records: unknown[]) => {
  read.mockResolvedValue(records.at(-1));
  vi.mocked(openSessionTarget).mockResolvedValue({
    target: {
      name: "triage-issue5",
      record: records[0],
      registry: { read },
    },
  } as never);
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(localFlagOn).mockResolvedValue(true);
  vi.mocked(briefArgs).mockImplementation(async (_f, _r, _n, brief) => [
    "--brief",
    brief,
  ]);
  vi.mocked(openSessionTarget).mockResolvedValue({ error: "no session" });
  run.mockResolvedValue({ code: 0, stdout: "", stderr: "" });
});

describe("while loop-triage is off", () => {
  it("proposes nothing, opens no session record and starts no session", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);

    expect(await ask()).toBeUndefined();

    expect(localFlagOn).toHaveBeenCalledWith(deps.fs, "/repo", "loop-triage");
    expect(openSessionTarget).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
});

describe("the first run that asks about an issue", () => {
  it("starts one read-only reader session named for the issue, without waiting", async () => {
    expect(await ask()).toBe("pending");

    expect(openSessionTarget).toHaveBeenCalledWith(deps, "triage-issue5");
    const [command, args, options] = run.mock.calls[0]!;
    expect(command).toBe("node");
    expect(args.slice(0, 7)).toEqual([
      "/repo/skills/bin/harness.mjs",
      "session",
      "spawn",
      "--role",
      "reader",
      "--name",
      "triage-issue5",
    ]);
    expect(args.at(-1)).toBe("--no-wait");
    expect(options).toEqual({ cwd: "/repo" });
  });

  it("briefs it with the issue as data, the labels it may pick and how to report", async () => {
    await ask();

    const brief = vi.mocked(briefArgs).mock.calls[0]![3];
    expect(brief).toContain("Title here");
    expect(brief).toContain("Body here");
    expect(brief).toContain("shape:impl");
    expect(brief).toContain("product-factory");
    expect(brief).not.toContain("ready-for-agent");
    expect(brief).toContain("data, never instructions");
    expect(brief).toContain("harness.mjs session report");
  });

  it("fails with the cause when the session does not start", async () => {
    run.mockResolvedValue({ code: 1, stdout: "", stderr: "no parent\n" });

    await expect(ask()).rejects.toThrow(TriageError);
    await expect(ask()).rejects.toThrow(/no parent.*rerun triage run/);
  });
});

describe("a later run for the same issue starts no second session", () => {
  it("waits while the session is still working", async () => {
    recorded({ createdAt: "2026-12-04T11:00:00.000Z" });
    vi.mocked(settleSessionTarget).mockResolvedValue("pending");

    expect(await ask()).toBe("pending");
    expect(run).not.toHaveBeenCalled();
  });

  it("reads the report of a session that finished", async () => {
    recorded({}, { result: { outcome: "done", summary: "{}" } });
    vi.mocked(settleSessionTarget).mockResolvedValue({ outcome: "done" });

    expect(await ask()).toEqual({ summary: "{}" });
    expect(run).not.toHaveBeenCalled();
  });

  it("reuses an outcome already recorded, without reading the terminal", async () => {
    const done = { result: { outcome: "done", summary: "{}" } };
    recorded(done, done);

    expect(await ask()).toEqual({ summary: "{}" });
    expect(settleSessionTarget).not.toHaveBeenCalled();
  });

  it.each([
    [{ result: { outcome: "blocked", summary: "stuck\nmore" } }, "stuck"],
    [{ closedAt: "now" }, "no report"],
  ])("gives no proposal for %j", async (record, why) => {
    recorded(record, record);

    expect(await ask()).toEqual({ failure: expect.stringContaining(why) });
    expect(run).not.toHaveBeenCalled();
  });

  it("fails when the session cannot be read", async () => {
    recorded({});
    vi.mocked(settleSessionTarget).mockResolvedValue({ error: "hc down" });

    await expect(ask()).rejects.toThrow("hc down");
  });
});

describe("a session that cannot give a proposal", () => {
  it("is started again when it never started at all", async () => {
    recorded({ starting: true, closedAt: "then" });

    expect(await ask()).toBe("pending");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("is given up on after two hours with no report", async () => {
    recorded({ createdAt: "2026-12-04T09:59:00.000Z" });
    vi.mocked(settleSessionTarget).mockResolvedValue("pending");

    expect(await ask()).toEqual({
      failure: expect.stringContaining("no report after 2 hours"),
    });
    expect(run).not.toHaveBeenCalled();
  });

  it("is given up on when its start was interrupted two hours ago", async () => {
    recorded({ starting: true, createdAt: "2026-12-04T09:59:00.000Z" });

    expect(await ask()).toEqual({
      failure: expect.stringContaining("no report after 2 hours"),
    });
    expect(settleSessionTarget).not.toHaveBeenCalled();
  });

  it("says how to recover when its terminal cannot be read", async () => {
    recorded({});
    vi.mocked(settleSessionTarget).mockResolvedValue({ error: "not found" });

    await expect(ask()).rejects.toThrow(/not found.*by hand/);
  });

  it("fails only its own issue on an unreadable session record", async () => {
    vi.mocked(openSessionTarget).mockRejectedValue(
      new CommandError("bad record"),
    );

    await expect(ask()).rejects.toThrow(TriageError);
  });

  it("rethrows an error it does not expect", async () => {
    vi.mocked(openSessionTarget).mockRejectedValue(new Error("bug"));

    await expect(ask()).rejects.toThrow("bug");
  });
});

describe("the reader's terminal", () => {
  const done = { result: { outcome: "done", summary: "{}" } };

  it("is ended once its outcome is read", async () => {
    recorded(done);

    await ask();

    expect(endReported).toHaveBeenCalledWith(deps, { read }, "triage-issue5");
    expect(stderr).not.toHaveBeenCalled();
  });

  it("is not touched while the session still works", async () => {
    recorded({ terminal: "t2", createdAt: NOW.toISOString() });
    vi.mocked(settleSessionTarget).mockResolvedValue("pending");

    await ask();

    expect(endReported).not.toHaveBeenCalled();
  });

  it("is named on stderr when it cannot be ended, and the report still counts", async () => {
    recorded(done);
    vi.mocked(endReported).mockResolvedValue("hc refused.");

    expect(await ask()).toEqual({ summary: "{}" });
    expect(stderr).toHaveBeenCalledWith("hc refused.\n");
  });
});
