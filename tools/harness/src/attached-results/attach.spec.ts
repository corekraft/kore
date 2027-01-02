import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { attachResult, type AttachPorts } from "./attach.js";
import type { AttachedResult } from "./record.js";

const COMMIT = "1fea88fb7a89b4de1efebd137bb9787b919cda24";
const PR = 10215;
const REPO = "corekraft/kore";
const ROOT = "/repo";
const COMMENT_URL = `https://github.com/${REPO}/pull/${PR}#issuecomment-1`;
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

function portsWith(answer: RunResult = POSTED, env = {}) {
  const run = vi.fn<Runner["run"]>(async () => answer);
  const ports: AttachPorts = {
    runner: { run } as Runner,
    env,
    root: ROOT,
    repo: REPO,
  };
  return { ports, run };
}

function bodyOf(run: ReturnType<typeof portsWith>["run"]): string {
  const args = run.mock.calls[0]?.[1] ?? [];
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

    expect(run).toHaveBeenCalledTimes(1);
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

    expect(run.mock.calls.map(([command]) => command)).toEqual(["gh"]);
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
    expect(run).toHaveBeenCalledTimes(1);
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
