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
  snapshotJob,
  snapshotTemplate,
} from "./openbao-snapshot-job-support.js";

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

test("the snapshot job's credential Secret names do not end in -read or -delete", async () => {
  const snapshotVariables = awsVariablesOf(await snapshotJob());
  for (const variable of snapshotVariables) {
    expect(variable.valueFrom?.secretKeyRef.name).not.toMatch(
      /-(read|delete)$/,
    );
  }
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
