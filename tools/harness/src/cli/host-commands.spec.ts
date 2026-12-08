import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  readCommitFacts,
  HostUpdateReadError,
} from "../host-update/history.js";
import type { CommitFact } from "../host-update/accept-rule.js";
import { depsWith } from "./command-support.js";
import { hostCommands } from "./host-commands.js";
import type { CommandContext } from "../runtime/index.js";

vi.mock("../host-update/history.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../host-update/history.js")>()),
  readCommitFacts: vi.fn(),
}));

const JUDGE = "kore-judge[bot]";
const REQUIRED = ["check", "full"];

function fact(sha: string, overrides: Partial<CommitFact> = {}): CommitFact {
  return {
    sha,
    paths: [],
    pullRequests: [{ base: "main", mergeCommitSha: sha, mergedBy: JUDGE }],
    checks: { check: "success", full: "success" },
    ...overrides,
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

beforeEach(() => {
  reads.mockReset();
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
  });
});

describe("host accept, the report", () => {
  it("reports accepted and exits 0 when every host input commit clears the rule", async () => {
    reads.mockResolvedValue([
      fact("aaaaaaa1", {
        paths: ["infra/hosts/vps/roles/base/tasks/main.yaml"],
      }),
    ]);
    const { context, out } = setup({ since: "applied" }, { check: REQUIRED });
    expect(await accept?.run(context)).toBe(0);
    expect(out()).toContain("accepted aaaaaaa1");
    expect(out()).toContain("Host update accepted: aaaaaaa1 is the head");
  });

  it("names each held commit with its reasons, says the host stays put, and exits 1", async () => {
    reads.mockResolvedValue([
      fact("bbbbbbb2", {
        paths: ["infra/hosts/vps/roles/k3s/tasks/main.yaml"],
        pullRequests: [],
      }),
    ]);
    const { context, out } = setup({ since: "applied" }, { check: REQUIRED });
    expect(await accept?.run(context)).toBe(1);
    expect(out()).toContain("held bbbbbbb2:");
    expect(out()).toContain("direct push");
    expect(out()).toContain("which the root apply does not allow");
    expect(out()).toContain("The host stays where it is");
  });

  it("reports that nothing needs applying when no commit changes a host input", async () => {
    reads.mockResolvedValue([fact("ccccccc3", { paths: ["docs/index.md"] })]);
    const { context, out } = setup({}, { check: REQUIRED });
    expect(await accept?.run(context)).toBe(0);
    expect(out()).toContain(
      "No commit changes a host input. Nothing to apply.",
    );
  });

  it("reports nothing to apply for an empty range", async () => {
    reads.mockResolvedValue([]);
    const { context, out } = setup({}, { check: REQUIRED });
    expect(await accept?.run(context)).toBe(0);
    expect(out()).toContain("Nothing to apply.");
  });

  it("prints the verdict as one JSON object with the head, the commits and their reasons", async () => {
    reads.mockResolvedValue([
      fact("ddddddd4", { paths: ["infra/hosts/vps/site.yaml"] }),
    ]);
    const { context, out } = setup(
      { since: "applied" },
      { check: REQUIRED },
      true,
    );
    expect(await accept?.run(context)).toBe(1);
    const body = JSON.parse(out()) as {
      accepted: boolean;
      head: string;
      commits: { sha: string; held: boolean; reasons: string[] }[];
    };
    expect(body.accepted).toBe(false);
    expect(body.head).toBe("ddddddd4");
    expect(body.commits[0]).toMatchObject({ sha: "ddddddd4", held: true });
    expect(body.commits[0]?.reasons.join(" ")).toContain("does not allow");
  });
});

describe("host accept, its options and effects", () => {
  it("reads main from origin/main by default, from the applied commit, and judges against the default judge", async () => {
    reads.mockResolvedValue([]);
    const { context } = setup({ since: "applied" }, { check: REQUIRED });
    await accept?.run(context);
    expect(reads).toHaveBeenCalledWith(expect.anything(), "/repo", {
      main: "origin/main",
      since: "applied",
    });
  });

  it("reads the main and judge names it is given", async () => {
    reads.mockResolvedValue([
      fact("eeeeeee5", {
        paths: ["infra/hosts/vps/roles/base/tasks/main.yaml"],
      }),
    ]);
    const { context, out } = setup(
      {
        since: "applied",
        main: "refs/remotes/origin/main",
        judge: "someone-else[bot]",
      },
      { check: REQUIRED },
    );
    expect(await accept?.run(context)).toBe(1);
    expect(reads).toHaveBeenCalledWith(expect.anything(), "/repo", {
      main: "refs/remotes/origin/main",
      since: "applied",
    });
    expect(out()).toContain(
      "merged by kore-judge[bot], not the judge someone-else[bot]",
    );
  });

  it("states that it changes nothing and reaches no host", () => {
    expect(accept?.help.effects.kind).toBe("read-only");
    expect(accept?.help.effects.detail).toMatch(/changes nothing/);
    expect(accept?.help.effects.detail).toMatch(/no host/);
  });
});
