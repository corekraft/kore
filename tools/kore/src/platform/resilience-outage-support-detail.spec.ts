import assert from "node:assert/strict";
import { test } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { argocdApplicationsCheck } from "./readiness-argocd.js";
import { applicationNames } from "./resilience-outage-support.js";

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
  const detail = await detailOf(
    applicationsRunner(
      healthyApplication("kore-policy-templates"),
      outagedAuthorizer,
      healthyApplication("argocd-core"),
    ),
  );

  assert.equal(
    detail,
    "Application opa-authorizer is OutOfSync and Degraded: Deployment has no ready replicas; run kubectl --context k3d-kore-local -n argocd describe application opa-authorizer",
  );
});

function realCheck(runner: Runner): Promise<void> {
  const check = argocdApplicationsCheck(
    { repository, runner, base: BASE },
    RESOURCE,
  );
  assert.ok(check);
  return check.run("0s");
}

async function detailOf(runner: Runner): Promise<string> {
  const failure = await realCheck(runner).then(
    () => undefined,
    (error: Error) => error,
  );
  assert.ok(failure, "the check should fail");
  return failure.message;
}

test("names the one Application that a detail built by the real check names", async () => {
  const detail = await detailOf(
    applicationsRunner(outagedAuthorizer, healthyApplication("argocd-core")),
  );

  assert.deepEqual(applicationNames(detail), ["opa-authorizer"]);
});

test("names each Application that a detail built by the real check names, in list order", async () => {
  const detail = await detailOf(
    applicationsRunner(outagedAuthorizer, {
      metadata: { name: "argocd-core" },
      status: { sync: { status: "OutOfSync" }, health: { status: "Degraded" } },
    }),
  );

  assert.deepEqual(applicationNames(detail), ["opa-authorizer", "argocd-core"]);
});

test("names no Application when a detail built by the real check names none", async () => {
  const detail = await detailOf({
    run: async () => ({ stdout: "not json", stderr: "", code: 0 }),
  });

  assert.deepEqual(applicationNames(detail), []);
});

test("the config delivery check passes when every listed Application is healthy and opa-authorizer is not among them", async () => {
  await assert.doesNotReject(
    realCheck(applicationsRunner(healthyApplication("kore-policy-templates"))),
  );
});
