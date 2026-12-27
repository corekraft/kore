import { spawn } from "node:child_process";
import { Script } from "node:vm";
import { expect, test } from "vitest";
import { proofNames } from "./secrets-api-proof.js";
import {
  brokenBodyScript,
  clientScript,
  healthScript,
  openBaoSeedRequest,
  openBaoSetupRequests,
  proofManifests,
  serveScript,
  type KubernetesObject,
} from "./secrets-api-proof-objects.js";

const names = proofNames("0123456789ab");
const rootToken = ["root", "under", "test"].join("-");
const input = { rootToken, jwksDocument: { keys: [] }, serveScript };

interface PodSpec {
  automountServiceAccountToken: boolean;
  containers: {
    name: string;
    args?: string[];
    env?: unknown[];
    volumeMounts?: unknown[];
  }[];
}

function manifest(kind: string, name: string): KubernetesObject {
  const found = proofManifests(names, input).find(
    (object) => object.kind === kind && object.metadata.name === name,
  );
  if (found === undefined) {
    throw new Error(`The proof manifests hold no ${kind} named ${name}.`);
  }
  return found;
}

function podOf(object: KubernetesObject): PodSpec {
  return (object.spec as { template: { spec: PodSpec } }).template.spec;
}

test("proofManifests puts the root token in the OpenBao root Secret, and in no other object", () => {
  const secret = manifest("Secret", "openbao-root");
  expect(secret.stringData).toEqual({ "root-token": rootToken });
  const others = proofManifests(names, input).filter(
    (object) =>
      !(object.kind === "Secret" && object.metadata.name === "openbao-root"),
  );
  expect(JSON.stringify(others)).not.toContain(rootToken);
});

test("proofManifests runs OpenBao in dev mode, and reads its root token from the Secret", () => {
  const container = podOf(manifest("Deployment", "openbao")).containers[0]!;
  expect(container.args).toContain("-dev-root-token-id=$(PROOF_ROOT_TOKEN)");
  expect(container.env).toEqual([
    {
      name: "PROOF_ROOT_TOKEN",
      valueFrom: { secretKeyRef: { name: "openbao-root", key: "root-token" } },
    },
  ]);
});

test("proofManifests keeps the service account token off the proof client, and allows it for OpenBao", () => {
  expect(
    podOf(manifest("Deployment", "proof-client")).automountServiceAccountToken,
  ).toBe(false);
  expect(
    podOf(manifest("Deployment", "openbao")).automountServiceAccountToken,
  ).toBe(true);
});

test("proofManifests holds the JWKS document and the serve script in a ConfigMap, mounted read-only into the proof client", () => {
  const config = manifest("ConfigMap", "proof-keys");
  expect(config.data).toEqual({
    "jwks.json": JSON.stringify(input.jwksDocument),
    "serve.js": serveScript,
  });
  const mounts = podOf(manifest("Deployment", "proof-client")).containers[0]
    ?.volumeMounts;
  expect(mounts).toEqual([
    { name: "proof-keys", mountPath: "/proof", readOnly: true },
  ]);
});

test("proofManifests binds the OpenBao service account to token review in the proof namespace", () => {
  const binding = manifest("ClusterRoleBinding", names.binding);
  expect(binding.roleRef).toMatchObject({
    kind: "ClusterRole",
    name: "system:auth-delegator",
  });
  expect(binding.subjects).toEqual([
    { kind: "ServiceAccount", name: "openbao", namespace: names.namespace },
  ]);
});

test("openBaoSetupRequests mounts a KV version 2 store and enables Kubernetes login, in that order", () => {
  const requests = openBaoSetupRequests(names, { policy: "proof-policy" });
  expect(requests[0]).toEqual({
    method: "POST",
    path: "/v1/sys/mounts/kore-suborgs",
    body: { type: "kv", options: { version: "2" } },
  });
  expect(requests[1]?.path).toBe("/v1/sys/auth/kubernetes");
});

test("openBaoSetupRequests writes the policy, and a role that only the API's service account in the proof namespace can use", () => {
  const requests = openBaoSetupRequests(names, { policy: "proof-policy" });
  expect(requests).toContainEqual({
    method: "PUT",
    path: "/v1/sys/policies/acl/secrets-api-proof",
    body: { policy: "proof-policy" },
  });
  const role = requests.find(
    (request) => request.path === "/v1/auth/kubernetes/role/secrets-api-proof",
  );
  expect(role?.body).toMatchObject({
    bound_service_account_names: ["secrets-api"],
    bound_service_account_namespaces: [names.namespace],
    token_policies: ["secrets-api-proof"],
    token_no_default_policy: true,
  });
});

test("openBaoSeedRequest writes the value under the proof suborg's billing api-key path", () => {
  expect(openBaoSeedRequest("seed-value-under-test")).toEqual({
    method: "POST",
    path: "/v1/kore-suborgs/data/proof/billing/api-key",
    body: { data: { value: "seed-value-under-test" } },
  });
});

test("openBaoSeedRequest writes the value under the path it is given, in the proof suborg", () => {
  expect(
    openBaoSeedRequest("seed-value-under-test", "kore-api-tokens/proof-token"),
  ).toEqual({
    method: "POST",
    path: "/v1/kore-suborgs/data/proof/kore-api-tokens/proof-token",
    body: { data: { value: "seed-value-under-test" } },
  });
});

test.each([
  ["clientScript", clientScript],
  ["brokenBodyScript", brokenBodyScript],
  ["serveScript", serveScript],
])("the %s compiles as JavaScript, without running it", (_name, code) => {
  expect(() => new Script(code)).not.toThrow();
});

test("the serve script answers the JWKS path from the mounted keys", () => {
  expect(serveScript).toContain('request.url === "/jwks.json"');
  expect(serveScript).toContain('fs.readFileSync("/proof/jwks.json")');
});

const failingFetchWithOpenTimer =
  'globalThis.fetch = async () => { throw new Error("connect refused under test"); }; setTimeout(() => {}, 15000);';
const killAfterMs = 20_000;

interface HealthRun {
  stdout: string;
  code: number | null;
  elapsedMs: number;
}

function runHealthScript(request: {
  url: string;
  timeoutMs: number;
}): Promise<HealthRun> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const child = spawn(
      process.execPath,
      ["-e", `${failingFetchWithOpenTimer}\n${healthScript}`],
      { stdio: ["pipe", "pipe", "ignore"] },
    );
    const killer = setTimeout(() => child.kill("SIGKILL"), killAfterMs);
    let stdout = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(killer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(killer);
      resolve({ stdout, code, elapsedMs: Date.now() - started });
    });
    child.stdin.end(JSON.stringify(request));
  });
}

test("the health read exits after it writes its answer, while a timer stays open", async () => {
  const run = await runHealthScript({
    url: "http://127.0.0.1:1/v1/sys/health",
    timeoutMs: 2_000,
  });
  expect(run.elapsedMs).toBeLessThan(5_000);
  expect(run.code).toBe(0);
  expect(JSON.parse(run.stdout)).toEqual({
    status: 0,
    body: expect.stringContaining("connect refused under test"),
  });
}, 30_000);
