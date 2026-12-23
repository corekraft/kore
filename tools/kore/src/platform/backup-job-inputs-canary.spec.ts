import { beforeEach, expect, test, vi } from "vitest";
import type {
  ApprovedImageManifest,
  BackupFacts,
  Environment,
  Repository,
} from "../config/index.js";
import {
  canaryClaim,
  canaryDrillRecipient,
  databaseBackupsFlag,
  platformOwnedClaims,
} from "../config/index.js";
import { backupJobInputs } from "./backup-job-inputs.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  isAgeRecipient: (value: string) => value.startsWith("age1"),
  PLACEHOLDER_RECIPIENT: "AGE-RECIPIENT-MUST-BE-CONFIGURED",
  platformOwnedClaims: vi.fn(),
  serviceNamespace: (service: string, environment: string) =>
    `${service}--${environment}`,
}));

const vpsRecipient =
  "age12mqechtl4xrs0mtl9ase7ayup36t8ad7f3ut85v7hgcnwm9f0p6sgg8hrx";
const recoveryRecipient =
  "age1q8yhuawfmjlqmtjq5mq3lulz3fru6u75323f0gdxfj4u4s80t95q9elfcf";
const digest =
  "f14a740bf3c4a4e461bd8fcbf73ecb7c6cd6318c55497a02d0522fbfe17fe448";
const image = `ghcr.io/corekraft/kore/kore-backup@sha256:${digest}`;
const declared = {
  schedule: "03:30",
  target: {
    endpoint: "https://s3.example.com",
    bucket: "kore-backups",
    region: "eu-west-1",
    pathStyle: true,
    kind: "off-host",
    credentials: { secret: "kore-backup-target" },
  },
};
const declaredFacts: BackupFacts = {
  targetKind: "interim",
  services: {
    leads: { hasData: true, backedUpDatabases: ["leads-db"] },
  },
};

function repository(
  features: Record<string, boolean>,
): Pick<
  Repository,
  "catalog" | "environment" | "sopsRecipients" | "approved" | "backupFacts"
> {
  return {
    catalog: { components: [] } as unknown as Repository["catalog"],
    environment: {
      name: "vps",
      backup: declared,
      features,
    } as unknown as Environment,
    sopsRecipients: [vpsRecipient, recoveryRecipient],
    approved: {
      images: [
        { name: "kore-backup", image, component: "kore-postgresql-api" },
      ],
    } as unknown as ApprovedImageManifest,
    backupFacts: declaredFacts,
  };
}

beforeEach(() => {
  vi.mocked(platformOwnedClaims).mockReturnValue([
    {
      service: "canary",
      cluster: canaryClaim.name,
      namespace: canaryClaim.namespace,
    },
  ]);
});

test("the canary entry lists the two real-data recipients and then the drill-only recipient last, and the job's own recipients stay the two .sops.yaml lists", () => {
  const inputs = backupJobInputs(repository({ [databaseBackupsFlag]: true }));
  const canary = inputs.databases.find(
    (entry) => entry.cluster === canaryClaim.name,
  );
  expect([...inputs.recipients, canary?.drillRecipient]).toEqual([
    vpsRecipient,
    recoveryRecipient,
    canaryDrillRecipient,
  ]);
});

test("no other database entry holds the drill-only recipient: the canary entry is the only one that names it", () => {
  const inputs = backupJobInputs(repository({ [databaseBackupsFlag]: true }));
  expect(inputs.databases.map((entry) => entry.cluster)).toEqual([
    "leads-db",
    canaryClaim.name,
  ]);
  const holders = inputs.databases
    .filter((entry) => JSON.stringify(entry).includes(canaryDrillRecipient))
    .map((entry) => entry.cluster);
  expect(holders).toEqual([canaryClaim.name]);
});

test("with database-backups off, the canary entry holds no drill-only recipient, so the flag gates the handoff", () => {
  const inputs = backupJobInputs(repository({ [databaseBackupsFlag]: false }));
  expect(inputs.databases.map((entry) => entry.cluster)).toEqual([
    "leads-db",
    canaryClaim.name,
  ]);
  expect(JSON.stringify(inputs)).not.toContain(canaryDrillRecipient);
});
