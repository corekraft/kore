import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  HostUpdateReadError,
  readRolloutVerdict,
  type RolloutVerdict,
} from "../host-update/index.js";
import { depsWith } from "./command-support.js";
import { hostCommands } from "./host-commands.js";
import { rollout } from "./host-rollout-command.js";
import type { CommandContext } from "../runtime/index.js";

vi.mock("../host-update/index.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readRolloutVerdict: vi.fn(),
}));

const JUDGE = "kore-judge[bot]";
const APPLIED = "a".repeat(40);

function verdictOf(
  verdict: RolloutVerdict["verdict"],
  commits: RolloutVerdict["commits"] = [],
): RolloutVerdict {
  return {
    verdict,
    head: commits[commits.length - 1]?.sha,
    commits,
    safeThrough: undefined,
  };
}

function setup(options: Record<string, string | boolean>, json = false) {
  const out: string[] = [];
  const err: string[] = [];
  const runner = { run: vi.fn() };
  const deps = depsWith({
    runner,
    root: () => Promise.resolve("/repo"),
    stdout: (text: string) => out.push(text),
    stderr: (text: string) => err.push(text),
  });
  const context: CommandContext = { json, options, deps };
  return { context, runner, out: () => out.join(""), err: () => err.join("") };
}

const reads = vi.mocked(readRolloutVerdict);

beforeEach(() => {
  reads.mockReset();
  reads.mockResolvedValue(verdictOf("skip"));
});

describe("host rollout, refusing before it reads", () => {
  it.each([
    ["--since", { release: "v0.60.0", "host-applied": APPLIED }],
    ["--release", { since: "applied", "host-applied": APPLIED }],
    ["--host-applied", { since: "applied", release: "v0.60.0" }],
  ])("refuses a missing %s and reads nothing", async (_flag, options) => {
    const { context, err, out, runner } = setup(options);
    expect(await rollout.run(context)).toBe(2);
    expect(err()).toBe(
      "harness host rollout needs --since, --release and --host-applied.\n",
    );
    expect(out()).toBe("");
    expect(reads).not.toHaveBeenCalled();
    expect(runner.run).not.toHaveBeenCalled();
  });
});

describe("host rollout, the report", () => {
  it("names each held commit with its reasons and exits 1 on hold", async () => {
    reads.mockResolvedValue(
      verdictOf("hold", [
        {
          sha: "bbbbbbb1",
          verdict: "hold",
          reasons: ["has no pull request", "changes the version pins"],
        },
      ]),
    );
    const { context, out } = setup({
      since: "applied",
      release: "v0.60.0",
      "host-applied": APPLIED,
    });
    expect(await rollout.run(context)).toBe(1);
    expect(out()).toContain(
      "held bbbbbbb1: has no pull request; changes the version pins",
    );
    expect(out()).toContain(
      "Rollout verdict: hold. The rollout applies nothing from this range.",
    );
  });

  it("exits 0 and names the head when the verdict is accept", async () => {
    reads.mockResolvedValue(
      verdictOf("accept", [
        { sha: "ccccccc1", verdict: "accept", reasons: [] },
      ]),
    );
    const { context, out } = setup({
      since: "applied",
      release: "v0.60.0",
      "host-applied": APPLIED,
    });
    expect(await rollout.run(context)).toBe(0);
    expect(out()).toContain("accepted ccccccc1");
    expect(out()).toContain(
      "Rollout verdict: accept. The rollout can apply ccccccc1.",
    );
  });

  it("exits 0 when the verdict is skip, because no commit starts a rollout", async () => {
    reads.mockResolvedValue(
      verdictOf("skip", [{ sha: "ddddddd1", verdict: "skip", reasons: [] }]),
    );
    const { context, out } = setup({
      since: "applied",
      release: "v0.60.0",
      "host-applied": APPLIED,
    });
    expect(await rollout.run(context)).toBe(0);
    expect(out()).toContain("skipped ddddddd1");
    expect(out()).toContain(
      "Rollout verdict: skip. No commit starts a rollout.",
    );
  });
});

describe("host rollout, the request and the JSON output", () => {
  it("passes the request to the read, with the judge app by default", async () => {
    const { context, runner } = setup({
      since: "applied",
      release: "v0.60.0",
      "host-applied": APPLIED,
    });
    await rollout.run(context);
    expect(reads).toHaveBeenCalledWith(runner, "/repo", {
      main: "origin/main",
      since: "applied",
      release: "v0.60.0",
      hostApplied: APPLIED,
      judge: JUDGE,
    });
  });

  it("prints the verdict object on one line with --json", async () => {
    const report = verdictOf("accept", [
      { sha: "eeeeeee1", verdict: "accept", reasons: [] },
    ]);
    reads.mockResolvedValue(report);
    const { context, out } = setup(
      { since: "applied", release: "v0.60.0", "host-applied": APPLIED },
      true,
    );
    expect(await rollout.run(context)).toBe(0);
    expect(out()).toBe(`${JSON.stringify(report)}\n`);
  });
});

describe("host rollout, a failed read", () => {
  it("exits 2 with the read error on stderr and nothing on stdout", async () => {
    reads.mockRejectedValue(
      new HostUpdateReadError("could not compare applied with head: fatal"),
    );
    const { context, out, err } = setup({
      since: "applied",
      release: "v0.60.0",
      "host-applied": APPLIED,
    });
    expect(await rollout.run(context)).toBe(2);
    expect(err()).toContain("could not compare applied with head: fatal");
    expect(out()).toBe("");
  });

  it("writes the error as JSON before the message with --json", async () => {
    reads.mockRejectedValue(new HostUpdateReadError("bad release"));
    const { context, err } = setup(
      { since: "applied", release: "v0.60.0", "host-applied": APPLIED },
      true,
    );
    expect(await rollout.run(context)).toBe(2);
    expect(err()).toBe('{"error":"bad release"}\nbad release\n');
  });

  it("throws any other error", async () => {
    reads.mockRejectedValue(new Error("disk gone"));
    const { context } = setup({
      since: "applied",
      release: "v0.60.0",
      "host-applied": APPLIED,
    });
    await expect(rollout.run(context)).rejects.toThrow("disk gone");
  });
});

describe("host rollout, registration", () => {
  it("is registered beside accept under the name rollout", () => {
    expect(hostCommands["rollout"]).toBe(rollout);
  });
});
