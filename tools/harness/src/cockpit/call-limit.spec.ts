import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { cleanGitEnv } from "../testing/index.js";
import { limitedRunner } from "./call-limit.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

const ANSWER = { code: 0, stdout: "[]", stderr: "" };

function recorded() {
  const run = vi.fn<Runner["run"]>().mockResolvedValue(ANSWER);
  return { run, limited: limitedRunner({ run }) };
}

describe("a runner that limits the time of each command", () => {
  it("gives a command 60 seconds and hands back its answer", async () => {
    const { run, limited } = recorded();

    expect(await limited.run("hc", ["ls"])).toBe(ANSWER);
    expect(run.mock.calls).toEqual([["hc", ["ls"], { timeoutMs: 60_000 }]]);
  });

  it("keeps the other options of a call, and the limit that a call names", async () => {
    const { run, limited } = recorded();

    const clean = cleanGitEnv();

    await limited.run("git", ["status"], { cwd: "/repo", env: clean });
    await limited.run("gh", ["api"], { timeoutMs: 5 });

    expect(run.mock.calls.map(([, , options]) => options)).toEqual([
      { timeoutMs: 60_000, cwd: "/repo", env: clean },
      { timeoutMs: 5 },
    ]);
  });
});
