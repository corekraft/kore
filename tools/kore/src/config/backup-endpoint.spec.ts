import { beforeEach, expect, test, vi } from "vitest";
import {
  backupEndpoint,
  backupEndpointErrors,
  backupTarget,
} from "./backup-endpoint.js";
import { fakeEnvironment } from "./config-support.js";
import { runTimeNeededBy, runTimeValue, runTimeVariables } from "./run-time.js";

vi.mock("./run-time.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./run-time.js")>()),
  runTimeNeededBy: vi.fn(),
  runTimeValue: vi.fn(),
}));

const placeholder = "https://s3.example.com";
const runTime = "https://account.r2.example.com";
const environment = fakeEnvironment({ name: "vps" });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(runTimeNeededBy).mockReturnValue([]);
  vi.mocked(runTimeValue).mockReturnValue(undefined);
});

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
