import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import { type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  copyFacts,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

interface Rule {
  apiGroups?: string[];
  resources?: string[];
  resourceNames?: string[];
  verbs?: string[];
}

interface Document {
  apiVersion: string;
  kind: string;
  metadata: { name: string; namespace?: string };
  rules?: Rule[];
  roleRef?: { kind: string; name: string };
  subjects?: Array<{ kind: string; name: string; namespace?: string }>;
}

const watcher = "kore-backup-watcher";
const backupNamespace = "kore-backup";
const freshnessNamespace = "kore-backup-freshness";
const freshnessConfigMap = "kore-backup-freshness";
const dailyCronJob = "kore-backup-daily";

function renderChart(repository: Repository, extra: string[] = []): string {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-platform-config",
  )!;
  return execFileSync(
    "helm",
    withAbsoluteChart(repository, component, [
      ...helmTemplateArgs(repository, component),
      ...extra,
    ]),
    { cwd: repository.root, encoding: "utf8" },
  );
}

function documentsOf(text: string): Document[] {
  if (text.trim() === "") {
    return [];
  }
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  return json
    .split("\n")
    .filter((line) => line.trim() !== "" && line !== "null")
    .map((line): Document => JSON.parse(line));
}

async function withWatcherFlags(
  database: boolean,
  hook: boolean,
): Promise<Repository> {
  const base = await vpsRepository(database, copyFacts);
  return {
    ...base,
    environment: {
      ...base.environment,
      features: {
        ...base.environment.features,
        "backup-request-hook": hook,
      },
    },
  };
}

function named(docs: Document[], kind: string, name: string): Document {
  const found = docs.find(
    (doc) => doc.kind === kind && doc.metadata.name === name,
  );
  expect(found, `${kind} ${name} renders`).toBeDefined();
  return found!;
}

function watcherObjects(docs: Document[]): Document[] {
  return docs.filter((doc) => doc.metadata.name.startsWith(watcher));
}

async function renderedWatcher(): Promise<Document[]> {
  return documentsOf(renderChart(await withWatcherFlags(true, true)));
}

test("with both flags on, the watcher ClusterRole grants exactly get, list and watch on backuprequests and update and patch on backuprequests/status", async () => {
  const docs = await renderedWatcher();
  expect(named(docs, "ClusterRole", watcher).rules).toEqual([
    {
      apiGroups: ["backup.kore.dev"],
      resources: ["backuprequests"],
      verbs: ["get", "list", "watch"],
    },
    {
      apiGroups: ["backup.kore.dev"],
      resources: ["backuprequests/status"],
      verbs: ["update", "patch"],
    },
  ]);
});

test("with both flags on, the watcher Role in kore-backup grants create, get, list and delete on jobs and get on the daily CronJob by its name", async () => {
  const docs = await renderedWatcher();
  const role = named(docs, "Role", watcher);
  expect(role.metadata.namespace).toBe(backupNamespace);
  expect(role.rules).toEqual([
    {
      apiGroups: ["batch"],
      resources: ["jobs"],
      verbs: ["create", "get", "list", "delete"],
    },
    {
      apiGroups: ["batch"],
      resources: ["cronjobs"],
      resourceNames: [dailyCronJob],
      verbs: ["get"],
    },
  ]);
});

test("with both flags on, the watcher Role in kore-backup-freshness grants get on the one freshness ConfigMap by its name and no other rule", async () => {
  const docs = await renderedWatcher();
  const role = named(docs, "Role", `${watcher}-freshness`);
  expect(role.metadata.namespace).toBe(freshnessNamespace);
  expect(role.rules).toEqual([
    {
      apiGroups: [""],
      resources: ["configmaps"],
      resourceNames: [freshnessConfigMap],
      verbs: ["get"],
    },
  ]);
});

test("with both flags on, no rule of a watcher object uses a wildcard", async () => {
  const rules = watcherObjects(await renderedWatcher()).flatMap(
    (doc) => doc.rules ?? [],
  );
  expect(rules.length).toBeGreaterThan(0);
  for (const rule of rules) {
    for (const field of [
      rule.apiGroups,
      rule.resources,
      rule.resourceNames,
      rule.verbs,
    ]) {
      expect(field ?? []).not.toContain("*");
    }
  }
});

test("with both flags on, no rule of a watcher object names secrets", async () => {
  const resources = watcherObjects(await renderedWatcher())
    .flatMap((doc) => doc.rules ?? [])
    .flatMap((rule) => rule.resources ?? []);
  expect(resources.length).toBeGreaterThan(0);
  expect(resources).not.toContain("secrets");
});

test("with both flags on, no Role in the kore-backup namespace grants a right on configmaps", async () => {
  const roles = (await renderedWatcher()).filter(
    (doc) => doc.kind === "Role" && doc.metadata.namespace === backupNamespace,
  );
  expect(roles.length).toBeGreaterThan(0);
  for (const role of roles) {
    for (const rule of role.rules ?? []) {
      expect(rule.resources ?? []).not.toContain("configmaps");
    }
  }
});

test("with both flags on, the watcher ServiceAccount renders in the kore-backup namespace", async () => {
  const docs = await renderedWatcher();
  const account = named(docs, "ServiceAccount", watcher);
  expect(account.metadata.namespace).toBe(backupNamespace);
});

test("with both flags on, the ClusterRoleBinding binds the watcher ClusterRole to the watcher ServiceAccount in kore-backup", async () => {
  const docs = await renderedWatcher();
  const binding = named(docs, "ClusterRoleBinding", watcher);
  expect(binding.roleRef).toEqual({
    apiGroup: "rbac.authorization.k8s.io",
    kind: "ClusterRole",
    name: watcher,
  });
  expect(binding.subjects).toEqual([
    { kind: "ServiceAccount", name: watcher, namespace: backupNamespace },
  ]);
});

test("with both flags on, the two RoleBindings bind their Roles to the watcher ServiceAccount in kore-backup", async () => {
  const docs = await renderedWatcher();
  const subject = [
    { kind: "ServiceAccount", name: watcher, namespace: backupNamespace },
  ];
  const home = named(docs, "RoleBinding", watcher);
  expect(home.roleRef).toEqual({
    apiGroup: "rbac.authorization.k8s.io",
    kind: "Role",
    name: watcher,
  });
  expect(home.subjects).toEqual(subject);
  const freshness = named(docs, "RoleBinding", `${watcher}-freshness`);
  expect(freshness.metadata.namespace).toBe(freshnessNamespace);
  expect(freshness.roleRef).toEqual({
    apiGroup: "rbac.authorization.k8s.io",
    kind: "Role",
    name: `${watcher}-freshness`,
  });
  expect(freshness.subjects).toEqual(subject);
});

test("with both flags on, the chart renders exactly seven objects named for the watcher", async () => {
  const objects = watcherObjects(await renderedWatcher()).map(
    (doc) =>
      `${doc.kind} ${doc.metadata.namespace ?? "-"}/${doc.metadata.name}`,
  );
  expect(objects.sort()).toEqual(
    [
      `ServiceAccount ${backupNamespace}/${watcher}`,
      `ClusterRole -/${watcher}`,
      `ClusterRoleBinding -/${watcher}`,
      `Role ${backupNamespace}/${watcher}`,
      `RoleBinding ${backupNamespace}/${watcher}`,
      `Role ${freshnessNamespace}/${watcher}-freshness`,
      `RoleBinding ${freshnessNamespace}/${watcher}-freshness`,
    ].sort(),
  );
});

test("the ServiceAccount and the ClusterRoleBinding take their name from backupJobs.watcherServiceAccount", async () => {
  const renamed = "kore-backup-watcher-test";
  const docs = documentsOf(
    renderChart(await withWatcherFlags(true, true), [
      "--set",
      `backupJobs.watcherServiceAccount=${renamed}`,
    ]),
  );
  expect(named(docs, "ServiceAccount", renamed).metadata.namespace).toBe(
    backupNamespace,
  );
  expect(named(docs, "ClusterRoleBinding", renamed).subjects).toEqual([
    { kind: "ServiceAccount", name: renamed, namespace: backupNamespace },
  ]);
  expect(docs.filter((doc) => doc.metadata.name === watcher)).toEqual([]);
});

test("with backup-request-hook off and database-backups on, the chart renders no watcher object", async () => {
  const docs = documentsOf(renderChart(await withWatcherFlags(true, false)));
  expect(watcherObjects(docs)).toEqual([]);
});

test("with database-backups off and backup-request-hook on, the chart renders no watcher object", async () => {
  const docs = documentsOf(renderChart(await withWatcherFlags(false, true)));
  expect(watcherObjects(docs)).toEqual([]);
});
