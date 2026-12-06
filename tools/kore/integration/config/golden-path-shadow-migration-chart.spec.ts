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
const backupJob = (docs: string[]) => jobNamed(docs, "auth-backup");
const shadowJob = (docs: string[]) => jobNamed(docs, "auth-shadow");
const shadowServiceAccount = (docs: string[]) =>
  serviceAccountNamed(docs, "auth-shadow");
const syncWave = (doc: string) =>
  Number(/argocd\.argoproj\.io\/sync-wave: "(-?\d+)"/.exec(doc)?.[1] ?? 0);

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

test("the shadow Job reads the DDL credential as the migration hook does, and takes its database from the name the platform hands it", async () => {
  const docs = await render(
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
    ...both,
    ...migrationOn,
    ...appDelivery,
    ...shadowOn,
  );
  expect(shadowJob(docs)).toContain("    argocd.argoproj.io/hook: PreSync\n");
  expect(syncWave(shadowJob(docs))).toBeLessThan(syncWave(migrateJob(docs)));
});

test("with the backup hook on too, the backup hook runs before the shadow hook, so a failed backup stops the release before the shadow run", async () => {
  const docs = await render(...both, ...migrationOn, ...backupOn, ...shadowOn);
  expect(syncWave(backupJob(docs))).toBeLessThan(syncWave(shadowJob(docs)));
  expect(syncWave(shadowJob(docs))).toBeLessThan(syncWave(migrateJob(docs)));
});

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

test("the shadow hook's ServiceAccount is a PreSync hook that mounts no API token, in a wave no later than its Job's", async () => {
  const docs = await render(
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

test("the migration hook keeps its default sync wave while the shadow hook is off, so the hook order is unchanged", async () => {
  const docs = await render(...both, ...migrationOn, ...appDelivery);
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
