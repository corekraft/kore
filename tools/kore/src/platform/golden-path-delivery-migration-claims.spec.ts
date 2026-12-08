import { beforeEach, expect, test, vi } from "vitest";
import { CommandError } from "../runtime/index.js";
import { refuseUnacceptedDatabases } from "./golden-path-delivery-database-claims.js";
import { git } from "./kore-repository.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../config/index.js", () => ({
  serviceRegistrationsDirectory: "infra/services",
}));
vi.mock("./kore-repository.js");

const revision = "a".repeat(40);
const repository = fakeRepository();
const images = {
  "static-frontend": { image: "ghcr.io/o/fe", digest: "sha256:1" },
  "kotlin-bff": { image: "ghcr.io/o/bff", digest: "sha256:2" },
};
const entry = {
  name: "auth-db",
  version: 17,
  size: "1Gi",
  retentionPolicy: "Retain",
};
const migrationCommand = [
  "node",
  "--experimental-strip-types",
  "src/migrate-main.ts",
];

function committed(records: Record<string, object>) {
  vi.mocked(git).mockImplementation(async (_repository, _runner, args) => {
    if (args[0] === "ls-tree") {
      return Object.keys(records)
        .map((name) => `infra/services/${name}.yaml`)
        .join("\n");
    }
    const name = /infra\/services\/(.*)\.yaml$/.exec(args[1]!)![1]!;
    return JSON.stringify({
      kind: "Service",
      metadata: { name },
      spec: records[name],
    });
  });
}

beforeEach(() => {
  vi.mocked(git).mockReset();
});

test("with the migration hook on, a record with spec.migration is rendered with the migration and features the ApplicationSet passes, before anything is applied", async () => {
  committed({
    auth: { databases: [entry], migration: { command: migrationCommand } },
  });
  const { runner, run } = fakeRunner();
  await refuseUnacceptedDatabases(repository, runner, revision, images, true);
  expect(run).toHaveBeenCalledExactlyOnceWith(
    "helm",
    [
      "template",
      "golden-path-workload",
      "/repo/infra/charts/golden-path-workload",
      "--set-string",
      "service=auth",
      "--set-string",
      "frontend.image=ghcr.io/o/fe@sha256:1",
      "--set-string",
      "bff.image=ghcr.io/o/bff@sha256:2",
      "--set-json",
      `databases=${JSON.stringify([entry])}`,
      "--set-json",
      `migration=${JSON.stringify({
        enabled: true,
        command: migrationCommand,
        connectionSecret: { name: "auth-db-connection" },
        credentialSecret: { name: "auth-db-app" },
      })}`,
      "--set-json",
      `features=${JSON.stringify({ "app-delivery": true, "database-backups": true })}`,
    ],
    { capture: true },
  );
});

test("with the migration hook off, a record with spec.migration is not rendered, so the flag-off check is unchanged", async () => {
  committed({ auth: { migration: { command: migrationCommand } } });
  const { runner, run } = fakeRunner();
  await refuseUnacceptedDatabases(repository, runner, revision, images, false);
  expect(run).not.toHaveBeenCalled();
});

test("with the migration hook on, a migration whose command is a string is rendered as it is, so the chart schema refuses it before apply", async () => {
  committed({
    auth: { databases: [entry], migration: { command: "node migrate.ts" } },
  });
  const { runner, run } = fakeRunner();
  await refuseUnacceptedDatabases(repository, runner, revision, images, true);
  expect(run).toHaveBeenCalledExactlyOnceWith(
    "helm",
    expect.arrayContaining([
      `migration=${JSON.stringify({
        enabled: true,
        command: "node migrate.ts",
        connectionSecret: { name: "auth-db-connection" },
        credentialSecret: { name: "auth-db-app" },
      })}`,
    ]),
    { capture: true },
  );
});

test("with the migration hook on, a migration with an empty command is not rendered, as the ApplicationSet passes it no migration", async () => {
  committed({ auth: { migration: { command: [] } } });
  const { runner, run } = fakeRunner();
  await refuseUnacceptedDatabases(repository, runner, revision, images, true);
  expect(run).not.toHaveBeenCalled();
});

test("a migration the chart refuses for its missing backup command says that delivery does not pass that command yet", async () => {
  committed({
    auth: { databases: [entry], migration: { command: migrationCommand } },
  });
  const { runner, run } = fakeRunner();
  run.mockRejectedValue(
    new CommandError("helm", [], {
      stdout: "",
      stderr: "migration.backup.command needs the backup command\n",
      code: 1,
    }),
  );
  await expect(
    refuseUnacceptedDatabases(repository, runner, revision, images, true),
  ).rejects.toThrow("does not pass migration.backup.command yet");
});

test("a record with spec.migration and no database that the chart refuses stops delivery, naming the record and the chart's reason", async () => {
  committed({ auth: { migration: { command: migrationCommand } } });
  const { runner, run } = fakeRunner();
  run.mockRejectedValue(
    new CommandError("helm", [], {
      stdout: "",
      stderr:
        "migration.enabled needs the database auth-db: add a spec.databases entry named auth-db\n",
      code: 1,
    }),
  );
  const outcome = refuseUnacceptedDatabases(
    repository,
    runner,
    revision,
    images,
    true,
  );
  await expect(outcome).rejects.toThrow("infra/services/auth.yaml");
  await expect(outcome).rejects.toThrow("needs the database auth-db");
});
