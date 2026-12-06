import { beforeEach, describe, expect, it, vi } from "vitest";
import { readInventory } from "../guardrail/index.js";
import { Ledger } from "../ledger/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { CLOCK, reportOf, ROOT } from "./judge-command-support.js";
import { judgeCommands } from "./judge-commands.js";
import { checkedPrecheck } from "./judge-shared.js";

vi.mock("../guardrail/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../guardrail/index.js")>()),
  readInventory: vi.fn(),
}));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  Ledger: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));
vi.mock("./build-commit-support.js", () => ({
  bundleCommit: () => "a1b2c3d",
}));
vi.mock("./judge-shared.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./judge-shared.js")>();
  return { ...actual, checkedPrecheck: vi.fn(actual.checkedPrecheck) };
});

const PLATFORM = "corekraft/kore";
const UNDERCURRENT = "corekraft/undercurrent";
const HEAD = "abcdef1234";
const RUN = 9;
const ORIGIN_REMOTE = "https://github.com/corekraft/kore.git\n";
const PR_VIEW = {
  baseRefOid: "base1234",
  body: "Safety pattern: no-behaviour-change",
  comments: [
    {
      author: { login: "bot" },
      body: "principles-review: No violations.",
      createdAt: "2026-01-02T00:00:00Z",
    },
  ],
  commits: [{ committedDate: "2026-01-01T00:00:00Z" }],
  headRefOid: HEAD,
  statusCheckRollup: [
    {
      name: "check",
      status: "COMPLETED",
      conclusion: "SUCCESS",
      detailsUrl: "https://github.com/corekraft/undercurrent/actions/runs/7",
      startedAt: "2026-01-01T00:00:00Z",
    },
  ],
};
const FULL_RUN = {
  status: "completed",
  jobs: [{ name: "full", conclusion: "success" }],
  url: "https://github.com/corekraft/undercurrent/actions/runs/9",
};

interface Reply {
  code: number;
  stdout: string;
  stderr: string;
}

const ok = (stdout: string): Reply => ({ code: 0, stdout, stderr: "" });

function replyFor(cmd: string, args: readonly string[]): Reply {
  const line = args.join(" ");
  if (cmd === "git") {
    return ok(ORIGIN_REMOTE);
  }
  if (line.startsWith("pr view")) {
    return ok(JSON.stringify(PR_VIEW));
  }
  if (line.startsWith("pr diff")) {
    return ok("");
  }
  if (line.startsWith(`api repos/${UNDERCURRENT}/contents/`)) {
    return ok("{}");
  }
  if (line.startsWith("run list")) {
    return ok(JSON.stringify([{ headSha: HEAD, databaseId: RUN }]));
  }
  if (line.startsWith("run view")) {
    return ok(JSON.stringify(FULL_RUN));
  }
  if (line.startsWith(`api repos/${PLATFORM}/compare/`)) {
    return ok("0\n");
  }
  return { code: 1, stdout: "", stderr: `unexpected call: ${cmd} ${line}` };
}

function contextOf(
  options: Record<string, string>,
  json = false,
  operand: string | undefined = "42",
) {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const run = vi.fn((cmd: string, args: readonly string[]) =>
    Promise.resolve(replyFor(cmd, args)),
  );
  const context = contextWith(
    {
      root: vi.fn().mockResolvedValue(ROOT),
      runner: { run },
      clock: CLOCK,
      stdout,
      stderr,
    },
    options,
    json,
    operand,
  );
  return { context, run, stdout, stderr };
}

const ghCalls = (run: ReturnType<typeof contextOf>["run"]) =>
  run.mock.calls.filter(([cmd]) => cmd === "gh").map(([, args]) => args);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(readInventory).mockResolvedValue({
    guardrails: [],
  } as unknown as Awaited<ReturnType<typeof readInventory>>);
});

describe("harness judge precheck --repo reads a named repository in app mode", () => {
  it("prints the verdict of the PR in the named repository and exits 0 when it is ready", async () => {
    const { context, stdout } = contextOf({
      repo: UNDERCURRENT,
      reviewer: "bot",
    });

    expect(await judgeCommands.precheck?.run(context)).toBe(0);
    const [printed] = stdout.mock.calls[0] ?? [];
    expect(String(printed)).toMatch(
      /^repository: corekraft\/undercurrent\nPR #42: ready for the judge/,
    );
  });

  it("sends every gh call to the named repository, and the freshness compare to the platform repository", async () => {
    const { context, run } = contextOf({ repo: UNDERCURRENT, reviewer: "bot" });

    await judgeCommands.precheck?.run(context);
    const calls = ghCalls(run);
    expect(calls.length).toBeGreaterThan(0);
    for (const args of calls) {
      const line = args.join(" ");
      if (line.includes("/compare/")) {
        expect(line).toContain(`repos/${PLATFORM}/compare/`);
        expect(line).not.toContain(UNDERCURRENT);
      } else {
        expect(line).toContain(UNDERCURRENT);
      }
    }
  });

  it("appends no ledger event in app mode", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });
    const { context } = contextOf({ repo: UNDERCURRENT, reviewer: "bot" });

    await judgeCommands.precheck?.run(context);
    expect(Ledger).not.toHaveBeenCalled();
    expect(fake.write).not.toHaveBeenCalled();
  });

  it("exits 1 with the fix on stderr, and reads nothing, for a --repo value that is not owner/name", async () => {
    const { context, run, stderr } = contextOf({
      repo: "undercurrent",
      reviewer: "bot",
    });

    expect(await judgeCommands.precheck?.run(context)).toBe(1);
    expect(stderr.mock.calls.join("")).toContain("--repo takes owner/name");
    expect(run).not.toHaveBeenCalled();
    expect(checkedPrecheck).not.toHaveBeenCalled();
  });
});

describe("harness judge precheck without --repo writes its events as before", () => {
  it("appends the precheck event and the declaration event for a platform verdict", async () => {
    const fake = fakeLedger();
    vi.mocked(Ledger).mockImplementation(function () {
      return fake.ledger;
    });
    vi.mocked(checkedPrecheck).mockResolvedValueOnce(
      reportOf({ friction: ["none-declared"] }),
    );
    const { context } = contextOf({ reviewer: "bot" });

    expect(await judgeCommands.precheck?.run(context)).toBe(0);
    expect(fake.write).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "precheck", number: 42 }),
    );
    expect(fake.write).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "declaration.audited",
        label: "none-declared",
        number: 42,
      }),
    );
  });
});
