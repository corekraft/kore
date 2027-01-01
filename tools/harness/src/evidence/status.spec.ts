import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeRunner } from "../testing/index.js";
import { JudgeError } from "../judge/index.js";
import type { Run } from "./section.js";
import {
  postEvidenceStatus,
  runStatusOf,
  stateOf,
  type StatusInput,
} from "./status.js";
import { noTestOf } from "./no-test.js";
import { actionsRunOf } from "./run-facts.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));
vi.mock("./no-test.js", () => ({ noTestOf: vi.fn() }));
vi.mock("./run-facts.js", () => ({ actionsRunOf: vi.fn() }));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const DIGEST = `sha256:${"a".repeat(64)}`;
const INPUT: StatusInput = {
  repo: "corekraft/kore",
  pr: 2193,
  root: "/repo",
  head: HEAD,
  state: "success",
  digest: DIGEST,
};

describe("postEvidenceStatus posts the kore/evidence status on the head commit", () => {
  it("posts the state, the kore/evidence context and the digest to the head's statuses", async () => {
    const runner = new FakeRunner();
    await postEvidenceStatus(runner, INPUT);
    expect(runner.calls).toEqual([
      {
        command: "gh",
        args: [
          "api",
          "--method",
          "POST",
          `repos/corekraft/kore/statuses/${HEAD}`,
          "-f",
          "state=success",
          "-f",
          "context=kore/evidence",
          "-f",
          `description=${DIGEST}`,
        ],
        options: { cwd: "/repo" },
      },
    ]);
  });

  it("names gh's failure, and that the body is already written, so a rerun can post the status", async () => {
    const runner = new FakeRunner([
      {
        match: (command) => command === "gh",
        result: { code: 1, stderr: "Resource not accessible" },
      },
    ]);
    const failure = await postEvidenceStatus(runner, INPUT).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(JudgeError);
    expect((failure as Error).message).toMatch(/Resource not accessible/);
    expect((failure as Error).message).toMatch(/rerun harness pr evidence/);
    expect((failure as Error).message).toMatch(/already in the body/);
  });
});

describe("postEvidenceStatus links the kore/evidence status to its run when a run link exists", () => {
  const RUN_URL = "https://github.com/corekraft/kore/actions/runs/4242";

  it("adds target_url when the input names a run link", async () => {
    const runner = new FakeRunner();
    await postEvidenceStatus(runner, { ...INPUT, targetUrl: RUN_URL });
    expect(runner.calls).toEqual([
      {
        command: "gh",
        args: [
          "api",
          "--method",
          "POST",
          `repos/corekraft/kore/statuses/${HEAD}`,
          "-f",
          "state=success",
          "-f",
          "context=kore/evidence",
          "-f",
          `description=${DIGEST}`,
          "-f",
          `target_url=${RUN_URL}`,
        ],
        options: { cwd: "/repo" },
      },
    ]);
  });

  it("adds no target_url for a local run with no run link", async () => {
    const runner = new FakeRunner();
    await postEvidenceStatus(runner, INPUT);
    expect(runner.calls[0]?.args).not.toContain("target_url=");
  });
});

describe("runStatusOf reads the status's target url from the environment", () => {
  const RUN_URL = "https://github.com/corekraft/kore/actions/runs/4242";
  const ENV = { GITHUB_RUN_ID: "4242" };

  it("targets the run link when the environment names a run", () => {
    vi.mocked(actionsRunOf).mockReturnValue({
      link: RUN_URL,
      startedFromMain: true,
    });
    expect(runStatusOf(ENV)).toEqual({ targetUrl: RUN_URL });
    expect(actionsRunOf).toHaveBeenCalledWith(ENV);
  });

  it("names no target url when the environment names no run", () => {
    vi.mocked(actionsRunOf).mockReturnValue(undefined);
    expect(runStatusOf(ENV)).toEqual({});
  });
});

describe("stateOf reads the runs: success when every command exits 0, failure otherwise", () => {
  it("is success when every command exits 0", () => {
    const runs: Run[] = [
      { command: "npm test", code: 0, output: "ok\n" },
      { command: "npm run lint", code: 0, output: "" },
    ];
    expect(stateOf(runs)).toBe("success");
  });

  it("is failure when any command exits non-zero, so the status does not claim a pass", () => {
    const runs: Run[] = [
      { command: "npm test", code: 0, output: "ok\n" },
      { command: "npm run lint", code: 1, output: "lint failed\n" },
    ];
    expect(stateOf(runs)).toBe("failure");
  });
});

describe("stateOf, given the named tests, never reads a run that ran no test as a pass", () => {
  const EMPTY = { command: "empty", code: 0, output: "" };
  const PROVES = { command: "npm test", code: 1, output: "AssertionError\n" };

  beforeEach(() => {
    vi.mocked(noTestOf).mockImplementation((run) =>
      run.command === "empty" ? "ran no test" : undefined,
    );
  });

  it("is failure for a command or a named test that ran no test", () => {
    expect(stateOf([EMPTY], [])).toBe("failure");
    expect(stateOf([], [EMPTY])).toBe("failure");
  });

  it("is success when a named test only failed at the merge base, as a proof does", () => {
    expect(stateOf([], [PROVES])).toBe("success");
  });

  it("reads only the exit codes without the named tests", () => {
    expect(stateOf([EMPTY])).toBe("success");
  });
});
