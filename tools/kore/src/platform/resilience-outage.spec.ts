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

  constructor(
    private readonly automated: unknown = savedPolicy,
    private readonly refuse?: string,
  ) {}

  async run(_command: string, args: readonly string[]): Promise<RunResult> {
    if (args.includes("get")) {
      const stdout = JSON.stringify({
        spec: { syncPolicy: { automated: this.automated } },
        status: {},
      });
      return { stdout, stderr: "", code: 0 };
    }
    const patch = args[args.indexOf("--patch") + 1] ?? "";
    this.patches.push(patch);
    if (patch === this.refuse) {
      throw new Error("the API server refused the patch");
    }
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

  test("keeps the body's error when the restore also fails", async () => {
    const cluster = new FakeCluster(savedPolicy, restoration);

    await assert.rejects(
      withSelfHealPaused(targetFor(cluster), async () => {
        throw new Error("timed out waiting for status to report the outage");
      }),
      (error: AggregateError) =>
        error.errors[0] instanceof Error &&
        error.errors[0].message ===
          "timed out waiting for status to report the outage",
    );
  });

  test("refuses to pause when no automated sync policy is saved, and sends no patch", async () => {
    const cluster = new FakeCluster(null);
    let bodyRan = false;

    await assert.rejects(
      withSelfHealPaused(targetFor(cluster), async () => {
        bodyRan = true;
      }),
      (error: Error) =>
        error.message.includes(
          "Application opa-authorizer has no automated sync policy",
        ) &&
        error.message.includes(
          `'${JSON.stringify({ spec: { syncPolicy: { automated: { prune: false, selfHeal: true } } } })}'`,
        ),
    );

    assert.equal(bodyRan, false);
    assert.deepEqual(cluster.patches, []);
  });
});
