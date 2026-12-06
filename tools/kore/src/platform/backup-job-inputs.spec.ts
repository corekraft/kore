import { expect, test, vi } from "vitest";
import type {
  ApprovedImageManifest,
  Environment,
  Repository,
} from "../config/index.js";
import { backupJobInputs } from "./backup-job-inputs.js";

vi.mock("../config/index.js", () => ({
  isAgeRecipient: (value: string) => value.startsWith("age1"),
  PLACEHOLDER_RECIPIENT: "AGE-RECIPIENT-MUST-BE-CONFIGURED",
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
  target: { credentials: { secret: "kore-backup-target" } },
};

function repository(options: {
  backup?: unknown;
  recipients?: string[] | undefined;
  images?: unknown[];
}): Pick<Repository, "environment" | "sopsRecipients" | "approved"> {
  return {
    environment: {
      name: "vps",
      backup: "backup" in options ? options.backup : declared,
    } as unknown as Environment,
    sopsRecipients:
      "recipients" in options
        ? options.recipients
        : [vpsRecipient, recoveryRecipient],
    approved: {
      images: options.images ?? [
        { name: "kore-backup", image, component: "kore-postgresql-api" },
      ],
    } as unknown as ApprovedImageManifest,
  };
}

test("each job input comes from its declared source: schedule and credential Secret from the overlay, recipients from .sops.yaml, image from the approved kore-backup entry", () => {
  expect(backupJobInputs(repository({}))).toEqual({
    schedule: "03:30",
    credentialSecret: "kore-backup-target",
    recipients: [vpsRecipient, recoveryRecipient],
    image,
  });
});

test("kore hands no CPU or memory to the job, since the platform-config chart values declare its resources", () => {
  const inputs = backupJobInputs(repository({}));
  expect(Object.keys(inputs)).not.toContain("resources");
});

test("the job's recipients keep the order .sops.yaml lists them in", () => {
  const inputs = backupJobInputs(
    repository({ recipients: [recoveryRecipient, vpsRecipient] }),
  );
  expect(inputs.recipients).toEqual([recoveryRecipient, vpsRecipient]);
});

test("a missing schedule is refused by name, and so is a schedule that is not HH:MM", () => {
  expect(() =>
    backupJobInputs(
      repository({ backup: { ...declared, schedule: undefined } }),
    ),
  ).toThrow("backup.schedule");
  expect(() =>
    backupJobInputs(repository({ backup: { ...declared, schedule: "3am" } })),
  ).toThrow("backup.schedule");
});

test("a missing credential Secret name is refused by name", () => {
  expect(() =>
    backupJobInputs(repository({ backup: { schedule: "03:30", target: {} } })),
  ).toThrow("backup.target.credentials.secret");
});

test("fewer than two public recipients is refused by name, since a backup needs the vps and the recovery recipient", () => {
  expect(() =>
    backupJobInputs(repository({ recipients: [vpsRecipient] })),
  ).toThrow("recovery recipient");
});

test("a placeholder recipient, or one that is not an age public key, is refused by name", () => {
  expect(() =>
    backupJobInputs(
      repository({
        recipients: ["AGE-RECIPIENT-MUST-BE-CONFIGURED", recoveryRecipient],
      }),
    ),
  ).toThrow("recipients");
  expect(() =>
    backupJobInputs(
      repository({ recipients: ["not-a-key", recoveryRecipient] }),
    ),
  ).toThrow("recipients");
});

test("two identical recipients are refused, since the recovery recipient must differ from the vps one", () => {
  expect(() =>
    backupJobInputs(repository({ recipients: [vpsRecipient, vpsRecipient] })),
  ).toThrow("list the same recipient twice");
});

test("a kore-backup image the approved list does not carry is refused by name", () => {
  expect(() => backupJobInputs(repository({ images: [] }))).toThrow(
    "kore-backup",
  );
});

test("a kore-backup image that is not pinned by digest is refused by name, since the job runs by signed digest", () => {
  expect(() =>
    backupJobInputs(
      repository({
        images: [
          {
            name: "kore-backup",
            image: "ghcr.io/corekraft/kore/kore-backup:v0.26.0",
            component: "kore-postgresql-api",
          },
        ],
      }),
    ),
  ).toThrow("digest");
});

test("every missing input is named in one refusal, so one fix clears them all", () => {
  expect(() =>
    backupJobInputs(
      repository({ backup: undefined, recipients: [], images: [] }),
    ),
  ).toThrow(
    /backup\.schedule[\s\S]*backup\.target\.credentials\.secret[\s\S]*recipients[\s\S]*kore-backup/,
  );
});
