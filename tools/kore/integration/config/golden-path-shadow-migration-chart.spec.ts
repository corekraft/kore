import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { withoutSourceHeaders } from "./golden-source-headers-support.js";

const run = promisify(execFile);
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const credential = "auth-db-ddl";
const command = ["node", "--experimental-strip-types", "src/migrate-main.ts"];
const shadowCommand = [
  "node",
  "--experimental-strip-types",
  "src/shadow-main.ts",
];
const shadowDatabase = "auth_shadow";
const backupCommand = ["kore-backup", "--mode", "backup"];

async function render(...set: string[]): Promise<string[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    ...set,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

async function refusal(...set: string[]): Promise<string> {
  try {
    await render(...set);
  } catch (error) {
    if (
      error instanceof Error &&
      "stderr" in error &&
      typeof error.stderr === "string"
    ) {
      return error.stderr;
    }
    throw error;
  }
  throw new Error("the render was accepted, so it did not refuse");
}

const service = ["--set", "service=auth"];
const both = [
  ...service,
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
];
const migrationOn = [
  "--set",
  "migration.enabled=true",
  "--set-json",
  `migration.command=${JSON.stringify(command)}`,
  "--set",
  `migration.credentialSecret.name=${credential}`,
  "--set-json",
  'databases=[{"name":"auth-db","version":17,"size":"1Gi","retentionPolicy":"Retain"}]',
  "--set",
  "migration.connectionSecret.name=auth-db-connection",
];
const appDelivery = ["--set", "features.app-delivery=true"];
const shadowOn = [
  "--set",
  "migration.shadow.enabled=true",
  "--set",
  `migration.shadow.database=${shadowDatabase}`,
  "--set-json",
  `migration.shadow.command=${JSON.stringify(shadowCommand)}`,
];
const backupOn = [
  "--set",
  "features.database-backups=true",
  "--set",
  "features.app-delivery=true",
  "--set-json",
  `migration.backup.command=${JSON.stringify(backupCommand)}`,
];

const kindDocs = (docs: string[], kind: string) =>
  docs.filter((doc) => new RegExp(`^kind: ${kind}$`, "m").test(doc));
const jobNamed = (docs: string[], name: string) =>
  kindDocs(docs, "Job").find((doc) => doc.includes(`\n  name: ${name}\n`)) ??
  "";
const serviceAccountNamed = (docs: string[], name: string) =>
  kindDocs(docs, "ServiceAccount").find((doc) =>
    doc.includes(`\n  name: ${name}\n`),
  ) ?? "";
const migrateJob = (docs: string[]) => jobNamed(docs, "auth-migrate");
const shadowJob = (docs: string[]) => jobNamed(docs, "auth-shadow");
const shadowServiceAccount = (docs: string[]) =>
  serviceAccountNamed(docs, "auth-shadow");

test("the shadow hook with app-delivery and the migration on renders as its golden fixture, so its order, image, credential and database are checked", async () => {
  const root = await findRoot();
  const docs = await render(
    ...both,
    ...migrationOn,
    ...appDelivery,
    ...shadowOn,
  );
  const golden = withoutSourceHeaders(
    await readFile(
      join(
        root,
        "tools/kore/integration/config/fixtures/golden-path-workload-release-shadow-hook.golden.yaml",
      ),
      "utf8",
    ),
  );
  expect(withoutSourceHeaders(docs.join("\n---\n")).trimEnd()).toBe(
    golden.trimEnd(),
  );
});

test("the shadow Job runs the shadow command from the migration hook's image digest, so the shadow run tests the image the migration runs", async () => {
  const docs = await render(
    ...both,
    ...migrationOn,
    ...appDelivery,
    ...shadowOn,
  );
  expect(shadowJob(docs)).toContain(
    `          command: ${JSON.stringify(shadowCommand)}\n`,
  );
  expect(shadowJob(docs)).toContain(`          image: "${bff}"\n`);
  expect(migrateJob(docs)).toContain(`          image: "${bff}"\n`);
});

const from = (name: string, secret: string, key: string) =>
  `{name: ${name}, valueFrom: {secretKeyRef: {name: ${secret}, key: ${key}}}}`;
const environment = (doc: string) =>
  [...doc.matchAll(/^ {12}- (\{name: PG.*\})$/gm)].map((match) => match[1]);

test("the shadow Job reads the connection and DDL credential Secrets as the migration hook does, and takes its database from the name the platform hands it", async () => {
  const docs = await render(
    ...both,
    ...migrationOn,
    ...appDelivery,
    ...shadowOn,
  );
  expect(environment(shadowJob(docs))).toEqual([
    from("PGHOST", "auth-db-connection", "host"),
    from("PGPORT", "auth-db-connection", "port"),
    `{name: PGDATABASE, value: "${shadowDatabase}"}`,
    from("PGUSER", credential, "username"),
    from("PGSSLMODE", "auth-db-connection", "sslmode"),
    from("PGPASSWORD", credential, "password"),
  ]);
});

const annotation = (doc: string, key: string) =>
  new RegExp(`^ {4}argocd\\.argoproj\\.io/${key}: "?([^"\\n]+)"?$`, "m").exec(
    doc,
  )?.[1];
const hooks = (docs: string[]) =>
  docs
    .filter((doc) => annotation(doc, "hook") !== undefined)
    .map((doc) =>
      [
        /^kind: (.+)$/m.exec(doc)?.[1],
        /^ {2}name: (.+)$/m.exec(doc)?.[1],
        annotation(doc, "hook"),
        annotation(doc, "sync-wave"),
        annotation(doc, "hook-delete-policy"),
      ].join(" "),
    )
    .sort();
const onSuccess = "BeforeHookCreation,HookSucceeded";
const migrateHooks = [
  `Job auth-migrate Sync -1 ${onSuccess}`,
  `ServiceAccount auth-migrate Sync -1 ${onSuccess}`,
];
const shadowHooks = [
  `Job auth-shadow Sync -3 ${onSuccess}`,
  `ServiceAccount auth-shadow Sync -3 ${onSuccess}`,
];
const backupHooks = [
  `Job auth-backup Sync -4 ${onSuccess}`,
  "ServiceAccount auth-backup Sync -5 BeforeHookCreation",
];

test.each([
  { name: "alone", set: [], expected: migrateHooks },
  {
    name: "with the shadow hook",
    set: [...appDelivery, ...shadowOn],
    expected: [...migrateHooks, ...shadowHooks],
  },
  {
    name: "with the backup hook",
    set: backupOn,
    expected: [...migrateHooks, ...backupHooks],
  },
  {
    name: "with the backup and shadow hooks",
    set: [...backupOn, ...shadowOn],
    expected: [...migrateHooks, ...shadowHooks, ...backupHooks],
  },
])(
  "the migration $name renders each hook in the Sync phase in its wave, so backup, shadow and migration run in that order, and none as PreSync",
  async ({ set, expected }) => {
    const docs = await render(...both, ...migrationOn, ...set);
    expect(hooks(docs)).toEqual([...expected].sort());
    expect(docs.join("\n")).not.toContain("PreSync");
  },
);

test("the backup, shadow and migration hooks together render as their golden fixture, so the backup hook is ordered before both the shadow and the migration hooks", async () => {
  const root = await findRoot();
  const docs = await render(...both, ...migrationOn, ...backupOn, ...shadowOn);
  const golden = withoutSourceHeaders(
    await readFile(
      join(
        root,
        "tools/kore/integration/config/fixtures/golden-path-workload-release-backup-and-shadow-hook.golden.yaml",
      ),
      "utf8",
    ),
  );
  expect(withoutSourceHeaders(docs.join("\n---\n")).trimEnd()).toBe(
    golden.trimEnd(),
  );
});

test("the shadow Job has a finite backoff, a deadline, its own ServiceAccount and the hardened security context", async () => {
  const docs = await render(
    ...both,
    ...migrationOn,
    ...appDelivery,
    ...shadowOn,
  );
  const found = shadowJob(docs);
  expect(found).toContain("  backoffLimit: 3\n");
  expect(found).toContain("  activeDeadlineSeconds: 1800\n");
  expect(found).toContain("      serviceAccountName: auth-shadow\n");
  expect(found).toContain("      automountServiceAccountToken: false\n");
  expect(found).toContain("      restartPolicy: Never\n");
  expect(found).toContain("        runAsNonRoot: true\n");
  expect(found).toContain("          type: RuntimeDefault\n");
  expect(found).toContain("            allowPrivilegeEscalation: false\n");
  expect(found).toContain("            readOnlyRootFilesystem: true\n");
  expect(found).toContain("              drop: [ALL]\n");
  expect(found).toContain(
    "    argocd.argoproj.io/hook-delete-policy: BeforeHookCreation,HookSucceeded\n",
  );
});

test("the shadow hook's ServiceAccount mounts no API token", async () => {
  const docs = await render(
    ...both,
    ...migrationOn,
    ...appDelivery,
    ...shadowOn,
  );
  expect(shadowServiceAccount(docs)).toContain(
    "automountServiceAccountToken: false\n",
  );
});

test("a release with no migration renders no shadow hook, so the shadow is named only beside a migration", async () => {
  const docs = await render(...both, ...appDelivery, ...shadowOn);
  expect(shadowJob(docs)).toBe("");
  expect(shadowServiceAccount(docs)).toBe("");
  expect(docs.join("\n")).not.toContain("auth-shadow");
});

test("with app-delivery off the shadow hook renders nothing, and the render is byte-identical to the migration hook alone", async () => {
  const alone = await render(...both, ...migrationOn);
  const named = await render(...both, ...migrationOn, ...shadowOn);
  expect(named.join("\n---\n")).toBe(alone.join("\n---\n"));
});

test("with the migration off the render is byte-identical to the default workload, even with app-delivery and the shadow named", async () => {
  const alone = await render(...both);
  const named = await render(...both, ...appDelivery, ...shadowOn);
  expect(named.join("\n---\n")).toBe(alone.join("\n---\n"));
});

test("with app-delivery on and the shadow hook off the render is byte-identical to the migration hook alone, so the flag by itself changes nothing", async () => {
  const alone = await render(...both, ...migrationOn);
  const flagged = await render(...both, ...migrationOn, ...appDelivery);
  expect(flagged.join("\n---\n")).toBe(alone.join("\n---\n"));
});

test("a shadow hook with no shadow database is refused, so the shadow run never reaches an unnamed database", async () => {
  expect(
    await refusal(
      ...both,
      ...migrationOn,
      ...appDelivery,
      "--set",
      "migration.shadow.enabled=true",
      "--set-json",
      `migration.shadow.command=${JSON.stringify(shadowCommand)}`,
    ),
  ).toContain("migration.shadow.database");
});

test("a shadow hook with no shadow command is refused, so the shadow Job never runs an empty command", async () => {
  expect(
    await refusal(
      ...both,
      ...migrationOn,
      ...appDelivery,
      "--set",
      "migration.shadow.enabled=true",
      "--set",
      `migration.shadow.database=${shadowDatabase}`,
    ),
  ).toContain("migration.shadow.command");
});
