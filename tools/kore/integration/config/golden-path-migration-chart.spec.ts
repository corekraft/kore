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
const releaseBff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210`;
const frontendAndBffRelease =
  "tools/kore/integration/config/fixtures/service-release-frontend-and-bff.json";
const credential = "auth-db-ddl";
const connection = "auth-db-connection";
const command = ["node", "--experimental-strip-types", "src/migrate-main.ts"];

async function render(
  release: string | undefined,
  ...set: string[]
): Promise<string[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    ...(release === undefined ? [] : ["-f", join(root, release)]),
    ...set,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

const service = ["--set", "service=auth"];
const both = [
  ...service,
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
];
const frontendOnly = [...service, "--set", `frontend.image=${frontend}`];
const migrationOn = [
  "--set",
  "migration.enabled=true",
  "--set",
  "features.app-delivery=true",
  "--set-json",
  `migration.command=${JSON.stringify(command)}`,
  "--set",
  `migration.credentialSecret.name=${credential}`,
  "--set",
  `migration.connectionSecret.name=${connection}`,
  "--set-json",
  'databases=[{"name":"auth-db","version":17,"size":"1Gi","retentionPolicy":"Retain"}]',
];

async function refusal(...set: string[]): Promise<string> {
  try {
    await render(undefined, ...set);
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

const kindDocs = (docs: string[], kind: string) =>
  docs.filter((doc) => new RegExp(`^kind: ${kind}$`, "m").test(doc));

const job = (docs: string[]) => kindDocs(docs, "Job")[0] ?? "";

test("the workload with the migration on renders as its golden fixture, so the hook's annotations, deadline and credential are checked", async () => {
  const root = await findRoot();
  const docs = await render(undefined, ...both, ...migrationOn);
  const golden = withoutSourceHeaders(
    await readFile(
      join(
        root,
        "tools/kore/integration/config/fixtures/golden-path-workload-migration.golden.yaml",
      ),
      "utf8",
    ),
  );
  expect(withoutSourceHeaders(docs.join("\n---\n")).trimEnd()).toBe(
    golden.trimEnd(),
  );
});

test("with the migration off the workload renders no Job and no migration ServiceAccount", async () => {
  const docs = await render(undefined, ...both);
  expect(kindDocs(docs, "Job")).toEqual([]);
  expect(docs.join("\n")).not.toContain("auth-migrate");
});

test("the migration Job runs the migrate command from the BFF image, so a release digest reaches it", async () => {
  const docs = await render(frontendAndBffRelease, ...both, ...migrationOn);
  expect(job(docs)).toContain(`          image: "${releaseBff}"\n`);
  expect(job(docs)).toContain(
    `          command: ["node","--experimental-strip-types","src/migrate-main.ts"]\n`,
  );
});

test("the migration Job has a deadline, its own ServiceAccount and the hardened security context", async () => {
  const docs = await render(undefined, ...both, ...migrationOn);
  const found = job(docs);
  expect(found).toContain("  activeDeadlineSeconds: 600\n");
  expect(found).toContain("      serviceAccountName: auth-migrate\n");
  expect(found).toContain("      automountServiceAccountToken: false\n");
  expect(found).toContain("        runAsNonRoot: true\n");
  expect(found).toContain("          type: RuntimeDefault\n");
  expect(found).toContain("            allowPrivilegeEscalation: false\n");
  expect(found).toContain("            readOnlyRootFilesystem: true\n");
  expect(found).toContain("              drop: [ALL]\n");
  expect(found).toContain("      restartPolicy: Never\n");
});

const from = (name: string, secret: string, key: string) =>
  `{name: ${name}, valueFrom: {secretKeyRef: {name: ${secret}, key: ${key}}}}`;
const environment = (doc: string) =>
  [...doc.matchAll(/^ {12}- (\{name: PG.*\})$/gm)].map((match) => match[1]);

test("the migration Job takes its server and database from the connection Secret, and its user and password from the DDL credential Secret", async () => {
  const docs = await render(undefined, ...both, ...migrationOn);
  expect(environment(job(docs))).toEqual([
    from("PGHOST", connection, "host"),
    from("PGPORT", connection, "port"),
    from("PGDATABASE", connection, "database"),
    from("PGUSER", credential, "username"),
    from("PGSSLMODE", connection, "sslmode"),
    from("PGPASSWORD", credential, "password"),
  ]);
});

test("the migration Job retries six times, because a new database needs time before it accepts connections", async () => {
  const docs = await render(undefined, ...both, ...migrationOn);
  expect(job(docs)).toContain("\n  backoffLimit: 6\n");
});

test("a migration with no connection Secret name is refused, so the Job never reads an unnamed Secret", async () => {
  expect(
    await refusal(
      ...both,
      ...migrationOn,
      "--set",
      "migration.connectionSecret.name=",
    ),
  ).toContain("migration.enabled needs migration.connectionSecret.name");
});

test("no workload container reads the migration credential, so the running app cannot use DDL rights", async () => {
  const docs = await render(undefined, ...both, ...migrationOn);
  for (const deployment of kindDocs(docs, "Deployment")) {
    expect(deployment).not.toContain(credential);
  }
});

test("a migration with no BFF is refused, because the BFF carries the database", async () => {
  expect(await refusal(...frontendOnly, ...migrationOn)).toContain(
    "migration needs a bff",
  );
});

test("a migration with no migrate command is refused, so the Job never runs an empty command", async () => {
  expect(
    await refusal(
      ...both,
      "--set",
      "migration.enabled=true",
      "--set",
      `migration.credentialSecret.name=${credential}`,
    ),
  ).toContain("migration.command");
});

test("a migration with no DDL credential Secret name is refused, so the Job never reads an unnamed Secret", async () => {
  expect(
    await refusal(
      ...both,
      "--set",
      "migration.enabled=true",
      "--set-json",
      `migration.command=${JSON.stringify(command)}`,
    ),
  ).toContain("migration.credentialSecret.name");
});

test("the contract refuses a migration that does not take an advisory lock, so a rerun or a concurrent run cannot race", async () => {
  expect(
    await refusal(
      ...both,
      ...migrationOn,
      "--set",
      "migration.contract.advisoryLock=false",
    ),
  ).toContain("advisoryLock");
});

test("the contract refuses a migrations table other than schema_migrations", async () => {
  expect(
    await refusal(
      ...both,
      ...migrationOn,
      "--set",
      "migration.contract.migrationsTable=other",
    ),
  ).toContain("migrationsTable");
});

const backupFlags = [
  "--set",
  "features.database-backups=true",
  "--set",
  "features.app-delivery=true",
];
const backupCommand = ["kore-backup", "--mode", "backup"];
const backupCommandSet = [
  "--set-json",
  `migration.backup.command=${JSON.stringify(backupCommand)}`,
];
const backupOn = [...backupFlags, ...backupCommandSet];
const backupJob = (docs: string[]) =>
  kindDocs(docs, "Job").find((doc) =>
    doc.includes("\n  name: auth-backup\n"),
  ) ?? "";
const backupServiceAccount = (docs: string[]) =>
  kindDocs(docs, "ServiceAccount").find((doc) =>
    doc.includes("\n  name: auth-backup\n"),
  ) ?? "";

test("the migration with both backup flags on renders the backup hook beside it as its golden fixture", async () => {
  const root = await findRoot();
  const docs = await render(undefined, ...both, ...migrationOn, ...backupOn);
  const golden = withoutSourceHeaders(
    await readFile(
      join(
        root,
        "tools/kore/integration/config/fixtures/golden-path-workload-release-backup-hook.golden.yaml",
      ),
      "utf8",
    ),
  );
  expect(withoutSourceHeaders(docs.join("\n---\n")).trimEnd()).toBe(
    golden.trimEnd(),
  );
});

test("the backup hook keeps its failure: its Job has a finite backoff limit and no ignore annotation", async () => {
  const docs = await render(undefined, ...both, ...migrationOn, ...backupOn);
  const found = backupJob(docs);
  expect(found).toContain("  backoffLimit: 3\n");
  expect(found).not.toMatch(/ignore/i);
});

test("the backup Job gets no database variable, so the move to the connection Secret leaves it as it was", async () => {
  const docs = await render(undefined, ...both, ...migrationOn, ...backupOn);
  expect(backupJob(docs)).toContain("  name: auth-backup\n");
  expect(backupJob(docs)).not.toContain("name: PG");
});

test("the backup hook is idempotent: its Job has one fixed name and deletes its previous Job before a rerun, so a flag-state sync that runs hooks again is safe", async () => {
  const docs = await render(undefined, ...both, ...migrationOn, ...backupOn);
  const found = backupJob(docs);
  expect(found).toContain("  name: auth-backup\n");
  expect(found).toContain(
    "    argocd.argoproj.io/hook-delete-policy: BeforeHookCreation,HookSucceeded\n",
  );
});

test("the backup Job runs the command from its values from the BFF image, with a deadline, its own ServiceAccount and the hardened security context", async () => {
  const docs = await render(undefined, ...both, ...migrationOn, ...backupOn);
  const found = backupJob(docs);
  expect(found).toContain(
    `          command: ${JSON.stringify(backupCommand)}\n`,
  );
  expect(found).toContain(`          image: "${bff}"\n`);
  expect(found).toContain("  activeDeadlineSeconds: 1800\n");
  expect(found).toContain("      serviceAccountName: auth-backup\n");
  expect(found).toContain("      automountServiceAccountToken: false\n");
  expect(found).toContain("        runAsNonRoot: true\n");
  expect(found).toContain("          type: RuntimeDefault\n");
  expect(found).toContain("            allowPrivilegeEscalation: false\n");
  expect(found).toContain("            readOnlyRootFilesystem: true\n");
  expect(found).toContain("              drop: [ALL]\n");
  expect(found).toContain("      restartPolicy: Never\n");
});

test("the backup hook's ServiceAccount is a Sync hook that mounts no API token and survives the hook's success, so its Job's pod can use it", async () => {
  const docs = await render(undefined, ...both, ...migrationOn, ...backupOn);
  const serviceAccount = backupServiceAccount(docs);
  expect(serviceAccount).toContain("    argocd.argoproj.io/hook: Sync\n");
  expect(serviceAccount).toContain("automountServiceAccountToken: false\n");
  expect(serviceAccount).toContain(
    "    argocd.argoproj.io/hook-delete-policy: BeforeHookCreation\n",
  );
});

test("the backup hook renders only while the migration is on and both backup flags are on", async () => {
  const withoutMigration = await render(undefined, ...both, ...backupOn);
  expect(backupJob(withoutMigration)).toBe("");
  const oneFlagOff = await render(
    undefined,
    ...both,
    ...migrationOn,
    "--set",
    "features.database-backups=false",
    "--set",
    "features.app-delivery=true",
    ...backupCommandSet,
  );
  expect(backupJob(oneFlagOff)).toBe("");
  const noFlags = await render(undefined, ...both, ...migrationOn);
  expect(backupJob(noFlags)).toBe("");
  expect(noFlags.join("\n")).not.toContain("auth-backup");
});

test("with the backup flags on and no backup command the render is refused, so the hook never runs an empty command", async () => {
  const refused = await refusal(...both, ...migrationOn, ...backupFlags);
  expect(refused).toContain(
    "migration.backup.command needs the backup command: the on-demand backup the Sync-phase hook runs",
  );
  expect(refused).not.toContain("PreSync");
});
