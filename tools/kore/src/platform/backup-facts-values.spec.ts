import { beforeEach, expect, test, vi } from "vitest";
import type { BackupFacts, Component, Repository } from "../config/index.js";
import { backupJobInputs } from "./backup-job-inputs.js";
import {
  backupFactsHelmArgs,
  backupFactsValueText,
} from "./backup-facts-values.js";

vi.mock("./backup-job-inputs.js", () => ({ backupJobInputs: vi.fn() }));

const facts: BackupFacts = {
  targetKind: "interim",
  services: { leads: { hasData: true } },
};

const jobInputs = {
  schedule: "03:30",
  credentialSecret: "kore-backup-target",
  recipients: ["age1vps", "age1recovery"],
  image: "ghcr.io/corekraft/kore/kore-backup@sha256:abc",
  databases: [{ service: "leads", database: "leads-db" }],
};

const platformConfig = { name: "kore-platform-config" } as Component;
const other = { name: "kore-platform-backstage" } as Component;

function repository(backupFacts?: BackupFacts): Repository {
  return {
    backupFacts,
    environment: { features: { "database-backups": true } },
  } as unknown as Repository;
}

beforeEach(() => {
  vi.mocked(backupJobInputs).mockReset();
  vi.mocked(backupJobInputs).mockReturnValue(jobInputs);
});

test("the chart takes the facts and the job's inputs as one values document, only for kore-platform-config while the facts are loaded", () => {
  expect(backupFactsValueText(repository(facts), platformConfig)).toBe(
    JSON.stringify({ backupFacts: facts, backupJob: jobInputs }),
  );
});

test("no values document is handed to any other component, or while no facts are loaded", () => {
  expect(backupFactsValueText(repository(facts), other)).toBeUndefined();
  expect(backupFactsValueText(repository(), platformConfig)).toBeUndefined();
});

test("with database-backups off, facts handed in still hand nothing to the job, and the job's inputs are not read", () => {
  const off = {
    ...repository(facts),
    environment: { features: { "database-backups": false } },
  } as unknown as Repository;
  expect(backupFactsValueText(off, platformConfig)).toBeUndefined();
  expect(backupFactsHelmArgs(off, platformConfig)).toEqual([]);
  expect(backupJobInputs).not.toHaveBeenCalled();
});

test("the job's inputs are not read while database-backups is off, so no input is refused and no values are handed", () => {
  backupFactsValueText(repository(), platformConfig);
  backupFactsHelmArgs(repository(), platformConfig);
  backupFactsHelmArgs(repository(facts), other);
  expect(backupJobInputs).not.toHaveBeenCalled();
});

test("a job input that is refused stops the hand-off, and the refusal names the input", () => {
  vi.mocked(backupJobInputs).mockImplementation(() => {
    throw new Error("backup.schedule is missing");
  });
  expect(() => backupFactsValueText(repository(facts), platformConfig)).toThrow(
    "backup.schedule",
  );
  expect(() => backupFactsHelmArgs(repository(facts), platformConfig)).toThrow(
    "backup.schedule",
  );
});

test("the Helm path passes the facts and the job's inputs as two --set-json arguments to kore-platform-config, and none otherwise", () => {
  expect(backupFactsHelmArgs(repository(facts), platformConfig)).toEqual([
    "--set-json",
    `backupFacts=${JSON.stringify(facts)}`,
    "--set-json",
    `backupJob=${JSON.stringify(jobInputs)}`,
  ]);
  expect(backupFactsHelmArgs(repository(facts), other)).toEqual([]);
  expect(backupFactsHelmArgs(repository(), platformConfig)).toEqual([]);
});
