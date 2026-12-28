import {
  openBaoImage,
  proofPartOfKey,
  proofPartOfValue,
  proofSecretPath,
  proofSuborg,
  type JsonWebKey,
  type ProofNames,
} from "./secrets-api-proof.js";

export interface KubernetesObject {
  apiVersion: string;
  kind: string;
  metadata: {
    name: string;
    namespace?: string;
    labels?: Record<string, string>;
  };
  [key: string]: unknown;
}

export interface ProofObjectsInput {
  rootToken: string;
  jwksDocument: { keys: JsonWebKey[] };
  serveScript: string;
}

export interface OpenBaoRequest {
  method: string;
  path: string;
  body: unknown;
}

export const clientScript =
  'let input = ""; process.stdin.setEncoding("utf8"); process.stdin.on("data", (chunk) => { input += chunk; }); process.stdin.on("end", async () => { const request = JSON.parse(input); const response = await fetch(request.url, { method: request.method, headers: request.headers, body: request.body ?? undefined }); process.stdout.write(JSON.stringify({ status: response.status, body: await response.text() })); });';

export const brokenBodyScript =
  'let input = ""; process.stdin.setEncoding("utf8"); process.stdin.on("data", (chunk) => { input += chunk; }); process.stdin.on("end", () => { const request = JSON.parse(input); const url = new URL(request.url); const sent = require("node:http").request({ hostname: url.hostname, port: url.port, path: url.pathname, method: request.method, headers: { ...request.headers, "Content-Length": String(request.declaredBytes) } }); sent.on("error", () => {}); sent.write(request.partialBody); setTimeout(() => { sent.destroy(); process.stdout.write(JSON.stringify({ status: 0, body: "the body broke off" })); }, 500); });';

export const healthScript =
  'let input = ""; process.stdin.setEncoding("utf8"); process.stdin.on("data", (chunk) => { input += chunk; }); process.stdin.on("end", async () => { const request = JSON.parse(input); let answer; try { const response = await fetch(request.url, { method: "GET", signal: AbortSignal.timeout(request.timeoutMs) }); answer = { status: response.status, body: await response.text().catch(() => "") }; } catch (error) { answer = { status: 0, body: String(error) }; } process.stdout.write(JSON.stringify(answer), () => process.exit(0)); });';

export const serveScript = [
  'const http = require("node:http");',
  'const fs = require("node:fs");',
  "http.createServer((request, response) => {",
  '  if (request.method === "GET" && request.url === "/jwks.json") {',
  '    response.setHeader("Content-Type", "application/json");',
  '    response.end(fs.readFileSync("/proof/jwks.json"));',
  "    return;",
  "  }",
  "  response.statusCode = 404;",
  "  response.end();",
  '}).listen(8080, "0.0.0.0");',
].join("\n");

const rootSecret = "openbao-root";
const keysConfigMap = "proof-keys";

function deployment(
  namespace: string,
  app: string,
  pod: Record<string, unknown>,
): KubernetesObject {
  return {
    apiVersion: "apps/v1",
    kind: "Deployment",
    metadata: { name: app, namespace },
    spec: {
      replicas: 1,
      selector: { matchLabels: { "app.kubernetes.io/name": app } },
      template: {
        metadata: {
          labels: {
            "app.kubernetes.io/name": app,
            "app.kubernetes.io/part-of": "secrets-api-proof",
          },
        },
        spec: { automountServiceAccountToken: false, ...pod },
      },
    },
  };
}

function service(
  namespace: string,
  name: string,
  app: string,
  port: number,
): KubernetesObject {
  return {
    apiVersion: "v1",
    kind: "Service",
    metadata: { name, namespace },
    spec: {
      selector: { "app.kubernetes.io/name": app },
      ports: [{ name: "http", port, targetPort: "http" }],
    },
  };
}

function openBaoObjects(
  names: ProofNames,
  rootToken: string,
): KubernetesObject[] {
  const namespace = names.namespace;
  return [
    {
      apiVersion: "v1",
      kind: "ServiceAccount",
      metadata: { name: "openbao", namespace },
      automountServiceAccountToken: true,
    },
    {
      apiVersion: "v1",
      kind: "Secret",
      metadata: { name: rootSecret, namespace },
      type: "Opaque",
      stringData: { "root-token": rootToken },
    },
    deployment(namespace, "openbao", {
      serviceAccountName: "openbao",
      automountServiceAccountToken: true,
      containers: [
        {
          name: "openbao",
          image: openBaoImage,
          args: [
            "server",
            "-dev",
            "-dev-root-token-id=$(PROOF_ROOT_TOKEN)",
            "-dev-listen-address=0.0.0.0:8200",
          ],
          env: [
            {
              name: "PROOF_ROOT_TOKEN",
              valueFrom: {
                secretKeyRef: { name: rootSecret, key: "root-token" },
              },
            },
          ],
          ports: [{ name: "http", containerPort: 8200 }],
          readinessProbe: { tcpSocket: { port: 8200 }, periodSeconds: 2 },
        },
      ],
    }),
    service(namespace, "openbao", "openbao", 8200),
  ];
}

function keyObjects(
  names: ProofNames,
  input: ProofObjectsInput,
): KubernetesObject[] {
  const namespace = names.namespace;
  return [
    {
      apiVersion: "v1",
      kind: "ConfigMap",
      metadata: { name: keysConfigMap, namespace },
      data: {
        "jwks.json": JSON.stringify(input.jwksDocument),
        "serve.js": input.serveScript,
      },
    },
    deployment(namespace, "proof-client", {
      containers: [
        {
          name: "proof-client",
          image: names.image,
          command: ["/nodejs/bin/node", "/proof/serve.js"],
          ports: [{ name: "http", containerPort: 8080 }],
          readinessProbe: { tcpSocket: { port: 8080 }, periodSeconds: 2 },
          volumeMounts: [
            { name: "proof-keys", mountPath: "/proof", readOnly: true },
          ],
        },
      ],
      volumes: [{ name: "proof-keys", configMap: { name: keysConfigMap } }],
    }),
    service(namespace, "proof-jwks", "proof-client", 8080),
  ];
}

function bindingObject(names: ProofNames): KubernetesObject {
  return {
    apiVersion: "rbac.authorization.k8s.io/v1",
    kind: "ClusterRoleBinding",
    metadata: { name: names.binding },
    roleRef: {
      apiGroup: "rbac.authorization.k8s.io",
      kind: "ClusterRole",
      name: "system:auth-delegator",
    },
    subjects: [
      { kind: "ServiceAccount", name: "openbao", namespace: names.namespace },
    ],
  };
}

export function proofManifests(
  names: ProofNames,
  input: ProofObjectsInput,
): KubernetesObject[] {
  return [
    ...openBaoObjects(names, input.rootToken),
    ...keyObjects(names, input),
    bindingObject(names),
  ].map(labelled);
}

export function namespaceObject(names: ProofNames): KubernetesObject {
  return labelled({
    apiVersion: "v1",
    kind: "Namespace",
    metadata: { name: names.namespace },
  });
}

function labelled(object: KubernetesObject): KubernetesObject {
  return {
    ...object,
    metadata: {
      ...object.metadata,
      labels: { ...object.metadata.labels, [proofPartOfKey]: proofPartOfValue },
    },
  };
}

export function openBaoSetupRequests(
  names: ProofNames,
  input: { policy: string },
): OpenBaoRequest[] {
  const role = `secrets-api-${proofSuborg}`;
  return [
    {
      method: "POST",
      path: "/v1/sys/mounts/kore-suborgs",
      body: { type: "kv", options: { version: "2" } },
    },
    {
      method: "POST",
      path: "/v1/sys/auth/kubernetes",
      body: { type: "kubernetes" },
    },
    {
      method: "POST",
      path: "/v1/auth/kubernetes/config",
      body: { kubernetes_host: "https://kubernetes.default.svc" },
    },
    {
      method: "PUT",
      path: `/v1/sys/policies/acl/${role}`,
      body: { policy: input.policy },
    },
    {
      method: "POST",
      path: `/v1/auth/kubernetes/role/${role}`,
      body: {
        bound_service_account_names: ["secrets-api"],
        bound_service_account_namespaces: [names.namespace],
        audience: "openbao",
        token_policies: [role],
        token_ttl: 60,
        token_max_ttl: 60,
        token_no_default_policy: true,
      },
    },
  ];
}

export function openBaoSeedRequest(
  value: string,
  secretPath: string = proofSecretPath,
): OpenBaoRequest {
  return {
    method: "POST",
    path: `/v1/kore-suborgs/data/${proofSuborg}/${secretPath}`,
    body: { data: { value } },
  };
}
