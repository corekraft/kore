import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";
import { cleanGitEnv } from "../delivery/app-images-proof-support.js";

const run = promisify(execFile);
const installs = "manifests/ate-install";

const copies: Record<string, string[]> = {
  "platform-substrate": [
    "LICENSE",
    `${installs}/ate-api-server.yaml`,
    `${installs}/ate-controller.yaml`,
    `${installs}/ate-system-networkpolicies.yaml`,
    `${installs}/atelet.yaml`,
    `${installs}/atenet-router.yaml`,
    `${installs}/generated/role.yaml`,
    `${installs}/postgres/postgres.yaml`,
    `${installs}/sandboxconfig-gvisor.yaml`,
    `${installs}/sandboxconfig-validation.yaml`,
    "pkg/postgressetup/setup.sql",
  ],
  "platform-substrate-crds": [
    "LICENSE",
    `${installs}/generated/ate.dev_sandboxconfigs.yaml`,
    `${installs}/generated/ate.dev_workerpools.yaml`,
  ],
};

interface Rule {
  apiGroups?: string[];
  resources?: string[];
  resourceNames?: string[];
  verbs: string[];
}

interface Manifest {
  kind: string;
  metadata: { name: string; namespace?: string; finalizers?: string[] };
  rules?: Rule[];
  roleRef?: { kind: string; name: string };
  subjects?: { kind: string; name: string; namespace?: string }[];
  spec?: Record<string, unknown> & { ingress?: { from?: unknown[] }[] };
}

async function chartPath(chart: string): Promise<string> {
  return join(await findRoot(), "infra/charts", chart);
}

function documents(source: string): Manifest[] {
  return parseAllDocuments(source)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

async function rendered(chart: string): Promise<Manifest[]> {
  const { stdout } = await run("helm", [
    "template",
    chart,
    await chartPath(chart),
    "--namespace",
    "ate-system",
  ]);
  return byName(documents(stdout));
}

async function upstream(chart: string): Promise<Manifest[]> {
  const folder = join(await chartPath(chart), "upstream");
  const manifests = copies[chart]!.filter((path) => path.endsWith(".yaml"));
  const sources = await Promise.all(
    manifests.map((path) => readFile(join(folder, path), "utf8")),
  );
  return byName(sources.flatMap(documents));
}

function byName(manifests: Manifest[]): Manifest[] {
  const key = ({ kind, metadata }: Manifest) =>
    `${kind}/${metadata.namespace}/${metadata.name}`;
  return [...manifests].sort((a, b) => key(a).localeCompare(key(b)));
}

test.each(Object.keys(copies))(
  "%s holds only the upstream files of release v1.1.0 that upstream.json names, each with its checksum",
  async (chart) => {
    const root = await chartPath(chart);
    const record = JSON.parse(
      await readFile(join(root, "upstream.json"), "utf8"),
    ) as { tag: string; commit: string; files: Record<string, string> };
    const folder = join(root, "upstream");
    const present = (
      await readdir(folder, { recursive: true, withFileTypes: true })
    )
      .filter((entry) => entry.isFile())
      .map((entry) => relative(folder, join(entry.parentPath, entry.name)));
    const sums = await Promise.all(
      present.map(async (path) => [
        path,
        createHash("sha256")
          .update(await readFile(join(folder, path)))
          .digest("hex"),
      ]),
    );
    expect([record.tag, record.commit]).toEqual([
      "v1.1.0",
      "16a64bfcacc70d0c151d3a4be810fe87632f34a5",
    ]);
    expect(Object.keys(record.files).sort()).toEqual(
      [...copies[chart]!].sort(),
    );
    expect(Object.fromEntries(sums)).toEqual(record.files);
  },
);

const compare = process.env["KORE_CHECK_SUBSTRATE_UPSTREAM"] === "1";

test.runIf(compare)(
  "holds each copy equal to its file at the pinned upstream commit",
  async () => {
    const clone = await mkdtemp(join(tmpdir(), "substrate-upstream-"));
    const git = async (...args: string[]) =>
      (
        await run("git", ["-C", clone, ...args], {
          env: cleanGitEnv(),
          maxBuffer: 1 << 26,
        })
      ).stdout;
    try {
      await git("init", "--quiet");
      for (const [chart, paths] of Object.entries(copies)) {
        const folder = await chartPath(chart);
        const { repository, tag, commit } = JSON.parse(
          await readFile(join(folder, "upstream.json"), "utf8"),
        ) as Record<string, string>;
        await git(
          "fetch",
          "--quiet",
          "--depth=1",
          repository!,
          `refs/tags/${tag}`,
        );
        expect((await git("rev-parse", "FETCH_HEAD^{commit}")).trim()).toBe(
          commit,
        );
        for (const path of paths) {
          const copy = await readFile(join(folder, "upstream", path), "utf8");
          expect(
            copy,
            `${chart}/upstream/${path} differs from the pinned commit. Restore it with: curl -fsSL ${repository!.replace("github.com", "raw.githubusercontent.com")}/${commit}/${path} -o infra/charts/${chart}/upstream/${path}`,
          ).toBe(await git("show", `${commit}:${path}`));
          console.log(`no difference: ${chart} ${path} at ${commit}`);
        }
      }
    } finally {
      await rm(clone, { recursive: true, force: true });
    }
  },
  300_000,
);

test("renders each custom resource definition as upstream wrote it", async () => {
  const definitions = await rendered("platform-substrate-crds");
  expect(definitions.map(({ metadata }) => metadata.name)).toEqual([
    "sandboxconfigs.ate.dev",
    "workerpools.ate.dev",
  ]);
  expect(definitions).toEqual(await upstream("platform-substrate-crds"));
});

test("renders each role binding, each other role and the admission policy as upstream wrote them", async () => {
  const kept = (manifests: Manifest[]) =>
    manifests.filter(
      (manifest) =>
        ![...narrowed, "SandboxConfig/gvisor-default"].includes(id(manifest)) &&
        manifest.metadata.namespace !== workers &&
        (rbacKinds.includes(manifest.kind) ||
          manifest.kind.startsWith("ValidatingAdmission")) &&
        !["agent-substrate-worker-pod", "agent-substrate-node-state"].includes(
          manifest.metadata.name,
        ),
    );
  expect(kept(await rendered("platform-substrate"))).toEqual(
    kept(await upstream("platform-substrate")),
  );
});

test("renders the admission rule of the worker pod, which refuses in the worker namespace", async () => {
  const [policy, binding, ...more] = (
    await rendered("platform-substrate")
  ).filter(({ metadata }) => metadata.name === "agent-substrate-worker-pod");
  expect(more).toEqual([]);
  expect(policy!.kind).toBe("ValidatingAdmissionPolicy");
  expect(policy!.spec!["failurePolicy"]).toBe("Fail");
  expect(binding!.spec).toEqual({
    policyName: "agent-substrate-worker-pod",
    validationActions: ["Deny"],
    matchResources: {
      namespaceSelector: {
        matchLabels: {
          "kubernetes.io/metadata.name": "agent-sandbox-workers",
        },
      },
    },
  });
});

test("names the procMount rule and each capability when it refuses the security context of a worker", async () => {
  const policy = (await rendered("platform-substrate")).find(
    ({ kind, metadata }) =>
      kind === "ValidatingAdmissionPolicy" &&
      metadata.name === "agent-substrate-worker-pod",
  )!.spec as {
    variables: { name: string; expression: string }[];
    validations: { expression: string; message: string }[];
  };
  const capabilities = policy.variables
    .find(({ name }) => name === "capabilities")!
    .expression.match(/[A-Z_]+/g)!;
  expect(capabilities).toHaveLength(10);
  const { message } = policy.validations.find(({ expression }) =>
    expression.includes("procMount"),
  )!;
  for (const needed of [...capabilities, "procMount Default"]) {
    expect(message).toContain(needed);
  }
});

test("ends each refusal message of the admission rules of Kore with what to do", async () => {
  const messages = (await rendered("platform-substrate"))
    .filter(
      ({ kind, metadata }) =>
        kind === "ValidatingAdmissionPolicy" &&
        metadata.name.startsWith("agent-substrate-"),
    )
    .flatMap(({ spec }) => spec!["validations"] as { message: string }[])
    .map(({ message }) => message);
  expect(messages.length).toBeGreaterThan(0);
  for (const message of messages) {
    expect(message.split(/(?<=\.)\s+/).at(-1)).toMatch(/^(Set|Remove|Mount) /);
  }
});

test("renders the sandbox configuration as upstream wrote it, with the protection finalizer of atecontroller", async () => {
  const find = (manifests: Manifest[]) =>
    manifests.find(({ kind }) => kind === "SandboxConfig")!;
  const original = find(await upstream("platform-substrate"));
  expect(find(await rendered("platform-substrate"))).toEqual({
    ...original,
    metadata: {
      ...original.metadata,
      finalizers: ["sandboxconfig.ate.dev/workerpool-protection"],
    },
  });
});

async function assets(...values: string[]) {
  const { stdout } = await run("helm", [
    "template",
    "platform-substrate",
    await chartPath("platform-substrate"),
    ...values.flatMap((value) => ["--set", value]),
  ]);
  return stdout.match(/(url|sha256): .*/g)!.map((line) => line.trim());
}

test("lets an environment serve the gVisor binaries from its own store, with the same checksums", async () => {
  const upstreamAssets = await assets();
  const own = await assets("assetBase=s3://mirror/gvisor");
  expect(upstreamAssets.join()).toContain("url: gs://gvisor/releases/release/");
  expect(own).toEqual(
    upstreamAssets.map((line) =>
      line.replace("gs://gvisor/releases/", "s3://mirror/gvisor/"),
    ),
  );
});

test("refuses a store of gVisor binaries that atelet cannot read", async () => {
  await expect(assets("assetBase=https://mirror.test/gvisor")).rejects.toThrow(
    "assetBase is https://mirror.test/gvisor, and atelet reads only gs:// and s3://",
  );
});

test("configures only the gVisor class, with no platform or network option", async () => {
  const [configuration, ...more] = (
    await rendered("platform-substrate")
  ).filter(({ kind }) => kind === "SandboxConfig");
  expect(more).toEqual([]);
  expect(Object.keys(configuration!.spec!).sort()).toEqual([
    "defaultVersion",
    "sandboxClass",
    "versions",
  ]);
  expect(configuration!.spec!["sandboxClass"]).toBe("gvisor");
  const versions = configuration!.spec!["versions"] as object[];
  expect(versions.map((version) => Object.keys(version).sort())).toEqual(
    versions.map(() => ["assets", "name", "state"]),
  );
});

const workers = "agent-sandbox-workers";
const roleKinds = ["Role", "ClusterRole"];
const rbacKinds = [...roleKinds, "RoleBinding", "ClusterRoleBinding"];
const narrowed = ["ClusterRole/ate-controller", "ClusterRole/atelet"];

const id = ({ kind, metadata }: Manifest) => `${kind}/${metadata.name}`;

function rights(manifests: Manifest[]): string[] {
  return manifests
    .filter(({ kind }) => roleKinds.includes(kind))
    .flatMap(({ metadata, rules }) =>
      (rules ?? []).flatMap((rule) =>
        rule.apiGroups!.flatMap((group) =>
          rule.resources!.flatMap((resource) =>
            rule.verbs.map((verb) =>
              [
                metadata.name,
                group,
                resource,
                verb,
                (rule.resourceNames ?? []).join(),
              ].join(" "),
            ),
          ),
        ),
      ),
    );
}

async function workerRights(role: string): Promise<string[]> {
  const found = (await rendered("platform-substrate")).filter(
    ({ kind, metadata }) =>
      kind === "Role" &&
      metadata.name === role &&
      metadata.namespace === workers,
  );
  return rights(found).map((right) =>
    right.split(" ").slice(1).join(" ").trim(),
  );
}

const agentRuntime = {
  namespaceSelector: {
    matchLabels: { "kubernetes.io/metadata.name": "agent-runtime" },
  },
  podSelector: {
    matchLabels: { "app.kubernetes.io/name": "agent-runtime" },
  },
};

async function networkPolicies(
  manifests: Promise<Manifest[]>,
  namespace = "ate-system",
): Promise<Record<string, Manifest>> {
  return Object.fromEntries(
    (await manifests)
      .filter(
        ({ kind, metadata }) =>
          kind === "NetworkPolicy" && metadata.namespace === namespace,
      )
      .map((policy) => [policy.metadata.name, policy]),
  );
}

const installedPolicies = (namespace?: string) =>
  networkPolicies(rendered("platform-substrate"), namespace);
const upstreamPolicies = () => networkPolicies(upstream("platform-substrate"));

test("lets a worker pod reach only the egress gateway and the cluster names, and be reached only by the router", async () => {
  const gateway = (app: string) => ({
    namespaceSelector: {
      matchLabels: { "kubernetes.io/metadata.name": "ate-system" },
    },
    podSelector: { matchLabels: { app } },
  });
  const tcp = (port: number) => ({ protocol: "TCP", port });
  const installed = Object.values(await installedPolicies(workers));
  expect(installed.map(({ metadata, spec }) => [metadata.name, spec])).toEqual([
    ["default-deny", { podSelector: {}, policyTypes: ["Ingress", "Egress"] }],
    [
      "worker-pods",
      {
        podSelector: {
          matchExpressions: [
            { key: "ate.dev/worker-pool", operator: "Exists" },
          ],
        },
        policyTypes: ["Ingress", "Egress"],
        ingress: [
          { from: [gateway("atenet-router")], ports: [tcp(443), tcp(8443)] },
        ],
        egress: [
          { to: [gateway("atenet-egress")], ports: [tcp(443), tcp(8443)] },
          {
            to: [
              {
                namespaceSelector: {
                  matchLabels: {
                    "kubernetes.io/metadata.name": "kube-system",
                  },
                },
                podSelector: { matchLabels: { "k8s-app": "kube-dns" } },
              },
            ],
            ports: [{ protocol: "UDP", port: 53 }, tcp(53)],
          },
        ],
      },
    ],
  ]);
});

test("lets only agent-runtime, beside the parts of Substrate, reach the Substrate API", async () => {
  const api = (await installedPolicies())["ate-api-server"]!;
  expect(api.spec!.ingress![0]!.from).toEqual([
    {
      podSelector: {
        matchExpressions: [
          {
            key: "app",
            operator: "In",
            values: [
              "ate-controller",
              "atelet",
              "atenet-egress",
              "atenet-router",
            ],
          },
        ],
      },
    },
    agentRuntime,
  ]);
});

test("lets only agent-runtime reach the router of the agent sandboxes", async () => {
  const router = (await installedPolicies())["atenet-router"]!;
  const original = (await upstreamPolicies())["atenet-router"]!;
  expect(router.spec!.ingress).toEqual([
    { ...original.spec!.ingress![0], from: [agentRuntime] },
  ]);
});

test("changes no other network policy of upstream", async () => {
  const changed = ["ate-api-server", "atenet-router"];
  const others = (all: Record<string, Manifest>) =>
    Object.entries(all).filter(([name]) => !changed.includes(name));
  const installed = await installedPolicies();
  const original = await upstreamPolicies();
  expect(Object.keys(installed).sort()).toEqual(
    [...Object.keys(original), "ate-golden-store"].sort(),
  );
  expect(
    others(installed).filter(([name]) => name !== "ate-golden-store"),
  ).toEqual(others(original));
  expect(installed["ate-api-server"]!.spec!.ingress!.slice(1)).toEqual(
    original["ate-api-server"]!.spec!.ingress!.slice(1),
  );
});

test("gives no ClusterRole a verb that writes", async () => {
  const verbs = (await rendered("platform-substrate"))
    .filter(({ kind }) => kind === "ClusterRole")
    .flatMap(({ rules }) => rules!.flatMap((rule) => rule.verbs));
  expect([...new Set(verbs)].sort()).toEqual(["get", "list", "watch"]);
});

test("grants no right that upstream does not grant to the role of the same name", async () => {
  const granted = rights(await upstream("platform-substrate"));
  const names = (right: string) => right.split(" ").slice(0, 4).join(" ");
  expect(
    rights(await rendered("platform-substrate")).filter(
      (right) => !granted.map(names).includes(names(right)),
    ),
  ).toEqual([]);
});

test("names each resource and verb, and grants no exec, attach or port forward", async () => {
  const words = (await rendered("platform-substrate")).flatMap(({ rules }) =>
    (rules ?? []).flatMap((rule) => [
      ...rule.apiGroups!,
      ...rule.resources!,
      ...(rule.resourceNames ?? []),
      ...rule.verbs,
    ]),
  );
  expect(words.filter((word) => word.includes("*"))).toEqual([]);
  expect(
    words.filter((word) => /^pods\/(exec|attach|portforward)$/.test(word)),
  ).toEqual([]);
});

test("lets atecontroller write only what it writes for a worker pool, in the worker namespace", async () => {
  expect(await workerRights("ate-controller")).toEqual(
    [
      " pods delete",
      " serviceaccounts create",
      " serviceaccounts patch ateworker",
      "apps deployments create",
      "apps deployments patch",
      "ate.dev workerpools/status update",
      "ate.dev workerpools/finalizers update",
      "events.k8s.io events create",
      "events.k8s.io events patch",
    ].map((right) => right.trim()),
  );
});

test("lets atelet write only its events, in the worker namespace", async () => {
  expect(await workerRights("atelet")).toEqual([
    "events.k8s.io events create",
    "events.k8s.io events patch",
  ]);
});

test("binds each role of the worker namespace to the ServiceAccount of its part", async () => {
  const bindings = (await rendered("platform-substrate")).filter(
    ({ kind, metadata }) =>
      kind === "RoleBinding" && metadata.namespace === workers,
  );
  expect(
    bindings.map(({ metadata, roleRef, subjects }) => ({
      name: metadata.name,
      role: `${roleRef!.kind}/${roleRef!.name}`,
      subjects,
    })),
  ).toEqual(
    ["ate-controller", "atelet"].map((name) => ({
      name,
      role: `Role/${name}`,
      subjects: [{ kind: "ServiceAccount", name, namespace: "ate-system" }],
    })),
  );
});

test("grants one sensitive right: the controller reads the one Secret of the interception CA", async () => {
  const sensitive = (rule: Rule) =>
    [
      ...(rule.apiGroups ?? []),
      ...(rule.resources ?? []),
      ...rule.verbs,
    ].includes("*") ||
    (rule.resources ?? []).some((r) => r === "secrets" || r === "pods/exec") ||
    rule.verbs.some((v) => ["escalate", "bind", "impersonate"].includes(v));
  const granted = (await rendered("platform-substrate")).flatMap(
    ({ kind, metadata, rules }) =>
      (rules ?? [])
        .filter(sensitive)
        .map((rule) => ({ role: `${kind}/${metadata.name}`, ...rule })),
  );
  expect(granted).toEqual([
    {
      role: "Role/ate-controller",
      apiGroups: [""],
      resourceNames: ["egress-mitm-ca-pool"],
      resources: ["secrets"],
      verbs: ["get", "list", "watch"],
    },
  ]);
});
