import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const DEFAULTS_FILE = "infra/hosts/vps/roles/agent-runner-spike/defaults/main.yaml";
const PLAYBOOK = "infra/hosts/vps/test/render-agent-runner-spike-access.yaml";
const FLAG = "agent_runner_spike_access";
const NODES_ROLE = "agent-runner-spike-nodes";
const RUNTIME_ROLE = "agent-runner-spike-runtimeclasses";

interface Rule {
  readonly apiGroups: string[];
  readonly resources: string[];
  readonly verbs: string[];
}

interface Manifest {
  readonly kind: string;
  readonly metadata: {
    readonly name: string;
    readonly namespace?: string;
    readonly labels?: Record<string, string>;
  };
  readonly roleRef?: { readonly apiGroup: string; readonly kind: string; readonly name: string };
  readonly subjects?: readonly { readonly kind: string; readonly name: string; readonly namespace: string }[];
  readonly rules?: readonly Rule[];
}

async function renderAccess(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "agent-runner-spike-access-"));
  const out = join(dir, "spike-access.yaml");
  try {
    const playbook = join(await findRoot(), PLAYBOOK);
    await run("ansible-playbook", [
      "-i",
      "localhost,",
      "-c",
      "local",
      playbook,
      "-e",
      `out=${out}`,
    ]);
    return await readFile(out, "utf8");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function renderedObjects(): Promise<Manifest[]> {
  return parseAllDocuments(await renderAccess()).map(
    (document) => document.toJS() as Manifest,
  );
}

async function readDefaults(): Promise<Record<string, unknown>> {
  const root = await findRoot();
  return parse(await readFile(join(root, DEFAULTS_FILE), "utf8")) as Record<string, unknown>;
}

function objectNamed(objects: readonly Manifest[], kind: string, name: string): Manifest {
  const found = objects.find(
    (object) => object.kind === kind && object.metadata.name === name,
  );
  assert.ok(found, `the render needs one ${kind} named ${name}`);
  return found;
}

test("the flag agent_runner_spike_access is false by default", async () => {
  assert.equal((await readDefaults())[FLAG], false);
});

test("the render holds exactly one Namespace, one ServiceAccount, one RoleBinding, two ClusterRoles and two ClusterRoleBindings", async () => {
  const kinds = (await renderedObjects()).map((object) => object.kind).sort();
  assert.deepEqual(
    kinds,
    [
      "ClusterRole",
      "ClusterRole",
      "ClusterRoleBinding",
      "ClusterRoleBinding",
      "Namespace",
      "RoleBinding",
      "ServiceAccount",
    ].sort(),
  );
});

test("the Namespace has the label pod-security.kubernetes.io/enforce set to baseline", async () => {
  const namespace = (await renderedObjects()).find((object) => object.kind === "Namespace");
  assert.ok(namespace, "the render needs one Namespace");
  assert.equal(
    namespace.metadata.labels?.["pod-security.kubernetes.io/enforce"],
    "baseline",
  );
});

test("the RoleBinding is in the spike namespace and binds the ClusterRole admin to the ServiceAccount", async () => {
  const objects = await renderedObjects();
  const namespace = objects.find((object) => object.kind === "Namespace");
  const binding = objects.find((object) => object.kind === "RoleBinding");
  assert.ok(binding, "the render needs one RoleBinding");
  assert.equal(binding.metadata.namespace, namespace?.metadata.name);
  assert.equal(binding.metadata.namespace, (await readDefaults())["agent_runner_spike_namespace"]);
  assert.deepEqual(binding.roleRef, {
    apiGroup: "rbac.authorization.k8s.io",
    kind: "ClusterRole",
    name: "admin",
  });
  assert.deepEqual(binding.subjects, [
    {
      kind: "ServiceAccount",
      name: "spike",
      namespace: binding.metadata.namespace,
    },
  ]);
});

test("the node ClusterRole has only get and list on nodes in the core group and in metrics.k8s.io, the other ClusterRole has only create, get, list and delete on runtimeclasses in node.k8s.io, and no rule holds a star", async () => {
  const objects = await renderedObjects();
  const nodes = objectNamed(objects, "ClusterRole", NODES_ROLE);
  const runtime = objectNamed(objects, "ClusterRole", RUNTIME_ROLE);
  const sorted = (rules: readonly Rule[] | undefined) =>
    (rules ?? []).map((rule) => ({
      apiGroups: [...rule.apiGroups],
      resources: [...rule.resources],
      verbs: [...rule.verbs].sort(),
    }));
  assert.deepEqual(sorted(nodes.rules), [
    { apiGroups: [""], resources: ["nodes"], verbs: ["get", "list"] },
    { apiGroups: ["metrics.k8s.io"], resources: ["nodes"], verbs: ["get", "list"] },
  ]);
  assert.deepEqual(sorted(runtime.rules), [
    {
      apiGroups: ["node.k8s.io"],
      resources: ["runtimeclasses"],
      verbs: ["create", "delete", "get", "list"],
    },
  ]);
  const clusterRoles = JSON.stringify(
    objects.filter((object) => object.kind === "ClusterRole"),
  );
  assert.ok(
    !clusterRoles.includes('"*"'),
    "no ClusterRole rule may hold a star; name each verb and resource that the access needs",
  );
});

test("no object binds the ClusterRole cluster-admin", async () => {
  const rendered = await renderAccess();
  assert.ok(
    !rendered.includes("cluster-admin"),
    "the render may not bind the ClusterRole cluster-admin to any subject",
  );
});
