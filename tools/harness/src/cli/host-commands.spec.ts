import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  HostUpdateReadError,
  judgeRange,
  readCommitFacts,
  type CommitVerdict,
  type RangeVerdict,
} from "../host-update/index.js";
import { depsWith } from "./command-support.js";
import { hostCommands } from "./host-commands.js";
import type { CommandContext } from "../runtime/index.js";

vi.mock("../host-update/index.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  judgeRange: vi.fn(),
  readCommitFacts: vi.fn(),
}));

vi.mock("./host-rollout-command.js", () => ({ rollout: {} }));

const JUDGE = "kore-judge[bot]";

function commit(
  sha: string,
  overrides: Partial<CommitVerdict> = {},
): CommitVerdict {
  return { sha, apply: true, held: false, reasons: [], ...overrides };
}

function verdictOf(
  commits: CommitVerdict[],
  reasons: string[] = [],
): RangeVerdict {
  const held = commits.filter((each) => each.held);
  return {
    accepted: held.length === 0 && reasons.length === 0,
    reasons,
    head: commits[commits.length - 1]?.sha,
    commits,
    held,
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

const accept = hostCommands["accept"];
const reads = vi.mocked(readCommitFacts);
const judges = vi.mocked(judgeRange);

beforeEach(() => {
  reads.mockReset();
  reads.mockResolvedValue([]);
  judges.mockReset();
  judges.mockReturnValue(verdictOf([]));
});

describe("host accept, refusing before it reads", () => {
  it("takes no --check flag, so a caller cannot replace the pinned check runs", () => {
    expect(Object.keys(accept?.options ?? {})).toEqual([
      "since",
      "main",
      "judge",
    ]);
  });

  it("refuses with the read error when main cannot be read, and holds nothing", async () => {
    reads.mockRejectedValue(
      new HostUpdateReadError(
        "could not read the commits of origin/main since gone: fatal",
      ),
    );
    const { context, err, out } = setup({ since: "gone" });
    const code = await accept?.run(context);
    expect(code).toBe(2);
    expect(err()).toContain(
      "could not read the commits of origin/main since gone",
    );
    expect(out()).toBe("");
    expect(judges).not.toHaveBeenCalled();
  });
});

describe("host accept, the report", () => {
  it("judges what it read, reports accepted and exits 0", async () => {
    const facts = [
      {
        sha: "aaaaaaa1",
        parents: ["p"],
        paths: ["x"],
        links: [],
        unread: [],
        pullRequests: [],
        runs: [],
      },
    ];
    reads.mockResolvedValue(facts);
    judges.mockReturnValue(verdictOf([commit("aaaaaaa1")]));
    const { context, out } = setup({ since: "applied" });
    expect(await accept?.run(context)).toBe(0);
    expect(judges).toHaveBeenCalledWith({
      applied: "applied",
      commits: facts,
      judge: JUDGE,
    });
    expect(out()).toContain("accepted aaaaaaa1");
    expect(out()).toContain("Host update accepted: aaaaaaa1 is the head");
  });

  it("names each held commit with its reasons, says the host stays put, and exits 1", async () => {
    judges.mockReturnValue(
      verdictOf([
        commit("bbbbbbb2", { held: true, reasons: ["first", "second"] }),
      ]),
    );
    const { context, out } = setup({ since: "applied" });
    expect(await accept?.run(context)).toBe(1);
    expect(out()).toContain("held bbbbbbb2: first; second");
    expect(out()).toContain("The host applies nothing from this range");
    expect(out()).toContain("mise run vps-apply");
  });
});

describe("host accept, a range with nothing to apply or no record", () => {
  it("reports that nothing needs applying when no commit changes an apply path", async () => {
    judges.mockReturnValue(verdictOf([commit("ccccccc3", { apply: false })]));
    const { context, out } = setup({ since: "applied" });
    expect(await accept?.run(context)).toBe(0);
    expect(out()).toBe("No commit changes an apply path. Nothing to apply.\n");
  });

  it("names a held commit that changes no apply path", async () => {
    judges.mockReturnValue(
      verdictOf([
        commit("eeeeeee5", { apply: false, held: true, reasons: ["why"] }),
      ]),
    );
    const { context, out } = setup({ since: "applied" });
    expect(await accept?.run(context)).toBe(1);
    expect(out()).toContain("held eeeeeee5: why");
  });

  it("holds with the range's reason when no applied commit is given, and exits 1", async () => {
    judges.mockReturnValue(
      verdictOf([commit("fffffff6", { apply: false })], ["no applied commit"]),
    );
    const { context, out } = setup({});
    expect(await accept?.run(context)).toBe(1);
    expect(judges).toHaveBeenCalledWith(
      expect.objectContaining({ applied: undefined }),
    );
    expect(out()).toContain("held: no applied commit\n");
    expect(out()).not.toContain("Nothing to apply");
    expect(out()).not.toContain("accepted");
  });
});

describe("host accept, the JSON report", () => {
  it("prints the verdict as one JSON object", async () => {
    const verdict = verdictOf([
      commit("ddddddd4", { held: true, reasons: ["why"] }),
    ]);
    judges.mockReturnValue(verdict);
    const { context, out } = setup({ since: "applied" }, true);
    expect(await accept?.run(context)).toBe(1);
    expect(JSON.parse(out())).toEqual(verdict);
  });
});

describe("host accept, its options and effects", () => {
  it("reads main from origin/main by default, from the applied commit", async () => {
    const { context } = setup({ since: "applied" });
    await accept?.run(context);
    expect(reads).toHaveBeenCalledWith(expect.anything(), "/repo", {
      main: "origin/main",
      since: "applied",
    });
  });

  it("reads the main and judge names it is given", async () => {
    const { context } = setup({
      since: "applied",
      main: "refs/remotes/origin/main",
      judge: "someone-else[bot]",
    });
    await accept?.run(context);
    expect(reads).toHaveBeenCalledWith(expect.anything(), "/repo", {
      main: "refs/remotes/origin/main",
      since: "applied",
    });
    expect(judges).toHaveBeenCalledWith(
      expect.objectContaining({ judge: "someone-else[bot]" }),
    );
  });

  it("states that it changes nothing and reaches no host", () => {
    expect(accept?.help.effects.kind).toBe("read-only");
    expect(accept?.help.effects.detail).toMatch(/changes nothing/);
    expect(accept?.help.effects.detail).toMatch(/no host/);
  });
});
