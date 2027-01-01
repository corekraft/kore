import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  argOf,
  awsVariablesOf,
  dailyTemplate,
  documentsOf,
  egress,
  flagOn,
  renderTemplate,
  snapshotEnvironments,
  snapshotJob,
  snapshotJobOfOverlay,
  snapshotOverlay,
  snapshotTemplate,
  withBackupEndpoint,
} from "./openbao-snapshot-job-support.js";

const recoveryRecipientRefusal =
  "the recovery recipient is not set in .sops.yaml";
const environmentsWithoutRecoveryRecipient = ["vps"];

async function openbaoSealKeyId(): Promise<string> {
  const values = JSON.parse(
    await readFile(
      join(await findRoot(), "infra/environments/vps/values/openbao.yaml"),
      "utf8",
    ),
  ) as { server: { ha: { raft: { config: string } } } };
  const match = /seal "static" \{[^}]*current_key_id = "([^"]+)"/.exec(
    values.server.ha.raft.config,
  );
  assert.ok(match, "the vps OpenBao config names a current_key_id");
  return match[1]!;
}

test("the seal key id the job is given is the current_key_id of the OpenBao config the environment gives to OpenBao", async () => {
  expect(argOf(await snapshotJob(), "--seal-key-id")).toBe(
    await openbaoSealKeyId(),
  );
});

test("with openbao-snapshots on and no seal key id, the render refuses before the job is written", async () => {
  const repository = await flagOn();
  expect(() =>
    renderTemplate(repository, snapshotTemplate, [
      ...egress,
      "--set-string",
      "backupJob.openbaoSealKeyId=",
    ]),
  ).toThrow(/backupJob\.openbaoSealKeyId must be handed in by kore/);
});

test("with the real overlay of the environment and the snapshot flag on in the test, the snapshot job's credential Secret names do not end in -read or -delete", async () => {
  await withBackupEndpoint(async () => {
    const environments = await snapshotEnvironments();
    expect(
      environments,
      "no environment declares backup.target and is in the applies list of openbao-snapshots: declare backup.target in an environment overlay, or add the environment to the flag's applies in infra/catalog/flags.yaml",
    ).not.toEqual([]);
    let checked = 0;
    for (const environment of environments) {
      const job = await snapshotJobOfOverlay(environment).then(
        (value) => value,
        (error: unknown) => {
          if (!String(error).includes(recoveryRecipientRefusal)) {
            throw error;
          }
          return undefined;
        },
      );
      if (job === undefined) {
        continue;
      }
      checked += 1;
      const snapshotVariables = awsVariablesOf(job);
      expect(
        snapshotVariables.length,
        `the snapshot job of ${environment.name} gives it AWS credentials`,
      ).toBeGreaterThan(0);
      for (const variable of snapshotVariables) {
        expect(
          variable.valueFrom?.secretKeyRef.name,
          environment.name,
        ).not.toMatch(/-(read|delete)$/);
      }
    }
    expect(
      checked,
      "no snapshot environment loads, so no Secret name was read: check the overlays that declare backup.target",
    ).toBeGreaterThan(0);
  });
});

test("with the snapshot flag on and database-backups off, the render refuses and names database-backups", async () => {
  await withBackupEndpoint(async () => {
    const environments = await snapshotEnvironments();
    expect(
      environments,
      "no environment declares backup.target and is in the applies list of openbao-snapshots: declare backup.target in an environment overlay, or add the environment to the flag's applies in infra/catalog/flags.yaml",
    ).not.toEqual([]);
    let rendered = 0;
    for (const environment of environments) {
      if (environmentsWithoutRecoveryRecipient.includes(environment.name)) {
        await expect(
          snapshotOverlay(environment, true),
          `the load check refuses ${environment.name} until .sops.yaml lists its recovery recipient`,
        ).rejects.toThrow(recoveryRecipientRefusal);
        continue;
      }
      const loaded = await snapshotOverlay(environment, true);
      const repository = {
        ...loaded,
        environment: {
          ...loaded.environment,
          features: {
            ...loaded.environment.features,
            "database-backups": false,
          },
        },
      };
      expect(() =>
        renderTemplate(repository, snapshotTemplate, egress),
      ).toThrow("openbao-snapshots needs database-backups on");
      rendered += 1;
    }
    expect(
      rendered,
      "no environment that loads was rendered with database-backups off: check the overlays that declare backup.target",
    ).toBeGreaterThan(0);
  });
});

test("the snapshot job reads the daily job's credential Secret keys", async () => {
  const [daily] = documentsOf(
    renderTemplate(await flagOn(), dailyTemplate, egress),
  ).filter((document) => document.kind === "CronJob");
  const dailyVariables = awsVariablesOf(
    daily!.spec!.jobTemplate!.spec.template.spec,
  );
  const snapshotVariables = awsVariablesOf(await snapshotJob());
  expect(snapshotVariables.map((variable) => variable.name)).toEqual([
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
  ]);
  expect(snapshotVariables).toEqual(dailyVariables);
});
