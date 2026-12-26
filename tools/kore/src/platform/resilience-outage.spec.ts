import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import {
  withSelfHealPaused,
  type ApplicationTarget,
} from "./resilience-outage.js";

const savedPolicy = { prune: true, selfHeal: true };
const removal = JSON.stringify({ spec: { syncPolicy: { automated: null } } });
const restoration = JSON.stringify({
  spec: { syncPolicy: { automated: savedPolicy } },
});

class FakeCluster implements Runner {
  readonly patches: string[] = [];

  async run(_command: string, args: readonly string[]): Promise<RunResult> {
    if (args.includes("get")) {
      const stdout = JSON.stringify({
        spec: { syncPolicy: { automated: savedPolicy } },
        status: {},
      });
      return { stdout, stderr: "", code: 0 };
    }
    this.patches.push(args[args.indexOf("--patch") + 1] ?? "");
    return { stdout: "", stderr: "", code: 0 };
  }
}

function targetFor(runner: Runner): ApplicationTarget {
  return {
    context: "kore-nonprod",
    runner,
    application: "opa-authorizer",
    log: () => undefined,
  };
}

describe("withSelfHealPaused", () => {
  test("restores the automated sync policy after the body", async () => {
    const cluster = new FakeCluster();

    await withSelfHealPaused(targetFor(cluster), async () => undefined);

    assert.deepEqual(cluster.patches, [removal, restoration]);
  });

  test("restores the automated sync policy when the body fails", async () => {
    const cluster = new FakeCluster();

    await assert.rejects(
      withSelfHealPaused(targetFor(cluster), async () => {
        throw new Error("timed out waiting for status to report the outage");
      }),
      { message: "timed out waiting for status to report the outage" },
    );

    assert.deepEqual(cluster.patches, [removal, restoration]);
  });
});
