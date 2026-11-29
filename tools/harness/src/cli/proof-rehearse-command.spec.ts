import { beforeEach, describe, expect, it, vi } from "vitest";
import { rehearseFlag, type RehearseResult } from "../proof/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { refusalsOf } from "./pr-evidence-command.js";
import { proofRehearseRun } from "./proof-rehearse-command.js";

// Factory mocks: the rehearsal and the test guard are units of their own, so this spec runs only the command.
vi.mock("../proof/index.js", () => ({
  rehearseFlag: vi.fn(),
  ProofError: class ProofFault extends Error {},
}));
vi.mock("./pr-evidence-command.js", () => ({ refusalsOf: vi.fn() }));

const TEST = "npx vitest run src/x.spec.ts";
const AT = new Date("2026-11-29T10:00:00.000Z");

function contextOf(tests: string[] | undefined, json = false) {
  const stdout = vi.fn<(text: string) => void>();
  const stderr = vi.fn<(text: string) => void>();
  const runner: Runner = { run: vi.fn<Runner["run"]>() };
  const context: CommandContext = {
    ...contextWith(
      {
        runner,
        root: () => Promise.resolve("/repo"),
        fs: {},
        clock: { now: () => AT, sleep: () => Promise.resolve() },
        stdout,
        stderr,
      },
      {},
      json,
      "flag-x",
    ),
    ...(tests === undefined ? {} : { lists: { test: tests } }),
  };
  return { context, stdout, stderr };
}

/** A rehearsal that passed, unless a spec changes it. */
function passed(): RehearseResult {
  return {
    passed: true,
    failures: [],
    path: "/repo/.kore/rehearsal/flag-x-0123456789ab.json",
    record: {
      flag: "flag-x",
      head: "0123456789abcdef0123456789abcdef01234567",
      tests: [{ command: TEST, code: 0, output: "ok\n" }],
      offRenderIdentical: true,
      offRenderScope: "charts",
      offRenderNote: "The flag-off render comparison covers charts only.",
      onRenderOk: true,
      recordedAt: AT.toISOString(),
    },
    comparison: { identical: true },
    onRender: { ok: true, text: "" },
  };
}

describe("harness proof rehearse: refusals before anything runs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(refusalsOf).mockResolvedValue([]);
  });

  it("refuses with no --test, naming what to pass, and runs nothing", async () => {
    const { context, stderr } = contextOf(undefined);

    expect(await proofRehearseRun(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(expect.stringMatching(/--test/));
    expect(rehearseFlag).not.toHaveBeenCalled();
  });

  it("refuses a test that reaches a cluster, and runs no test", async () => {
    vi.mocked(refusalsOf).mockResolvedValue(["test 1 reaches a cluster"]);
    const { context, stderr } = contextOf([TEST]);

    expect(await proofRehearseRun(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringMatching(/test 1 reaches a cluster/),
    );
    expect(rehearseFlag).not.toHaveBeenCalled();
  });

  it("passes the flag, the tests, the root and the clock to the rehearsal", async () => {
    vi.mocked(rehearseFlag).mockResolvedValue(passed());
    const { context } = contextOf([TEST]);
    await proofRehearseRun(context);

    expect(rehearseFlag).toHaveBeenCalledWith(
      expect.objectContaining({ runner: context.deps.runner }),
      { flag: "flag-x", tests: [TEST], root: "/repo", at: AT },
    );
  });
});

describe("harness proof rehearse: what it prints", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(refusalsOf).mockResolvedValue([]);
  });

  it("prints each part, the charts-only scope and the record path, and exits 0 when it passes", async () => {
    vi.mocked(rehearseFlag).mockResolvedValue(passed());
    const { context, stdout } = contextOf([TEST]);

    expect(await proofRehearseRun(context)).toBe(0);
    const text = stdout.mock.calls.map(([line]) => line).join("");
    expect(text).toMatch(/flag-x at head 0123456789ab/);
    expect(text).toMatch(/exits 0/);
    expect(text).toMatch(/identical to main/);
    expect(text).toMatch(/charts only/);
    expect(text).toMatch(/flag-x-0123456789ab\.json/);
    expect(text).toMatch(/Rehearsal passed/);
  });

  it("names each failed part and exits 1 when the rehearsal fails", async () => {
    vi.mocked(rehearseFlag).mockResolvedValue({
      ...passed(),
      passed: false,
      failures: ["test 1 failed: npx vitest run exited 1"],
    });
    const { context, stdout } = contextOf([TEST]);

    expect(await proofRehearseRun(context)).toBe(1);
    expect(stdout.mock.calls.map(([line]) => line).join("")).toMatch(
      /Rehearsal failed: test 1 failed/,
    );
  });

  it("prints one JSON object with the verdict, the failures and the scope under --json", async () => {
    vi.mocked(rehearseFlag).mockResolvedValue(passed());
    const { context, stdout } = contextOf([TEST], true);
    await proofRehearseRun(context);

    const printed = JSON.parse(stdout.mock.calls[0]?.[0] ?? "{}");
    expect(printed).toMatchObject({
      flag: "flag-x",
      environment: "local",
      passed: true,
      failures: [],
      offRender: { identical: true, scope: "charts" },
      onRender: { ok: true },
    });
  });

  it("prints a ProofError's message to stderr and exits 1, and rethrows any other error", async () => {
    const { ProofError } = await import("../proof/index.js");
    vi.mocked(rehearseFlag).mockRejectedValueOnce(new ProofError("no main"));
    const { context, stderr } = contextOf([TEST]);

    expect(await proofRehearseRun(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith("no main\n");

    vi.mocked(rehearseFlag).mockRejectedValueOnce(new TypeError("a bug"));
    await expect(proofRehearseRun(contextOf([TEST]).context)).rejects.toThrow(
      TypeError,
    );
  });
});
