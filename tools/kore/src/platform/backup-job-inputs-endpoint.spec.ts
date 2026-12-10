import { beforeEach, expect, test, vi } from "vitest";
import { backupEndpoint, backupEndpointErrors } from "../config/index.js";
import type { Environment, Repository } from "../config/index.js";
import { backupJobInputs } from "./backup-job-inputs.js";

vi.mock("../config/index.js", () => ({
  backupEndpoint: vi.fn(),
  backupEndpointErrors: vi.fn(),
  isAgeRecipient: (value: string) => value.startsWith("age1"),
  PLACEHOLDER_RECIPIENT: "AGE-RECIPIENT-MUST-BE-CONFIGURED",
  platformOwnedClaims: vi.fn(() => []),
  serviceNamespace: (service: string, environment: string) =>
    `${service}--${environment}`,
}));

const placeholder = "https://s3.example.com";
const runTime = "https://account.r2.example.com";
const vpsRecipient = `age1${"q".repeat(58)}`;
const recoveryRecipient = `age1${"r".repeat(58)}`;
const digest = "0".repeat(64);

function repository(): Repository {
  return {
    catalog: { components: [] },
    environment: {
      name: "vps",
      backup: {
        target: {
          endpoint: placeholder,
          bucket: "kore-backups",
          region: "auto",
          pathStyle: true,
          kind: "off-host",
          credentials: { secret: "backup-write" },
        },
        retention: { daily: 14 },
        schedule: "12:30",
      },
    } as unknown as Environment,
    sopsRecipients: [vpsRecipient, recoveryRecipient],
    approved: {
      images: [
        {
          name: "kore-backup",
          image: `ghcr.io/corekraft/kore/kore-backup@sha256:${digest}`,
        },
      ],
    },
    backupFacts: { targetKind: "off-host", services: {} },
  } as unknown as Repository;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(backupEndpoint).mockImplementation(
    (declaredEndpoint: string) => declaredEndpoint,
  );
  vi.mocked(backupEndpointErrors).mockReturnValue([]);
});

test("the job's endpoint is the run-time endpoint, in place of the overlay placeholder", () => {
  const env = { KORE_BACKUP_ENDPOINT: runTime };
  vi.mocked(backupEndpoint).mockReturnValue(runTime);
  expect(backupJobInputs(repository(), env).target.endpoint).toBe(runTime);
  expect(backupEndpoint).toHaveBeenCalledWith(placeholder, env);
});

test("with no run-time endpoint, the job keeps the overlay's endpoint as declared", () => {
  expect(backupJobInputs(repository(), {}).target.endpoint).toBe(placeholder);
});

test("with database-backups on and no run-time endpoint, the job is refused with the endpoint's actionable error", () => {
  const message =
    "environment vps turns on database-backups, which needs the run-time value KORE_BACKUP_ENDPOINT";
  vi.mocked(backupEndpointErrors).mockReturnValue([message]);
  expect(() => backupJobInputs(repository(), {})).toThrow(message);
});
