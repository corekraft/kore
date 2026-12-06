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
  "--set-json",
  `migration.command=${JSON.stringify(command)}`,
  "--set",
  `migration.credentialSecret.name=${credential}`,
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

test("with the migration on the Job and its ServiceAccount are PreSync hooks that delete before creation and on success", async () => {
  const docs = await render(undefined, ...both, ...migrationOn);
  const hook = [
    "  annotations:\n",
    "    argocd.argoproj.io/hook: PreSync\n",
    "    argocd.argoproj.io/hook-delete-policy: BeforeHookCreation,HookSucceeded\n",
  ].join("");
  expect(job(docs)).toContain(hook);
  const serviceAccount = docs.find(
    (doc) =>
      doc.includes("\n  name: auth-migrate\n") &&
      /^kind: ServiceAccount$/m.test(doc),
  );
  expect(serviceAccount).toContain(hook);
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

test("the migration Job reads its connection and password from the DDL credential Secret", async () => {
  const docs = await render(undefined, ...both, ...migrationOn);
  const found = job(docs);
  expect(found).toContain(
    `            - {name: PGPASSWORD, valueFrom: {secretKeyRef: {name: ${credential}, key: password}}}\n`,
  );
  expect(found).toContain(
    `            - {name: PGUSER, valueFrom: {secretKeyRef: {name: ${credential}, key: username}}}\n`,
  );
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
const migrateJob = (docs: string[]) =>
  kindDocs(docs, "Job").find((doc) =>
    doc.includes("\n  name: auth-migrate\n"),
  ) ?? "";
const backupJob = (docs: string[]) =>
  kindDocs(docs, "Job").find((doc) =>
    doc.includes("\n  name: auth-backup\n"),
  ) ?? "";
const backupServiceAccount = (docs: string[]) =>
  kindDocs(docs, "ServiceAccount").find((doc) =>
    doc.includes("\n  name: auth-backup\n"),
  ) ?? "";
const syncWave = (doc: string) =>
  Number(/argocd\.argoproj\.io\/sync-wave: "(-?\d+)"/.exec(doc)?.[1] ?? 0);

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

test("the backup hook runs before the migration hook, so a failed backup stops the release before the shadow run and the migration", async () => {
  const docs = await render(undefined, ...both, ...migrationOn, ...backupOn);
  expect(backupJob(docs)).toContain("    argocd.argoproj.io/hook: PreSync\n");
  expect(syncWave(backupJob(docs))).toBeLessThan(syncWave(migrateJob(docs)));
});

test("the backup hook keeps its failure: its Job has a finite backoff limit and no ignore annotation", async () => {
  const docs = await render(undefined, ...both, ...migrationOn, ...backupOn);
  const found = backupJob(docs);
  expect(found).toContain("  backoffLimit: 3\n");
  expect(found).not.toMatch(/ignore/i);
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

test("the backup hook's ServiceAccount is a PreSync hook that mounts no API token and survives the hook's success, so its Job's pod can use it", async () => {
  const docs = await render(undefined, ...both, ...migrationOn, ...backupOn);
  const serviceAccount = backupServiceAccount(docs);
  expect(serviceAccount).toContain("    argocd.argoproj.io/hook: PreSync\n");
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
  expect(await refusal(...both, ...migrationOn, ...backupFlags)).toContain(
    "migration.backup.command",
  );
});

test("the backup Job's ServiceAccount is in a wave no later than the Job's, so the Job's pod can always be created with it", async () => {
  const docs = await render(undefined, ...both, ...migrationOn, ...backupOn);
  expect(syncWave(backupServiceAccount(docs))).toBeLessThanOrEqual(
    syncWave(backupJob(docs)),
  );
});

const shadowCommand = [
  "node",
  "--experimental-strip-types",
  "src/shadow-main.ts",
];
const shadowDatabase = "auth_shadow";
const appDelivery = ["--set", "features.app-delivery=true"];
const shadowOn = [
  "--set",
  "migration.shadow.enabled=true",
  "--set",
  `migration.shadow.database=${shadowDatabase}`,
  "--set-json",
  `migration.shadow.command=${JSON.stringify(shadowCommand)}`,
];
const shadowJob = (docs: string[]) =>
  kindDocs(docs, "Job").find((doc) =>
    doc.includes("\n  name: auth-shadow\n"),
  ) ?? "";
const shadowServiceAccount = (docs: string[]) =>
  kindDocs(docs, "ServiceAccount").find((doc) =>
    doc.includes("\n  name: auth-shadow\n"),
  ) ?? "";

test("the shadow hook with app-delivery and the migration on renders as its golden fixture, so its order, image, credential and database are checked", async () => {
  const root = await findRoot();
  const docs = await render(
    undefined,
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
    undefined,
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

test("the shadow Job reads the DDL credential as the migration hook does, and takes its database from the name the platform hands it", async () => {
  const docs = await render(
    undefined,
    ...both,
    ...migrationOn,
    ...appDelivery,
    ...shadowOn,
  );
  const found = shadowJob(docs);
  expect(found).toContain(
    `            - {name: PGUSER, valueFrom: {secretKeyRef: {name: ${credential}, key: username}}}\n`,
  );
  expect(found).toContain(
    `            - {name: PGPASSWORD, valueFrom: {secretKeyRef: {name: ${credential}, key: password}}}\n`,
  );
  expect(found).toContain(
    `            - {name: PGDATABASE, value: "${shadowDatabase}"}\n`,
  );
  expect(found).not.toContain("PGDATABASE, valueFrom");
});

test("the shadow hook runs before the migration hook, which moves to a later sync wave, so a failed shadow run stops the real migration", async () => {
  const docs = await render(
    undefined,
    ...both,
    ...migrationOn,
    ...appDelivery,
    ...shadowOn,
  );
  expect(shadowJob(docs)).toContain("    argocd.argoproj.io/hook: PreSync\n");
  expect(syncWave(shadowJob(docs))).toBeLessThan(syncWave(migrateJob(docs)));
});

test("with the backup hook on too, the backup hook runs before the shadow hook, so a failed backup stops the release before the shadow run", async () => {
  const docs = await render(
    undefined,
    ...both,
    ...migrationOn,
    ...backupOn,
    ...shadowOn,
  );
  expect(syncWave(backupJob(docs))).toBeLessThan(syncWave(shadowJob(docs)));
  expect(syncWave(shadowJob(docs))).toBeLessThan(syncWave(migrateJob(docs)));
});

test("the shadow Job has a finite backoff, a deadline, its own ServiceAccount and the hardened security context", async () => {
  const docs = await render(
    undefined,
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

test("the shadow hook's ServiceAccount is a PreSync hook that mounts no API token, in a wave no later than its Job's", async () => {
  const docs = await render(
    undefined,
    ...both,
    ...migrationOn,
    ...appDelivery,
    ...shadowOn,
  );
  const serviceAccount = shadowServiceAccount(docs);
  expect(serviceAccount).toContain("    argocd.argoproj.io/hook: PreSync\n");
  expect(serviceAccount).toContain("automountServiceAccountToken: false\n");
  expect(syncWave(serviceAccount)).toBeLessThanOrEqual(
    syncWave(shadowJob(docs)),
  );
});

test("a release with no migration renders no shadow hook, so the shadow is named only beside a migration", async () => {
  const docs = await render(undefined, ...both, ...appDelivery, ...shadowOn);
  expect(shadowJob(docs)).toBe("");
  expect(shadowServiceAccount(docs)).toBe("");
  expect(docs.join("\n")).not.toContain("auth-shadow");
});

test("with app-delivery off the shadow hook renders nothing, and the render is byte-identical to the migration hook alone", async () => {
  const alone = await render(undefined, ...both, ...migrationOn);
  const named = await render(undefined, ...both, ...migrationOn, ...shadowOn);
  expect(named.join("\n---\n")).toBe(alone.join("\n---\n"));
});

test("with the migration off the render is byte-identical to the default workload, even with app-delivery and the shadow named", async () => {
  const alone = await render(undefined, ...both);
  const named = await render(undefined, ...both, ...appDelivery, ...shadowOn);
  expect(named.join("\n---\n")).toBe(alone.join("\n---\n"));
});

test("with app-delivery on and the shadow hook off the render is byte-identical to the migration hook alone, so the flag by itself changes nothing", async () => {
  const alone = await render(undefined, ...both, ...migrationOn);
  const flagged = await render(
    undefined,
    ...both,
    ...migrationOn,
    ...appDelivery,
  );
  expect(flagged.join("\n---\n")).toBe(alone.join("\n---\n"));
});

test("the migration hook keeps its default sync wave while the shadow hook is off, so the hook order is unchanged", async () => {
  const docs = await render(undefined, ...both, ...migrationOn, ...appDelivery);
  expect(migrateJob(docs)).not.toContain("sync-wave");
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
