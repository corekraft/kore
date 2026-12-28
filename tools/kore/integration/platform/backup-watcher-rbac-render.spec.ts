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
  kind: string;
  metadata: { name: string; namespace?: string };
  rules?: Rule[];
  roleRef?: { kind: string; name: string };
  subjects?: Array<{ kind: string; name: string; namespace?: string }>;
  spec?: {
    template?: {
      spec?: { containers?: { env?: { name: string; value?: string }[] }[] };
    };
  };
}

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
  hook: boolean | undefined,
): Promise<Repository> {
  const base = await vpsRepository(database, copyFacts);
  const features: Record<string, boolean> = {
    ...base.environment.features,
  };
  if (hook === undefined) {
    delete features["backup-request-hook"];
  } else {
    features["backup-request-hook"] = hook;
  }
  return { ...base, environment: { ...base.environment, features } };
}

function named(docs: Document[], kind: string, name: string): Document {
  const found = docs.find(
    (doc) => doc.kind === kind && doc.metadata.name === name,
  );
  expect(found, `${kind} ${name} renders`).toBeDefined();
  return found!;
}

const watcher = "kore-backup-watcher";
const backupNamespace = "kore-backup";
const freshnessNamespace = "kore-backup-freshness";
const freshnessConfigMap = "kore-backup-freshness";
const dailyCronJob = "kore-backup-daily";

function grantedToWatcher(docs: Document[]): Document[] {
  const bindings = docs.filter((doc) =>
    doc.subjects?.some(
      (s) => s.kind === "ServiceAccount" && s.name === watcher,
    ),
  );
  const roles = bindings.map(({ metadata, roleRef }) =>
    named(
      docs.filter(
        (doc) =>
          roleRef!.kind === "ClusterRole" ||
          doc.metadata.namespace === metadata.namespace,
      ),
      roleRef!.kind,
      roleRef!.name,
    ),
  );
  return [...bindings, ...roles];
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
  expect(role.rules).toEqual([
    {
      apiGroups: [""],
      resources: ["configmaps"],
      resourceNames: [freshnessConfigMap],
      verbs: ["get"],
    },
  ]);
});

test("with both flags on, no Role or ClusterRole bound to the watcher ServiceAccount grants secrets or a wildcard", async () => {
  const rules = grantedToWatcher(await renderedWatcher()).flatMap(
    (doc) => doc.rules ?? [],
  );
  expect(rules.length).toBeGreaterThan(0);
  expect(JSON.stringify(rules)).not.toContain('"*"');
  expect(rules.flatMap((rule) => rule.resources ?? [])).not.toContain(
    "secrets",
  );
});

test("with both flags on, no Role in the kore-backup namespace grants a right on configmaps", async () => {
  const roles = (await renderedWatcher()).filter(
    (doc) => doc.kind === "Role" && doc.metadata.namespace === backupNamespace,
  );
  expect(roles.length).toBeGreaterThan(0);
  const resources = roles.flatMap((role) =>
    (role.rules ?? []).flatMap((rule) => rule.resources ?? []),
  );
  expect(resources).not.toContain("configmaps");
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
  expect(freshness.roleRef).toEqual({
    apiGroup: "rbac.authorization.k8s.io",
    kind: "Role",
    name: `${watcher}-freshness`,
  });
  expect(freshness.subjects).toEqual(subject);
});

test("with both flags on, the watcher ServiceAccount, its three bindings and the three roles they reference are exactly seven objects", async () => {
  const docs = await renderedWatcher();
  const account = named(docs, "ServiceAccount", watcher);
  const objects = [account, ...grantedToWatcher(docs)].map(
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

test("the ServiceAccount and the ClusterRoleBinding take their name from backupJobs.watcherServiceAccount, and no rights object, roleRef or subject keeps either default name", async () => {
  const renamed = "kore-backup-watcher-test";
  const docs = documentsOf(
    renderChart(await withWatcherFlags(true, true), [
      "--set",
      `backupJobs.watcherServiceAccount=${renamed}`,
    ]),
  );
  named(docs, "ServiceAccount", renamed);
  expect(named(docs, "ClusterRoleBinding", renamed).subjects).toEqual([
    { kind: "ServiceAccount", name: renamed, namespace: backupNamespace },
  ]);
  const names = docs.flatMap((doc) => [
    ...(doc.kind === "Deployment" ? [] : [doc.metadata.name]),
    doc.roleRef?.name,
    ...(doc.subjects ?? []).map((subject) => subject.name),
  ]);
  expect(names).not.toContain(watcher);
  expect(names).not.toContain(`${watcher}-freshness`);
});

test("with both flags on, the cluster-scoped objects named for the watcher are exactly a ClusterRole and a ClusterRoleBinding", async () => {
  const kinds = (await renderedWatcher())
    .filter((doc) => !doc.metadata.namespace && doc.metadata.name === watcher)
    .map((doc) => doc.kind);
  expect(kinds.sort()).toEqual(["ClusterRole", "ClusterRoleBinding"]);
});

type Flags = [database: boolean, hook?: boolean];

async function expectBaseline(flags: Flags, baseline: Flags) {
  const render = async ([database, hook]: Flags) =>
    renderChart(await withWatcherFlags(database, hook));
  const text = await render(flags);
  expect(text).toEqual(await render(baseline));
  const docs = documentsOf(text);
  expect(docs.filter((d) => d.metadata.name.startsWith(watcher))).toEqual([]);
}

test("with both flags off, the render equals the render with backup-request-hook absent and no object is named for the watcher", () =>
  expectBaseline([false, false], [false]));

test("with database-backups on and backup-request-hook off, the watcher pod, its ServiceAccount and its freshness read right render, and no request right does", async () => {
  const objects = documentsOf(renderChart(await withWatcherFlags(true, false)))
    .filter((d) => d.metadata.name.startsWith(watcher))
    .map((d) => `${d.kind}/${d.metadata.namespace ?? ""}`)
    .sort();

  expect(objects).toEqual([
    "Deployment/kore-backup",
    "Role/kore-backup-freshness",
    "RoleBinding/kore-backup-freshness",
    "ServiceAccount/kore-backup",
  ]);
});

test("with database-backups on and backup-request-hook off, no ClusterRole named for the watcher renders, no Role on jobs or cronjobs is granted to it, and the watcher sets KORE_WATCH_REQUESTS and KORE_FLAG_BACKUP_REQUEST_HOOK to off", async () => {
  const docs = documentsOf(renderChart(await withWatcherFlags(true, false)));
  expect(
    docs.filter(
      (doc) => doc.kind === "ClusterRole" && doc.metadata.name === watcher,
    ),
  ).toEqual([]);
  const resources = grantedToWatcher(docs).flatMap((doc) =>
    (doc.rules ?? []).flatMap((rule) => rule.resources ?? []),
  );
  expect(resources).not.toContain("jobs");
  expect(resources).not.toContain("cronjobs");
  const env =
    named(docs, "Deployment", watcher).spec?.template?.spec?.containers?.[0]
      ?.env ?? [];
  expect(env).toContainEqual({ name: "KORE_WATCH_REQUESTS", value: "off" });
  expect(env).toContainEqual({
    name: "KORE_FLAG_BACKUP_REQUEST_HOOK",
    value: "off",
  });
});

test("with backup-request-hook on and database-backups off, the render equals the render with both flags off and no object is named for the watcher", () =>
  expectBaseline([false, true], [false, false]));

test.each([
  ["watcherServiceAccount", "kore-backup-watcher", "database-backups is on"],
  ["freshnessNamespace", "kore-backup-freshness", "database-backups is on"],
  [
    "dailyCronJob",
    "kore-backup-daily",
    "database-backups and backup-request-hook are on",
  ],
  ["freshnessConfigMap", "kore-backup-freshness", "database-backups is on"],
])(
  "with both flags on and a blank backupJobs.%s, the render refuses, naming the value and its example %s",
  async (value, example, condition) => {
    const repository = await withWatcherFlags(true, true);
    expect(() =>
      renderChart(repository, [
        "--show-only",
        "templates/backup-watcher-rbac.yaml",
        "--set-string",
        `backupJobs.${value}=`,
      ]),
    ).toThrow(
      new RegExp(
        `backupJobs\\.${value} must be set in the platform-config values while ${condition}, for example ${example},`,
      ),
    );
  },
);
