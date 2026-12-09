import { beforeEach, describe, expect, it, vi } from "vitest";
import { readCommitFacts } from "../host-update/history.js";
import { HostUpdateReadError } from "../host-update/read-error.js";
import {
  judgeRange,
  type CommitVerdict,
  type RangeVerdict,
} from "../host-update/accept-rule.js";
import { depsWith } from "./command-support.js";
import { hostCommands } from "./host-commands.js";
import type { CommandContext } from "../runtime/index.js";

vi.mock("../host-update/history.js", () => ({ readCommitFacts: vi.fn() }));
vi.mock("../host-update/accept-rule.js", () => ({
  judgeRange: vi.fn(),
  touchesHostInput: vi.fn(),
}));

const JUDGE = "kore-judge[bot]";
const REQUIRED = ["check", "full"];

function commit(
  sha: string,
  overrides: Partial<CommitVerdict> = {},
): CommitVerdict {
  return { sha, hostInput: true, held: false, reasons: [], ...overrides };
}

function verdictOf(commits: CommitVerdict[]): RangeVerdict {
  const held = commits.filter((each) => each.held);
  return {
    accepted: held.length === 0,
    head: commits[commits.length - 1]?.sha,
    commits,
    held,
  };
}

function setup(
  options: Record<string, string | boolean>,
  lists?: Record<string, string[]>,
  json = false,
) {
  const out: string[] = [];
  const err: string[] = [];
  const runner = { run: vi.fn() };
  const deps = depsWith({
    runner,
    root: () => Promise.resolve("/repo"),
    stdout: (text: string) => out.push(text),
    stderr: (text: string) => err.push(text),
  });
  const context: CommandContext = {
    json,
    options,
    ...(lists === undefined ? {} : { lists }),
    deps,
  };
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
  it("refuses without a --check name, because the required check names come from the host", async () => {
    const { context, runner, err } = setup({});
    const code = await accept?.run(context);
    expect(code).toBe(2);
    expect(err()).toMatch(/--check/);
    expect(reads).not.toHaveBeenCalled();
    expect(runner.run).not.toHaveBeenCalled();
  });

  it("refuses with the read error when main cannot be read, and holds nothing", async () => {
    reads.mockRejectedValue(
      new HostUpdateReadError(
        "could not read the commits of origin/main since gone: fatal",
      ),
    );
    const { context, err, out } = setup({ since: "gone" }, { check: REQUIRED });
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
        checks: {},
      },
    ];
    reads.mockResolvedValue(facts);
    judges.mockReturnValue(verdictOf([commit("aaaaaaa1")]));
    const { context, out } = setup({ since: "applied" }, { check: REQUIRED });
    expect(await accept?.run(context)).toBe(0);
    expect(judges).toHaveBeenCalledWith({
      commits: facts,
      requiredChecks: REQUIRED,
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
    const { context, out } = setup({ since: "applied" }, { check: REQUIRED });
    expect(await accept?.run(context)).toBe(1);
    expect(out()).toContain("held bbbbbbb2: first; second");
    expect(out()).toContain("The host stays where it is");
  });

  it("reports that nothing needs applying when no commit changes a host input", async () => {
    judges.mockReturnValue(
      verdictOf([commit("ccccccc3", { hostInput: false })]),
    );
    const { context, out } = setup({}, { check: REQUIRED });
    expect(await accept?.run(context)).toBe(0);
    expect(out()).toContain(
      "No commit changes a host input. Nothing to apply.",
    );
  });

  it("prints the verdict as one JSON object", async () => {
    const verdict = verdictOf([
      commit("ddddddd4", { held: true, reasons: ["why"] }),
    ]);
    judges.mockReturnValue(verdict);
    const { context, out } = setup(
      { since: "applied" },
      { check: REQUIRED },
      true,
    );
    expect(await accept?.run(context)).toBe(1);
    expect(JSON.parse(out())).toEqual(verdict);
  });
});

describe("host accept, its options and effects", () => {
  it("reads main from origin/main by default, from the applied commit", async () => {
    const { context } = setup({ since: "applied" }, { check: REQUIRED });
    await accept?.run(context);
    expect(reads).toHaveBeenCalledWith(expect.anything(), "/repo", {
      main: "origin/main",
      since: "applied",
    });
  });

  it("reads the main and judge names it is given", async () => {
    const { context } = setup(
      {
        since: "applied",
        main: "refs/remotes/origin/main",
        judge: "someone-else[bot]",
      },
      { check: REQUIRED },
    );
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
