import { beforeEach, expect, test, vi } from "vitest";
import {
  backupEndpoint,
  backupEndpointErrors,
  backupTarget,
} from "./backup-endpoint.js";
import { fakeEnvironment } from "./config-support.js";
import { offHostEndpointErrors } from "./backup-target.js";
import { runTimeNeededBy, runTimeValue, runTimeVariables } from "./run-time.js";

vi.mock("./run-time.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./run-time.js")>()),
  runTimeNeededBy: vi.fn(),
  runTimeValue: vi.fn(),
}));
vi.mock("./backup-target.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./backup-target.js")>()),
  offHostEndpointErrors: vi.fn(),
}));

const placeholder = "https://s3.example.com";
const runTime = "https://account.r2.example.com";
const environment = fakeEnvironment({ name: "vps" });
const offHost = {
  ...environment,
  backup: { target: { kind: "off-host" } },
} as unknown as typeof environment;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(runTimeNeededBy).mockReturnValue([]);
  vi.mocked(runTimeValue).mockReturnValue(undefined);
  vi.mocked(offHostEndpointErrors).mockReturnValue([]);
});

const backupFlagOn = [
  { flag: "database-backups", name: runTimeVariables.backupEndpoint },
];

test("the run-time endpoint replaces the overlay placeholder when KORE_BACKUP_ENDPOINT is set", () => {
  const env = { KORE_BACKUP_ENDPOINT: runTime };
  vi.mocked(runTimeValue).mockReturnValue(runTime);
  expect(backupEndpoint(placeholder, env)).toBe(runTime);
  expect(runTimeValue).toHaveBeenCalledWith(
    runTimeVariables.backupEndpoint,
    env,
    {},
  );
});

test("a declared target carries the run-time endpoint and keeps every other field as declared", () => {
  vi.mocked(runTimeValue).mockReturnValue(runTime);
  const declaredTarget = {
    endpoint: placeholder,
    bucket: "kore-backups",
    region: "auto",
    pathStyle: true,
    credentials: { secret: "backup-write" },
    kind: "off-host" as const,
  };
  expect(backupTarget(declaredTarget, {})).toEqual({
    ...declaredTarget,
    endpoint: runTime,
  });
});

test("with no run-time endpoint the overlay's endpoint is used as declared", () => {
  expect(backupEndpoint(placeholder, {})).toBe(placeholder);
});

test("a backup flag that is on with no run-time endpoint is refused, naming the variable and the flag", () => {
  vi.mocked(runTimeNeededBy).mockReturnValue([
    { flag: "database-backups", name: runTimeVariables.backupEndpoint },
  ]);
  expect(backupEndpointErrors(environment, {})).toEqual([
    "environment vps turns on database-backups, which needs the run-time value KORE_BACKUP_ENDPOINT (the off-host backup endpoint, which the overlay holds only as a placeholder); set KORE_BACKUP_ENDPOINT in the shell that runs kore to the endpoint's origin, or turn database-backups off",
  ]);
});

test("the refusal never echoes the placeholder or any endpoint value", () => {
  vi.mocked(runTimeNeededBy).mockReturnValue([
    { flag: "database-backups", name: runTimeVariables.backupEndpoint },
  ]);
  const [message = ""] = backupEndpointErrors(environment, {});
  expect(message).not.toContain(placeholder);
  expect(message).not.toContain("r2.example.com");
});

test("a set run-time endpoint refuses nothing, even when a backup flag is on", () => {
  vi.mocked(runTimeNeededBy).mockReturnValue([
    { flag: "database-backups", name: runTimeVariables.backupEndpoint },
  ]);
  vi.mocked(runTimeValue).mockReturnValue(runTime);
  expect(
    backupEndpointErrors(environment, { KORE_BACKUP_ENDPOINT: runTime }),
  ).toEqual([]);
});

test("with no backup flag on, no endpoint is needed, so nothing is refused", () => {
  expect(backupEndpointErrors(environment, {})).toEqual([]);
});

test("a run-time endpoint that is not an https origin is refused by its variable name, and its value is never echoed", () => {
  vi.mocked(runTimeNeededBy).mockReturnValue(backupFlagOn);
  vi.mocked(runTimeValue).mockReturnValue("http://Account.R2.example.com/path");
  const [message = ""] = backupEndpointErrors(environment, {});
  expect(message).toBe(
    "KORE_BACKUP_ENDPOINT must be an https origin with a lowercase host and an optional port, for example https://s3.example.com; fix KORE_BACKUP_ENDPOINT in the shell that runs kore",
  );
  expect(message).not.toContain("Account");
});

test("an off-host target's run-time endpoint gets the off-host checks against the platform domain, and each refusal names the variable", () => {
  vi.mocked(runTimeNeededBy).mockReturnValue(backupFlagOn);
  vi.mocked(runTimeValue).mockReturnValue("https://10.0.0.1");
  vi.mocked(offHostEndpointErrors).mockReturnValue([
    "backup.target.endpoint 10.0.0.1 is an IP address",
  ]);
  expect(backupEndpointErrors(offHost, {})).toEqual([
    "KORE_BACKUP_ENDPOINT is refused: backup.target.endpoint 10.0.0.1 is an IP address",
  ]);
  expect(offHostEndpointErrors).toHaveBeenCalledWith(
    "https://10.0.0.1",
    offHost.platform?.domain,
  );
});

test("an interim target's run-time endpoint is not held to the off-host checks, since the interim target sits on the box", () => {
  vi.mocked(runTimeNeededBy).mockReturnValue(backupFlagOn);
  vi.mocked(runTimeValue).mockReturnValue(runTime);
  const interim = {
    ...environment,
    backup: { target: { kind: "interim" } },
  } as unknown as typeof environment;
  expect(backupEndpointErrors(interim, {})).toEqual([]);
  expect(offHostEndpointErrors).not.toHaveBeenCalled();
});
