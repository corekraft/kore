import { Script, runInNewContext } from "node:vm";
import { expect, test } from "vitest";
import { proofNames } from "./secrets-api-proof.js";
import {
  proofAuditDevice,
  proofAuditPath,
} from "./secrets-api-proof-made-up.js";
import {
  brokenBodyScript,
  clientScript,
  healthScript,
  namespaceObject,
  openBaoConfigName,
  openBaoConfigPath,
  openBaoSeedRequest,
  openBaoServerConfig,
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
  volumes?: unknown[];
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

test("proofManifests runs OpenBao in dev mode with the audit device in its server configuration, and reads its root token from the Secret", () => {
  const pod = podOf(manifest("Deployment", "openbao"));
  const container = pod.containers[0]!;
  expect(container.args).toContain("-dev-root-token-id=$(PROOF_ROOT_TOKEN)");
  expect(container.args).toContain(`-config=${openBaoConfigPath}`);
  expect(container.env).toEqual([
    {
      name: "PROOF_ROOT_TOKEN",
      valueFrom: { secretKeyRef: { name: "openbao-root", key: "root-token" } },
    },
  ]);
  expect(container.volumeMounts).toEqual([
    { name: openBaoConfigName, mountPath: "/etc/openbao", readOnly: true },
  ]);
  expect(pod.volumes).toEqual([
    { name: openBaoConfigName, configMap: { name: openBaoConfigName } },
  ]);
  const config = manifest("ConfigMap", openBaoConfigName);
  expect(config.data).toEqual({ "openbao.hcl": openBaoServerConfig() });
});

test("the OpenBao server configuration declares the made-up-file audit device at its file path", () => {
  const config = openBaoServerConfig();
  expect(config).toContain(`audit "file" "${proofAuditDevice}" {`);
  expect(config).toContain(`file_path = "${proofAuditPath}"`);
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

test("proofManifests labels every object the proof makes with its namespace, so a stopped run's objects can be found without touching an earlier namespace", () => {
  const label = { "app.kubernetes.io/part-of": names.namespace };
  for (const object of proofManifests(names, input)) {
    expect(object.metadata.labels, object.kind).toMatchObject(label);
  }
});

test("namespaceObject makes the proof namespace with the label of that namespace, so the namespace is never there unlabelled", () => {
  expect(namespaceObject(names)).toEqual({
    apiVersion: "v1",
    kind: "Namespace",
    metadata: {
      name: names.namespace,
      labels: { "app.kubernetes.io/part-of": names.namespace },
    },
  });
});

test("openBaoSetupRequests mounts a KV version 2 store and enables Kubernetes login, in that order, with no audit device call", () => {
  const requests = openBaoSetupRequests(names, { policy: "proof-policy" });
  expect(requests[0]).toEqual({
    method: "POST",
    path: "/v1/sys/mounts/kore-suborgs",
    body: { type: "kv", options: { version: "2" } },
  });
  expect(requests[1]?.path).toBe("/v1/sys/auth/kubernetes");
  expect(requests.map((request) => request.path)).not.toContainEqual(
    expect.stringContaining("/sys/audit/"),
  );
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

interface FetchCall {
  url: string;
  init: { method: string; signal: unknown };
}

interface FakeWrite {
  text: string;
  callback: () => void;
}

interface HealthRun {
  writes: FakeWrite[];
  exits: number[];
  fetchCalls: FetchCall[];
}

async function runHealthScript(
  request: { url: string; timeoutMs: number },
  fetchResponse: () => Promise<{ status: number; text: () => Promise<string> }>,
  code: string = healthScript,
): Promise<HealthRun> {
  const run: HealthRun = { writes: [], exits: [], fetchCalls: [] };
  const listeners = new Map<string, (chunk?: string) => unknown>();
  const emit = (event: string, chunk?: string): unknown => {
    const listener = listeners.get(event);
    if (listener === undefined) {
      throw new Error(`The health script listens to no ${event} event.`);
    }
    return listener(chunk);
  };
  runInNewContext(code, {
    process: {
      stdin: {
        setEncoding: () => undefined,
        on: (event: string, listener: (chunk?: string) => unknown) => {
          listeners.set(event, listener);
        },
      },
      stdout: {
        write: (text: string, callback: () => void) => {
          run.writes.push({ text, callback });
          return true;
        },
      },
      exit: (status: number) => {
        run.exits.push(status);
      },
    },
    fetch: async (url: string, init: FetchCall["init"]) => {
      run.fetchCalls.push({ url, init });
      return fetchResponse();
    },
    AbortSignal,
  });
  emit("data", JSON.stringify(request));
  await emit("end");
  return run;
}

test("the health read writes one JSON answer with the status and the body of the response", async () => {
  const run = await runHealthScript(
    { url: "http://proof.test/v1/sys/health", timeoutMs: 2_000 },
    async () => ({ status: 200, text: async () => '{"initialized":true}' }),
  );
  expect(run.writes).toHaveLength(1);
  expect(JSON.parse(run.writes[0]!.text)).toEqual({
    status: 200,
    body: '{"initialized":true}',
  });
});

test("the health read asks for its URL with GET, under an abort signal", async () => {
  const run = await runHealthScript(
    { url: "http://proof.test/v1/sys/health", timeoutMs: 2_000 },
    async () => ({ status: 200, text: async () => "" }),
  );
  expect(run.fetchCalls).toHaveLength(1);
  expect(run.fetchCalls[0]?.url).toBe("http://proof.test/v1/sys/health");
  expect(run.fetchCalls[0]?.init.method).toBe("GET");
  expect(run.fetchCalls[0]?.init.signal).toBeInstanceOf(AbortSignal);
});

test("the health read answers with status 0 and the text of the error when the fetch fails", async () => {
  const run = await runHealthScript(
    { url: "http://127.0.0.1:1/v1/sys/health", timeoutMs: 2_000 },
    async () => {
      throw new Error("connect refused under test");
    },
  );
  expect(run.writes).toHaveLength(1);
  expect(JSON.parse(run.writes[0]!.text)).toEqual({
    status: 0,
    body: "Error: connect refused under test",
  });
});

test("the health read exits with 0 only after its answer is written, from the write callback", async () => {
  const run = await runHealthScript(
    { url: "http://proof.test/v1/sys/health", timeoutMs: 2_000 },
    async () => ({ status: 200, text: async () => "ok" }),
  );
  expect(run.exits).toEqual([]);
  run.writes[0]?.callback();
  expect(run.exits).toEqual([0]);
});
