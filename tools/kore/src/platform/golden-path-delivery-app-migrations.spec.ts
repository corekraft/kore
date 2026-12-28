import { beforeEach, expect, test, vi } from "vitest";
import * as config from "../config/index.js";
import { appMigrationValues } from "./golden-path-delivery-app-migrations.js";
import { refuseMigrationWithoutRoute } from "./golden-path-delivery-migration-exception.js";
import { git } from "./kore-repository.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("./kore-repository.js");
vi.mock("./golden-path-delivery-migration-exception.js");

const revision = "a".repeat(40);
const environmentDirectory = "infra/environments/nonprod/services";
const command = ["node", "migrate.js"];

function record(spec: Record<string, unknown> = {}) {
  return JSON.stringify({ metadata: { name: "x" }, spec });
}

function tree(files: Record<string, string>, releases: string[] = []) {
  vi.mocked(git).mockImplementation(async (_repository, _runner, args) => {
    if (args[0] === "ls-tree") {
      const directory = args[args.length - 1];
      return [...Object.keys(files), ...releases]
        .filter(
          (file) => `${file.slice(0, file.lastIndexOf("/"))}/` === directory,
        )
        .join("\n");
    }
    return files[(args[1] as string).slice(revision.length + 1)] ?? "";
  });
}

function repositoryWith(features: Record<string, boolean>, name = "nonprod") {
  return fakeRepository({ name, features });
}

const flagsOn = { "golden-path-databases": true, "app-image-ghcr-pull": true };
const { runner } = fakeRunner();

beforeEach(async () => {
  const actual =
    await vi.importActual<typeof import("../config/index.js")>(
      "../config/index.js",
    );
  vi.mocked(config.parseRecord).mockImplementation(actual.parseRecord);
  vi.mocked(config.serviceRecordFiles).mockImplementation(
    actual.serviceRecordFiles,
  );
  vi.mocked(config.isLocalProvider).mockReturnValue(false);
  vi.mocked(config.featureEnabled).mockReturnValue(false);
  vi.mocked(config.committedEnvironment).mockImplementation(({ name }) => name);
  vi.mocked(config.servicesDirectory).mockImplementation(
    (name) => `infra/environments/${name}/services`,
  );
});

test("lists a service with a release file and a command, so the chart can run its migration", async () => {
  tree(
    {
      [`${environmentDirectory}/ledger.json`]: record({
        migration: { command },
      }),
    },
    [`${environmentDirectory}/ledger.release.json`],
  );

  await expect(
    appMigrationValues(repositoryWith(flagsOn), runner, revision),
  ).resolves.toEqual({ appMigrations: ["ledger"] });
  expect(refuseMigrationWithoutRoute).toHaveBeenCalledWith({
    environment: "nonprod",
    service: "ledger",
    databases: true,
    ghcrPull: true,
    releaseFile: true,
    waitsForRelease: false,
  });
});

test("sorts the names", async () => {
  tree(
    {
      [`${environmentDirectory}/zeta.json`]: record({ migration: { command } }),
      "infra/services/alpha.yaml": record({ migration: { command } }),
    },
    [
      `${environmentDirectory}/zeta.release.json`,
      `${environmentDirectory}/alpha.release.json`,
    ],
  );

  await expect(
    appMigrationValues(repositoryWith(flagsOn), runner, revision),
  ).resolves.toEqual({ appMigrations: ["alpha", "zeta"] });
});

test("lists a service once when both of its records carry a command", async () => {
  tree(
    {
      [`${environmentDirectory}/ledger.json`]: record({
        migration: { command },
      }),
      "infra/services/ledger.yaml": record({ migration: { command } }),
    },
    [`${environmentDirectory}/ledger.release.json`],
  );

  await expect(
    appMigrationValues(repositoryWith(flagsOn), runner, revision),
  ).resolves.toEqual({ appMigrations: ["ledger"] });
});

test("reads the records at the revision, not in the work tree", async () => {
  tree({ [`${environmentDirectory}/ledger.json`]: record() });

  await appMigrationValues(repositoryWith(flagsOn), runner, revision);

  expect(git).toHaveBeenCalledWith(expect.anything(), runner, [
    "ls-tree",
    "--name-only",
    revision,
    "--",
    `${environmentDirectory}/`,
  ]);
  expect(git).toHaveBeenCalledWith(expect.anything(), runner, [
    "show",
    `${revision}:${environmentDirectory}/ledger.json`,
  ]);
});

test("gives no name and checks nothing for a service with no command", async () => {
  tree({
    [`${environmentDirectory}/ledger.json`]: record(),
    "infra/services/other.yaml": record({ migration: { command: [] } }),
    "infra/services/third.yaml": record({ migration: {} }),
  });

  await expect(
    appMigrationValues(repositoryWith({}), runner, revision),
  ).resolves.toEqual({});
  expect(refuseMigrationWithoutRoute).not.toHaveBeenCalled();
});

test("passes the false conditions to the refusal, so a service with a command and no release file fails", async () => {
  tree({
    [`${environmentDirectory}/ledger.json`]: record({ migration: { command } }),
  });

  await appMigrationValues(
    repositoryWith({ "golden-path-databases": true }),
    runner,
    revision,
  );

  expect(refuseMigrationWithoutRoute).toHaveBeenCalledWith({
    environment: "nonprod",
    service: "ledger",
    databases: true,
    ghcrPull: false,
    releaseFile: false,
    waitsForRelease: false,
  });
});

test("lets the refusal stop the composition", async () => {
  tree({
    [`${environmentDirectory}/ledger.json`]: record({ migration: { command } }),
  });
  vi.mocked(refuseMigrationWithoutRoute).mockImplementation(() => {
    throw new Error("Service ledger has a command but no release file");
  });

  await expect(
    appMigrationValues(repositoryWith(flagsOn), runner, revision),
  ).rejects.toThrow("no release file");
});

test("skips a record whose environments leave this environment out", async () => {
  tree({
    "infra/services/ledger.yaml": JSON.stringify({
      spec: { environments: ["prod"], migration: { command } },
    }),
  });

  await expect(
    appMigrationValues(repositoryWith(flagsOn), runner, revision),
  ).resolves.toEqual({});
});

test("composes nothing in a local environment, which runs from the app image lock", async () => {
  vi.mocked(config.isLocalProvider).mockReturnValue(true);
  tree({
    [`${environmentDirectory}/ledger.json`]: record({ migration: { command } }),
  });

  await expect(
    appMigrationValues(repositoryWith(flagsOn, "local"), runner, revision),
  ).resolves.toEqual({});
  expect(git).not.toHaveBeenCalled();
});

test("names the record file when it is not valid YAML", async () => {
  tree({ "infra/services/ledger.yaml": "not: [valid" });

  await expect(
    appMigrationValues(repositoryWith(flagsOn), runner, revision),
  ).rejects.toThrow("infra/services/ledger.yaml");
});

test("names the record file when the record is empty, since it has no spec to read", async () => {
  tree({ "infra/services/ledger.yaml": "" });
  await expect(
    appMigrationValues(repositoryWith(flagsOn), runner, revision),
  ).rejects.toThrow("infra/services/ledger.yaml");
});

test("finds the command of a record in block style the same as of the same record in JSON", async () => {
  tree({
    "infra/services/ledger.yaml":
      "metadata:\n  name: ledger\nspec:\n  migration:\n    command:\n      - node\n      - migrate.js\n",
  });
  const fromBlock = await appMigrationValues(
    repositoryWith(flagsOn),
    runner,
    revision,
  );
  tree({
    "infra/services/ledger.yaml": record({ migration: { command } }),
  });
  const fromJson = await appMigrationValues(
    repositoryWith(flagsOn),
    runner,
    revision,
  );
  expect(fromBlock).toEqual(fromJson);
  expect(fromBlock).toEqual({ appMigrations: ["ledger"] });
});

function withReleaseWait(on: boolean) {
  vi.mocked(config.featureEnabled).mockImplementation(
    (_environment, flag) => on && flag === "migration-waits-for-release",
  );
}

function stderrSpy() {
  return vi.spyOn(process.stderr, "write").mockReturnValue(true);
}

test("with migration-waits-for-release on and no release file, leaves the service out and still checks it", async () => {
  withReleaseWait(true);
  const write = stderrSpy();
  tree({
    [`${environmentDirectory}/ledger.json`]: record({ migration: { command } }),
  });

  await expect(
    appMigrationValues(repositoryWith(flagsOn), runner, revision),
  ).resolves.toEqual({});
  expect(refuseMigrationWithoutRoute).toHaveBeenCalledWith({
    environment: "nonprod",
    service: "ledger",
    databases: true,
    ghcrPull: true,
    releaseFile: false,
    waitsForRelease: true,
  });
  write.mockRestore();
});

test("with migration-waits-for-release on and a release file, lists the service as with the flag off", async () => {
  withReleaseWait(true);
  const write = stderrSpy();
  tree(
    {
      [`${environmentDirectory}/ledger.json`]: record({
        migration: { command },
      }),
    },
    [`${environmentDirectory}/ledger.release.json`],
  );

  await expect(
    appMigrationValues(repositoryWith(flagsOn), runner, revision),
  ).resolves.toEqual({ appMigrations: ["ledger"] });
  expect(write).not.toHaveBeenCalled();
  write.mockRestore();
});

test("with migration-waits-for-release on, keeps the services with a release file and names the one it leaves out in one notice", async () => {
  withReleaseWait(true);
  const write = stderrSpy();
  tree(
    {
      [`${environmentDirectory}/ledger.json`]: record({
        migration: { command },
      }),
      [`${environmentDirectory}/alpha.json`]: record({
        migration: { command },
      }),
      "infra/services/zeta.yaml": record({ migration: { command } }),
    },
    [`${environmentDirectory}/ledger.release.json`],
  );

  await expect(
    appMigrationValues(repositoryWith(flagsOn), runner, revision),
  ).resolves.toEqual({ appMigrations: ["ledger"] });
  expect(write).toHaveBeenCalledTimes(1);
  const notice = String(write.mock.calls[0]?.[0]);
  expect(notice).toContain("alpha");
  expect(notice).toContain("zeta");
  expect(notice).not.toContain("ledger");
  expect(notice).toContain("migration-waits-for-release");
  write.mockRestore();
});

test("with migration-waits-for-release off, prints no notice", async () => {
  withReleaseWait(false);
  const write = stderrSpy();
  tree(
    {
      [`${environmentDirectory}/ledger.json`]: record({
        migration: { command },
      }),
    },
    [`${environmentDirectory}/ledger.release.json`],
  );

  await appMigrationValues(repositoryWith(flagsOn), runner, revision);

  expect(write).not.toHaveBeenCalled();
  expect(config.featureEnabled).toHaveBeenCalledWith(
    expect.objectContaining({ name: "nonprod" }),
    "migration-waits-for-release",
  );
  write.mockRestore();
});
