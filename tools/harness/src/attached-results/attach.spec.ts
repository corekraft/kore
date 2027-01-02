import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { attachResult, type AttachPorts } from "./attach.js";
import type { AttachedResult } from "./record.js";

const COMMIT = "1fea88fb7a89b4de1efebd137bb9787b919cda24";
const PR = 10215;
const REPO = "corekraft/kore";
const ROOT = "/repo";
const COMMENT_URL = `https://github.com/${REPO}/pull/${PR}#issuecomment-1`;
const EXISTING_URL = `https://github.com/${REPO}/pull/${PR}#issuecomment-2`;
const OTHER_URL = `https://github.com/${REPO}/pull/${PR}#issuecomment-3`;
const COMMAND =
  "mise run test-related tools/harness/src/attached-results/attach.spec.ts";
const SENDER_LINE = "sender: the main session (pr attach)";

const PASSED: AttachedResult = {
  commit: COMMIT,
  commands: [COMMAND],
  counts: { passed: 7, failed: 0, skipped: 0 },
  endCode: 0,
  result: "passed",
};

const POSTED: RunResult = { code: 0, stdout: `${COMMENT_URL}\n`, stderr: "" };
const NO_COMMENTS: RunResult = {
  code: 0,
  stdout: '{"comments":[]}',
  stderr: "",
};

function listingOf(...comments: { body: string; url: string }[]): RunResult {
  return { code: 0, stdout: JSON.stringify({ comments }), stderr: "" };
}

function portsWith(
  answer: RunResult = POSTED,
  env = {},
  listing: RunResult = NO_COMMENTS,
) {
  const run = vi.fn<Runner["run"]>(async (_command, args) =>
    args[0] === "pr" && args[1] === "view" ? listing : answer,
  );
  const ports: AttachPorts = {
    runner: { run } as Runner,
    env,
    root: ROOT,
    repo: REPO,
  };
  return { ports, run };
}

type RunMock = ReturnType<typeof portsWith>["run"];

function postsOf(run: RunMock) {
  return run.mock.calls.filter(([, args]) => args[1] === "comment");
}

function bodyOf(run: RunMock): string {
  const args = postsOf(run)[0]?.[1] ?? [];
  return args[args.indexOf("--body") + 1] ?? "";
}

function recordInBody(body: string): unknown {
  const fenced = /```json\n([\s\S]*?)\n```/.exec(body);
  return JSON.parse(fenced?.[1] ?? "null");
}

describe("attachResult: the record reaches GitHub as one pull request comment", () => {
  it("posts one comment on the pull request of its repository", async () => {
    const { ports, run } = portsWith();

    await attachResult(ports, PR, PASSED);

    expect(postsOf(run)).toHaveLength(1);
    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "pr",
        "comment",
        String(PR),
        "--repo",
        REPO,
        "--body",
        expect.any(String),
      ],
      { cwd: ROOT },
    );
  });

  it("returns the link that GitHub prints for the comment", async () => {
    const { ports } = portsWith();

    await expect(attachResult(ports, PR, PASSED)).resolves.toBe(COMMENT_URL);
  });

  it("runs no git command, so the record can land before the commit is pushed", async () => {
    const { ports, run } = portsWith();

    await attachResult(ports, PR, PASSED);

    expect(run.mock.calls.map(([command]) => command)).toEqual(["gh", "gh"]);
  });
});

describe("attachResult: the comment holds the record that the test run wrote", () => {
  it("names the commit, the result and the counts in the body", async () => {
    const { ports, run } = portsWith();

    await attachResult(ports, PR, PASSED);

    const body = bodyOf(run);
    expect(body).toContain(COMMIT);
    expect(body).toContain("passed");
    expect(body).toContain("7 passed, 0 failed, 0 skipped");
  });

  it("carries the record as JSON that reads back equal to the record", async () => {
    const { ports, run } = portsWith();

    await attachResult(ports, PR, PASSED);

    expect(recordInBody(bodyOf(run))).toEqual(PASSED);
  });

  it("names the main session as the sender when no role is set", async () => {
    const { ports, run } = portsWith();

    await attachResult(ports, PR, PASSED);

    expect(bodyOf(run).split("\n")[0]).toBe(SENDER_LINE);
  });

  it("names the role and the session of the writer that attaches the result", async () => {
    const { ports, run } = portsWith(POSTED, {
      KORE_ROLE: "ticket-writer",
      KORE_AGENT: "ticket-10215-writer",
    });

    await attachResult(ports, PR, PASSED);

    expect(bodyOf(run).split("\n")[0]).toBe(
      "sender: ticket-writer ticket-10215-writer (pr attach)",
    );
  });
});

describe("attachResult: a record that GitHub already holds is not posted twice", () => {
  it("returns the link of the comment that holds the same record, and posts nothing", async () => {
    const first = portsWith();
    await attachResult(first.ports, PR, PASSED);
    const sent = bodyOf(first.run);
    const again = portsWith(
      POSTED,
      {},
      listingOf({ body: sent, url: EXISTING_URL }),
    );

    await expect(attachResult(again.ports, PR, PASSED)).resolves.toBe(
      EXISTING_URL,
    );
    expect(postsOf(again.run)).toHaveLength(0);
  });

  it("returns the link of the same record that another session attached, and posts nothing", async () => {
    const first = portsWith();
    await attachResult(first.ports, PR, PASSED);
    const sent = bodyOf(first.run);
    const other = portsWith(
      POSTED,
      { KORE_ROLE: "ticket-writer", KORE_AGENT: "ticket-10215-writer" },
      listingOf({ body: sent, url: EXISTING_URL }),
    );

    await expect(attachResult(other.ports, PR, PASSED)).resolves.toBe(
      EXISTING_URL,
    );
    expect(postsOf(other.run)).toHaveLength(0);
  });

  it("posts the record when the listed comments hold other text", async () => {
    const { ports, run } = portsWith(
      POSTED,
      {},
      listingOf({ body: "another comment", url: OTHER_URL }),
    );

    await expect(attachResult(ports, PR, PASSED)).resolves.toBe(COMMENT_URL);
    expect(postsOf(run)).toHaveLength(1);
  });

  it("refuses and posts nothing when GitHub cannot list the comments", async () => {
    const { ports, run } = portsWith(
      POSTED,
      {},
      {
        code: 1,
        stdout: "",
        stderr: "HTTP 502: Bad Gateway",
      },
    );

    await expect(attachResult(ports, PR, PASSED)).rejects.toThrow(
      /could not read the comments.*nothing is posted.*HTTP 502/s,
    );
    expect(postsOf(run)).toHaveLength(0);
  });

  it("refuses and posts nothing when the comment list is not JSON", async () => {
    const { ports, run } = portsWith(
      POSTED,
      {},
      {
        code: 0,
        stdout: "<html>",
        stderr: "",
      },
    );

    await expect(attachResult(ports, PR, PASSED)).rejects.toThrow(
      "not JSON, so nothing is posted",
    );
    expect(postsOf(run)).toHaveLength(0);
  });
});

describe("attachResult: a refused record attaches nothing", () => {
  it("says that nothing is attached when GitHub refuses the comment", async () => {
    const { ports, run } = portsWith({
      code: 1,
      stdout: "",
      stderr: "HTTP 404: Not Found",
    });

    await expect(attachResult(ports, PR, PASSED)).rejects.toThrow(
      /nothing is attached.*HTTP 404.*gh auth status/s,
    );
    expect(postsOf(run)).toHaveLength(1);
  });

  it("refuses a record with no full commit, and posts nothing", async () => {
    const { ports, run } = portsWith();

    await expect(
      attachResult(ports, PR, { ...PASSED, commit: "main" }),
    ).rejects.toThrow("git rev-parse HEAD");
    expect(run).not.toHaveBeenCalled();
  });

  it.each([0, -1, 1.5])(
    "refuses the pull request number %s, and posts nothing",
    async (pr) => {
      const { ports, run } = portsWith();

      await expect(attachResult(ports, pr, PASSED)).rejects.toThrow(
        "a whole number above 0",
      );
      expect(run).not.toHaveBeenCalled();
    },
  );

  it("refuses a writer that names a role but no session name, and posts nothing", async () => {
    const { ports, run } = portsWith(POSTED, { KORE_ROLE: "ticket-writer" });

    await expect(attachResult(ports, PR, PASSED)).rejects.toThrow(
      "harness session spawn",
    );
    expect(run).not.toHaveBeenCalled();
  });
});
