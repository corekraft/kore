import { execFile, execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../../src/config/index.js";

const run = promisify(execFile);
const withoutSourceHeaders = (rendered: string): string =>
  rendered.replace(/^# Source: .*\n/gm, "");
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const backupImage = `registry.example/kore-backup@sha256:${"c".repeat(64)}`;
const migrateCommand = [
  "node",
  "--experimental-strip-types",
  "src/migrate-main.ts",
];
const backupCommand = ["kore-backup", "--mode", "backup"];
const databases =
  '[{"name":"auth-db","version":17,"size":"1Gi","retentionPolicy":"Retain"}]';

const flagsOn = [
  "--set",
  "features.golden-path-databases=true",
  "--set",
  "features.app-delivery=true",
  "--set",
  "features.database-backups=true",
];

const workloadValues = [
  "--set",
  "service=auth",
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
  "--set",
  "migration.enabled=true",
  "--set-json",
  `migration.command=${JSON.stringify(migrateCommand)}`,
  "--set",
  "migration.credentialSecret.name=auth-db-ddl",
  "--set",
  "migration.connectionSecret.name=auth-db-connection",
  "--set-json",
  `databases=${databases}`,
  "--set-json",
  `migration.backup.command=${JSON.stringify(backupCommand)}`,
];

const hookOn = [
  ...workloadValues,
  ...flagsOn,
  "--set",
  "features.backup-request-hook=true",
  "--set",
  `migration.backup.image=${backupImage}`,
];

const hookOff = [
  ...workloadValues,
  ...flagsOn,
  "--set",
  "features.backup-request-hook=false",
];

async function render(...set: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    ...set,
  ]);
  return stdout;
}

const documents = (text: string) =>
  text.split("\n---\n").filter((doc) => /^kind:/m.test(doc));

interface Rule {
  apiGroups?: string[];
  resources?: string[];
  verbs?: string[];
}

interface Container {
  image: string;
  command?: string[];
}

interface Doc {
  kind: string;
  metadata: { name: string };
  rules?: Rule[];
  roleRef?: { kind: string; name: string };
  subjects?: { kind: string; name: string }[];
  spec?: {
    activeDeadlineSeconds?: number;
    template?: {
      spec?: {
        serviceAccountName?: string;
        containers?: Container[];
        initContainers?: Container[];
      };
    };
  };
}

function parseDocuments(text: string): Doc[] {
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  return json
    .split("\n")
    .filter((line) => line.trim() !== "" && line !== "null")
    .map((line): Doc => JSON.parse(line));
}

const podContainers = (doc: Doc): Container[] => [
  ...(doc.spec?.template?.spec?.containers ?? []),
  ...(doc.spec?.template?.spec?.initContainers ?? []),
];

test.skip("Capability request (Platform releases): the backup request hook of the golden-path workload chart, behind backup-request-hook", async () => {
  const docs = parseDocuments(await render(...hookOn));

  const requestRole = docs.filter(
    (doc) =>
      doc.kind === "Role" &&
      (doc.rules ?? []).some(
        (rule) =>
          rule.apiGroups?.includes("backup.kore.dev") &&
          rule.resources?.includes("backuprequests") &&
          rule.verbs?.includes("create") &&
          rule.verbs?.includes("get"),
      ),
  );
  expect(
    requestRole,
    "the render holds one Role that lets the hook create and get a BackupRequest",
  ).toHaveLength(1);
  const bindings = docs.filter(
    (doc) =>
      doc.kind === "RoleBinding" &&
      doc.roleRef?.name === requestRole[0]!.metadata.name,
  );
  expect(
    bindings,
    "the render holds one RoleBinding to that Role",
  ).toHaveLength(1);

  const hookJobs = docs.filter(
    (doc) =>
      doc.kind === "Job" &&
      podContainers(doc).some((container) =>
        /(^|\/)kore-backup@sha256:/.test(container.image),
      ),
  );
  expect(
    hookJobs,
    "the render holds one Job that runs the image kore-backup",
  ).toHaveLength(1);
  expect(hookJobs[0]?.spec?.activeDeadlineSeconds).toBeGreaterThan(5400);
  expect(bindings[0]?.subjects?.map((subject) => subject.name)).toContain(
    hookJobs[0]?.spec?.template?.spec?.serviceAccountName,
  );

  const directBackups = docs.filter(
    (doc) =>
      doc.kind === "Job" &&
      podContainers(doc).some(
        (container) =>
          JSON.stringify(container.command) === JSON.stringify(backupCommand),
      ),
  );
  expect(directBackups, "no Job runs the backup command directly").toEqual([]);
});

test("with backup-request-hook off the workload renders byte-identical to the golden fixture the repository already holds for main", async () => {
  const root = await findRoot();
  const golden = withoutSourceHeaders(
    await readFile(
      join(
        root,
        "tools/kore/integration/config/fixtures/golden-path-workload-release-backup-hook.golden.yaml",
      ),
      "utf8",
    ),
  );
  const docs = documents(await render(...hookOff));
  expect(withoutSourceHeaders(docs.join("\n---\n")).trimEnd()).toBe(
    golden.trimEnd(),
  );
});
