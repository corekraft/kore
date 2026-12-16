import { describe, expect, it, vi } from "vitest";
import { FakeRunner } from "../testing/index.js";
import { JudgeError } from "../judge/index.js";
import type { Run } from "./section.js";
import { postEvidenceStatus, stateOf, type StatusInput } from "./status.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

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
