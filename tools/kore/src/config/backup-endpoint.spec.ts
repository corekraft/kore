import { beforeEach, expect, test, vi } from "vitest";
import { backupEndpointErrors } from "./backup-endpoint.js";
import { offHostErrors } from "./backup-target.js";
import { fakeEnvironment } from "./config-support.js";
import { runTimeNeeds, runTimeValue } from "./run-time.js";
import type { BackupDeclaration, Environment } from "./types.js";

vi.mock("./backup-target.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./backup-target.js")>()),
  offHostErrors: vi.fn(),
}));
vi.mock("./run-time.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./run-time.js")>()),
  runTimeValue: vi.fn(),
}));

const placeholder = "https://s3.example.com";
const runTimeEndpoint = "https://account.example.net";
const env = { KORE_BACKUP_ENDPOINT: runTimeEndpoint };
const values = { KORE_BACKUP_ENDPOINT: runTimeEndpoint };

function vps(
  features: Record<string, boolean>,
  kind: "interim" | "off-host" = "off-host",
): Environment {
  const backup: BackupDeclaration = {
    target: {
      endpoint: placeholder,
      bucket: "kore-backups",
      region: "auto",
      pathStyle: true,
      credentials: { secret: "backup-write" },
      kind,
    },
    retention: { daily: 14 },
    schedule: "09:00",
  };
  return fakeEnvironment({
    name: "vps",
    provider: "managed",
    platform: { domain: "corekraft.ca", organizationId: "platform" },
    features,
    backup,
  });
}

const loadValues = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(offHostErrors).mockReturnValue([]);
  vi.mocked(runTimeValue).mockReturnValue(undefined);
  loadValues.mockResolvedValue(values);
});

test("an off-host target is checked at its run-time endpoint, in place of the overlay placeholder, against the platform domain", async () => {
  vi.mocked(runTimeValue).mockReturnValue(runTimeEndpoint);
  expect(
    await backupEndpointErrors(
      vps({ "database-backups": true }),
      env,
      loadValues,
    ),
  ).toEqual([]);
  expect(runTimeValue).toHaveBeenCalledWith(
    "KORE_BACKUP_ENDPOINT",
    env,
    values,
  );
  expect(offHostErrors).toHaveBeenCalledWith(
    expect.objectContaining({
      target: expect.objectContaining({ endpoint: runTimeEndpoint }),
    }),
    "corekraft.ca",
  );
});

test("a run-time endpoint that the off-host rules refuse is reported with the rules' message", async () => {
  vi.mocked(runTimeValue).mockReturnValue("https://10.77.0.10");
  vi.mocked(offHostErrors).mockReturnValue([
    "backup.target.endpoint 10.77.0.10 is an IP address",
  ]);
  expect(
    await backupEndpointErrors(
      vps({ "database-backups": true }),
      env,
      loadValues,
    ),
  ).toEqual(["backup.target.endpoint 10.77.0.10 is an IP address"]);
});

test("each backup flag that is on, with no run-time endpoint, is refused by name and names the variable to set", async () => {
  expect(
    await backupEndpointErrors(
      vps({ "database-backups": true, "openbao-snapshots": true }),
      {},
      loadValues,
    ),
  ).toEqual([
    "flag database-backups is on in the vps overlay, which needs the run-time value KORE_BACKUP_ENDPOINT, the endpoint of the off-host bucket; set it in the shell that runs kore or in ~/.kore/runtime.env, or turn database-backups off",
    "flag openbao-snapshots is on in the vps overlay, which needs the run-time value KORE_BACKUP_ENDPOINT, the endpoint of the off-host bucket; set it in the shell that runs kore or in ~/.kore/runtime.env, or turn openbao-snapshots off",
  ]);
  expect(offHostErrors).not.toHaveBeenCalled();
});

test("with both backup flags off, validate reads no run-time file and refuses nothing", async () => {
  expect(
    await backupEndpointErrors(
      vps({ "database-backups": false, "openbao-snapshots": false }),
      {},
      loadValues,
    ),
  ).toEqual([]);
  expect(loadValues).not.toHaveBeenCalled();
});

test("an interim target needs no run-time endpoint, so a backup flag on with it refuses nothing and reads no run-time file", async () => {
  expect(
    await backupEndpointErrors(
      vps({ "database-backups": true }, "interim"),
      {},
      loadValues,
    ),
  ).toEqual([]);
  expect(loadValues).not.toHaveBeenCalled();
});

test("each backup flag needs the endpoint variable at run time, so the doctor lists it as missing while the flag is on", () => {
  expect(runTimeNeeds["database-backups"]).toEqual(["KORE_BACKUP_ENDPOINT"]);
  expect(runTimeNeeds["openbao-snapshots"]).toEqual(["KORE_BACKUP_ENDPOINT"]);
});
