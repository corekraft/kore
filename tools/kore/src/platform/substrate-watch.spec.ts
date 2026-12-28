import { describe, expect, test } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import { watchRuns } from "./substrate-watch.js";

const repository = fakeRepository(
  {
    name: "local",
    provider: "k3d",
    kubeContext: "k3d-kore-local",
    k3d: { clusterName: "kore-local" },
  },
  "/repo",
);
const component = fakeComponent({
  name: "kore-agent-substrate",
  namespace: "ate-system",
});
const ok: RunResult = { stdout: "done", stderr: "", code: 0 };

describe("watchRuns", () => {
  test("gives the run a runner whose every command carries an abort signal", async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const runner: Runner = {
      run: async (_command, _args, options) => {
        signals.push(options?.signal);
        return ok;
      },
    };

    await watchRuns(repository, runner)(component, (guarded) =>
      guarded.run("kubectl", ["get", "pods"], { capture: true }),
    );

    expect(signals).toHaveLength(1);
    expect(signals[0]).toBeInstanceOf(AbortSignal);
  });

  test("returns the result of the run", async () => {
    const runner: Runner = { run: async () => ok };

    const result = await watchRuns(repository, runner)(component, (guarded) =>
      guarded.run("helm", ["upgrade"], { capture: true }),
    );

    expect(result).toEqual(ok);
  });

  test("passes a failure of the run through with its own message", async () => {
    const runner: Runner = { run: async () => ok };

    await expect(
      watchRuns(repository, runner)(component, async () => {
        throw new Error("helm upgrade failed");
      }),
    ).rejects.toThrow(/^helm upgrade failed$/);
  });
});
