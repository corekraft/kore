import { beforeEach, expect, test, vi } from "vitest";
import { databaseBackupsArgs } from "./database-backups-args.js";
import { databaseRoleSplitArgs } from "./database-role-split-args.js";
import { dynamicDdlCredentialArgs } from "./dynamic-ddl-credential-args.js";
import { platformMirrorArgs } from "./platform-mirror-args.js";
import { postgresqlFlagArgs } from "./postgresql-flag-args.js";
import { serviceClassArgs } from "./service-class-args.js";
import type { Environment } from "./types.js";

vi.mock("./service-class-args.js", () => ({ serviceClassArgs: vi.fn() }));
vi.mock("./platform-mirror-args.js", () => ({
  platformMirrorArgs: vi.fn(),
}));
vi.mock("./database-role-split-args.js", () => ({
  databaseRoleSplitArgs: vi.fn(),
}));
vi.mock("./database-backups-args.js", () => ({
  databaseBackupsArgs: vi.fn(),
}));
vi.mock("./dynamic-ddl-credential-args.js", () => ({
  dynamicDdlCredentialArgs: vi.fn(),
}));

const environment = {} as unknown as Environment;

beforeEach(() => {
  vi.mocked(serviceClassArgs).mockReset();
  vi.mocked(databaseRoleSplitArgs).mockReset();
  vi.mocked(databaseBackupsArgs).mockReset().mockReturnValue([]);
  vi.mocked(dynamicDdlCredentialArgs).mockReset();
  vi.mocked(platformMirrorArgs).mockReset().mockReturnValue([]);
});

test("the platform mirror arguments come last, after the dynamic DDL arguments, for the same environment and component", () => {
  vi.mocked(serviceClassArgs).mockReturnValue([]);
  vi.mocked(databaseRoleSplitArgs).mockReturnValue([]);
  vi.mocked(dynamicDdlCredentialArgs).mockReturnValue(["--set", "d=4"]);
  vi.mocked(platformMirrorArgs).mockReturnValue([
    "--set-string",
    "platform.mirror.repository=m",
  ]);

  expect(postgresqlFlagArgs(environment, "kore-postgresql-api")).toEqual([
    "--set",
    "d=4",
    "--set-string",
    "platform.mirror.repository=m",
  ]);
  expect(platformMirrorArgs).toHaveBeenCalledWith(
    environment,
    "kore-postgresql-api",
  );
});

test("the service-class arguments come first, then the role-split arguments, for the same environment and component", () => {
  vi.mocked(serviceClassArgs).mockReturnValue(["--set", "a=1"]);
  vi.mocked(databaseRoleSplitArgs).mockReturnValue(["--set", "b=2"]);
  vi.mocked(dynamicDdlCredentialArgs).mockReturnValue([]);

  expect(postgresqlFlagArgs(environment, "kore-postgresql-api")).toEqual([
    "--set",
    "a=1",
    "--set",
    "b=2",
  ]);
  expect(serviceClassArgs).toHaveBeenCalledWith(
    environment,
    "kore-postgresql-api",
  );
  expect(databaseRoleSplitArgs).toHaveBeenCalledWith(
    environment,
    "kore-postgresql-api",
  );
});

test("the backups arguments come after the role-split arguments and before the dynamic DDL arguments, for the same environment and component", () => {
  vi.mocked(serviceClassArgs).mockReturnValue([]);
  vi.mocked(databaseRoleSplitArgs).mockReturnValue(["--set", "b=2"]);
  vi.mocked(databaseBackupsArgs).mockReturnValue(["--set", "c=3"]);
  vi.mocked(dynamicDdlCredentialArgs).mockReturnValue(["--set", "d=4"]);

  expect(postgresqlFlagArgs(environment, "kore-postgresql-api")).toEqual([
    "--set",
    "b=2",
    "--set",
    "c=3",
    "--set",
    "d=4",
  ]);
  expect(databaseBackupsArgs).toHaveBeenCalledWith(
    environment,
    "kore-postgresql-api",
  );
});

test("the dynamic DDL credential arguments come last, beside the role-split arguments, for the same environment and component", () => {
  vi.mocked(serviceClassArgs).mockReturnValue([]);
  vi.mocked(databaseRoleSplitArgs).mockReturnValue(["--set", "b=2"]);
  vi.mocked(dynamicDdlCredentialArgs).mockReturnValue([
    "--set",
    "dynamicDdlCredential=true",
  ]);

  expect(postgresqlFlagArgs(environment, "kore-postgresql-api")).toEqual([
    "--set",
    "b=2",
    "--set",
    "dynamicDdlCredential=true",
  ]);
  expect(dynamicDdlCredentialArgs).toHaveBeenCalledWith(
    environment,
    "kore-postgresql-api",
  );
});

test("no argument is added when no underlying function passes one", () => {
  vi.mocked(serviceClassArgs).mockReturnValue([]);
  vi.mocked(databaseRoleSplitArgs).mockReturnValue([]);
  vi.mocked(dynamicDdlCredentialArgs).mockReturnValue([]);

  expect(postgresqlFlagArgs(environment, "kore-postgresql-rbac")).toEqual([]);
});
