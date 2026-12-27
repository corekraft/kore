import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { argocdApplicationsCheck } from "./readiness-argocd.js";
import {
  applicationExists,
  declaredPolicy,
  expectedOutageRows,
  notReadyLines,
  notReadyNames,
  outageSettled,
  restoreDeclaredPolicy,
  withSelfHealPaused,
  type ApplicationTarget,
  type ReadinessRow,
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

test("reports an Application that exists as present", async () => {
  assert.equal(await applicationExists(targetFor(new FakeCluster())), true);
});

test("reports an Application that does not exist as absent", async () => {
  assert.equal(
    await applicationExists(
      targetFor(new FakeCluster(savedPolicy, undefined, true)),
    ),
    false,
  );
});

test("expects the config delivery row and the authorizer while the Application exists", () => {
  assert.deepEqual(expectedOutageRows(true), [
    "kore-config-delivery",
    "opa-authorizer",
  ]);
});

test("expects only the authorizer while no Application exists", () => {
  assert.deepEqual(expectedOutageRows(false), ["opa-authorizer"]);
});

test("ends the outage wait once each expected row is not ready", () => {
  assert.equal(
    outageSettled(
      ["kore-config-delivery", "opa-authorizer"],
      ["kore-config-delivery", "opa-authorizer"],
    ),
    true,
  );
});

test("keeps waiting while an expected row is still ready", () => {
  assert.equal(
    outageSettled(
      ["opa-authorizer"],
      ["kore-config-delivery", "opa-authorizer"],
    ),
    false,
  );
});

test("ends the outage wait on a row no one expected, so the check fails on that row", () => {
  assert.equal(
    outageSettled(
      ["kore-policy-templates", "opa-authorizer"],
      ["opa-authorizer"],
    ),
    true,
  );
});

test("prints the name, status and detail of each row that is not ready", () => {
  const rows: ReadinessRow[] = [
    { name: "gatekeeper", status: "ready", detail: "installed and ready" },
    {
      name: "kore-config-delivery",
      status: "degraded",
      detail: "applications.argoproj.io not ready",
    },
    {
      name: "opa-authorizer",
      status: "degraded",
      detail: "Deployment has no ready replicas",
    },
  ];

  assert.deepEqual(notReadyLines(rows), [
    "kore-config-delivery degraded: applications.argoproj.io not ready",
    "opa-authorizer degraded: Deployment has no ready replicas",
  ]);
});

test("lists the names of the rows that are not ready, in name order", () => {
  const rows: ReadinessRow[] = [
    { name: "opa-authorizer", status: "degraded", detail: "down" },
    { name: "gatekeeper", status: "ready", detail: "installed and ready" },
    { name: "kore-config-delivery", status: "degraded", detail: "down" },
  ];

  assert.deepEqual(notReadyNames(rows), [
    "kore-config-delivery",
    "opa-authorizer",
  ]);
});

const repository = {
  environment: { kubeContext: "k3d-kore-local" },
} as unknown as Repository;
const BASE = ["--context", "kore-local", "--namespace", "argocd"];
const RESOURCE = "applications.argoproj.io";

function applicationsRunner(...items: unknown[]): Runner {
  return {
    run: async () => ({
      stdout: JSON.stringify({ items }),
      stderr: "",
      code: 0,
    }),
  };
}

const outagedAuthorizer = {
  metadata: { name: "opa-authorizer" },
  status: {
    sync: { status: "OutOfSync" },
    health: {
      status: "Degraded",
      message: "Deployment has no ready replicas",
    },
  },
};

function healthyApplication(name: string) {
  return {
    metadata: { name },
    status: {
      sync: { status: "Synced" },
      health: { status: "Healthy" },
    },
  };
}

test("the config delivery check names the opa-authorizer Application and no other Application", async () => {
  const check = argocdApplicationsCheck(
    {
      repository,
      runner: applicationsRunner(
        healthyApplication("kore-policy-templates"),
        outagedAuthorizer,
        healthyApplication("argocd-core"),
      ),
      base: BASE,
    },
    RESOURCE,
  );
  assert.ok(check);

  await assert.rejects(check.run("0s"), {
    message:
      "Application opa-authorizer is OutOfSync and Degraded: Deployment has no ready replicas; run kubectl --context k3d-kore-local -n argocd describe application opa-authorizer",
  });
});

test("the config delivery check passes when every listed Application is healthy and opa-authorizer is not among them", async () => {
  const check = argocdApplicationsCheck(
    {
      repository,
      runner: applicationsRunner(healthyApplication("kore-policy-templates")),
      base: BASE,
    },
    RESOURCE,
  );
  assert.ok(check);

  await assert.doesNotReject(check.run("0s"));
});
