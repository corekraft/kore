import { test } from "vitest";
import assert from "node:assert/strict";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { declaredPolicy } from "./resilience-outage-support.js";
import {
  applyConstraintFile,
  assertSelfHealOn,
  withConstraintSelfHealPaused,
} from "./policy-promotion-support.js";

const savedPolicy = { prune: true, selfHeal: true };
const context = "kore-nonprod";
const file =
  "/repo/infra/policies/gatekeeper/constraints/koreworkloadidentity.yaml";
const application = "applications.argoproj.io/kore-policy-constraints";
const notFound =
  'Error from server (NotFound): applications.argoproj.io "kore-policy-constraints" not found';
const ok: RunResult = { stdout: "", stderr: "", code: 0 };

interface FakeOptions {
  automated?: unknown;
  dropsRestore?: boolean;
  missing?: boolean;
  unreadableAfterPatch?: boolean;
}

class FakeCluster implements Runner {
  readonly calls: string[][] = [];
  automated: unknown;
  private patched = false;

  constructor(private readonly options: FakeOptions = {}) {
    this.automated = "automated" in options ? options.automated : savedPolicy;
  }

  async run(_command: string, args: readonly string[]): Promise<RunResult> {
    this.calls.push([...args]);
    if (args.includes("apply")) {
      return ok;
    }
    if (args.includes("get")) {
      if (this.options.missing) {
        throw new CommandError("kubectl", args, {
          stdout: "",
          stderr: notFound,
          code: 1,
        });
      }
      if (this.options.unreadableAfterPatch && this.patched) {
        throw new CommandError("kubectl", args, {
          stdout: "",
          stderr: "Unable to connect to the server: connection refused",
          code: 1,
        });
      }
      const spec = { syncPolicy: { automated: this.automated } };
      return { stdout: JSON.stringify({ spec }), stderr: "", code: 0 };
    }
    const patch = JSON.parse(args[args.indexOf("--patch") + 1] ?? "{}") as {
      spec: { syncPolicy: { automated: unknown } };
    };
    this.patched = true;
    const value = patch.spec.syncPolicy.automated;
    if (!(this.options.dropsRestore && value !== null)) {
      this.automated = value;
    }
    return ok;
  }
}

function verbs(cluster: FakeCluster): string[] {
  return cluster.calls.map(
    (args) => args.find((arg) => ["get", "patch", "apply"].includes(arg)) ?? "",
  );
}

function logger(): { lines: string[]; log: (line: string) => void } {
  const lines: string[] = [];
  return { lines, log: (line: string) => lines.push(line) };
}

test("applies the constraint file with a server-side apply that takes over the fields of Argo CD", async () => {
  const cluster = new FakeCluster();

  await applyConstraintFile({ context, runner: cluster }, file);

  assert.deepEqual(cluster.calls, [
    [
      "--context",
      context,
      "apply",
      "--server-side",
      "--force-conflicts",
      "--filename",
      file,
    ],
  ]);
});

test("pauses self-heal around the body, then puts the declared policy back", async () => {
  const cluster = new FakeCluster();
  const { lines, log } = logger();

  await withConstraintSelfHealPaused(
    { context, runner: cluster, log },
    async () => {
      await applyConstraintFile({ context, runner: cluster }, file);
    },
  );

  assert.deepEqual(verbs(cluster), ["get", "patch", "apply", "patch", "get"]);
  assert.ok(cluster.calls[1]?.includes(application));
  assert.deepEqual(cluster.automated, declaredPolicy);
  assert.equal(lines.length, 1);
});

test("puts the declared policy back when the body fails, and keeps the body's error", async () => {
  const cluster = new FakeCluster();
  const { log } = logger();

  await assert.rejects(
    withConstraintSelfHealPaused(
      { context, runner: cluster, log },
      async () => {
        throw new Error("the constraint did not reach deny");
      },
    ),
    { message: "the constraint did not reach deny" },
  );

  assert.deepEqual(verbs(cluster), ["get", "patch", "patch", "get"]);
  assert.deepEqual(cluster.automated, declaredPolicy);
});

test("fails the read-back when self-heal is still off after the round trip", async () => {
  const cluster = new FakeCluster({ dropsRestore: true });
  const { log } = logger();

  await assert.rejects(
    withConstraintSelfHealPaused(
      { context, runner: cluster, log },
      async () => undefined,
    ),
    (error: Error) =>
      error.message.includes(
        "Self-heal is off on Application kore-policy-constraints",
      ) &&
      error.message.includes(
        `kubectl --context ${context} --namespace argocd patch ${application}`,
      ),
  );
});

test("keeps the body's error and the read-back error when self-heal stays off after a failed body", async () => {
  const cluster = new FakeCluster({ dropsRestore: true });
  const { log } = logger();

  await assert.rejects(
    withConstraintSelfHealPaused(
      { context, runner: cluster, log },
      async () => {
        throw new Error("the constraint did not reach deny");
      },
    ),
    (error: AggregateError) =>
      error.errors.length === 2 &&
      error.errors[0] instanceof Error &&
      error.errors[0].message === "the constraint did not reach deny" &&
      error.errors[1] instanceof Error &&
      error.errors[1].message.includes(
        "Self-heal is off on Application kore-policy-constraints",
      ),
  );
});

test("names the round trip and the read-back as two failures when the Application cannot be read after a failed body, and does not say self-heal is off", async () => {
  const cluster = new FakeCluster({ unreadableAfterPatch: true });
  const { log } = logger();

  await assert.rejects(
    withConstraintSelfHealPaused(
      { context, runner: cluster, log },
      async () => {
        throw new Error("the constraint did not reach deny");
      },
    ),
    (error: AggregateError) =>
      error.errors.length === 2 &&
      error.errors[0] instanceof Error &&
      error.errors[0].message === "the constraint did not reach deny" &&
      error.errors[1] instanceof Error &&
      error.errors[1].message.includes("connection refused") &&
      error.message.includes("the round trip failed") &&
      error.message.includes("read-back of self-heal") &&
      !/self-heal[^.]*\boff\b/i.test(error.message),
  );
});

test("reports self-heal as off when the read-back finds no automated policy", async () => {
  const cluster = new FakeCluster({ automated: null });

  await assert.rejects(
    assertSelfHealOn({ context, runner: cluster }),
    /Self-heal is off on Application kore-policy-constraints/,
  );
});

test("fails the read-back when the automated policy has selfHeal set to false", async () => {
  const cluster = new FakeCluster({
    automated: { prune: false, selfHeal: false },
  });

  await assert.rejects(
    assertSelfHealOn({ context, runner: cluster }),
    /Self-heal is off on Application kore-policy-constraints/,
  );
});

test("runs the round trip with no pause and no read-back when the Application does not exist", async () => {
  const cluster = new FakeCluster({ missing: true });
  const { lines, log } = logger();
  let bodyRan = false;

  await withConstraintSelfHealPaused(
    { context, runner: cluster, log },
    async () => {
      bodyRan = true;
    },
  );

  assert.equal(bodyRan, true);
  assert.deepEqual(verbs(cluster), ["get", "get"]);
  assert.deepEqual(lines, [
    "Application kore-policy-constraints does not exist in namespace argocd; running with no pause",
  ]);
});
