import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import {
  declaredPolicy,
  restoreDeclaredPolicy,
  withSelfHealPaused,
  type ApplicationTarget,
} from "./resilience-outage-support.js";

const savedPolicy = { prune: true, selfHeal: true };
const removal = JSON.stringify({ spec: { syncPolicy: { automated: null } } });
const restoration = JSON.stringify({
  spec: { syncPolicy: { automated: declaredPolicy } },
});
const outage = "timed out waiting for status to report the outage";
const notFound =
  'Error from server (NotFound): applications.argoproj.io "opa-authorizer" not found';

class FakeCluster implements Runner {
  readonly patches: string[] = [];

  constructor(
    private readonly automated: unknown = savedPolicy,
    private readonly refuse?: string,
    private readonly missing = false,
  ) {}

  async run(_command: string, args: readonly string[]): Promise<RunResult> {
    if (args.includes("get")) {
      if (this.missing) {
        throw new CommandError("kubectl", args, {
          stdout: "",
          stderr: notFound,
          code: 1,
        });
      }
      const spec = { syncPolicy: { automated: this.automated } };
      return {
        stdout: JSON.stringify({ spec, status: {} }),
        stderr: "",
        code: 0,
      };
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

test("restores the declared policy after the body, also when the body fails", async () => {
  const cluster = new FakeCluster();

  await withSelfHealPaused(targetFor(cluster), async () => undefined);
  await assert.rejects(
    withSelfHealPaused(targetFor(cluster), async () => {
      throw new Error(outage);
    }),
    { message: outage },
  );

  const cycle = [removal, restoration];
  assert.deepEqual(cluster.patches, [...cycle, ...cycle]);
});

test("keeps the body's error when the restore also fails", async () => {
  const cluster = new FakeCluster(savedPolicy, restoration);

  await assert.rejects(
    withSelfHealPaused(targetFor(cluster), async () => {
      throw new Error(outage);
    }),
    (error: AggregateError) =>
      error.errors[0] instanceof Error && error.errors[0].message === outage,
  );
});

test("runs the body with no pause when the Application does not exist", async () => {
  const logged: string[] = [];
  const cluster = new FakeCluster(savedPolicy, undefined, true);
  let bodyRan = false;

  await withSelfHealPaused(
    { ...targetFor(cluster), log: (line) => logged.push(line) },
    async () => {
      bodyRan = true;
    },
  );

  assert.equal(bodyRan, true);
  assert.deepEqual(cluster.patches, []);
  assert.deepEqual(logged, [
    "Application opa-authorizer does not exist in namespace argocd; running with no pause",
  ]);
});

test("puts the declared policy back when a stopped run left no automated policy", async () => {
  const cluster = new FakeCluster(null);

  assert.equal(await restoreDeclaredPolicy(targetFor(cluster)), true);

  assert.deepEqual(cluster.patches, [restoration]);
});

test("leaves a present policy alone and sends no patch", async () => {
  const cluster = new FakeCluster(savedPolicy);

  assert.equal(await restoreDeclaredPolicy(targetFor(cluster)), false);

  assert.deepEqual(cluster.patches, []);
});

test("names the Application and says self-heal is still off when the restore fails", async () => {
  const cluster = new FakeCluster(savedPolicy, restoration);

  await assert.rejects(
    withSelfHealPaused(targetFor(cluster), async () => undefined),
    /Application opa-authorizer; self-heal is still off/,
  );
});

test("the declared policy equals the authorizer's policy in the chart fixture", async () => {
  const text = await readFile(
    new URL("./fixtures/platform-config-delivery.local.yaml", import.meta.url),
    "utf8",
  );
  const documents = parseAllDocuments(text).map((document) =>
    document.toJSON(),
  );
  const authorizer = documents.find(
    (document) => document?.metadata?.name === "opa-authorizer",
  );

  assert.deepEqual(authorizer?.spec?.syncPolicy?.automated, declaredPolicy);
});
