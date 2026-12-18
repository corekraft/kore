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
const backupCommand = ["kore-backup", "--mode", "backup"];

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
        backup: { command: backupCommand },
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

test("with the migration hook off, a record with databases is rendered with no migration and no backup command, so the flag-off helm call is the one delivery made before", async () => {
  committed({ auth: { databases: [entry] } });
  const { runner, run } = fakeRunner();
  await refuseUnacceptedDatabases(repository, runner, revision, images, false);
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
    ],
    { capture: true },
  );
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
        backup: { command: backupCommand },
      })}`,
    ]),
    { capture: true },
  );
});

test.each([
  ["is null", null],
  ["is a string", "node --experimental-strip-types src/migrate-main.ts"],
  ["is an empty map", {}],
  ["has an empty command", { command: [] }],
])(
  "with the migration hook on, a spec.migration that %s is refused before anything is applied, naming the record and the fix",
  async (_name, migration) => {
    committed({ auth: { migration } });
    const { runner, run } = fakeRunner();
    const outcome = refuseUnacceptedDatabases(
      repository,
      runner,
      revision,
      images,
      true,
    );
    await expect(outcome).rejects.toThrow("infra/services/auth.yaml");
    await expect(outcome).rejects.toThrow(
      "spec.migration must be an object with a non-empty command",
    );
    expect(run).not.toHaveBeenCalled();
  },
);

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

function delivering(values: { signin: boolean; bffSharedSession: boolean }) {
  return {
    ...repository,
    goldenPathDelivery: {
      repoURL: "https://github.com/corekraft/kore.git",
      revision,
      environment: "local",
      templateImages: images,
      ingress: { platformDomain: "kore.internal", gatewayClassName: "istio" },
      ...(values.signin
        ? {
            signin: {
              issuerUri: "https://keycloak.kore.internal/realms/platform",
            },
          }
        : {}),
      ...(values.bffSharedSession ? { bffSharedSession: true } : {}),
    },
  };
}

test("with sign-in and the shared session on, a migrating record with no spec.databases entry is rendered with the values the ApplicationSet passes, so the workload chart claims its primary and nothing is refused", async () => {
  committed({
    auth: {
      organization: "platform",
      migration: { command: migrationCommand },
    },
  });
  const { runner, run } = fakeRunner();
  await refuseUnacceptedDatabases(
    delivering({ signin: true, bffSharedSession: true }),
    runner,
    revision,
    images,
    true,
  );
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
      "--set-string",
      "ingress.host=auth.platform.kore.internal",
      "--set-string",
      "ingress.gatewayClassName=istio",
      "--set",
      "signin.enabled=true",
      "--set-string",
      "signin.issuerUri=https://keycloak.kore.internal/realms/platform",
      "--set",
      "bffSharedSession=true",
      "--set-json",
      `migration=${JSON.stringify({
        enabled: true,
        command: migrationCommand,
        connectionSecret: { name: "auth-db-connection" },
        credentialSecret: { name: "auth-db-app" },
        backup: { command: backupCommand },
      })}`,
      "--set-json",
      `features=${JSON.stringify({ "app-delivery": true, "database-backups": true })}`,
    ],
    { capture: true },
  );
});

test.each([
  ["sign-in", { signin: true, bffSharedSession: false }],
  ["the shared session", { signin: false, bffSharedSession: true }],
])(
  "with only %s on, the render carries no claim values, so the workload chart does not claim the primary for it",
  async (_name, values) => {
    committed({
      auth: {
        organization: "platform",
        migration: { command: migrationCommand },
      },
    });
    const { runner, run } = fakeRunner();
    await refuseUnacceptedDatabases(
      delivering(values),
      runner,
      revision,
      images,
      true,
    );
    const args = run.mock.calls[0]![1] as string[];
    expect(args).not.toContain("signin.enabled=true");
    expect(args).not.toContain("bffSharedSession=true");
  },
);
